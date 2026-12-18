/* NeuroDeck service worker (волна 3, 2026-09-28):
   — precache app-shell: холодный старт офлайн и при флапающем pages.github.io;
   — network-first для навигации (свежий index.html при сети), cache-first для версионированной статики (?v=);
   — PWA-исключение из 7-дневной ITP-чистки Safari при установке на «экран Домой».
   При новом деплое: бампни ?v= в index.html И VERSION ниже — старый кэш удалится в activate. */
'use strict';

const CACHE_PREFIX = 'nd-shell-';
const VERSION = 'nd-shell-v259';
const SHELL = [
  './',
  'index.html',
  'css/style.css?v=259',
  'css/hero-figure.css?v=259',
  'css/ai-oracle.css?v=259',
  'css/campaign3.css?v=259',
  'css/c3-battle.css?v=259',
  'fonts/fonts.css?v=259',
  'fonts/cinzel-var.woff2',
  'fonts/Philosopher-400-cyrillic.woff2',
  'fonts/Philosopher-400-latin.woff2',
  'fonts/Philosopher-700-cyrillic.woff2',
  'fonts/Philosopher-700-latin.woff2',
  'fonts/Alegreya-cyrillic.woff2',
  'fonts/Alegreya-latin.woff2',
  'fonts/Alegreya-italic-cyrillic.woff2',
  'fonts/Alegreya-italic-latin.woff2',
  'js/perf.js?v=259',
  'js/perf-compat.js?v=259',
  'js/event-bus.js?v=259',
  'js/audio.js?v=259',
  'js/telemetry.js?v=259',
  'js/bosses-data.js?v=259',
  'js/schedule.js?v=259',
  'js/state-guards.js?v=259',
  'js/sync-merge.js?v=259',
  'js/smart-habits.js?v=259',
  'js/vps-sync.js?v=259',
  'js/storage.js?v=259',
  'js/art.js?v=259',
  'js/armory.js?v=259',
  'js/icons.js?v=259',
  'img/armory/hero.webp',
  'img/armory/hall.webp',
  'img/armory/royal.webp',
  'js/campaign3/c3-loader.js?v=259',
  'js/campaign3/c3-data.js?v=259',
  'js/campaign3/c3-model.js?v=259',
  'js/campaign3/c3-battle.js?v=259',
  'js/campaign3/c3-runtime.js?v=259',
  'js/social.js?v=259',
  'js/i18n.js?v=259',
  'js/aaa-horizon2.js?v=259',
  'js/ui/c3-battle-ui.js?v=259',
  'js/ui/campaign3.js?v=259',
  'js/ai-oracle.js?v=259',
  'js/native-bridge.js?v=259',
  'config/c3-world.v1.json',
  'config/c3-events.v1.json',
  'config/c3-dm-lore.v1.json',
  'config/social-front.v1.json',
  'js/app.js?v=259',
  'manifest.json',
  'img/fog.webp',
  'img/icon-192.png',
  'img/icon-512.png'
];
const TG_SDK = 'https://telegram.org/js/telegram-web-app.js';
const NAV_TIMEOUT_MS = 4000;

const isCriticalShell = (url) => url === './' || url === 'index.html' || url === 'config/c3-world.v1.json' || /^(?:js|css)\//.test(url);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const criticalMisses = [];
    // критический shell (HTML/CSS/JS) обязателен: без app.js или модулей нельзя активироваться и сносить рабочий старый кэш (аудит 2026-12-07 P1);
    // шрифты/иконки/конфиги — best-effort (приложение работает офлайн и без них)
    await Promise.all(SHELL.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
        console.warn('[sw] precache miss:', url, String(err));
        if (isCriticalShell(url)) criticalMisses.push(url);
      })
    ));
    if (criticalMisses.length > 0) {
      await caches.delete(VERSION).catch(() => {});
      throw new Error('[sw] critical precache failed: ' + criticalMisses.join(', '));
    }
    try { await cache.add(TG_SDK); } catch (err) {} // SDK Telegram — для офлайн-перезапуска в клиенте TG
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== VERSION).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    // сеть первая — новый деплой подхватывается без ручного обновления; но не дольше NAV_TIMEOUT_MS:
    // на «флапающем» github.io запрос может висеть десятки секунд — тогда отдаём кэш, а ответ сети
    // всё равно обновит кэш в фоне (аудит R2 M8)
    const net = fetch(req).then((res) => {
      if (res && res.ok) { // 404/5xx «флапающего» хостинга не должен стать закэшированной оболочкой
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put('index.html', copy)).catch(() => {});
      }
      return res;
    });
    net.catch(() => {}); // отложенный отказ после таймаута не должен быть unhandled rejection
    const timed = new Promise((_, reject) => setTimeout(() => reject(new Error('nav timeout')), NAV_TIMEOUT_MS));
    const fromCache = () => caches.match('index.html').then((r) => r || caches.match('./'));
    e.respondWith(
      Promise.race([net, timed])
        .then((res) => (res && (res.ok || res.type === 'opaqueredirect')) ? res : fromCache().then((r) => r || res)) // ошибка сервера — кэш, если он есть; редирект — как есть
        .catch(() => fromCache().then((r) => r || net))
    );
    return;
  }

  if (url.origin !== location.origin && url.href !== TG_SDK) return; // прочие кросс-домены не трогаем

  // удалённый конфиг (config/*.json) и манифест арта без ?v= — сеть первая, кэш как офлайн-фоллбэк (аудит R2 M6):
  // cache-first закрепил бы первую скачанную версию навсегда
  if (url.origin === location.origin && /\/(?:config\/[^/]+|assets\/art\/manifest)\.json$/.test(url.pathname)) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        }
        return caches.match(req).then((hit) => hit || res);
      }).catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
    return;
  }

  // статика (в т.ч. версионированная ?v=) — cache-first
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => Response.error()); // не index.html: подмена MIME ломала бы разбор CSS/JS (аудит R2 L12)
    })
  );
});
