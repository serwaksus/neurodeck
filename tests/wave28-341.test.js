'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

function loadBridge(extraGlobals) {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const lsMap = Object.create(null);
    const root = Object.assign({
        localStorage: {
            getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
            setItem: (k, v) => { lsMap[k] = String(v); },
            removeItem: (k) => { delete lsMap[k]; }
        },
        setTimeout,
        clearTimeout,
        AbortController,
        Date,
        Math,
        JSON,
        Object,
        Array,
        Number,
        String,
        Boolean,
        Error,
        Promise,
        isFinite,
        parseInt
    }, extraGlobals || {});
    root.window = root;
    root.globalThis = root;
    vm.runInNewContext(src, root);
    return { api: root.NDNative, root, lsMap };
}

test('W28.1 native-bridge: buildWidgetPayload & consumeWidgetActions honor cardHistory synced completions (true/1/done)', async () => {
    const today = '2026-12-17';
    let completedIds = [];
    let consumedOnce = false;
    const { api } = loadBridge({
        __TAURI_INTERNALS__: {
            invoke: async (cmd) => {
                if (cmd === 'consume_widget_actions') {
                    if (consumedOnce) return [];
                    consumedOnce = true;
                    return [
                        { id: 1, day: today },
                        { id: 2, day: today },
                        { id: 3, day: today }
                    ];
                }
                return null;
            }
        }
    });

    const cards = [
        { id: 1, name: 'Run', stat: 'str' },          // done via cardHistory = true (no lastCompletedAt)
        { id: 2, name: 'Read', stat: 'int', afterCardId: 1 }, // done via cardHistory = 1
        { id: 3, name: 'Meditate', stat: 'wil', afterCardId: 1 } // pending, chain ready!
    ];
    const hero = {
        dayStreak: 10,
        cardHistory: { [today]: { 1: true, 2: 1 } }
    };

    const payload = api.buildWidgetPayload(cards, hero, null, today, () => '2026-12-10', null);
    assert.equal(payload.done, 2, 'done counts both true and numeric 1 from cardHistory');
    assert.equal(payload.pending, 1, 'only card 3 remains pending');
    assert.equal(payload.items[0].id, 3, 'pending card 3 prioritized first');
    assert.ok(payload.items[0].name.startsWith('⛓ '), 'chain prefix unlocked because parent card 1 is done in cardHistory');

    api.init({
        getCards: () => cards,
        getHero: () => hero,
        getDayKey: () => today,
        completeCard: (id) => { completedIds.push(id); hero.cardHistory[today][id] = true; }
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.deepEqual(completedIds, [3], 'init resumeSync skips already-synced cards 1 & 2 and completes only card 3');
});

test('W28.2 native-bridge: getReminderConfig & saveReminderConfig preserve 21:00 default on missing/NaN hour', () => {
    const { api, lsMap } = loadBridge({});
    const plain = (o) => Object.assign({}, o);
    lsMap.nd_native_rem_v1 = JSON.stringify({ enabled: true });
    assert.deepEqual(plain(api.getReminderConfig()), { enabled: true, hour: 21, min: 0 }, 'missing hour defaults to 21, not 00:00');

    lsMap.nd_native_rem_v1 = JSON.stringify({ enabled: true, hour: 0, min: 30 });
    assert.deepEqual(plain(api.getReminderConfig()), { enabled: true, hour: 0, min: 30 }, 'explicit 00:30 still honored');

    lsMap.nd_native_rem_v1 = 'null';
    assert.deepEqual(plain(api.getReminderConfig()), { enabled: true, hour: 21, min: 0 }, 'null JSON returns default');

    assert.deepEqual(plain(api.saveReminderConfig({ enabled: true, hour: 'bad', min: 'bad' })), { enabled: true, hour: 21, min: 0 });
});

test('W28.3 native-bridge: checkAppUpdate aborts hanging GitHub API fetch via AbortController & renders !r.ok fallback', async () => {
    let aborted = false;
    const { api } = loadBridge({
        __TAURI_INTERNALS__: {
            invoke: async (cmd) => (cmd === 'get_native_info' ? { version: '3.41.0' } : null)
        },
        setTimeout: (fn) => setTimeout(fn, 25),
        fetch: (_u, opts) => new Promise((_res, rej) => {
            opts.signal.addEventListener('abort', () => {
                aborted = true;
                rej(new Error('aborted'));
            });
        })
    });
    const res1 = await api.checkAppUpdate(true);
    assert.equal(res1, null, 'aborted fetch resolves cleanly to null');
    assert.equal(aborted, true, 'AbortController timed out hanging update fetch');

    let statusText = '';
    const { api: api2 } = loadBridge({
        __TAURI_INTERNALS__: {
            invoke: async (cmd) => (cmd === 'get_native_info' ? { version: '3.41.0' } : null)
        },
        document: {
            getElementById: (id) => (id === 'nativeApkUpdateStatus' ? {
                set textContent(v) { statusText = v; },
                get textContent() { return statusText; }
            } : null)
        },
        fetch: async () => ({ ok: false, status: 503 })
    });
    const res2 = await api2.checkAppUpdate(true);
    assert.equal(res2.hasUpdate, false);
    assert.ok(statusText.includes('3.41.0'), '!r.ok fallback updates UI status element');
});

test('W28.4 native-bridge: init() binds listeners once & concurrent focus+visibilitychange deduplicates resumeSync', async () => {
    const winListeners = Object.create(null);
    const docListeners = Object.create(null);
    let consumeCalls = 0;
    let resolveConsume = null;

    const { api } = loadBridge({
        __TAURI_INTERNALS__: {
            invoke: (cmd) => {
                if (cmd === 'consume_widget_actions') {
                    consumeCalls++;
                    return new Promise((r) => { resolveConsume = () => r([]); });
                }
                return Promise.resolve(null);
            }
        },
        addEventListener: (ev, fn) => { (winListeners[ev] = winListeners[ev] || []).push(fn); },
        document: {
            hidden: false,
            getElementById: () => null,
            addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); }
        }
    });

    const hooks = { getCards: () => [], getHero: () => ({}), getDayKey: () => '2026-12-17', completeCard: () => {} };
    api.init(hooks);
    api.init(hooks); // second init must NOT duplicate listeners

    assert.equal((winListeners['nd-android-back'] || []).length, 1, 'nd-android-back bound once');
    assert.equal((winListeners.focus || []).length, 1, 'focus bound once');
    assert.equal((docListeners.visibilitychange || []).length, 1, 'visibilitychange bound once');
    assert.equal(consumeCalls, 1, 'second init deduplicated against in-flight resumeSync');

    // Fire focus + visibilitychange back-to-back while resumeSync is still in-flight
    winListeners.focus[0]();
    docListeners.visibilitychange[0]();
    assert.equal(consumeCalls, 1, 'concurrent focus + visibilitychange share in-flight resumeSync');

    resolveConsume();
    await new Promise((r) => setTimeout(r, 15));

    // After completion, next focus triggers a fresh sync
    winListeners.focus[0]();
    assert.equal(consumeCalls, 2, 'subsequent focus after settlement runs fresh sync');
    resolveConsume();
});

test('W28.5 Version >= 3.41.0 & SW pin >= 235 contracts', () => {
    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const bridgeJs = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const cargoVer = (cargoToml.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
    const bridgeVer = (bridgeJs.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
    assert.equal(tauriConf.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
    assert.equal(tauriConf.version, bridgeVer, 'tauri.conf.json matches native-bridge.js fallback');
    assert.ok(ge(verTuple(tauriConf.version), [3, 41, 0]), 'version >= 3.41.0');

    const swPin = Number((swJs.match(/const VERSION = 'nd-shell-v(\d+)';/) || [])[1]);
    assert.ok(swPin >= 235, 'SW shell pin >= 235');
    assert.ok(indexHtml.includes('js/app.js?v=' + swPin), 'index.html app.js pin matches sw.js');
});
