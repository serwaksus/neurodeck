'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const EventEmitter = require('node:events');

const ROOT = path.join(__dirname, '..');

function verTuple(v) {
    return String(v || '').split('.').map((n) => parseInt(n, 10) || 0);
}
function ge(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const x = a[i] || 0;
        const y = b[i] || 0;
        if (x !== y) return x > y;
    }
    return true;
}

test('W25.1 sw.js: HTTP 5xx/404 on config/*.json & assets/art/manifest.json falls back to cache', async () => {
    const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const listeners = {};
    const cacheStore = new Map();
    let nextFetchResult = null;
    const putCalls = [];

    const mockCache = {
        put: async (req, res) => {
            const key = typeof req === 'string' ? req : req.url;
            putCalls.push(key);
            cacheStore.set(key, res);
        },
        add: async () => {}
    };

    const sandbox = {
        self: {
            addEventListener: (ev, fn) => { listeners[ev] = fn; },
            skipWaiting: () => {},
            clients: { claim: async () => {} }
        },
        location: { origin: 'https://serwaksus.github.io' },
        URL,
        Request: function Request(u) { this.url = u; },
        Response: { error: () => ({ ok: false, status: 0, type: 'error' }) },
        caches: {
            open: async () => mockCache,
            match: async (req) => cacheStore.get(typeof req === 'string' ? req : req.url),
            keys: async () => [],
            delete: async () => true
        },
        fetch: async () => {
            if (nextFetchResult instanceof Error) throw nextFetchResult;
            return nextFetchResult;
        },
        setTimeout,
        clearTimeout,
        console
    };
    vm.runInNewContext(swCode, sandbox);
    assert.equal(typeof listeners.fetch, 'function', 'fetch listener registered');

    const dispatchFetch = (url) => {
        let promised = null;
        listeners.fetch({
            request: { method: 'GET', mode: 'cors', url },
            respondWith: (p) => { promised = p; }
        });
        assert.ok(promised, 'respondWith invoked for ' + url);
        return promised;
    };

    // 1. Cached config hit served when network returns 503
    const cfgUrl = 'https://serwaksus.github.io/neurodeck/config/c3-world.v1.json';
    const cachedResp = { ok: true, status: 200, body: 'cached-world' };
    cacheStore.set(cfgUrl, cachedResp);
    nextFetchResult = { ok: false, status: 503, clone: () => ({ ok: false, status: 503 }) };
    const r503 = await dispatchFetch(cfgUrl);
    assert.equal(r503, cachedResp, '503 falls back to cached config');
    assert.equal(putCalls.length, 0, '503 response is never cached');

    // 2. Uncached manifest 404 returns the 404 response gracefully without caching
    const manUrl = 'https://serwaksus.github.io/neurodeck/assets/art/manifest.json';
    const resp404 = { ok: false, status: 404, clone: () => ({ ok: false, status: 404 }) };
    nextFetchResult = resp404;
    const r404 = await dispatchFetch(manUrl);
    assert.equal(r404, resp404, '404 without cache hit returns original 404 response');
    assert.equal(putCalls.length, 0, '404 response is never cached');

    // 3. Fresh 200 caches clone and returns network response
    const freshResp = { ok: true, status: 200, body: 'fresh', clone: () => ({ ok: true, status: 200, body: 'fresh-clone' }) };
    nextFetchResult = freshResp;
    const r200 = await dispatchFetch(manUrl);
    assert.equal(r200, freshResp, '200 returns fresh response');
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(putCalls, [manUrl], '200 response cloned into cache');
});

test('W25.2 js/art.js: own-property lookup blocks Object.prototype keys in art(), art.has(), art.meta()', () => {
    const artPath = path.join(ROOT, 'js', 'art.js');
    delete require.cache[require.resolve(artPath)];
    const art = require(artPath);
    assert.equal(art.setManifest({ items: { 'bg-deck': { file: 'bg-deck.webp', hash: 'h42' } } }), true);

    assert.equal(art('bg-deck'), 'assets/art/bg-deck.webp?h=h42');
    assert.equal(art.has('bg-deck'), true);
    assert.equal(art.meta('bg-deck').file, 'bg-deck.webp');

    for (const protoKey of ['toString', 'valueOf', 'constructor', 'hasOwnProperty', '__proto__']) {
        assert.equal(art(protoKey), '', 'art(' + protoKey + ') returns empty string');
        assert.equal(art.has(protoKey), false, 'art.has(' + protoKey + ') returns false');
        assert.equal(art.meta(protoKey), null, 'art.meta(' + protoKey + ') returns null (not Function)');
    }
});

test('W25.3 js/storage.js: deepRecovery timeout & cloud base sync, shareLinkNative !trad, importFromHash validation', async () => {
    const storageSrc = fs.readFileSync(path.join(ROOT, 'js', 'storage.js'), 'utf8');

    const extractFn = (name) => {
        const start = storageSrc.indexOf('function ' + name + '(');
        assert.ok(start !== -1, 'found ' + name);
        let depth = 0;
        let inBody = false;
        for (let i = start; i < storageSrc.length; i++) {
            const ch = storageSrc[i];
            if (ch === '{') { depth++; inBody = true; }
            else if (ch === '}') {
                depth--;
                if (inBody && depth === 0) return storageSrc.slice(start, i + 1);
            }
        }
        throw new Error('unterminated ' + name);
    };

    const deepFnSrc = extractFn('deepRecovery') + '\n' + extractFn('finishDeepRecovery');
    const shareFnSrc = extractFn('shareLinkNative');
    const importFnSrc = extractFn('importFromHash');

    // 1. Hanging cs.getItem resolves via timeout and restores local backup without stalling
    let confirmCalls = [];
    let timers = [];
    const lsMap = {
        neurodeck_backup: JSON.stringify({ forged: [{ id: 1, name: 'Run' }], savedAt: 1000 })
    };
    const sb1 = {
        localStorage: { getItem: (k) => lsMap[k] || null },
        loadFromIDB: (cb) => cb(null),
        getCloudStorage: () => ({ getItem: () => { /* intentionally never calls back */ } }),
        CLOUD_META_KEY: 'nd_meta',
        loadCloudChunks: () => {},
        dungeonConfirm: (title, html) => { confirmCalls.push({ title, html }); return Promise.resolve(false); },
        showToast: () => {},
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout: () => {}
    };
    vm.runInNewContext(deepFnSrc + '\ndeepRecovery();', sb1);
    assert.equal(timers.length, 1, 'timeout scheduled for hanging cloud getItem');
    assert.equal(timers[0].ms, 8000, '8s cloud meta timeout');
    timers[0].fn();
    assert.equal(confirmCalls.length, 1, 'timeout triggered finishDeepRecovery');

    // 2. Cloud recovery sets ndCloudBaseSet(meta) BEFORE saveGameState()
    const order = [];
    const cloudMeta = { id: 'cloud-v9', t: 5000, n: 1 };
    const sb2 = {
        localStorage: { getItem: () => null },
        loadFromIDB: (cb) => cb(null),
        getCloudStorage: () => ({ getItem: (_k, cb) => cb(null, JSON.stringify(cloudMeta)) }),
        CLOUD_META_KEY: 'nd_meta',
        loadCloudChunks: (meta, cb) => cb(null, { forged: [{ id: 1 }, { id: 2 }] }),
        dungeonConfirm: () => Promise.resolve(true),
        ndSnapshotBeforeImport: () => order.push('snap'),
        applySyncData: () => { order.push('apply'); return true; },
        ndCloudBaseSet: (m) => order.push('base:' + m.id),
        saveGameState: () => order.push('save'),
        showToast: () => order.push('toast'),
        spiritSay: () => {},
        screenShake: () => {},
        setTimeout,
        clearTimeout
    };
    vm.runInNewContext(deepFnSrc + '\ndeepRecovery();', sb2);
    await new Promise((r) => setTimeout(r, 15));
    assert.deepEqual(order, ['snap', 'apply', 'base:cloud-v9', 'save', 'toast'], 'cloud base synced before saveGameState');

    // 3. shareLinkNative ignores trad:true cards when computing best streak
    let sharedPayload = null;
    const sb3 = {
        window: {
            NDC3: { getState: () => ({ mp: 2 }) },
            NeuroDeckC3Model: { lairsLeft: () => 3 }
        },
        NDC3: { getState: () => ({ mp: 2 }) },
        FORGED: [
            { id: 1, streak: 99, trad: true },
            { id: 2, streak: 12, trad: false }
        ],
        HERO: { level: 5 },
        generateShareLink: () => 'https://example.test/#abc',
        navigator: { share: (p) => { sharedPayload = p; return Promise.resolve(); } },
        copyShareLink: () => {}
    };
    vm.runInNewContext(shareFnSrc + '\nshareLinkNative();', sb3);
    assert.ok(sharedPayload && sharedPayload.text.includes('стрик 12 дн.'), 'tradition streak excluded from share summary');
    assert.ok(!sharedPayload.text.includes('99'), 'tradition 99 streak not leaked');

    // 4. importFromHash rejects null / array JSON cleanly
    let confirmTriggered = 0;
    for (const badJson of ['null', '[1,2,3]', '42', '"str"']) {
        const enc = Buffer.from(badJson, 'utf8').toString('base64');
        const sb4 = {
            window: { location: { hash: '#' + enc } },
            atob: (s) => Buffer.from(s, 'base64').toString('binary'),
            decodeURIComponent,
            escape: (s) => s,
            dungeonConfirm: () => { confirmTriggered++; return Promise.resolve(false); }
        };
        vm.runInNewContext(importFnSrc + '\nimportFromHash();', sb4);
        assert.equal(sb4.window.location.hash, '', 'hash cleared for invalid payload ' + badJson);
    }
    assert.equal(confirmTriggered, 0, 'invalid non-object hash never opens confirm modal');
});

test('W25.4 service/nd-ai-proxy/server.cjs: beacon dir 0700, deterministic TG auth clock, readBody abort, httpsPostJson cleanup', async () => {
    const srv = require(path.join(ROOT, 'service', 'nd-ai-proxy', 'server.cjs'));
    const srvSrc = fs.readFileSync(path.join(ROOT, 'service', 'nd-ai-proxy', 'server.cjs'), 'utf8');

    assert.equal(typeof srv.httpsPostJson, 'function', 'httpsPostJson exported');
    assert.match(srvSrc, /res\.on\('error'/, 'httpsPostJson handles res error');
    assert.match(srvSrc, /res\.on\('aborted'/, 'httpsPostJson handles res aborted');
    assert.match(srvSrc, /socket\.destroy\(\)/, 'httpsPostJson destroys SOCKS5 socket on cleanup');

    const botToken = '123456:TEST_BOT_TOKEN_WAVE25';
    const makeTgInit = (userId, authDateSec) => {
        const params = new URLSearchParams();
        params.set('auth_date', String(authDateSec));
        params.set('user', JSON.stringify({ id: userId }));
        const pairs = [];
        for (const [k, v] of params.entries()) pairs.push(k + '=' + v);
        pairs.sort();
        const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
        const hash = crypto.createHmac('sha256', secret).update(pairs.join('\n')).digest('hex');
        params.set('hash', hash);
        return params.toString();
    };

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w25-'));
    const beaconFile = path.join(tmpRoot, 'beacons', 'beacons.json');
    let fakeNowMs = 1700000000000;

    try {
        const handler = srv.createHandler({
            botToken,
            allowedTgIds: ['424242'],
            nativeOpen: false,
            beaconFile,
            nowFn: () => fakeNowMs
        });

        const runReq = (method, url, headers, bodyStr, abortEarly) => new Promise((resolve) => {
            const req = new EventEmitter();
            req.method = method;
            req.url = url;
            req.headers = Object.assign({}, headers || {});
            req.socket = { remoteAddress: '127.0.0.1' };
            req.resume = () => {};
            const res = {
                statusCode: 200,
                headers: {},
                setHeader: (k, v) => { res.headers[k.toLowerCase()] = v; },
                end: (chunk) => resolve({ status: res.statusCode, body: chunk ? JSON.parse(chunk) : null })
            };
            handler(req, res);
            process.nextTick(() => {
                if (abortEarly) {
                    req.emit('data', Buffer.from('{"role":"pi'));
                    req.emit('close');
                } else {
                    if (bodyStr) req.emit('data', Buffer.from(bodyStr, 'utf8'));
                    req.emit('end');
                }
            });
        });

        // 1. authenticate() uses cfg.nowFn (valid at auth_date + 60s, rejected when fakeNow advances +48h)
        const initData = makeTgInit(424242, Math.floor(fakeNowMs / 1000) - 60);
        const rOk = await runReq('POST', '/v1/oracle', { 'x-tg-init-data': initData }, JSON.stringify({ role: 'ping' }));
        assert.equal(rOk.status, 200, 'TG auth succeeds under simulated clock');
        assert.equal(rOk.body.auth, 'telegram');

        // 2. Beacon persistence creates parent dir with 0700 permissions
        const rBeacon = await runReq('POST', '/v1/beacon', { 'x-tg-init-data': initData }, JSON.stringify({ lines: ['Run 5km'], day: '2026-12-17' }));
        assert.equal(rBeacon.status, 200);
        if (process.platform !== 'win32') {
            const dirMode = fs.statSync(path.dirname(beaconFile)).mode & 0o777;
            assert.equal(dirMode, 0o700, 'beacon dir created with 0700 mode');
        }

        // 3. Aborted client stream settles readBody cleanly (400 invalid_json instead of hanging)
        const rAbort = await runReq('POST', '/v1/oracle', { 'x-tg-init-data': initData }, '', true);
        assert.equal(rAbort.status, 400, 'aborted body settles cleanly with 400');

        // 4. Advance simulated clock by 48h → authenticate rejects expired TG initData
        fakeNowMs += 48 * 3600 * 1000;
        const rExp = await runReq('POST', '/v1/oracle', { 'x-tg-init-data': initData }, JSON.stringify({ role: 'ping' }));
        assert.equal(rExp.status, 401, 'expired TG auth rejected using cfg.nowFn');
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
});

test('W25.5 CI actions/cache@v5, version >= 3.38.0 & SW pin >= 232 contracts', () => {
    const ciYml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    const andYml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'android.yml'), 'utf8');
    assert.ok(!ciYml.includes('actions/cache@v4'), 'ci.yml has no Node 20 actions/cache@v4');
    assert.ok(!andYml.includes('actions/cache@v4'), 'android.yml has no Node 20 actions/cache@v4');
    assert.match(ciYml, /actions\/cache@v[56]/, 'ci.yml uses actions/cache@v5+');
    assert.match(andYml, /actions\/cache@v[56]/, 'android.yml uses actions/cache@v5+');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const bridgeJs = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const cargoVer = (cargoToml.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
    const bridgeVer = (bridgeJs.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
    assert.equal(tauriConf.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
    assert.equal(tauriConf.version, bridgeVer, 'tauri.conf.json matches native-bridge.js fallback');
    assert.ok(ge(verTuple(tauriConf.version), [3, 38, 0]), 'version >= 3.38.0');

    const swPin = Number((swJs.match(/const VERSION = 'nd-shell-v(\d+)';/) || [])[1]);
    assert.ok(swPin >= 232, 'SW shell pin >= 232');
    assert.ok(indexHtml.includes('js/app.js?v=' + swPin), 'index.html app.js pin matches sw.js');
});
