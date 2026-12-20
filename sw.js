/* NeuroDeck service worker (волна 3, 2026-09-28):
   — precache app-shell: холодный старт офлайн и при флапающем pages.github.io;
   — network-first для навигации (свежий index.html при сети), cache-first для версионированной статики (?v=);
   — PWA-исключение из 7-дневной ITP-чистки Safari при установке на «экран Домой».
   При новом деплое: бампни ?v= в index.html И VERSION ниже — старый кэш удалится в activate. */
'use strict';

const CACHE_PREFIX = 'nd-shell-';
const VERSION = 'nd-shell-v265';
const ART_CACHE = 'nd-art-v1';
const VERSION_PIN = VERSION.startsWith(CACHE_PREFIX + 'v') ? VERSION.slice(CACHE_PREFIX.length + 1) : null;
const PREV_VERSION_PIN = Number(VERSION_PIN) > 1 ? String(Number(VERSION_PIN) - 1) : null;
const PREV_VERSION = PREV_VERSION_PIN ? CACHE_PREFIX + 'v' + PREV_VERSION_PIN : null;
const SHELL = [
  './',
  'index.html',
  'css/style.css?v=265',
  'css/hero-figure.css?v=265',
  'css/ai-oracle.css?v=265',
  'css/campaign3.css?v=265',
  'css/c3-battle.css?v=265',
  'fonts/fonts.css?v=265',
  'fonts/cinzel-var.woff2',
  'fonts/Philosopher-400-cyrillic.woff2',
  'fonts/Philosopher-400-latin.woff2',
  'fonts/Philosopher-700-cyrillic.woff2',
  'fonts/Philosopher-700-latin.woff2',
  'fonts/Alegreya-cyrillic.woff2',
  'fonts/Alegreya-latin.woff2',
  'fonts/Alegreya-italic-cyrillic.woff2',
  'fonts/Alegreya-italic-latin.woff2',
  'js/perf.js?v=265',
  'js/perf-compat.js?v=265',
  'js/event-bus.js?v=265',
  'js/audio.js?v=265',
  'js/telemetry.js?v=265',
  'js/bosses-data.js?v=265',
  'js/schedule.js?v=265',
  'js/state-guards.js?v=265',
  'js/sync-merge.js?v=265',
  'js/smart-habits.js?v=265',
  'js/vps-sync.js?v=265',
  'js/storage.js?v=265',
  'js/art.js?v=265',
  'js/armory.js?v=265',
  'js/icons.js?v=265',
  'img/armory/hero.webp',
  'img/armory/hall.webp',
  'img/armory/royal.webp',
  'js/campaign3/c3-loader.js?v=265',
  'js/campaign3/c3-data.js?v=265',
  'js/campaign3/c3-model.js?v=265',
  'js/campaign3/c3-battle.js?v=265',
  'js/campaign3/c3-runtime.js?v=265',
  'js/social.js?v=265',
  'js/i18n.js?v=265',
  'js/aaa-horizon2.js?v=265',
  'js/aaa-horizon3.js?v=265',
  'js/ui/c3-battle-ui.js?v=265',
  'js/ui/campaign3.js?v=265',
  'js/ai-oracle.js?v=265',
  'js/native-bridge.js?v=265',
  'config/c3-world.v1.json',
  'config/c3-events.v1.json',
  'config/c3-dm-lore.v1.json',
  'config/social-front.v1.json',
  'js/app.js?v=265',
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
    let tgTimer = null;
    try {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      if (ctrl) tgTimer = setTimeout(() => ctrl.abort(), NAV_TIMEOUT_MS);
      await cache.add(ctrl ? new Request(TG_SDK, { signal: ctrl.signal }) : TG_SDK);
    } catch (err) {} finally {
      if (tgTimer) clearTimeout(tgTimer);
    } // SDK Telegram — для офлайн-перезапуска в клиенте TG (с таймаутом 4с)
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    // держим N-1 shell-кэш для открытых вкладок с ленивой догрузкой c3-loader.js; старее N-1 сносим; nd-art-v1 не трогаем
    await Promise.all(
      names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== VERSION && n !== PREV_VERSION).map((n) => caches.delete(n))
    );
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
    // обновит кэш VERSION только если пин ?v= совпадает (исключаем version-skew отравление кэша)
    let navTimer = null;
    const clearNavTimer = () => { if (navTimer !== null) { clearTimeout(navTimer); navTimer = null; } };
    const net = fetch(req).then((res) => {
      clearNavTimer();
      if (res && res.ok) { // 404/5xx «флапающего» хостинга не должен стать закэшированной оболочкой
        if (typeof res.text === 'function') {
          const checkCopy = res.clone();
          const putCopy = res.clone();
          checkCopy.text().then((html) => {
            if (!VERSION_PIN || html.includes('?v=' + VERSION_PIN)) {
              return caches.open(VERSION).then((c) => c.put('index.html', putCopy));
            }
          }).catch(() => {});
        } else {
          const m = typeof res.body === 'string' && res.body.match(/\?v=(\d+)/);
          if (!m || !VERSION_PIN || m[1] === VERSION_PIN) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put('index.html', copy)).catch(() => {});
          }
        }
      }
      return res;
    }, (err) => {
      clearNavTimer();
      throw err;
    });
    net.catch(() => {}); // отложенный отказ после таймаута не должен быть unhandled rejection
    const timed = new Promise((_, reject) => { navTimer = setTimeout(() => { navTimer = null; reject(new Error('nav timeout')); }, NAV_TIMEOUT_MS); });
    const fromCache = () => caches.match('index.html', { cacheName: VERSION }).then((r) => r || caches.match('./', { cacheName: VERSION }));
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
        return caches.match(req, { cacheName: VERSION }).then((hit) => hit || res);
      }).catch(() => caches.match(req, { cacheName: VERSION }).then((hit) => hit || Response.error()))
    );
    return;
  }

  // ленивый content-hashed арт (assets/art/* кроме manifest.json) — отдельный кэш, не стирается при бампе пина
  if (url.origin === location.origin && /\/assets\/art\//.test(url.pathname)) {
    e.respondWith(
      caches.match(req, { cacheName: ART_CACHE }).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type !== 'opaque') {
            const copy = res.clone();
            caches.open(ART_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => Response.error());
      })
    );
    return;
  }

  // статика (в т.ч. версионированная ?v=) — cache-first из VERSION (с фоллбэком в N-1 для открытых вкладок)
  const matchStatic = () => caches.match(req, { cacheName: VERSION }).then((hit) => {
    if (hit) return hit;
    if (PREV_VERSION && url.searchParams.get('v') === PREV_VERSION_PIN) {
      return caches.match(req, { cacheName: PREV_VERSION });
    }
    return undefined;
  });
  e.respondWith(
    matchStatic().then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type !== 'opaque') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => Response.error()); // не index.html: подмена MIME ломала бы разбор CSS/JS (аудит R2 L12)
    })
  );
});
