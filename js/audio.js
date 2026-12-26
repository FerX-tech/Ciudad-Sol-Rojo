// SOL ROJO — Puerto Palmera · audio module
// Everything is WebAudio synthesis: one-shot SFX, positional sounds, player engine,
// tyres, sirens with doppler, ambience (city / crickets / waves / wind / rain), aircraft, room tone and acoustics,
// and original procedurally composed music (radio stations, club tracks, title theme) driven by a lookahead sequencer.
//
// Signal flow (v2, DESIGN-V2.md 5 "Audio"):
//   street sounds -> outBus -> outLP -> outGain ---------------+        indoors: outGain 0.1, outLP 500 Hz
//   sounds in the room, UI -> fxBus ---------------------------+-> master -> muffle -> limiter
//   room tone -> roomBus, short room reverb -> roomVerbOut ----+
//   own vehicle -> engineBus · radio -> radioGain · score, club, shop music -> musGain
// `sfxBus` is the street bus: other modules that build their own nodes (police helicopter) connect to it.
//
// For other modules:
//   play(name, { position, volume, pitch, ... })      one shot. A position with y > 500 is inside the current room
//   registerTrack(def) -> id                          own songs, same shape as STATION_DEFS (see TRACK_DEFS)
//   playTrack(id, { level, restart, fade }) · stopTrack(fade)    score: over everything, car radio and club included
//   setClubTrack(id) · clubMix = { level, lp }        what the DJ plays / how open it sounds where Telmo stands in the club
//   setVenue(id, { x, y, z, track, level, range, lp }) · clearVenue(id)   music that comes from a place (sound truck)
//   musicClock() -> { id, bpm, beat, bar, section, energy } | null        what is sounding now; drives G.club.beat
//   registerRoomTone(kind, def)                       see ROOM_TONES
//   duckMusic(level, seconds) · radioBlocked          for dialogue and cutscenes
//   trackAir(obj) · untrackAir(obj)                   aircraft that are not in vehicles.list: { type, position, velocity }
import { clamp, lerp, damp, smoothstep, makeRng } from './util.js';
import { CLUB } from './layout.js';

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const hash = (...n) => {
  let h = 2166136261 >>> 0;
  for (const v of n) { h ^= (v | 0) + 0x9e3779b9; h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; }
  return h >>> 0;
};
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};
// diatonic chord tones (stacked thirds) as semitone offsets from the key root
function chordTones(scale, deg, count) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const idx = deg + k * 2;
    out.push(scale[idx % 7] + 12 * Math.floor(idx / 7));
  }
  return out;
}
const degToSemi = (scale, d) => scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

// seeded melodic motif of `len` 16th steps: [{deg, len}|null]
function genMotif(r, len, density, lo = 0, hi = 9, start = 4) {
  const m = new Array(len).fill(null);
  let deg = start, s = 0;
  while (s < len) {
    const strong = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.6 : 0.3;
    if (r() < density * strong) {
      const step = r.pick([-2, -1, -1, 0, 1, 1, 2, 3, -3]);
      deg = clamp(deg + step, lo, hi);
      if (r() < 0.12) deg = clamp(deg + r.pick([-4, 4, 5, -5]), lo, hi);
      const l = r.pick([1, 2, 2, 2, 3, 4, 4, 6]);
      m[s] = { deg, len: Math.min(l, len - s) };
      s += Math.max(1, Math.min(l, r.pick([1, 2, 2, 3, 4])));
    } else s++;
  }
  return m;
}

function driveCurve(k, n = 1024) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}

// ---------------------------------------------------------------------------
// Radio station definitions (all original compositions generated at runtime)
// ---------------------------------------------------------------------------
const STATION_DEFS = [
  {
    id: 'neon', name: 'Neón FM', genre: 'Synthwave', bpm: 100, swing: 0, seed: 7101,
    scale: 'minor', keys: [57, 52, 55, 50, 53], // A, E, G, D, F (minor)
    progs: [[0, 5, 2, 6], [0, 3, 5, 4], [5, 6, 0, 0], [0, 6, 5, 6], [3, 4, 0, 5], [0, 5, 3, 6]],
    form: ['intro', 'verse', 'chorus', 'verse', 'break', 'chorus', 'chorus', 'outro'],
    lofi: false, pump: true, delaySteps: 3, delayFb: 0.38, delayWet: 0.32, verb: 0.22, trim: 1.5,
  },
  {
    id: 'calle', name: 'Calle Tambor', genre: 'Dembow urbano', bpm: 95, swing: 0.04, seed: 30505,
    scale: 'minor', keys: [49, 53, 55, 51, 56], // C#, F, G, D#, G#
    progs: [[0, 5, 2, 6], [0, 6, 5, 6], [3, 0, 6, 5], [0, 3, 6, 5], [5, 6, 0, 0], [0, 4, 5, 6]],
    form: ['intro', 'verse', 'chorus', 'verse', 'chorus', 'break', 'chorus', 'outro'],
    lofi: false, pump: true, delaySteps: 3, delayFb: 0.3, delayWet: 0.22, verb: 0.12, trim: 0.8,
  },
  {
    id: 'brisa', name: 'Brisa Lo-Fi', genre: 'Lo-fi para conducir', bpm: 80, swing: 0.2, seed: 8080,
    scale: 'major', keys: [53, 51, 50, 48, 55], // F, Eb, D, C, G (major)
    progs: [[1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 0], [3, 4, 2, 5], [0, 3, 2, 5], [1, 4, 2, 5]],
    form: ['intro', 'verse', 'chorus', 'verse', 'chorus', 'outro'],
    lofi: true, pump: false, delaySteps: 6, delayFb: 0.3, delayWet: 0.18, verb: 0.3,
  },
  {
    id: 'medusafm', name: 'Medusa FM', genre: 'House desde la sala', bpm: 122, swing: 0.1, seed: 12207, style: 'house',
    scale: 'minor', keys: [57, 55, 60, 52], progs: [[0, 3, 5, 4], [0, 5, 3, 4], [5, 6, 0, 0]], chord: 4,
    form: ['groove', 'drop', 'build', 'drop2', 'break', 'build', 'drop', 'drop2'],
    pump: 0.22, delaySteps: 3, delayFb: 0.36, delayWet: 0.24, verb: 0.16, trim: 0.78, hook: 'marea', perc: 1, vox: 1,
  },
];
// radio stations are saved by id; index 3 meant "off" in v1 saves
const LEGACY_IDS = ['neon', 'calle', 'brisa', null];

// formants of the five Spanish vowels
const VOWELS = { a: [730, 1150, 2440], e: [500, 1840, 2480], i: [290, 2290, 3010], o: [480, 900, 2410], u: [320, 780, 2240] };

// Signature hooks: 32 steps, [step, scale degree (7 = octave), length in steps]. All original.
const HOOKS = {
  marea: [[0, 7, 3], [3, 9, 3], [6, 8, 2], [10, 4, 2], [12, 7, 4], [16, 11, 3], [19, 9, 3], [22, 8, 2], [25, 9, 1], [26, 8, 2], [28, 6, 4]],
  farol: [[0, 4, 1], [2, 4, 1], [3, 7, 2], [6, 8, 1], [8, 7, 1], [11, 9, 2], [14, 8, 2], [16, 4, 1], [18, 4, 1], [19, 7, 2], [22, 11, 1], [24, 9, 1], [27, 8, 2], [30, 6, 2]],
  perla: [[0, 9, 6], [6, 8, 2], [8, 7, 6], [14, 6, 2], [16, 4, 8], [24, 6, 2], [26, 7, 6]],
  puerto: [[0, 4, 6], [6, 7, 2], [8, 9, 8], [18, 8, 2], [20, 7, 4], [24, 6, 4], [28, 4, 4]],
};
// Music that is not on the radio: club shows, title. The CLUB package adds its own with registerTrack.
const TRACK_DEFS = [
  { // La Medusa Eléctrica, resident loop and the show «Marea alta»
    id: 'medusa', name: 'Marea alta', genre: 'House', bpm: 122, swing: 0.1, seed: 12201, style: 'house',
    scale: 'minor', keys: [57, 57, 60, 55], progs: [[0, 3, 5, 4], [0, 5, 3, 4]], chord: 4,
    form: ['groove', 'build', 'drop', 'drop2', 'break', 'build', 'drop', 'drop2'],
    pump: 0.18, delaySteps: 3, delayFb: 0.4, delayWet: 0.26, verb: 0.16, trim: 0.78, hook: 'marea', perc: 1, vox: 1,
  },
  { // show «Los Farolillos»: brighter, straighter, electric
    id: 'farolillos', name: 'Los Farolillos', genre: 'Electro house', bpm: 126, swing: 0, seed: 12611, style: 'house',
    scale: 'minor', keys: [52, 55], progs: [[0, 0, 5, 6], [0, 2, 5, 6]], chord: 3,
    form: ['groove', 'build', 'drop', 'drop2', 'break', 'build', 'drop2', 'drop'],
    pump: 0.12, delaySteps: 3, delayFb: 0.3, delayWet: 0.2, verb: 0.12, trim: 0.78, hook: 'farol', perc: 0, vox: 0, bright: 1,
  },
  { // show «Perla canta»: slower, with a wordless synthetic voice
    id: 'perla', name: 'Perla canta', genre: 'Disco lento', bpm: 104, swing: 0.12, seed: 10401, style: 'house',
    scale: 'dorian', keys: [50, 52], progs: [[0, 3, 0, 3], [1, 4, 0, 5]], chord: 4,
    form: ['intro', 'verse', 'drop', 'verse', 'drop2', 'break', 'drop', 'drop2'],
    pump: 0.45, delaySteps: 6, delayFb: 0.32, delayWet: 0.2, verb: 0.24, trim: 0.7, hook: 'perla', perc: 1, vox: 0, sing: 1,
  },
  { // title screen and credits
    id: 'puerto', name: 'Puerto Palmera', genre: 'Tema', bpm: 84, swing: 0, seed: 8401, style: 'theme',
    scale: 'minor', keys: [50], progs: [[0, 5, 2, 6], [3, 0, 5, 4]], chord: 4,
    form: ['intro', 'verse', 'chorus', 'verse', 'chorus', 'break'],
    pump: 0, delaySteps: 3, delayFb: 0.42, delayWet: 0.34, verb: 0.42, trim: 1.15, hook: 'puerto',
  },
];

class Station {
  // dest / verb: nodes the station plays into (radio chain or music chain)
  constructor(A, def, dest, verb) {
    this.A = A; this.def = def; this.name = def.name; this.dest = dest; this.verbDest = verb;
    this.style = def.style || def.id;
    this.hook = null;
    const hk = Array.isArray(def.hook) ? def.hook : HOOKS[def.hook];
    if (hk) { this.hook = new Array(32).fill(null); for (const [s, deg, len] of hk) this.hook[s] = { deg, len }; }
    this.stepDur = 60 / def.bpm / 4;
    this.scale = SCALES[def.scale];
    this.built = false;
    this._sec = -1; this._plan = null;
    this._barIdx = -1; this._bar = null;
    this.stepIdx = 0; this.nextTime = 0; this.epoch = 0;
  }

  build() {
    if (this.built) return;
    const A = this.A, c = A.ctx, d = this.def;
    this.out = c.createGain(); this.out.gain.value = 0;
    this.out.connect(this.dest);
    // pre-mix: everything goes here, then optional lo-fi colouring
    this.pre = c.createGain(); this.pre.gain.value = d.trim || 1;
    if (d.lofi) {
      this.lofiLP = c.createBiquadFilter(); this.lofiLP.type = 'lowpass'; this.lofiLP.frequency.value = 3400; this.lofiLP.Q.value = 0.4;
      this.lofiHP = c.createBiquadFilter(); this.lofiHP.type = 'highpass'; this.lofiHP.frequency.value = 90;
      this.sat = c.createWaveShaper(); this.sat.curve = driveCurve(1.6);
      this.pre.connect(this.sat); this.sat.connect(this.lofiLP); this.lofiLP.connect(this.lofiHP); this.lofiHP.connect(this.out);
    } else this.pre.connect(this.out);
    let head = this.pre;
    if (this.style === 'house') { head = c.createBiquadFilter(); head.type = 'peaking'; head.frequency.value = 3000; head.Q.value = 0.5; head.gain.value = 5.5; head.connect(this.pre); } // presence
    this.drums = c.createGain(); this.drums.gain.value = 1; this.drums.connect(head);
    // synth bus (sidechain pumped by the kick)
    this.synth = c.createGain(); this.synth.gain.value = 1;
    this.pump = c.createGain(); this.pump.gain.value = 1;
    if (this.style === 'house') { // section-long filter sweeps
      this.sweep = c.createBiquadFilter(); this.sweep.type = 'lowpass'; this.sweep.frequency.value = 9000; this.sweep.Q.value = 1.1;
      this.synth.connect(this.sweep); this.sweep.connect(this.pump);
    } else this.synth.connect(this.pump);
    this.pump.connect(head);
    this.low = c.createGain(); this.low.gain.value = 1; this.low.connect(this.pump); // bass: ducks with the kick, never swept
    // tempo delay
    this.dSend = c.createGain(); this.dSend.gain.value = d.delayWet;
    this.delay = c.createDelay(2); this.delay.delayTime.value = this.stepDur * d.delaySteps;
    this.dFb = c.createGain(); this.dFb.gain.value = d.delayFb;
    this.dLP = c.createBiquadFilter(); this.dLP.type = 'lowpass'; this.dLP.frequency.value = 2600;
    this.fx = c.createGain(); this.fx.gain.value = 1; // instruments that want the delay
    this.fx.connect(this.synth); this.fx.connect(this.dSend);
    this.dSend.connect(this.delay); this.delay.connect(this.dLP); this.dLP.connect(this.dFb); this.dFb.connect(this.delay);
    // echoes answer left, then right
    const side = (p, to) => { const n = c.createStereoPanner(); n.pan.value = p; n.connect(to); return n; };
    this.d2 = c.createDelay(2); this.d2.delayTime.value = this.stepDur * d.delaySteps;
    this.dLP.connect(side(-0.7, this.pump)); this.dLP.connect(this.d2); this.d2.connect(side(0.7, this.pump));
    this.sL = side(-0.75, this.synth); this.sR = side(0.75, this.synth);
    this.fL = side(-0.55, this.fx); this.fR = side(0.55, this.fx);
    this.dL = side(-0.5, this.drums); this.dR = side(0.5, this.drums);
    // reverb send (shared plate)
    this.vSend = c.createGain(); this.vSend.gain.value = d.verb;
    this.pump.connect(this.vSend); this.drums.connect(this.vSend);
    this.vSend.connect(this.verbDest);
    // shared modulators: vibrato for leads, tape wobble for lo-fi
    this.vibLfo = c.createOscillator(); this.vibLfo.frequency.value = 5.4;
    this.vib = c.createGain(); this.vib.gain.value = d.lofi ? 8 : 14;
    this.vibLfo.connect(this.vib); this.vibLfo.start();
    this.wobLfo = c.createOscillator(); this.wobLfo.frequency.value = 0.55;
    this.wob = c.createGain(); this.wob.gain.value = d.lofi ? 9 : 0;
    this.wobLfo.connect(this.wob); this.wobLfo.start();
    this.built = true;
  }

  // ---- composition --------------------------------------------------------
  plan(bar) {
    const d = this.def, sec = Math.floor(bar / 8);
    if (sec === this._sec) return this._plan;
    const formLen = d.form.length;
    const song = Math.floor(sec / formLen), si = sec % formLen;
    const rs = makeRng(hash(d.seed, song, 991));
    const key = d.keys[rs.int(0, d.keys.length - 1)];
    const pv = rs.int(0, d.progs.length - 1);
    let pc = rs.int(0, d.progs.length - 1); if (pc === pv) pc = (pc + 1) % d.progs.length;
    const motifs = {
      verse: genMotif(rs, 32, d.lofi ? 0.35 : 0.45, 0, 8, 4),
      chorus: genMotif(rs, 32, d.lofi ? 0.45 : 0.62, 2, 10, 7),
    };
    const arpMode = rs.int(0, 3);
    const songV = { arpMode, bassOct: rs.chance(0.5), kick2: rs.chance(0.5), tresillo: rs.int(0, 2), leadType: rs.chance(0.5) ? 'sawtooth' : 'square' };
    const type = d.form[si];
    const r = makeRng(hash(d.seed, song, si + 17));
    const L = { kick: 1, snare: 1, hat: 1, perc: 1, bass: 1, pad: 1, arp: 1, lead: 0, keys: 1, crackle: 1 };
    if (type === 'intro') { L.kick = r.chance(0.4) ? 1 : 0; L.snare = 0; L.bass = r.chance(0.5) ? 1 : 0; L.lead = 0; L.perc = 0; }
    else if (type === 'verse') { L.lead = r.chance(0.3) ? 1 : 0; L.arp = r.chance(0.7) ? 1 : 0; }
    else if (type === 'chorus') { L.lead = 1; }
    else if (type === 'break') { L.kick = 0; L.snare = 0; L.hat = r.chance(0.5) ? 1 : 0; L.bass = 0; L.lead = r.chance(0.5) ? 1 : 0; }
    else if (type === 'outro') { L.lead = 0; L.arp = r.chance(0.5) ? 1 : 0; L.snare = r.chance(0.5) ? 1 : 0; }
    this._plan = {
      song, si, type, key, L,
      prog: d.progs[type === 'chorus' ? pc : pv],
      motif: type === 'chorus' ? motifs.chorus : motifs.verse,
      sv: songV,
      v: { hat16: r.chance(0.45), openHat: r.chance(0.6), ghost: r.chance(0.5), anticip: r.chance(0.5), rim: r.chance(0.5), fillType: r.int(0, 2), shaker: r.chance(0.6) },
    };
    this._sec = sec;
    return this._plan;
  }

  barInfo(bar) {
    if (bar === this._barIdx) return this._bar;
    const P = this.plan(bar), bis = bar % 8;
    const deg = P.prog[bis % P.prog.length];
    const nextDeg = P.prog[(bis + 1) % P.prog.length];
    const root = P.key + degToSemi(this.scale, deg) - (degToSemi(this.scale, deg) >= 7 ? 12 : 0);
    const nextRoot = P.key + degToSemi(this.scale, nextDeg) - (degToSemi(this.scale, nextDeg) >= 7 ? 12 : 0);
    const n = this.def.chord || (this.def.lofi ? 5 : 3);
    const tones = chordTones(this.scale, deg, n).map((s) => P.key + s);
    // voice-lead pads into the 55..76 window
    const pad = tones.map((m) => { while (m < 55) m += 12; while (m > 74) m -= 12; return m; }).sort((a, b) => a - b);
    this._bar = { P, bis, deg, root, nextRoot, tones, pad, fill: bis === 7, last: bis === 7 };
    this._barIdx = bar;
    return this._bar;
  }

  // ---- instruments (all scheduled at absolute time t) ---------------------
  kick(t, peak = 1, f0 = 150, f1 = 46, dur = 0.42, punch = 0.1) {
    const A = this.A;
    A.tone(this.drums, t, { f: f0, f2: f1, glide: punch, dur, peak, a: 0.0015 });
    A.noise(this.drums, t, { dur: 0.012, peak: peak * 0.35, filt: { type: 'highpass', f: 2500 } });
    if (this.def.pump) {
      const g = this.pump.gain, deep = typeof this.def.pump === 'number';
      g.cancelScheduledValues(t); g.setValueAtTime(deep ? this.def.pump : 0.35, t); g.setTargetAtTime(1, t + 0.02, deep ? 0.11 : 0.09);
    }
  }
  snare(t, peak = 0.6, gated = false, tone = 190) {
    const A = this.A;
    A.tone(this.drums, t, { type: 'triangle', f: tone, f2: tone * 0.75, glide: 0.08, dur: 0.11, peak: peak * 0.7 });
    if (gated) {
      A.noise(this.drums, t, { dur: 0.26, peak: peak * 0.9, gate: true, filt: { type: 'bandpass', f: 1700, Q: 0.6 } });
      A.noise(this.drums, t, { type: 'pink', dur: 0.3, peak: peak * 0.55, gate: true, filt: { type: 'lowpass', f: 5200 } });
    } else {
      A.noise(this.drums, t, { dur: 0.16, peak: peak * 0.8, filt: { type: 'bandpass', f: 2200, Q: 0.7 } });
    }
  }
  clap(t, peak = 0.5) {
    const A = this.A;
    for (let i = 0; i < 3; i++) A.noise(this.drums, t + i * 0.011, { dur: 0.012, peak: peak * 0.7, filt: { type: 'bandpass', f: 1300, Q: 1.4 } });
    A.noise(this.drums, t + 0.033, { dur: 0.14, peak: peak * 0.8, filt: { type: 'bandpass', f: 1200, Q: 1.1 } });
  }
  rim(t, peak = 0.4) {
    const A = this.A;
    A.tone(this.drums, t, { type: 'triangle', f: 1750, dur: 0.035, peak: peak * 0.6 });
    A.noise(this.drums, t, { dur: 0.03, peak: peak * 0.6, filt: { type: 'bandpass', f: 3200, Q: 2.5 } });
  }
  hat(t, open = false, peak = 0.25) {
    this.A.noise(this.drums, t, { dur: open ? 0.22 : 0.035, peak, filt: { type: 'highpass', f: 7200 }, filt2: { type: 'peaking', f: 10500, Q: 1, gain: 6 } });
  }
  shaker(t, peak = 0.08) {
    this.A.noise(this.dR, t, { dur: 0.05, a: 0.012, peak, filt: { type: 'bandpass', f: 6500, Q: 1.2 } });
  }
  tom(t, f, peak = 0.6) {
    const A = this.A;
    A.tone(this.drums, t, { f: f * 1.5, f2: f, glide: 0.05, dur: 0.28, peak });
    A.noise(this.drums, t, { dur: 0.05, peak: peak * 0.25, filt: { type: 'lowpass', f: 1800 } });
  }
  riser(t, dur, peak = 0.15) {
    this.A.noise(this.drums, t, { dur, a: dur * 0.95, peak, lin: true, filt: { type: 'bandpass', f: 400, f2: 6000, glide: dur, Q: 1.5 } });
  }
  bassSaw(t, m, dur, peak = 0.32, cut = 900) {
    this.A.tone(this.synth, t, { type: 'sawtooth', f: mtof(m), dur, peak, a: 0.004, filt: { type: 'lowpass', f: cut * 2.2, f2: cut * 0.5, glide: dur * 0.8, Q: 6 } });
    this.A.tone(this.synth, t, { type: 'square', f: mtof(m - 12), dur, peak: peak * 0.35, a: 0.004, filt: { type: 'lowpass', f: 400 } });
  }
  sub808(t, m, dur, peak = 0.55, from = 0) {
    const f = mtof(m);
    this.A.tone(this.synth, t, { type: 'sine', f: from ? mtof(from) : f * 1.6, f2: f, glide: from ? 0.09 : 0.03, dur, peak, a: 0.003, hold: dur * 0.3, shaper: this.A.curveSoft });
  }
  bassLofi(t, m, dur, peak = 0.38) {
    const f = mtof(m);
    this.A.tone(this.synth, t, { type: 'triangle', f, dur, peak, a: 0.01, mod: this.wob, filt: { type: 'lowpass', f: 700 } });
    this.A.tone(this.synth, t, { type: 'sine', f, dur: dur * 0.6, peak: peak * 0.6, a: 0.005 });
  }
  pad(t, notes, dur, peak = 0.07, cut = 1700) {
    const A = this.A;
    for (const m of notes) {
      A.tone(this.sL, t, { type: 'sawtooth', f: mtof(m), detune: -9, dur: 0.6, a: dur * 0.25, hold: dur * 0.6, peak, filt: { type: 'lowpass', f: cut, Q: 0.7 }, mod: this.wob });
      A.tone(this.sR, t, { type: 'sawtooth', f: mtof(m), detune: 9, dur: 0.6, a: dur * 0.25, hold: dur * 0.6, peak, filt: { type: 'lowpass', f: cut, Q: 0.7 }, mod: this.wob });
    }
  }
  pluck(t, m, dur, peak = 0.12, type = 'square', fx = true) {
    this.A.tone(fx ? this.fx : this.synth, t, { type, f: mtof(m), dur: Math.max(0.08, dur), peak, a: 0.002, filt: { type: 'lowpass', f: 4200, f2: 500, glide: 0.18, Q: 3 } });
  }
  marimba(t, m, peak = 0.18) {
    const f = mtof(m);
    this.A.tone(this.fx, t, { type: 'sine', f, dur: 0.32, peak, a: 0.002 });
    this.A.tone(this.fx, t, { type: 'sine', f: f * 3.98, dur: 0.06, peak: peak * 0.3, a: 0.001 });
    this.A.tone(this.fx, t, { type: 'triangle', f: f * 2, dur: 0.12, peak: peak * 0.25, a: 0.001 });
  }
  epiano(t, m, dur, peak = 0.1) {
    const A = this.A, c = A.ctx, f = mtof(m);
    // 2-op FM electric piano with tape wobble
    const car = c.createOscillator(); car.frequency.value = f;
    const mod = c.createOscillator(); mod.frequency.value = f;
    const mi = c.createGain();
    mi.gain.setValueAtTime(f * 1.4, t); mi.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.35);
    mod.connect(mi); mi.connect(car.frequency);
    this.wob.connect(car.detune);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.setTargetAtTime(peak * 0.45, t + 0.01, 0.25);
    g.gain.setTargetAtTime(0, t + dur, 0.18);
    car.connect(g); g.connect(this.synth);
    const end = t + dur + 0.8;
    car.start(t); mod.start(t); car.stop(end); mod.stop(end);
    A._voices++;
    car.onended = () => { A._voices--; try { this.wob.disconnect(car.detune); } catch (e) {} car.disconnect(); mod.disconnect(); mi.disconnect(); g.disconnect(); };
  }
  lead(t, m, dur, peak = 0.11, type = 'sawtooth') {
    const A = this.A, f = mtof(m);
    A.tone(this.fx, t, { type, f, detune: 6, dur: 0.12, a: 0.01, hold: Math.max(0.02, dur - 0.04), peak, mod: this.vib, filt: { type: 'lowpass', f: 3000, Q: 1 } });
    A.tone(this.fx, t, { type: 'sawtooth', f: f * 0.5, detune: -6, dur: 0.12, a: 0.01, hold: Math.max(0.02, dur - 0.04), peak: peak * 0.45, mod: this.vib, filt: { type: 'lowpass', f: 1800 } });
  }
  flute(t, m, dur, peak = 0.1) {
    const A = this.A, f = mtof(m);
    A.tone(this.fx, t, { type: 'triangle', f, dur: 0.25, a: 0.04, hold: Math.max(0.02, dur - 0.05), peak, mod: this.vib, filt: { type: 'lowpass', f: 2400 } });
    A.noise(this.fx, t, { dur: 0.08, a: 0.02, peak: peak * 0.15, filt: { type: 'bandpass', f: f * 2, Q: 4 } });
  }
  whistle(t, m, dur, peak = 0.08) {
    const A = this.A, f = mtof(m);
    A.tone(this.fx, t, { type: 'square', f, dur: 0.1, a: 0.008, hold: Math.max(0.02, dur - 0.03), peak, mod: this.vib, filt: { type: 'lowpass', f: 2600, Q: 2 } });
  }

  // ---- per-station step programs -----------------------------------------
  step(i, t) {
    const A = this.A;
    if (A._voices > this.A.voiceCap) return; // hard cap, never let the radio swamp the CPU
    const bar = Math.floor(i / 16), s = i % 16;
    const B = this.barInfo(bar);
    if (this.def.step) this.def.step(this, B, s, t, bar);          // registered tracks may bring their own arrangement
    else if (this.style === 'house') this._house(B, s, t, bar);
    else if (this.style === 'theme') this._theme(B, s, t, bar);
    else if (this.style === 'neon') this._neon(B, s, t, bar);
    else if (this.style === 'calle') this._calle(B, s, t, bar);
    else this._brisa(B, s, t, bar);
  }

  // ---- transport ----------------------------------------------------------
  // schedules every step that falls in the next `ahead` seconds
  tick(now, ahead = 0.32) {
    if (!this.built) return;
    if (this.nextTime < now - 0.25) { // tab was throttled: resync instead of bursting notes
      this.stepIdx = Math.ceil((now - this.epoch) / this.stepDur);
      this.nextTime = this.epoch + this.stepIdx * this.stepDur;
    }
    let guard = 0;
    while (this.nextTime < now + ahead && guard++ < 48) {
      const swing = (this.stepIdx % 2) ? this.def.swing * this.stepDur : 0;
      this.step(this.stepIdx, Math.max(now, this.nextTime + swing));
      this.stepIdx++;
      this.nextTime = this.epoch + this.stepIdx * this.stepDur;
    }
  }
  // position in the song at audio time t, in beats
  beatAt(t) { return (t - this.epoch) / (this.stepDur * 4); }
  seek(t) { this.stepIdx = Math.max(0, Math.ceil((t - this.epoch) / this.stepDur - 1e-6)); this.nextTime = this.epoch + this.stepIdx * this.stepDur; }

  _lead(B, s, t, bar, octave, fn, peak) {
    const P = B.P, m = (this.hook || P.motif)[(bar % 2) * 16 + s];
    if (!m) return;
    let deg = m.deg;
    if (s % 4 === 0) { // snap strong beats to chord tones
      let best = deg, bd = 99;
      for (const ct of [B.deg, B.deg + 2, B.deg + 4, B.deg + 7, B.deg + 9]) { const dd = Math.abs(ct - deg); if (dd < bd) { bd = dd; best = ct; } }
      deg = best;
    }
    if (bar % 8 === 7 && s >= 8 && m) deg += (bar % 16 === 15) ? -1 : 1; // ending variation
    fn.call(this, t, P.key + octave + degToSemi(this.scale, deg), m.len * this.stepDur * 0.95, peak);
  }

  _neon(B, s, t, bar) {
    const P = B.P, L = P.L, sd = this.stepDur;
    // drums
    if (L.kick && (s === 0 || s === 8 || (P.sv.kick2 && s === 10 && !B.fill))) this.kick(t, 0.95, 140, 45, 0.45);
    if (L.snare) {
      if (B.fill && s >= 12) this.tom(t, [196, 165, 131, 110][s - 12], 0.55);
      else if (s === 4 || s === 12) this.snare(t, 0.55, true);
    }
    if (L.hat) {
      if (s % 2 === 0) this.hat(t, P.v.openHat && s % 4 === 2, s % 4 === 2 ? 0.2 : 0.13);
      else if (P.v.hat16) this.hat(t, false, 0.07);
    }
    if (P.type === 'break' && B.last && s === 0) this.riser(t, sd * 16, 0.14);
    // bass: driving 8ths
    if (L.bass && s % 2 === 0) {
      const oct = P.sv.bassOct && s % 4 === 2 ? 12 : 0;
      this.bassSaw(t, B.root - 12 + oct, sd * 1.7, 0.26, 700);
    }
    if (L.pad && s === 0) this.pad(t, B.pad, sd * 16, 0.045, P.type === 'intro' ? 1000 : 1800);
    if (L.arp) {
      const tones = [B.pad[0], B.pad[1], B.pad[2], B.pad[0] + 12, B.pad[1] + 12, B.pad[2] + 12];
      const mode = P.sv.arpMode;
      let idx;
      if (mode === 0) idx = s % 6;
      else if (mode === 1) idx = 5 - (s % 6);
      else if (mode === 2) { const k = s % 10; idx = k < 6 ? k : 10 - k; }
      else idx = hash(bar, s, this.def.seed) % 6;
      this.pluck(t, tones[idx] + 12, sd * 0.9, 0.06, 'square');
    }
    if (L.lead) this._lead(B, s, t, bar, 12, (tt, m, d, p) => this.lead(tt, m, d, p, P.sv.leadType), 0.075);
  }

  _calle(B, s, t, bar) {
    const P = B.P, L = P.L, sd = this.stepDur;
    // dembow: kick on the beat, snare/rim on 3, 6, 11, 14
    if (L.kick && s % 4 === 0) this.kick(t, 1, 125, 42, 0.32, 0.06);
    if (L.snare) {
      if (B.fill && s >= 8 && s % 2 === 0) this.tom(t, [330, 290, 250, 210][(s - 8) / 2], 0.4);
      if (s === 3 || s === 6 || s === 11 || s === 14) { this.clap(t, 0.32); if (P.v.rim) this.rim(t, 0.25); else this.snare(t, 0.25, false, 230); }
    }
    if (L.hat) {
      if (s % 4 === 2) this.hat(t, P.v.openHat && s === 14, 0.16);
      else if (P.v.hat16 && s % 2 === 1) this.hat(t, false, 0.06);
    }
    if (L.perc && P.v.shaker) this.shaker(t, s % 2 ? 0.05 : 0.08);
    if (P.type === 'break' && B.last && s === 0) this.riser(t, sd * 16, 0.12);
    // 808 sub bass following the kick/dembow pattern with slides
    if (L.bass) {
      const pat = [[0, 3, 6, 8, 11, 14], [0, 3, 8, 11], [0, 6, 8, 14]][P.sv.tresillo];
      if (pat.includes(s)) {
        const slide = s === 14 && B.nextRoot !== B.root;
        this.sub808(t, (slide ? B.nextRoot : B.root) - 12, sd * (s === 14 ? 2 : 2.6), 0.42, slide ? B.root - 12 : 0);
      }
    }
    // marimba plucks on a tresillo-ish pattern
    if (L.arp) {
      const pp = [0, 3, 6, 10, 12];
      const k = pp.indexOf(s);
      if (k >= 0) this.marimba(t, B.pad[(k + (bar & 1)) % 3] + 12, 0.13);
    }
    if (L.pad && s === 0 && P.type !== 'verse') this.pad(t, B.pad, sd * 16, 0.03, 900);
    if (L.lead) this._lead(B, s, t, bar, 12, this.whistle, 0.06);
  }

  _brisa(B, s, t, bar) {
    const P = B.P, L = P.L, sd = this.stepDur;
    if (L.kick && (s === 0 || s === 10 || (P.v.ghost && s === 7))) this.kick(t, s === 7 ? 0.5 : 0.75, 100, 44, 0.35, 0.05);
    if (L.snare) {
      if (s === 4 || s === 12) this.snare(t, 0.32, false, 175);
      else if (P.v.ghost && (s === 15 || s === 9)) this.snare(t, 0.08, false, 175);
    }
    if (L.hat && s % 2 === 0) this.hat(t, false, 0.06 + (hash(bar, s) % 100) / 1600);
    if (L.perc && P.v.rim && s === 14) this.rim(t, 0.14);
    // jazzy chords on the downbeat, sometimes anticipated
    if (L.keys) {
      const hit = s === 0 || (P.v.anticip && s === 14 && !B.last);
      if (hit) {
        const notes = s === 14 ? this.barInfo(bar + 1).pad : B.pad;
        const dur = s === 0 ? sd * (P.v.anticip ? 13 : 15) : sd * 2;
        for (let k = 0; k < notes.length; k++) this.epiano(t + k * 0.018, notes[k], dur, 0.05);
      }
    }
    if (L.bass) {
      if (s === 0) this.bassLofi(t, B.root - 12, sd * 6);
      else if (s === 8) this.bassLofi(t, B.root - 12 + 7, sd * 4, 0.3);
      else if (s === 14) this.bassLofi(t, B.nextRoot - 12 - 1, sd * 1.8, 0.24);
    }
    if (L.lead) this._lead(B, s, t, bar, 12, this.flute, 0.07);
  }

  // ---- house: club tracks ---------------------------------------------------
  // glassy two-operator bell, the voice of the Medusa
  bell(t, m, dur, peak = 0.1) {
    const A = this.A, c = A.ctx, f = mtof(m);
    const car = c.createOscillator(); car.frequency.value = f;
    const mod = c.createOscillator(); mod.frequency.value = f * 3.51;
    const mi = c.createGain(); mi.gain.setValueAtTime(f * 2.6, t); mi.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.28);
    mod.connect(mi); mi.connect(car.frequency);
    const g = c.createGain(), rel = 0.1 + dur * 0.7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.003); g.gain.setTargetAtTime(0, t + 0.02, rel);
    car.connect(g); g.connect(this.fx);
    const end = t + rel * 6;
    car.start(t); mod.start(t); car.stop(end); mod.stop(end);
    A._voices++;
    car.onended = () => { A._voices--; car.disconnect(); mod.disconnect(); mi.disconnect(); g.disconnect(); };
  }
  // short chord hit: saw + square through a snapping filter
  stab(t, notes, dur, peak, cut) {
    for (let k = 0; k < notes.length; k++) {
      const f = mtof(notes[k]);
      this.A.tone(k % 2 ? this.fL : this.fR, t, { type: 'sawtooth', f, detune: k % 2 ? 7 : -7, dur, a: 0.003, peak, filt: { type: 'lowpass', f: cut, f2: cut * 0.22, glide: dur, Q: 2.5 } });
      this.A.tone(k % 2 ? this.sR : this.sL, t, { type: 'square', f: f * 0.5, detune: k % 2 ? -5 : 5, dur: dur * 0.8, a: 0.003, peak: peak * 0.4, filt: { type: 'lowpass', f: cut * 0.6, f2: cut * 0.2, glide: dur, Q: 1 } });
    }
  }
  // wordless voice: saw through three formants, vowel glides from v0 to v1
  voice(t, m, dur, peak, v0 = 'a', v1 = v0, from = 0, out = this.fx) {
    const A = this.A, c = A.ctx, f = mtof(m), end = t + dur + 0.25;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.06, dur * 0.3));
    g.gain.setValueAtTime(peak, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
    const nodes = [g], F0 = VOWELS[v0], F1 = VOWELS[v1], amp = [1, 0.62, 0.26], fs = [];
    for (let k = 0; k < 3; k++) {
      const b = c.createBiquadFilter(), a = c.createGain(); b.type = 'bandpass'; b.Q.value = 7 + k * 3;
      b.frequency.setValueAtTime(F0[k] * 1.12, t); b.frequency.linearRampToValueAtTime(F1[k] * 1.12, t + dur * 0.7);
      a.gain.value = amp[k] * 2.4; b.connect(a); a.connect(g); fs.push(b); nodes.push(b, a);
    }
    const os = [];
    for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.setValueAtTime(from ? mtof(from) : f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
      if (dur > 0.3) this.vib.connect(o.detune);
      for (const b of fs) o.connect(b);
      o.start(t); o.stop(end); os.push(o);
    }
    g.connect(out);
    A._voices += 2;
    os[0].onended = () => {
      A._voices -= 2;
      for (const o of os) { if (dur > 0.3) { try { this.vib.disconnect(o.detune); } catch (e) {} } o.disconnect(); }
      for (const n of nodes) n.disconnect();
    };
  }
  conga(t, f, peak = 0.3, slap = 0) {
    const out = f > 230 ? this.dL : f > 180 ? this.dR : this.drums;
    this.A.tone(out, t, { f: f * 1.12, f2: f, glide: 0.04, dur: slap ? 0.09 : 0.2, peak, a: 0.001 });
    this.A.noise(out, t, { dur: slap ? 0.035 : 0.015, peak: peak * (slap ? 0.9 : 0.3), filt: { type: 'bandpass', f: slap ? 2600 : 1400, Q: 1.2 } });
  }
  ride(t, peak = 0.05) {
    this.A.noise(this.dL, t, { dur: 0.3, peak, filt: { type: 'bandpass', f: 8600, Q: 1.6 }, filt2: { type: 'highpass', f: 6000 } });
    this.A.tone(this.drums, t, { type: 'square', f: 5230, dur: 0.12, peak: peak * 0.16, filt: { type: 'highpass', f: 5000 } });
  }
  impact(t) { // the drop
    this.A.noise(this.drums, t, { dur: 2.2, a: 0.002, peak: 0.28, filt: { type: 'highpass', f: 4200, f2: 7000, glide: 1.6 } });
    this.A.tone(this.drums, t, { f: 90, f2: 28, glide: 0.9, dur: 1.2, peak: 0.5, shaper: this.A.curveSoft });
  }

  _house(B, s, t, bar) {
    const P = B.P, d = this.def, sd = this.stepDur, T = P.type, bis = B.bis;
    const drop = T === 'drop' || T === 'drop2', groove = T === 'groove' || T === 'verse', build = T === 'build', brk = T === 'break', intro = T === 'intro';
    const beat = s % 4 === 0, off = s % 4 === 2, last = bis === 7;
    // -- sweep of the whole synth bus: closed in the groove, opening through the build
    if (s === 0 && this.sweep) {
      const open = d.bright ? 1.35 : 1;
      const at = (b) => (drop ? 9500 : build ? 500 * Math.pow(13, b / 8) : groove ? 1500 + b * 260 : brk ? 5200 - Math.abs(b - 4) * 500 : 900 + b * 200) * open;
      const f = this.sweep.frequency; f.cancelScheduledValues(t); f.setValueAtTime(at(bis), t); f.linearRampToValueAtTime(at(bis + 1), t + sd * 16);
    }
    if (T === 'drop' && bis === 0 && s === 0) this.impact(t);
    // -- drums
    const silentEnd = build && last;                              // the bar of air before the drop
    if (beat && (drop || groove || (build && bis < 6) || (intro && bis >= 4)) && !(last && s === 12 && drop)) this.kick(t, 0.74, 185, 49, 0.24, 0.06);
    if ((s === 4 || s === 12) && (drop || (groove && bis >= 2) || (build && bis < 6))) { this.clap(t, 0.62); if (drop) this.snare(t, 0.24, false, 210); }
    if (off && (drop || groove || (intro && bis >= 2))) this.hat(t, true, drop ? 0.34 : 0.24);
    if (!off && !brk && !silentEnd && (drop || bis >= 4 || !groove)) this.hat(t, false, [0.1, 0.16, 0, 0.19][s % 4] * (build ? 0.8 : 1));
    if (T === 'drop2' && !beat && s % 2 === 0) this.ride(t, 0.13);
    if (!brk && !silentEnd) this.shaker(t, [0.11, 0.07, 0.16, 0.09][s % 4]);
    if (d.perc && !silentEnd && !brk) {                             // hand drums, the coast in the warehouse
      const c = [[2, 208, 0], [5, 262, 1], [6, 208, 0], [10, 262, 0], [11, 262, 1], [13, 156, 0]].find((q) => q[0] === s);
      if (c && (hash(bar >> 1, s, d.seed) % 5)) this.conga(t, c[1], intro ? 0.3 : 0.25, c[2]);
      if (bar % 2 && (s === 3 || s === 9 || s === 14)) this.rim(t, 0.16);
    }
    if (last && drop && s >= 12) this.tom(t, [220, 185, 150, 120][s - 12], 0.3);
    // -- build: roll that doubles, rising noise, a bar of nothing but voice
    if (build) {
      const every = bis < 4 ? 4 : bis < 6 ? 2 : 1;
      if (!silentEnd && s % every === 0) this.snare(t, 0.07 + (bis * 16 + s) * 0.0019, false, 180 + bis * 14);
      if (bis === 3 && s === 0) this.riser(t, sd * 64, 0.1);
      if (silentEnd && (s === 0 || s === 6)) this.clap(t, 0.3);
    }
    // -- bass: between the kicks, so that both are heard
    if (drop || (groove && bis >= 0) || (build && bis < 4)) {
      const pat = d.bright ? { 2: 0, 3: 0, 6: 12, 7: 0, 10: 0, 11: 0, 14: 12, 15: 0 } : P.sv.kick2 ? { 2: 0, 5: 0, 6: 12, 10: 0, 13: 7, 14: 0 } : { 2: 0, 3: 0, 6: 0, 10: 0, 11: 12, 14: 0, 15: 7 };
      const o = pat[s];
      if (o !== undefined) {
        const m = (s >= 14 && B.nextRoot !== B.root && o === 0 ? B.nextRoot : B.root) + o;
        const len = sd * (s % 4 === 2 ? 1.7 : 0.95), lo = m - 24 < 28 ? m - 12 : m - 24;
        this.A.tone(this.low, t, { type: 'sine', f: mtof(lo), dur: 0.06, hold: len * 0.8, a: 0.004, peak: 0.2 });
        this.A.tone(this.low, t, { type: 'sawtooth', f: mtof(lo + 12), dur: len, a: 0.003, peak: 0.24, filt: { type: 'lowpass', f: d.bright ? 2400 : 1500, f2: 220, glide: len, Q: d.bright ? 7 : 4 } });
      }
    }
    // -- harmony
    const nine = B.pad.concat(B.tones[0] + 14 > 76 ? B.tones[0] + 2 : B.tones[0] + 14);
    const pats = [[0, 3, 6, 10, 13], [2, 5, 8, 11, 14], [0, 3, 7, 10, 14]];
    if ((drop || groove || build) && !silentEnd && pats[P.sv.tresillo].includes(s)) this.stab(t, nine, sd * (s % 2 ? 1.1 : 1.7), drop ? 0.13 : 0.11, d.bright ? 7500 : 6200);
    if ((brk || intro || T === 'drop2') && s === 0) this.pad(t, nine, sd * 16, brk ? 0.05 : 0.026, brk ? 3200 : 2400);
    if (brk && s === 0 && bis % 2 === 0) this.A.tone(this.low, t, { f: mtof(B.root - 12), dur: 1.2, a: 0.05, hold: sd * 10, peak: 0.14 });
    // -- hook
    if (d.sing) {
      if (T === 'verse' || drop || (brk && bis >= 2)) this._lead(B, s, t, bar, drop ? 0 : -12, this._sing, drop ? 0.27 : 0.25);
      if (T === 'drop2') this._lead(B, s, t, bar, 12, this.bell, 0.06);
    } else if (drop || (brk && bis >= 2) || (groove && bis >= 4) || (build && bis < 7)) {
      this._lead(B, s, t, bar, 12, this.bell, drop ? 0.12 : 0.095);
      if (T === 'drop2') this._lead(B, s, t, bar, 0, this._saws, d.bright ? 0.08 : 0.045);
    }
    if (brk && s % 2 === 0) this.pluck(t, nine[(s / 2 + bis) % nine.length] + 12, sd * 1.2, 0.06, 'triangle');
    if (d.vox && ((T === 'drop2' && bar % 2 && (s === 8 || s === 11 || s === 14)) || (silentEnd && s === 8))) {
      const m = B.pad[s === 11 ? 2 : 1]; this.voice(t, m, silentEnd ? sd * 6 : sd * 1.6, 0.24, s === 11 ? 'o' : 'e', 'a');
    }
  }
  _saws(t, m, dur, peak) { this.lead(t, m, dur, peak, 'sawtooth'); }
  _sing(t, m, dur, peak) {
    while (m > 76) m -= 12;
    const vs = ['a', 'o', 'e', 'a', 'u'], k = hash(Math.round(m), this._sung = (this._sung | 0) + 1) % 5;
    this.voice(t, m, dur, peak, vs[k], vs[(k + 2) % 5], this._from && Math.abs(this._from - m) < 6 ? this._from : 0);
    this._from = m;
  }

  // ---- title theme: slow, wide, one melody ------------------------------------
  _theme(B, s, t, bar) {
    const P = B.P, T = P.type, sd = this.stepDur, bis = B.bis, full = T === 'chorus';
    if (s === 0) {
      this.pad(t, B.pad, sd * 16, 0.05, T === 'intro' ? 900 + bis * 150 : full ? 3000 : 2200);
      this.A.tone(this.low, t, { f: mtof(B.root - 12), a: 0.03, hold: sd * 11, dur: 0.6, peak: 0.1 });
      this.A.tone(this.low, t, { type: 'triangle', f: mtof(B.root), a: 0.02, hold: sd * 9, dur: 0.6, peak: 0.05 });
    }
    const arp = [0, 2, 1, 3, 2, 4, 3, 1], n = B.pad.concat(B.pad[0] + 12);
    if (s % 2 === 0 && !(T === 'intro' && bis < 4)) this.pluck(t, n[arp[s / 2] % n.length] + 12, sd * 1.8, full ? 0.1 : 0.075, 'triangle');
    if (full || (T === 'verse' && bis >= 4)) {
      if (s === 0 || s === 10) this.kick(t, 0.5, 95, 42, 0.4, 0.06);
      if (s === 8) { this.snare(t, 0.16, true, 170); }
      this.shaker(t, s % 4 === 2 ? 0.13 : 0.06);
    }
    if (T === 'verse') this._lead(B, s, t, bar, 0, this._keysLead, 0.13);
    else if (full) { this._lead(B, s, t, bar, 0, this._keysLead, 0.08); this._lead(B, s, t, bar, 12, this.flute, 0.12); }
    else if (T === 'break' && s === 0 && bis % 2 === 0) B.pad.forEach((m, k) => this.epiano(t + k * 0.09, m, sd * 20, 0.05));
  }
  _keysLead(t, m, dur, peak) { this.epiano(t, m, dur, peak); this.epiano(t + 0.012, m + 12, dur * 0.7, peak * 0.35); }

  jingle(t) {
    const A = this.A, id = this.def.id;
    if (this.style === 'house') {
      [69, 76, 81, 83, 88].forEach((m, k) => this.bell(t + k * 0.075, m, 0.4, 0.09));
      this.voice(t + 0.42, 69, 0.5, 0.16, 'e', 'a');
    } else if (id === 'neon') {
      [57, 60, 64, 69, 72].forEach((m, k) => this.pluck(t + k * 0.07, m + 12, 0.3, 0.1, 'sawtooth'));
      this.pad(t + 0.35, [57, 64, 69, 72], 0.6, 0.05, 2200);
      A.noise(this.drums, t, { dur: 0.45, a: 0.3, peak: 0.08, lin: true, filt: { type: 'bandpass', f: 800, f2: 7000, glide: 0.4, Q: 2 } });
    } else if (id === 'calle') {
      for (let k = 0; k < 3; k++) {
        const tt = t + k * 0.16;
        for (const det of [-14, 0, 13]) A.tone(this.synth, tt, { type: 'sawtooth', f: 466, f2: 430, glide: 0.12, detune: det, dur: 0.05, hold: k === 2 ? 0.22 : 0.08, peak: 0.06, filt: { type: 'lowpass', f: 3200 } });
      }
      this.kick(t + 0.48, 1, 125, 40, 0.5);
    } else {
      this.epiano(t, 76, 0.6, 0.09); this.epiano(t + 0.16, 83, 0.9, 0.08); this.epiano(t + 0.32, 79, 1.1, 0.06);
    }
  }
}

// ---------------------------------------------------------------------------
// Aircraft: one synthesis voice per audible aircraft (Telmo's own one plus the two loudest around him)
// ---------------------------------------------------------------------------
// ref: metres at full level · max: hearing range · level: output trim, own cabin / chase
const AIR_PROFILES = {
  // four cylinders, fixed two-blade propeller: firing rate and blade rate are the same note
  avioneta: { kind: 'prop', idle: 780, max: 2550, cyl: 4, blades: 2, rough: 0.34, rasp: 0.5, cut: 2600, ref: 26, max_d: 620, level: 1 },
  // six cylinders, three blades, high revs: harder, higher, with a snarl
  acrobata: { kind: 'prop', idle: 860, max: 2800, cyl: 6, blades: 3, rough: 0.5, rasp: 0.85, cut: 3600, ref: 30, max_d: 700, level: 1.0 },
  reactor: { kind: 'jet', fan: 2350, core: 6100, roar: 1, ref: 55, max_d: 950, level: 1 },
  airliner: { kind: 'jet', fan: 1650, core: 4700, roar: 1.5, ref: 90, max_d: 1400, level: 1.1 },
  // rotor: blade passes per second · tail: tail rotor blade rate
  heli: { kind: 'heli', rotor: 13.2, tail: 86, tone: 0.6, heavy: 0, turb: 3300, ref: 34, max_d: 700, level: 1 },
  heliPesado: { kind: 'heli', rotor: 17.6, tail: 52, tone: 0.35, heavy: 1, turb: 2500, ref: 46, max_d: 900, level: 0.9 },
};
const airProfile = (v) => AIR_PROFILES[v.type] || (v.air?.kind === 'heli' ? AIR_PROFILES.heli : /jet|liner|reactor/i.test(String(v.type)) ? AIR_PROFILES.airliner : AIR_PROFILES.avioneta);

class AirVoice {
  constructor(A, v) {
    const c = A.ctx, P = airProfile(v);
    this.A = A; this.P = P; this.v = v; this.src = []; this.n = clamp(v.air?.rotor ?? 1, 0, 1); this.rot = this.n; this.hum = 0; this.dop = 1;
    // sum -> body -> tone (cabin / distance) -> level -> pan, plus a short delay: the reflection from the ground
    this.sum = A._gain(1);
    this.body = A._filter('lowshelf', 140, 1); this.body.gain.value = 0;
    this.tone = A._filter('lowpass', 6000, 0.5);
    this.out = A._gain(0); this.pan = c.createStereoPanner();
    this.ref = c.createDelay(0.05); this.ref.delayTime.value = 0.004; this.refG = A._gain(0);
    this.sum.connect(this.body); this.body.connect(this.tone); this.tone.connect(this.out);
    this.tone.connect(this.ref); this.ref.connect(this.refG); this.refG.connect(this.out);
    this.out.connect(this.pan);
    this.send = A._gain(0); this.pan.connect(this.send); this.send.connect(A.verbIn);
    this.pan.connect(v === A._lastVeh ? A.engineBus : A.outBus);
    // slow irregular drift: nothing mechanical holds a perfect note
    const w = c.createBufferSource(); w.buffer = A.buf.wander; w.loop = true; w.start(c.currentTime, Math.random() * 7); this.src.push(w);
    this.wander = A._gain(P.kind === 'prop' ? 16 : 7); w.connect(this.wander);
    // air over the airframe
    const wn = this._noise('pink'); this.windBP = A._filter('bandpass', 500, 0.5); this.windG = A._gain(0);
    wn.connect(this.windBP); this.windBP.connect(this.windG); this.windG.connect(this.sum);
    // wheels on the runway
    const rn = this._noise('brown'); this.rollLP = A._filter('lowpass', 180, 0.8); this.rollG = A._gain(0);
    rn.connect(this.rollLP); this.rollLP.connect(this.rollG); this.rollG.connect(this.sum);
    // gear motor
    const gm = this._osc('sawtooth', 190), gl = A._filter('bandpass', 760, 1.6); this.gearG = A._gain(0); gm.connect(gl); gl.connect(this.gearG); this.gearG.connect(this.sum);
    this['_' + P.kind](P);
    this.lastGear = v.air?.gear ?? 1;
  }
  _osc(type, f, wave) {
    const o = this.A.ctx.createOscillator(); if (wave) o.setPeriodicWave(wave); else o.type = type;
    o.frequency.value = f; this.wander?.connect(o.detune); o.start(); this.src.push(o); return o;
  }
  _noise(type, rate = 1) { const n = this.A._loopNoise(type, rate); this.src.push(n); return n; }

  _prop(P) {
    const A = this.A, c = A.ctx;
    const mix = A._gain(0.55), sh = c.createWaveShaper(); sh.curve = driveCurve(1.4 + P.rasp);
    mix.connect(sh); this.bark = A._filter('peaking', 420, 0.9); this.bark.gain.value = 5;
    this.bright = A._filter('lowpass', 1200, 0.7); sh.connect(this.bark); this.bark.connect(this.bright); this.bright.connect(this.sum);
    // engine: one period = one full cycle (two turns), so uneven cylinders give the half orders of a real one
    this.eng = this._osc('', 20, A._wave('eng' + P.cyl, 64, (n) => (n % P.cyl === 0 ? Math.pow(n / P.cyl, -0.75) : P.rough * Math.pow(n, -0.55) * (0.4 + 0.6 * (hash(n, P.cyl) % 100) / 100))));
    this.engG = A._gain(0.6); this.eng.connect(this.engG); this.engG.connect(mix);
    // propeller: blade passes with many harmonics (tips close to the speed of sound)
    const pw = A._wave('prop', 40, (n) => Math.pow(n, -0.55) * Math.exp(-n / 22));
    this.pr = this._osc('', 40, pw); this.prG = A._gain(0.4); this.pr.connect(this.prG); this.prG.connect(mix);
    this.pr2 = this._osc('', 40, pw); this.pr2.detune.value = 6; this.pr2G = A._gain(0.16); this.pr2.connect(this.pr2G); this.pr2G.connect(mix);
    // chopped air: noise that breathes at the blade rate
    const n = this._noise('pink'); this.nBP = A._filter('bandpass', 900, 0.5); const am = A._gain(0.5); this.nG = A._gain(0);
    const d = A._gain(0.5); this.pr.connect(d); d.connect(am.gain);
    n.connect(this.nBP); this.nBP.connect(am); am.connect(this.nG); this.nG.connect(this.sum);
    // exhaust
    const ex = this._noise('brown'); const eam = A._gain(0.45); const ed = A._gain(0.55); this.eng.connect(ed); ed.connect(eam.gain);
    this.exLP = A._filter('lowpass', 420, 0.8); this.exG = A._gain(0); ex.connect(this.exLP); this.exLP.connect(eam); eam.connect(this.exG); this.exG.connect(this.sum);
  }
  _jet() {
    const A = this.A, c = A.ctx;
    // jet mixing noise: a deep roar, a middle tear and the hiss of the bypass
    const b = this._noise('brown'), p = this._noise('pink', 0.93), w = this._noise('white');
    this.r1 = A._filter('lowpass', 160, 0.6); this.g1 = A._gain(0); b.connect(this.r1); this.r1.connect(this.g1);
    this.r2 = A._filter('bandpass', 620, 0.45); this.g2 = A._gain(0); p.connect(this.r2); this.r2.connect(this.g2);
    this.r3 = A._filter('bandpass', 3400, 0.5); this.g3 = A._gain(0); w.connect(this.r3); this.r3.connect(this.g3);
    // crackle: the roar tears irregularly at high power
    const cr = this._noise('brown', 0.35), cl = A._filter('lowpass', 38, 0.7); this.crk = A._gain(0); const am = A._gain(1);
    cr.connect(cl); cl.connect(this.crk); this.crk.connect(am.gain);
    this.g1.connect(am); this.g2.connect(am);
    const sh = c.createWaveShaper(); sh.curve = driveCurve(1.5); am.connect(sh); sh.connect(this.sum); this.g3.connect(this.sum);
    // fan and compressor
    const fw = A._wave('fan', 5, (n) => [0, 1, 0.42, 0.2, 0.12, 0.06][n]);
    this.f1 = this._osc('', 900, fw); this.f2 = this._osc('', 905, fw); this.f2.detune.value = 9;
    this.fG = A._gain(0); this.f1.connect(this.fG); this.f2.connect(this.fG); this.fG.connect(this.sum);
    this.co = this._osc('sine', 3000); this.cG = A._gain(0); this.co.connect(this.cG); this.cG.connect(this.sum);
    // buzz-saw at take-off power
    this.bz = this._osc('sawtooth', 90); const bb = A._filter('bandpass', 1050, 0.8); this.bG = A._gain(0); this.bz.connect(bb); bb.connect(this.bG); this.bG.connect(this.sum);
  }
  _heli(P) {
    const A = this.A, c = A.ctx;
    // main rotor: twelve different blade passes in a loop whose speed is the speed of the rotor
    const s = c.createBufferSource(); s.buffer = A._slap(P.heavy); s.loop = true; s.playbackRate.value = 0.05; s.start(c.currentTime, Math.random()); this.src.push(s); this.slap = s;
    this.slLP = A._filter('lowpass', 900, 0.6); this.slG = A._gain(0); const sh = c.createWaveShaper(); sh.curve = driveCurve(1.7);
    s.connect(sh); sh.connect(this.slLP); this.slLP.connect(this.slG); this.slG.connect(this.sum);
    // downwash, breathing with the blades (the loop itself modulates it)
    const n = this._noise('pink'), am = A._gain(0.45); const d = A._gain(0.8); s.connect(d); d.connect(am.gain);
    this.wBP = A._filter('bandpass', 520, 0.45); this.wG = A._gain(0); n.connect(this.wBP); this.wBP.connect(am); am.connect(this.wG); this.wG.connect(this.sum);
    // tail rotor: a nasal hum
    this.tl = this._osc('', 20, A._wave('tail', 18, (k) => Math.pow(k, -0.8) * (k % 2 ? 1 : 0.7)));
    const tb = A._filter('peaking', 340, 1.2); tb.gain.value = 6; const tl = A._filter('lowpass', 1500, 0.6); this.tG = A._gain(0);
    this.tl.connect(tb); tb.connect(tl); tl.connect(this.tG); this.tG.connect(this.sum);
    // turbine and gearbox
    this.tu = this._osc('sine', 500); this.tu2 = this._osc('triangle', 510); this.tuG = A._gain(0); this.tu.connect(this.tuG); this.tu2.connect(this.tuG); this.tuG.connect(this.sum);
    this.gb = this._osc('triangle', 100); this.gbG = A._gain(0); this.gb.connect(this.gbG); this.gbG.connect(this.sum);
    const e = this._noise('white'); this.eBP = A._filter('bandpass', 1500, 0.6); this.eG = A._gain(0); e.connect(this.eBP); this.eBP.connect(this.eG); this.eG.connect(this.sum);
  }

  /** own: 1 = Telmo flies it and the camera is with him .. 0 = heard from outside; cabin: camera in the cockpit */
  update(dt, t, own, cabin, S, dop) {
    const A = this.A, P = this.P, v = this.v, a = v.air || {}, set = (p, x, tc = 0.06) => A._setP(p, x, t, tc);
    const dead = v.wrecked || v.exploded || (v.health !== undefined && v.health <= 0);
    const vx = v.velocity?.x || 0, vy = v.velocity?.y || 0, vz = v.velocity?.z || 0;
    const spd = a.airspeed ?? Math.hypot(vx, vy, vz), ground = a.onGround ?? false;
    const thr = dead ? 0 : clamp(a.throttle ?? 0.6, 0, 1), rot = dead ? 0 : clamp(a.rotor ?? 1, 0, 1);
    this.rot = damp(this.rot, rot, 6, dt); this.dop = damp(this.dop, dop, 5, dt);
    const R = this.rot, D = this.dop, sick = v.health !== undefined && v.maxHealth ? v.health / v.maxHealth < 0.3 : v.health !== undefined && v.health < 250;
    const miss = sick && Math.random() < 0.12 ? 0.45 : 1;
    if (P.kind === 'prop') {
      // rpm: the pilot's lever, loaded by the climb and unloaded by the dive
      const want = Math.pow(thr, 0.75) * 0.9 + clamp(spd / 95, 0, 1) * 0.1 * (0.4 + 0.6 * thr) + clamp(-vy / 40, 0, 0.12);
      this.n = damp(this.n, want, want > this.n ? 3.2 : 2.2, dt);
      const rpm = (P.idle + (P.max - P.idle) * this.n) * Math.pow(R, 0.8) * (miss < 1 ? 0.93 : 1), rev = (rpm / 60) * D, on = smoothstep(0.02, 0.25, R);
      set(this.eng.frequency, Math.max(1, rev / 2)); set(this.pr.frequency, Math.max(1, rev * P.blades)); set(this.pr2.frequency, Math.max(1, rev * P.blades));
      set(this.engG.gain, (0.55 + 0.25 * thr) * on * miss); set(this.prG.gain, (0.12 + 0.42 * this.n) * on); set(this.pr2G.gain, 0.2 * this.n * on);
      set(this.bright.frequency, (420 + P.cut * (0.25 * this.n + 0.6 * this.n * this.n)) * D);
      set(this.nBP.frequency, 500 + 900 * this.n); set(this.nG.gain, (0.1 + 0.75 * this.n) * on);
      set(this.exLP.frequency, 220 + 500 * thr); set(this.exG.gain, (0.5 + 0.9 * thr) * on * miss);
      // it catches: coughs while the propeller gathers speed
      if (rot > 0.03 && R < 0.55 && rot >= R - 0.01 && Math.random() < dt * 9) A._backfireTo(this.sum, t, 1, 0.3);
    } else if (P.kind === 'jet') {
      const want = 0.22 * R + 0.78 * thr * R;                       // spool speed: turbines follow slowly
      this.n = damp(this.n, want, want > this.n ? 1.1 : 0.7, dt);
      const n = this.n, n2 = n * n, back = clamp(this.aspect ?? 0, -1, 1), rear = 0.75 + 0.35 * back, front = 0.8 - 0.45 * back;
      set(this.r1.frequency, (90 + 330 * n) * D); set(this.g1.gain, (0.25 * n + 2.1 * n2) * P.roar * rear);
      set(this.r2.frequency, (320 + 620 * n) * D); set(this.g2.gain, (0.12 * n + 1.35 * n2) * P.roar * rear);
      set(this.r3.frequency, 2400 + 2600 * n); set(this.g3.gain, 0.012 * n + 0.05 * n2);
      set(this.crk.gain, 9 * smoothstep(0.7, 1, n));
      const N1 = 0.32 + 0.68 * n;
      set(this.f1.frequency, P.fan * N1 * D); set(this.f2.frequency, P.fan * N1 * D); set(this.fG.gain, smoothstep(0.03, 0.2, n) * (0.028 + 0.02 * (1 - n)) * front);
      set(this.co.frequency, P.core * (0.4 + 0.6 * n) * D); set(this.cG.gain, smoothstep(0.02, 0.15, n) * 0.012 * front);
      set(this.bz.frequency, (40 + 85 * n) * D); set(this.bG.gain, 0.11 * smoothstep(0.6, 1, n) * front);
    } else {
      this.n = damp(this.n, thr, 4, dt);
      const n = this.n, on = smoothstep(0.04, 0.6, R), hor = Math.hypot(vx, vz);
      // blade slap: heavy collective, and above all descending into its own wake
      const wake = smoothstep(1.5, 6, -vy) * smoothstep(4, 14, hor) * (1 - smoothstep(35, 60, hor)), load = clamp(0.25 + 0.4 * n + 0.45 * wake + 0.15 * smoothstep(25, 60, hor) + Math.abs(a.bank || 0) * 0.25, 0, 1.2);
      const rate = R * (0.98 + 0.04 * n);
      set(this.slap.playbackRate, Math.max(0.03, rate * D)); set(this.slLP.frequency, (500 + 2600 * load * on) * (0.5 + 0.5 * R)); set(this.slG.gain, (0.42 + 0.55 * load) * on);
      set(this.wBP.frequency, 300 + 420 * R + 200 * n); set(this.wG.gain, (0.7 + 0.9 * n) * on);
      set(this.tl.frequency, Math.max(1, P.tail * rate * D)); set(this.tG.gain, P.tone * 0.3 * on);
      const tr = Math.pow(R, 0.45); // the turbine is up long before the rotor
      set(this.tu.frequency, P.turb * (0.25 + 0.75 * tr) * D); set(this.tu2.frequency, P.turb * 1.012 * (0.25 + 0.75 * tr) * D); set(this.tuG.gain, smoothstep(0.01, 0.12, R) * (0.018 - 0.008 * R));
      set(this.gb.frequency, Math.max(1, 610 * R * D)); set(this.gbG.gain, 0.016 * on);
      set(this.eBP.frequency, 900 + 900 * tr); set(this.eG.gain, smoothstep(0.01, 0.2, R) * (0.05 + 0.06 * n) * miss);
    }
    const w = clamp(spd / 90, 0, 1.3);
    set(this.windBP.frequency, (260 + spd * 9) * D, 0.15); set(this.windG.gain, Math.pow(w, 1.6) * (P.kind === 'jet' ? 0.5 : 0.75), 0.15);
    const roll = ground ? smoothstep(1, 40, spd) : 0;
    set(this.rollLP.frequency, 110 + spd * 5); set(this.rollG.gain, roll * 1.5 * own, ground ? 0.1 : 0.03);
    if (ground && own > 0.5 && spd > 4) { // joints between the slabs
      this.joint = (this.joint || 0) + spd * dt;
      if (this.joint > 7.5) { this.joint = 0; A.tone(this.sum, t, { f: 78, f2: 44, dur: 0.09, peak: 0.25 * roll }); }
    }
    const g = a.gear ?? 1; if (Math.abs(g - this.lastGear) > 1e-4) this.gearT = 0.25;
    const moving = (this.gearT = (this.gearT || 0) - dt) > 0;
    if (own > 0.5 && moving !== !!this.gearOn) { this.gearOn = moving; A._play('clunk', { volume: moving ? 0.5 : 0.8 }, true); }
    set(this.gearG.gain, moving ? 0.16 * own : 0, 0.08); this.lastGear = g;
    // -- where it is heard from
    const lpOut = S.lp || 9000, shelf = cabin ? 5 : P.kind === 'heli' ? 3 : 2;
    set(this.body.gain, lerp(0, shelf, own), 0.15);
    set(this.tone.frequency, cabin ? (P.kind === 'jet' ? 900 : 1250) : lerp(lpOut, 7000, own), 0.12);
    set(this.out.gain, AIR_LEVEL[P.kind] * P.level * lerp(S.gain * AIR_FAR, cabin ? 0.95 : 0.8, own), 0.09);
    set(this.pan.pan, S.pan * (1 - own), 0.08);
    set(this.send.gain, (1 - own) * 0.2, 0.3);
    set(this.refG.gain, (1 - own) * 0.45, 0.3);
    if (own < 1) { const hs = Math.max(1, (v.position?.y || 0) + 1.5), hl = Math.max(1, A._lis.py); set(this.ref.delayTime, clamp((2 * hs * hl) / (Math.max(8, S.d) * 343), 0.0004, 0.03), 0.08); }
  }
  stop(tc = 0.25) {
    if (this.dead) return; this.dead = true;
    const t = this.A.ctx.currentTime, end = t + tc * 6 + 0.05;
    this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, tc);
    for (const s of this.src) { try { s.stop(end); } catch (e) {} }
    this.A._later(() => { try { this.pan.disconnect(); this.send.disconnect(); this.wander.disconnect(); this.out.disconnect(); } catch (e) {} }, tc * 6 + 0.3);
  }
}
const AIR_LEVEL = { prop: 0.52, jet: 0.32, heli: 0.74 };   // Telmo's own
const AIR_FAR = 1.7;                                    // others: a low pass must stand out over the traffic

// ---------------------------------------------------------------------------
// Rooms: acoustics and tone by kind of interior
// ---------------------------------------------------------------------------
// wet: reverb level of sounds in the room · live: how long it rings for its size · floor: surface of the steps
// beds: { n: noise, t: filter, f, q, g, lfo: [rate, depth 0..1] } | { hum: Hz, g, h: harmonics } | { crowd: gain, f }
// ev: [name, min s, max s, volume, pitch] at random spots around the listener · music: what plays on the room's own speaker
const AC = { n: 'brown', t: 'lowpass', f: 210, q: 0.6, g: 0.09, lfo: [0.11, 0.15] };                     // ventilation
const VENT = { n: 'pink', t: 'bandpass', f: 620, q: 0.5, g: 0.02 };
const MAINS = (g) => ({ hum: 50, h: [0.25, 1, 0.1, 0.45, 0.05, 0.3, 0.02, 0.12], g });                   // tubes, transformers
const FRIDGE = (g) => ({ hum: 49.6, h: [0.8, 1, 0.5, 0.3, 0.25, 0.1], g, lfo: [0.21, 0.12] });
const ROOM_TONES = {
  default: { wet: 0.5, beds: [AC], ev: [['creak', 14, 40, 0.25]] },
  house: { wet: 0.4, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.05 }, FRIDGE(0.012)], ev: [['clock', 1, 1, 0.16], ['creak', 12, 34, 0.35]] },
  safehouse: { wet: 0.4, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.045 }, FRIDGE(0.014)], ev: [['creak', 14, 36, 0.35], ['drip', 5, 14, 0.18]], music: { track: 'brisa', level: 0.12, hp: 380, lp: 2600 } },
  flat: { wet: 0.4, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.055 }, FRIDGE(0.012), { crowd: 0.018, f: 340 }], ev: [['creak', 10, 30, 0.3], ['thud', 9, 28, 0.35]] },
  villa: { wet: 0.6, live: 1.1, beds: [{ ...AC, g: 0.05 }, { n: 'white', t: 'bandpass', f: 1500, q: 0.5, g: 0.006, lfo: [0.3, 0.4] }], ev: [['clock', 1, 1, 0.14], ['clink', 16, 40, 0.2]], music: { track: 'puerto', level: 0.1, hp: 200, lp: 4200 } },
  hotel: { wet: 0.55, floor: 'carpet', beds: [AC, VENT, { crowd: 0.05, f: 900 }], ev: [['phone', 18, 45, 0.3], ['bell', 25, 60, 0.35], ['lift', 30, 70, 0.3]], music: { track: 'brisa', level: 0.14, hp: 250, lp: 3400 } },
  motel: { wet: 0.4, live: 0.6, floor: 'carpet', beds: [{ ...AC, g: 0.13, lfo: [3.1, 0.12] }, MAINS(0.014), { n: 'pink', t: 'bandpass', f: 1100, q: 0.6, g: 0.03 }], ev: [['thud', 12, 34, 0.3], ['drip', 6, 15, 0.2]] },
  office: { wet: 0.45, floor: 'carpet', beds: [AC, VENT, MAINS(0.006), { crowd: 0.03, f: 700 }], ev: [['keys', 2, 8, 0.35], ['phone', 14, 40, 0.28], ['printer', 25, 60, 0.3]] },
  bank: { wet: 0.7, live: 1.25, floor: 'marble', beds: [AC, { crowd: 0.045, f: 800 }], ev: [['keys', 3, 10, 0.3], ['cash', 14, 34, 0.12], ['phone', 20, 50, 0.22]] },
  police: { wet: 0.55, beds: [AC, MAINS(0.012), { crowd: 0.05, f: 900 }], ev: [['radio', 6, 17, 0.4], ['phone', 10, 26, 0.35], ['keys', 3, 9, 0.35]] },
  hospital: { wet: 0.6, live: 1.1, beds: [AC, VENT, MAINS(0.009), { crowd: 0.025, f: 700 }], ev: [['monitor', 1.05, 1.05, 0.14], ['page', 24, 55, 0.35], ['trolley', 18, 45, 0.3]] },
  cinema: { wet: 0.5, live: 0.8, floor: 'carpet', beds: [{ ...AC, g: 0.05 }, { n: 'brown', t: 'lowpass', f: 95, q: 1.2, g: 0.3, lfo: [0.17, 0.8] }, { crowd: 0.03, f: 500 }], ev: [['thud', 4, 13, 0.7, 0.7]], music: { track: 'puerto', level: 0.2, hp: 60, lp: 700 } },
  workshop: { wet: 0.65, live: 1.2, beds: [{ ...AC, g: 0.05 }, { hum: 24.6, h: [1, 0.6, 0.8, 0.3, 0.4, 0.2], g: 0.03, lfo: [0.06, 0.6] }, MAINS(0.008)], ev: [['clank', 4, 13, 0.45], ['ratchet', 8, 22, 0.4], ['airgun', 18, 45, 0.35]], music: { track: 'calle', level: 0.17, hp: 420, lp: 2600 } },
  warehouse: { wet: 0.9, live: 1.5, beds: [{ ...AC, f: 130, g: 0.12 }, MAINS(0.012)], ev: [['drip', 3, 10, 0.4], ['clank', 14, 40, 0.3, 0.6], ['creak', 10, 30, 0.45, 0.6]] },
  gunshop: { wet: 0.4, live: 0.8, floor: 'wood', beds: [{ ...AC, g: 0.06 }, MAINS(0.018)], ev: [['reload', 16, 40, 0.18], ['creak', 14, 36, 0.3]], music: { track: 'neon', level: 0.1, hp: 420, lp: 2400 } },
  terminal: { wet: 1, live: 1.5, floor: 'marble', beds: [{ ...AC, f: 170, g: 0.13 }, VENT, { crowd: 0.17, f: 2600 }], ev: [['page', 16, 38, 0.6], ['trolley', 7, 20, 0.4], ['phone', 28, 60, 0.2]] },
  tower: { wet: 0.4, live: 0.7, floor: 'carpet', beds: [{ ...AC, g: 0.06 }, VENT, MAINS(0.007), { n: 'pink', t: 'bandpass', f: 420, q: 0.7, g: 0.03, lfo: [0.19, 0.6] }], ev: [['radio', 3, 10, 0.28], ['beep', 9, 24, 0.2], ['keys', 6, 18, 0.25]] },
  aeroclub: { wet: 0.45, floor: 'wood', beds: [{ n: 'pink', t: 'bandpass', f: 240, q: 0.8, g: 0.09, lfo: [2.6, 0.3] }, FRIDGE(0.012)], ev: [['radio', 9, 25, 0.24], ['clink', 14, 36, 0.25], ['creak', 12, 32, 0.3], ['clock', 1, 1, 0.12]], music: { track: 'brisa', level: 0.09, hp: 420, lp: 2200 } },
  club: { wet: 0.32, live: 0.75, rt: 1.05, beds: [{ ...AC, g: 0.05 }, { crowd: 0.16, f: 2400, club: 1 }], ev: [['clink', 3, 11, 0.3], ['cheer', 22, 55, 0.3]] },
  shop_food: { wet: 0.4, beds: [AC, FRIDGE(0.03), MAINS(0.009), { crowd: 0.02, f: 800 }], ev: [['beep', 4, 14, 0.25], ['cash', 16, 40, 0.12]], music: { track: 'calle', level: 0.08, hp: 450, lp: 2600 } },
  shop_clothes: { wet: 0.35, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.06 }], ev: [['hanger', 5, 16, 0.3]], music: { track: 'neon', level: 0.17, hp: 220, lp: 5200 } },
  shop_laundry: { wet: 0.5, beds: [MAINS(0.01), { n: 'brown', t: 'lowpass', f: 330, q: 0.9, g: 0.17, lfo: [0.82, 0.75] }, { n: 'pink', t: 'bandpass', f: 900, q: 0.7, g: 0.05, lfo: [1.13, 0.8] }, { hum: 37, h: [1, 0.4, 0.6, 0.2], g: 0.035 }], ev: [['thud', 2, 6, 0.3], ['beep', 20, 50, 0.25]] },
  shop_tattoo: { wet: 0.35, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.05 }, MAINS(0.008)], ev: [['needle', 3, 9, 0.3]], music: { track: 'neon', level: 0.15, hp: 260, lp: 4200 } },
  shop_bar: { wet: 0.45, floor: 'wood', beds: [{ ...AC, g: 0.06 }, FRIDGE(0.014), { crowd: 0.13, f: 2000 }], ev: [['clink', 2, 7, 0.4], ['cheer', 35, 80, 0.16]], music: { track: 'calle', level: 0.2, hp: 180, lp: 3800 } },
  shop_music: { wet: 0.35, live: 0.7, floor: 'wood', beds: [{ ...AC, g: 0.05 }, MAINS(0.012)], ev: [['clink', 20, 50, 0.1]], music: { track: 'medusafm', level: 0.24, hp: 90, lp: 9000 } },
  shop_electronics: { wet: 0.35, beds: [AC, MAINS(0.014), { hum: 1190, h: [1], g: 0.0016 }], ev: [['beep', 5, 16, 0.25], ['keys', 9, 26, 0.2]], music: { track: 'neon', level: 0.12, hp: 320, lp: 4600 } },
  shop_pharmacy: { wet: 0.45, beds: [AC, MAINS(0.011), FRIDGE(0.01)], ev: [['beep', 7, 20, 0.22], ['cash', 20, 50, 0.1], ['bell', 30, 70, 0.25]] },
};
ROOM_TONES.lobby = { ...ROOM_TONES.hotel, beds: [AC, VENT], ev: [['lift', 20, 50, 0.3], ['creak', 20, 50, 0.2]] };
ROOM_TONES.shop = ROOM_TONES.shop_clothes;
ROOM_TONES.piso = ROOM_TONES.flat;
ROOM_TONES.store = { ...ROOM_TONES.warehouse, wet: 0.5, live: 0.8, beds: [{ ...AC, g: 0.05 }, MAINS(0.01)] };
ROOM_TONES.shop_cafe = { ...ROOM_TONES.shop_bar, beds: [{ ...AC, g: 0.05 }, FRIDGE(0.014), { crowd: 0.07, f: 1700 }], ev: [['clink', 3, 10, 0.35], ['cash', 18, 45, 0.1]], music: { track: 'brisa', level: 0.16, hp: 260, lp: 3600 } };
ROOM_TONES.shop_arcade = { wet: 0.45, beds: [AC, MAINS(0.012), { crowd: 0.04, f: 1500 }], ev: [['checkpoint', 3, 9, 0.1], ['pickup', 5, 14, 0.09, 1.3], ['evade', 7, 20, 0.12, 1.5]], music: { track: 'neon', level: 0.18, hp: 200, lp: 5000 } };
const roomDef = (kind) => {
  const k = String(kind || '').toLowerCase();
  if (ROOM_TONES[k]) return ROOM_TONES[k];
  for (const n of Object.keys(ROOM_TONES)) if (n !== 'default' && (k.startsWith(n) || k.endsWith(n.replace('shop_', '')))) return ROOM_TONES[n];
  return k.startsWith('shop') ? ROOM_TONES.shop : ROOM_TONES.default;
};

class RoomTone {
  constructor(A, def) {
    const c = A.ctx, t = c.currentTime;
    this.A = A; this.def = def; this.src = []; this.nodes = [];
    this.out = A._gain(0); this.out.connect(A.roomBus);
    this.out.gain.setTargetAtTime(1, t + 0.05, 0.25);
    for (const b of def.beds || []) {
      const g = A._gain(b.crowd ?? b.g ?? 0.05); let last;
      if (b.crowd) { // the same babble twice, apart in time and place, is a wide crowd
        const lp = A._filter('lowpass', b.f || 1200, 0.5);
        for (const side of [-0.7, 0.7]) {
          const s = c.createBufferSource(); s.buffer = A._babble(); s.loop = true; s.playbackRate.value = side < 0 ? 0.94 : 1.05; s.start(t, side < 0 ? 0 : 3.3);
          const p = c.createStereoPanner(); p.pan.value = side; s.connect(p); p.connect(lp); this.src.push(s); this.nodes.push(p);
        }
        last = lp; if (b.club) this.crowd = g;
      } else if (b.hum) {
        const o = c.createOscillator(); o.setPeriodicWave(A._wave('h' + b.h.join(), b.h.length, (n) => b.h[n - 1])); o.frequency.value = b.hum; o.start(t); this.src.push(o); last = o;
      } else {
        const s = A._loopNoise(b.n, 0.9 + Math.random() * 0.2), f = A._filter(b.t, b.f, b.q); s.connect(f); this.src.push(s); last = f;
      }
      if (b.lfo) { const a = A._gain(1 - b.lfo[1] * 0.5), l = A._lfo('sine', b.lfo[0], b.lfo[1] * 0.5, a.gain); this.src.push(l.o); last.connect(a); last = a; }
      last.connect(g); g.connect(this.out);
      this.nodes.push(g, last);
    }
    this.ev = (def.ev || []).map((e) => ({ e, t: e[1] === e[2] ? 0.6 : e[1] + Math.random() * (e[2] - e[1]) }));
  }
  update(dt, L) {
    for (const q of this.ev) {
      q.t -= dt; if (q.t > 0) continue;
      const [name, a, b, vol, pitch] = q.e;
      q.t += a + Math.random() * (b - a); if (q.t < 0) q.t = a;
      if (a === b) { q.pos = q.pos || spot(L, 3); this.A._play(name, { position: q.pos, volume: vol, pitch }, true); }
      else this.A._play(name, { position: spot(L, 3 + Math.random() * 6), volume: vol, pitch: (pitch || 1) * (0.92 + Math.random() * 0.16) }, true);
    }
  }
  stop(tc = 0.1) {
    const t = this.A.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, tc);
    for (const s of this.src) { try { s.stop(t + tc * 6); } catch (e) {} }
    this.A._later(() => { for (const n of [...this.src, ...this.nodes, this.out]) { try { n.disconnect(); } catch (e) {} } }, tc * 6 + 0.2);
  }
}
const spot = (L, d) => { const a = Math.random() * Math.PI * 2; return { x: L.px + Math.cos(a) * d, y: Math.max(501, L.py), z: L.pz + Math.sin(a) * d }; };

// ---------------------------------------------------------------------------
// Audio system
// ---------------------------------------------------------------------------
const ENGINE_PROFILES = {
  sports: { mult: 1.0, idle: 950, max: 8200, vmax: 60, lope: 0.06, sub: 0.35, cut: 520, gain: 1.0, turbo: true },
  muscle: { mult: 0.62, idle: 750, max: 6400, vmax: 54, lope: 0.38, sub: 0.7, cut: 380, gain: 1.15 },
  sedan: { mult: 0.9, idle: 800, max: 6500, vmax: 47, lope: 0.08, sub: 0.45, cut: 360, gain: 0.85 },
  compact: { mult: 1.05, idle: 850, max: 6800, vmax: 42, lope: 0.05, sub: 0.3, cut: 380, gain: 0.8 },
  taxi: { mult: 0.92, idle: 800, max: 6200, vmax: 45, lope: 0.08, sub: 0.45, cut: 350, gain: 0.85 },
  police: { mult: 0.7, idle: 780, max: 6600, vmax: 55, lope: 0.25, sub: 0.6, cut: 400, gain: 1.05 },
  pickup: { mult: 0.55, idle: 680, max: 4800, vmax: 45, lope: 0.22, sub: 0.75, cut: 320, gain: 1.05, diesel: true },
  centella: { mult: 2.6, idle: 300, max: 9000, vmax: 72, lope: 0, sub: 0.05, cut: 1500, gain: 0.5 },
  guisante: { mult: 2.2, idle: 260, max: 6500, vmax: 34, lope: 0, sub: 0.04, cut: 1100, gain: 0.42 },
  caracola: { mult: 0.86, idle: 720, max: 4300, vmax: 36, lope: 0.22, sub: 0.4, cut: 340, gain: 1.0 },
  spider: { mult: 1.12, idle: 900, max: 7600, vmax: 54, lope: 0.1, sub: 0.32, cut: 480, gain: 0.95 },
  van: { mult: 0.6, idle: 700, max: 4600, vmax: 37, lope: 0.12, sub: 0.6, cut: 300, gain: 0.95 },
  truck: { mult: 0.42, idle: 600, max: 3200, vmax: 30, lope: 0.2, sub: 0.8, cut: 260, gain: 1.1, diesel: true },
  bike: { mult: 1.5, idle: 1200, max: 11000, vmax: 52, lope: 0.15, sub: 0.2, cut: 700, gain: 0.85 },
};
const GEAR_TOPS = [0.2, 0.36, 0.54, 0.76, 1.0];
const MUSIC_LEVEL = 0.5;          // score, club and shops against the car radio (0.42)

export class Audio {
  constructor(G) {
    this.G = G;
    this.ctx = null;
    this.ready = false;
    this.radioDefs = STATION_DEFS.slice();
    this.stationIndex = 0;
    this.stations = [];
    this._voices = 0;
    this.voiceCap = 150;
    this._sfxVoices = 0;
    this._recent = new Map();
    this._pendingShots = [];
    this._pendingBooms = [];
    this._lastVeh = null;
    this._lastGun = -1; this._lastBoom = -1; this._lastCrash = -1; this._extStep = -99; this._extDoorEver = false;
    this._lis = { px: 0, py: 0, pz: 0, rx: 1, ry: 0, rz: 0, fx: 0, fy: 0, fz: -1, vx: 0, vy: 0, vz: 0, ok: false };
    this._sp = { gain: 0, pan: 0, lp: 0, d: 0 };
    this._night = 0;
    this._wanted = 0;
    this._stepT = 0; this._stepAlt = false;
    this._prevSpeed = 0; this._prevThr = 0;
    this._ambT = { horn: 6, bird: 3, gull: 5, siren: 40, dog: 20 };
    this._inWater = false;
    this._radioOn = false;
    this._playingStation = -1;
    this._jingleNext = false;
    this._hornOn = false;
    // v2
    this.radioBlocked = false;       // true: no car radio and no station names (cutscenes, instructors)
    this.titleTrack = 'puerto';      // music of the title screen, null = none
    this.titleAir = false;           // aircraft are heard on the title screen
    this.clubTrack = 'medusa';
    this.clubMix = { level: 1, lp: 20000 }; // club.js: 1 / 20000 on the floor, about 0.5 / 700 in Perla's office
    this._clubN = 0; this._trackN = 0;
    this._trackDefs = new Map(TRACK_DEFS.map((d) => [d.id, d]));
    this._tracks = new Map();
    this._venues = new Map();
    this._clubVenue = { x: CLUB.door.x, y: 3, z: CLUB.door.z, ref: 13, range: 130, level: 0.75 };
    this._mus = { st: null, key: null, id: null, base: 0, hold: null, sync: false, clubKey: null };
    this._want = {};
    this._score = null; this._duck = null; this._musFade = undefined;
    this._airV = new Map(); this._airExtra = new Set(); this._airBest = [];
    this._spaceId = null; this._room = null; this._tone = null;
    this._chute = false;
    this.rng = makeRng(424242);
    this._gesture = () => this.unlock();
    try {
      addEventListener('keydown', this._gesture, true);
      addEventListener('pointerdown', this._gesture, true);
      addEventListener('touchstart', this._gesture, true);
    } catch (e) {}
  }

  async init() {
    const ev = this.G.events;
    ev?.on?.('shot', (p) => { if (p) this._pendingShots.push({ t: this._now(), p }); if (this._pendingShots.length > 16) this._pendingShots.shift(); });
    ev?.on?.('vehicle:exploded', (p) => { const v = p?.v || p?.vehicle; this._pendingBooms.push({ t: this._now(), pos: v?.position || p?.position }); });
    ev?.on?.('explosion', (p) => { this._pendingBooms.push({ t: this._now(), pos: p?.position }); });
    ev?.on?.('aircraft:landed', (p) => { const v = p?.v, k = clamp(Math.abs(p?.vy ?? 2) / 6, 0.2, 1.1); if (v) this._play('touchdown', { position: v === this.G.player?.vehicle ? undefined : v.position, volume: k, skid: v.air?.kind === 'heli' }); });
    // jukebox: the next song on the list, a little louder, until he leaves
    ev?.on?.('interior:music', (p) => { const m = this._room?.music; if (!m || this._mus.sync) return; const L = ['calle', 'neon', 'medusa', 'brisa', 'perla', 'farolillos']; this._juke = p?.track || L[(L.indexOf(this._juke || m.track) + 1) % L.length]; });
    ev?.on?.('club:show', () => { if (this._spaceId === CLUB.id) this._play('cheer', { volume: 0.8 }, true); });
    ev?.on?.('phase', (p) => {
      if (!this.ctx) return;
      if (p?.phase === 'playing' && p?.prev === 'title') this.play('ui', { volume: 0.5 });
    });
  }

  _now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }

  // ---------------------------------------------------------------------------
  // context & graph
  // ---------------------------------------------------------------------------
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC({ latencyHint: 'interactive' });
        this._build();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume?.().catch?.(() => {});
      if (this.ctx.state === 'running') this._removeGesture();
    } catch (e) {
      console.warn('[audio] no disponible', e);
    }
  }

  _removeGesture() {
    if (this._gestureRemoved) return;
    this._gestureRemoved = true;
    removeEventListener('keydown', this._gesture, true);
    removeEventListener('pointerdown', this._gesture, true);
    removeEventListener('touchstart', this._gesture, true);
  }

  _build() {
    const c = this.ctx, sr = c.sampleRate;
    // --- noise buffers ---
    const mk = (secs, ch = 1) => c.createBuffer(ch, Math.floor(sr * secs), sr);
    const white = mk(2), pink = mk(2), brown = mk(2);
    {
      const w = white.getChannelData(0), p = pink.getChannelData(0), b = brown.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < w.length; i++) {
        const x = Math.random() * 2 - 1;
        w[i] = x;
        b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852;
        b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
        p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
        last = (last + 0.02 * x) / 1.02; b[i] = last * 3.5;
      }
    }
    // vinyl crackle loop
    const crackle = mk(4);
    {
      const d = crackle.getChannelData(0);
      let hp = 0, env = 0, sign = 1;
      for (let i = 0; i < d.length; i++) {
        const x = Math.random() * 2 - 1;
        hp = 0.7 * hp + 0.3 * x;
        if (Math.random() < 0.00045) { env = 0.4 + Math.random() * 0.6; sign = Math.random() < 0.5 ? -1 : 1; }
        if (Math.random() < 0.00002) env = 1;
        d[i] = (x - hp) * 0.025 + env * sign * (0.6 + Math.random() * 0.4);
        env *= 0.86;
      }
    }
    // slow random drift (-1..1) for everything that has a motor
    const wander = c.createBuffer(1, 8 * 3000, 3000);
    {
      const d = wander.getChannelData(0), N = 64, k1 = Array.from({ length: N }, () => Math.random() * 2 - 1), k2 = Array.from({ length: N * 4 }, () => Math.random() * 2 - 1);
      const at = (k, x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return k[i % k.length] * (1 - u) + k[(i + 1) % k.length] * u; };
      for (let i = 0; i < d.length; i++) { const x = i / d.length; d[i] = 0.7 * at(k1, x * N * 0.5) + 0.3 * at(k2, x * N * 2); }
    }
    this.buf = { white, pink, brown, crackle, wander };
    // --- impulse responses ---
    const ir = (secs, decay, early) => {
      const b = mk(secs, 2);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        for (let i = 0; i < d.length; i++) {
          const tt = i / sr;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - tt / secs, decay) * Math.exp(-tt * 2.2) * (tt < 0.004 ? tt / 0.004 : 1);
        }
        if (early) for (const [et, ea] of early) {
          const k = Math.floor((et + (ch ? 0.007 : 0)) * sr);
          for (let j = 0; j < 300 && k + j < d.length; j++) d[k + j] += (Math.random() * 2 - 1) * ea * Math.exp(-j / 60);
        }
      }
      return b;
    };
    this.curveSoft = driveCurve(2.2);

    // --- master chain: buses -> master -> muffle -> limiter -> out ---
    this.master = c.createGain(); this.master.gain.value = 0;
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.5;
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -8; this.limiter.knee.value = 6; this.limiter.ratio.value = 14;
    this.limiter.attack.value = 0.002; this.limiter.release.value = 0.18;
    this.master.connect(this.muffle); this.muffle.connect(this.limiter); this.limiter.connect(c.destination);

    // the street, as heard from where Telmo is (see the header)
    this.outBus = c.createGain(); this.outBus.gain.value = 1;
    this.outLP = c.createBiquadFilter(); this.outLP.type = 'lowpass'; this.outLP.frequency.value = 20000; this.outLP.Q.value = 0.5;
    this.outGain = c.createGain(); this.outGain.gain.value = 1;
    this.outBus.connect(this.outLP); this.outLP.connect(this.outGain); this.outGain.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.outBus);
    this.fxBus = c.createGain(); this.fxBus.gain.value = 0.9; this.fxBus.connect(this.master);
    this.roomBus = c.createGain(); this.roomBus.gain.value = 0;
    { const h = this._filter('highpass', 42, 0.7); this.roomBus.connect(h); h.connect(this.master); }
    this.roomVerbIn = c.createGain(); this.roomVerbIn.gain.value = 1;
    this.roomVerb = c.createConvolver(); this.roomVerb.normalize = true;
    this.roomVerbOut = c.createGain(); this.roomVerbOut.gain.value = 0;
    this.roomVerbIn.connect(this.roomVerb); this.roomVerb.connect(this.roomVerbOut); this.roomVerbOut.connect(this.master);
    this.engineBus = c.createGain(); this.engineBus.gain.value = 0.8; this.engineBus.connect(this.master);
    this.ambFilter = c.createBiquadFilter(); this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 18000;
    this.ambBus = c.createGain(); this.ambBus.gain.value = 1; this.ambBus.connect(this.ambFilter); this.ambFilter.connect(this.outBus);
    // urban reverb with slap-back reflections from buildings
    this.verbIn = c.createGain(); this.verbIn.gain.value = 1;
    this.verb = c.createConvolver(); this.verb.buffer = ir(2.4, 2.2, [[0.06, 0.5], [0.13, 0.35], [0.21, 0.25], [0.34, 0.15]]);
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.55;
    this.verbIn.connect(this.verb); this.verb.connect(this.verbOut); this.verbOut.connect(this.outBus);
    // radio: stations -> radioIn -> comp -> speaker EQ -> radioGain -> master
    this.radioIn = c.createGain(); this.radioIn.gain.value = 1;
    this.radioComp = c.createDynamicsCompressor();
    this.radioComp.threshold.value = -20; this.radioComp.ratio.value = 4; this.radioComp.attack.value = 0.005; this.radioComp.release.value = 0.2; this.radioComp.knee.value = 10;
    this.radioHP = c.createBiquadFilter(); this.radioHP.type = 'highpass'; this.radioHP.frequency.value = 45;
    this.radioLP = c.createBiquadFilter(); this.radioLP.type = 'lowpass'; this.radioLP.frequency.value = 12000;
    this.radioGain = c.createGain(); this.radioGain.gain.value = 0;
    this.radioIn.connect(this.radioComp); this.radioComp.connect(this.radioHP); this.radioHP.connect(this.radioLP); this.radioLP.connect(this.radioGain); this.radioGain.connect(this.master);
    this.radioVerb = c.createConvolver(); this.radioVerb.buffer = ir(1.6, 3, null);
    this.radioVerbOut = c.createGain(); this.radioVerbOut.gain.value = 0.6;
    this.radioVerb.connect(this.radioVerbOut); this.radioVerbOut.connect(this.radioIn);

    // music that is not the car radio: tracks -> musIn -> comp -> HP -> LP -> bass shelf -> musGain -> pan -> master (+ room reverb)
    this.musIn = c.createGain();
    const mc = c.createDynamicsCompressor(); mc.threshold.value = -16; mc.ratio.value = 3; mc.attack.value = 0.012; mc.release.value = 0.16; mc.knee.value = 8;
    this.musHP = this._filter('highpass', 30, 0.6); this.musLP = this._filter('lowpass', 20000, 0.6);
    this.musShelf = this._filter('lowshelf', 95, 1); this.musShelf.gain.value = 0;
    this.musGain = this._gain(0); this.musPan = c.createStereoPanner(); this.musSend = this._gain(0);
    this.musIn.connect(mc); mc.connect(this.musHP); this.musHP.connect(this.musLP); this.musLP.connect(this.musShelf); this.musShelf.connect(this.musGain);
    this.musGain.connect(this.musPan); this.musPan.connect(this.master); this.musPan.connect(this.musSend); this.musSend.connect(this.roomVerbIn);
    this.musVerb = c.createConvolver(); this.musVerb.buffer = ir(2.2, 2.6, null);
    const mvo = this._gain(0.6); this.musVerb.connect(mvo); mvo.connect(this.musIn);

    this.stations = this.radioDefs.map((d) => this._mkStation(d));

    this._buildContinuous();
    this._radioTimer = setInterval(() => { try { this._radioTick(); } catch (e) {} }, 50);
    this.ready = true;
    // the crowd takes a moment to synthesise: do it when nobody is looking
    if (!this._offline) setTimeout(() => { try { this._babble(); } catch (e) {} }, 2500);
  }
  _mkStation(d) {
    const st = new Station(this, d, this.radioIn, this.radioVerb);
    st.epoch = this.ctx.currentTime - (hash(d.seed, 5) % 997) * 0.37; // each "broadcast" is mid-song
    return st;
  }

  _loopNoise(type, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = this.buf[type]; s.loop = true; s.playbackRate.value = rate;
    s.start(this.ctx.currentTime, Math.random() * 1.5);
    return s;
  }
  _filter(type, f, Q = 1) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; }
  _gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _lfo(type, f, depth, target) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = this._gain(depth); o.connect(g); g.connect(target); o.start();
    return { o, g };
  }

  _buildContinuous() {
    const c = this.ctx;
    // --- tyre screech ---
    {
      const src = this._loopNoise('white');
      const b1 = this._filter('bandpass', 1900, 7), b2 = this._filter('bandpass', 2900, 5), g = this._gain(0);
      const mix = this._gain(1);
      src.connect(b1); src.connect(b2); b1.connect(mix); b2.connect(mix); mix.connect(g); g.connect(this.engineBus);
      this._lfo('sine', 7.3, 260, b1.frequency); this._lfo('sine', 11.1, 300, b2.frequency);
      this.screech = { g, b1, b2 };
    }
    // --- wind ---
    {
      const src = this._loopNoise('pink');
      const bp = this._filter('bandpass', 500, 0.6), g = this._gain(0);
      src.connect(bp); bp.connect(g); g.connect(this.engineBus);
      this._lfo('sine', 0.23, 140, bp.frequency);
      this.wind = { g, bp };
    }
    // --- city: distant traffic rumble ---
    {
      const src = this._loopNoise('brown');
      const lp = this._filter('lowpass', 260, 0.5), g = this._gain(0);
      src.connect(lp); lp.connect(g); g.connect(this.ambBus);
      this._lfo('sine', 0.07, 80, lp.frequency);
      const src2 = this._loopNoise('pink', 0.6);
      const bp2 = this._filter('bandpass', 900, 0.4), g2 = this._gain(0.18);
      src2.connect(bp2); bp2.connect(g2); g2.connect(g);
      this.city = { g };
    }
    // --- crickets (two insects, fully continuous AM network) ---
    {
      const out = this._gain(0); out.connect(this.ambBus);
      this.crickets = { g: out };
      const mkCricket = (f, rate, chirp, pan) => {
        const o = c.createOscillator(); o.frequency.value = f; o.start();
        const a = this._gain(0.5), b = this._gain(0.5);
        this._lfo('square', rate, 0.5, a.gain);
        this._lfo('square', chirp, 0.5, b.gain);
        const bp = this._filter('bandpass', f, 6);
        const p = c.createStereoPanner(); p.pan.value = pan;
        const lvl = this._gain(0.35);
        o.connect(a); a.connect(b); b.connect(bp); bp.connect(lvl); lvl.connect(p); p.connect(out);
      };
      mkCricket(4450, 31, 1.15, -0.55);
      mkCricket(4920, 27, 1.62, 0.5);
      mkCricket(3980, 34, 0.71, 0.1);
    }
    // --- ocean waves ---
    {
      const pan = c.createStereoPanner();
      const out = this._gain(0); out.connect(pan); pan.connect(this.ambBus);
      const src = this._loopNoise('brown');
      const lp = this._filter('lowpass', 520, 0.6), sw = this._gain(0.55);
      src.connect(lp); lp.connect(sw); sw.connect(out);
      this._lfo('sine', 0.085, 380, lp.frequency); this._lfo('sine', 0.085, 0.45, sw.gain);
      const src2 = this._loopNoise('white');
      const hp = this._filter('highpass', 2600, 0.5), fw = this._gain(0.06);
      src2.connect(hp); hp.connect(fw); fw.connect(out);
      this._lfo('sine', 0.11, 0.055, fw.gain);
      this.waves = { g: out, pan };
    }
    // --- rain: the hiss of the street, and drops on the roof of the car ---
    {
      const a = this._loopNoise('white'), b = this._loopNoise('pink', 0.8), out = this._gain(0), roof = this._gain(0);
      const f1 = this._filter('bandpass', 5200, 0.4), f2 = this._filter('bandpass', 1100, 0.4), g1 = this._gain(0.5), g2 = this._gain(0.55), f3 = this._filter('bandpass', 760, 0.9);
      a.connect(f1); f1.connect(g1); g1.connect(out); b.connect(f2); f2.connect(g2); g2.connect(out); out.connect(this.ambBus);
      const cr = this.ctx.createBufferSource(); cr.buffer = this.buf.crackle; cr.loop = true; cr.playbackRate.value = 0.55; cr.start(); cr.connect(f3); b.connect(f3); f3.connect(roof); roof.connect(this.engineBus);
      this.rain = { g: out, roof };
    }
    // --- parachute canopy: cloth that flutters ---
    {
      const src = this._loopNoise('pink'), bp = this._filter('bandpass', 420, 0.6), am = this._gain(0.55), g = this._gain(0);
      const w = this.ctx.createBufferSource(); w.buffer = this.buf.wander; w.loop = true; w.playbackRate.value = 5; const d = this._gain(0.75); w.connect(d); d.connect(am.gain); w.start();
      src.connect(bp); bp.connect(am); am.connect(g); g.connect(this.engineBus);
      this.canopy = { g, bp };
    }
    // --- stall horn: a reed in the wing ---
    {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 485; o.start();
      const f = this._filter('bandpass', 1500, 1.4), am = this._gain(0.75); this.stall = this._gain(0);
      this._lfo('sine', 23, 0.25, am.gain); o.connect(f); f.connect(am); am.connect(this.stall); this.stall.connect(this.engineBus);
    }
    // --- chase tension bed ---
    {
      const out = this._gain(0); out.connect(this.master);
      const lp = this._filter('lowpass', 260, 4);
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55; o1.start();
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.6; o2.start();
      const o3 = c.createOscillator(); o3.type = 'square'; o3.frequency.value = 27.5; o3.start();
      const g3 = this._gain(0.4);
      o1.connect(lp); o2.connect(lp); o3.connect(g3); g3.connect(lp);
      const am = this._gain(0.55); lp.connect(am); am.connect(out);
      this._lfo('square', 2.2, 0.45, am.gain);
      this._lfo('sine', 0.13, 160, lp.frequency);
      this.tension = { g: out };
    }
    // --- sirens (2 voices) ---
    this.sirens = [0, 1].map((k) => {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 980; o.start();
      const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.33;
      const depth = this._gain(420); lfo.connect(depth); depth.connect(o.frequency); lfo.start();
      const bp = this._filter('bandpass', 1300, 0.8);
      const sh = c.createWaveShaper(); sh.curve = this.curveSoft;
      const lp = this._filter('lowpass', 8000, 0.5);
      const g = this._gain(0), p = c.createStereoPanner();
      const send = this._gain(0);
      o.connect(bp); bp.connect(sh); sh.connect(lp); lp.connect(g); g.connect(p); p.connect(this.sfxBus); p.connect(send); send.connect(this.verbIn);
      return { o, lfo, depth, lp, g, p, send, v: null, mode: -1, k };
    });
    // --- traffic engines (2 voices) ---
    this.traffic = [0, 1].map(() => {
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 40; o1.start();
      const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20; o2.start();
      const g2 = this._gain(0.5);
      const lp = this._filter('lowpass', 500, 1.5), g = this._gain(0), p = c.createStereoPanner();
      o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(p); p.connect(this.sfxBus);
      return { o1, o2, lp, g, p, v: null };
    });
    // --- player horn (continuous while held) ---
    {
      const g = this._gain(0);
      const lp = this._filter('lowpass', 2400, 1), bp = this._filter('peaking', 900, 1.2); bp.gain.value = 6;
      const sh = c.createWaveShaper(); sh.curve = this.curveSoft;
      for (const f of [370, 466]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start(); o.connect(sh); }
      sh.connect(bp); bp.connect(lp); lp.connect(g); g.connect(this.engineBus);
      this.horn = { g };
    }
    this.engine = null;
  }

  // ---------------------------------------------------------------------------
  // synthesis primitives (auto-cleanup on end)
  // ---------------------------------------------------------------------------
  _env(g, t, o) {
    const a = o.a ?? 0.002, dur = o.dur ?? 0.2, peak = o.peak ?? 1, hold = o.hold ?? 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (hold) g.gain.setValueAtTime(peak, t + a + hold);
    let end = t + a + hold + dur;
    if (o.gate) { g.gain.linearRampToValueAtTime(peak * 0.4, end); g.gain.linearRampToValueAtTime(0, end + 0.012); end += 0.012; }
    else if (o.lin) g.gain.linearRampToValueAtTime(0, end);
    else g.gain.exponentialRampToValueAtTime(0.0001, end);
    return end + 0.02;
  }
  _mkFilt(f, t) {
    const b = this.ctx.createBiquadFilter();
    b.type = f.type; b.Q.value = f.Q ?? 0.8;
    if (f.gain !== undefined) b.gain.value = f.gain;
    b.frequency.setValueAtTime(clamp(f.f, 20, 20000), t);
    if (f.f2) b.frequency.exponentialRampToValueAtTime(clamp(f.f2, 20, 20000), t + (f.glide ?? 0.2));
    return b;
  }
  tone(out, t, o) {
    const c = this.ctx;
    const osc = c.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.f), t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.glide ?? o.dur ?? 0.2));
    if (o.detune) osc.detune.value = o.detune;
    if (o.mod) o.mod.connect(osc.detune);
    const g = c.createGain();
    const end = this._env(g, t, o);
    let node = osc, filt = null, sh = null;
    if (o.shaper) { sh = c.createWaveShaper(); sh.curve = o.shaper; node.connect(sh); node = sh; }
    if (o.filt) { filt = this._mkFilt(o.filt, t); node.connect(filt); node = filt; }
    node.connect(g); g.connect(out);
    osc.start(t); osc.stop(end);
    this._voices++;
    osc.onended = () => {
      this._voices--;
      if (o.mod) { try { o.mod.disconnect(osc.detune); } catch (e) {} }
      osc.disconnect(); sh?.disconnect(); filt?.disconnect(); g.disconnect();
    };
    return end;
  }
  noise(out, t, o) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.buf[o.type || 'white']; src.loop = true;
    if (o.rate) src.playbackRate.value = o.rate;
    const g = c.createGain();
    const end = this._env(g, t, o);
    let node = src, f1 = null, f2 = null;
    if (o.filt) { f1 = this._mkFilt(o.filt, t); node.connect(f1); node = f1; }
    if (o.filt2) { f2 = this._mkFilt(o.filt2, t); node.connect(f2); node = f2; }
    node.connect(g); g.connect(out);
    src.start(t, Math.random() * 1.8); src.stop(end);
    this._voices++;
    src.onended = () => { this._voices--; src.disconnect(); f1?.disconnect(); f2?.disconnect(); g.disconnect(); };
    return end;
  }

  // ---------------------------------------------------------------------------
  // listener / spatialisation
  // ---------------------------------------------------------------------------
  _updateListener(dt) {
    const cam = this.G.camera, L = this._lis;
    if (!cam) return;
    const e = cam.matrixWorld.elements;
    const px = e[12], py = e[13], pz = e[14];
    if (L.ok && dt > 0) {
      const k = 1 - Math.exp(-6 * dt);
      L.vx += ((px - L.px) / dt - L.vx) * k; L.vy += ((py - L.py) / dt - L.vy) * k; L.vz += ((pz - L.pz) / dt - L.vz) * k;
      if (Math.hypot(L.vx, L.vy, L.vz) > 210) { L.vx = L.vy = L.vz = 0; } // teleports
    }
    L.px = px; L.py = py; L.pz = pz;
    L.rx = e[0]; L.ry = e[1]; L.rz = e[2];
    L.fx = -e[8]; L.fy = -e[9]; L.fz = -e[10];
    L.ok = true;
    L.oy = this.G.world?.space ? 1.7 : py; // the street is heard from the door while indoors (rooms sit 1000 m above it)
  }
  _spatial(x, y, z, ref = 6, maxD = 260, soft = 40) {
    const L = this._lis, S = this._sp;
    const dx = x - L.px, dy = (y || 0) - ((y || 0) > 500 ? L.py : L.oy), dz = z - L.pz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    S.d = d;
    if (d > maxD) { S.gain = 0; return S; }
    const inv = d > 1e-3 ? 1 / d : 0;
    S.pan = clamp((dx * L.rx + dy * L.ry + dz * L.rz) * inv, -1, 1) * 0.85 * smoothstep(0.3, 3, d);
    const front = (dx * L.fx + dy * L.fy + dz * L.fz) * inv;
    S.gain = (ref / (ref + Math.max(0, d - ref))) * (1 - smoothstep(maxD * 0.65, maxD, d));
    let lp = d > 22 ? clamp(20000 * Math.pow(0.5, (d - 22) / soft), 700, 20000) : 0;
    if (front < -0.35 && d > 3) lp = Math.min(lp || 20000, 7000);
    S.lp = lp;
    return S;
  }

  // ---------------------------------------------------------------------------
  // one-shots
  // ---------------------------------------------------------------------------
  play(name, opts = {}) {
    try { return this._play(name, opts || {}); } catch (e) { return false; }
  }

  _play(name, opts, internal = false) {
    const now = this._now();
    // bookkeeping for fallbacks/dedupe (done even when audio is locked)
    if (!internal) {
      if (name === 'step') this._extStep = now;
      if (name === 'door') this._extDoorEver = true;
    }
    if (GUNS.has(name)) this._lastGun = now;
    if (name === 'explosion') this._lastBoom = now;
    if (name === 'crash') this._lastCrash = now;
    const c = this.ctx;
    if (!this._live()) return false;
    const fn = SFX[name];
    if (!fn) return false;
    const pos = opts.position;
    // dedupe identical sounds fired twice in the same instant by two systems
    const rec = this._recent.get(name);
    if (rec && now - rec.t < 0.045 && (!pos || !rec.pos || Math.abs(rec.x - pos.x) + Math.abs(rec.z - pos.z) < 3)) return false;
    if (name === 'horn' && this._hornOn && pos && this.G.player?.vehicle) {
      const vp = this.G.player.vehicle.position;
      if (vp && Math.abs(vp.x - pos.x) + Math.abs(vp.z - pos.z) < 6) return false;
    }
    let r = rec; if (!r) { r = { t: 0, x: 0, z: 0, pos: false }; this._recent.set(name, r); }
    r.t = now; r.pos = !!pos; if (pos) { r.x = pos.x; r.z = pos.z; }

    const meta = SFX_META[name] || SFX_META._;
    let vol = (opts.volume ?? 1) * meta.vol;
    let pan = 0, lp = 0, wet = meta.wet;
    const indoors = !!this.G.world?.space, street = !!pos && !((pos.y || 0) > 500);
    if (indoors && !street && name === 'step' && !opts.surface && this._room?.floor) opts = { ...opts, surface: this._room.floor };
    if (pos) {
      const S = this._spatial(pos.x, pos.y ?? 1, pos.z, meta.ref, meta.max);
      if (S.gain <= 0) return false;
      vol *= S.gain; pan = S.pan; lp = S.lp;
      wet *= 1 + clamp(S.d / 40, 0, 2.5);
    }
    if (vol < 0.004) return false;
    if (this._sfxVoices > 34 && vol < 0.2) return false;
    if (this._sfxVoices > 56) return false;

    const t = c.currentTime + (opts.delay || 0) + 0.005;
    const head = c.createGain(); head.gain.value = vol;
    let tail = head, f = null;
    if (lp) { f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; head.connect(f); tail = f; }
    const p = c.createStereoPanner(); p.pan.value = pan; tail.connect(p); p.connect(street ? this.sfxBus : this.fxBus);
    let send = null;
    if (indoors && !street) { if (pos) wet = 0.55 + meta.wet; else wet = 0; } // the room answers what happens in it
    if (wet > 0.001) { send = c.createGain(); send.gain.value = Math.min(1.5, wet); p.connect(send); send.connect(indoors && !street ? this.roomVerbIn : this.verbIn); }
    const pitch = (opts.pitch ?? 1) * (meta.jitter ? 1 + (Math.random() * 2 - 1) * meta.jitter : 1);
    const end = fn(this, head, t, pitch, opts) || t + 1;
    this._sfxVoices++;
    if (!this._offline) setTimeout(() => {
      this._sfxVoices--;
      try { head.disconnect(); f?.disconnect(); p.disconnect(); send?.disconnect(); } catch (e) {}
    }, Math.max(50, (end - c.currentTime + 0.3) * 1000));
    return true;
  }

  // ---------------------------------------------------------------------------
  // radio
  // ---------------------------------------------------------------------------
  get stationNames() { return this.radioDefs.map((d) => d.name).concat(['Radio apagada']); }
  get offIndex() { return this.radioDefs.length; }
  /** Saved identity of the car station: a string, or null when it is off. */
  get stationId() { return this.radioDefs[this.stationIndex]?.id ?? null; }
  get stationName() { return this.radioDefs[this.stationIndex]?.name ?? 'Radio apagada'; }
  get radioActive() { return this._radioOn && this.stationIndex < this.offIndex && !this.radioBlocked; }

  nextStation() { this.setStation((this.stationIndex + 1) % this.stationNames.length); }

  setStation(i, announce = true) {
    i = ((i | 0) % this.stationNames.length + this.stationNames.length) % this.stationNames.length;
    this.stationIndex = i;
    this._jingleNext = true;
    if (announce) this._announce();
    this._reconcileRadio();
  }

  // make the playing station match what should be playing (handles unlock-while-in-car etc.)
  _reconcileRadio() {
    const c = this.ctx;
    if (!this.ready || !this._live()) return;
    const want = this.radioActive ? this.stationIndex : -1;
    if (want === this._playingStation) return;
    const now = c.currentTime;
    const prev = this._playingStation;
    if (prev >= 0) this._silenceStation(this.stations[prev], 0.05);
    if (this._radioOn && this._jingleNext) this._staticBurst(now);
    if (want >= 0) this._startStation(this.stations[want], now + (this._jingleNext ? 0.12 : 0.5), this._jingleNext);
    this._playingStation = want;
    this._jingleNext = false;
  }

  _silenceStation(st, tc, at = 0) {
    if (!st?.built) return;
    const now = Math.max(at, this.ctx.currentTime);
    const g = st.out.gain; g.cancelScheduledValues(this.ctx.currentTime); g.setValueAtTime(g.value, this.ctx.currentTime); g.setTargetAtTime(0, now, tc);
    if (st.crackle) {
      const cr = st.crackle, cg = st.crackleG; st.crackle = null; st.crackleG = null;
      try { cr.stop(now + tc * 6 + 0.1); } catch (e) {}
      this._later(() => { try { cr.disconnect(); cg?.disconnect(); } catch (e) {} }, now - this.ctx.currentTime + tc * 6 + 0.5);
    }
  }

  _announce() {
    const name = this.stationName;
    this.G.events?.emit?.('radio', { name, index: this.stationIndex, id: this.stationId, genre: this.radioDefs[this.stationIndex]?.genre || null });
    this.G.hud?.notify?.(name);
  }

  _staticBurst(t) {
    if (!this.ctx) return;
    this.noise(this.radioIn, t, { dur: 0.16, a: 0.01, hold: 0.06, peak: 0.12, filt: { type: 'bandpass', f: 2200, Q: 0.7 } });
    this.tone(this.radioIn, t, { type: 'sine', f: 1900, f2: 600, dur: 0.18, peak: 0.02 });
  }

  _startStation(st, t, jingle) {
    st.build();
    const now = this.ctx.currentTime;
    st.stepIdx = Math.ceil((t - st.epoch) / st.stepDur);
    st.nextTime = st.epoch + st.stepIdx * st.stepDur;
    const g = st.out.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, t); g.linearRampToValueAtTime(1, t + 0.25);
    // fill in the current chord so the station doesn't start empty
    const bar = Math.floor(st.stepIdx / 16), B = st.barInfo(bar), sLeft = 16 - (st.stepIdx % 16);
    if (sLeft > 3) {
      if (st.def.id === 'brisa') for (const m of B.pad) st.epiano(t, m, sLeft * st.stepDur, 0.04);
      else if (B.P.L.pad && st.style !== 'house') st.pad(t, B.pad, sLeft * st.stepDur, st.def.id === 'calle' ? 0.025 : 0.04, 1400);
    }
    if (jingle) st.jingle(t + 0.02);
    if (st.def.lofi && !st.crackle) this._startCrackle(st, t);
  }

  _radioTick() {
    if (!this._live()) return;
    const now = this.ctx.currentTime;
    if (this.radioActive && this._playingStation === this.stationIndex) this.stations[this.stationIndex].tick(now);
    const M = this._mus; if (M.st && M.hold === null) M.st.tick(now);
  }

  // ---------------------------------------------------------------------------
  // player engine
  // ---------------------------------------------------------------------------
  _engineStart(v) {
    const c = this.ctx;
    this._engineStop(true);
    const type = String(v?.type || 'sedan');
    const P = ENGINE_PROFILES[type] || (v?.isPolice ? ENGINE_PROFILES.police : ENGINE_PROFILES.sedan);
    const out = this._gain(0); out.connect(this.engineBus);
    const lope = this._gain(1); lope.connect(out);
    const lp = this._filter('lowpass', P.cut, 2.2); lp.connect(lope);
    const sh = c.createWaveShaper(); sh.curve = driveCurve(P.diesel ? 3 : 1.8); sh.connect(lp);
    const mix = this._gain(0.5); mix.connect(sh);
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 9;
    const o3 = c.createOscillator(); o3.type = 'square';
    const o4 = c.createOscillator(); o4.type = 'triangle'; // gear whine / reverse whine
    const g1 = this._gain(0.55), g2 = this._gain(0.35), g3 = this._gain(P.sub), g4 = this._gain(0);
    o1.connect(g1); o2.connect(g2); o3.connect(g3); o4.connect(g4);
    g1.connect(mix); g2.connect(mix); g3.connect(mix); g4.connect(out);
    const lfo = c.createOscillator(); lfo.type = 'sine';
    const lfoD = this._gain(P.lope); lfo.connect(lfoD); lfoD.connect(lope.gain);
    // intake / exhaust breath
    const n = this._loopNoise('pink'); const nbp = this._filter('bandpass', 300, 1.2); const ng = this._gain(0.05);
    n.connect(nbp); nbp.connect(ng); ng.connect(lp);
    const t = c.currentTime;
    for (const o of [o1, o2, o3, o4, lfo]) { o.frequency.value = 30; o.start(t); }
    const E = { v, P, out, lope, lp, o1, o2, o3, o4, g4, lfo, nbp, ng, n, rpm: P.idle * 0.3, gear: 0, shiftT: 0, startT: 0.55, pops: 0 };
    this.engine = E;
    // starter motor crank then catch
    this._crank(t);
    return E;
  }
  _crank(t) {
    const o = { type: 'sawtooth', f: 95, f2: 140, glide: 0.45, dur: 0.08, hold: 0.42, peak: 0.12, a: 0.02, filt: { type: 'lowpass', f: 900 } };
    this.tone(this.engineBus, t, o);
    for (let k = 0; k < 6; k++) this.noise(this.engineBus, t + k * 0.075, { type: 'brown', dur: 0.05, peak: 0.25, filt: { type: 'lowpass', f: 500 } });
  }
  _engineStop(immediate = false) {
    const E = this.engine; if (!E) return;
    this.engine = null;
    const c = this.ctx, t = c.currentTime, rel = immediate ? 0.05 : 0.6;
    E.out.gain.cancelScheduledValues(t); E.out.gain.setTargetAtTime(0, t, rel / 4);
    for (const o of [E.o1, E.o2, E.o3, E.o4]) o.frequency.setTargetAtTime(20, t, rel / 2);
    const end = t + rel + 0.1;
    for (const o of [E.o1, E.o2, E.o3, E.o4, E.lfo, E.n]) { try { o.stop(end); } catch (e) {} }
    setTimeout(() => { try { E.out.disconnect(); } catch (e) {} }, (rel + 0.4) * 1000);
  }
  _backfire(t, n) {
    for (let k = 0; k < n; k++) {
      const tt = t + k * (0.06 + Math.random() * 0.09);
      this.noise(this.engineBus, tt, { dur: 0.07, peak: 0.45, filt: { type: 'lowpass', f: 1400, Q: 1 } });
      this.tone(this.engineBus, tt, { f: 110, f2: 50, dur: 0.08, peak: 0.4 });
    }
  }

  _updateEngine(dt, v, playing) {
    const E = this.engine, P = E.P, c = this.ctx, t = c.currentTime;
    const drive = playing ? (this.G.input?.drive?.() || { throttle: 0, steer: 0 }) : { throttle: 0, steer: 0 };
    const spd = Number(v.speed) || 0, aspd = Math.abs(spd);
    const vmax = v.maxSpeed || v.topSpeed || P.vmax;
    const sf = clamp(aspd / vmax, 0, 1.05);
    let load = 0;
    if (spd >= -0.3) load = Math.max(0, drive.throttle); else load = Math.max(0, -drive.throttle);
    if (v.wrecked || (v.health !== undefined && v.health <= 0)) { this._engineStop(); return; }
    // gearbox
    let g = E.gear;
    const reverse = spd < -0.5;
    if (reverse) g = 0;
    else {
      if (g < 4 && sf > GEAR_TOPS[g] * 0.97) { g++; E.shiftT = 0.17; if (load > 0.5 && P.turbo) this.noise(this.engineBus, t + 0.02, { dur: 0.22, a: 0.01, peak: 0.08, filt: { type: 'highpass', f: 3000 } }); }
      else if (g > 0 && sf < GEAR_TOPS[g - 1] * 0.82) { g--; if (load < 0.3) E.shiftT = -0.12; }
    }
    E.gear = g;
    const lo = g === 0 ? 0 : GEAR_TOPS[g - 1] * 0.52;
    let rf = clamp((sf - lo) / (GEAR_TOPS[g] - lo), 0, 1);
    if (reverse) rf = clamp(aspd / 9, 0, 1);
    // clutch slip / free revving at standstill
    const slip = 1 - smoothstep(0.02, 0.1, sf);
    rf = Math.max(rf, load * 0.55 * slip);
    if (E.shiftT > 0) { rf *= 0.72; E.shiftT -= dt; }
    else if (E.shiftT < 0) { rf = Math.min(1, rf + 0.18); E.shiftT += dt; if (E.shiftT > 0) E.shiftT = 0; }
    // limiter bounce at the top of the last gear
    if (g === 4 && rf > 0.98 && load > 0.5) rf -= Math.random() * 0.04;
    const target = P.idle + (P.max - P.idle) * Math.pow(rf, 0.9);
    if (E.startT > 0) { E.startT -= dt; E.rpm = lerp(E.rpm, P.idle * 1.35, 1 - Math.exp(-6 * dt)); }
    else E.rpm = damp(E.rpm, target, E.shiftT > 0 ? 20 : 9, dt);
    const rpmF = (E.rpm - P.idle) / (P.max - P.idle);
    const f = (E.rpm / 30) * P.mult;
    const tc = 0.03;
    E.o1.frequency.setTargetAtTime(f, t, tc);
    E.o2.frequency.setTargetAtTime(f * 2, t, tc);
    E.o3.frequency.setTargetAtTime(f * 0.5, t, tc);
    E.lfo.frequency.setTargetAtTime(f * (P.lope > 0.2 ? 0.25 : 0.5), t, tc);
    E.o4.frequency.setTargetAtTime(reverse ? 600 + aspd * 90 : f * 6.5, t, tc);
    E.g4.gain.setTargetAtTime(reverse ? 0.05 : 0.012 * sf * load, t, 0.05);
    E.lp.frequency.setTargetAtTime(P.cut + 950 * rpmF + 1700 * load + (P.turbo ? 500 * rpmF : 0), t, 0.04);
    E.nbp.frequency.setTargetAtTime(180 + f * 3, t, 0.05);
    E.ng.gain.setTargetAtTime(0.04 + 0.1 * load, t, 0.05);
    const dip = E.shiftT > 0 ? 0.5 : 1;
    const damaged = v.health !== undefined && v.health < 300 ? (Math.random() < 0.08 ? 0.35 : 1) : 1;
    const vol = (0.13 + 0.11 * load + 0.07 * rpmF) * P.gain * dip * damaged * (E.startT > 0 ? 0.6 : 1);
    E.out.gain.setTargetAtTime(vol, t, E.shiftT > 0 ? 0.015 : 0.05);
    // lift-off backfire
    if (this._prevThr > 0.6 && drive.throttle <= 0.05 && rpmF > 0.55 && Math.random() < 0.55) this._backfire(t + 0.05, 1 + Math.floor(Math.random() * 3));
    if (v.health !== undefined && v.health < 250 && Math.random() < dt * 0.6) this._backfire(t, 1);
    this._prevThr = drive.throttle;
    this.debugEngine = { rpm: Math.round(E.rpm), gear: reverse ? 'R' : g + 1 };
    return drive;
  }

  // ---------------------------------------------------------------------------
  // per-frame update
  // ---------------------------------------------------------------------------
  update(dt) {
    const G = this.G;
    // radio / car-entry logic runs even before audio is unlocked (HUD toasts)
    const veh = G.player?.vehicle || null;
    const playing = G.state.phase === 'playing';
    if (veh !== this._lastVeh) {
      if (veh && !this._lastVeh) this._onEnterCar(veh);
      else if (!veh && this._lastVeh) this._onExitCar(this._lastVeh);
      else if (veh) { this._onExitCar(this._lastVeh); this._onEnterCar(veh); }
      this._lastVeh = veh;
    }
    if (veh && playing && !this.radioBlocked && G.input?.action?.('radio')) this.nextStation();

    const c = this.ctx;
    if (!c) return;
    if (!this._live()) { if (c.state === 'suspended' && !this._resumeTried) { this._resumeTried = true; c.resume?.().catch?.(() => {}); } return; }
    this._removeGesture();
    const t = c.currentTime;
    this._updateListener(dt);
    const L = this._lis;
    const space = G.world?.space || null;
    this._updateRoom(dt, t, space);

    // ---- master / ducking ----
    const phase = G.state.phase;
    const vol = clamp(G.settings?.volume ?? 0.8, 0, 1);
    let duck = 1, muffle = 20000;
    if (phase === 'paused' || phase === 'map') { duck = 0.3; muffle = 1100; }
    else if (phase === 'dead' || phase === 'busted') {
      duck = 0.75; muffle = 650;
      // main.js death/arrest flow: sound sinks with the fade to black
      const fl = G.deathFlow;
      if (fl?.kind && fl.t > 3.4) { duck = 0.75 - 0.6 * clamp((fl.t - 3.4) / 0.8, 0, 1); muffle = 400; }
    }
    else if (phase === 'title') duck = 0.7;
    else if ((G.time?.scale ?? 1) < 0.9) muffle = 2200;      // slow motion (weapon wheel): muffled world
    this._setP(this.master.gain, vol * duck, t, 0.15);
    this._setP(this.muffle.frequency, muffle, t, 0.2);
    const music = clamp(G.settings?.musicVolume ?? 1, 0, 1);

    // ---- pending events from systems that only emit (dedupe with direct calls) ----
    if (this._pendingShots.length) {
      for (const s of this._pendingShots) {
        if (this._lastGun < s.t - 0.03) {
          const w = s.p.weapon || s.p.shooter?.weapon || 'pistol';
          this._play(GUNS.has(w) ? w : 'pistol', { position: s.p.position || s.p.origin });
        }
      }
      this._pendingShots.length = 0;
    }
    if (this._pendingBooms.length) {
      for (const b of this._pendingBooms) if (this._lastBoom < b.t - 0.05) this._play('explosion', { position: b.pos });
      this._pendingBooms.length = 0;
    }

    // ---- vehicle sounds ----
    const inCar = !!veh;
    let speed = 0;
    if (veh) {
      speed = Math.abs(Number(veh.speed) || 0);
      if (!this.engine && !veh.air && !veh.wrecked && !(veh.health <= 0) && phase !== 'title') this._engineStart(veh);
      let drive = null;
      if (this.engine) drive = this._updateEngine(dt, veh, playing);
      // tyres
      let slip = 0;
      const vel = veh.air || veh.boat ? null : veh.velocity;
      if (vel && speed > 5) {
        const vl = Math.hypot(vel.x, vel.z);
        if (vl > 4) {
          const h = veh.heading || 0;
          const lat = Math.abs((vel.x * Math.cos(h) - vel.z * Math.sin(h)) / vl);
          slip = smoothstep(0.18, 0.55, lat);
        }
      }
      const hb = playing && !veh.air && !veh.boat && G.input?.held?.('handbrake');
      if (hb && speed > 7) slip = Math.max(slip, 0.65);
      const thr = drive?.throttle ?? 0;
      if (playing && !veh.air && thr < -0.5 && (Number(veh.speed) || 0) > 14) slip = Math.max(slip, 0.45);
      if (playing && thr > 0.8 && speed < 4 && this.engine && this.engine.P.vmax > 45) slip = Math.max(slip, 0.25 * (1 - speed / 4));
      if (veh.drifting || veh.drift) slip = Math.max(slip, 0.7);
      const scr = slip * clamp(speed / 14, 0.3, 1) * 0.3;
      this._setP(this.screech.g.gain, phase === 'playing' ? scr : 0, t, 0.06);
      this._setP(this.screech.b1.frequency, 1700 + speed * 12, t, 0.1);
      // horn
      const hornHeld = playing && !veh.air && !G.player?.passenger && G.input?.held?.('horn');
      if (hornHeld !== this._hornOn) { this._hornOn = hornHeld; this._setP(this.horn.g.gain, hornHeld ? 0.11 : 0, t, 0.012, true); }
      // crash fallback: sudden deceleration
      const dv = this._prevSpeed - speed;
      if (playing && !veh.air && dv > 5 && t - this._lastCrash > 0.4) this._play('crash', { volume: clamp(dv / 15, 0.3, 1), position: veh.position }, true);
      this._prevSpeed = speed;
    } else {
      if (this.engine) this._engineStop();
      this._setP(this.screech.g.gain, 0, t, 0.05);
      if (this._hornOn) { this._hornOn = false; this._setP(this.horn.g.gain, 0, t, 0.02, true); }
      this._prevSpeed = 0;
      // on-foot speed for wind
      const pv = G.player?.velocity;
      if (pv) speed = Math.hypot(pv.x, pv.y, pv.z) * 0.6;
    }
    // wind at speed
    const fall = this._updateFall(dt, t, veh);
    const wind = veh?.air || (this._chute && !veh) ? 0 : Math.max(smoothstep(14, 55, speed), fall * 2.2); // aircraft bring their own
    this._setP(this.wind.g.gain, wind * (inCar ? 0.12 : 0.2), t, 0.2);
    this._setP(this.wind.bp.frequency, 350 + speed * 18, t, 0.3);

    // ---- aircraft ----
    this._updateAir(dt, t, veh, phase);

    // ---- sirens & traffic engines ----
    this._updateSirens(t, veh);
    this._updateTraffic(t, veh);

    // ---- ambience ----
    const hour = G.time?.hour ?? 12;
    const nightTarget = G.world?.isNight ? (G.world.isNight() ? 1 : 0) : (hour < 6.3 || hour > 19.7 ? 1 : 0);
    this._night = damp(this._night, nightTarget, 0.5, dt);
    const night = this._night;
    const px = G.player?.position?.x ?? L.px, pz = G.player?.position?.z ?? L.pz;
    const beach = smoothstep(360, 445, px);
    const urban = 1 - smoothstep(380, 480, px);
    const alt = 1 - smoothstep(14, 130, L.oy), ambOn = (phase === 'title' ? 0.7 : 1) * alt; // the city falls away with height
    this._setP(this.ambFilter.frequency, this._inCabin ? 700 : inCar ? 1500 : 18000, t, 0.3);
    this._setP(this.city.g.gain, (0.11 * (1 - night) + 0.05 * night) * urban * ambOn, t, 0.5);
    this._setP(this.crickets.g.gain, night * 0.045 * (1 - beach * 0.6) * ambOn * alt * alt, t, 0.8);
    this._setP(this.waves.g.gain, beach * 0.5 * ambOn, t, 0.5);
    // ocean is to the east (+x): pan waves by camera orientation
    this._setP(this.waves.pan.pan, clamp(L.rx * 0.8, -0.8, 0.8), t, 0.2);
    const rain = clamp(G.gfx?.weather?.rain || 0, 0, 1);
    this._setP(this.rain.g.gain, rain * 0.16, t, 0.6);
    this._setP(this.rain.roof.gain, inCar && !space ? rain * 0.03 : 0, t, 0.4);
    if (rain > 0.55 && phase === 'playing' && (this._ambT.thunder = (this._ambT.thunder ?? 9) - dt) <= 0) { this._ambT.thunder = 22 + this.rng() * 40; this._play('thunder', { position: { x: L.px + 90, y: 60, z: L.pz - 60 }, volume: 0.7 + this.rng() * 0.5 }, true); }
    if (alt > 0.05) this._ambientEvents(dt, night, beach, urban, inCar || !!space);

    // ---- footsteps / splash fallbacks ----
    this._footsteps(dt, veh, playing);

    // ---- wanted level stingers + tension ----
    const wanted = G.police?.wanted | 0;
    if (wanted > this._wanted && playing) this._play('wanted', { volume: 0.7 }, true);
    if (wanted === 0 && this._wanted > 0 && playing) this._play('evade', { volume: 0.6 }, true);
    this._wanted = wanted;
    const tens = wanted >= 2 && playing ? (0.025 + wanted * 0.012) * (this.radioActive ? 0.35 : 1) * music : 0;
    this._setP(this.tension.g.gain, tens, t, 0.8);

    // ---- radio ----
    const radioVol = this.radioActive && !this._score && phase !== 'title' && phase !== 'dead' && phase !== 'busted' ? 0.42 * music * this._duckK(t) : 0;
    this._setP(this.radioGain.gain, radioVol, t, 0.25);
    this._reconcileRadio();
    this._updateMusic(dt, t, space, phase, music, veh);
    this._radioTick();
  }

  _setP(param, v, t, tc, force = false) {
    if (!force && param._v !== undefined && Math.abs(param._v - v) <= Math.abs(v) * 0.01 + 1e-4) return;
    param._v = v;
    param.setTargetAtTime(v, t, tc);
  }

  _onEnterCar(v) {
    this._radioOn = true;
    this._jingleNext = false;
    this._prevSpeed = Math.abs(Number(v?.speed) || 0);
    if (!this.radioBlocked) this._announce();
    if (this._live() && !this._extDoorEver) this._play('door', { volume: 0.7 }, true);
    this._reconcileRadio();
  }
  _onExitCar() {
    this._radioOn = false;
    this._reconcileRadio();
    if (this._live() && !this._extDoorEver) this._play('door', { volume: 0.7, delay: 0.25 }, true);
  }

  _updateSirens(t, playerVeh) {
    const list = this.G.vehicles?.list;
    const L = this._lis;
    let a = null, b = null, da = 1e9, db = 1e9;
    if (Array.isArray(list)) {
      for (const v of list) {
        if (!v || !v.sirenOn || v.wrecked || !v.position) continue;
        const dx = v.position.x - L.px, dz = v.position.z - L.pz;
        const d = dx * dx + dz * dz;
        if (d > 240 * 240) continue;
        if (d < da) { b = a; db = da; a = v; da = d; } else if (d < db) { b = v; db = d; }
      }
    }
    const pick = [a, b];
    // keep voice/vehicle assignment stable
    if (this.sirens[0].v === b || this.sirens[1].v === a) { pick[0] = b; pick[1] = a; }
    for (let k = 0; k < 2; k++) {
      const S = this.sirens[k], v = pick[k];
      S.v = v;
      if (!v) { this._setP(S.g.gain, 0, t, 0.15); this._setP(S.send.gain, 0, t, 0.15); continue; }
      const sp = this._spatial(v.position.x, 1.5, v.position.z, 14, 240);
      const mine = v === playerVeh;
      const gain = (mine ? 0.11 : 0.3 * sp.gain) * (this.G.state.phase === 'title' ? 0 : 1);
      this._setP(S.g.gain, gain, t, 0.08);
      this._setP(S.p.pan, mine ? 0 : sp.pan, t, 0.06);
      this._setP(S.lp.frequency, mine ? 6000 : (sp.lp || 9000), t, 0.1);
      this._setP(S.send.gain, mine ? 0 : clamp(sp.d / 120, 0.05, 0.6) * gain * 2, t, 0.2);
      // mode: wail <-> yelp <-> hi-lo, changes every few seconds per vehicle
      const id = typeof v.id === 'number' ? v.id : (hash(String(v.id).length, k) % 100);
      const mode = Math.floor((this.G.time.t + id * 2.3) / 6.5) % 3;
      if (mode !== S.mode) {
        S.mode = mode;
        if (mode === 0) { S.lfo.type = 'sine'; S.lfo.frequency.setValueAtTime(0.32, t); S.depth.gain.setValueAtTime(430, t); S.o.frequency.setValueAtTime(990, t); }
        else if (mode === 1) { S.lfo.type = 'triangle'; S.lfo.frequency.setValueAtTime(3.3, t); S.depth.gain.setValueAtTime(380, t); S.o.frequency.setValueAtTime(1080, t); }
        else { S.lfo.type = 'square'; S.lfo.frequency.setValueAtTime(0.95, t); S.depth.gain.setValueAtTime(170, t); S.o.frequency.setValueAtTime(760, t); }
      }
      // doppler from relative radial velocity (exaggerated a bit for feel)
      let cents = 0;
      if (!mine && sp.d > 1) {
        let vx = 0, vz = 0;
        if (v.velocity) { vx = v.velocity.x; vz = v.velocity.z; }
        else { const h = v.heading || 0, s = Number(v.speed) || 0; vx = Math.sin(h) * s; vz = Math.cos(h) * s; }
        const nx = (L.px - v.position.x) / sp.d, nz = (L.pz - v.position.z) / sp.d;
        const vr = (vx - L.vx) * nx + (vz - L.vz) * nz; // >0 approaching
        const fct = clamp(343 / (343 - vr * 1.6), 0.75, 1.3);
        cents = 1200 * Math.log2(fct);
      }
      this._setP(S.o.detune, cents, t, 0.08);
    }
  }

  _updateTraffic(t, playerVeh) {
    const list = this.G.vehicles?.list;
    const L = this._lis;
    let a = null, b = null, da = 1e9, db = 1e9;
    if (Array.isArray(list)) {
      for (const v of list) {
        if (!v || v === playerVeh || v.air || v.wrecked || !v.position || !v.driver) continue;
        const dx = v.position.x - L.px, dz = v.position.z - L.pz;
        const d = dx * dx + dz * dz;
        if (d > 38 * 38) continue;
        if (d < da) { b = a; db = da; a = v; da = d; } else if (d < db) { b = v; db = d; }
      }
    }
    const pick = [a, b];
    if (this.traffic[0].v === b || this.traffic[1].v === a) { pick[0] = b; pick[1] = a; }
    for (let k = 0; k < 2; k++) {
      const T = this.traffic[k], v = pick[k];
      T.v = v;
      if (!v || this.G.state.phase === 'title') { this._setP(T.g.gain, 0, t, 0.2); continue; }
      const sp = this._spatial(v.position.x, 0.8, v.position.z, 5, 40);
      const s = Math.abs(Number(v.speed) || 0);
      const P = ENGINE_PROFILES[v.type] || ENGINE_PROFILES.sedan;
      const sf = clamp(s / P.vmax, 0, 1);
      let g = 0; while (g < 4 && sf > GEAR_TOPS[g]) g++;
      const lo = g === 0 ? 0 : GEAR_TOPS[g - 1] * 0.52;
      const rf = clamp((sf - lo) / (GEAR_TOPS[g] - lo), 0, 1);
      const f = ((P.idle + (P.max - P.idle) * rf * 0.8) / 30) * P.mult;
      this._setP(T.o1.frequency, f, t, 0.08);
      this._setP(T.o2.frequency, f * 0.5, t, 0.08);
      this._setP(T.lp.frequency, 300 + rf * 700 + (P.diesel ? 0 : 200), t, 0.1);
      this._setP(T.g.gain, 0.12 * sp.gain * (0.35 + 0.65 * clamp(s / 12, 0, 1)) * P.gain, t, 0.12);
      this._setP(T.p.pan, sp.pan, t, 0.08);
    }
  }

  _ambientEvents(dt, night, beach, urban, inCar) {
    const A = this._ambT, phase = this.G.state.phase;
    if (phase !== 'playing' && phase !== 'title') return;
    const L = this._lis, r = this.rng;
    const far = (dmin, dmax) => { const a = r() * Math.PI * 2, d = dmin + r() * (dmax - dmin); return { x: L.px + Math.cos(a) * d, y: 3, z: L.pz + Math.sin(a) * d }; };
    const inside = inCar ? 0.5 : 1;
    A.horn -= dt;
    if (A.horn <= 0) {
      A.horn = (night ? 14 : 6) + r() * 14;
      if (urban > 0.3) this._play('horn', { position: far(70, 150), volume: 1.0 * inside * urban, pitch: 0.85 + r() * 0.35, duration: 0.15 + r() * 0.5 }, true);
    }
    A.bird -= dt;
    if (A.bird <= 0) {
      A.bird = 2.5 + r() * 7;
      if (night < 0.5 && !inCar) this._play('bird', { position: far(12, 40), volume: 0.5 * (1 - night) * urban }, true);
    }
    A.gull -= dt;
    if (A.gull <= 0) {
      A.gull = 4 + r() * 9;
      if (beach > 0.2 && night < 0.6) this._play('gull', { position: far(15, 60), volume: 0.6 * beach * inside }, true);
    }
    A.siren -= dt;
    if (A.siren <= 0) {
      A.siren = 35 + r() * 60;
      if (urban > 0.5 && !(this.G.police?.wanted > 0)) this._play('distantSiren', { position: far(160, 230), volume: 0.6 * inside }, true);
    }
    A.dog -= dt;
    if (A.dog <= 0) {
      A.dog = 18 + r() * 30;
      if (night > 0.5 && urban > 0.5 && !inCar) this._play('dog', { position: far(40, 90), volume: 0.4 }, true);
    }
  }

  _footsteps(dt, veh, playing) {
    const G = this.G, p = G.player;
    if (!p || veh || !playing || p.alive === false) { this._stepT = 0; return; }
    const pos = p.position;
    // splash when walking into the sea
    const wet = !!(pos && G.world?.isWater?.(pos.x, pos.z));
    if (wet && !this._inWater) this._play('splash', { position: pos, volume: 0.7 }, true);
    this._inWater = wet;
    if (this._now() - this._extStep < 3) return; // player module handles steps itself
    const v = p.velocity;
    if (!v || !pos || (pos.y > 0.35 && pos.y < 500)) return;
    const s = Math.hypot(v.x, v.z);
    if (s < 1.2) { this._stepT = 0.15; return; }
    const interval = s > 7 ? 0.26 : s > 4.5 ? 0.31 : 0.5;
    this._stepT -= dt;
    if (this._stepT <= 0) {
      this._stepT = interval;
      this._stepAlt = !this._stepAlt;
      const sand = pos.x > 400 && pos.x < 470;
      this._play('step', { position: pos, volume: clamp(0.35 + s * 0.06, 0.3, 0.8), pitch: this._stepAlt ? 1.06 : 0.95, surface: wet ? 'water' : sand ? 'sand' : 'hard' }, true);
    }
  }

  // ---------------------------------------------------------------------------
  // v2: shared material (built once, on first use)
  // ---------------------------------------------------------------------------
  _live() { return !!this.ctx && (this.ctx.state === 'running' || !!this._offline); }
  _later(fn, s) { if (!this._offline) setTimeout(fn, s * 1000); }
  _wave(key, n, amp) {
    const W = this._waves || (this._waves = {});
    if (W[key]) return W[key];
    const re = new Float32Array(n + 1), im = new Float32Array(n + 1);
    for (let k = 1; k <= n; k++) { const a = amp(k), ph = ((hash(k, n, key.length) % 1000) / 1000 - 0.5) * 1.6; re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); }
    return (W[key] = this.ctx.createPeriodicWave(re, im));
  }
  // impulse response of a room: early reflections by size, high frequencies die first
  _roomIR(rt) {
    const key = Math.round(rt * 10), I = this._irs || (this._irs = {});
    if (I[key]) return I[key];
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * rt * 1.15), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      const pre = Math.floor(sr * Math.min(0.018, 0.004 + rt * 0.008));
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / sr, k = 0.12 + 0.75 * Math.exp(-t * 5 / rt);
        lp += (Math.random() * 2 - 1 - lp) * k; d[i] = lp * Math.exp(-6.9 * t / rt) * 0.8;
      }
      for (let e = 0; e < 7; e++) { const i = Math.floor(sr * (0.004 + rt * 0.012 * (e + 1) * (0.8 + 0.4 * Math.random()))); if (i < n) d[i] += (e % 2 ? -1 : 1) * 0.55 * Math.pow(0.78, e); }
    }
    return (I[key] = b);
  }
  // twelve blade passes of a rotor, each a little different: pressure thump, slap and wash
  _slap(heavy) {
    const key = heavy ? 'slapH' : 'slapL';
    if (this.buf[key]) return this.buf[key];
    const sr = 22050, bpf = heavy ? 17.6 : 13.2, T = sr / bpf, N = 12, len = Math.floor(T * N), b = this.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    const f0 = heavy ? 74 : 98, f1 = heavy ? 36 : 44, dec = heavy ? 0.03 : 0.026;
    for (let p = 0; p < N; p++) {
      const at = Math.floor(p * T + (Math.random() - 0.5) * T * 0.03), amp = 0.86 + Math.random() * 0.28; let ph = 0, lp = 0, bp = 0;
      for (let i = 0; i < T * 1.5; i++) {
        const t = i / sr, x = Math.random() * 2 - 1;
        ph += (2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / 0.018))) / sr;
        const thump = Math.sin(ph) * Math.exp(-t / dec) * Math.min(1, t / 0.003);
        lp += (x - lp) * 0.32; bp += (lp - bp) * 0.05;
        const crack = (lp - bp) * Math.exp(-t / 0.008) * Math.min(1, t / 0.0015) * (heavy ? 1.7 : 2.4);
        const wash = (lp - bp) * 0.35 * Math.pow(Math.sin(Math.PI * Math.min(1, i / (T * 1.5))), 2);
        d[(at + i + len) % len] += amp * (thump * 0.62 + crack + wash);
      }
    }
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] *= 0.9 / pk;
    return (this.buf[key] = b);
  }
  // unintelligible speech: pulses through moving formants, syllables, breaths. voices = 1 is a single speaker.
  _speech(voices, secs) {
    const sr = 16000, n = Math.floor(sr * secs), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0), V = Object.values(VOWELS);
    for (let v = 0; v < voices; v++) {
      const fem = v % 2, base = fem ? 175 + Math.random() * 60 : 95 + Math.random() * 45, size = fem ? 1.15 : 0.98, amp = voices === 1 ? 1 : 0.35 + Math.random() * 0.65;
      let i = Math.floor(Math.random() * sr * (voices === 1 ? 0.02 : 1)), ph = 0, left = 0;
      const y = new Float64Array(6);
      while (i < n) {
        if (left <= 0) { left = 4 + Math.floor(Math.random() * 9); i += Math.floor(sr * (voices === 1 ? 0.12 : 0.25 + Math.random() * 0.9)); }
        left--;
        const len = Math.floor(sr * (0.1 + Math.random() * 0.13)), A0 = V[Math.floor(Math.random() * 5)], f0 = base * (0.88 + Math.random() * 0.3) * (left < 2 ? 0.84 : 1);
        const s = [1, 0.5, 0.22], c1 = [], r2 = [];
        for (let k = 0; k < 3; k++) { const r = Math.exp(-Math.PI * (70 + 45 * k) / sr); c1[k] = 2 * r * Math.cos(2 * Math.PI * Math.min(7000, A0[k] * size) / sr); r2[k] = -r * r; s[k] *= (1 - r) * 5; }
        const fric = Math.random() < 0.35 ? Math.floor(sr * 0.05) : 0; let hp = 0;
        for (let j = 0; j < len && i < n; j++, i++) {
          const e = Math.sin(Math.PI * Math.min(1, j / (len * 0.96))), env = Math.sqrt(Math.max(0, e));
          ph += f0 * (1 + 0.06 * Math.sin(j / len * 3)) / sr; if (ph >= 1) ph -= 1;
          const x = (ph < 0.12 ? 1 - ph / 0.12 : 0) - 0.06 + (Math.random() - 0.5) * 0.06; let o = 0;
          for (let k = 0; k < 3; k++) { const q = c1[k] * y[k * 2] + r2[k] * y[k * 2 + 1] + x * s[k]; y[k * 2 + 1] = y[k * 2]; y[k * 2] = q; o += q; }
          if (j < fric) { const w = Math.random() * 2 - 1; o += (w - hp) * 0.16 * Math.sin(Math.PI * j / fric); hp = w; }
          d[i] += o * env * amp;
        }
      }
    }
    // no seam in the loop, even level
    const f = Math.floor(sr * 0.08); let q = 0; for (let i = 0; i < f; i++) { const k = i / f; d[i] *= k; d[n - 1 - i] *= k; }
    for (let i = 0; i < n; i++) q += d[i] * d[i];
    const g = 0.16 / Math.sqrt(q / n + 1e-9); for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * g);
    return b;
  }
  // a stretch of the speaker's nonsense through a small loudspeaker
  _say(out, t, d, rate, peak, hp, lp, crush) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this._speaker(); s.loop = true; s.playbackRate.value = rate;
    const a = this._filter('highpass', hp, 0.8), b = this._filter('lowpass', lp, 0.8), g = this._gain(0), sh = c.createWaveShaper(); sh.curve = crush ? driveCurve(6) : this.curveSoft;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * 0.6, t + 0.02); g.gain.setValueAtTime(peak * 0.6, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d);
    s.connect(a); a.connect(sh); sh.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 5); s.stop(t + d + 0.05);
    s.onended = () => { s.disconnect(); a.disconnect(); sh.disconnect(); b.disconnect(); g.disconnect(); };
    return t + d;
  }
  _cry(out, t, f, d, up, down, fem) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = this._gain(f * 0.035), bs = [];
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.82, t); o.frequency.linearRampToValueAtTime(f * up, t + 0.1); o.frequency.linearRampToValueAtTime(f * down, t + d);
    l.frequency.value = 5.5 + Math.random() * 3; l.connect(lg); lg.connect(o.frequency);
    for (const [q, Q, a] of fem ? [[1050, 4, 1], [2700, 6, 0.55]] : [[760, 4, 1], [2250, 6, 0.55]]) { const b = this._filter('bandpass', q, Q), k = this._gain(a); o.connect(b); b.connect(k); k.connect(g); bs.push(b, k); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.035); g.gain.setValueAtTime(1, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + d); g.connect(out);
    o.start(t); l.start(t); o.stop(t + d + 0.05); l.stop(t + d + 0.05);
    o.onended = () => { for (const n of [o, l, lg, g, ...bs]) n.disconnect(); };
    return t + d + 0.05;
  }
  _babble() { return this.buf.babble || (this.buf.babble = this._speech(13, 6.7)); }
  _speaker() { return this.buf.speaker || (this.buf.speaker = this._speech(1, 6)); }
  _backfireTo(out, t, n, peak) {
    for (let k = 0; k < n; k++) {
      const tt = t + Math.random() * 0.05;
      this.noise(out, tt, { type: 'pink', dur: 0.09, peak: peak * 2, filt: { type: 'lowpass', f: 900, Q: 1 } });
      this.tone(out, tt, { f: 95, f2: 45, dur: 0.1, peak });
    }
  }

  // ---------------------------------------------------------------------------
  // v2: rooms. State follows world.space every frame, so whatever ends a visit (door, death, load) restores the street
  // ---------------------------------------------------------------------------
  /** def: see ROOM_TONES. A room object may also carry `tone: 'kind' | def`. */
  registerRoomTone(kind, def) { ROOM_TONES[String(kind).toLowerCase()] = def; }

  _updateRoom(dt, t, space) {
    const id = space ? space.id : null;
    if (id !== this._spaceId) {
      const prev = this._spaceId; this._spaceId = id;
      if (this._tone) { this._tone.stop(); this._tone = null; }
      this._room = null; this._juke = null;
      if (space) {
        const own = this.G.interiors?.room?.tone, def = this._room = own && typeof own === 'object' ? own : roomDef(own || space.kind), b = space.bounds;
        const side = b ? Math.sqrt(Math.max(4, (b[1] - b[0]) * (b[3] - b[2]))) : 8;
        const rt = def.rt || clamp((0.16 + side * 0.034) * (def.live ?? 1), 0.22, 2.2);
        // the reverb input is closed while the response changes
        this.roomVerb.buffer = this._roomIR(rt);
        this.debugRoom = { kind: space.kind, rt: +rt.toFixed(2) };
        this._tone = new RoomTone(this, def);
      }
      // the door (or the lift bell between floors), unless somebody just played it
      if (this.G.state.phase === 'playing') {
        const lift = space && prev && String(prev).split('@')[0] === String(id).split('@')[0];
        if (lift) this._play('lift', { volume: 0.5 }, true);
        else if (this._now() - (this._recent.get('door')?.t ?? -9) > 0.7) this._play('door', { volume: 0.45, pitch: space ? 1.15 : 1 }, true);
      }
    }
    // from the driver's seat the street comes through the glass (a bike has none)
    const rig = this.G.cameraRig, cab = this._inCabin = !space && !!rig?.inCabin && this.G.player?.vehicle?.type !== 'bike';
    this._setP(this.outGain.gain, space ? 0.1 : cab ? 0.62 : 1, t, 0.12);
    this._setP(this.outLP.frequency, space ? 500 : cab ? 1900 : 20000, t, 0.12);
    this._setP(this.roomVerbOut.gain, space ? (this._room?.wet ?? 0.4) : 0, t, space ? 0.1 : 0.05);
    this._setP(this.roomBus.gain, space ? 1 : 0, t, 0.1);
    if (this._tone && (this.G.state.phase === 'playing' || this.G.state.phase === 'cutscene')) this._tone.update(dt, this._lis);
    if (this._tone?.crowd) this._setP(this._tone.crowd.gain, this.G.club && this.G.club.open === false ? 0 : 0.16, t, 0.6);
  }

  // ---------------------------------------------------------------------------
  // v2: aircraft
  // ---------------------------------------------------------------------------
  /** Aircraft that are not in vehicles.list. obj: { type, position, velocity?, air? } read every frame. */
  trackAir(obj) { this._airExtra.add(obj); return obj; }
  untrackAir(obj) { this._airExtra.delete(obj); }

  _updateAir(dt, t, veh, phase) {
    const L = this._lis, list = this.G.vehicles?.list, own = veh?.air && (phase !== 'title' || this.titleAir) ? veh : null, best = this._airBest;
    best.length = 0;
    const consider = (v) => {
      if (!v || v === own || !v.position || v.removed || v.wrecked || v.exploded) return;
      const a = v.air; if (a && (a.rotor ?? 1) < 0.02 && !(a.throttle > 0.02 && a.rotor === undefined)) return;
      const P = airProfile(v), d = Math.hypot(v.position.x - L.px, (v.position.y || 0) - L.oy, v.position.z - L.pz);
      if (d > P.max_d) return;
      best.push({ v, s: P.ref / (P.ref + d) * (this._airV.has(v) ? 1.25 : 1) }); // keeps a voice unless clearly beaten
    };
    if (phase !== 'title' || this.titleAir) {
      if (Array.isArray(list)) for (const v of list) if (v?.air) consider(v);
      for (const v of this._airExtra) consider(v);
      const H = this.G.police?.heli; if (H?.pos && this.G.police.heliVoice === 'audio') { const o = H._snd || (H._snd = { type: 'heli', position: H.pos, velocity: H.vel, air: { kind: 'heli', throttle: 0.6, rotor: 1 } }); consider(o); }
    }
    best.sort((a, b) => b.s - a.s); best.length = Math.min(best.length, 2);
    for (const [v, V] of this._airV) if (v !== own && !best.some((b) => b.v === v)) { V.stop(v.wrecked || v.exploded ? 0.04 : 0.3); this._airV.delete(v); }
    if (own && !this._airV.has(own) && (own.wrecked || own.exploded)) return;
    for (const v of own ? [own, ...best.map((b) => b.v)] : best.map((b) => b.v)) {
      let V = this._airV.get(v);
      if (V && V.mine !== (v === own)) { V.stop(0.12); V = null; }      // boarded or left: the voice changes bus
      if (!V) { V = new AirVoice(this, v); V.mine = v === own; this._airV.set(v, V); }
      const S = this._spatial(v.position.x, (v.position.y || 0) + 1, v.position.z, V.P.ref, V.P.max_d, 320);
      const near = v === own ? 1 - smoothstep(26, 60, S.d) : 0;           // cutscene cameras leave the aircraft behind
      let dop = 1; V.aspect = 0;
      if (S.d > 1) {
        const vx = v.velocity?.x || 0, vy = v.velocity?.y || 0, vz = v.velocity?.z || 0, k = 1 / S.d;
        const nx = (L.px - v.position.x) * k, ny = (L.oy - (v.position.y || 0)) * k, nz = (L.pz - v.position.z) * k;
        const vr = (vx - L.vx) * nx + (vy - L.vy) * ny + (vz - L.vz) * nz; // > 0: coming closer
        dop = lerp(clamp(343 / (343 - clamp(vr, -200, 200)), 0.6, 1.9), 1, near);
        const sp = Math.hypot(vx, vy, vz); if (sp > 3) V.aspect = -(vx * nx + vy * ny + vz * nz) / sp;   // -1 nose towards us, 1 tail
      }
      V.update(dt, t, near, v === own && this.G.cameraRig?.airView === 2, S, dop);
    }
    // stall horn, only in Telmo's aircraft
    const st = !!own?.air?.stalled && !own.air.onGround && phase === 'playing';
    this._stallT = st ? 0.25 : (this._stallT || 0) - dt;
    this._setP(this.stall.gain, this._stallT > 0 ? 0.07 : 0, t, 0.015);
  }

  // falling and hanging from a canopy
  _updateFall(dt, t, veh) {
    const P = this.G.player, chute = !veh && P?.motion?.kind === 'chute', vy = P?.velocity?.y || 0;
    if (chute !== this._chute) { if (chute) this._play('chute', { volume: 1 }, true); this._chute = chute; }
    const v = Math.hypot(P?.velocity?.x || 0, vy, P?.velocity?.z || 0);
    this._setP(this.canopy.g.gain, chute ? 0.22 + 0.04 * clamp(v, 0, 16) : 0, t, chute ? 0.4 : 0.1);
    this._setP(this.canopy.bp.frequency, 330 + v * 32, t, 0.3);
    return !veh && !chute && vy < -9 ? smoothstep(9, 45, -vy) : 0;
  }

  // ---------------------------------------------------------------------------
  // v2: music outside the car radio (score, title, club, places, shops)
  // ---------------------------------------------------------------------------
  /** def: like STATION_DEFS / TRACK_DEFS. Only id is required; radio: true adds it to the car radio. Returns the id. */
  registerTrack(def) {
    const d = { name: def.id, genre: 'House', bpm: 122, swing: 0, seed: hash(...[...String(def.id)].map((c) => c.charCodeAt(0))), style: 'house', scale: 'minor', keys: [57], progs: [[0, 3, 5, 4]],
      form: ['groove', 'build', 'drop', 'drop2', 'break', 'build', 'drop', 'drop2'], pump: 0.2, delaySteps: 3, delayFb: 0.35, delayWet: 0.22, verb: 0.16, trim: 0.78, hook: 'marea', perc: 1, ...def };
    if (d.id === undefined || !SCALES[d.scale] || !(d.bpm > 0)) { console.warn('[audio] registerTrack', def); return null; }
    this._trackDefs.set(d.id, d); this._tracks.delete(d.id);
    if (d.radio && !this.radioDefs.some((q) => q.id === d.id)) {
      const off = this.stationIndex === this.offIndex;
      this.radioDefs.push(d); if (this.ready) this.stations.push(this._mkStation(d));
      if (off) this.stationIndex = this.offIndex;
    }
    return d.id;
  }
  get trackIds() { return [...this._trackDefs.keys()]; }
  _track(id) {
    let st = this._tracks.get(id);
    if (!st) { const d = this._trackDefs.get(id) || this.radioDefs.find((q) => q.id === id); if (!d) return null; st = new Station(this, d, this.musIn, this.musVerb); this._tracks.set(id, st); }
    return st;
  }
  /** Score: replaces every other music until stopTrack. restart: from its first bar (default), else as if it had been playing. */
  playTrack(id, { level = 1, restart = true, fade = 0.3, sync = false } = {}) {
    if (!this._trackDefs.has(id) && !this.radioDefs.some((q) => q.id === id)) return false;
    this._score = { id, level, restart, fade, sync, key: 'score' + (++this._trackN) }; return true;
  }
  stopTrack(fade = 0.8) { if (this._score) this._musFade = fade; this._score = null; }
  /** Request to the DJ. Changes on the next downbeat. null = the resident track. */
  setClubTrack(id = 'medusa') { id = id || 'medusa'; if (!this._trackDefs.has(id)) return false; if (id !== this.clubTrack) { this.clubTrack = id; this._clubN++; } return true; }
  /** Music that comes from a place. range: metres until silence · lp: Hz it is muffled to (20000 = in the open). */
  setVenue(id, { x, y = 2, z, track = 'medusa', level = 1, range = 110, ref = 10, lp = 20000 }) { this._venues.set(id, Object.assign(this._venues.get(id) || {}, { x, y, z, track, level, range, ref, lp })); }
  clearVenue(id) { this._venues.delete(id); }
  /** Title screen music on or off (hud.js). On by default whenever the phase is 'title'. */
  titleMusic(on) { this._titleOff = !on; }
  duckMusic(level = 0.4, seconds = 3) { this._duck = { k: level, until: this._now() + seconds }; }

  /** The music that is sounding outside the car radio, on the exact audio clock (what is heard now, latency included). */
  musicClock() {
    const M = this._mus; if (!M.st || !this.ctx) return null;
    const b = M.hold ?? M.st.beatAt(this.ctx.currentTime - this._latency()), bar = Math.floor(b / 4), type = bar >= 0 ? M.st.def.form[Math.floor(bar / 8) % M.st.def.form.length] : 'intro';
    const E = { drop: 1, drop2: 1, chorus: 0.9, build: 0.45 + 0.5 * (((bar % 8) + 8) % 8) / 8, groove: 0.6, verse: 0.55, break: 0.3, intro: 0.3, outro: 0.3 };
    return { id: M.id, bpm: M.st.def.bpm, beat: b, bar, section: type, energy: E[type] ?? 0.6, start: M.base };
  }
  _latency() { const c = this.ctx; return clamp(c.outputLatency || c.baseLatency || 0, 0, 0.3); }

  _wantMusic(space, phase) {
    const W = this._want; W.sync = false; W.restart = false; W.pan = 0; W.hp = 30; W.lp = 20000; W.send = 0; W.fade = 0.3; W.shelf = 0;
    const C = this._score;
    if (C) { W.id = C.id; W.key = C.key; W.level = C.level * 0.75; W.restart = C.restart; W.fade = C.fade; W.sync = C.sync; return W; }
    if (phase === 'title') { if (!this.titleTrack || this._titleOff) return null; W.id = W.key = this.titleTrack; W.level = 0.8; W.fade = 1.2; W.restart = true; return W; }
    const club = this.G.club;
    if (space && (space.kind === 'club' || space.id === CLUB.id)) {
      const open = club ? club.open !== false : true, m = this.clubMix;
      W.id = this.clubTrack; W.key = 'club' + this._clubN; W.sync = true; W.restart = this._clubN > 0;
      W.level = (open ? 1 : 0.16) * m.level; W.lp = Math.min(open ? 20000 : 1300, m.lp); W.send = open ? 0.2 : 0.35; W.shelf = 4;   // by day only a sound check
      return W;
    }
    if (space) {
      const m = this._room?.music; if (!m) return null;
      W.id = W.key = this._juke || m.track; W.level = m.level * (this._juke ? 2 : 1.5); W.hp = m.hp ?? 250; W.lp = m.lp ?? 3500; W.send = 0.25; return W;
    }
    // outdoors: the loudest place
    let bv = null, bg = 0.012;
    const V = this._clubVenue;
    if (club?.open && (this.G.world?.places?.club || this.G.world?.doorById?.(CLUB.id))) {
      const S = this._spatial(V.x, V.y, V.z, V.ref, V.range);
      if (S.gain * V.level > bg) { bg = S.gain * V.level; bv = V; W.pan = S.pan; W.lp = lerp(480, 190, smoothstep(6, 80, S.d)); } // through the walls: bass first
    }
    for (const v of this._venues.values()) {
      const S = this._spatial(v.x, v.y, v.z, v.ref, v.range), g = S.gain * v.level;
      if (g > bg) { bg = g; bv = v; W.pan = S.pan; W.lp = Math.min(v.lp, S.lp || 20000); }
    }
    if (!bv) return null;
    const isClub = bv === V;
    W.id = isClub ? this.clubTrack : bv.track; W.key = isClub || W.id === this.clubTrack ? 'club' + this._clubN : 'v' + W.id; W.level = bg; W.sync = isClub; W.restart = isClub && this._clubN > 0; W.shelf = isClub ? 5 : 2; W.fade = 0.4;
    return W;
  }

  _updateMusic(dt, t, space, phase, music, veh) {
    const M = this._mus, club = this.G.club, W = this._wantMusic(space, phase);
    if (W && !this._track(W.id)) return;
    const key = W ? W.key : null, spbOf = (st) => st.stepDur * 4;
    if (key !== M.key) {
      const st = W ? this._track(W.id) : null, old = M.st;
      const clubSwap = !!old && !!W?.sync && M.sync && M.hold === null && W.restart;
      let at = t + (old && old === st ? 0.36 : 0.08);
      if (clubSwap) { // DJ cut: the old song plays on to its next downbeat
        const b = old.beatAt(at); at += (Math.ceil(b / 4 - 1e-6) * 4 - b) * spbOf(old);
        if (old !== st) old.tick(t, at - t - 0.01);
      }
      if (old && old !== st) this._silenceStation(old, W ? (clubSwap ? 0.03 : W.fade / 3) : (this._musFade ?? 0.5) / 3, at - 0.03);
      if (old && !clubSwap) this._musFade = undefined;
      if (st) {
        st.build();
        if (W.sync && club) {
          // song time and club.beat share their bars: base is always a multiple of 4
          let cb = clubSwap ? M.base + old.beatAt(at) : club.beat + (at - t) / spbOf(st);
          if (W.restart && (clubSwap || M.clubKey !== key)) { M.base = Math.ceil(cb / 4 - 1e-4) * 4; at += (M.base - cb) * spbOf(st); cb = M.base; } // first bar, whole
          else if (M.clubKey !== key) M.base = 0;
          M.clubKey = key;
          st.epoch = at - (cb - M.base) * spbOf(st);
        } else if (W.restart) st.epoch = at;
        else if (!(st.epoch < t)) st.epoch = t - 8 * 16 * st.stepDur;                    // joins at its second section
        st.seek(at);
        const g = st.out.gain; g.cancelScheduledValues(t); if (old !== st) g.setValueAtTime(0, t);
        g.setValueAtTime(old === st ? 1 : 0, at - 0.02); g.linearRampToValueAtTime(1, at + (W.restart ? 0.01 : 0.25));
        if (st.def.lofi && !st.crackle) this._startCrackle(st, at);
      }
      M.st = st; M.key = key; M.id = W ? W.id : null; M.hold = null;
    }
    M.sync = !!W?.sync;
    const st = M.st;
    // a paused show waits for its music and the music for the show
    const paused = phase === 'paused' || phase === 'map';
    if (st && (M.sync || this._score?.restart)) {
      if (paused && M.hold === null) { M.hold = st.beatAt(t); this._holdGain(st, 0, t); }
      else if (!paused && M.hold !== null) { st.epoch = t + 0.06 - M.hold * spbOf(st); st.seek(t + 0.06); M.hold = null; this._holdGain(st, 1, t + 0.05); }
    } else if (M.hold !== null) { M.hold = null; if (st) { st.epoch = t - 8 * 16 * st.stepDur; st.seek(t); this._holdGain(st, 1, t); } }
    if (club) {
      if (st && M.sync) { club.bpm = st.def.bpm; club.beat = M.base + (M.hold ?? st.beatAt(t - this._latency())); club.synced = true; }
      else if (club.synced) club.synced = false;
    }
    if (W) {
      const dead = phase === 'dead' || phase === 'busted', duck = this._duckK(t);
      this._setP(this.musGain.gain, MUSIC_LEVEL * W.level * music * duck * (dead ? 0.4 : 1) * (veh && !this._score ? 0.7 : 1), t, 0.15);
      this._setP(this.musLP.frequency, W.lp, t, 0.12); this._setP(this.musHP.frequency, W.hp, t, 0.12);
      this._setP(this.musShelf.gain, W.shelf, t, 0.2); this._setP(this.musPan.pan, W.pan, t, 0.12);
      this._setP(this.musSend.gain, W.send, t, 0.2);
    } else { this._setP(this.musGain.gain, 0, t, 0.5); this._setP(this.musSend.gain, 0, t, 0.5); }
    if (st && M.hold === null) st.tick(t);
  }
  _holdGain(st, v, at) { const g = st.out.gain, now = this.ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(v, Math.max(now, at), 0.03); }
  _duckK(t) { const d = this._duck; return d && t < d.until ? d.k : 1; }
  _startCrackle(st, t) {
    st.crackle = this.ctx.createBufferSource(); st.crackle.buffer = this.buf.crackle; st.crackle.loop = true;
    st.crackleG = this._gain(0.22); st.crackle.connect(st.crackleG); st.crackleG.connect(st.out); st.crackle.start(t);
  }

  // ---------------------------------------------------------------------------
  // save
  // ---------------------------------------------------------------------------
  // `station` keeps the v1 meaning (0..2, 3 = off) for old versions; stationId decides when it is there
  serialize() { const id = this.stationId, k = LEGACY_IDS.indexOf(id); return { station: k < 0 ? 0 : k, stationId: id }; }
  deserialize(o) {
    if (!o) return;
    let id;
    if (o.stationId === null || typeof o.stationId === 'string') id = o.stationId;
    else if (typeof o.station === 'number') id = LEGACY_IDS[clamp(o.station | 0, 0, 3)];
    else return;
    const k = this.radioDefs.findIndex((d) => d.id === id);
    this.stationIndex = id === null ? this.offIndex : Math.max(0, k);
  }

  debug() {
    return {
      ctx: this.ctx?.state || 'none', station: this.stationName, radioOn: this.radioActive,
      radioVoices: this._voices, sfxVoices: this._sfxVoices, engine: this.engine ? this.debugEngine : null,
      music: this.musicClock(), room: this._spaceId ? this.debugRoom : null, air: [...(this._airV?.keys() || [])].map((v) => v.type),
      night: +this._night.toFixed(2), sirens: this.sirens?.filter((s) => s.v).length || 0,
    };
  }
}

// ---------------------------------------------------------------------------
// SFX library — fn(A, out, t, pitch, opts) -> end time
// ---------------------------------------------------------------------------
const GUNS = new Set(['pistol', 'smg', 'shotgun', 'rifle']);
const SFX_META = {
  _: { vol: 0.6, ref: 5, max: 120, wet: 0.05, jitter: 0.03 },
  pistol: { vol: 2.55, ref: 6, max: 260, wet: 0.35, jitter: 0.04 },
  smg: { vol: 2.66, ref: 6, max: 240, wet: 0.28, jitter: 0.05 },
  shotgun: { vol: 2.4, ref: 7, max: 300, wet: 0.45, jitter: 0.03 },
  rifle: { vol: 2.38, ref: 7, max: 320, wet: 0.42, jitter: 0.035 },
  explosion: { vol: 1.4, ref: 14, max: 500, wet: 0.6, jitter: 0.08 },
  crash: { vol: 1.53, ref: 8, max: 160, wet: 0.15, jitter: 0.08 },
  glass: { vol: 1.26, ref: 5, max: 90, wet: 0.12, jitter: 0.1 },
  horn: { vol: 0.65, ref: 8, max: 200, wet: 0.12, jitter: 0 },
  punch: { vol: 2.25, ref: 4, max: 60, wet: 0.02, jitter: 0.1 },
  step: { vol: 1.4, ref: 3, max: 30, wet: 0, jitter: 0.08 },
  door: { vol: 2.1, ref: 4, max: 50, wet: 0.03, jitter: 0.05 },
  splash: { vol: 1.4, ref: 6, max: 90, wet: 0.05, jitter: 0.1 },
  reload: { vol: 1, ref: 3, max: 30, wet: 0, jitter: 0.03 },
  empty: { vol: 4.5, ref: 3, max: 30, wet: 0, jitter: 0.05 },
  pickup: { vol: 0.83, ref: 4, max: 60, wet: 0.05, jitter: 0 },
  cash: { vol: 0.99, ref: 4, max: 60, wet: 0.05, jitter: 0 },
  mission: { vol: 0.7, ref: 5, max: 100, wet: 0.15, jitter: 0 },
  fail: { vol: 0.91, ref: 5, max: 100, wet: 0.2, jitter: 0 },
  ui: { vol: 1.75, ref: 5, max: 100, wet: 0, jitter: 0 },
  tick: { vol: 0.88, ref: 5, max: 100, wet: 0, jitter: 0 },
  checkpoint: { vol: 0.77, ref: 5, max: 100, wet: 0.05, jitter: 0 },
  wanted: { vol: 1.75, ref: 5, max: 100, wet: 0, jitter: 0 },
  evade: { vol: 0.59, ref: 5, max: 100, wet: 0.08, jitter: 0 },
  bird: { vol: 0.38, ref: 8, max: 80, wet: 0.05, jitter: 0.15 },
  gull: { vol: 0.7, ref: 10, max: 120, wet: 0.08, jitter: 0.1 },
  dog: { vol: 3.2, ref: 10, max: 150, wet: 0.2, jitter: 0.1 },
  distantSiren: { vol: 1.0, ref: 20, max: 400, wet: 0.4, jitter: 0.05 },
  land: { vol: 1, ref: 4, max: 40, wet: 0, jitter: 0.1 },
  melee: { vol: 1.8, ref: 4, max: 60, wet: 0.02, jitter: 0.1 },
  scream: { vol: 0.9, ref: 7, max: 90, wet: 0.12, jitter: 0.06 },
  shout: { vol: 0.8, ref: 7, max: 80, wet: 0.1, jitter: 0.08 },
  touchdown: { vol: 1.1, ref: 14, max: 220, wet: 0.08, jitter: 0.06 },
  chute: { vol: 1.1, ref: 8, max: 120, wet: 0.05, jitter: 0.05 },
  thunder: { vol: 1.6, ref: 160, max: 900, wet: 0.5, jitter: 0.12 },
  cheer: { vol: 0.8, ref: 8, max: 90, wet: 0.2, jitter: 0.04 },
  radio: { vol: 0.7, ref: 4, max: 60, wet: 0.02, jitter: 0.06 },
  page: { vol: 0.6, ref: 9, max: 120, wet: 0.5, jitter: 0 },
  creak: { vol: 1.6, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  trolley: { vol: 3, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  ratchet: { vol: 1.8, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  keys: { vol: 1.3, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  printer: { vol: 1.5, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  applause: { vol: 3, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  shutter: { vol: 2.4, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  chuteCut: { vol: 2.2, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  clunk: { vol: 1.0, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  danceHit: { vol: 1.1, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
  danceMiss: { vol: 1.1, ref: 4, max: 60, wet: 0.05, jitter: 0.05 },
};

const gunCore = (A, o, t, p, s) => {
  let e = 0;
  // supersonic crack
  e = Math.max(e, A.noise(o, t, { dur: s.crack, a: 0.0004, peak: s.crackPeak, filt: { type: 'highpass', f: 1600 * p }, filt2: { type: 'peaking', f: 4200 * p, Q: 1, gain: 5 } }));
  // body
  e = Math.max(e, A.noise(o, t, { dur: s.body, a: 0.0008, peak: s.bodyPeak, filt: { type: 'bandpass', f: s.bodyF * p, f2: s.bodyF * 0.45 * p, glide: s.body, Q: 0.9 } }));
  // low thump
  e = Math.max(e, A.tone(o, t, { f: s.thumpF * p, f2: 38 * p, glide: s.thump * 0.7, dur: s.thump, peak: s.thumpPeak, a: 0.0008, shaper: A.curveSoft }));
  // rolling tail
  e = Math.max(e, A.noise(o, t + 0.012, { type: 'brown', dur: s.tail, a: 0.015, peak: s.tailPeak, filt: { type: 'lowpass', f: 1100 * p, f2: 180, glide: s.tail } }));
  // mechanism
  e = Math.max(e, A.tone(o, t + 0.002, { type: 'square', f: 3200 * p, dur: 0.012, peak: 0.08 }));
  return e;
};

const SFX = {
  // ---- v2: rooms ------------------------------------------------------------
  creak: (A, o, t, p) => {
    let e = t; const n = 3 + Math.floor(Math.random() * 6), f = (180 + Math.random() * 220) * p;
    for (let k = 0; k < n; k++) e = Math.max(e, A.tone(o, t + k * (0.045 + Math.random() * 0.03), { type: 'sawtooth', f: f * (1 + k * 0.05), f2: f * (1.08 + k * 0.05), dur: 0.05, a: 0.01, peak: 0.28 * Math.sin(Math.PI * (k + 1) / (n + 1)), filt: { type: 'bandpass', f: 900 * p, Q: 5 } }));
    return e;
  },
  clock: (A, o, t, p) => { const q = (A._tick = !A._tick) ? 1 : 0.82; A.tone(o, t, { type: 'triangle', f: 2100 * q * p, dur: 0.02, peak: 0.35 }); return A.noise(o, t, { dur: 0.016, peak: 0.5, filt: { type: 'bandpass', f: 3100 * q, Q: 4 } }); },
  drip: (A, o, t, p) => { const f = 900 + Math.random() * 700; A.noise(o, t, { dur: 0.01, peak: 0.25, filt: { type: 'highpass', f: 3000 } }); return A.tone(o, t + 0.008, { f: f * p, f2: f * 1.9 * p, glide: 0.05, dur: 0.09, peak: 0.6 }); },
  clink: (A, o, t, p) => { let e = t; const f = (2300 + Math.random() * 900) * p; [1, 2.32, 3.86].forEach((r, k) => { e = Math.max(e, A.tone(o, t, { f: f * r, dur: 0.5 / (k + 1), peak: 0.3 / (k + 1), a: 0.001 })); }); if (Math.random() < 0.5) e = Math.max(e, A.tone(o, t + 0.09, { f: f * 1.12, dur: 0.35, peak: 0.2, a: 0.001 })); return e; },
  keys: (A, o, t, p) => { let e = t, tt = t; const n = 5 + Math.floor(Math.random() * 14); for (let k = 0; k < n; k++) { tt += 0.06 + Math.random() * 0.12; const h = Math.random(); e = Math.max(e, A.noise(o, tt, { dur: 0.018, peak: 0.3 + h * 0.3, filt: { type: 'bandpass', f: (1900 + h * 1500) * p, Q: 2 } })); A.tone(o, tt, { f: 240 + h * 90, dur: 0.02, peak: 0.12 }); } return e; },
  phone: (A, o, t, p) => { let e = t; for (let r = 0; r < 2; r++) for (let k = 0; k < 12; k++) for (const f of [1320, 1660]) e = Math.max(e, A.tone(o, t + r * 1.7 + k * 0.055, { type: 'triangle', f: f * p * (k % 2 ? 1.12 : 1), a: 0.004, hold: 0.03, dur: 0.03, peak: 0.2 })); return e; },
  printer: (A, o, t, p) => { let e = t; for (let k = 0; k < 9; k++) { e = Math.max(e, A.noise(o, t + k * 0.2, { dur: 0.08, a: 0.05, peak: 0.35, filt: { type: 'bandpass', f: (k % 2 ? 1500 : 1150) * p, Q: 2.5 } })); A.tone(o, t + k * 0.2, { type: 'sawtooth', f: 210 * p, a: 0.02, hold: 0.09, dur: 0.05, peak: 0.07, filt: { type: 'bandpass', f: 800, Q: 1 } }); } return e; },
  // a few words over a radio or a loudspeaker: nobody can tell which ones
  radio: (A, o, t, p) => {
    const d = 0.8 + Math.random() * 1.5, sq = (tt) => A.noise(o, tt, { dur: 0.05, a: 0.004, hold: 0.03, peak: 0.35, filt: { type: 'bandpass', f: 2100, Q: 0.9 } });
    sq(t); A._say(o, t + 0.08, d, 1.05 * p, 0.9, 480, 2700, true); return sq(t + d + 0.1);
  },
  page: (A, o, t, p) => {
    [[0, 76], [0.42, 72], [0.84, 67]].forEach(([dt, m]) => { for (const [r, k] of [[1, 0.4], [2.76, 0.1]]) A.tone(o, t + dt, { f: mtof(m) * r * p, dur: 1.3, a: 0.004, peak: k }); });
    const d = 2.6 + Math.random() * 2; A._say(o, t + 1.9, d, 1.2 * p, 0.75, 420, 2500, false); return t + 1.9 + d + 0.3;
  },
  monitor: (A, o, t, p) => A.tone(o, t, { f: 985 * p, a: 0.004, hold: 0.07, dur: 0.02, lin: true, peak: 0.5 }),
  beep: (A, o, t, p) => A.tone(o, t, { type: 'square', f: 1980 * p, a: 0.002, hold: 0.07, dur: 0.02, lin: true, peak: 0.2, filt: { type: 'lowpass', f: 5000 } }),
  bell: (A, o, t, p) => { let e = t; [[1, 0.5, 1.6], [2.4, 0.22, 0.9], [4.1, 0.12, 0.5]].forEach(([r, k, d]) => { e = Math.max(e, A.tone(o, t, { f: 1760 * r * p, a: 0.001, dur: d, peak: k })); }); return e; },
  lift: (A, o, t, p) => { let e = t; [[0, 79], [0.36, 74]].forEach(([dt, m]) => { for (const [r, k] of [[1, 0.5], [2.01, 0.14], [3.9, 0.06]]) e = Math.max(e, A.tone(o, t + dt, { f: mtof(m) * r * p, a: 0.003, dur: 0.9, peak: k })); }); A.noise(o, t + 0.5, { type: 'pink', dur: 0.7, a: 0.25, peak: 0.35, filt: { type: 'bandpass', f: 500, Q: 0.8 } }); return e; },
  trolley: (A, o, t, p) => { let e = t, tt = t; for (let k = 0; k < 13; k++) { tt += 0.085 + Math.random() * 0.02; const v = Math.sin(Math.PI * k / 12); e = Math.max(e, A.noise(o, tt, { type: 'pink', dur: 0.05, peak: 0.55 * v, filt: { type: 'bandpass', f: (k % 2 ? 620 : 480) * p, Q: 1.6 } })); } return e; },
  thud: (A, o, t, p) => { A.noise(o, t, { type: 'brown', dur: 0.25, peak: 0.6, filt: { type: 'lowpass', f: 260 * p } }); return A.tone(o, t, { f: 82 * p, f2: 46, dur: 0.22, peak: 0.6 }); },
  clank: (A, o, t, p) => { let e = t; const f = (310 + Math.random() * 260) * p; [1, 1.51, 2.27, 3.13, 4.4].forEach((r, k) => { e = Math.max(e, A.tone(o, t, { type: 'triangle', f: f * r, a: 0.001, dur: 0.7 / (1 + k * 0.6), peak: 0.22 / (1 + k * 0.4) })); }); A.noise(o, t, { dur: 0.03, peak: 0.5, filt: { type: 'bandpass', f: 2600, Q: 1 } }); return e; },
  ratchet: (A, o, t, p) => { let e = t, tt = t; for (let r = 0; r < 3; r++) { for (let k = 0; k < 8; k++) { tt += 0.026; e = Math.max(e, A.noise(o, tt, { dur: 0.012, peak: 0.55, filt: { type: 'bandpass', f: 3300 * p, Q: 3 } })); } tt += 0.22; } return e; },
  airgun: (A, o, t, p) => { let e = t; for (let r = 0; r < 2; r++) for (let k = 0; k < 16; k++) { const tt = t + r * 0.75 + k * 0.031; e = Math.max(e, A.noise(o, tt, { type: 'pink', dur: 0.02, peak: 0.8, filt: { type: 'bandpass', f: 1300 * p, Q: 1.2 } })); A.tone(o, tt, { type: 'sawtooth', f: 165 * p, dur: 0.02, peak: 0.16 }); } return e; },
  needle: (A, o, t, p) => { const d = 0.8 + Math.random() * 2; A.noise(o, t, { dur: 0.05, a: 0.03, hold: d, peak: 0.06, filt: { type: 'bandpass', f: 3000, Q: 2 } }); return A.tone(o, t, { type: 'sawtooth', f: 112 * p, f2: 118 * p, a: 0.04, hold: d, dur: 0.06, peak: 0.3, filt: { type: 'bandpass', f: 1500, Q: 1.1 } }); },
  hanger: (A, o, t, p) => { let e = t; for (let k = 0; k < 3; k++) e = Math.max(e, A.tone(o, t + k * 0.05 + Math.random() * 0.02, { type: 'triangle', f: (3400 + Math.random() * 900) * p, dur: 0.08, peak: 0.16 })); return Math.max(e, A.noise(o, t, { dur: 0.2, a: 0.08, peak: 0.25, filt: { type: 'bandpass', f: 4200, Q: 1.4 } })); },
  // ---- v2: crowd ------------------------------------------------------------
  cheer: (A, o, t, p, opts) => {
    const c = A.ctx, d = opts.duration ?? 2.6; let e = t + d;
    for (const [rate, off, f] of [[1.28, 0.4, 1500], [1.42, 2.9, 2300]]) {
      const s = c.createBufferSource(); s.buffer = A._babble(); s.loop = true; s.playbackRate.value = rate * p;
      const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 0.6; const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.5, t + 0.35); g.gain.setTargetAtTime(0, t + d * 0.45, d * 0.18);
      s.connect(b); b.connect(g); g.connect(o); s.start(t, off); s.stop(t + d + 0.3); s.onended = () => { s.disconnect(); b.disconnect(); g.disconnect(); };
    }
    for (let k = 0; k < 7; k++) { const f = (620 + Math.random() * 500) * p, tt = t + Math.random() * d * 0.4; A.tone(o, tt, { type: 'sawtooth', f: f * 0.8, f2: f * 1.3, glide: 0.25, a: 0.08, hold: 0.25, dur: 0.35, peak: 0.09, filt: { type: 'bandpass', f: 1300, Q: 1.6 } }); }
    A.tone(o, t + 0.3, { f: 1900 * p, f2: 2700 * p, glide: 0.18, a: 0.03, hold: 0.2, dur: 0.1, peak: 0.05 });
    return Math.max(e, SFX.applause(A, o, t + 0.2, p, { duration: d * 0.8 }));
  },
  applause: (A, o, t, p, opts) => {
    const d = opts.duration ?? 3; let e = t;
    for (let k = 0; k < 46 * Math.min(1.4, d / 2); k++) { const u = Math.random(), tt = t + u * d; e = Math.max(e, A.noise(o, tt, { dur: 0.022, a: 0.001, peak: (0.1 + Math.random() * 0.22) * (1 - u * 0.7), filt: { type: 'bandpass', f: (900 + Math.random() * 1500) * p, Q: 1.2 } })); }
    return e;
  },
  scream: (A, o, t, p) => { const d = 0.55 + Math.random() * 0.45, f = (330 + Math.random() * 110) * p; return A._cry(o, t, f, d, 1.12, 0.86, p > 1.15); },
  shout: (A, o, t, p) => A._cry(o, t, (210 + Math.random() * 90) * p, 0.25 + Math.random() * 0.15, 1.12, 0.75, p > 1.15),
  // ---- v2: air --------------------------------------------------------------
  clunk: (A, o, t, p) => { A.noise(o, t, { dur: 0.07, peak: 0.7, filt: { type: 'lowpass', f: 900 * p } }); A.tone(o, t, { type: 'triangle', f: 410 * p, dur: 0.05, peak: 0.2 }); return A.tone(o, t, { f: 120 * p, f2: 55, dur: 0.14, peak: 0.9 }); },
  touchdown: (A, o, t, p, opts) => { // tyres spin up: one chirp each, then the struts
    const n = opts.skid ? 0 : 2; let e = t;
    for (let k = 0; k < n; k++) { const tt = t + k * (0.05 + Math.random() * 0.05); e = Math.max(e, A.noise(o, tt, { dur: 0.16, a: 0.004, peak: 0.65, filt: { type: 'bandpass', f: 1900 * p, f2: 1250, glide: 0.15, Q: 5 } })); A.noise(o, tt, { dur: 0.1, peak: 0.3, filt: { type: 'bandpass', f: 3100, Q: 3 } }); }
    A.noise(o, t, { type: 'brown', dur: 0.4, peak: 0.8, filt: { type: 'lowpass', f: 420 } });
    if (opts.skid) A.noise(o, t + 0.03, { type: 'pink', dur: 0.35, a: 0.02, peak: 0.5, filt: { type: 'bandpass', f: 1400, Q: 1.2 } });
    return Math.max(e, A.tone(o, t + 0.01, { f: 74, f2: 38, dur: 0.35, peak: 0.9 }));
  },
  chute: (A, o, t, p) => { // the bag, the cloth running out, the canopy filling
    A.noise(o, t, { dur: 0.05, peak: 0.6, filt: { type: 'bandpass', f: 2600, Q: 1 } });
    A.noise(o, t + 0.05, { dur: 0.45, a: 0.3, peak: 0.55, filt: { type: 'bandpass', f: 700 * p, f2: 3200, glide: 0.4, Q: 0.8 } });
    A.tone(o, t + 0.52, { f: 105 * p, f2: 42, dur: 0.4, peak: 1 });
    return A.noise(o, t + 0.5, { type: 'pink', dur: 0.55, a: 0.012, peak: 1.1, filt: { type: 'lowpass', f: 1900, f2: 260, glide: 0.5 } });
  },
  chuteCut: (A, o, t, p) => { A.noise(o, t, { dur: 0.03, peak: 0.6, filt: { type: 'bandpass', f: 3200 * p, Q: 2 } }); return A.noise(o, t + 0.04, { type: 'pink', dur: 0.7, a: 0.05, peak: 0.6, filt: { type: 'bandpass', f: 1800, f2: 350, glide: 0.6, Q: 0.7 } }); },
  thunder: (A, o, t, p) => { let e = t; for (let k = 0; k < 5; k++) e = Math.max(e, A.noise(o, t + k * (0.25 + Math.random() * 0.5), { type: 'brown', dur: 1.6 + Math.random() * 1.6, a: 0.05 + k * 0.06, peak: 1 / (1 + k * 0.45), filt: { type: 'lowpass', f: (420 - k * 50) * p, f2: 80, glide: 2 } })); return e; },
  shutter: (A, o, t, p) => { A.noise(o, t, { dur: 0.016, peak: 0.8, filt: { type: 'bandpass', f: 3800 * p, Q: 1.5 } }); A.tone(o, t + 0.03, { type: 'sawtooth', f: 420, dur: 0.06, peak: 0.08 }); return A.noise(o, t + 0.075, { dur: 0.02, peak: 0.6, filt: { type: 'bandpass', f: 2700 * p, Q: 1.5 } }); },
  // ---- v2: dance game --------------------------------------------------------
  danceHit: (A, o, t, p) => { A.tone(o, t, { f: 1568 * p, dur: 0.16, a: 0.001, peak: 0.4 }); return A.tone(o, t, { f: 1568 * 3.51 * p, dur: 0.06, a: 0.001, peak: 0.14 }); },
  dancePerfect: (A, o, t, p) => { let e = t; [1568, 2349, 3136].forEach((f, k) => { e = Math.max(e, A.tone(o, t + k * 0.028, { f: f * p, dur: 0.24, a: 0.001, peak: 0.34 })); }); return e; },
  danceMiss: (A, o, t, p) => { A.noise(o, t, { dur: 0.08, peak: 0.3, filt: { type: 'lowpass', f: 700 } }); return A.tone(o, t, { type: 'triangle', f: 196 * p, f2: 147 * p, dur: 0.16, peak: 0.45 }); },
  pistol: (A, o, t, p) => gunCore(A, o, t, p, { crack: 0.05, crackPeak: 0.9, body: 0.14, bodyPeak: 0.7, bodyF: 1150, thumpF: 175, thump: 0.15, thumpPeak: 0.85, tail: 0.45, tailPeak: 0.35 }),
  smg: (A, o, t, p) => gunCore(A, o, t, p, { crack: 0.035, crackPeak: 0.75, body: 0.09, bodyPeak: 0.55, bodyF: 1500, thumpF: 150, thump: 0.09, thumpPeak: 0.6, tail: 0.28, tailPeak: 0.22 }),
  rifle: (A, o, t, p) => {
    const e = gunCore(A, o, t, p, { crack: 0.04, crackPeak: 1.0, body: 0.16, bodyPeak: 0.75, bodyF: 1350, thumpF: 140, thump: 0.18, thumpPeak: 0.95, tail: 0.7, tailPeak: 0.4 });
    A.noise(o, t, { dur: 0.02, peak: 0.6, filt: { type: 'highpass', f: 5000 } });
    return e;
  },
  shotgun: (A, o, t, p, opts) => {
    let e = gunCore(A, o, t, p, { crack: 0.06, crackPeak: 0.9, body: 0.3, bodyPeak: 0.9, bodyF: 800, thumpF: 120, thump: 0.3, thumpPeak: 1.0, tail: 0.9, tailPeak: 0.5 });
    if (opts.pump !== false) {
      e = Math.max(e, A.noise(o, t + 0.42, { dur: 0.04, peak: 0.25, filt: { type: 'bandpass', f: 2400, Q: 2 } }));
      A.tone(o, t + 0.42, { type: 'square', f: 900, dur: 0.02, peak: 0.07 });
      e = Math.max(e, A.noise(o, t + 0.58, { dur: 0.05, peak: 0.3, filt: { type: 'bandpass', f: 1800, Q: 2 } }));
      A.tone(o, t + 0.58, { type: 'square', f: 700, dur: 0.025, peak: 0.08 });
    }
    return e;
  },
  explosion: (A, o, t, p) => {
    let e = 0;
    e = Math.max(e, A.noise(o, t, { dur: 0.09, a: 0.0005, peak: 1.0, filt: { type: 'highpass', f: 900 } }));
    e = Math.max(e, A.tone(o, t, { f: 85 * p, f2: 24, glide: 1.0, dur: 1.4, peak: 1.0, a: 0.004, shaper: A.curveSoft }));
    e = Math.max(e, A.noise(o, t, { type: 'brown', dur: 2.6, a: 0.01, peak: 1.0, filt: { type: 'lowpass', f: 1400 * p, f2: 140, glide: 2.0, Q: 0.7 } }));
    e = Math.max(e, A.noise(o, t + 0.02, { type: 'pink', dur: 1.2, a: 0.02, peak: 0.45, filt: { type: 'bandpass', f: 700, f2: 250, glide: 1.0, Q: 0.6 } }));
    // debris crackle & rattling metal
    for (let k = 0; k < 26; k++) {
      const tt = t + 0.18 + Math.pow(Math.random(), 1.4) * 2.2;
      e = Math.max(e, A.noise(o, tt, { dur: 0.015 + Math.random() * 0.05, peak: 0.08 + Math.random() * 0.2, filt: { type: 'bandpass', f: 1200 + Math.random() * 5000, Q: 3 } }));
    }
    for (let k = 0; k < 4; k++) {
      const tt = t + 0.5 + Math.random() * 1.6;
      A.tone(o, tt, { type: 'triangle', f: 500 + Math.random() * 1500, dur: 0.15, peak: 0.05 });
      A.tone(o, tt, { f: 90 + Math.random() * 60, f2: 50, dur: 0.15, peak: 0.25 });
    }
    return e;
  },
  crash: (A, o, t, p, opts) => {
    let e = 0;
    e = Math.max(e, A.tone(o, t, { f: 95 * p, f2: 45, dur: 0.25, peak: 0.9, shaper: A.curveSoft }));
    e = Math.max(e, A.noise(o, t, { dur: 0.3, a: 0.001, peak: 0.85, filt: { type: 'bandpass', f: 1700 * p, f2: 600, glide: 0.3, Q: 0.7 } }));
    e = Math.max(e, A.noise(o, t, { type: 'brown', dur: 0.4, peak: 0.6, filt: { type: 'lowpass', f: 700 } }));
    const parts = [327, 519, 851, 1243, 1789, 2511];
    for (let k = 0; k < parts.length; k++) {
      const f = parts[k] * p * (0.9 + Math.random() * 0.2);
      e = Math.max(e, A.tone(o, t + Math.random() * 0.03, { type: k % 2 ? 'square' : 'triangle', f, f2: f * 0.94, dur: 0.15 + Math.random() * 0.45, peak: 0.06 + Math.random() * 0.06, filt: { type: 'lowpass', f: 5000 } }));
    }
    for (let k = 0; k < 5; k++) A.noise(o, t + 0.05 + Math.random() * 0.4, { dur: 0.03, peak: 0.12, filt: { type: 'bandpass', f: 2500 + Math.random() * 4000, Q: 4 } });
    if ((opts.volume ?? 1) > 0.6) SFX.glass(A, o, t + 0.02, p * 1.1, opts);
    return e;
  },
  glass: (A, o, t, p) => {
    let e = A.noise(o, t, { dur: 0.18, peak: 0.6, filt: { type: 'highpass', f: 3800 * p } });
    for (let k = 0; k < 16; k++) {
      const tt = t + Math.pow(Math.random(), 1.6) * 0.45;
      e = Math.max(e, A.tone(o, tt, { f: (2600 + Math.random() * 5200) * p, dur: 0.05 + Math.random() * 0.3, peak: 0.05 + Math.random() * 0.1 }));
    }
    return e;
  },
  horn: (A, o, t, p, opts) => {
    const d = opts.duration ?? 0.42;
    let e = 0;
    for (const f of [370, 466]) e = Math.max(e, A.tone(o, t, { type: 'sawtooth', f: f * p, dur: 0.06, a: 0.01, hold: d, peak: 0.22, shaper: A.curveSoft, filt: { type: 'lowpass', f: 2300, Q: 1.2 } }));
    return e;
  },
  punch: (A, o, t, p) => {
    let e = A.tone(o, t, { f: 140 * p, f2: 50, dur: 0.12, peak: 0.9 });
    e = Math.max(e, A.noise(o, t, { dur: 0.06, peak: 0.7, filt: { type: 'lowpass', f: 1400 * p } }));
    A.noise(o, t, { dur: 0.02, peak: 0.35, filt: { type: 'highpass', f: 2500 } });
    return e;
  },
  melee: (A, o, t, p) => SFX.punch(A, o, t, p * 0.9),
  step: (A, o, t, p, opts) => {
    const s = opts.surface || 'hard';
    if (s === 'sand') return A.noise(o, t, { dur: 0.11, a: 0.012, peak: 0.6, filt: { type: 'bandpass', f: 1800 * p, Q: 0.6 } });
    if (s === 'carpet') return A.noise(o, t, { dur: 0.07, a: 0.006, peak: 0.5, filt: { type: 'lowpass', f: 480 * p } });
    if (s === 'wood') { A.noise(o, t, { dur: 0.03, peak: 0.4, filt: { type: 'bandpass', f: 1100 * p, Q: 1 } }); return A.tone(o, t, { f: 165 * p, f2: 88, dur: 0.085, peak: 0.65 }); }
    if (s === 'marble') { A.tone(o, t, { f: 190 * p, f2: 90, dur: 0.04, peak: 0.35 }); return A.noise(o, t, { dur: 0.035, a: 0.0008, peak: 0.75, filt: { type: 'bandpass', f: 1900 * p, Q: 1.3 } }); }
    if (s === 'water') return A.noise(o, t, { dur: 0.18, a: 0.01, peak: 0.6, filt: { type: 'lowpass', f: 1500 * p, f2: 500, glide: 0.18 } });
    let e = A.noise(o, t, { dur: 0.05, peak: 0.7, filt: { type: 'bandpass', f: 700 * p, Q: 1.1 } });
    e = Math.max(e, A.tone(o, t, { f: 110 * p, f2: 70, dur: 0.05, peak: 0.4 }));
    A.noise(o, t + 0.012, { dur: 0.02, peak: 0.25, filt: { type: 'highpass', f: 3500 } });
    return e;
  },
  land: (A, o, t, p) => {
    let e = A.tone(o, t, { f: 100 * p, f2: 45, dur: 0.12, peak: 0.8 });
    e = Math.max(e, A.noise(o, t, { dur: 0.1, peak: 0.6, filt: { type: 'lowpass', f: 900 } }));
    return e;
  },
  door: (A, o, t, p) => {
    let e = A.tone(o, t, { f: 85 * p, f2: 50, dur: 0.16, peak: 0.8 });
    e = Math.max(e, A.noise(o, t, { dur: 0.12, peak: 0.6, filt: { type: 'lowpass', f: 600 } }));
    A.noise(o, t + 0.01, { dur: 0.025, peak: 0.3, filt: { type: 'bandpass', f: 2600, Q: 3 } });
    A.tone(o, t + 0.015, { type: 'square', f: 1400, dur: 0.012, peak: 0.05 });
    return e;
  },
  splash: (A, o, t, p) => {
    let e = A.noise(o, t, { dur: 0.6, a: 0.01, peak: 0.8, filt: { type: 'lowpass', f: 3500 * p, f2: 400, glide: 0.6 } });
    e = Math.max(e, A.noise(o, t, { dur: 0.2, peak: 0.4, filt: { type: 'highpass', f: 2000 } }));
    for (let k = 0; k < 7; k++) {
      const tt = t + 0.08 + Math.random() * 0.5, f = 500 + Math.random() * 900;
      e = Math.max(e, A.tone(o, tt, { f: f * p, f2: f * 2.2 * p, dur: 0.06, peak: 0.08 }));
    }
    return e;
  },
  reload: (A, o, t, p) => {
    let e = 0;
    e = Math.max(e, A.noise(o, t, { dur: 0.03, peak: 0.6, filt: { type: 'bandpass', f: 2200 * p, Q: 2 } }));
    A.tone(o, t, { type: 'square', f: 1100 * p, dur: 0.015, peak: 0.1 });
    e = Math.max(e, A.noise(o, t + 0.08, { dur: 0.12, a: 0.03, peak: 0.2, filt: { type: 'bandpass', f: 4000, Q: 1.5 } }));
    e = Math.max(e, A.noise(o, t + 0.24, { dur: 0.04, peak: 0.8, filt: { type: 'bandpass', f: 1600 * p, Q: 2 } }));
    A.tone(o, t + 0.24, { type: 'square', f: 800 * p, dur: 0.02, peak: 0.12 });
    return e;
  },
  empty: (A, o, t, p) => {
    let e = A.noise(o, t, { dur: 0.02, peak: 0.6, filt: { type: 'bandpass', f: 3400 * p, Q: 3 } });
    e = Math.max(e, A.tone(o, t, { type: 'square', f: 2200 * p, dur: 0.01, peak: 0.1 }));
    return e;
  },
  ui: (A, o, t, p) => A.tone(o, t, { type: 'triangle', f: 880 * p, f2: 1320 * p, glide: 0.04, dur: 0.07, peak: 0.6 }),
  tick: (A, o, t, p) => A.tone(o, t, { type: 'square', f: 1600 * p, dur: 0.03, peak: 0.25, filt: { type: 'lowpass', f: 3000 } }),
  pickup: (A, o, t, p) => {
    let e = 0;
    [72, 76, 79, 84].forEach((m, k) => { e = Math.max(e, A.tone(o, t + k * 0.055, { type: 'triangle', f: mtof(m) * p, dur: 0.22, peak: 0.45 })); });
    return e;
  },
  cash: (A, o, t, p) => {
    let e = 0;
    e = Math.max(e, A.tone(o, t, { type: 'triangle', f: 2093 * p, dur: 0.3, peak: 0.35 }));
    e = Math.max(e, A.tone(o, t + 0.07, { type: 'triangle', f: 2637 * p, dur: 0.5, peak: 0.4 }));
    e = Math.max(e, A.tone(o, t + 0.07, { f: 5274 * p, dur: 0.25, peak: 0.12 }));
    for (let k = 0; k < 6; k++) A.tone(o, t + 0.02 + Math.random() * 0.25, { f: (3000 + Math.random() * 3000) * p, dur: 0.06, peak: 0.06 });
    return e;
  },
  checkpoint: (A, o, t, p) => {
    let e = A.tone(o, t, { type: 'square', f: 988 * p, dur: 0.12, peak: 0.25, filt: { type: 'lowpass', f: 4000 } });
    e = Math.max(e, A.tone(o, t + 0.09, { type: 'square', f: 1319 * p, dur: 0.25, peak: 0.25, filt: { type: 'lowpass', f: 4000 } }));
    return e;
  },
  mission: (A, o, t, p) => {
    // original brassy success fanfare
    let e = 0;
    const brass = (tt, m, d, pk) => {
      for (const det of [-8, 0, 8]) e = Math.max(e, A.tone(o, tt, { type: 'sawtooth', f: mtof(m) * p, detune: det, a: 0.03, hold: d, dur: 0.35, peak: pk, filt: { type: 'lowpass', f: 800, f2: 3200, glide: 0.08, Q: 1 } }));
    };
    const stabs = [[0, [60, 64, 67]], [0.16, [62, 65, 69]], [0.32, [64, 67, 71]]];
    for (const [dt, ch] of stabs) for (const m of ch) brass(t + dt, m, 0.08, 0.07);
    for (const m of [65, 69, 72, 77]) brass(t + 0.52, m, 1.1, 0.07);
    [72, 74, 76, 79, 84].forEach((m, k) => brass(t + 0.52 + k * 0.1, m + 12, k === 4 ? 0.9 : 0.06, 0.05));
    e = Math.max(e, A.tone(o, t + 0.52, { f: 110, f2: 40, dur: 0.6, peak: 0.6 }));
    e = Math.max(e, A.noise(o, t + 0.52, { dur: 1.6, a: 0.01, peak: 0.25, filt: { type: 'highpass', f: 6000 } }));
    return e;
  },
  fail: (A, o, t, p) => {
    let e = 0;
    e = Math.max(e, A.tone(o, t, { f: 70, f2: 30, dur: 1.4, peak: 0.9, shaper: A.curveSoft }));
    for (const m of [45, 48, 51]) for (const det of [-10, 10]) e = Math.max(e, A.tone(o, t, { type: 'sawtooth', f: mtof(m + 12) * p, f2: mtof(m + 7) * p, glide: 1.6, detune: det, a: 0.02, hold: 0.6, dur: 1.0, peak: 0.06, filt: { type: 'lowpass', f: 1800, f2: 300, glide: 1.8 } }));
    e = Math.max(e, A.noise(o, t, { type: 'pink', dur: 1.6, a: 0.005, peak: 0.3, filt: { type: 'lowpass', f: 2500, f2: 120, glide: 1.6 } }));
    A.tone(o, t + 0.02, { type: 'triangle', f: 1760, f2: 220, glide: 1.2, dur: 1.3, peak: 0.05 });
    return e;
  },
  wanted: (A, o, t, p) => {
    // police radio squelch + two-beep alert
    let e = A.noise(o, t, { dur: 0.12, a: 0.005, hold: 0.04, peak: 0.35, filt: { type: 'bandpass', f: 1600, Q: 1.2 } });
    e = Math.max(e, A.tone(o, t + 0.14, { type: 'square', f: 1180 * p, dur: 0.05, hold: 0.06, peak: 0.12, filt: { type: 'lowpass', f: 3000 } }));
    e = Math.max(e, A.tone(o, t + 0.28, { type: 'square', f: 1580 * p, dur: 0.05, hold: 0.1, peak: 0.12, filt: { type: 'lowpass', f: 3000 } }));
    e = Math.max(e, A.noise(o, t + 0.45, { dur: 0.08, peak: 0.2, filt: { type: 'bandpass', f: 1800, Q: 1.2 } }));
    return e;
  },
  evade: (A, o, t, p) => {
    let e = 0;
    [67, 72, 76].forEach((m, k) => { e = Math.max(e, A.tone(o, t + k * 0.12, { type: 'sine', f: mtof(m) * p, dur: 0.6, peak: 0.25 })); });
    return e;
  },
  bird: (A, o, t, p) => {
    let e = 0;
    const n = 2 + Math.floor(Math.random() * 4), base = 2600 + Math.random() * 1800;
    for (let k = 0; k < n; k++) {
      const tt = t + k * (0.08 + Math.random() * 0.06), up = Math.random() < 0.5;
      e = Math.max(e, A.tone(o, tt, { f: base * p * (up ? 0.8 : 1.25), f2: base * p * (up ? 1.3 : 0.75), glide: 0.06, dur: 0.06, peak: 0.4 }));
    }
    return e;
  },
  gull: (A, o, t, p) => {
    let e = 0;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const tt = t + k * 0.32;
      e = Math.max(e, A.tone(o, tt, { type: 'sawtooth', f: 1450 * p, f2: 880 * p, glide: 0.22, a: 0.02, dur: 0.22, peak: 0.25, filt: { type: 'bandpass', f: 1700, Q: 1.5 } }));
    }
    return e;
  },
  dog: (A, o, t, p) => {
    let e = 0;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const tt = t + k * 0.35;
      e = Math.max(e, A.tone(o, tt, { type: 'sawtooth', f: 420 * p, f2: 260 * p, glide: 0.12, a: 0.005, dur: 0.12, peak: 0.3, filt: { type: 'bandpass', f: 900, Q: 1.2 } }));
      A.noise(o, tt, { dur: 0.08, peak: 0.15, filt: { type: 'bandpass', f: 1200, Q: 1 } });
    }
    return e;
  },
  distantSiren: (A, o, t, p) => {
    const c = A.ctx, dur = 4 + Math.random() * 3;
    const osc = c.createOscillator(); osc.type = 'square'; osc.frequency.value = 980 * p;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.3; const dg = c.createGain(); dg.gain.value = 400;
    lfo.connect(dg); dg.connect(osc.frequency);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 1.2); g.gain.setValueAtTime(0.3, t + dur - 1.5); g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(bp); bp.connect(g); g.connect(o);
    osc.start(t); lfo.start(t); osc.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    osc.onended = () => { osc.disconnect(); lfo.disconnect(); dg.disconnect(); bp.disconnect(); g.disconnect(); };
    return t + dur + 0.1;
  },
};
