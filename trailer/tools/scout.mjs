// Trailer location scout (read-only: never edits game files).
// node scout.mjs --dump out.json            -> world data dump
// node scout.mjs --shots spots.json --out DIR [--w 640 --h 360] [--only id1,id2]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire('/home/user/sol-rojo/test/smoke.mjs');
const { chromium } = require('playwright');
const ROOT = '/home/user/sol-rojo';
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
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
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: +(args.w || 640), height: +(args.h || 360) } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, (route) => {
  const rel = route.request().url().replace(/^.*three@[^/]+\//, '');
  const f = path.join(ROOT, 'node_modules', 'three', rel);
  if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
  route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
});
await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
const t0 = Date.now();
await page.goto(`http://localhost:${port}/?steps=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.G && document.getElementById('loading')?.classList.contains('done'), null, { timeout: 180000 });
console.error('boot', Date.now() - t0, 'ms');
await page.evaluate(() => { G.autoPause = false; try { G.audio?.unlock?.(); } catch (e) {} G.setPhase('playing'); G.time.daySpeed = 0; document.getElementById('hud').style.display = 'none'; });

if (args.dump) {
  const data = await page.evaluate(() => {
    const W = G.world, r1 = (n) => Math.round(n * 10) / 10;
    const tall = W.colliders.filter((c) => c.h > 60).map((c) => ({ cx: r1((c.minX + c.maxX) / 2), cz: r1((c.minZ + c.maxZ) / 2), w: r1(c.maxX - c.minX), d: r1(c.maxZ - c.minZ), h: r1(c.h) })).sort((a, b) => b.h - a.h).slice(0, 25);
    const props = {}; for (const p of W.props) { const k = p.k.kind; props[k] = (props[k] || 0) + 1; }
    const lampsBoulevard = W.props.filter((p) => p.k.kind === 'lamp' && p.x > 370 && p.x < 400 && p.z > -120 && p.z < 120).map((p) => [r1(p.x), r1(p.z)]);
    const lampsLib = W.props.filter((p) => p.k.kind === 'lamp' && Math.abs(p.z) < 14 && p.x > 150 && p.x < 380).map((p) => [r1(p.x), r1(p.z)]);
    const hydr = W.props.filter((p) => p.k.kind === 'hydrant' && p.x > 150 && p.x < 380 && Math.abs(p.z) < 120).slice(0, 12).map((p) => [r1(p.x), r1(p.z)]);
    const pts = { dawnCam: [480, 140], boulevard: [385, -60], pier: [520, 96], plaza: [-40, -40], deco: [300, 40], villa: [-400, 420], motel: [-440, 520], port: [150, -480], cranes: [452, -478], cinema: [311, 278], stuntA: [120, 440], stuntB: [-360, -440], park: [-80, 320], highwayN: [0, 560], highwayW: [-560, 0] };
    const info = {}; for (const [k, [x, z]] of Object.entries(pts)) info[k] = { x, z, district: W.districtName(x, z), road: W.isRoad(x, z), side: W.isSidewalk(x, z), water: W.isWater(x, z), beach: W.isBeach?.(x, z) };
    const nodes = W.nodes.map((n) => ({ id: n.id, x: n.x, z: n.z, l: n.links.length }));
    return { places: W.places, spawn: W.spawn, ramps: W.ramps, pier: W.pier, laneOffset: W.laneOffset, tall, props, lampsBoulevard, lampsLib, hydr, info, nodeCount: nodes.length, nodes,
      busStops: W.busStops?.slice(0, 10), missionsPlaces: G.missions?.places, markers: G.missions?.markers?.map((m) => ({ x: r1(m.x), z: r1(m.z), label: m.label })),
      quality: G.settings.quality, renderScale: G.renderScale };
  });
  fs.writeFileSync(args.dump, JSON.stringify(data, null, 1));
  console.error('dump written', args.dump);
}

if (args.shots) {
  const out = args.out; fs.mkdirSync(out, { recursive: true });
  let spots = JSON.parse(fs.readFileSync(args.shots, 'utf8'));
  if (args.only) { const o = String(args.only).split(','); spots = spots.filter((s) => o.includes(s.id)); }
  for (const s of spots) {
    const ts = Date.now();
    await page.evaluate((s) => {
      G.time.hour = s.hour;
      const P = G.player, tgt = s.player || [s.look[0], s.look[2]];
      if (P.vehicle) P.exitVehicle?.(true);
      P.position.set(tgt[0], 0, tgt[1]);
      P.setModelVisible?.(!s.hidePlayer);
      if (s.wanted != null) G.police.setWanted(s.wanted); else G.police.clear(true);
      if (s.car) { const v = G.vehicles.spawn(s.car.type, s.car.x, s.car.z, s.car.h || 0, { color: s.car.color, persistent: true }); v.lightsOn = true; window.__car = v; }
      const V = (a) => new G.THREE.Vector3(a[0], a[1], a[2]);
      G.cameraRig.setCinematic(V(s.cam), V(s.look), s.fov || 50, true);
      G.cameraRig.fov = s.fov || 50;
      if (s.js) { try { (new Function('s', s.js))(s); } catch (e) { console.error('spotjs ' + s.id + ': ' + e.message); } }
    }, s);
    await page.waitForTimeout(s.wait || 3500);
    await page.screenshot({ path: path.join(out, s.id + '.png'), timeout: 120000 });
    const st = await page.evaluate(() => ({ fps: G.fps, veh: G.vehicles.list.length, npc: G.npcs.list.length, hour: +G.time.hour.toFixed(2), night: +(G.world.nightFactor || 0).toFixed(2) }));
    console.error(s.id, Date.now() - ts, 'ms', JSON.stringify(st));
    await page.evaluate(() => { if (window.__car) { G.vehicles.remove(window.__car); window.__car = null; } for (const p of (window.__peds || [])) G.npcs.remove(p); window.__peds = []; if (G.missions?.boat) G.missions.boat.visible = false; });
  }
}
console.error('errors', JSON.stringify(errors.slice(0, 8)));
await browser.close(); server.close();
