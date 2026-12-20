#!/usr/bin/env node
// SOL ROJO trailer — final assembly (Node + ffmpeg). Reads trailer/shots.json (cut list, transitions, letterbox,
// timing), the per-shot PNG sequences written by capture.mjs, the title overlays written by
// titles/render_titles.mjs and the soundtrack in audio/, and writes the graded H.264 trailer.
//
//   node trailer/edit.mjs                         final: 1920x1080 30 fps, H.264 high CRF 17, AAC 256k, +faststart
//   node trailer/edit.mjs --preview               960x540 animatic from whatever frames exist (sparse --every
//                                                 captures are held to fill the gaps; missing shots use their ref jpg)
// Options:
//   --frames DIR    per-shot frames (default trailer/frames; <DIR>/<shotId>/f00001.png = shot time 0)
//   --titles DIR    title overlays (default trailer/titles/frames, with manifest.json)
//   --audio WAV     soundtrack (default trailer/audio/trailer_mix.wav)
//   --out FILE      output (default trailer/out/trailer.mp4, or trailer/out/animatic.mp4 with --preview)
//   --work DIR      intermediate pieces (default trailer/out/work[-preview]); pieces are cached by content hash
//   --from S --to S render only part of the timeline (seconds), for quick tests of a cut/transition
//   --mblur         light motion blur (tmix of 2 frames, weights 1:2) on the drop-section shots
//   --no-letterbox --no-titles --no-grade --no-grain --no-halation --no-vignette
//   --crf N --preset P   final x264 settings (default 17 / slow; preview 23 / veryfast)
//   --jobs N        parallel piece renders (default 2)   --threads N  ffmpeg threads per job (default 2)
//   --strict        fail (instead of holding/using refs) if any frame of the final render is missing
//   --edl           print the edit decision list and exit      --contact PNG  contact sheet (1 frame/s) after render
//   --dry           build the plan + report missing frames, render nothing
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const META = JSON.parse(fs.readFileSync(path.join(HERE, 'shots.json'), 'utf8'));
const PREVIEW = !!args.preview;
const FPS = META.output?.fps || 30;
const FULL_W = META.output?.width || 1920, FULL_H = META.output?.height || 1080;
const SC = PREVIEW ? 0.5 : 1;
const W = Math.round(FULL_W * SC / 2) * 2, H = Math.round(FULL_H * SC / 2) * 2;
const TOTAL_SEC = META.tempo?.totalSec || Math.max(...META.shots.map((s) => s.end));
const TOTAL = Math.round(TOTAL_SEC * FPS);
const FR = (sec) => Math.round(sec * FPS);
const FRAMES = path.resolve(args.frames || path.join(HERE, 'frames'));
const TITLES = path.resolve(args.titles || path.join(HERE, 'titles', 'frames'));
// soundtrack: --audio, else shots.json output.audioFile (the mix with the cold-open sting), else the score mix
const AUDIO = path.resolve(args.audio || (META.output?.audioFile && fs.existsSync(path.join(HERE, META.output.audioFile)) ? path.join(HERE, META.output.audioFile) : path.join(HERE, 'audio', 'trailer_mix.wav')));
const OUT = path.resolve(args.out || path.join(HERE, 'out', PREVIEW ? 'animatic.mp4' : 'trailer.mp4'));
const WORK = path.resolve(args.work || path.join(HERE, 'out', PREVIEW ? 'work-preview' : 'work'));
const GRADE_DIR = path.join(HERE, 'grade');
const JOBS = Math.max(1, +(args.jobs || 2));
const THREADS = Math.max(1, +(args.threads || 2));
const CRF = +(args.crf || (PREVIEW ? 23 : 17));
const PRESET = args.preset || (PREVIEW ? 'veryfast' : 'slow');
const OPT = {
  letterbox: !args['no-letterbox'], titles: !args['no-titles'], grade: !args['no-grade'], grain: !args['no-grain'],
  halation: !args['no-halation'], vignette: !args['no-vignette'], mblur: !!args.mblur,
};
const RANGE0 = args.from != null ? FR(+args.from) : 0;
const RANGE1 = args.to != null ? Math.min(TOTAL, FR(+args.to)) : TOTAL;
const log = (...a) => console.error('[edit]', ...a);

// ------------------------------------------------------------------ per-shot look tweaks the editor owns
// (kept here rather than in shots.json so the director's data stays a pure plan)
const FX = {
  // end card: the picture behind the end-card text softens and darkens (the title card has its own scrim)
  s32_cierre: { endBlur: { from: 84.8, ramp: 0.8, sigma: 5, darken: 0.2 } },
  // polish pass: per-shot exposure (rgb curves before the LUT) for the character intros
  s06_tito_taller: { curves: "0/0.02 0.2/0.26 0.5/0.56 1/1" },          // lift the backlit shadows
  s07_ramos_comisaria: { curves: "0/0.01 0.25/0.29 1/1" },
  s08_marisol_cine: { curves: "0/0.015 0.3/0.37 0.6/0.67 1/1" },        // + about 1/3 stop on her
  s09_tiburones_puerto: { curves: "0/0.01 0.25/0.3 1/1" },
};
const isNight = (shot) => shot.hour == null || shot.hour >= 19.6;
const MBLUR_SECTIONS = new Set(['drop']);

// ------------------------------------------------------------------ 3D LUT grade (.cube, generated)
// day/golden: gentle S-curve, teal shadows, warm highlights, +6 % saturation
// night/blue hour: gentle S-curve, blacks lifted toward #2a0b3d (nothing crushes to pure black), pink-warm highlights
function makeLut(kind, N = 33) {
  const lines = [`TITLE "SOL ROJO trailer ${kind}"`, `LUT_3D_SIZE ${N}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const scurve = (x, k) => (1 - k) * x + k * (x * x * (3 - 2 * x));
  for (let bi = 0; bi < N; bi++) for (let gi = 0; gi < N; gi++) for (let ri = 0; ri < N; ri++) {
    let r = ri / (N - 1), g = gi / (N - 1), b = bi / (N - 1);
    const night = kind === 'night';
    const k = night ? 0.18 : 0.22;
    r = scurve(r, k); g = scurve(g, k); b = scurve(b, k);
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const ws = (1 - L) * (1 - L) * (1 - L), wh = L * L;
    if (!night) {
      r += ws * -0.035 + wh * 0.045; g += ws * 0.012 + wh * 0.012; b += ws * 0.035 + wh * -0.04;
    } else {
      r += wh * 0.03; g += wh * 0.0; b += wh * -0.015;
      // shadows: a touch of violet-teal separation
      r += ws * -0.005; b += ws * 0.02;
    }
    const sat = night ? 1.08 : 1.06;
    const L2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = L2 + (r - L2) * sat; g = L2 + (g - L2) * sat; b = L2 + (b - L2) * sat;
    if (night) { // black lift toward deep purple
      const lc = [0x2a / 255, 0x0b / 255, 0x3d / 255], amt = 0.28;
      r = r + (1 - r) * lc[0] * amt; g = g + (1 - g) * lc[1] * amt; b = b + (1 - b) * lc[2] * amt;
    } else {
      const lift = 0.012; r = lift + r * (1 - lift); g = lift + g * (1 - lift); b = lift + b * (1 - lift);
    }
    lines.push(`${clamp(r).toFixed(6)} ${clamp(g).toFixed(6)} ${clamp(b).toFixed(6)}`);
  }
  return lines.join('\n') + '\n';
}
fs.mkdirSync(GRADE_DIR, { recursive: true });
const LUT = { day: path.join(GRADE_DIR, 'sol_rojo_day.cube'), night: path.join(GRADE_DIR, 'sol_rojo_night.cube') };
for (const k of Object.keys(LUT)) { const txt = makeLut(k); if (!fs.existsSync(LUT[k]) || fs.readFileSync(LUT[k], 'utf8') !== txt) fs.writeFileSync(LUT[k], txt); }
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

// ------------------------------------------------------------------ timeline (one entry per output frame)
const shots = [...META.shots].sort((a, b) => a.start - b.start);
const tl = new Array(TOTAL).fill(null).map(() => ({ kind: 'black' }));
for (const s of shots) {
  if (s.camera?.type === 'none') continue;
  for (let i = FR(s.start); i < FR(s.end) && i < TOTAL; i++) tl[i] = { kind: 'shot', shot: s, local: i - FR(s.start) };
}
for (const g of META.gaps || []) for (let i = FR(g.start); i < FR(g.end); i++) tl[i] = { kind: 'black' };
// polish pass: cold-open flash-forward (shots.json coldOpenFlash): frames borrowed from drop shots, cut on
// half-beats over the 0.0 sting, then black until the dawn fades in
const COF = META.coldOpenFlash;
if (COF) {
  let i = FR(COF.start || 0);
  for (const ins of COF.inserts || []) {
    const src = shots.find((s) => s.id === ins.shot);
    if (!src) { log('warning: coldOpenFlash shot not found', ins.shot); i += ins.n; continue; }
    for (let k = 0; k < ins.n; k++, i++) tl[i] = { kind: 'shot', shot: src, local: ins.from + k };
  }
  for (; i < FR(COF.end); i++) tl[i] = { kind: 'black' };
}

const fx = { flashes: [], fadeIn: null, fadeOut: null, transitions: [] };
let manifest = { cards: [] };
try { manifest = JSON.parse(fs.readFileSync(path.join(TITLES, 'manifest.json'), 'utf8')); } catch (e) { log('warning: no titles manifest in', TITLES); }
const smooth = (x) => x * x * (3 - 2 * x);
if (COF) { let at = FR(COF.start || 0); for (const ins of COF.inserts || []) { fx.flashes.push({ at, n: COF.flashFrames || 2, color: 'white', why: `cold-open insert ${ins.shot}` }); at += ins.n; } }
for (let k = 0; k < shots.length; k++) {
  const A = shots[k], B = shots[k + 1];
  const outT = A.transitionOut || '', inT = B?.transitionIn || '';
  if (k === 0) { const m = /fade from black\s*([\d.]+)\s*-\s*([\d.]+)/i.exec(A.transitionIn || ''); if (m) fx.fadeIn = { st: +m[1], d: +m[2] - +m[1] }; }
  if (!B) { const m = /fade to black\s*([\d.]+)\s*-\s*([\d.]+)/i.exec(outT); if (m) fx.fadeOut = { st: +m[1], d: +m[2] - +m[1] }; continue; }
  const T = FR(B.start);
  const both = outT + ' | ' + inT;
  const titleFlash = manifest.cards.some((c) => FR(c.start) === T && /logo/i.test(c.style || c.id));
  let m;
  if (/white flash|flash white/i.test(both) && !titleFlash) {
    m = /(\d+)[- ]frames?/i.exec(/flash/i.test(inT) ? inT : outT);
    fx.flashes.push({ at: T, n: m ? +m[1] : 2, color: 'white', why: `${B.id} in` });
  }
  if (/strobe/i.test(both)) {
    fx.flashes.push({ at: T - 1, n: 1, color: 'red', why: `${A.id}->${B.id} strobe` });
    fx.flashes.push({ at: T, n: 1, color: 'blue', why: `${A.id}->${B.id} strobe` });
  }
  if (Math.abs(A.end - B.start) > 1e-6) continue; // gap between them (e.g. the pre-drop black): no mix
  let type = null, durSec = 0, dir = 1;
  if (/dissolve/i.test(both)) { type = 'dissolve'; m = /dissolve\s*([\d.]+)\s*s/i.exec(both); durSec = m ? +m[1] : 0.6; }
  else if (/whip/i.test(both)) { type = 'whip'; m = /whip pan\s*(?:left|right)?\s*([\d.]+)\s*s/i.exec(outT) || /([\d.]+)\s*s/.exec(outT); durSec = m ? +m[1] : 0.2; dir = /whip pan left/i.test(outT) ? -1 : 1; }
  else if (/dip to black/i.test(both)) { type = 'dip'; m = /dip to black\s*([\d.]+)\s*s/i.exec(both); durSec = m ? +m[1] : 0.6; }
  if (!type) continue;
  const n = Math.max(2, Math.round(durSec * FPS)), w0 = T - Math.floor(n / 2), w1 = w0 + n;
  fx.transitions.push({ type, from: A.id, to: B.id, w0, w1, dir });
  for (let i = w0; i < w1; i++) {
    const p = (i - w0 + 0.5) / n;
    tl[i] = { kind: 'mix', type, dir, p, tid: `${A.id}>${B.id}`,
      a: { shot: A, local: i - FR(A.start) }, b: { shot: B, local: i - FR(B.start) } };
  }
}

// ------------------------------------------------------------------ frame sources
const dirCache = new Map();
function framesOf(shot) {
  if (dirCache.has(shot.id)) return dirCache.get(shot.id);
  let list = [];
  try { list = fs.readdirSync(path.join(FRAMES, shot.id)).map((f) => /^f(\d{5})\.png$/.exec(f)).filter(Boolean).map((m) => +m[1] - 1).sort((a, b) => a - b); } catch (e) {}
  const info = { list, set: new Set(list) };
  dirCache.set(shot.id, info); return info;
}
const stats = { exact: 0, held: 0, ref: 0, gray: 0, missingShots: new Set() };
function src(shot, local) {
  const fi = framesOf(shot);
  if (fi.list.length) {
    let pick;
    if (fi.set.has(local)) { pick = local; stats.exact++; }
    else {
      // latest captured frame at or before `local` (holds sparse previews and handles past the shot end)
      let lo = 0, hi = fi.list.length - 1, best = fi.list[0];
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (fi.list[mid] <= local) { best = fi.list[mid]; lo = mid + 1; } else hi = mid - 1; }
      pick = best; stats.held++;
    }
    return path.join(FRAMES, shot.id, `f${String(pick + 1).padStart(5, '0')}.png`);
  }
  stats.missingShots.add(shot.id);
  const ref = (shot.ref || []).map((r) => path.join(HERE, r)).find((r) => fs.existsSync(r));
  if (ref) { stats.ref++; return ref; }
  stats.gray++; return null;
}

// ------------------------------------------------------------------ per-shot picture chain (rgb, before mixing)
function gradeChain(shot, { inLabel, outLabel, uid, mblur }) {
  const parts = [], pre = [];
  pre.push(`scale=${W}:${H}:flags=${PREVIEW ? 'bicubic' : 'lanczos'}`, 'format=gbrp');
  if (mblur) pre.push("tmix=frames=2:weights='1 2'");
  if (OPT.grade && FX[shot.id]?.curves) pre.push(`curves=all='${FX[shot.id].curves}'`);
  if (OPT.grade) pre.push(`lut3d=file='${esc(isNight(shot) ? LUT.night : LUT.day)}':interp=tetrahedral`);
  let cur = `${uid}g`;
  parts.push(`[${inLabel}]${pre.join(',')}[${cur}]`);
  if (OPT.halation && OPT.grade) {
    // halation: highlights -> big blur -> warm tint -> screen at low opacity
    const sig = (isNight(shot) ? 14 : 18) * SC, op = isNight(shot) ? 0.2 : 0.16;
    parts.push(`[${cur}]split=2[${uid}m][${uid}h]`,
      `[${uid}h]curves=all='0/0 0.68/0 1/1',gblur=sigma=${sig.toFixed(1)},colorchannelmixer=rr=1:gg=0.55:bb=0.38[${uid}ht]`,
      `[${uid}m][${uid}ht]blend=all_mode=screen:all_opacity=${op}[${uid}hl]`);
    cur = `${uid}hl`;
  }
  parts.push(`[${cur}]null[${outLabel}]`);
  return parts.join(';');
}

// ------------------------------------------------------------------ pieces (runs of the timeline)
const pieces = [];
for (let i = RANGE0; i < RANGE1;) {
  const e = tl[i];
  if (e.kind === 'black') { let j = i; while (j < RANGE1 && tl[j].kind === 'black') j++; pieces.push({ type: 'black', t0: i, n: j - i }); i = j; continue; }
  if (e.kind === 'shot') {
    let j = i; while (j < RANGE1 && tl[j].kind === 'shot' && tl[j].shot === e.shot && tl[j].local === e.local + (j - i)) j++;
    pieces.push({ type: 'body', shot: e.shot, t0: i, n: j - i, l0: e.local }); i = j; continue;
  }
  let j = i; while (j < RANGE1 && tl[j].kind === 'mix' && tl[j].tid === e.tid) j++;
  pieces.push({ type: 'mix', tid: e.tid, t0: i, n: j - i, frames: tl.slice(i, j) }); i = j;
}

function edl() {
  const out = [];
  for (const p of pieces) {
    const t = (f) => (f / FPS).toFixed(2).padStart(6);
    if (p.type === 'black') out.push(`${t(p.t0)}-${t(p.t0 + p.n)}  BLACK`);
    else if (p.type === 'body') out.push(`${t(p.t0)}-${t(p.t0 + p.n)}  ${p.shot.id.padEnd(24)} local f${p.l0 + 1}-f${p.l0 + p.n}  ${isNight(p.shot) ? 'night' : 'day'}${FX[p.shot.id] ? ' +fx' : ''}`);
    else out.push(`${t(p.t0)}-${t(p.t0 + p.n)}  ${p.frames[0].type.toUpperCase()}${p.frames[0].type === 'whip' ? (p.frames[0].dir > 0 ? ' R' : ' L') : ''}  ${p.tid}`);
  }
  for (const f of fx.flashes) out.push(`flash ${f.color} at ${(f.at / FPS).toFixed(2)} (${f.n} f) — ${f.why}`);
  if (fx.fadeIn) out.push(`fade in ${fx.fadeIn.st}-${fx.fadeIn.st + fx.fadeIn.d}`);
  if (fx.fadeOut) out.push(`fade out ${fx.fadeOut.st}-${fx.fadeOut.st + fx.fadeOut.d} (footage; the logo card fades itself)`);
  const lb = (META.style?.letterbox?.on || []).map((r) => r.join('-')).join(', ');
  out.push(`letterbox ${OPT.letterbox ? lb : 'off'}  bars ${Math.round((META.style?.letterbox?.bars_px || 138) * SC)} px`);
  for (const c of manifest.cards) out.push(`title ${c.id.padEnd(9)} ${c.start}-${c.end}  ${c.text || ''}`);
  return out.join('\n');
}
if (args.edl) { console.log(edl()); process.exit(0); }

// ------------------------------------------------------------------ ffmpeg helpers
function run(argv, { quiet = true } = {}) {
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-loglevel', quiet ? 'error' : 'info', ...argv], { stdio: ['ignore', 'inherit', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; if (!quiet) process.stderr.write(d); });
    p.on('close', (code) => code === 0 ? res() : rej(new Error(`ffmpeg exit ${code}\n${argv.join(' ').slice(0, 1500)}\n${err.slice(-3000)}`)));
  });
}
const INTER = PREVIEW ? ['-c:v', 'libx264rgb', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'rgb24']
  : ['-c:v', 'libx264rgb', '-preset', 'veryfast', '-crf', '4', '-pix_fmt', 'rgb24'];
const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12);
const mtime = (p) => { try { const s = fs.statSync(p); return `${s.size}:${s.mtimeMs}`; } catch (e) { return 'none'; } };

function concatList(file, paths) {
  const lines = ['ffconcat version 1.0'];
  for (const p of paths) lines.push(`file '${p.replace(/'/g, "'\\''")}'`, `duration ${(1 / FPS).toFixed(6)}`);
  fs.writeFileSync(file, lines.join('\n') + '\n');
}
// input args for a list of frame files: contiguous numbered frames -> image2, otherwise a concat list
function inputFor(paths, listFile) {
  const m0 = /^(.*)[/\\]f(\d{5})\.png$/.exec(paths[0] || '');
  if (m0 && paths.every((p, k) => p === path.join(m0[1], `f${String(+m0[2] + k).padStart(5, '0')}.png`)))
    return ['-framerate', String(FPS), '-start_number', String(+m0[2]), '-i', path.join(m0[1], 'f%05d.png')];
  concatList(listFile, paths);
  return ['-f', 'concat', '-safe', '0', '-i', listFile];
}

function endBlurChain(shot, t0Sec, inL, outL) {
  const e = FX[shot.id]?.endBlur; if (!e) return `[${inL}]null[${outL}]`;
  const rel = (e.from - t0Sec).toFixed(3);
  return `[${inL}]split=2[eba][ebb];[ebb]gblur=sigma=${(e.sigma * SC).toFixed(1)},lutrgb=r=val*${1 - e.darken}:g=val*${1 - e.darken}:b=val*${1 - e.darken}[ebc];` +
    `[eba][ebc]blend=all_expr='A+(B-A)*clip((T-${rel})/${e.ramp},0,1)'[${outL}]`;
}

async function renderBody(p, file) {
  const paths = []; let gray = false;
  for (let k = 0; k < p.n; k++) { const s = src(p.shot, p.l0 + k); if (!s) gray = true; paths.push(s); }
  if (gray) return renderColor(file, p.n, '0x303030');
  const inp = inputFor(paths, file + '.txt');
  const mb = OPT.mblur && MBLUR_SECTIONS.has(p.shot.section);
  const fc = `[0:v]setpts=N/${FPS}/TB[in];` + gradeChain(p.shot, { inLabel: 'in', outLabel: 'gr', uid: 'b', mblur: mb }) + ';' + endBlurChain(p.shot, p.t0 / FPS, 'gr', 'v');
  await run([...inp, '-filter_complex', fc, '-map', '[v]', '-frames:v', String(p.n), '-r', String(FPS), ...INTER, '-threads', String(THREADS), file]);
}
function renderColor(file, n, color) {
  return run(['-f', 'lavfi', '-i', `color=c=${color}:s=${W}x${H}:r=${FPS}`, '-frames:v', String(n), ...INTER, file]);
}
// one transition frame: both sides graded with their own look, then mixed
async function renderMixFrame(e, file) {
  const a = src(e.a.shot, e.a.local), b = src(e.b.shot, e.b.local);
  const inA = a ? ['-i', a] : ['-f', 'lavfi', '-i', `color=c=0x303030:s=${W}x${H}`];
  const inB = b ? ['-i', b] : ['-f', 'lavfi', '-i', `color=c=0x303030:s=${W}x${H}`];
  let fc = gradeChain(e.a.shot, { inLabel: '0:v', outLabel: 'a0', uid: 'xa' }) + ';' + gradeChain(e.b.shot, { inLabel: '1:v', outLabel: 'b0', uid: 'xb' }) + ';';
  const p = e.p;
  if (e.type === 'dissolve') {
    const w = smooth(p).toFixed(4);
    fc += `[a0][b0]blend=all_expr='A*(1-${w})+B*${w}'[v]`;
  } else if (e.type === 'dip') {
    const ga = Math.max(0, 1 - p * 2), gb = Math.max(0, p * 2 - 1);
    fc += `[a0]lutrgb=r=val*${ga.toFixed(3)}:g=val*${ga.toFixed(3)}:b=val*${ga.toFixed(3)}[a1];[b0]lutrgb=r=val*${gb.toFixed(3)}:g=val*${gb.toFixed(3)}:b=val*${gb.toFixed(3)}[b1];[a1][b1]blend=all_mode=addition[v]`;
  } else { // whip pan: picture slides (wrap-around scroll) under a strong horizontal directional blur, swap mid-way
    // pan right => content moves left. A accelerates out, B decelerates in.
    const offA = 0.42 * p * p, offB = -0.42 * (1 - p) * (1 - p);
    const hp = (o) => (((e.dir * o) % 1) + 1) % 1;
    const r = Math.round((8 + 110 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, p))), 0.6)) * SC);
    const w = smooth(Math.min(1, Math.max(0, (p - 0.3) / 0.4))).toFixed(4);
    fc += `[a0]scroll=hpos=${hp(offA).toFixed(4)},dblur=angle=0:radius=${r}[a1];[b0]scroll=hpos=${hp(offB).toFixed(4)},dblur=angle=0:radius=${r}[b1];` +
      `[a1][b1]blend=all_expr='A*(1-${w})+B*${w}'[v]`;
  }
  await run([...inA, ...inB, '-filter_complex', fc, '-map', '[v]', '-frames:v', '1', '-threads', String(THREADS), file]);
}
async function renderMix(p, file) {
  const dir = file + '.d'; fs.mkdirSync(dir, { recursive: true });
  for (let k = 0; k < p.frames.length; k++) await renderMixFrame(p.frames[k], path.join(dir, `f${String(k + 1).padStart(5, '0')}.png`));
  await run(['-framerate', String(FPS), '-i', path.join(dir, 'f%05d.png'), '-frames:v', String(p.n), ...INTER, file]);
  fs.rmSync(dir, { recursive: true, force: true });
}

async function pool(items, n, fn) {
  let i = 0; const errs = [];
  await Promise.all(new Array(Math.min(n, items.length)).fill(0).map(async () => {
    while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { errs.push(e); } }
  }));
  if (errs.length) throw errs[0];
}

// ------------------------------------------------------------------ main
async function main() {
  fs.mkdirSync(WORK, { recursive: true }); fs.mkdirSync(path.dirname(OUT), { recursive: true });
  log(`${PREVIEW ? 'PREVIEW' : 'FINAL'} ${W}x${H} @${FPS}  frames ${RANGE0}-${RANGE1} of ${TOTAL}  pieces ${pieces.length}  frames dir ${FRAMES}`);
  // plan + cache keys
  const settings = { W, H, FPS, OPT, PREVIEW, INTER, lut: [mtime(LUT.day), mtime(LUT.night)], v: 3, fx: FX };
  for (const p of pieces) {
    let key;
    if (p.type === 'black') key = { t: 'black', n: p.n };
    else if (p.type === 'body') { const ps = []; for (let k = 0; k < p.n; k++) ps.push(src(p.shot, p.l0 + k)); key = { t: 'body', id: p.shot.id, t0: p.t0, ps, m: ps.map(mtime) }; }
    else { const ps = p.frames.map((e) => [src(e.a.shot, e.a.local), src(e.b.shot, e.b.local), e.p, e.type, e.dir]); key = { t: 'mix', ps, m: ps.map((x) => [mtime(x[0]), mtime(x[1])]) }; }
    p.file = path.join(WORK, `${String(p.t0).padStart(5, '0')}_${p.type}_${hash({ key, settings })}.mkv`);
  }
  const exp = (RANGE1 - RANGE0);
  log(`sources: exact ${stats.exact}, held ${stats.held}, ref-image ${stats.ref}, gray ${stats.gray}` + (stats.missingShots.size ? `; shots with no frames: ${[...stats.missingShots].join(', ')}` : ''));
  if (!PREVIEW && (stats.held || stats.ref || stats.gray)) {
    const msg = `final render is missing frames (held ${stats.held}, ref ${stats.ref}, gray ${stats.gray}) — run capture.mjs at full size first`;
    if (args.strict) { log('ERROR', msg); process.exit(3); } else log('WARNING', msg);
  }
  if (args.dry) { console.log(edl()); return; }
  const todo = pieces.filter((p) => !fs.existsSync(p.file));
  log(`rendering ${todo.length} pieces (${pieces.length - todo.length} cached)`);
  const t0 = Date.now(); let done = 0;
  await pool(todo, JOBS, async (p) => {
    const tmp = p.file.replace(/\.mkv$/, '.tmp.mkv');
    if (p.type === 'black') await renderColor(tmp, p.n, 'black');
    else if (p.type === 'body') await renderBody(p, tmp);
    else await renderMix(p, tmp);
    fs.renameSync(tmp, p.file);
    try { fs.rmSync(tmp + '.txt', { force: true }); fs.rmSync(p.file.replace(/\.mkv$/, '.tmp.mkv.txt'), { force: true }); } catch (e) {}
    done++; log(`  piece ${done}/${todo.length} ${p.type} ${p.shot?.id || p.tid || ''} ${p.n}f  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  });
  // ---------------------------------------------------------------- final pass
  const list = path.join(WORK, 'pieces.ffconcat');
  fs.writeFileSync(list, 'ffconcat version 1.0\n' + pieces.map((p) => `file '${p.file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  const inputs = ['-f', 'concat', '-safe', '0', '-i', list];
  const fromSec = RANGE0 / FPS, durSec = exp / FPS;
  const haveAudio = fs.existsSync(AUDIO);
  if (haveAudio) inputs.push('-ss', fromSec.toFixed(3), '-t', durSec.toFixed(3), '-i', AUDIO);
  else log('warning: no soundtrack at', AUDIO);
  const nb = (n) => n - RANGE0; // timeline frame -> output frame
  const chain = [`setpts=N/${FPS}/TB`];
  if (OPT.vignette) chain.push(`vignette=angle=${(0.5).toFixed(2)}:mode=forward`);
  chain.push(`scale=out_color_matrix=bt709:out_range=tv:flags=${PREVIEW ? 'bicubic' : 'lanczos'}`, 'format=yuv444p');
  const blackRanges = [];
  for (let i = RANGE0; i < RANGE1;) { if (tl[i].kind === 'black') { let j = i; while (j < RANGE1 && tl[j].kind === 'black') j++; blackRanges.push([nb(i), nb(j - 1)]); i = j; } else i++; }
  if (OPT.grain) {
    const en = blackRanges.length ? `:enable='not(${blackRanges.map(([a, b]) => `between(n,${a},${b})`).join('+')})'` : '';
    chain.push(`noise=c0s=${PREVIEW ? 5 : 7}:c0f=t+u${en}`);
  }
  // fade only from its start on (enable), so a cold-open flash before it is not blacked out
  if (fx.fadeIn && FR(fx.fadeIn.st) >= RANGE0 && FR(fx.fadeIn.st) < RANGE1) chain.push(`fade=t=in:st=${(fx.fadeIn.st - fromSec).toFixed(3)}:d=${fx.fadeIn.d}:enable='gte(t,${(fx.fadeIn.st - fromSec - 0.001).toFixed(3)})'`);
  if (fx.fadeOut && FR(fx.fadeOut.st + fx.fadeOut.d) > RANGE0 && FR(fx.fadeOut.st) < RANGE1) chain.push(`fade=t=out:st=${(fx.fadeOut.st - fromSec).toFixed(3)}:d=${(fx.fadeOut.d - 1 / FPS).toFixed(4)}`); // last frame fully black
  if (OPT.letterbox) {
    const bar = Math.round((META.style?.letterbox?.bars_px || 138) * SC);
    const on = (META.style?.letterbox?.on || []).map(([a, b]) => [nb(FR(a)), nb(FR(b) - 1)]).filter(([a, b]) => b >= 0 && a < exp);
    if (on.length) {
      const en = on.map(([a, b]) => `between(n,${a},${b})`).join('+');
      chain.push(`drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill:enable='${en}'`, `drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill:enable='${en}'`);
    }
  }
  let fc = `[0:v]${chain.join(',')}[m0]`;
  let cur = 'm0', idx = haveAudio ? 2 : 1;
  if (OPT.titles) {
    for (const c of manifest.cards) {
      const s0 = FR(c.start), n = c.frames;
      if (s0 + n <= RANGE0 || s0 >= RANGE1) continue;
      const skip = Math.max(0, RANGE0 - s0);
      const dir = path.join(TITLES, c.id);
      if (!fs.existsSync(path.join(dir, `f${String(skip + 1).padStart(5, '0')}.png`))) { log(`warning: title frames missing for ${c.id}`); continue; }
      inputs.push('-framerate', String(FPS), '-start_number', String(skip + 1), '-i', path.join(TITLES, c.pattern || `${c.id}/f%05d.png`));
      const off = (Math.max(s0, RANGE0) - RANGE0) / FPS;
      const scale = SC !== 1 ? `scale=${W}:${H}:flags=bicubic,` : '';
      fc += `;[${idx}:v]${scale}setpts=PTS-STARTPTS+${off.toFixed(4)}/TB,scale=out_color_matrix=bt709:out_range=tv,format=yuva444p[t${idx}]`;
      fc += `;[${cur}][t${idx}]overlay=eof_action=pass:repeatlast=0:format=yuv444[o${idx}]`;
      cur = `o${idx}`; idx++;
    }
  }
  const flashes = fx.flashes.filter((f) => f.at + f.n > RANGE0 && f.at < RANGE1);
  if (flashes.length) {
    const parts = [];
    for (const f of flashes) for (let k = 0; k < f.n; k++) {
      const a = f.color === 'white' ? [1, 0.7, 0.4, 0.2][k] ?? 0.2 : 0.5;
      const col = f.color === 'white' ? 'white' : f.color === 'red' ? '0xff2040' : '0x2050ff';
      parts.push(`drawbox=x=0:y=0:w=iw:h=ih:color=${col}@${a}:t=fill:enable='eq(n,${nb(f.at + k)})'`);
    }
    fc += `;[${cur}]${parts.join(',')}[fl]`; cur = 'fl';
  }
  fc += `;[${cur}]format=yuv420p[vout]`;
  const enc = ['-c:v', 'libx264', '-profile:v', 'high', '-preset', PRESET, '-crf', String(CRF), '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-r', String(FPS), '-g', String(FPS * 2), '-threads', String(Math.max(THREADS, PREVIEW ? 2 : 4))];
  // -0.4 dB trim: the mix sits at -1.2 dBTP as WAV, and AAC encoding overshoots to -0.9 dBTP; the trim keeps the
  // delivered file at <= -1 dBTP (integrated loudness stays ~-14.5 LUFS)
  const aud = haveAudio ? ['-map', '1:a', '-af', 'volume=-0.4dB', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2'] : [];
  const fcFile = path.join(WORK, 'final.filter');
  fs.writeFileSync(fcFile, fc);
  log(`final pass: ${exp} frames, ${manifest.cards.length} title cards, ${flashes.length} flashes -> ${OUT}`);
  const tf = Date.now();
  await run([...inputs, '-filter_complex_script', fcFile, '-map', '[vout]', ...aud, ...enc, '-frames:v', String(exp), '-t', durSec.toFixed(3), '-movflags', '+faststart', OUT]);
  log(`final pass ${((Date.now() - tf) / 1000).toFixed(0)} s; total ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (args.contact) {
    const cs = path.resolve(args.contact === true ? OUT.replace(/\.mp4$/, '_contact.png') : args.contact);
    const font = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find((f) => fs.existsSync(f));
    const label = font ? `,drawtext=fontfile='${esc(font)}':text='%{eif\\:(n*30+15+${RANGE0})/30\\:d}s':x=6:y=6:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.6` : '';
    const nTiles = Math.ceil(exp / FPS), cols = 10, rows = Math.ceil(nTiles / cols);
    await run(['-i', OUT, '-vf', `select='eq(mod(n\\,${FPS})\\,15)',scale=320:-2${label},tile=${cols}x${rows}:padding=4:margin=4`, '-frames:v', '1', '-fps_mode', 'vfr', cs]);
    log('contact sheet', cs);
  }
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
