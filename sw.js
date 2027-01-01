// Service worker de Sol Rojo: permite instalar el juego y jugarlo sin conexión
// después de la primera carga.
// - Archivos propios: primero red (para recibir actualizaciones), y caché si no hay conexión.
// - three.js (URL con versión fija) y fuentes: primero caché.
// Sube CACHE_VERSION cuando cambie la lista de archivos.
const CACHE_VERSION = 'sol-rojo-v14';
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';

const APP_SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'js/main.js', 'js/net.js', 'js/vendor/peerjs.min.js', 'js/averia.js', 'js/surtidor.js', 'js/senales.js', 'js/util.js', 'js/input.js', 'js/world.js', 'js/camera.js', 'js/player.js',
  'js/vehicles.js', 'js/npcs.js', 'js/police.js', 'js/combat.js', 'js/missions.js',
  'js/hud.js', 'js/audio.js',
  // v2
  'js/layout.js', 'js/carmodels.js', 'js/gfx.js', 'js/aircraft.js', 'js/boats.js', 'js/physics.js', 'js/interiors.js', 'js/club.js', 'js/shopfronts.js', 'js/story2.js', 'js/trama.js', 'js/campaign.js', 'js/vecinos.js', 'js/vida.js', 'js/quality.js', 'js/gps.js', 'js/clubfx.js', 'js/story4.js', 'js/story5.js', 'js/ruta.js', 'js/isla.js', 'js/campo.js', 'js/engines.js', 'js/tuning.js', 'js/workshop.js', 'js/version.js', 'js/intro.js',
];
const CDN_FILES = [
  'build/three.module.js',
  'examples/jsm/utils/BufferGeometryUtils.js',
  'examples/jsm/postprocessing/EffectComposer.js',
  'examples/jsm/postprocessing/RenderPass.js',
  'examples/jsm/postprocessing/UnrealBloomPass.js',
  'examples/jsm/postprocessing/OutputPass.js',
].map((p) => THREE_CDN + p);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(APP_SHELL);
    // the CDN is optional at install time: it is also cached on first use
    await Promise.all(CDN_FILES.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE_VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

const isCacheFirst = (url) =>
  url.href.startsWith(THREE_CDN) ||
  url.hostname === 'fonts.googleapis.com' ||
  url.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isCacheFirst(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') {
          const shell = await cache.match('index.html');
          if (shell) return shell;
        }
        throw e;
      }
    })());
  }
});
