// SOL ROJO — Puerto Palmera · audio module
// Everything is WebAudio synthesis: one-shot SFX, positional sounds, player engine,
// tyres, sirens with doppler, ambience (city / crickets / waves / wind) and three
// original procedurally composed radio stations driven by a lookahead sequencer.
import { clamp, lerp, damp, smoothstep, makeRng } from './util.js';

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
    id: 'calle', name: 'Calle 305', genre: 'Dembow urbano', bpm: 95, swing: 0.04, seed: 30505,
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
];

class Station {
  constructor(A, def) {
    this.A = A; this.def = def; this.name = def.name;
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
    this.out.connect(A.radioIn);
    // pre-mix: everything goes here, then optional lo-fi colouring
    this.pre = c.createGain(); this.pre.gain.value = d.trim || 1;
    if (d.lofi) {
      this.lofiLP = c.createBiquadFilter(); this.lofiLP.type = 'lowpass'; this.lofiLP.frequency.value = 3400; this.lofiLP.Q.value = 0.4;
      this.lofiHP = c.createBiquadFilter(); this.lofiHP.type = 'highpass'; this.lofiHP.frequency.value = 90;
      this.sat = c.createWaveShaper(); this.sat.curve = driveCurve(1.6);
      this.pre.connect(this.sat); this.sat.connect(this.lofiLP); this.lofiLP.connect(this.lofiHP); this.lofiHP.connect(this.out);
    } else this.pre.connect(this.out);
    this.drums = c.createGain(); this.drums.gain.value = 1; this.drums.connect(this.pre);
    // synth bus (sidechain pumped by the kick)
    this.synth = c.createGain(); this.synth.gain.value = 1;
    this.pump = c.createGain(); this.pump.gain.value = 1;
    this.synth.connect(this.pump); this.pump.connect(this.pre);
    // tempo delay
    this.dSend = c.createGain(); this.dSend.gain.value = d.delayWet;
    this.delay = c.createDelay(2); this.delay.delayTime.value = this.stepDur * d.delaySteps;
    this.dFb = c.createGain(); this.dFb.gain.value = d.delayFb;
    this.dLP = c.createBiquadFilter(); this.dLP.type = 'lowpass'; this.dLP.frequency.value = 2600;
    this.fx = c.createGain(); this.fx.gain.value = 1; // instruments that want the delay
    this.fx.connect(this.synth); this.fx.connect(this.dSend);
    this.dSend.connect(this.delay); this.delay.connect(this.dLP); this.dLP.connect(this.dFb); this.dFb.connect(this.delay);
    this.dLP.connect(this.pump);
    // reverb send (shared plate)
    this.vSend = c.createGain(); this.vSend.gain.value = d.verb;
    this.pump.connect(this.vSend); this.drums.connect(this.vSend);
    this.vSend.connect(A.radioVerb);
    // shared modulators: vibrato for leads, tape wobble for lo-fi
    this.vibLfo = c.createOscillator(); this.vibLfo.frequency.value = 5.4;
    this.vib = c.createGain(); this.vib.gain.value = d.lofi ? 8 : 14;
    this.vibLfo.connect(this.vib); this.vibLfo.start();
    this.wobLfo = c.createOscillator(); this.wobLfo.frequency.value = 0.55;
    this.wob = c.createGain(); this.wob.gain.value = d.lofi ? 9 : 0;
    this.wobLfo.connect(this.wob); this.wobLfo.start();
    // gated-snare return (Neón)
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
    const n = this.def.lofi ? 5 : 3;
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
      const g = this.pump.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(0.35, t); g.setTargetAtTime(1, t + 0.02, 0.09);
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
    this.A.noise(this.drums, t, { dur: 0.05, a: 0.012, peak, filt: { type: 'bandpass', f: 6500, Q: 1.2 } });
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
      A.tone(this.synth, t, { type: 'sawtooth', f: mtof(m), detune: -9, dur: 0.6, a: dur * 0.25, hold: dur * 0.6, peak, filt: { type: 'lowpass', f: cut, Q: 0.7 }, mod: this.wob });
      A.tone(this.synth, t, { type: 'sawtooth', f: mtof(m), detune: 9, dur: 0.6, a: dur * 0.25, hold: dur * 0.6, peak, filt: { type: 'lowpass', f: cut, Q: 0.7 }, mod: this.wob });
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
    if (this.def.id === 'neon') this._neon(B, s, t, bar);
    else if (this.def.id === 'calle') this._calle(B, s, t, bar);
    else this._brisa(B, s, t, bar);
  }

  _lead(B, s, t, bar, octave, fn, peak) {
    const P = B.P, m = P.motif[(bar % 2) * 16 + s];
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

  jingle(t) {
    const A = this.A, id = this.def.id;
    if (id === 'neon') {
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
// Audio system
// ---------------------------------------------------------------------------
const ENGINE_PROFILES = {
  sports: { mult: 1.0, idle: 950, max: 8200, vmax: 60, lope: 0.06, sub: 0.35, cut: 520, gain: 1.0, turbo: true },
  muscle: { mult: 0.62, idle: 750, max: 6400, vmax: 54, lope: 0.38, sub: 0.7, cut: 380, gain: 1.15 },
  sedan: { mult: 0.9, idle: 800, max: 6500, vmax: 47, lope: 0.08, sub: 0.45, cut: 360, gain: 0.85 },
  compact: { mult: 1.05, idle: 850, max: 6800, vmax: 42, lope: 0.05, sub: 0.3, cut: 380, gain: 0.8 },
  taxi: { mult: 0.92, idle: 800, max: 6200, vmax: 45, lope: 0.08, sub: 0.45, cut: 350, gain: 0.85 },
  police: { mult: 0.7, idle: 780, max: 6600, vmax: 55, lope: 0.25, sub: 0.6, cut: 400, gain: 1.05 },
  van: { mult: 0.6, idle: 700, max: 4600, vmax: 37, lope: 0.12, sub: 0.6, cut: 300, gain: 0.95 },
  truck: { mult: 0.42, idle: 600, max: 3200, vmax: 30, lope: 0.2, sub: 0.8, cut: 260, gain: 1.1, diesel: true },
  bike: { mult: 1.5, idle: 1200, max: 11000, vmax: 52, lope: 0.15, sub: 0.2, cut: 700, gain: 0.85 },
};
const GEAR_TOPS = [0.2, 0.36, 0.54, 0.76, 1.0];
const RADIO_OFF = 3;

export class Audio {
  constructor(G) {
    this.G = G;
    this.ctx = null;
    this.ready = false;
    this.stationNames = STATION_DEFS.map((d) => d.name).concat(['Radio apagada']);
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
    this.buf = { white, pink, brown, crackle };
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

    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
    this.engineBus = c.createGain(); this.engineBus.gain.value = 0.8; this.engineBus.connect(this.master);
    this.ambFilter = c.createBiquadFilter(); this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 18000;
    this.ambBus = c.createGain(); this.ambBus.gain.value = 1; this.ambBus.connect(this.ambFilter); this.ambFilter.connect(this.master);
    // urban reverb with slap-back reflections from buildings
    this.verbIn = c.createGain(); this.verbIn.gain.value = 1;
    this.verb = c.createConvolver(); this.verb.buffer = ir(2.4, 2.2, [[0.06, 0.5], [0.13, 0.35], [0.21, 0.25], [0.34, 0.15]]);
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.55;
    this.verbIn.connect(this.verb); this.verb.connect(this.verbOut); this.verbOut.connect(this.master);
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

    this.stations = STATION_DEFS.map((d) => new Station(this, d));
    const now = c.currentTime;
    for (const st of this.stations) st.epoch = now - (hash(st.def.seed, 5) % 997) * 0.37; // each "broadcast" is mid-song

    this._buildContinuous();
    this._radioTimer = setInterval(() => { try { this._radioTick(); } catch (e) {} }, 50);
    this.ready = true;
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
      src.connect(bp); bp.connect(g); g.connect(this.master);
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
      if (Math.abs(L.vx) > 150 || Math.abs(L.vz) > 150) { L.vx = L.vy = L.vz = 0; } // teleports
    }
    L.px = px; L.py = py; L.pz = pz;
    L.rx = e[0]; L.ry = e[1]; L.rz = e[2];
    L.fx = -e[8]; L.fy = -e[9]; L.fz = -e[10];
    L.ok = true;
  }
  _spatial(x, y, z, ref = 6, maxD = 260) {
    const L = this._lis, S = this._sp;
    const dx = x - L.px, dy = (y || 0) - L.py, dz = z - L.pz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    S.d = d;
    if (d > maxD) { S.gain = 0; return S; }
    const inv = d > 1e-3 ? 1 / d : 0;
    S.pan = clamp((dx * L.rx + dy * L.ry + dz * L.rz) * inv, -1, 1) * 0.85 * smoothstep(0.3, 3, d);
    const front = (dx * L.fx + dy * L.fy + dz * L.fz) * inv;
    S.gain = (ref / (ref + Math.max(0, d - ref))) * (1 - smoothstep(maxD * 0.65, maxD, d));
    let lp = d > 22 ? clamp(20000 * Math.pow(0.5, (d - 22) / 40), 700, 20000) : 0;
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
    if (!c || (c.state !== 'running' && !this._offline)) return false;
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
    const p = c.createStereoPanner(); p.pan.value = pan; tail.connect(p); p.connect(this.sfxBus);
    let send = null;
    if (wet > 0.001) { send = c.createGain(); send.gain.value = Math.min(1.5, wet); p.connect(send); send.connect(this.verbIn); }
    const pitch = (opts.pitch ?? 1) * (meta.jitter ? 1 + (Math.random() * 2 - 1) * meta.jitter : 1);
    const end = fn(this, head, t, pitch, opts) || t + 1;
    this._sfxVoices++;
    setTimeout(() => {
      this._sfxVoices--;
      try { head.disconnect(); f?.disconnect(); p.disconnect(); send?.disconnect(); } catch (e) {}
    }, Math.max(50, (end - c.currentTime + 0.3) * 1000));
    return true;
  }

  // ---------------------------------------------------------------------------
  // radio
  // ---------------------------------------------------------------------------
  get stationName() { return this.stationNames[this.stationIndex]; }
  get radioActive() { return this._radioOn && this.stationIndex !== RADIO_OFF; }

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
    if (!c || !this.ready || c.state !== 'running') return;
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

  _silenceStation(st, tc) {
    if (!st?.built) return;
    const now = this.ctx.currentTime;
    const g = st.out.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(0, now, tc);
    if (st.crackle) {
      const cr = st.crackle, cg = st.crackleG; st.crackle = null; st.crackleG = null;
      try { cr.stop(now + tc * 6 + 0.1); } catch (e) {}
      setTimeout(() => { try { cr.disconnect(); cg?.disconnect(); } catch (e) {} }, (tc * 6 + 0.5) * 1000);
    }
  }

  _announce() {
    const name = this.stationName;
    this.G.events?.emit?.('radio', { name, index: this.stationIndex, genre: STATION_DEFS[this.stationIndex]?.genre || null });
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
      else if (B.P.L.pad) st.pad(t, B.pad, sLeft * st.stepDur, st.def.id === 'calle' ? 0.025 : 0.04, 1400);
    }
    if (jingle) st.jingle(t + 0.02);
    if (st.def.lofi) {
      if (!st.crackle) {
        st.crackle = this.ctx.createBufferSource(); st.crackle.buffer = this.buf.crackle; st.crackle.loop = true;
        st.crackleG = this._gain(0.22); st.crackle.connect(st.crackleG); st.crackleG.connect(st.out); st.crackle.start(t);
      }
    }
  }

  _radioTick() {
    const c = this.ctx;
    if (!c || c.state !== 'running' || !this.radioActive || this._playingStation !== this.stationIndex) return;
    const st = this.stations[this.stationIndex];
    if (!st?.built) return;
    const now = c.currentTime, ahead = 0.32;
    if (st.nextTime < now - 0.25) { // tab was throttled: resync instead of bursting notes
      st.stepIdx = Math.ceil((now - st.epoch) / st.stepDur);
      st.nextTime = st.epoch + st.stepIdx * st.stepDur;
    }
    let guard = 0;
    while (st.nextTime < now + ahead && guard++ < 16) {
      const swing = (st.stepIdx % 2) ? st.def.swing * st.stepDur : 0;
      st.step(st.stepIdx, Math.max(now, st.nextTime + swing));
      st.stepIdx++;
      st.nextTime = st.epoch + st.stepIdx * st.stepDur;
    }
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
    if (veh && playing && G.input?.action?.('radio')) this.nextStation();

    const c = this.ctx;
    if (!c) return;
    if (c.state !== 'running') { if (c.state === 'suspended' && !this._resumeTried) { this._resumeTried = true; c.resume?.().catch?.(() => {}); } return; }
    this._removeGesture();
    const t = c.currentTime;
    this._updateListener(dt);
    const L = this._lis;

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
      if (!this.engine && !veh.wrecked && !(veh.health <= 0) && phase !== 'title') this._engineStart(veh);
      let drive = null;
      if (this.engine) drive = this._updateEngine(dt, veh, playing);
      // tyres
      let slip = 0;
      const vel = veh.velocity;
      if (vel && speed > 5) {
        const vl = Math.hypot(vel.x, vel.z);
        if (vl > 4) {
          const h = veh.heading || 0;
          const lat = Math.abs((vel.x * Math.cos(h) - vel.z * Math.sin(h)) / vl);
          slip = smoothstep(0.18, 0.55, lat);
        }
      }
      const hb = playing && G.input?.held?.('handbrake');
      if (hb && speed > 7) slip = Math.max(slip, 0.65);
      const thr = drive?.throttle ?? 0;
      if (playing && thr < -0.5 && (Number(veh.speed) || 0) > 14) slip = Math.max(slip, 0.45);
      if (playing && thr > 0.8 && speed < 4 && this.engine && this.engine.P.vmax > 45) slip = Math.max(slip, 0.25 * (1 - speed / 4));
      if (veh.drifting || veh.drift) slip = Math.max(slip, 0.7);
      const scr = slip * clamp(speed / 14, 0.3, 1) * 0.3;
      this._setP(this.screech.g.gain, phase === 'playing' ? scr : 0, t, 0.06);
      this._setP(this.screech.b1.frequency, 1700 + speed * 12, t, 0.1);
      // horn
      const hornHeld = playing && G.input?.held?.('horn');
      if (hornHeld !== this._hornOn) { this._hornOn = hornHeld; this._setP(this.horn.g.gain, hornHeld ? 0.11 : 0, t, 0.012, true); }
      // crash fallback: sudden deceleration
      const dv = this._prevSpeed - speed;
      if (playing && dv > 5 && t - this._lastCrash > 0.4) this._play('crash', { volume: clamp(dv / 15, 0.3, 1), position: veh.position }, true);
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
    const wind = smoothstep(14, 55, speed);
    this._setP(this.wind.g.gain, wind * (inCar ? 0.12 : 0.2), t, 0.2);
    this._setP(this.wind.bp.frequency, 350 + speed * 18, t, 0.3);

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
    const ambOn = phase === 'title' ? 0.7 : 1;
    this._setP(this.ambFilter.frequency, inCar ? 1500 : 18000, t, 0.3);
    this._setP(this.city.g.gain, (0.11 * (1 - night) + 0.05 * night) * urban * ambOn, t, 0.5);
    this._setP(this.crickets.g.gain, night * 0.045 * (1 - beach * 0.6) * ambOn, t, 0.8);
    this._setP(this.waves.g.gain, beach * 0.5 * ambOn, t, 0.5);
    // ocean is to the east (+x): pan waves by camera orientation
    this._setP(this.waves.pan.pan, clamp(L.rx * 0.8, -0.8, 0.8), t, 0.2);
    this._ambientEvents(dt, night, beach, urban, inCar);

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
    const radioVol = this.radioActive && phase !== 'title' && phase !== 'dead' && phase !== 'busted' ? 0.42 * music : 0;
    this._setP(this.radioGain.gain, radioVol, t, 0.25);
    this._reconcileRadio();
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
    this._announce();
    if (this.ctx && this.ready && this.ctx.state === 'running' && !this._extDoorEver) this._play('door', { volume: 0.7 }, true);
    this._reconcileRadio();
  }
  _onExitCar() {
    this._radioOn = false;
    this._reconcileRadio();
    if (this.ctx && this.ready && this.ctx.state === 'running' && !this._extDoorEver) this._play('door', { volume: 0.7, delay: 0.25 }, true);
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
        if (!v || v === playerVeh || v.wrecked || !v.position || !v.driver) continue;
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
    if (!v || !pos || pos.y > 0.35) return;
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
  // save
  // ---------------------------------------------------------------------------
  serialize() { return { station: this.stationIndex }; }
  deserialize(o) { if (o && typeof o.station === 'number') this.stationIndex = clamp(o.station | 0, 0, RADIO_OFF); }

  debug() {
    return {
      ctx: this.ctx?.state || 'none', station: this.stationName, radioOn: this.radioActive,
      radioVoices: this._voices, sfxVoices: this._sfxVoices, engine: this.engine ? this.debugEngine : null,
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
