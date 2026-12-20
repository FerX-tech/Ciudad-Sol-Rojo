#!/usr/bin/env node
/*
 * Listen-proxy for the trailer soundtrack (ffmpeg only).
 *   node trailer/audio/analyze_audio.mjs [mix.wav] [--cues ../shots.json] [--png outdir]
 * Prints: ebur128 integrated loudness / LRA / true peak, per-second RMS for the
 * full band and low (<250 Hz) / mid (250 Hz-4 kHz) / high (>4 kHz) bands, the
 * biggest second-to-second energy jump, near-silence check of the silence beat,
 * and writes a spectrogram + waveform PNG.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const file = path.resolve(argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--'))) || path.join(HERE, 'trailer_mix.wav'));
const sheet = JSON.parse(fs.readFileSync(path.resolve(arg('cues', path.join(HERE, '..', 'shots.json'))), 'utf8'));
const pngDir = path.resolve(arg('png', path.dirname(file)));
const base = path.basename(file, '.wav');
const ffErrOut = (args) => { const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }); return (r.stdout || '') + (r.stderr || ''); };
const require_spawn = ffErrOut;

// --- probe
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,channels,bits_per_sample,duration', '-of', 'json', file], { encoding: 'utf8' });
const st = JSON.parse(probe).streams[0];
console.log(`file ${file}\n  ${st.sample_rate} Hz, ${st.channels} ch, ${st.bits_per_sample}-bit, ${(+st.duration).toFixed(3)} s (cue sheet ${sheet.tempo.totalSec} s)`);

// --- loudness
const eb = ffErrOut(['-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-']);
const I = +(eb.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop().match(/-?[\d.]+/)[0]);
const LRA = +(eb.match(/LRA:\s+(-?[\d.]+) LU/g)?.pop().match(/-?[\d.]+/)[0]);
const TP = +(eb.match(/Peak:\s+(-?[\d.]+) dBFS/g)?.pop().match(/-?[\d.]+/)[0]);
const ln = ffErrOut(['-i', file, '-af', 'loudnorm=I=-14:TP=-1:print_format=json', '-f', 'null', '-']);
const lj = JSON.parse(ln.slice(ln.lastIndexOf('{'), ln.lastIndexOf('}') + 1));
console.log(`loudness  ebur128: I ${I} LUFS, LRA ${LRA} LU, true peak ${TP} dBTP | loudnorm: I ${lj.input_i}, TP ${lj.input_tp}, LRA ${lj.input_lra}`);

// --- per-second RMS per band
function rmsPerSec(af) {
  const out = require_spawn(['-i', file, '-af', `${af ? af + ',' : ''}asetnsamples=n=${st.sample_rate},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, '-f', 'null', '-']);
  return [...out.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -120 : Math.max(-120, +m[1])));
}
const full = rmsPerSec(''), low = rmsPerSec('lowpass=f=250:p=2,lowpass=f=250:p=2'), mid = rmsPerSec('highpass=f=250:p=2,lowpass=f=4000:p=2'), high = rmsPerSec('highpass=f=4000:p=2,highpass=f=4000:p=2');
const secAt = (t) => (sheet.sections.find((s) => t >= s.start && t < s.end) || {}).id || '';
console.log('\n  sec  section     full   low    mid    high   | full-band bar (-60..0 dBFS RMS)');
for (let i = 0; i < full.length; i++) {
  const bar = '#'.repeat(Math.max(0, Math.round((full[i] + 60) / 1.5)));
  console.log(`  ${String(i).padStart(3)}  ${secAt(i + 0.5).padEnd(10)} ${full[i].toFixed(1).padStart(6)} ${low[i].toFixed(1).padStart(6)} ${mid[i].toFixed(1).padStart(6)} ${high[i].toFixed(1).padStart(6)}   | ${bar}`);
}
// --- section averages (energy mean)
console.log('\n  section     start  end    RMS(dB) low    mid    high');
const em = (a, i0, i1) => 10 * Math.log10(a.slice(i0, i1).reduce((p, v) => p + Math.pow(10, v / 10), 0) / Math.max(1, i1 - i0));
for (const s of sheet.sections) { const i0 = Math.ceil(s.start), i1 = Math.floor(s.end); console.log(`  ${s.id.padEnd(10)} ${String(s.start).padStart(5)} ${String(s.end).padStart(5)}  ${em(full, i0, i1).toFixed(1).padStart(6)} ${em(low, i0, i1).toFixed(1).padStart(6)} ${em(mid, i0, i1).toFixed(1).padStart(6)} ${em(high, i0, i1).toFixed(1).padStart(6)}`); }

// --- fine (100 ms) RMS around the drop and the silence beat
function rmsWin(t0, dur, step = 0.1) {
  const out = require_spawn(['-ss', String(t0), '-t', String(dur), '-i', file, '-af', `asetnsamples=n=${Math.round(st.sample_rate * step)},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, '-f', 'null', '-']);
  return [...out.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -120 : +m[1]));
}
const drop = sheet.music?.dropAt ?? 43.2, sil = sheet.music?.silenceAt ?? [76.8, 79.2];
const jumps = []; for (let i = 1; i < full.length; i++) jumps.push([i, full[i] - full[i - 1]]);
jumps.sort((a, b) => b[1] - a[1]);
console.log(`\nbiggest 1-s energy jumps: ${jumps.slice(0, 4).map(([i, d]) => `${i - 1}->${i}s +${d.toFixed(1)} dB`).join(', ')}  (drop cue at ${drop}s)`);
const silSec = sheet.sections.find((x) => x.id === 'silence');
const nonSil = jumps.filter(([i]) => !(silSec && i - 1 >= Math.floor(silSec.start) && i - 1 < Math.ceil(silSec.end)) && i > 1);
console.log(`biggest 1-s jumps outside the fade-in and the silence-beat recovery: ${nonSil.slice(0, 3).map(([i, d]) => `${i - 1}->${i}s +${d.toFixed(1)} dB`).join(', ')}`);
// beat-aligned RMS (one value per beat of the cue-sheet tempo) -> biggest beat-to-beat jumps
{
  const beat = sheet.tempo.beatSec, vals = rmsWin(0, sheet.tempo.totalSec, beat), bj = [];
  const inSil = (t) => silSec && t >= silSec.start - 1e-6 && t < silSec.end - 1e-6;
  for (let i = 1; i < vals.length; i++) { const t = +(i * beat).toFixed(2); if (!inSil(t - beat)) bj.push([t, vals[i] - vals[i - 1], vals[i - 1], vals[i]]); }
  bj.sort((a, b) => b[1] - a[1]);
  console.log('biggest beat-to-beat jumps (excluding the silence-beat recovery): ' + bj.slice(0, 4).map(([t, d, a, b]) => `${t}s ${a.toFixed(1)}->${b.toFixed(1)} (+${d.toFixed(1)} dB)`).join(', '));
}
const fd = rmsWin(drop - 1.2, 2.4); const fj = []; for (let i = 1; i < fd.length; i++) fj.push([+(drop - 1.2 + i * 0.1).toFixed(1), fd[i] - fd[i - 1]]);
fj.sort((a, b) => b[1] - a[1]);
console.log(`100 ms RMS ${drop - 1.2}..${drop + 1.2}: ${fd.map((v) => v.toFixed(0)).join(' ')}\n  biggest 100-ms jump at ${fj[0][0]} s (+${fj[0][1].toFixed(1)} dB)`);
const fs2 = rmsWin(sil[0] - 0.3, sil[1] - sil[0] + 0.6);
console.log(`100 ms RMS ${(sil[0] - 0.3).toFixed(1)}..${(sil[1] + 0.3).toFixed(1)} (silence beat): ${fs2.map((v) => v.toFixed(0)).join(' ')}`);
const quiet = fs2.slice(4, Math.round((sil[1] - sil[0] - 0.6) * 10) + 3); console.log(`  max RMS inside ${sil[0] + 0.1}..${(sil[1] - 0.6).toFixed(1)}: ${Math.max(...quiet).toFixed(1)} dBFS`);
const gap = sheet.gaps?.[0]; if (gap) { const g = rmsWin(gap.start - 0.3, gap.end - gap.start + 0.6); console.log(`100 ms RMS around the pre-drop gap ${gap.start}-${gap.end}: ${g.map((v) => v.toFixed(0)).join(' ')}`); }

// --- pictures
fs.mkdirSync(pngDir, { recursive: true });
const spec = path.join(pngDir, base + '_spectrogram.png'), wave = path.join(pngDir, base + '_waveform.png');
require_spawn(['-y', '-i', file, '-lavfi', 'showspectrumpic=s=1800x600:mode=combined:scale=log:fscale=log:color=intensity:legend=1', spec]);
require_spawn(['-y', '-i', file, '-filter_complex', 'showwavespic=s=1800x300:split_channels=1:colors=0xff3d8b|0x2de2e6', '-frames:v', '1', wave]);
console.log(`\nwrote ${spec}\nwrote ${wave}`);
