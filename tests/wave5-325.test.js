'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 5 C3 Runtime: reset() and load() synchronize native Android Focus Timer lifecycle', () => {
    const D = require('../js/campaign3/c3-data.js');
    D.setWorld(JSON.parse(read('config/c3-world.v1.json')));
    const M = require('../js/campaign3/c3-model.js');
    const C3Runtime = require('../js/campaign3/c3-runtime.js');

    const nativeCalls = [];
    const prevWin = global.window;
    global.window = {
        NDNative: {
            startFocusTimer(cfg) { nativeCalls.push({ fn: 'start', cfg }); },
            stopFocusTimer() { nativeCalls.push({ fn: 'stop' }); }
        }
    };
    try {
        let saved = null;
        const rt = C3Runtime.create({
            getFlag() { return true; },
            dayKey() { return '2026-12-17'; },
            save() { saved = rt.serialize(); },
            render() {},
            toast() {},
            sanitize(raw) { return raw && raw.v === 7 ? raw : null; }
        });

        // 1. Loading a state with an active future Focus Siege starts native timer
        const sActive = M.newState('2026-12-17');
        const now = Date.now();
        sActive.fs = { h: 0, n: 7, cid: 1, cname: 'Чтение', dur: 1500, at: now - 10000, end: now + 1490000, brk: 0 };
        rt.load(sActive);
        assert.equal(nativeCalls.length, 1);
        assert.equal(nativeCalls[0].fn, 'start');
        assert.equal(nativeCalls[0].cfg.label, 'Чтение');

        // 2. Loading a cloud state where Focus Siege already ended stops native timer
        const sIdle = M.newState('2026-12-17');
        rt.load(sIdle);
        assert.equal(nativeCalls.length, 2);
        assert.equal(nativeCalls[1].fn, 'stop');

        // 3. Resetting campaign ("Новая игра") stops any running native Focus Timer
        rt.load(sActive);
        rt.reset();
        assert.equal(nativeCalls[nativeCalls.length - 1].fn, 'stop');
    } finally {
        if (prevWin === undefined) delete global.window;
        else global.window = prevWin;
    }
});

test('Wave 5 Design-System Ratchet: CSS & JS lint debt stays strictly reduced below 3.25 ceilings', () => {
    const base = JSON.parse(read('tools/css-lint.baseline.json'));
    assert.ok(base.hexLiterals <= 59, 'hexLiterals <= 59 (got ' + base.hexLiterals + ')');
    assert.ok(base.zIndexLiterals <= 15, 'zIndexLiterals <= 15 (got ' + base.zIndexLiterals + ')');
    assert.ok(base.inlineStylesInJs <= 25, 'inlineStylesInJs <= 25 (got ' + base.inlineStylesInJs + ')');
});
