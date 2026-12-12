// Аудит 2026-10-02 R2: M8 (навигация SW без таймаута), L12, config/*.json сеть-первая. (remote-config 2.0 удалён в Ф4.)
// SW исполняется в vm с фейковыми self/caches/fetch — поведение, а не grep по исходнику.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

// ---------- SW в песочнице ----------
function loadSw({ fetchImpl, cacheEntries = {}, addImpl, initialCaches = [], initialCacheStores = {} }) {
    const listeners = {};
    const store = new Map(Object.entries(cacheEntries));
    const namedStores = new Map();
    Object.entries(initialCacheStores).forEach(([k, entries]) => {
        namedStores.set(k, new Map(Object.entries(entries)));
    });
    const cacheNames = new Set([...initialCaches, ...namedStores.keys()]);
    let skippedWaiting = false;
    const deletedCaches = [];
    const makeCache = (name) => {
        const s = namedStores.get(name) || store;
        return {
            put: async (k, v) => { s.set(typeof k === 'string' ? k : k.url, v); },
            add: async (req) => {
                const url = typeof req === 'string' ? req : req.url;
                if (addImpl) return addImpl(url);
                s.set(url, { body: 'PRECACHE:' + url, ok: true });
            },
            match: async (k) => s.get(typeof k === 'string' ? k : k.url),
        };
    };
    const ctx = {
        self: {
            addEventListener: (t, fn) => { listeners[t] = fn; },
            location: { origin: 'https://x.test' },
            skipWaiting() { skippedWaiting = true; },
            clients: { claim() {} },
        },
        location: { origin: 'https://x.test' },
        caches: {
            open: async (name) => {
                cacheNames.add(name);
                if (namedStores.has(name)) return makeCache(name);
                return makeCache(name);
            },
            match: async (k) => store.get(typeof k === 'string' ? k : k.url),
            keys: async () => [...cacheNames],
            delete: async (name) => { deletedCaches.push(name); namedStores.delete(name); return cacheNames.delete(name); },
        },
        fetch: fetchImpl,
        Request: class { constructor(u) { this.url = u; } },
        Response: class { constructor(b) { this.body = b; this.ok = true; } clone() { return this; } static error() { const r = new this('error'); r.ok = false; r.isError = true; return r; } },
        URL, Promise, console,
        setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 15)), // 4 c таймаута → 15 мс
        clearTimeout,
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), ctx);
    return { listeners, store, namedStores, cacheNames, deletedCaches, cachesApi: ctx.caches, get skippedWaiting() { return skippedWaiting; } };
}
const fetchEvent = (req) => { let p; return { request: req, respondWith: (x) => { p = x; }, get promise() { return p; } }; };
const nav = (url) => ({ method: 'GET', mode: 'navigate', url });
const asset = (url) => ({ method: 'GET', mode: 'no-cors', url });

test('M8: навигация при «висящей» сети отвечает из кэша по таймауту', async () => {
    const sw = loadSw({ fetchImpl: () => new Promise(() => {}), cacheEntries: { 'index.html': { body: 'CACHED', ok: true } } });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    const res = await ev.promise;
    assert.equal(res.body, 'CACHED');
});

test('M8: быстрая сеть побеждает кэш и обновляет его', async () => {
    const sw = loadSw({ fetchImpl: async () => ({ body: 'FRESH', ok: true, clone() { return this; } }), cacheEntries: { 'index.html': { body: 'CACHED', ok: true } } });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'FRESH');
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(sw.store.get('index.html').body, 'FRESH');
});

test('M8: сети нет — кэш; кэша тоже нет и сеть висит — ждём сеть, а не белый экран по таймауту', async () => {
    let release;
    const hanging = new Promise((r) => { release = r; });
    const sw = loadSw({ fetchImpl: () => hanging.then(() => ({ body: 'LATE', ok: true, clone() { return this; } })) });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    setTimeout(release, 60);
    assert.equal((await ev.promise).body, 'LATE');
});

test('M8: сервер ответил 5xx/404 — отдаём кэш, ошибку в кэш не кладём', async () => {
    const sw = loadSw({ fetchImpl: async () => ({ body: 'ERR', ok: false, status: 503, clone() { return this; } }), cacheEntries: { 'index.html': { body: 'CACHED', ok: true } } });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'CACHED');
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(sw.store.get('index.html').body, 'CACHED', 'кэш не испорчен ответом об ошибке');
});

test('M8: ошибка сервера и кэша нет — отдаём ответ сервера как есть', async () => {
    const sw = loadSw({ fetchImpl: async () => ({ body: 'ERR', ok: false, status: 503, clone() { return this; } }) });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'ERR');
});

test('M8: редирект навигации (opaqueredirect) не подменяется кэшем', async () => {
    const sw = loadSw({ fetchImpl: async () => ({ body: 'REDIR', ok: false, status: 0, type: 'opaqueredirect', clone() { return this; } }), cacheEntries: { 'index.html': { body: 'CACHED', ok: true } } });
    const ev = fetchEvent(nav('https://x.test/'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'REDIR');
});

test('M6: config/*.json — сеть первая (cache-first закрепил бы первую версию навсегда), офлайн — кэш', async () => {
    let online = true;
    const sw = loadSw({ fetchImpl: async () => { if (!online) throw new Error('offline'); return { body: online === true ? 'NEW' : '', ok: true, clone() { return this; } }; }, cacheEntries: { 'https://x.test/config/c3-events.v1.json': { body: 'OLD', ok: true } } });
    let ev = fetchEvent(asset('https://x.test/config/c3-events.v1.json'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'NEW', 'при сети — свежий');
    online = false;
    ev = fetchEvent(asset('https://x.test/config/c3-events.v1.json'));
    sw.listeners.fetch(ev);
    assert.equal((await ev.promise).body, 'NEW', 'офлайн — последний закэшированный');
});

test('L12: упавший ресурс не подменяется index.html', async () => {
    const sw = loadSw({ fetchImpl: async () => { throw new Error('offline'); }, cacheEntries: { './': { body: '<html>', ok: true } } });
    const ev = fetchEvent(asset('https://x.test/css/style.css?v=1'));
    sw.listeners.fetch(ev);
    const res = await ev.promise;
    assert.equal(res.isError, true);
});

test('Аудит 2026-12-07 P1: install SW откатывается, если не скачался app.js (старый кэш цел, skipWaiting не вызван)', async () => {
    const sw = loadSw({
        initialCaches: ['nd-shell-old'],
        addImpl: async (url) => {
            if (/^js\/app\.js\?/.test(url)) throw new Error('503 app.js');
        },
    });
    let waitP;
    sw.listeners.install({ waitUntil: (p) => { waitP = p; } });
    await assert.rejects(waitP, /critical precache failed.*app\.js/);
    assert.equal(sw.skippedWaiting, false, 'без app.js SW не активируется');
    assert.ok(sw.cacheNames.has('nd-shell-old'), 'рабочий старый кэш не удалён');
    assert.equal(sw.cacheNames.size, 1, 'неполный новый кэш удалён');
    assert.ok(sw.deletedCaches.some((n) => /^nd-shell-v\d+$/.test(n)), 'битый новый кэш зачищен');
});

test('Аудит 2026-12-07 P1: промах необязательного ассета (шрифт/иконка/TG SDK) не срывает обновление SW', async () => {
    const sw = loadSw({
        initialCaches: ['nd-shell-old'],
        addImpl: async (url) => {
            if (url.startsWith('fonts/') || url === 'img/fog.webp' || url.includes('telegram.org')) throw new Error('flaky optional');
        },
    });
    let waitP;
    sw.listeners.install({ waitUntil: (p) => { waitP = p; } });
    await waitP;
    assert.equal(sw.skippedWaiting, true, 'при полном критическом shell обновление активируется');
});

test('QA 2026-12-08 P2: activate SW чистит только старые nd-shell-*, чужой кеш того же origin и его запись остаются читаемыми', async () => {
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const curVer = (swSrc.match(/VERSION = '(nd-shell-[^']+)'/) || [])[1];
    assert.ok(curVer, 'VERSION найден в sw.js');
    const sw = loadSw({
        initialCaches: ['nd-shell-v190', curVer],
        initialCacheStores: {
            'other-app-v1': { 'https://x.test/neighbor/data.json': { body: 'FOREIGN_OK', ok: true } },
        },
    });
    let waitP;
    sw.listeners.activate({ waitUntil: (p) => { waitP = p; } });
    await waitP;
    assert.equal(sw.cacheNames.has('nd-shell-v190'), false, 'старый nd-shell-* кеш удалён');
    assert.equal(sw.cacheNames.has(curVer), true, 'текущий nd-shell-* кеш сохранён');
    assert.equal(sw.cacheNames.has('other-app-v1'), true, 'посторонний кеш того же origin сохранён');
    assert.deepEqual(sw.deletedCaches, ['nd-shell-v190'], 'удалён строго старый nd-shell-*');
    const foreignCache = await sw.cachesApi.open('other-app-v1');
    const entry = await foreignCache.match('https://x.test/neighbor/data.json');
    assert.equal(entry && entry.body, 'FOREIGN_OK', 'запись из соседнего кеша осталась читаемой');
});

test('Аудит 2026-12-11: install SW откатывается, если не скачался критичный config/c3-world.v1.json', async () => {
    const sw = loadSw({
        initialCaches: ['nd-shell-old'],
        addImpl: async (url) => {
            if (url === 'config/c3-world.v1.json') throw new Error('503 c3-world');
        },
    });
    let waitP;
    sw.listeners.install({ waitUntil: (p) => { waitP = p; } });
    await assert.rejects(waitP, /critical precache failed.*c3-world\.v1\.json/);
    assert.equal(sw.skippedWaiting, false, 'без c3-world.v1.json SW не активируется');
    assert.ok(sw.cacheNames.has('nd-shell-old'), 'рабочий старый кэш сохранён');
});
