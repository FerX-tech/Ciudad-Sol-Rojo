#!/usr/bin/env node
/*
 * SOL ROJO — Puerto Palmera · trailer soundtrack renderer
 * -------------------------------------------------------
 * Original score + sound design, synthesised offline in pure Node.js
 * (no samples, no dependencies, no browser). Everything is driven by the
 * cue sheet in trailer/shots.json (tempo, sections, music.cues, sfx list),
 * so a re-timed cue sheet re-renders a matching track.
 *
 *   node trailer/audio/make_music.mjs                    # default: ../shots.json -> this folder
 *   node trailer/audio/make_music.mjs --cues other.json --out /tmp/x
 *   node trailer/audio/make_music.mjs --length 95        # stretch/shrink the end card to 95 s
 *   options: --lufs -14  --tp -1  --seed 305  --bits 24  --no-stems  --quiet
 *
 * Outputs (in --out):
 *   trailer_mix.wav        48 kHz stereo 24-bit, mastered (≈ -14 LUFS, true peak ≤ -1 dBTP)
 *   trailer_music_stem.wav music only   } same master gain + same limiter gain curve,
 *   trailer_sfx_stem.wav   sound design } so music + sfx == mix (sample exact, before dither-free 24-bit rounding)
 *   cue_log.json           every placed musical section / SFX event (seconds)
 *
 * Musical language (original): A minor, 100 BPM. Warm detuned-saw pads,
 * sidechained pulse bass, 808 kicks, gated-reverb snare, a dembow 3+3+2 rim
 * layer in the drop, and a 4-bar pentatonic hook (E G A | C A G E | G E G C | D C A G).
 * Brand consistency with the game's own WebAudio synth (js/audio.js): police
 * siren = square 980 Hz ± 420 Hz LFO through a 1.3 kHz band-pass, horn = two saws 370/466 Hz.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); if (i < 0) return def; const v = argv[i + 1]; return (v === undefined || v.startsWith('--')) ? true : v; };
const CUES = path.resolve(arg('cues', path.join(HERE, '..', 'shots.json')));
const OUT = path.resolve(arg('out', HERE));
const TARGET_LUFS = +arg('lufs', -14);
const TARGET_TP = +arg('tp', -1);
const SEED = +arg('seed', 305);
const BITS = +arg('bits', 24);
const STEMS = !argv.includes('--no-stems');
const QUIET = argv.includes('--quiet');
const SR = 48000;
const log = (...a) => { if (!QUIET) console.log(...a); };
const T0 = Date.now();

// =============================================================================
// Cue sheet
// =============================================================================
const sheet = JSON.parse(fs.readFileSync(CUES, 'utf8'));
const BPM = sheet.tempo?.bpm ?? 100;
const BEAT = 60 / BPM, BAR = BEAT * 4, S16 = BEAT / 4;
const SEC = {};
for (const s of sheet.sections || []) SEC[s.id] = { start: s.start, end: s.end };
for (const id of ['cold_open', 'city', 'riser', 'drop', 'silence', 'logo', 'end_card'])
  if (!SEC[id]) throw new Error(`cue sheet ${CUES} has no section "${id}"`);
const ORIG_TOTAL = sheet.tempo?.totalSec ?? SEC.end_card.end;
let TOTAL = ORIG_TOTAL;
if (arg('length')) { TOTAL = +arg('length'); SEC.end_card.end = TOTAL; }
const NTOT = Math.round(TOTAL * SR);
const mcues = sheet.music?.cues || [];
const cueOf = (re) => mcues.find((c) => re.test(c.cue));
const cueT = (re, def) => { const c = cueOf(re); return c ? c.t : def; };
const cueNum = (re, inner, def) => { const c = cueOf(re); const m = c && c.cue.match(inner); return m ? +m[1] : def; };
const shotStarts = (sheet.shots || []).map((s) => s.start).sort((a, b) => a - b);
const nextCut = (t) => { for (const s of shotStarts) if (s > t + 0.05) return s; return TOTAL; };

const T = {};
T.intro = SEC.cold_open.start;
T.chord2 = cueT(/lone pluck|Pad moves to Fmaj7/i, T.intro + 2 * BAR);
T.chord3 = cueT(/Cmaj7\/G|pulse bass/i, T.intro + 4 * BAR);
T.chord4 = cueNum(/G6/i, /G6 \(([\d.]+)\)/, T.chord3 + BAR);
T.prelap = cueT(/pre-?lap/i, SEC.city.start - 2 * BEAT);
T.city = SEC.city.start;
T.arp = cueT(/arpeggio/i, T.city + 4 * BAR);
T.tease = cueT(/teased/i, T.city + 6.5 * BAR);
T.toms = cueT(/tom pattern/i, SEC.riser.start - 2 * BAR);
T.riser = SEC.riser.start;
T.roll16 = cueNum(/snare roll/i, /16ths \(([\d.]+)\)/, T.riser + 2 * BEAT);
T.roll32 = cueNum(/snare roll/i, /32nds \(([\d.]+)/, T.riser + 4 * BEAT);
T.cut = cueT(/EVERYTHING CUTS/i, SEC.drop.start - BEAT);
T.drop = sheet.music?.dropAt ?? SEC.drop.start;
T.phraseB = cueT(/Phrase B/i, T.drop + 4 * BAR);
T.phraseC = cueT(/Phrase C/i, T.drop + 8 * BAR);
{
  const c = cueOf(/Phrase C/i); const m = c && c.cue.match(/\(([\d.]+)-([\d.]+)[^)]*only boom/i);
  T.stop0 = m ? +m[1] : T.phraseC; T.stop1 = m ? +m[2] : T.phraseC + BEAT;
}
T.build = cueT(/Final build/i, SEC.drop.end - 2 * BAR);
T.fill = cueNum(/Final build/i, /last bar \(([\d.]+)/, SEC.drop.end - BAR);
T.slowmo = cueNum(/Final build/i, /pitch-down at ([\d.]+)/, SEC.drop.end - 2 * BEAT);
T.silence = (sheet.music?.silenceAt?.[0]) ?? SEC.silence.start;
T.revCym = cueT(/Reversed cymbal/i, SEC.logo.start - BEAT);
T.logo = sheet.music?.logoStingAt ?? SEC.logo.start;
T.outro = SEC.end_card.start;
T.outro2 = T.outro + BAR;                       // Fmaj7 -> Am(add9)
T.bell = cueT(/bell/i, ORIG_TOTAL - 2 * BEAT) + (TOTAL - ORIG_TOTAL);
T.fade0 = cueNum(/fade/i, /fade ([\d.]+)-/, ORIG_TOTAL - 0.8) + (TOTAL - ORIG_TOTAL);
{
  const c = cueOf(/distant siren/i); const m = c && c.cue.match(/\(([\d.]+)-([\d.]+)/);
  T.wind0 = m ? +m[1] : T.silence + 0.2; T.wind1 = m ? +m[2] : T.logo - 0.2;
}
log('timeline', Object.fromEntries(Object.entries(T).map(([k, v]) => [k, +v.toFixed(3)])));
const cueLog = { source: CUES, sr: SR, totalSec: TOTAL, bpm: BPM, timeline: T, music: [], sfx: [], unmatchedSfx: [] };

// =============================================================================
// Utilities
// =============================================================================
let rs = SEED >>> 0;
const rnd = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rn = () => rnd() * 2 - 1;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const dB = (x) => Math.pow(10, x / 20);
const S = (t) => Math.round(t * SR);
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const arr = (dur) => new Float32Array(Math.max(1, S(dur)));
/** piecewise curve, smoothstep between points [[t,v],...] */
const pw = (pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) if (t <= pts[k][0]) { const [a, va] = pts[k - 1], [b, vb] = pts[k]; return va + (vb - va) * smooth((t - a) / (b - a)); }
  return pts[pts.length - 1][1];
};
const peakNorm = (x, p = 1) => { let m = 1e-9; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); const g = p / m; for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
const peakNorm2 = (s, p = 1) => { let m = 1e-9; for (let i = 0; i < s.L.length; i++) m = Math.max(m, Math.abs(s.L[i]), Math.abs(s.R[i])); const g = p / m; for (let i = 0; i < s.L.length; i++) { s.L[i] *= g; s.R[i] *= g; } return s; };
const reverse2 = (s) => ({ L: s.L.slice().reverse(), R: s.R.slice().reverse() });

// ---------- filters ----------
/** Zavalishin TPT state-variable filter (stable under fast modulation). bpn = unity-gain band-pass */
class SVF {
  constructor(fc = 1000, Q = 0.707) { this.ic1 = 0; this.ic2 = 0; this.lp = 0; this.bp = 0; this.hp = 0; this.bpn = 0; this.set(fc, Q); }
  set(fc, Q = 0.707) { const g = Math.tan(Math.PI * clamp(fc, 8, SR * 0.45) / SR); this.k = 1 / Q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; return this; }
  tick(v0) {
    const v3 = v0 - this.ic2, v1 = this.a1 * this.ic1 + this.a2 * v3, v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2; this.bp = v1; this.bpn = v1 * this.k; this.hp = v0 - this.k * v1 - v2; return v2;
  }
}
/** RBJ biquad */
class BQ {
  constructor(type, f, Q = 0.707, gain = 0) {
    const w = TAU * clamp(f, 5, SR * 0.49) / SR, cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * Q), A = Math.pow(10, gain / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    else if (type === 'ls' || type === 'hs') {
      const sq = 2 * Math.sqrt(A) * al, s = type === 'ls' ? 1 : -1;
      b0 = A * ((A + 1) - s * (A - 1) * cs + sq); b1 = s * 2 * A * ((A - 1) - s * (A + 1) * cs); b2 = A * ((A + 1) - s * (A - 1) * cs - sq);
      a0 = (A + 1) + s * (A - 1) * cs + sq; a1 = -s * 2 * ((A - 1) + s * (A + 1) * cs); a2 = (A + 1) + s * (A - 1) * cs - sq;
    } else throw new Error('BQ type ' + type);
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; this.z1 = 0; this.z2 = 0;
  }
  tick(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
const filt = (x, ...specs) => { for (const sp of specs) { const f = new BQ(...sp); for (let i = 0; i < x.length; i++) x[i] = f.tick(x[i]); } return x; };

// ---------- noise ----------
const white = (n) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rn(); return x; };
const pink = (n) => {
  const x = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const w = rn(); b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; x[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22; }
  return x;
};
const brown = (n) => { const x = new Float32Array(n); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * rn()) / 1.02; x[i] = l * 3.5; } return x; };

// ---------- oscillators / envelopes ----------
const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
/** ADSR: linear attack, exponential decay toward s (≈98 % by d), exponential release to -60 dB in r */
const env = (t, a, d, s, r, gate) => {
  const lv = (x) => (x < a ? x / a : s + (1 - s) * Math.exp(-(x - a) / (d / 4 + 1e-9)));
  if (t < 0) return 0; if (t < gate) return lv(t); return lv(gate) * Math.exp(-6.9 * (t - gate) / r);
};

/**
 * Subtractive synth voice -> {L,R}. o: f (Hz or fn(t)), gate, a,d,s,r, saw,sq,tri,sine,sub (mix),
 * voices, detune (cents spread), width, cutoff, res, fenv (multiplier), fdec, cutLfo, cutLfoRate,
 * vib (semitones), vibRate, vibDelay, drive, amp, keyTrack
 */
function voice(o) {
  const gate = o.gate, rel = o.r ?? 0.2, n = S(gate + rel) + 1;
  const L = new Float32Array(n), R = new Float32Array(n);
  const nv = o.voices ?? 1, det = o.detune ?? 0, width = o.width ?? 0.7;
  const ph = new Float64Array(nv), inc = new Float64Array(nv), gl = new Float64Array(nv), gr = new Float64Array(nv), dc = new Float64Array(nv);
  for (let k = 0; k < nv; k++) {
    ph[k] = rnd(); const sp = nv === 1 ? 0 : (k / (nv - 1)) * 2 - 1; dc[k] = sp * det;
    const a = (sp * width + 1) * Math.PI / 4; gl[k] = Math.cos(a) * Math.SQRT2 / Math.sqrt(nv); gr[k] = Math.sin(a) * Math.SQRT2 / Math.sqrt(nv);
  }
  const wSaw = o.saw ?? 1, wSq = o.sq ?? 0, wTri = o.tri ?? 0, wSin = o.sine ?? 0, wSub = o.sub ?? 0;
  const fF = typeof o.f === 'function' ? o.f : null;
  const fl = new SVF(), fr = new SVF();
  const a = o.a ?? 0.005, d = o.d ?? 0.2, s = o.s ?? 0.7, amp = o.amp ?? 1, drive = o.drive ?? 0;
  const dn = drive ? Math.tanh(drive) : 1;
  let subPh = 0, f = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 15) === 0) {
      f = fF ? fF(t) : o.f;
      let vib = 0; if (o.vib) vib = o.vib * Math.sin(TAU * (o.vibRate ?? 5.5) * t) * smooth((t - (o.vibDelay ?? 0.2)) / 0.3);
      for (let k = 0; k < nv; k++) inc[k] = f * Math.pow(2, dc[k] / 1200 + vib / 12) / SR;
      let fc = (o.cutoff ?? 2000) * (1 + (o.fenv ?? 0) * Math.exp(-t / (o.fdec ?? 0.2)));
      if (o.keyTrack) fc *= Math.pow(f / 220, o.keyTrack);
      if (o.cutLfo) fc *= 1 + o.cutLfo * Math.sin(TAU * (o.cutLfoRate ?? 0.2) * t + (o.cutLfoPh ?? 0));
      if (o.cutFn) fc *= o.cutFn(t);
      fl.set(fc, o.res ?? 0.707); fr.set(fc, o.res ?? 0.707);
    }
    let sl = 0, sr = 0;
    for (let k = 0; k < nv; k++) {
      const p = ph[k], dt = inc[k]; let v = 0;
      if (wSaw) v += wSaw * (2 * p - 1 - blep(p, dt));
      if (wSq) { let q = p < 0.5 ? 1 : -1; q += blep(p, dt); q -= blep((p + 0.5) % 1, dt); v += wSq * q; }
      if (wTri) v += wTri * (1 - 4 * Math.abs(p - 0.5));
      if (wSin) v += wSin * Math.sin(TAU * p);
      let np = p + dt; if (np >= 1) np -= 1; ph[k] = np;
      sl += v * gl[k]; sr += v * gr[k];
    }
    if (wSub) { subPh += f * 0.5 / SR; if (subPh >= 1) subPh -= 1; const sv = wSub * Math.sin(TAU * subPh); sl += sv; sr += sv; }
    let l = fl.tick(sl), r = fr.tick(sr);
    if (drive) { l = Math.tanh(l * drive) / dn; r = Math.tanh(r * drive) / dn; }
    const e = env(t, a, d, s, rel, gate) * amp;
    L[i] = l * e; R[i] = r * e;
  }
  return { L, R };
}

/** FM bell */
function fmBell(f, dur = 3.2, o = {}) {
  const n = S(dur), x = new Float32Array(n), ratio = o.ratio ?? 3.5;
  for (let i = 0; i < n; i++) {
    const t = i / SR, idx = (o.index ?? 3) * Math.exp(-t / 0.5) + 0.25;
    const m = Math.sin(TAU * f * ratio * t);
    const v = Math.sin(TAU * f * t + idx * m) * Math.exp(-t / (o.decay ?? 1.3)) + 0.22 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t / 0.45);
    x[i] = v * Math.min(1, t / 0.002);
  }
  return x;
}

// =============================================================================
// Effects
// =============================================================================
function freeverb(inL, inR, o = {}) {
  const n = inL.length, room = o.room ?? 0.82, damp = o.damp ?? 0.3, width = o.width ?? 1;
  const sc = SR / 44100, CL = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], AL = [556, 441, 341, 225];
  const fb = room * 0.28 + 0.7, d1 = damp * 0.4, d2 = 1 - d1;
  const mk = (len) => ({ b: new Float32Array(len), i: 0, f: 0 });
  const cL = CL.map((l) => mk(Math.round(l * sc))), cR = CL.map((l) => mk(Math.round((l + 23) * sc)));
  const aL = AL.map((l) => mk(Math.round(l * sc))), aR = AL.map((l) => mk(Math.round((l + 23) * sc)));
  const pre = Math.max(1, S(o.predelay ?? 0.018)), pb = new Float32Array(pre); let pi = 0;
  const hp = new BQ('hp', o.hp ?? 220), lp = new BQ('lp', o.lp ?? 7500);
  const oL = new Float32Array(n), oR = new Float32Array(n), w1 = (width / 2 + 0.5), w2 = (1 - width) / 2;
  for (let i = 0; i < n; i++) {
    const xin = inL[i] + inR[i]; const xd = pb[pi]; pb[pi] = xin; pi = (pi + 1) % pre;
    const x = lp.tick(hp.tick(xd)) * 0.015;
    let sl = 0, sr = 0;
    for (let k = 0; k < 8; k++) {
      let c = cL[k]; let y = c.b[c.i]; c.f = y * d2 + c.f * d1; c.b[c.i] = x + c.f * fb; if (++c.i >= c.b.length) c.i = 0; sl += y;
      c = cR[k]; y = c.b[c.i]; c.f = y * d2 + c.f * d1; c.b[c.i] = x + c.f * fb; if (++c.i >= c.b.length) c.i = 0; sr += y;
    }
    for (let k = 0; k < 4; k++) {
      let a = aL[k]; let bo = a.b[a.i]; let y = -sl + bo; a.b[a.i] = sl + bo * 0.5; if (++a.i >= a.b.length) a.i = 0; sl = y;
      a = aR[k]; bo = a.b[a.i]; y = -sr + bo; a.b[a.i] = sr + bo * 0.5; if (++a.i >= a.b.length) a.i = 0; sr = y;
    }
    oL[i] = sl * w1 + sr * w2; oR[i] = sr * w1 + sl * w2;
  }
  return { L: oL, R: oR };
}
function pingpong(inL, inR, o) {
  const n = inL.length, d = Math.max(1, S(o.time)), bl = new Float32Array(d), br = new Float32Array(d);
  const fb = o.fb ?? 0.35, l1 = new BQ('lp', o.lp ?? 3500), l2 = new BQ('lp', o.lp ?? 3500), hp = new BQ('hp', o.hp ?? 250);
  const oL = new Float32Array(n), oR = new Float32Array(n); let k = 0;
  for (let i = 0; i < n; i++) {
    const yl = bl[k], yr = br[k], x = hp.tick((inL[i] + inR[i]) * 0.5);
    bl[k] = x + l1.tick(yr) * fb; br[k] = l2.tick(yl) * fb; oL[i] = yl; oR[i] = yr; k = (k + 1) % d;
  }
  return { L: oL, R: oR };
}

// =============================================================================
// Buses & groups
// =============================================================================
class Bus {
  constructor(t0, t1) { this.o = S(t0); this.n = Math.max(1, S(t1) - this.o); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); }
  add(t, L, R, gl = 1, gr = gl) {
    const i0 = S(t) - this.o, a = Math.max(0, -i0), b = Math.min(L.length, this.n - i0);
    for (let i = a; i < b; i++) { this.L[i0 + i] += L[i] * gl; this.R[i0 + i] += R[i] * gr; }
  }
}
/** a group = set of buses over a time window, mixed and processed together (masks are applied per group) */
class Group {
  constructor(name, t0, t1, o = {}) { this.name = name; this.t0 = t0; this.t1 = t1; this.o = o; this.b = {}; this.kicks = []; }
  bus(k) { return this.b[k] || (this.b[k] = new Bus(this.t0, this.t1)); }
  /** sig = Float32Array (mono) or {L,R}; pan -1..1 */
  put(k, t, sig, { g = 1, pan = 0, rev = 0, dly = 0 } = {}) {
    let L, R, gl, gr;
    if (sig.L) { L = sig.L; R = sig.R; gl = g * Math.min(1, 1 - pan); gr = g * Math.min(1, 1 + pan); }
    else { L = R = sig; const a = (pan + 1) * Math.PI / 4; gl = g * Math.cos(a) * Math.SQRT2; gr = g * Math.sin(a) * Math.SQRT2; }
    this.bus(k).add(t, L, R, gl, gr);
    if (rev) this.bus('rev').add(t, L, R, gl * rev, gr * rev);
    if (dly) this.bus('dly').add(t, L, R, gl * dly, gr * dly);
  }
  duckCurve() {
    const n = this.bus('rev').n, o = this.bus('rev').o, d = new Float32Array(n), len = S(0.4);
    for (const [t, v] of this.kicks) {
      const i0 = S(t) - o;
      for (let j = 0; j < len; j++) { const i = i0 + j; if (i < 0) continue; if (i >= n) break; const tt = j / SR; const e = (tt < 0.006 ? tt / 0.006 : Math.exp(-(tt - 0.006) / 0.09)) * v; if (e > d[i]) d[i] = e; }
    }
    return d;
  }
  /** mix buses with per-bus sidechain depth, add delay + reverb returns -> {L,R} */
  mix() {
    const depth = { bass: 0.78, pad: 0.6, syn: 0.32, arp: 0.45, ...(this.o.duck || {}) };
    const D = this.duckCurve(), n = D.length, L = new Float32Array(n), R = new Float32Array(n);
    for (const [k, b] of Object.entries(this.b)) {
      if (k === 'rev' || k === 'dly') continue;
      const dep = depth[k] || 0;
      for (let i = 0; i < n; i++) { const g = 1 - dep * D[i]; L[i] += b.L[i] * g; R[i] += b.R[i] * g; }
    }
    if (this.b.dly) {
      const dl = pingpong(this.b.dly.L, this.b.dly.R, this.o.delay || { time: 3 * S16, fb: 0.38 });
      const rv = this.bus('rev');
      for (let i = 0; i < n; i++) { L[i] += dl.L[i]; R[i] += dl.R[i]; rv.L[i] += dl.L[i] * 0.35; rv.R[i] += dl.R[i] * 0.35; }
    }
    if (this.b.rev) {
      const rv = freeverb(this.b.rev.L, this.b.rev.R, this.o.reverb || {});
      const w = this.o.revGain ?? 1;
      for (let i = 0; i < n; i++) { L[i] += rv.L[i] * w; R[i] += rv.R[i] * w; }
    }
    return { L, R, o: this.bus('rev').o, n };
  }
}
function maskAfter(s, t, fadeMs = 4) { const i0 = S(t) - s.o, f = Math.max(1, Math.round(fadeMs * SR / 1000)); for (let i = Math.max(0, i0 - f); i < s.n; i++) { const g = i >= i0 ? 0 : (i0 - i) / f; s.L[i] *= g; s.R[i] *= g; } }
/** tape-style slow-down between t0 and t1: playback rate eases 1 -> rateEnd */
function tapeSlow(s, t0, t1, rateEnd) {
  const i0 = S(t0) - s.o, i1 = Math.min(s.n, S(t1) - s.o), oL = s.L.slice(i0, i1 + 4), oR = s.R.slice(i0, i1 + 4);
  let pos = 0; const len = i1 - i0;
  for (let i = 0; i < len; i++) {
    const u = i / len, rate = 1 - (1 - rateEnd) * smooth(u * 1.4);
    const k = Math.floor(pos), fr = pos - k;
    s.L[i0 + i] = oL[k] * (1 - fr) + oL[k + 1] * fr; s.R[i0 + i] = oR[k] * (1 - fr) + oR[k + 1] * fr;
    pos += rate;
  }
}
function lowpassSweep(s, fcFn, Q = 0.75) {
  const fl = new SVF(), fr = new SVF();
  for (let i = 0; i < s.n; i++) {
    if ((i & 31) === 0) { const fc = fcFn((i + s.o) / SR); fl.set(fc, Q); fr.set(fc, Q); }
    s.L[i] = fl.tick(s.L[i]); s.R[i] = fr.tick(s.R[i]);
  }
}

// =============================================================================
// Drum synthesis
// =============================================================================
function kick(o = {}) {
  const dur = o.dur ?? 0.6, n = S(dur), x = new Float32Array(n), f0 = o.f0 ?? 55, fp = o.fp ?? 170, pd = o.pd ?? 0.035, ad = o.ad ?? 0.42, drv = o.drive ?? 1.6;
  let ph = 0; const dn = Math.tanh(drv);
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = f0 + (fp - f0) * Math.exp(-t / pd); ph += TAU * f / SR;
    const a = Math.exp(-t / ad) * Math.min(1, t / 0.0015) * (t > dur - 0.03 ? (dur - t) / 0.03 : 1);
    const v = Math.sin(ph) * a + (o.click ?? 0.25) * rn() * Math.exp(-t / 0.0025);
    x[i] = Math.tanh(v * drv) / dn;
  }
  return x;
}
function clap(o = {}) {
  const n = S(0.45), L = new Float32Array(n), R = new Float32Array(n), bl = new SVF(1150, 1.1), br = new SVF(1250, 1.1);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let e = 0;
    for (const off of [0, 0.010, 0.021]) if (t >= off) e = Math.max(e, Math.exp(-(t - off) / 0.0065));
    if (t >= 0.03) e = Math.max(e, 0.85 * Math.exp(-(t - 0.03) / (o.tail ?? 0.11)));
    bl.tick(rn() * e); br.tick(rn() * e); L[i] = bl.bpn * 1.6; R[i] = br.bpn * 1.6;
  }
  return { L, R };
}
const HATF = [205.3, 304.4, 369.6, 522.7, 540, 800];
function hat(open = false, o = {}) {
  const dur = open ? 0.42 : 0.09, n = S(dur), x = new Float32Array(n), ph = HATF.map(() => rnd()), hp = new BQ('hp', 7200, 0.8), bp = new BQ('peak', 10500, 1, 5);
  const dec = open ? (o.dec ?? 0.18) : (o.dec ?? 0.028);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let m = 0;
    for (let k = 0; k < 6; k++) { ph[k] += HATF[k] * 1.7 / SR; m += (ph[k] % 1) < 0.5 ? 1 : -1; }
    const v = m * 0.12 + rn() * 0.6;
    x[i] = bp.tick(hp.tick(v)) * Math.exp(-t / dec) * Math.min(1, t / 0.0008);
  }
  return x;
}
function rim() {
  const n = S(0.08), x = new Float32Array(n), bp = new BQ('bp', 2400, 2);
  for (let i = 0; i < n; i++) { const t = i / SR; x[i] = (Math.sin(TAU * 1720 * t) * 0.6 + Math.sin(TAU * 470 * t) * 0.5) * Math.exp(-t / 0.018) + bp.tick(rn()) * Math.exp(-t / 0.006) * 1.5; }
  return x;
}
function tom(f = 140) {
  const n = S(0.5), x = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, ff = f * (0.72 + 0.28 * Math.exp(-t / 0.08)); ph += TAU * ff / SR; x[i] = Math.tanh(1.4 * (Math.sin(ph) * Math.exp(-t / 0.22) + rn() * 0.18 * Math.exp(-t / 0.02))); }
  return x;
}
/** snare with an 80s gated-reverb tail */
function gatedSnare(o = {}) {
  const n = S(0.42), L = new Float32Array(n), R = new Float32Array(n), hold = o.hold ?? 0.22, tail = o.tail ?? 0.5;
  const nb = new BQ('bp', 1900, 0.6), tl1 = new SVF(4800, 0.6), tr1 = new SVF(4400, 0.6), h1 = new BQ('hp', 320), h2 = new BQ('hp', 320);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; ph += TAU * (175 + 60 * Math.exp(-t / 0.02)) / SR;
    const body = Math.sin(ph) * Math.exp(-t / 0.07) * 0.9, crack = nb.tick(rn()) * Math.exp(-t / 0.045) * 1.6;
    const ge = (t < 0.006 ? t / 0.006 : 1) * (t < hold ? 1 - 0.35 * t / hold : Math.max(0, 0.65 * (1 - (t - hold) / 0.018))) * tail;
    const gl = h1.tick(tl1.tick(rn())) * ge, gr = h2.tick(tr1.tick(rn())) * ge;
    const m = Math.tanh(1.3 * (body + crack));
    L[i] = m + gl; R[i] = m + gr;
  }
  return { L, R };
}
function crash(dur = 3, o = {}) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n), ph = HATF.map(() => rnd()), p = o.pitch ?? 2.3;
  const hl = new BQ('hp', 4200, 0.6), hr = new BQ('hp', 4000, 0.6), pl = new BQ('peak', 7800, 0.8, 4), pr = new BQ('peak', 8300, 0.8, 4);
  const dec = o.dec ?? dur / 4.5;
  for (let i = 0; i < n; i++) {
    const t = i / SR; let m = 0;
    for (let k = 0; k < 6; k++) { ph[k] += HATF[k] * p * (1 + 0.003 * k) / SR; m += (ph[k] % 1) < 0.5 ? 1 : -1; }
    const e = Math.exp(-t / dec) * Math.min(1, t / 0.0015) * (t > dur - 0.05 ? (dur - t) / 0.05 : 1);
    L[i] = pl.tick(hl.tick(m * 0.1 + rn() * 0.7)) * e; R[i] = pr.tick(hr.tick(m * 0.1 + rn() * 0.7)) * e;
  }
  return { L, R };
}
function reverseCymbal(len) { const c = crash(len + 0.6, { dec: (len + 0.6) / 2.2 }); const r = reverse2(c); const k = r.L.length - S(len); const out = { L: r.L.slice(k), R: r.R.slice(k) }; const n = out.L.length; for (let i = 0; i < n; i++) { const u = i / n, g = Math.pow(u, 1.5); out.L[i] *= g; out.R[i] *= g; } return out; }
function subBoom(o = {}) {
  const dur = o.dur ?? 2.2, n = S(dur), x = new Float32Array(n), f0 = o.f0 ?? 62, f1 = o.f1 ?? 28; let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t / (o.glide ?? 0.35)); ph += TAU * f / SR; x[i] = Math.tanh(1.5 * Math.sin(ph) * Math.exp(-t / (o.dec ?? 0.7))) * Math.min(1, t / 0.002) + rn() * 0.4 * Math.exp(-t / 0.004); }
  return x;
}
function noiseRiser(dur, o = {}) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n), bl = new SVF(), br = new SVF(); const f0 = o.f0 ?? 250, f1 = o.f1 ?? 9000;
  for (let i = 0; i < n; i++) {
    const u = i / n; if ((i & 31) === 0) { const fc = f0 * Math.pow(f1 / f0, u); bl.set(fc, 1.4); br.set(fc * 1.05, 1.4); }
    const a = Math.pow(u, o.curve ?? 2.2);
    bl.tick(rn()); br.tick(rn()); L[i] = bl.bpn * a; R[i] = br.bpn * a;
  }
  return { L, R };
}

// =============================================================================
// SFX synthesis
// =============================================================================
/** V8-ish engine: firing pulses with per-cylinder unevenness -> formant resonators -> drive */
function engineSynth(dur, rpmFn, thrFn, o = {}) {
  const n = S(dur), x = new Float32Array(n), cyl = o.cyl ?? 8, pat = o.pat ?? [1, 0.62, 0.86, 0.55, 0.97, 0.7, 0.6, 0.9];
  const r1 = new SVF(), r2 = new SVF(), r3 = new SVF(), lp = new SVF(); const dec = Math.exp(-1 / (SR * (o.pulse ?? 0.0022)));
  let ph = 0, k = 0, pulse = 0, ff = 50, thr = 0, cph = 0; const drv = o.drive ?? 2.2;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if ((i & 15) === 0) {
      const rpm = rpmFn(t); thr = clamp(thrFn(t), 0, 1); ff = rpm / 60 * cyl / 2;
      r1.set(90 + ff * 0.5, 2.4); r2.set(420 + ff * 2.4, 3.2); r3.set((o.whine ?? 1600) + ff * 6, 6); lp.set((o.lp ?? 900) + thr * 3800 + ff * 5, 0.7);
    }
    ph += ff / SR; if (ph >= 1) { ph -= 1; k++; pulse += pat[k % cyl] * (0.45 + 0.55 * thr) * (1 + (o.rough ?? 0.28) * rn()); }
    pulse *= dec; cph += ff / (cyl / 2) / SR;
    const ex = pulse + rn() * 0.05 * (0.25 + thr);
    r1.tick(ex); r2.tick(ex); r3.tick(ex);
    const y = lp.tick(r1.bp * 0.9 + r2.bp * 0.55 + r3.bpn * 0.05 * thr + ex * 0.3) + 0.18 * Math.sin(TAU * cph) * (0.4 + thr);
    x[i] = Math.tanh(y * drv * (0.6 + 0.6 * thr));
  }
  return peakNorm(filt(x, ['hp', 35]), 1);
}
/** doppler/distance geometry for a source passing at closest distance d (m) at time tc with speed v (m/s) */
const passGeom = (tc, v, d, dir = 1) => ({
  pitch: (t) => { const x = v * (t - tc), r = Math.hypot(x, d); return 343 / (343 + v * x / r); },
  gain: (t) => d / Math.max(d, Math.hypot(v * (t - tc), d)),
  pan: (t) => { const x = v * (t - tc); return clamp(dir * x / Math.hypot(x, d), -1, 1) * 0.9; },
});
/** apply time-varying gain/pan/distance low-pass -> {L,R} */
function spatial(x, gainFn, panFn, o = {}) {
  const n = x.length, L = new Float32Array(n), R = new Float32Array(n), lp = new SVF();
  for (let i = 0; i < n; i++) {
    const t = i / SR, g = gainFn(t);
    if ((i & 31) === 0) lp.set((o.lpMin ?? 1200) + (o.lpMax ?? 16000) * Math.pow(g, 1.5), 0.7);
    const v = lp.tick(x[i]) * g, a = (panFn(t) + 1) * Math.PI / 4;
    L[i] = v * Math.cos(a) * Math.SQRT2; R[i] = v * Math.sin(a) * Math.SQRT2;
  }
  return { L, R };
}
function waves(dur, o = {}) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n);
  const ev = []; let t = -2 + rnd() * 1.5; while (t < dur) { ev.push([t, 0.6 + 0.4 * rnd(), 1.6 + rnd() * 1.2, 2.5 + rnd() * 1.5]); t += 4.2 + rnd() * 2.8; }
  const swell = (tt) => { let e = 0.08; for (const [t0, a, rise, fall] of ev) { const u = tt - t0; if (u < 0 || u > rise + fall * 3) continue; e += u < rise ? a * Math.pow(u / rise, 2) : a * Math.exp(-(u - rise) / fall * 1.6); } return Math.min(1.2, e); };
  for (const [C, off, seedN] of [[L, 0, 0], [R, 0.35, 1]]) {
    const pn = pink(n), wn = white(n), br = brown(n), lp = new SVF(), fh = new BQ('hp', 2800, 0.6), rl = new BQ('lp', 140);
    for (let i = 0; i < n; i++) {
      const tt = i / SR - off * (seedN ? 1 : 0); const e = swell(tt);
      if ((i & 63) === 0) lp.set(260 + 2600 * e * e, 0.6);
      C[i] = lp.tick(pn[i]) * (0.25 + 0.9 * e) + fh.tick(wn[i]) * 0.22 * Math.pow(e, 3) + rl.tick(br[i]) * 0.16;
    }
  }
  const fi = S(o.fadeIn ?? 1.5), fo = S(o.fadeOut ?? 0.5);
  for (let i = 0; i < n; i++) { const g = Math.min(1, i / fi, (n - i) / fo); L[i] *= g; R[i] *= g; }
  filt(L, ['hp', 35]); filt(R, ['hp', 35]);
  return { L, R };
}
function gull() {
  const calls = 2 + (rnd() * 2 | 0), n = S(calls * 0.36 + 0.4), x = new Float32Array(n);
  for (let c = 0; c < calls; c++) {
    const tc = c * (0.3 + rnd() * 0.08), dur = 0.24 + rnd() * 0.08, i0 = S(tc), m = S(dur), base = 1.0 + rnd() * 0.15; let p = 0;
    for (let i = 0; i < m && i0 + i < n; i++) {
      const u = i / m, f = base * (u < 0.22 ? 1500 + 1000 * (u / 0.22) : 2500 - 1250 * ((u - 0.22) / 0.78));
      p += TAU * f * (1 + 0.015 * rn()) / SR;
      x[i0 + i] += (Math.sin(p) + 0.45 * Math.sin(2 * p) + 0.2 * Math.sin(3 * p)) * Math.pow(Math.sin(Math.PI * u), 0.6) * (c === 0 ? 1 : 0.8);
    }
  }
  return filt(x, ['bp', 2100, 0.7], ['lp', 5200]);
}
function waveCrash() {
  const n = S(3.2), L = new Float32Array(n), R = new Float32Array(n), a = new SVF(), b = new SVF(), nl = pink(n), nr = pink(n), wl = white(n), wr = white(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR; if ((i & 31) === 0) { const fc = 600 + 5500 * Math.exp(-t / 0.7); a.set(fc, 0.6); b.set(fc * 0.95, 0.6); }
    const e = (t < 0.18 ? Math.pow(t / 0.18, 2) : Math.exp(-(t - 0.18) / 0.9));
    L[i] = (a.tick(nl[i] + wl[i] * 0.3)) * e; R[i] = (b.tick(nr[i] + wr[i] * 0.3)) * e;
  }
  return { L, R };
}
function breeze(dur) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n), bl = new SVF(), br = new SVF(), pl = pink(n), pr = pink(n), hl = new BQ('hp', 3000), hr = new BQ('hp', 3200);
  let lv = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = t / dur, e = Math.sin(Math.PI * u);
    if ((i & 63) === 0) { const fc = 700 + 600 * Math.sin(TAU * 0.4 * t); bl.set(fc, 0.8); br.set(fc * 1.2, 0.8); }
    if ((i & 255) === 0) lv = 0.5 + 0.5 * rnd();
    bl.tick(pl[i]); br.tick(pr[i]);
    L[i] = (bl.bpn + hl.tick(rn()) * 0.15 * lv) * e; R[i] = (br.bpn + hr.tick(rn()) * 0.15 * lv) * e;
  }
  return { L, R };
}
function modal(freqs, decs, amps, dur, o = {}) {
  const n = S(dur), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; for (let k = 0; k < freqs.length; k++) v += amps[k] * Math.sin(TAU * freqs[k] * t + k) * Math.exp(-t / decs[k]); x[i] = v * Math.min(1, t / 0.0005) + (o.strike ?? 0.5) * rn() * Math.exp(-t / 0.003); }
  return x;
}
const clank = (sc = 1) => modal([1180, 2870, 4730, 6120].map((f) => f * sc), [0.22, 0.14, 0.09, 0.06], [1, 0.7, 0.5, 0.35], 0.6);
function whoosh(dur = 0.55, o = {}) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n), f = new SVF(), pk = o.peak ?? 0.62, f0 = o.f0 ?? 350, f1 = o.f1 ?? 3200;
  const nn = white(n), pn = pink(n);
  for (let i = 0; i < n; i++) {
    const u = i / n, e = u < pk ? Math.pow(u / pk, 2.2) : Math.pow(1 - (u - pk) / (1 - pk), 1.6);
    if ((i & 31) === 0) f.set(f0 + (f1 - f0) * e, 1.3);
    f.tick(nn[i] * 0.5 + pn[i]);
    const v = f.bpn * e, pan = (o.pan0 ?? -0.9) + ((o.pan1 ?? 0.9) - (o.pan0 ?? -0.9)) * u, a = (pan + 1) * Math.PI / 4;
    L[i] = v * Math.cos(a) * 1.41; R[i] = v * Math.sin(a) * 1.41;
  }
  return { L, R };
}
function radioChirp() {
  const n = S(0.42), x = new Float32Array(n), bp = new BQ('bp', 1700, 1.4);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let v = 0;
    if (t < 0.1) v += (Math.sin(TAU * 1250 * t) > 0 ? 0.5 : -0.5);
    else if (t < 0.17) v += (Math.sin(TAU * 1650 * t) > 0 ? 0.5 : -0.5);
    if (t > 0.18 && t < 0.4) v += rn() * 0.7 * Math.exp(-(t - 0.18) / 0.07);
    x[i] = Math.tanh(2 * bp.tick(v));
  }
  return x;
}
function neonBuzz(dur = 1.4) {
  const n = S(dur), x = new Float32Array(n), hp = new BQ('hp', 300); let on = 1, nx = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; if (t > nx) { on = t < 0.45 ? (rnd() < 0.55 ? 1 : 0.05) : 1; nx = t + 0.03 + rnd() * 0.06; }
    const p = (t * 120) % 1, v = (2 * p - 1) * 0.6 + Math.sin(TAU * 240 * t) * 0.3 + rn() * 0.15;
    x[i] = Math.tanh(3 * hp.tick(v)) * on * Math.min(1, (dur - t) / 0.3);
  }
  return filt(x, ['peak', 3000, 1, 6], ['lp', 7000]);
}
function door() {
  const n = S(1.0), x = new Float32Array(n);
  const click = (t0, a) => { const i0 = S(t0); for (let i = 0; i < S(0.03); i++) { const t = i / SR; x[i0 + i] += a * (rn() * Math.exp(-t / 0.004) + 0.5 * Math.sin(TAU * 1300 * t) * Math.exp(-t / 0.01)); } };
  click(0, 0.4);
  const t1 = 0.58, i1 = S(t1), lp = new BQ('lp', 500);
  for (let i = 0; i < S(0.3); i++) { const t = i / SR; x[i1 + i] += Math.sin(TAU * (70 + 40 * Math.exp(-t / 0.02)) * t) * Math.exp(-t / 0.09) * 1.1 + lp.tick(rn()) * Math.exp(-t / 0.05) * 1.4; }
  click(t1 + 0.008, 0.5);
  return peakNorm(filt(x, ['hp', 40]), 1);
}
function backfire() {
  const n = S(0.3), x = new Float32Array(n), lp = new BQ('lp', 900);
  for (let i = 0; i < n; i++) { const t = i / SR; x[i] = Math.tanh(4 * (lp.tick(rn()) * 3 * Math.exp(-t / 0.018) + Math.sin(TAU * 85 * t) * Math.exp(-t / 0.05) + rn() * Math.exp(-t / 0.002))); }
  for (let k = 0; k < 4; k++) { const i0 = S(0.04 + rnd() * 0.2); for (let i = 0; i < 80 && i0 + i < n; i++) x[i0 + i] += rn() * 0.4 * Math.exp(-i / 20); }
  return x;
}
function squeal(dur, o = {}) {
  const n = S(dur), x = new Float32Array(n), base = o.f ?? 1050; let p = 0, drift = 0, am = 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR; if ((i & 127) === 0) { drift = clamp(drift + rn() * 12, -90, 90); am = 0.7 + 0.3 * rnd(); }
    const f = (base + drift + 25 * Math.sin(TAU * 7 * t)) * (o.bend ? o.bend(t) : 1); p += TAU * f / SR;
    const e = Math.min(1, t / (o.a ?? 0.05)) * Math.min(1, (dur - t) / (o.r ?? 0.2));
    x[i] = (Math.sin(p) + 0.35 * Math.sin(2 * p + 0.3) + 0.15 * Math.sin(3 * p)) * e * am + rn() * 0.12 * e;
  }
  return filt(x, ['bp', base * 1.6, 0.5], ['hp', 500]);
}
function glass() {
  const n = S(1.2), x = new Float32Array(n);
  for (let k = 0; k < 46; k++) {
    const t0 = Math.pow(rnd(), 2) * 0.7, f = 3000 + rnd() * 8500, dec = 0.03 + rnd() * 0.18, a = 0.2 + rnd() * 0.5, i0 = S(t0), m = S(dec * 5);
    for (let i = 0; i < m && i0 + i < n; i++) { const t = i / SR; x[i0 + i] += a * Math.sin(TAU * f * t) * Math.exp(-t / dec); }
  }
  const hp = new BQ('hp', 2500); for (let i = 0; i < S(0.35); i++) x[i] += hp.tick(rn()) * 0.7 * Math.exp(-i / SR / 0.08);
  return x;
}
function crackle(dur, density = 300, o = {}) {
  const n = S(dur), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = i / n, p = density / SR * Math.pow(1 - u, o.curve ?? 1.5); if (rnd() < p) { const a = (0.3 + rnd() * 0.7) * (1 - u), len = 20 + (rnd() * 120 | 0); for (let j = 0; j < len && i + j < n; j++) x[i + j] += a * rn() * Math.exp(-j / (len / 4)); } }
  return filt(x, ['hp', o.hp ?? 1800]);
}
function siren(dur, o = {}) {
  // same recipe as the in-game siren (square 980 Hz +/- 420 Hz, LFO, band-pass 1.3 kHz, soft clip)
  const n = S(dur), x = new Float32Array(n), bp = new BQ('bp', 1300, 0.8), lp = new BQ('lp', 7000); let p = 0;
  const pf = o.pitch || (() => 1), rate = o.rate ?? 0.33, ph0 = o.ph ?? rnd() * TAU, base = o.base ?? 980, depth = o.depth ?? 420;
  for (let i = 0; i < n; i++) { const t = i / SR, f = (base + depth * Math.sin(TAU * rate * t + ph0)) * pf(t); p += f / SR; const v = (p % 1) < 0.5 ? 1 : -1; x[i] = lp.tick(Math.tanh(2.2 * bp.tick(v))); }
  return x;
}
function heli(dur) {
  const n = S(dur), x = new Float32Array(n), rate = 11.2, lp = new BQ('lp', 420);
  let next = 0; const pul = []; while (next < dur) { pul.push(next); next += 1 / rate; }
  for (const t0 of pul) { const i0 = S(t0); for (let i = 0; i < S(0.06) && i0 + i < n; i++) { const t = i / SR; x[i0 + i] += Math.sin(TAU * 68 * t) * Math.exp(-t / 0.03) * 0.9 + rn() * Math.exp(-t / 0.012) * 0.8; } }
  for (let i = 0; i < n; i++) { const t = i / SR; x[i] = lp.tick(x[i]) * 1.6 + 0.02 * Math.sin(TAU * 5600 * t) + 0.012 * Math.sin(TAU * 6130 * t) + 0.05 * Math.sin(TAU * 120 * t); }
  for (let i = 0; i < n; i++) { const t = i / SR; x[i] *= Math.min(1, t / 0.9) * Math.min(1, (dur - t) / 0.25); }
  return x;
}
function waterJet(dur) {
  const n = S(dur), x = new Float32Array(n), bp = new BQ('bp', 2300, 0.45), hp = new BQ('hp', 500); let am = 1;
  for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 255) === 0) am = 0.75 + 0.25 * rnd(); x[i] = hp.tick(bp.tick(rn())) * 1.8 * am * Math.min(1, t / 0.03) * (t < dur * 0.6 ? 1 : Math.exp(-(t - dur * 0.6) / (dur * 0.2))); }
  return x;
}
function explosion() {
  const n = S(4.2), L = new Float32Array(n), R = new Float32Array(n);
  const sub = subBoom({ f0: 70, f1: 24, glide: 0.5, dec: 0.9, dur: 4.2 });
  const nl = brown(n), nr = brown(n), wl = white(n), wr = white(n), fl = new SVF(), fr = new SVF();
  const deb = crackle(4.0, 420, { hp: 1500, curve: 2 });
  for (let i = 0; i < n; i++) {
    const t = i / SR; if ((i & 31) === 0) { const fc = 160 + 9000 * Math.exp(-t / 0.35); fl.set(fc, 0.6); fr.set(fc * 0.92, 0.6); }
    const e = Math.min(1, t / 0.004) * Math.exp(-t / 1.1), cr = Math.exp(-t / 0.03);
    const bl = Math.tanh(3 * fl.tick(nl[i] * 1.5 + wl[i] * 0.6) * e), br2 = Math.tanh(3 * fr.tick(nr[i] * 1.5 + wr[i] * 0.6) * e);
    const d = i < deb.length ? deb[i] * 0.35 * smooth((t - 0.25) / 0.4) : 0;
    L[i] = sub[i] * 0.9 + bl * 0.8 + wl[i] * cr * 0.6 + d; R[i] = sub[i] * 0.9 + br2 * 0.8 + wr[i] * cr * 0.6 + d * 0.8;
  }
  return { L, R };
}
function gunshot() {
  const n = S(0.28), x = new Float32Array(n), lp = new BQ('lp', 2200), hp = new BQ('hp', 900);
  for (let i = 0; i < n; i++) { const t = i / SR; x[i] = Math.tanh(2.6 * (hp.tick(rn()) * Math.exp(-t / 0.004) * 1.4 + Math.sin(TAU * 125 * t) * Math.exp(-t / 0.028) * 0.9 + lp.tick(rn()) * Math.exp(-t / 0.055) * 0.6)); }
  return filt(x, ['hp', 70]);
}
const casing = () => modal([4100 + rnd() * 800, 6900 + rnd() * 900, 9800], [0.05, 0.035, 0.02], [0.6, 0.4, 0.2], 0.25, { strike: 0.1 });
function ricochet() {
  const n = S(0.5), x = new Float32Array(n), bp = new BQ('bp', 2500, 1.2); let p = 0; const f0 = 4200 + rnd() * 1200, f1 = 1500 + rnd() * 500;
  for (let i = 0; i < n; i++) { const t = i / SR, u = t / 0.5, f = (f0 * Math.pow(f1 / f0, u)) * (1 + 0.04 * Math.sin(TAU * 30 * t)); p += TAU * f / SR; x[i] = Math.sin(p) * Math.exp(-t / 0.18) * 0.6 + bp.tick(rn()) * Math.exp(-t / 0.01) * 1.2; }
  return x;
}
function splash(dur = 1.2) {
  const n = S(dur), x = new Float32Array(n), lp = new SVF();
  for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 31) === 0) lp.set(400 + 4000 * Math.exp(-t / 0.25), 0.6); x[i] = lp.tick(rn()) * Math.min(1, t / 0.01) * Math.exp(-t / (dur / 3)); }
  for (let k = 0; k < 18; k++) { const i0 = S(0.1 + rnd() * dur * 0.7), f = 600 + rnd() * 1400; for (let i = 0; i < S(0.04) && i0 + i < n; i++) { const t = i / SR; x[i0 + i] += 0.25 * Math.sin(TAU * f * (1 + 8 * t) * t) * Math.exp(-t / 0.012); } }
  return x;
}
function wind(dur, o = {}) {
  const n = S(dur), L = new Float32Array(n), R = new Float32Array(n), bl = new SVF(), br = new SVF(), pl = pink(n), pr = pink(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR; if ((i & 63) === 0) { const fc = 380 + 260 * Math.sin(TAU * 0.23 * t) + 120 * Math.sin(TAU * 0.61 * t); bl.set(fc, 0.9); br.set(fc * 1.15, 0.9); }
    const e = (0.6 + 0.4 * Math.sin(TAU * 0.17 * t + 1)) * Math.min(1, t / (o.fadeIn ?? 0.6), (dur - t) / (o.fadeOut ?? 0.6));
    bl.tick(pl[i]); br.tick(pr[i]); L[i] = bl.bpn * e; R[i] = br.bpn * e;
  }
  return { L, R };
}
function heartbeat() {
  const n = S(0.7), x = new Float32Array(n);
  for (const [t0, a] of [[0, 1], [0.24, 0.65]]) { const i0 = S(t0); let p = 0; for (let i = 0; i < S(0.3) && i0 + i < n; i++) { const t = i / SR; p += TAU * (44 + 20 * Math.exp(-t / 0.03)) / SR; x[i0 + i] += a * Math.sin(p) * Math.exp(-t / 0.09) * Math.min(1, t / 0.004); } }
  return x.map((v) => Math.tanh(1.5 * v));
}
function horn(dur, pitchFn) {
  const n = S(dur), x = new Float32Array(n), pk = new BQ('peak', 900, 1.2, 6), lp = new BQ('lp', 2400, 1); let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, pf = pitchFn ? pitchFn(t) : 1; p1 += 370 * pf / SR; p2 += 466 * pf / SR; const v = (2 * (p1 % 1) - 1) + (2 * (p2 % 1) - 1); x[i] = lp.tick(pk.tick(Math.tanh(1.5 * v))) * Math.min(1, t / 0.01, (dur - t) / 0.03); }
  return x;
}

// =============================================================================
// Groups (hard cuts are applied per group, after reverb, so a cut really cuts)
// =============================================================================
const TAIL = 0.05;
const GA = new Group('music:intro-city-riser', 0, T.cut + TAIL, { reverb: { room: 0.86, damp: 0.35, lp: 7000 }, revGain: 1.0, delay: { time: 3 * S16, fb: 0.42, lp: 3200 } });
const GB = new Group('music:drop', T.cut - BEAT, T.silence + TAIL, { reverb: { room: 0.78, damp: 0.4, lp: 8000 }, revGain: 0.9, delay: { time: 3 * S16, fb: 0.32, lp: 3800 } });
const GC = new Group('music:logo-end', T.silence, TOTAL, { reverb: { room: 0.92, damp: 0.3, lp: 6500 }, revGain: 1.1, delay: { time: 3 * S16, fb: 0.45, lp: 3000 } });
const SA = new Group('sfx:pre', 0, T.silence + TAIL, { reverb: { room: 0.7, damp: 0.5, lp: 6000, predelay: 0.03 }, revGain: 0.8 });
const SB = new Group('sfx:post', T.silence, TOTAL, { reverb: { room: 0.9, damp: 0.35, lp: 5000, predelay: 0.03 }, revGain: 1.0 });
const SAPost = new Group('sfx:pre-post-slowmo', T.slowmo, T.silence + TAIL, {});   // heartbeat is not slowed
const mlog = (t, what) => cueLog.music.push({ t: +t.toFixed(3), what });

// =============================================================================
// Score
// =============================================================================
const N = { A1: 33, C2: 36, D2: 38, E2: 40, F1: 29, F2: 41, G1: 31, G2: 43, A2: 45 };
const CH = {
  Am: { pad: [57, 60, 64, 69], root: 45 }, F: { pad: [57, 60, 65, 69], root: 41 }, C: { pad: [55, 60, 64, 67], root: 36 + 12 }, G: { pad: [55, 59, 62, 67], root: 43 },
  Amadd9: { pad: [57, 60, 64, 71], root: 45 }, Fmaj7: { pad: [53, 57, 60, 64], root: 41 }, Cmaj7G: { pad: [55, 60, 64, 71], root: 43 }, G6: { pad: [55, 59, 62, 64], root: 43 },
  Am9: { pad: [52, 55, 59, 60, 64], root: 45 },
};
const LOOP = ['Am', 'F', 'C', 'G'];
const loopAt = (t, from) => LOOP[((Math.floor((t - from) / BAR + 1e-6) % 4) + 4) % 4];
const ARP_PAT = [0, 1, 2, 3, 2, 1, 0, 2, 1, 3, 2, 1, 0, 1, 2, 3];
// 4-bar hook [beat offset, length (beats), midi]
const HOOK = [
  [0, 2, 76], [2, 1, 79], [3, 1, 81],
  [4, 2, 84], [6, 0.5, 81], [6.5, 0.5, 79], [7, 1, 76],
  [8, 1.5, 79], [9.5, 0.5, 76], [10, 1, 79], [11, 1, 84],
  [12, 2, 86], [14, 1, 84], [15, 0.5, 81], [15.5, 0.5, 79],
];

function pad(G, t, dur, chord, o = {}) {
  const notes = CH[chord].pad;
  for (const m of notes) {
    const v = voice({ f: mtof(m + (o.oct ?? 0)), gate: dur, a: o.a ?? 0.6, d: 1.2, s: 0.85, r: o.r ?? 1.4, saw: 1, voices: 3, detune: 14, width: 0.9,
      cutoff: o.cutoff ?? 1500, res: 0.8, cutLfo: 0.25, cutLfoRate: 0.11, cutLfoPh: m, amp: 1 });
    G.put('pad', t, v, { g: (o.g ?? 0.06), rev: o.rev ?? 0.35 });
  }
}
function bassNote(G, t, m, len, o = {}) {
  const v = voice({ f: o.fFn || mtof(m), gate: len, a: 0.003, d: o.d ?? 0.16, s: o.s ?? 0.45, r: 0.05, saw: o.saw ?? 0.5, sq: o.sq ?? 0.5, sub: o.sub ?? 0.9, voices: o.voices ?? 1, detune: o.detune ?? 0, width: 0.2,
    cutoff: o.cutoff ?? 320, fenv: o.fenv ?? 4, fdec: o.fdec ?? 0.07, res: o.res ?? 1.1, drive: o.drive ?? 1.4 });
  G.put('bass', t, v, { g: o.g ?? 0.3 });
}
function leadNote(G, t, m, len, o = {}) {
  const v = voice({ f: o.fFn || mtof(m), gate: len, a: o.a ?? 0.008, d: 0.35, s: 0.75, r: o.r ?? 0.3, saw: 1, sq: o.sq ?? 0.25, voices: 3, detune: o.detune ?? 11, width: 0.5,
    cutoff: o.cutoff ?? 2600, fenv: o.fenv ?? 1.6, fdec: 0.14, res: 0.9, keyTrack: 0.3, vib: o.vib ?? 0.12, vibRate: 5.6, vibDelay: 0.22, drive: 1.3 });
  G.put('syn', t, v, { g: o.g ?? 0.13, rev: o.rev ?? 0.28, dly: o.dly ?? 0.22, pan: o.pan ?? 0 });
}
function pluckNote(G, t, m, o = {}) {
  const v = voice({ f: mtof(m), gate: o.len ?? 0.2, a: 0.002, d: 0.35, s: 0, r: 0.4, saw: 0.6, tri: 0.6, voices: 2, detune: 8, width: 0.4, cutoff: o.cutoff ?? 900, fenv: 5, fdec: 0.09, res: 1.0 });
  G.put('syn', t, v, { g: o.g ?? 0.14, rev: o.rev ?? 0.4, dly: o.dly ?? 0.45, pan: o.pan ?? 0 });
}
function arpNote(G, t, m, o = {}) {
  const v = voice({ f: mtof(m), gate: 0.09, a: 0.002, d: 0.12, s: 0, r: 0.08, saw: 0.4, sq: 0.6, cutoff: o.cutoff ?? 1400, fenv: 3, fdec: 0.05, res: 1.2 });
  G.put('arp', t, v, { g: o.g ?? 0.06, rev: 0.15, dly: o.dly ?? 0.3, pan: o.pan ?? 0 });
}
function hookAt(G, t0, o = {}) {
  for (const [b, len, m] of HOOK.slice(0, o.notes ?? HOOK.length)) {
    let t = t0 + b * BEAT * (o.stretch ?? 1), L = len * BEAT * (o.stretch ?? 1) * 0.92;
    if (o.skip && t < o.skip[1] && t + L > o.skip[0]) { const e = t + L; t = Math.max(t, o.skip[1]); L = e - t; if (L < 0.1) continue; }
    const f = o.fn || leadNote;
    f(G, t, m + (o.transpose ?? 0), L, o);
    if (o.harm) f(G, t, m + o.harm, L, { ...o, g: (o.g ?? 0.13) * 0.55, pan: -0.25 });
  }
}

// ---------------------------------------------------------------- cold open
{
  const G = GA, a = T.intro, end = T.city;
  // sub drone A1
  { const n = S(end - a + 0.4), x = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; x[i] = (Math.sin(TAU * 55 * t) + 0.15 * Math.sin(TAU * 110 * t)) * smooth(t / 2.5) * Math.min(1, (end - a + 0.4 - t) / 0.6); } G.put('fx', a, x, { g: 0.06 }); }
  pad(G, a, T.chord2 - a + 0.2, 'Amadd9', { a: 2.2, cutoff: 1000, g: 0.044, rev: 0.6 });
  pad(G, T.chord2, T.chord3 - T.chord2 + 0.2, 'Fmaj7', { a: 1.0, cutoff: 1100, g: 0.044, rev: 0.6 });
  pad(G, T.chord3, T.chord4 - T.chord3 + 0.2, 'Cmaj7G', { a: 0.8, cutoff: 1250, g: 0.045, rev: 0.6 });
  pad(G, T.chord4, end - T.chord4 + 0.1, 'G6', { a: 0.6, cutoff: 1400, g: 0.047, rev: 0.6, r: 0.6 });
  // lone pluck: first 3 notes of the hook
  [[0, 76], [2 * BEAT, 79], [3 * BEAT, 81]].forEach(([dt, m]) => pluckNote(G, T.chord2 + dt, m, { g: 0.1, dly: 0.6, rev: 0.6, cutoff: 1100 }));
  mlog(a, 'cold open: ocean pad Am(add9) + sub drone'); mlog(T.chord2, 'Fmaj7 + lone pluck E5 G5 A5 (long delay)');
  // filtered pulse bass in 8ths, very low
  for (let t = T.chord3; t < end - 1e-6; t += BEAT / 2) {
    const root = t < T.chord4 ? 43 : 43; const u = (t - T.chord3) / (end - T.chord3);
    bassNote(G, t, root, BEAT / 2 * 0.7, { cutoff: 160 + 220 * u, fenv: 1.5, g: 0.05 + 0.08 * u, sub: 0.5 });
  }
  mlog(T.chord3, 'Cmaj7/G, filtered 8th pulse bass'); mlog(T.chord4, 'G6');
  // reverse swell into the city downbeat
  const rc = reverseCymbal(end - T.prelap); G.put('fx', T.prelap, rc, { g: 0.32 });
  const rr = noiseRiser(end - T.prelap, { f0: 400, f1: 6000, curve: 2.5 }); G.put('fx', T.prelap, rr, { g: 0.12 });
  mlog(T.prelap, 'reverse swell into city');
}
// ---------------------------------------------------------------- city + riser
{
  const G = GA, a = T.city, end = T.cut;
  // impact on the city downbeat
  G.put('drums', a, subBoom({ dur: 1.6, dec: 0.45 }), { g: 0.3 });
  G.put('drums', a, crash(2.6), { g: 0.22, rev: 0.3 });
  for (let bar = 0; a + bar * BAR < T.riser - 1e-6; bar++) {
    const t = a + bar * BAR, ch = loopAt(t, a);
    pad(G, t, BAR + 0.05, ch, { a: 0.25, cutoff: 2000 + 150 * bar, g: 0.08 + 0.002 * bar, rev: 0.4, r: 0.8 });
    if (t >= T.arp - 1e-6) pad(G, t, BAR + 0.05, ch, { a: 0.4, oct: 12, cutoff: 3000, g: 0.022, rev: 0.5, r: 0.8 });
    // half-time kick on 1 (+ "and of 2" after the arp enters), clap on 3
    G.put('drums', t, kick({ ad: 0.45 }), { g: 0.36 }); G.kicks.push([t, 1]);
    if (t >= T.arp - 1e-6) { G.put('drums', t + 6 * S16, kick({ ad: 0.3 }), { g: 0.26 }); G.kicks.push([t + 6 * S16, 0.6]); }
    G.put('drums', t + 2 * BEAT, clap(), { g: 0.3, rev: 0.35 });
    // hats
    for (let k = 0; k < 8; k++) {
      const ht = t + k * BEAT / 2, open = t >= T.tease - 1e-6 && k % 2 === 1;
      G.put('drums', ht, hat(open), { g: (k % 2 ? 0.13 : 0.085) * (open ? 0.8 : 1), pan: open ? 0.2 : -0.15 });
      if (t >= T.tease - 1e-6 && k % 2 === 0) G.put('drums', ht + S16, hat(false), { g: 0.06, pan: 0.3 });
    }
    // sidechained 8th bass
    for (let k = 0; k < 8; k++) bassNote(G, t + k * BEAT / 2, CH[ch].root, BEAT / 2 * 0.62, { cutoff: 420 + 25 * bar, g: 0.21, sub: 0.7 });
    // arp
    if (t >= T.arp - 1e-6) {
      const notes = CH[ch].pad.slice(0, 4).map((m) => m + 12);
      for (let k = 0; k < 16; k++) arpNote(G, t + k * S16, notes[ARP_PAT[k] % notes.length], { g: 0.065 + 0.003 * (t - T.arp), pan: (k % 2 ? 0.35 : -0.35), cutoff: 1300 + 200 * (bar - 4) });
    }
    // toms from the tom cue
    if (t >= T.toms - 1e-6) [[8, 196], [10, 165], [12, 147], [13, 131], [14, 110], [15, 98]].forEach(([s, f]) => G.put('drums', t + s * S16, tom(f), { g: 0.2, pan: (f - 140) / 120, rev: 0.25 }));
  }
  hookAt(G, T.tease, { fn: (G2, t, m, L) => pluckNote(G2, t, m, { len: Math.min(L, 0.5), g: 0.16, dly: 0.35, rev: 0.35, cutoff: 1300 }), notes: 7 });
  mlog(a, 'city: half-time groove, Am|F|C|G, sidechained bass'); mlog(T.arp, '16th arp in'); mlog(T.tease, 'hook teased (pluck), hats open'); mlog(T.toms, 'toms + low-pass opening');
  // riser section
  for (let bar = 0; T.riser + bar * BAR < end - 1e-6; bar++) {
    const t = T.riser + bar * BAR, ch = loopAt(t, a);
    pad(G, t, Math.min(BAR, end - t) + 0.02, ch, { a: 0.2, cutoff: 2600 + bar * 1200, g: 0.05, rev: 0.4, r: 0.1 });
    for (let k = 0; k < 8 && t + k * BEAT / 2 < end - 0.05; k++) bassNote(G, t + k * BEAT / 2, CH[ch].root, BEAT / 2 * 0.6, { cutoff: 450 + 200 * bar, g: 0.15, sub: 0.7 });
    for (let k = 0; k < 16 && t + k * S16 < end - 0.02; k++) { const notes = CH[ch].pad.map((m) => m + 12); arpNote(G, t + k * S16, notes[ARP_PAT[k] % 4], { g: 0.08, pan: k % 2 ? 0.4 : -0.4, cutoff: 2400 + bar * 1200 }); }
    if (bar === 0) for (let k = 0; k < 4; k++) { G.put('drums', t + k * BEAT, kick({ ad: 0.3 }), { g: 0.36 }); G.kicks.push([t + k * BEAT, 0.9]); }
  }
  // snare roll 8ths -> 16ths -> 32nds, crescendo
  for (let t = T.riser; t < end - 0.01;) {
    const step = t < T.roll16 - 1e-6 ? BEAT / 2 : t < T.roll32 - 1e-6 ? S16 : S16 / 2, u = (t - T.riser) / (end - T.riser);
    G.put('drums', t, gatedSnare({ hold: 0.08, tail: 0.25 }), { g: 0.1 + 0.22 * u * u, rev: 0.15 });
    t += step;
  }
  G.put('fx', T.riser, noiseRiser(end - T.riser), { g: 0.3 });
  { const dur = end - T.riser; G.put('fx', T.riser, voice({ f: (t) => 110 * Math.pow(8, Math.pow(t / dur, 1.3)), gate: dur, a: 0.3, d: 0.1, s: 1, r: 0.01, saw: 1, voices: 3, detune: 25, width: 0.9, cutFn: (t) => Math.pow(20, t / dur), cutoff: 500, amp: 1 }), { g: 0.06, rev: 0.3 }); }
  mlog(T.riser, 'riser: snare roll 8ths->16ths->32nds, noise riser, rising saw'); mlog(T.cut, 'EVERYTHING CUTS');
}
// ---------------------------------------------------------------- gap + drop
{
  const G = GB, a = T.drop, end = T.silence;
  // gap: reversed crash + sub suck into the drop
  G.put('fx', a - 0.9, reverseCymbal(0.9), { g: 0.2 });
  const inBuild = (t) => t >= T.build - 1e-6;
  const inStop = (t) => t >= T.stop0 - 1e-6 && t < T.stop1 - 1e-6;
  // impacts
  G.put('drums', a, subBoom({ dur: 2.2 }), { g: 0.5 }); G.put('drums', a, crash(3.2), { g: 0.32, rev: 0.3 });
  G.put('drums', T.phraseB, crash(2.4), { g: 0.2, rev: 0.2 });
  G.put('drums', T.phraseC, subBoom({ dur: 2, f0: 55, f1: 30, dec: 0.6 }), { g: 0.45 }); G.put('drums', T.phraseC, crash(3), { g: 0.25, rev: 0.3 });
  G.put('drums', T.build, crash(2.4), { g: 0.2, rev: 0.2 });
  for (let bar = 0; a + bar * BAR < end - 1e-6; bar++) {
    const t = a + bar * BAR, phase = t < T.phraseB - 1e-6 ? 'A' : t < T.phraseC - 1e-6 ? 'B' : !inBuild(t) ? 'C' : 'build';
    let ch = loopAt(t, a); if (phase === 'build') ch = (t < T.fill - 1e-6) ? 'F' : 'G';
    const tb = inStop(t) ? T.stop1 : t;   // things that wait out the drum stop
    // pads (brighter, wide, heavily ducked)
    pad(G, tb, t + BAR - tb + 0.03, ch, { a: 0.03, cutoff: phase === 'A' ? 3400 : 4200, g: 0.06, rev: 0.3, r: 0.25 });
    if (phase !== 'A') pad(G, tb, t + BAR - tb + 0.03, ch, { a: 0.05, oct: 12, cutoff: 5000, g: 0.03, rev: 0.4, r: 0.25 });
    // drums
    for (let k = 0; k < 4; k++) {
      const bt = t + k * BEAT; if (inStop(bt)) continue;
      G.put('drums', bt, kick({ ad: 0.28, fp: 190, drive: 2.0, click: 0.45 }), { g: 0.56 }); G.kicks.push([bt, 1]);
      if (k % 2 === 1 && !(phase === 'build' && t >= T.fill - 1e-6)) { G.put('drums', bt, gatedSnare(), { g: 0.5, rev: 0.12 }); G.put('drums', bt, clap({ tail: 0.08 }), { g: 0.22 }); }
    }
    // dembow 3+3+2 rim layer
    if (!(phase === 'build' && t >= T.fill - 1e-6)) for (const s of [3, 6, 11, 14]) { const rt = t + s * S16; if (!inStop(rt)) G.put('drums', rt, rim(), { g: 0.28, pan: s < 8 ? -0.3 : 0.3, rev: 0.1 }); }
    // hats: A = 8ths, B/C = 16ths with accents, open hat at bar end
    const hstep = phase === 'A' ? 2 : 1;
    for (let s = 0; s < 16; s += hstep) { const ht = t + s * S16; if (inStop(ht)) continue; G.put('drums', ht, hat(false), { g: (s % 4 === 2 ? 0.16 : 0.09), pan: 0.25 }); }
    if (!inStop(t + 14 * S16)) G.put('drums', t + 14 * S16, hat(true), { g: 0.12, pan: -0.25 });
    // bass: 3+3+2 tresillo on the root, octave jump, slides in phrase B
    const root = CH[ch].root, nxt = CH[phase === 'build' ? 'G' : loopAt(t + BAR, a)].root;
    const steps = [[0, 3, 0], [3, 3, 0], [6, 2, 12], [8, 3, 0], [11, 3, 0], [14, 2, 12]];
    for (const [s, len, oc] of steps) {
      const bt = t + s * S16; if (inStop(bt)) continue;
      const slide = phase === 'B' && s === 14, L = len * S16;
      bassNote(G, bt, root + oc, L * 0.85, { saw: 1, sq: 0.25, sub: 0.75, voices: 3, detune: 12, cutoff: 600, fenv: 5, fdec: 0.1, res: 1.0, drive: 2.2, g: 0.21, d: 0.25, s: 0.6,
        fFn: slide ? ((tt) => mtof(root + oc + (nxt - root - oc) * smooth((tt - L * 0.3) / (L * 0.6)))) : null });
    }
    // arp, quieter under the lead
    const notes = CH[ch].pad.slice(0, 4).map((m) => m + 12);
    for (let k = 0; k < 16; k++) { const at = t + k * S16; if (inStop(at)) continue; arpNote(G, at, notes[ARP_PAT[k] % 4], { g: 0.045, pan: k % 2 ? 0.5 : -0.5, cutoff: 2600, dly: 0.2 }); }
    // final-build fill
    if (phase === 'build' && t >= T.fill - 1e-6) {
      for (let s = 0; s < 16; s++) {
        const ft = t + s * S16; const f = [220, 196, 175, 165, 147, 131, 123, 110][s >> 1];
        if (s % 2 === 0) G.put('drums', ft, tom(f), { g: 0.32, pan: (f - 160) / 140, rev: 0.2 });
        G.put('drums', ft, gatedSnare({ hold: 0.07, tail: 0.25 }), { g: 0.14 + 0.18 * s / 16, rev: 0.1 });
      }
    }
  }
  // lead hook: A = as written, B = up an octave (+ original underneath), C = with a third below
  hookAt(G, a, { g: 0.17, cutoff: 3000 });
  hookAt(G, T.phraseB, { transpose: 12, g: 0.1, cutoff: 3600 }); hookAt(G, T.phraseB, { g: 0.09, rev: 0.2 });
  hookAt(G, T.phraseC, { g: 0.17, cutoff: 3000, harm: -3, skip: [T.stop0, T.stop1] });
  // final build: long rising notes
  [[T.build, 2 * BEAT, 81], [T.build + 2 * BEAT, 2 * BEAT, 84], [T.build + BAR, 2 * BEAT, 86], [T.fill, BAR * 0.98, 88]].forEach(([t, L, m]) => leadNote(G, t, m, L, { g: 0.15, vib: 0.18 }));
  G.put('fx', T.build, noiseRiser(T.silence - T.build, { f0: 300, f1: 11000, curve: 2.4 }), { g: 0.3 });
  { const dur = T.silence - T.fill; G.put('fx', T.fill, voice({ f: (t) => 220 * Math.pow(4, t / dur), gate: dur, a: 0.2, d: 0.1, s: 1, r: 0.01, saw: 1, voices: 3, detune: 30, width: 1, cutFn: (t) => Math.pow(12, t / dur), cutoff: 800 }), { g: 0.05, rev: 0.2 }); }
  mlog(a, 'DROP: four-on-the-floor + gated snare + dembow rims + saw bass + hook'); mlog(T.phraseB, 'phrase B: hook +8va, 16th hats, bass slides');
  mlog(T.phraseC, 'phrase C: drum stop ' + T.stop0 + '-' + T.stop1 + ', hook with harmony'); mlog(T.build, 'final build F|G, risers'); mlog(T.fill, 'tom + snare fill'); mlog(T.slowmo, 'slow-motion pitch-down');
}
// ---------------------------------------------------------------- silence, logo, end card
{
  const G = GC;
  G.put('fx', T.revCym, reverseCymbal(T.logo - T.revCym), { g: 0.45 }); mlog(T.revCym, 'reversed cymbal into logo');
  // logo sting
  G.put('drums', T.logo, subBoom({ dur: 3.5, f0: 58, f1: 30, glide: 0.5, dec: 1.1 }), { g: 0.48 });
  G.put('drums', T.logo, gatedSnare({ hold: 0.3, tail: 0.7 }), { g: 0.42, rev: 0.6 });
  G.put('drums', T.logo, crash(4.5), { g: 0.2, rev: 0.4 });
  for (const m of [45, 52, 57, 60, 64]) G.put('syn', T.logo, voice({ f: mtof(m), gate: 1.0, a: 0.012, d: 0.5, s: 0.45, r: 1.4, saw: 1, voices: 4, detune: 12, width: 0.8, cutoff: 650, fenv: 4.5, fdec: 0.22, res: 0.8, drive: 1.2 }), { g: 0.09, rev: 0.5 });
  pad(G, T.logo, T.outro - T.logo + 0.1, 'Am9', { a: 0.5, cutoff: 1700, g: 0.05, rev: 0.6, r: 1.0 });
  // the hook once, slow (half speed), on a soft lead, across logo + end card
  hookAt(G, T.logo + BEAT, { stretch: 2, notes: 7, g: 0.09, a: 0.12, r: 1.2, cutoff: 1800, fenv: 0.6, rev: 0.6, dly: 0.35, vib: 0.1, skip: null });
  mlog(T.logo, 'LOGO STING: sub boom + gated snare + brass stab, Am9, hook at half speed');
  // end card: Fmaj7 -> Am(add9), low arp, final bell
  pad(G, T.outro, T.outro2 - T.outro + 0.1, 'Fmaj7', { a: 0.6, cutoff: 1400, g: 0.05, rev: 0.6, r: 0.8 });
  pad(G, T.outro2, TOTAL - T.outro2, 'Amadd9', { a: 0.6, cutoff: 1300, g: 0.05, rev: 0.6, r: 1.0 });
  { const n = S(TOTAL - T.outro), x = new Float32Array(n); let ph = 0, f = 43.65; for (let i = 0; i < n; i++) { const t = i / SR; f += ((t + T.outro < T.outro2 ? 43.65 : 55) - f) * 0.0005; ph += f / SR; x[i] = Math.sin(TAU * ph) * smooth(t / 1.0) * 0.9; } G.put('bass', T.outro, x, { g: 0.08 }); }
  for (let t = T.outro; t < T.bell - 1e-6; t += BEAT / 2) {
    const ch = t < T.outro2 ? 'Fmaj7' : 'Amadd9', k = Math.round((t - T.outro) / (BEAT / 2)), notes = CH[ch].pad;
    arpNote(G, t, notes[ARP_PAT[k % 16] % 4] - 12, { g: 0.045, cutoff: 900, pan: k % 2 ? 0.3 : -0.3, dly: 0.35 });
  }
  G.put('syn', T.bell, fmBell(mtof(81), TOTAL - T.bell + 0.5), { g: 0.12, rev: 0.7, dly: 0.3 });
  G.put('syn', T.bell, fmBell(mtof(69), TOTAL - T.bell + 0.5, { index: 2 }), { g: 0.06, rev: 0.6 });
  mlog(T.outro, 'end card: Fmaj7 -> Am(add9), low arp'); mlog(T.bell, 'final bell A5'); mlog(T.fade0, 'master fade to ' + TOTAL);
}

// =============================================================================
// SFX from the cue sheet (keyword rules; anything unmatched is reported)
// =============================================================================
const sgrp = (t) => (t < T.silence - 1e-6 ? SA : SB);
const place = (t, sig, opt, what) => { sgrp(t).put('sfx', t, sig, opt); cueLog.sfx.push({ t: +t.toFixed(3), what }); };
function engineEvent(t, dur, rpm, thr, opt, what, extra = {}) {
  const x = engineSynth(dur, rpm, thr, extra);
  const g = extra.geom;
  const s = g ? spatial(x, g.gain, g.pan, extra) : x;
  place(t, s, opt, what);
}
const RULES = [
  [/waves return/i, (e) => place(e.t, waves((e.until ?? TOTAL) - e.t, { fadeIn: 2.5, fadeOut: 1.2 }), { g: 0.16, rev: 0.1 }, 'waves return')],
  [/ocean waves bed/i, (e) => place(e.t, waves((e.until ?? T.city) - e.t + 0.6, { fadeIn: 2.0, fadeOut: 1.2 }), { g: 0.2, rev: 0.1 }, 'ocean waves bed')],
  [/gulls at/i, (e) => { const m = e.sfx.match(/gulls at ([\d.]+)(?:\s*and\s*([\d.]+))?/i); for (const v of [m[1], m[2]].filter(Boolean)) place(+v, gull(), { g: 0.07, pan: +v < 4 ? -0.5 : 0.55, rev: 0.6 }, 'gull'); }],
  [/wave crash/i, (e) => place(e.t - 0.15, waveCrash(), { g: 0.26, rev: 0.2 }, 'wave crash')],
  [/breeze|rustle/i, (e) => place(e.t - 0.6, breeze(2.6), { g: 0.16, rev: 0.2 }, 'breeze / palms')],
  [/distant V8/i, (e) => { const d = T.city - e.t + 0.5; engineEvent(e.t, d, pw([[0, 2200], [d * 0.7, 3600], [d, 4200]]), pw([[0, 0.5], [d, 1]]), { g: 0.2, rev: 0.4 }, 'distant V8 approach', { geom: { gain: (t) => 0.15 + 0.85 * Math.pow(t / d, 2), pan: (t) => -0.6 + 0.6 * t / d }, lpMin: 600, lpMax: 5000 }); }],
  [/wrench|clank/i, (e) => { place(e.t, clank(1), { g: 0.2, pan: 0.3, rev: 0.25 }, 'wrench clank'); place(e.t + 0.17, clank(1.08), { g: 0.1, pan: 0.3, rev: 0.25 }, 'wrench clank 2'); }],
  [/^whoosh/i, (e) => { const dir = rnd() < 0.5 ? 1 : -1; place(e.t - 0.25, whoosh(0.5, { pan0: -0.9 * dir, pan1: 0.9 * dir }), { g: 0.34 }, 'whoosh (whip pan)'); }],
  [/radio chirp/i, (e) => place(e.t, radioChirp(), { g: 0.1, pan: -0.2, rev: 0.15 }, 'police radio chirp')],
  [/neon buzz/i, (e) => place(e.t, neonBuzz(1.6), { g: 0.06, pan: 0.25, rev: 0.2 }, 'neon buzz')],
  [/door/i, (e) => place(e.t, door(), { g: 0.3, pan: -0.15, rev: 0.15 }, 'car door open/close')],
  [/engine start/i, (e) => {
    const nx = sheet.sfx.find((s) => s.t > e.t + 0.1 && /rev/i.test(s.sfx)); const d = (nx ? nx.t : e.t + 3) - e.t + 0.4;
    const st = voice({ f: (t) => 150 + 60 * t, gate: 0.6, a: 0.02, d: 0.1, s: 1, r: 0.05, saw: 1, cutoff: 900, res: 1.5, cutLfo: 0.5, cutLfoRate: 13 }); place(e.t, st, { g: 0.1 }, 'starter motor');
    engineEvent(e.t + 0.5, d - 0.5, pw([[0, 350], [0.25, 2900], [0.9, 950], [d, 900]]), pw([[0, 0.9], [0.25, 1], [0.6, 0.15], [d, 0.15]]), { g: 0.32, rev: 0.12 }, 'engine catch + idle');
  }],
  [/^engine rev$/i, (e) => engineEvent(e.t, 1.0, pw([[0, 900], [0.38, 5600], [1.0, 1300]]), pw([[0, 1], [0.38, 1], [0.5, 0.1], [1, 0.15]]), { g: 0.4, rev: 0.12 }, 'engine rev')],
  [/backfire pop x2/i, (e) => { place(e.t, backfire(), { g: 0.36, pan: 0.2, rev: 0.25 }, 'backfire'); place(e.t + 0.2, backfire(), { g: 0.3, pan: 0.25, rev: 0.25 }, 'backfire'); }],
  [/backfire pop(?! x2)/i, (e) => place(e.t, backfire(), { g: 0.36, pan: 0.2, rev: 0.25 }, 'backfire')],
  [/big rev into the drop/i, (e) => { const d = T.drop - e.t + 0.15; engineEvent(e.t - 0.05, d, pw([[0, 1200], [d, 7000]]), pw([[0, 0.6], [d, 1]]), { g: 0.2, rev: 0.1 }, 'big rev into the drop'); }],
  [/tyre chirp/i, (e) => {
    place(e.t, squeal(0.32, { f: 1150, a: 0.01, r: 0.12 }), { g: 0.16, pan: 0.1 }, 'tyre chirp');
    const nx = nextCut(e.t + 0.5); const d = nx - e.t + 0.2;
    engineEvent(e.t, d, pw([[0, 3800], [1.0, 6600], [1.05, 4300], [d, 6900]]), pw([[0, 1], [1.0, 1], [1.03, 0.2], [1.12, 1], [d, 1]]), { g: 0.42, rev: 0.08 }, 'full-throttle engine');
  }],
  [/pass-by whoosh with doppler/i, (e) => {
    const tc = e.t + 0.55, d = 1.5, g = passGeom(0.55, 48, 2.5, -1);
    engineEvent(e.t, d, (t) => 6200 * g.pitch(t), () => 1, { g: 0.55 }, 'pass-by engine (doppler)', { geom: g });
    place(tc - 0.3, whoosh(0.6, { pan0: 0.9, pan1: -0.9, f0: 250, f1: 2500 }), { g: 0.36 }, 'pass-by whoosh');
  }],
  [/tyre screech/i, (e) => { const d = (e.until ?? e.t + 1.6) - e.t; place(e.t, squeal(d, { f: 980, a: 0.08, r: 0.3 }), { g: 0.2, pan: -0.2, rev: 0.15 }, 'long tyre screech (drift)');
    engineEvent(e.t, d, pw([[0, 5200], [d, 5800]]), () => 0.85, { g: 0.22 }, 'drift engine'); }],
  [/metal clang|glass \+/i, (e) => {
    place(e.t, modal([310, 742, 1287, 2010, 3150], [1.3, 0.9, 0.6, 0.45, 0.3], [1, 0.7, 0.55, 0.4, 0.3], 2.0, { strike: 1 }), { g: 0.32, rev: 0.3 }, 'metal clang (lamp post)');
    place(e.t + 0.02, glass(), { g: 0.2, pan: 0.2, rev: 0.3 }, 'glass'); place(e.t + 0.03, crackle(1.0, 500), { g: 0.2, pan: -0.2 }, 'sparks');
    place(e.t, subBoom({ dur: 0.6, f0: 90, f1: 45, dec: 0.12 }), { g: 0.3 }, 'impact thump');
  }],
  [/engine roar to the ramp/i, (e) => {
    const m = e.sfx.match(/([\d.]+) slow-motion whoosh/); const ts = m ? +m[1] : e.t + 0.5;
    engineEvent(e.t, ts - e.t + 0.25, pw([[0, 4800], [ts - e.t + 0.25, 7200]]), () => 1, { g: 0.45 }, 'engine roar to the ramp');
    const sw = whoosh(1.6, { f0: 120, f1: 900, peak: 0.45, pan0: -0.3, pan1: 0.3 }); place(ts, sw, { g: 0.5, rev: 0.35 }, 'slow-motion whoosh (pitched down)');
    place(ts, subBoom({ dur: 1.6, f0: 80, f1: 32, glide: 0.6, dec: 0.5 }), { g: 0.22 }, 'slow-mo sub drop');
    // slowed engine drone during the flight
    engineEvent(ts, 1.7, pw([[0, 2600], [1.7, 1500]]), () => 0.6, { g: 0.14, rev: 0.4 }, 'slow-mo engine drone', { lp: 400 });
  }],
  [/landing thud/i, (e) => {
    place(e.t, subBoom({ dur: 0.9, f0: 75, f1: 38, glide: 0.08, dec: 0.25 }), { g: 0.55 }, 'landing thud');
    place(e.t, filt(white(S(0.4)).map((v, i) => v * Math.exp(-i / SR / 0.06)), ['lp', 400]), { g: 0.5 }, 'landing body');
    place(e.t + 0.12, voice({ f: (t) => 620 + 140 * Math.sin(TAU * 17 * t), gate: 0.3, a: 0.02, d: 0.1, s: 0.8, r: 0.1, saw: 0.3, sine: 0.7, cutoff: 2500 }), { g: 0.04, pan: 0.3 }, 'suspension creak');
    place(e.t + 0.02, filt(white(S(1.1)).map((v, i) => v * Math.exp(-i / SR / 0.3) * (0.6 + 0.4 * Math.sin(i / 37))), ['hp', 1800], ['lp', 9000]), { g: 0.2, pan: -0.2, rev: 0.1 }, 'sand spray');
  }],
  [/sirens pre-lap/i, (e) => {
    const d = nextCut(e.t + 1) - e.t + 0.6, g = passGeom(d * 0.62, 30, 6, 1);
    for (const [k, b] of [[0, 1], [1, 1.07]]) { const x = siren(d, { pitch: g.pitch, ph: k * 2.1, base: 980 * b }); place(e.t + k * 0.05, spatial(x, (t) => 0.25 + 0.75 * g.gain(t), (t) => g.pan(t) * (k ? 0.7 : 1), { lpMin: 1500, lpMax: 9000 }), { g: 0.085, rev: 0.25 }, 'siren pass (doppler)'); }
  }],
  [/helicopter/i, (e) => { const d = nextCut(e.t + 0.5) - e.t + 0.8; place(e.t, heli(d), { g: 0.42, pan: 0.15, rev: 0.15 }, 'helicopter rotor + searchlight hum'); }],
  [/hydrant/i, (e) => {
    place(e.t, waterJet(1.6), { g: 0.2, rev: 0.15 }, 'hydrant burst'); place(e.t, subBoom({ dur: 0.5, f0: 110, f1: 50, dec: 0.1 }), { g: 0.28 }, 'hydrant hit');
    for (let k = 0; k < 4; k++) place(e.t + 0.08 + k * (0.1 + rnd() * 0.12), modal([520 + rnd() * 300, 1300 + rnd() * 500, 2400 + rnd() * 600], [0.18, 0.12, 0.08], [1, 0.6, 0.4], 0.4, { strike: 0.6 }), { g: 0.1, pan: rn() * 0.6, rev: 0.2 }, 'bins clatter');
  }],
  [/EXPLOSION/, (e) => place(e.t, explosion(), { g: 0.85, rev: 0.3 }, 'EXPLOSION + debris')],
  [/submachine-gun/i, (e) => {
    const until = e.until ?? e.t + 1.8;
    for (let t = e.t, k = 0; t < until - 1e-6; t += BEAT / 2, k++) {
      const pan = k % 2 ? 0.35 : -0.25;
      for (let r = 0; r < 3; r++) place(t + r * 0.066, gunshot(), { g: 0.22 * (r ? 0.85 : 1), pan, rev: 0.25 }, r ? 'smg round' : 'smg burst');
      place(t + 0.25 + rnd() * 0.15, casing(), { g: 0.05, pan: -pan }, 'shell casing');
    }
  }],
  [/ricochet/i, (e) => { place(e.t, ricochet(), { g: 0.14, pan: 0.5, rev: 0.25 }, 'ricochet'); place(e.t + 0.22, ricochet(), { g: 0.1, pan: -0.4, rev: 0.25 }, 'ricochet'); place(e.t + 0.05, crackle(0.5, 400), { g: 0.12 }, 'sparks'); }],
  [/speedboat/i, (e) => {
    const d = nextCut(e.t + 0.5) - e.t + 0.3;
    engineEvent(e.t, d, pw([[0, 6500], [d, 8200]]), () => 1, { g: 0.32, rev: 0.1 }, 'speedboat engine', { cyl: 3, pat: [1, 0.85, 0.95], whine: 2400, lp: 1400, drive: 2.8 });
    place(e.t, splash(1.4), { g: 0.4, pan: -0.2, rev: 0.2 }, 'splash'); place(e.t + 1.2, splash(1.0), { g: 0.2, pan: 0.3, rev: 0.2 }, 'hull slap');
  }],
  [/sirens x(\d)/i, (e) => {
    const cnt = +e.sfx.match(/sirens x(\d)/i)[1], d = nextCut(e.t + 0.5) - e.t + 0.6;
    for (let k = 0; k < cnt; k++) {
      const g = passGeom(0.4 + k * 0.45, 32, 4 + k * 2, k % 2 ? -1 : 1), x = siren(d, { pitch: g.pitch, base: 980 * (0.92 + 0.06 * k), rate: 0.3 + 0.07 * k, ph: k * 1.3 });
      place(e.t, spatial(x, (t) => 0.3 + 0.7 * g.gain(t), g.pan, { lpMin: 1500, lpMax: 9000 }), { g: 0.06, rev: 0.25 }, 'siren ' + (k + 1) + ' (doppler)');
    }
    place(e.t, wind(d), { g: 0.25 }, 'wind');
  }],
  [/engine rev approaching/i, (e) => {
    const hm = e.sfx.match(/horn blast at ([\d.]+)/), pm = e.sfx.match(/pass-by at ([\d.]+)/);
    const th = hm ? +hm[1] : e.t + 2, tp = pm ? +pm[1] : th + 0.1, d = tp - e.t + 0.9, g = passGeom(tp - e.t, 40, 2.2, 1);
    engineEvent(e.t, d, (t) => pw([[0, 3500], [tp - e.t, 6800], [d, 6400]])(t) * g.pitch(t), () => 1, { g: 0.55 }, 'engine approach + pass-by', { geom: { gain: (t) => 0.12 + 0.88 * g.gain(t), pan: g.pan } });
    place(th, spatial(horn(0.42, (t) => g.pitch(t + th - e.t)), (t) => 0.4 + 0.6 * g.gain(t + th - e.t), (t) => g.pan(t + th - e.t)), { g: 0.2 }, 'horn blast');
    place(tp - 0.25, whoosh(0.55, { pan0: -0.9, pan1: 0.9, f0: 250, f1: 2800 }), { g: 0.3 }, 'pass-by whoosh');
  }],
  [/heartbeat/i, (e) => { SAPost.put('sfx', e.t, heartbeat(), { g: 0.7 }); SAPost.put('sfx', e.t + BEAT, heartbeat(), { g: 0.55 }); cueLog.sfx.push({ t: e.t, what: 'slow-motion heartbeat x2 (sirens/engine slowed by tape effect)' }); }],
  [/hard cut to silence/i, (e) => cueLog.sfx.push({ t: e.t, what: 'hard cut (mask applied to all pre-silence groups)' })],
  [/reversed cymbal/i, (e) => cueLog.sfx.push({ t: e.t, what: 'reversed cymbal (rendered in the music stem)' })],
  [/logo impact boom/i, (e) => { place(e.t, subBoom({ dur: 4, f0: 50, f1: 30, glide: 0.6, dec: 1.4 }), { g: 0.4, rev: 0.2 }, 'logo impact boom');
    const n = S(2.5), x = new Float32Array(n), f = new SVF(); for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 31) === 0) f.set(120 + 3000 * Math.exp(-t / 0.15), 0.7); x[i] = f.tick(rn()) * Math.exp(-t / 0.5) * Math.min(1, t / 0.002); }
    place(e.t, x, { g: 0.45, rev: 0.9 }, 'logo impact noise + long tail'); }],
];
for (const e of sheet.sfx || []) {
  let hit = false;
  for (const [re, fn] of RULES) if (re.test(e.sfx)) { fn(e); hit = true; }   // an entry may trigger several rules (e.g. waves bed + gulls)
  if (!hit) { cueLog.unmatchedSfx.push(e); console.warn('WARN unmatched sfx cue', e); }
}
// silence section: faint wind + distant siren doppler (from the music cue)
{
  const d = T.wind1 - T.wind0;
  SB.put('sfx', T.wind0, wind(d, { fadeIn: 0.5, fadeOut: 0.6 }), { g: 0.012 });
  const g = passGeom(d * 0.55, 25, 120, 1), x = siren(d, { pitch: g.pitch, base: 920 });
  SB.put('sfx', T.wind0, spatial(x, (t) => 0.5 + 0.5 * g.gain(t), (t) => g.pan(t) * 0.6, { lpMin: 900, lpMax: 1500 }), { g: 0.0045, rev: 0.8 });
  cueLog.sfx.push({ t: T.wind0, what: 'faint wind + distant siren doppler (~ -30 dB)' });
}

// =============================================================================
// Render groups -> stems
// =============================================================================
log('placed', cueLog.music.length, 'music cues,', cueLog.sfx.length, 'sfx events; mixing groups...');
const music = { L: new Float32Array(NTOT), R: new Float32Array(NTOT) }, sfx = { L: new Float32Array(NTOT), R: new Float32Array(NTOT) };
const addInto = (dst, s) => { for (let i = 0; i < s.n; i++) { const j = s.o + i; if (j >= 0 && j < NTOT) { dst.L[j] += s.L[i]; dst.R[j] += s.R[i]; } } };
{
  const a = GA.mix();
  // whole-mix low-pass: warm through the city, opening from the tom cue to fully open in the riser
  lowpassSweep(a, (t) => t < T.toms ? 9000 : 9000 * Math.pow(20000 / 9000, smooth((t - T.toms) / (T.roll32 - T.toms))));
  maskAfter(a, T.cut, 3); addInto(music, a);
  const b = GB.mix(); tapeSlow(b, T.slowmo, T.silence, 0.42); maskAfter(b, T.silence, 3); addInto(music, b);
  const c = GC.mix(); addInto(music, c);
  const sa = SA.mix(); tapeSlow(sa, T.slowmo, T.silence, 0.42); const sp = SAPost.mix(); for (let i = 0; i < sp.n; i++) { const j = sp.o - sa.o + i; if (j < sa.n) { sa.L[j] += sp.L[i]; sa.R[j] += sp.R[i]; } }
  maskAfter(sa, T.silence, 3); addInto(sfx, sa);
  const sb = SB.mix(); addInto(sfx, sb);
}
// master fade
for (const s of [music, sfx]) for (let i = S(T.fade0); i < NTOT; i++) { const g = Math.cos(Math.PI / 2 * clamp((i / SR - T.fade0) / (TOTAL - T.fade0), 0, 1)); s.L[i] *= g; s.R[i] *= g; }
// DC / sub-rumble clean-up on both stems (4th-order 28 Hz HP)
for (const s of [music, sfx]) { filt(s.L, ['hp', 28, 0.54], ['hp', 28, 1.31]); filt(s.R, ['hp', 28, 0.54], ['hp', 28, 1.31]); }

// =============================================================================
// Loudness (BS.1770-4) + true-peak limiter
// =============================================================================
function kweight(x) {
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196, K = Math.tan(Math.PI * f0 / SR);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416), a0 = 1 + K / Q + K * K;
  const b = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a = [2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / SR);
  const a2 = [2 * (K * K - 1) / (1 + K / Q + K * K), (1 - K / Q + K * K) / (1 + K / Q + K * K)];
  const y = new Float64Array(x.length); let z1 = 0, z2 = 0, w1 = 0, w2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + z1; z1 = b[1] * x[i] - a[0] * v + z2; z2 = b[2] * x[i] - a[1] * v;
    const u = v + w1; w1 = -2 * v - a2[0] * u + w2; w2 = v - a2[1] * u; y[i] = u;
  }
  return y;
}
function loudness(L, R, gainArr = null, G = 1) {
  const kl = kweight(L), kr = kweight(R), n = L.length, cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const g = (gainArr ? gainArr[i] : 1) * G; cs[i + 1] = cs[i] + (kl[i] * kl[i] + kr[i] * kr[i]) * g * g; }
  const blk = S(0.4), hop = S(0.1), zs = [];
  for (let i = 0; i + blk <= n; i += hop) zs.push((cs[i + blk] - cs[i]) / blk);
  const lk = (z) => -0.691 + 10 * Math.log10(z + 1e-20);
  const abs = zs.filter((z) => lk(z) > -70); const rel = lk(abs.reduce((p, q) => p + q, 0) / abs.length) - 10;
  const gated = abs.filter((z) => lk(z) > rel); const I = lk(gated.reduce((p, q) => p + q, 0) / gated.length);
  const st = (t0, t1) => { const i0 = S(t0), i1 = Math.min(n, S(t1)); return lk((cs[i1] - cs[i0]) / Math.max(1, i1 - i0)); };
  return { I, st };
}
/** per-sample true-peak estimate (4x oversampling, windowed sinc), linked L/R */
function truePeakEnv(L, R) {
  const n = L.length, tp = new Float32Array(n), taps = 12, half = 6, H = [];
  for (let p = 1; p < 4; p++) {
    const h = []; let s = 0;
    for (let k = -half + 1; k <= half; k++) { const x = p / 4 - k, w = 0.42 + 0.5 * Math.cos(Math.PI * x / (half + 0.5)) + 0.08 * Math.cos(2 * Math.PI * x / (half + 0.5)); const v = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; h.push(v); s += v; }
    H.push(h.map((v) => v / s));
  }
  for (const X of [L, R]) for (let i = 0; i < n; i++) {
    let m = Math.abs(X[i]);
    if (i >= half && i < n - half) for (let p = 0; p < 3; p++) { const h = H[p]; let v = 0; for (let k = 0; k < taps; k++) v += h[k] * X[i + k - half + 1]; const av = Math.abs(v); if (av > m) m = av; }
    if (m > tp[i]) tp[i] = m;
  }
  return tp;
}
/** look-ahead limiter gain curve (never later than the peak, smooth attack, program release) */
function limiterGain(tp, G, ceil, o = {}) {
  const n = tp.length, la = S(o.look ?? 0.005), rel = Math.exp(-1 / (SR * (o.release ?? 0.12)));
  const req = new Float32Array(n); for (let i = 0; i < n; i++) { const v = tp[i] * G; req[i] = v > ceil ? ceil / v : 1; }
  // forward-looking window minimum (monotonic deque)
  const h = new Float32Array(n), dq = new Int32Array(n); let hd = 0, tl = 0;
  for (let i = n - 1; i >= 0; i--) { while (tl > hd && req[dq[tl - 1]] >= req[i]) tl--; dq[tl++] = i; while (dq[hd] > i + la) hd++; h[i] = req[dq[hd]]; }
  // box-average over la samples (attack ramp that is guaranteed to reach the target in time)
  const s = new Float32Array(n); let acc = 0;
  for (let i = 0; i < n; i++) { acc += h[i]; if (i >= la) acc -= h[i - la]; s[i] = Math.min(h[i], acc / Math.min(i + 1, la)); }
  // slower release
  const g = new Float32Array(n); let gp = 1;
  for (let i = 0; i < n; i++) { gp = Math.min(s[i], 1 - (1 - gp) * rel); g[i] = gp; }
  return g;
}
log('mastering...');
const sumL = new Float32Array(NTOT), sumR = new Float32Array(NTOT);
for (let i = 0; i < NTOT; i++) { sumL[i] = music.L[i] + sfx.L[i]; sumR[i] = music.R[i] + sfx.R[i]; }
const tp = truePeakEnv(sumL, sumR);
const ceil = dB(TARGET_TP - 0.35);
let G = dB(TARGET_LUFS - loudness(sumL, sumR).I), gcurve = null, meas = null;
for (let it = 0; it < 6; it++) {
  gcurve = limiterGain(tp, G, ceil);
  meas = loudness(sumL, sumR, gcurve, G);
  log(`  iter ${it}: gain ${(20 * Math.log10(G)).toFixed(2)} dB -> ${meas.I.toFixed(2)} LUFS`);
  if (Math.abs(meas.I - TARGET_LUFS) < 0.05) break;
  G *= dB(TARGET_LUFS - meas.I);
}
let maxGR = 1; for (let i = 0; i < NTOT; i++) maxGR = Math.min(maxGR, gcurve[i]);
for (const s of [music, sfx]) for (let i = 0; i < NTOT; i++) { const g = gcurve[i] * G; s.L[i] *= g; s.R[i] *= g; }
const mix = { L: new Float32Array(NTOT), R: new Float32Array(NTOT) };
for (let i = 0; i < NTOT; i++) { mix.L[i] = music.L[i] + sfx.L[i]; mix.R[i] = music.R[i] + sfx.R[i]; }

// =============================================================================
// Write
// =============================================================================
function writeWav(file, L, R, bits = 24) {
  const n = L.length, bps = bits / 8, data = n * 2 * bps, buf = Buffer.alloc(44 + data);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + data, 4); buf.write('WAVE', 8); buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2 * bps, 28); buf.writeUInt16LE(2 * bps, 32); buf.writeUInt16LE(bits, 34); buf.write('data', 36); buf.writeUInt32LE(data, 40);
  const mx = Math.pow(2, bits - 1) - 1; let o = 44;
  for (let i = 0; i < n; i++) for (const X of [L, R]) {
    let v = Math.round(clamp(X[i], -1, 1) * mx); if (v < 0) v += 2 * (mx + 1);
    buf[o++] = v & 255; buf[o++] = (v >> 8) & 255; if (bits === 24) buf[o++] = (v >> 16) & 255;
  }
  fs.writeFileSync(file, buf);
}
fs.mkdirSync(OUT, { recursive: true });
writeWav(path.join(OUT, 'trailer_mix.wav'), mix.L, mix.R, BITS);
if (STEMS) { writeWav(path.join(OUT, 'trailer_music_stem.wav'), music.L, music.R, BITS); writeWav(path.join(OUT, 'trailer_sfx_stem.wav'), sfx.L, sfx.R, BITS); }
let sp = 0; for (let i = 0; i < NTOT; i++) sp = Math.max(sp, Math.abs(mix.L[i]), Math.abs(mix.R[i]));
const fin = loudness(mix.L, mix.R);
const sections = Object.fromEntries(Object.entries(SEC).map(([k, v]) => [k, +fin.st(v.start, v.end).toFixed(1)]));
const grSec = Object.fromEntries(Object.entries(SEC).map(([k, v]) => { let mn = 1, acc = 0, c = 0; for (let i = S(v.start); i < Math.min(NTOT, S(v.end)); i++) { mn = Math.min(mn, gcurve[i]); acc += gcurve[i]; c++; } return [k, { meanDB: +(20 * Math.log10(acc / Math.max(1, c))).toFixed(2), maxDB: +(20 * Math.log10(mn)).toFixed(2) }]; }));
cueLog.master = { limiterGainReduction: grSec, integratedLUFS: +fin.I.toFixed(2), samplePeakDBFS: +(20 * Math.log10(sp)).toFixed(2), masterGainDB: +(20 * Math.log10(G)).toFixed(2), maxLimiterGR_DB: +(20 * Math.log10(maxGR)).toFixed(2), sectionLoudnessLUFS: sections };
fs.writeFileSync(path.join(OUT, 'cue_log.json'), JSON.stringify(cueLog, null, 1));
log('master', cueLog.master);
log(`wrote ${path.join(OUT, 'trailer_mix.wav')} (${(NTOT / SR).toFixed(3)} s, ${BITS}-bit) in ${((Date.now() - T0) / 1000).toFixed(1)} s`);
