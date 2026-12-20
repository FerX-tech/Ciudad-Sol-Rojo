// SOL ROJO trailer — title card renderer (Playwright, Canvas 2D only: no WebGL, cheap).
// Renders every card of titles.html as transparent PNG frames (RGBA) at 30 fps, driven only by t.
//
// node trailer/titles/render_titles.mjs [--out DIR] [--scale 1] [--cards T1,P1,LOGO_END] [--fps 30]
//        [--at 0,0.5,1]      only these frames: numbers <= 1 are fractions of the card, "s2.4" = seconds,
//                            "f12" = frame index (0-based). Writes <out>/<card>/t_<sec>.png instead of f%05d.
//        [--preview]         composite over the storyboard's in-engine ref frame of the shot under the card
//                            (+ letterbox bars before the drop) — for reviewing only, NOT for the edit
//        [--force]           re-render frames that already exist
// Output: <out>/<cardId>/f00001.png ... (f00001 = card start, i.e. trailer time = start), and
//         <out>/manifest.json with each card's trailer start/end, frame count and the text ids it covers.
// Default out: trailer/titles/frames (1920x1080).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TRAILER = path.resolve(HERE, '..');
const ROOT = path.resolve(TRAILER, '..');
const require = createRequire(path.join(ROOT, 'test', 'smoke.mjs'));
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const SCALE = +(args.scale || 1);
const FPS = +(args.fps || 30);
const OUT = path.resolve(args.out || path.join(HERE, 'frames'));
const PREVIEW = !!args.preview;
const FORCE = !!args.force;
const AT = args.at ? String(args.at).split(',').filter(Boolean) : null;
const SEL = args.cards ? String(args.cards).split(',').filter(Boolean) : null;
const META = JSON.parse(fs.readFileSync(path.join(TRAILER, 'shots.json'), 'utf8'));

// ---------------------------------------------------------------- static server for trailer/ (fonts need http)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(TRAILER, p);
  if (!f.startsWith(TRAILER) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const VW = Math.round(1920 * SCALE), VH = Math.round(1080 * SCALE);
let browser;
try {
  browser = await chromium.launch({ args: ['--disable-gpu', '--font-render-hinting=none', '--disable-lcd-text'] });
  const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // never touch the network: the page only loads local files
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${port}/titles/titles.html?scale=${SCALE}`, { waitUntil: 'load' });
  const fontState = await page.evaluate(() => window.TITLES.ready);
  if (!fontState.ok) console.warn('WARNING fonts missing, fallback used:', fontState.missing);
  else console.log('fonts: Anton / Barlow Condensed / Barlow loaded from titles/fonts');
  const cards = await page.evaluate(() => window.TITLES.list());

  // cross-check against shots.json "text"
  const byId = Object.fromEntries(META.text.map((x) => [x.id, x]));
  for (const c of cards) {
    for (const id of c.covers) {
      const m = byId[id];
      if (!m) { console.warn(`check: ${id} not in shots.json text`); continue; }
      if (id === c.id && (Math.abs(m.start - c.start) > 1e-6 || Math.abs(m.end - c.end) > 1e-6)) console.warn(`check: ${id} times differ from shots.json (${m.start}-${m.end} vs ${c.start}-${c.end})`);
    }
  }

  const todo = SEL ? cards.filter((c) => SEL.includes(c.id)) : cards;
  if (SEL && todo.length !== SEL.length) console.warn('unknown card ids in --cards:', SEL.filter((s) => !cards.some((c) => c.id === s)).join(','));
  fs.mkdirSync(OUT, { recursive: true });

  const refFor = (start) => {
    const shot = META.shots.find((s) => start >= s.start - 1e-6 && start < s.end - 1e-6);
    const ref = shot?.ref?.find((r) => fs.existsSync(path.join(TRAILER, r)));
    return { url: ref ? `/${ref}` : '#000', letterbox: !!shot?.letterbox, shot: shot?.id };
  };

  const t0 = Date.now();
  let n = 0;
  for (const c of todo) {
    const dir = path.join(OUT, c.id);
    fs.mkdirSync(dir, { recursive: true });
    if (PREVIEW) {
      const r = refFor(c.start);
      const ok = await page.evaluate(([u, lb]) => window.TITLES.preview(u, lb), [r.url, r.letterbox]);
      if (!ok) console.warn('preview background failed', r.url);
    }
    const jobs = [];
    if (AT) {
      for (const a of AT) {
        let f;
        if (a.startsWith('s')) f = Math.round(+a.slice(1) * FPS);
        else if (a.startsWith('f')) f = +a.slice(1);
        else f = Math.round(+a * (c.frames - 1));
        f = Math.max(0, Math.min(c.frames - 1, f));
        jobs.push({ f, file: path.join(dir, `t_${(f / FPS).toFixed(2)}.png`) });
      }
    } else {
      for (let f = 0; f < c.frames; f++) jobs.push({ f, file: path.join(dir, `f${String(f + 1).padStart(5, '0')}.png`) });
    }
    for (const j of jobs) {
      if (!FORCE && !AT && fs.existsSync(j.file)) continue;
      await page.evaluate(([id, t]) => window.TITLES.render(id, t), [c.id, j.f / FPS]);
      await page.screenshot({ path: j.file, omitBackground: !PREVIEW, type: 'png', clip: { x: 0, y: 0, width: VW, height: VH } });
      n++;
      // PNG colour type must be 6 (RGBA): a fully opaque frame would be saved as RGB and break image sequences
      if (!PREVIEW) { const hd = Buffer.alloc(26); const fd = fs.openSync(j.file, 'r'); fs.readSync(fd, hd, 0, 26, 0); fs.closeSync(fd);
        if (hd[25] !== 6) console.warn(`WARNING ${j.file} is not RGBA (PNG colour type ${hd[25]})`); }
    }
    console.log(`${c.id.padEnd(9)} ${String(jobs.length).padStart(4)} frame(s)  ${c.start.toFixed(1)}-${c.end.toFixed(1)} s  -> ${path.relative(process.cwd(), dir) || dir}`);
  }
  if (!AT) {
    const manifest = {
      note: 'Transparent RGBA title overlays for the SOL ROJO trailer. Frame fNNNNN.png of a card sits at trailer time start + (NNNNN-1)/fps. Overlay with straight alpha (ffmpeg overlay filter, format=auto).',
      fps: FPS, width: VW, height: VH,
      cards: cards.map((c) => ({ id: c.id, start: c.start, end: c.end, frames: c.frames, startFrame: Math.round(c.start * FPS), style: c.style, covers: c.covers, text: c.text, pattern: `${c.id}/f%05d.png` })),
      notes: [
        'LOGO_END (79.2-91.2) holds LOGO, LOGO_SUB, END1, END2 and END3 in one continuous card.',
        'LOGO_END includes: the 2-frame white flash at 79.2 (do not add another), a soft dark scrim/vignette behind the logo and the end-card text (so only a light extra darkening of the footage is needed), and its own fade-out 90.4-91.2.',
        'END3 as shown: "Instálalo en tu móvil o PC" (from the brief) plus a smaller line "Teclado y ratón · mando · pantalla táctil" (shots.json END3).',
        'Story/lower-third/subtitle cards are positioned inside the 2.39:1 letterbox picture area (bars 138 px); the punch cards are centred for the full 16:9 frame.',
      ],
    };
    fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }
  console.log(`rendered ${n} frame(s) in ${((Date.now() - t0) / 1000).toFixed(1)} s at ${VW}x${VH}${PREVIEW ? ' (preview over ref frames)' : ' (RGBA)'}`);
  if (errors.length) { console.error('page errors:\n  ' + errors.join('\n  ')); process.exitCode = 1; }
} finally {
  await browser?.close();
  server.close();
}
