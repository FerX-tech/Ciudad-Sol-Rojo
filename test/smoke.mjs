// Smoke / play test harness.
// Usage: node test/smoke.mjs [--scenario walk|drive|shoot|night|all] [--seconds 8] [--out /tmp/dir] [--eval "js expr"]
//        [--steps N  (N fixed 50ms sim steps per rendered frame: fast-forwards game time, the test browser renders ~1-3 fps)] [--w 960 --h 540]
// Serves the game locally, maps the three.js CDN to node_modules, boots, starts
// playing, runs a scripted scenario with keyboard input, prints console errors,
// a JSON state summary and saves screenshots (PNG) you can open with the Read tool.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const scenario = args.scenario || 'all';
const seconds = +(args.seconds || 6);
const out = args.out || path.join(ROOT, 'test', 'shots');
fs.mkdirSync(out, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: +(args.w || 960), height: +(args.h || 540) } });
const errors = [];
const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error') errors.push(t);
  else if (m.type() === 'warning' && !/GPU stall|WebGL|swiftshader|Automatic fallback/i.test(t)) logs.push('warn: ' + t);
});
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, (route) => {
  const rel = route.request().url().replace(/^.*three@[^/]+\//, '');
  const f = path.join(ROOT, 'node_modules', 'three', rel);
  if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
  route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
});
await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));

const t0 = Date.now();
await page.goto(`http://localhost:${port}/?steps=${+(args.steps || 1)}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.G && document.getElementById('loading')?.classList.contains('done'), null, { timeout: 120000 })
  .catch(() => errors.push('TIMEOUT waiting for boot'));
const bootMs = Date.now() - t0;
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, '00-title.png') });

// start playing (skip title UI)
await page.evaluate(() => { try { G.audio?.unlock?.(); } catch (e) {} G.setPhase('playing'); });
await page.waitForTimeout(800);

const key = async (code, ms) => { await page.keyboard.down(code); await page.waitForTimeout(ms); await page.keyboard.up(code); };
const shot = async (name) => { await page.screenshot({ path: path.join(out, name + '.png') }); };
const state = () => page.evaluate(() => {
  const G = window.G;
  const v = (o) => o ? { x: +o.x.toFixed(1), y: +o.y.toFixed(1), z: +o.z.toFixed(1) } : null;
  return {
    phase: G.state.phase, mode: G.state.mode, money: G.state.money, hour: +G.time.hour.toFixed(2), fps: G.fps,
    player: v(G.player?.position), inVehicle: !!G.player?.vehicle, health: G.player?.health,
    vehicles: G.vehicles?.list?.length, npcs: G.npcs?.list?.length, wanted: G.police?.wanted,
    objective: G.missions?.objective, calls: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles,
    weapon: G.combat?.current,
  };
});

const scenarios = {
  async walk() {
    await shot('10-walk-start');
    await key('KeyW', 1500);
    await page.keyboard.down('ShiftLeft'); await key('KeyW', 1500); await page.keyboard.up('ShiftLeft');
    await page.mouse.move(640, 360); await key('KeyA', 600); await key('Space', 100);
    await page.waitForTimeout(400);
    await shot('11-walk-end');
  },
  async drive() {
    // teleport next to nearest car (or spawn one), enter, drive
    await page.evaluate(() => {
      const p = G.player.position;
      let v = G.vehicles?.nearest?.(p, 1e9);
      if (!v && G.vehicles?.spawn) v = G.vehicles.spawn('sports', p.x + 3, p.z, 0, {});
      if (v) { G.player.position.set(v.position.x + 2.5, 0, v.position.z); }
    });
    await key('KeyF', 120);
    await page.waitForTimeout(1200);
    await shot('20-car-enter');
    await key('KeyW', 2500);
    await page.keyboard.down('KeyW'); await key('KeyD', 700); await key('Space', 500); await page.keyboard.up('KeyW');
    await shot('21-car-drive');
    await key('KeyR', 100);
    await page.waitForTimeout(600);
    await key('KeyF', 120);
    await page.waitForTimeout(1000);
    await shot('22-car-exit');
  },
  async shoot() {
    await page.evaluate(() => { G.combat?.give?.('pistol', 60); G.combat?.give?.('smg', 200); });
    await key('Digit2', 80);
    await page.mouse.down({ button: 'right' });
    await page.waitForTimeout(300);
    for (let i = 0; i < 6; i++) { await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); await page.waitForTimeout(120); }
    await shot('30-shoot');
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => { G.police?.setWanted?.(3); });
    await page.waitForTimeout(2500);
    await shot('31-wanted');
  },
  async night() {
    await page.evaluate(() => { G.time.hour = 22; });
    await page.waitForTimeout(1500);
    await shot('40-night');
    await page.evaluate(() => { G.time.hour = 19.2; });
    await page.waitForTimeout(1000);
    await shot('41-sunset');
    await page.evaluate(() => { G.setPhase('map'); });
    await page.waitForTimeout(600);
    await shot('42-map');
    await page.evaluate(() => { G.setPhase('paused'); });
    await page.waitForTimeout(400);
    await shot('43-pause');
    await page.evaluate(() => { G.setPhase('playing'); G.time.hour = 12; });
  },
};

const results = {};
const list = scenario === 'all' ? Object.keys(scenarios) : String(scenario).split(',');
for (const s of list) {
  try { await scenarios[s](); } catch (e) { errors.push(`scenario ${s} threw: ${e.message}`); }
  results[s] = await state().catch((e) => ({ err: e.message }));
}
await page.waitForTimeout(seconds * 100);
if (args.eval) {
  try { results.eval = await page.evaluate(args.eval); } catch (e) { results.eval = 'eval error: ' + e.message; }
}
await shot('99-final');
console.log(JSON.stringify({ bootMs, results, errors: [...new Set(errors)].slice(0, 40), warnings: [...new Set(logs)].slice(0, 15), shots: out }, null, 2));
await browser.close();
server.close();
