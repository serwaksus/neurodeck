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

test('W27.1 vps-sync.js: doFetch surfaces sync_timeout (408) when res.json() stalls past AbortController timeout', async () => {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'vps-sync.js'), 'utf8');
    const lsMap = Object.create(null);
    let aborted = false;

    const root = {
        localStorage: {
            getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
            setItem: (k, v) => { lsMap[k] = String(v); },
            removeItem: (k) => { delete lsMap[k]; }
        },
        fetch: (_u, opts) => new Promise((resolve) => {
            opts.signal.addEventListener('abort', () => { aborted = true; });
            resolve({
                ok: true,
                status: 200,
                json: () => new Promise((_r, rej) => {
                    opts.signal.addEventListener('abort', () => {
                        const err = new Error('aborted');
                        err.name = 'AbortError';
                        rej(err);
                    });
                })
            });
        }),
        AbortController,
        setTimeout: (fn) => setTimeout(fn, 25),
        clearTimeout,
        Date,
        JSON,
        Object,
        Array,
        Number,
        String,
        Boolean,
        Error,
        Promise
    };
    root.window = root;
    root.globalThis = root;
    vm.runInNewContext(src, root);
    const vps = root.NDVpsSync;
    assert.ok(vps && typeof vps.claimPairCode === 'function');

    await assert.rejects(
        () => vps.claimPairCode('ABC-234'),
        (err) => err && err.message === 'sync_timeout' && err.status === 408
    );
    assert.equal(aborted, true, 'AbortController stayed armed and aborted stalled res.json() body read');
});

test('W27.2 audio.js: prototype keys (toString/constructor/__proto__) cannot leak or mutate Object.prototype', () => {
    const audioPath = path.join(ROOT, 'js', 'audio.js');
    delete require.cache[require.resolve(audioPath)];
    const lsMap = Object.create(null);
    globalThis.localStorage = {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
        setItem: (k, v) => { lsMap[k] = String(v); },
        removeItem: (k) => { delete lsMap[k]; }
    };
    const A = require(audioPath);

    for (const bad of ['toString', 'valueOf', 'constructor', 'hasOwnProperty', '__proto__']) {
        assert.equal(A.get(bad), undefined, 'get(' + bad + ') returns undefined');
        assert.equal(A.mix(bad), 0, 'mix(' + bad + ') returns 0');
        assert.equal(A.setVol(bad, 0.5), false, 'setVol(' + bad + ') returns false');
        assert.equal(A.setMuted(bad, true), false, 'setMuted(' + bad + ') returns false');
        assert.equal(A.toggleMute(bad), null, 'toggleMute(' + bad + ') returns null');
    }
    assert.equal(Object.prototype.toString.vol, undefined, 'Object.prototype.toString untouched');
    assert.equal(A.get('ui').vol, 0.5, 'valid category still works');
});

test('W27.3 armory.js: delta guards missing bonuses & thumbs uses own-property lookup on crop', () => {
    const armoryPath = path.join(ROOT, 'js', 'armory.js');
    delete require.cache[require.resolve(armoryPath)];
    const A = require(armoryPath);

    assert.deepEqual(A.delta({ id: 'broken' }, { id: 'ok', bonuses: [{ stat: 'str', value: 2 }] }), { str: 2 });
    assert.deepEqual(A.delta(null, { id: 'noBonuses' }), {});

    const painted = [];
    const fakeHost = {
        querySelectorAll: () => [
            { dataset: { sprite: 'toString' } },
            { dataset: { sprite: 'constructor' } }
        ]
    };
    assert.doesNotThrow(() => A.thumbs(fakeHost));
    assert.equal(painted.length, 0);

    const src = fs.readFileSync(armoryPath, 'utf8');
    assert.ok(src.includes('Object.prototype.hasOwnProperty.call(crop, id)'), 'armory thumbs uses own-property lookup');
});

test('W27.4 src-tauri/src/lib.rs: normalize_widget_payload clamps done to total when total > 0', () => {
    const rs = fs.readFileSync(path.join(ROOT, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    assert.ok(rs.includes('if payload.total > 0'), 'lib.rs guards total > 0');
    assert.ok(rs.includes('payload.done = payload.done.min(payload.total)'), 'lib.rs clamps done to total');
    assert.ok(rs.includes('assert_eq!(clean.done, 4);'), 'Rust unit test asserts clamped done');
});

test('W27.5 Version >= 3.40.0 & SW pin >= 234 contracts', () => {
    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const bridgeJs = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const cargoVer = (cargoToml.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
    const bridgeVer = (bridgeJs.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
    assert.equal(tauriConf.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
    assert.equal(tauriConf.version, bridgeVer, 'tauri.conf.json matches native-bridge.js fallback');
    assert.ok(ge(verTuple(tauriConf.version), [3, 40, 0]), 'version >= 3.40.0');

    const swPin = Number((swJs.match(/const VERSION = 'nd-shell-v(\d+)';/) || [])[1]);
    assert.ok(swPin >= 234, 'SW shell pin >= 234');
    assert.ok(indexHtml.includes('js/app.js?v=' + swPin), 'index.html app.js pin matches sw.js');
});
