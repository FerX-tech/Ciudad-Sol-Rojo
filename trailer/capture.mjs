// SOL ROJO trailer — deterministic in-engine capture (Node + Playwright, SwiftShader WebGL).
// Never edits game files; serves the game folder statically, routes the three.js CDN to node_modules,
// blocks service workers, injects trailer/rig.js + trailer/shot_scripts.js and renders frame by frame.
//
// node trailer/capture.mjs --shots s01,s04 [--w 1920 --h 1080] [--fps 30] [--out DIR] [--every k] [--scale 0.5]
//        [--substeps 2] [--warm 2.0] [--shadow 2048] [--tail 0] [--force] [--list]
//   --shots    comma list of shot ids or id prefixes (s04 matches s04_skyline_dorado); "all" = every shot
//   --every k  preview: capture only every k-th frame (the sim still runs every frame, unrendered)
//   --scale s  render at w*s x h*s (e.g. 0.5 -> 960x540 from 1920x1080)
//   --warm s   seconds of un-captured simulation before t=0 (traffic/police settle); scripts may override
//   --tail n   extra frames after the shot end (editing handles)
// Output: <out>/<shotId>/f00001.png ... (f00001 = shot time 0) and <out>/<shotId>/log.json; resumable:
// existing frames are not rendered again (the sim is re-run deterministically up to the first missing one).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(path.join(ROOT, 'test', 'smoke.mjs'));
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const META = JSON.parse(fs.readFileSync(path.join(HERE, 'shots.json'), 'utf8'));
if (args.list) { for (const s of META.shots) console.log(s.id.padEnd(28), s.start.toFixed(1), '-', s.end.toFixed(1), s.camera?.type || ''); process.exit(0); }
const W = +(args.w || META.output?.width || 1920), H = +(args.h || META.output?.height || 1080);
const FPS = +(args.fps || META.output?.fps || 30);
const SCALE = +(args.scale || 1);
const VW = Math.round(W * SCALE / 2) * 2, VH = Math.round(H * SCALE / 2) * 2;
const EVERY = Math.max(1, +(args.every || 1));
const SUB = Math.max(1, +(args.substeps || 2));
const OUT = path.resolve(args.out || path.join(HERE, 'frames'));
const TAIL = +(args.tail || 0);
const FORCE = !!args.force;
const sel = String(args.shots || '').split(',').filter(Boolean);
if (!sel.length) { console.error('usage: node trailer/capture.mjs --shots s01,s02 [--w 1920 --h 1080 --fps 30 --out DIR --every k --scale s]'); process.exit(2); }
const shots = sel[0] === 'all' ? META.shots.filter((s) => s.camera?.type !== 'none')
  : sel.map((id) => META.shots.find((s) => s.id === id) || META.shots.find((s) => s.id.startsWith(id + '_')) || META.shots.find((s) => s.id.startsWith(id))).filter(Boolean);
if (shots.length !== (sel[0] === 'all' ? shots.length : sel.length)) console.error('warning: some shot ids not found:', sel.join(','));
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- static server (same approach as test/smoke.mjs)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

// ---------------------------------------------------------------- init script (runs before any game code)
function initScript({ seed }) {
  // seeded Math.random (mulberry32) so every take of a shot is identical
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6D2B79F5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // virtual clock: frozen at boot end, advanced only by RIG.step
  const realNow = performance.now.bind(performance);
  const VC = window.__rig = { on: false, base: 0, t: 0, raf: [] };
  performance.__real = realNow;
  performance.now = () => (VC.on ? VC.base + VC.t * 1000 : realNow());
  // the game loop (and any other rAF user) only runs when the rig drains this queue
  let id = 1;
  window.requestAnimationFrame = (cb) => { VC.raf.push(cb); return id++; };
  window.cancelAnimationFrame = () => {};
  try { Object.defineProperty(navigator, 'webdriver', { get: () => true }); } catch (e) {}
}

const shotSeed = (id) => { let h = 2166136261; for (const c of id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
const pad = (n) => String(n).padStart(5, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser = null;
async function getBrowser() {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  return browser;
}

async function captureShot(shot) {
  const dir = path.join(OUT, shot.id);
  fs.mkdirSync(dir, { recursive: true });
  const nFrames = Math.round(shot.duration * FPS) + TAIL;
  const want = [];
  for (let f = 0; f < nFrames; f++) if (f % EVERY === 0) want.push(f);
  // a frame counts as done only if it exists at the current size (a preview at another --scale is redone)
  const okFrame = (f) => {
    const p = path.join(dir, `f${pad(f + 1)}.png`);
    try {
      const fd = fs.openSync(p, 'r'); const b = Buffer.alloc(24); fs.readSync(fd, b, 0, 24, 0); fs.closeSync(fd);
      return b.readUInt32BE(16) === VW && b.readUInt32BE(20) === VH;
    } catch (e) { return false; }
  };
  const missing = want.filter((f) => FORCE || !okFrame(f));
  const logFile = path.join(dir, 'log.json');
  if (!missing.length) { console.error(`[${shot.id}] complete (${want.length} frames), skipping`); return { id: shot.id, skipped: true }; }
  const lastNeeded = Math.max(...missing);
  const b = await getBrowser();
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 400)));
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, (route) => {
    const rel = route.request().url().replace(/^.*three@[^/]+\//, '');
    const f = path.join(ROOT, 'node_modules', 'three', rel);
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.addInitScript(initScript, { seed: shotSeed(shot.id) });
  const log = { shot: shot.id, size: [VW, VH], fps: FPS, every: EVERY, substeps: SUB, frames: [], errors, notes: [] };
  const T0 = Date.now();
  await page.goto(`http://localhost:${port}/?steps=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.G && document.getElementById('loading')?.classList.contains('done') && window.__rig.raf.length > 0, null, { timeout: 240000, polling: 500 });
  log.bootMs = Date.now() - T0;
  await page.addScriptTag({ path: path.join(HERE, 'rig.js') });
  await page.addScriptTag({ path: path.join(HERE, 'shot_scripts.js') });
  const prep = await page.evaluate(({ shot, meta, opts }) => {
    const VC = window.__rig; VC.base = performance.__real(); VC.t = 0; VC.on = true;
    RIG.install(opts);
    const sc = (window.SHOT_SCRIPTS || {})[shot.id] || {};
    RIG.prepare(shot, sc, meta);
    return { warm: sc.warm, state: RIG.state(), log: RIG.log.splice(0) };
  }, { shot, meta: { looks: META.looks, hero: META.hero }, opts: { pixelRatio: 1, shadowMap: +(args.shadow || 0) || undefined } });
  log.notes.push(...prep.log);
  const warm = prep.warm ?? +(args.warm ?? 2.0);
  const warmFrames = Math.round(warm * FPS);
  console.error(`[${shot.id}] boot ${log.bootMs} ms, ${VW}x${VH}, warm ${warmFrames}f, frames ${nFrames} (capture ${missing.length}/${want.length})`);
  // warm-up: simulate without rendering; render the last warm frame (shader compile) but do not keep it
  const tw = Date.now();
  for (let i = -warmFrames; i < 0; i++) {
    const render = i === -1;
    await page.evaluate(({ t, render, fps, sub }) => { RIG.step({ t, render, capture: false, fps, substeps: sub }); }, { t: i / FPS, render, fps: FPS, sub: SUB });
  }
  log.warmMs = Date.now() - tw;
  const doneSet = new Set(missing);
  for (let f = 0; f <= lastNeeded; f++) {
    const cap = doneSet.has(f);
    const t = f / FPS;
    const ts = Date.now();
    const r = await page.evaluate(({ t, cap, fps, sub }) => {
      const t0 = performance.__real();
      const url = RIG.step({ t, render: cap, capture: cap, fps, substeps: sub });
      const ms = performance.__real() - t0;
      return { url, ms, enc: RIG.lastEncodeMs || 0, st: RIG.state(), log: RIG.log.splice(0) };
    }, { t, cap, fps: FPS, sub: SUB });
    if (r.log.length) log.notes.push(...r.log);
    if (cap && r.url) {
      fs.writeFileSync(path.join(dir, `f${pad(f + 1)}.png`), Buffer.from(r.url.slice(r.url.indexOf(',') + 1), 'base64'));
      const wall = Date.now() - ts;
      log.frames.push({ f: f + 1, t: +t.toFixed(3), pageMs: Math.round(r.ms), encMs: Math.round(r.enc), wallMs: wall, st: r.st });
      console.error(`[${shot.id}] f${pad(f + 1)} t=${t.toFixed(2)} ${wall} ms  hero=${r.st.hero ? `${r.st.hero.x},${r.st.hero.z} v${r.st.hero.sp}` : '-'} cam=${r.st.cam} veh=${r.st.veh} peds=${r.st.peds}`);
    }
  }
  const capt = log.frames.filter((x) => x.wallMs);
  log.totalMs = Date.now() - T0;
  log.avgCaptureMs = capt.length ? Math.round(capt.reduce((s, x) => s + x.wallMs, 0) / capt.length) : null;
  log.simOnlyAvgMs = null;
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(logFile, 'utf8')); } catch (e) {}
  if (prev.frames && !FORCE) { const seen = new Set(log.frames.map((x) => x.f)); log.frames = [...prev.frames.filter((x) => !seen.has(x.f)), ...log.frames].sort((a, b) => a.f - b.f); }
  fs.writeFileSync(logFile, JSON.stringify(log, null, 1));
  await ctx.close();
  console.error(`[${shot.id}] done: ${capt.length} frames, avg ${log.avgCaptureMs} ms/frame, total ${(log.totalMs / 1000).toFixed(1)} s, errors ${errors.length}`);
  if (errors.length) console.error(`[${shot.id}] errors:`, [...new Set(errors)].slice(0, 5).join(' | '));
  if (log.notes.length) console.error(`[${shot.id}] notes:`, log.notes.slice(0, 12).join(' | '));
  return { id: shot.id, frames: capt.length, avgMs: log.avgCaptureMs, bootMs: log.bootMs, warmMs: log.warmMs, totalMs: log.totalMs, errors: errors.length };
}

const summary = [];
for (const shot of shots) {
  let res = null;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    try { res = await captureShot(shot); }
    catch (e) {
      console.error(`[${shot.id}] attempt ${attempt + 1} failed: ${e.message}`);
      try { await browser?.close(); } catch (_) {}
      browser = null;
      if (attempt === 0) { console.error('waiting 30 s before retry (resumes from the last written frame)'); await sleep(30000); }
      else res = { id: shot.id, failed: e.message };
    }
  }
  summary.push(res);
}
const runLog = path.join(OUT, `run-${Date.now()}.json`);
fs.writeFileSync(runLog, JSON.stringify({ args, size: [VW, VH], fps: FPS, every: EVERY, summary }, null, 1));
console.log(JSON.stringify({ out: OUT, summary }, null, 1));
try { await browser?.close(); } catch (e) {}
server.close();
