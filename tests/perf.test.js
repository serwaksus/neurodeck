const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../js/perf.js');
require('../js/perf-compat.js');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const html = read('index.html');
const css = read('css/style.css');
const app = read('js/app.js');
const perfSh = read('js/state-guards.js'); // sanity
const perfJs = read('js/perf.js');

// ===================== js/perf.js logic =====================

test('perf.js exposes UMD module via module.exports', () => {
    const P = require('../js/perf.js');
    assert.equal(typeof P, 'object');
    assert.equal(typeof P.setMode, 'function');
    assert.equal(typeof P.getMode, 'function');
    assert.equal(typeof P.isEco, 'function');
    assert.equal(typeof P.onEcoModeChange, 'function');
});

test('isEco covers low/effects-off union (compat semantics)', () => {
    const P = require('../js/perf.js');
    P._resetForTests();
    P.setMode('low');
    assert.equal(P.isEco(), true, 'low must be eco-true');
    P.setMode('effects-off');
    assert.equal(P.isEco(), true, 'effects-off must be eco-true');
    P.setMode('performance');
    assert.equal(P.isEco(), false, 'performance must be eco-false');
});

test('default mode is auto, default eco is false', () => {
    const P = require('../js/perf.js');
    // Mode may already be 'eco' or 'performance' if a previous test set it.
    // _resetForTests wipes state.
    P._resetForTests();
    assert.equal(P.getMode(), 'auto');
    assert.equal(P.isEco(), false);
});

test('setMode(eco) flips effective eco on', () => {
    const P = require('../js/perf.js');
    P._resetForTests();
    P.setMode('eco');
    assert.equal(P.getMode(), 'eco');
    assert.equal(P.isEco(), true);
});

test('setMode(performance) flips effective eco off', () => {
    const P = require('../js/perf.js');
    P._resetForTests();
    P.setMode('eco');
    P.setMode('performance');
    assert.equal(P.getMode(), 'performance');
    assert.equal(P.isEco(), false);
});

test('setMode(auto) follows systemReducedMotion', () => {
    const prevMM = globalThis.matchMedia;
    const perfPath = require.resolve('../js/perf.js');
    try {
        // 1) matchMedia prefers-reduced-motion: reduce -> auto becomes eco=true
        globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
        delete require.cache[perfPath];
        const P1 = require('../js/perf.js');
        assert.equal(P1.getMode(), 'auto');
        assert.equal(P1.isEco(), true, 'auto mode must reflect prefers-reduced-motion: reduce');

        // 2) matchMedia matches: false -> auto becomes eco=false
        globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
        delete require.cache[perfPath];
        const P2 = require('../js/perf.js');
        assert.equal(P2.getMode(), 'auto');
        assert.equal(P2.isEco(), false, 'auto mode must be eco=false when reduced-motion is off');
    } finally {
        if (prevMM === undefined) delete globalThis.matchMedia;
        else globalThis.matchMedia = prevMM;
        delete require.cache[perfPath];
        require('../js/perf.js');
    }
});

test('invalid mode is rejected, current mode preserved', () => {
    const P = require('../js/perf.js');
    P._resetForTests();
    P.setMode('eco');
    var ok = P.setMode('invalid-mode');
    assert.equal(ok, false);
    assert.equal(P.getMode(), 'eco', 'mode should not change on invalid input');
});

test('VALID_MODES is exposed and reasonable', () => {
    const P = require('../js/perf.js');
    assert.deepEqual(P.VALID_MODES.sort(), ['auto', 'eco', 'effects-off', 'low', 'performance']);
});

test('CHANGE event fires listener only on actual eco transition', () => {
    const P = require('../js/perf.js');
    P._resetForTests();
    var calls = 0;
    var lastIsEco = null;
    var lastMode = null;
    P.onEcoModeChange(function(isEco, mode) { calls++; lastIsEco = isEco; lastMode = mode; });
    P.setMode('eco');
    assert.equal(calls, 1);
    assert.equal(lastIsEco, true);
    assert.equal(lastMode, 'eco');
    P.setMode('eco'); // re-set same mode -> listener MUST NOT fire again
    assert.equal(calls, 1, 'listener must not re-fire for identical mode');
    P.setMode('performance');
    assert.equal(calls, 2);
    assert.equal(lastIsEco, false);
});

test('localStorage round-trip: set eco, require fresh, getMode reflects storage', () => {
    const prevLS = globalThis.localStorage;
    const perfPath = require.resolve('../js/perf.js');
    const store = Object.create(null);
    globalThis.localStorage = {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    };
    try {
        delete require.cache[perfPath];
        const P1 = require('../js/perf.js');
        assert.equal(P1.getMode(), 'auto');
        P1.setMode('eco');
        assert.equal(store['neurodeck_perf_mode'], 'eco', 'setMode(eco) persists to localStorage');

        delete require.cache[perfPath];
        const P2 = require('../js/perf.js');
        assert.equal(P2.getMode(), 'eco', 'fresh require restores mode from localStorage');
        assert.equal(P2.isEco(), true, 'restored eco mode activates isEco()');

        P2.setMode('auto');
        assert.equal(store['neurodeck_perf_mode'], undefined, 'auto removes explicit storage override');
    } finally {
        if (prevLS === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = prevLS;
        delete require.cache[perfPath];
        require('../js/perf.js');
    }
});

// applyToCanvasRenderer tests removed 2026-09-22: PixiJS вырезан из проекта,
// функция удалена из perf.js/perf-compat.js (осознанное изменение, не регресс).

// ===================== index.html / html wiring =====================

test('index.html loads perf-compat right after perf.js, both before state-guards/storage', () => {
    var sg = html.indexOf('js/state-guards.js');
    var pf = html.indexOf('js/perf.js');
    var pc = html.indexOf('js/perf-compat.js');
    var st = html.indexOf('js/storage.js');
    assert.ok(sg > -1 && pf > -1 && pc > -1 && st > -1,
        'all four scripts must be referenced in HTML');
    assert.ok(pf < pc, 'perf-compat must load right after perf');
    assert.ok(pc < sg, 'compat must load before state-guards');
    assert.ok(sg < st, 'state-guards must load before storage');
});

test('index.html cache-bust is uniform across all JS files (single version, no literal)', () => {
    var versions = {};
    ['js/state-guards.js', 'js/perf.js', 'js/storage.js', 'js/bosses-data.js', 'js/app.js']
        .forEach(function(rel) {
            var re = new RegExp(rel.replace(/\./g, '\\.') + '\\?v=(\\d+)');
            var m = html.match(re);
            assert.ok(m, 'expected entry for ' + rel);
            versions[rel] = m[1];
        });
    var uniq = Object.keys(versions).map(function(k) { return versions[k]; });
    assert.equal(new Set(uniq).size, 1, 'все ?v= должны совпадать, факт: ' + JSON.stringify(versions));
    var cssV = (html.match(/style\.css\?v=(\d+)/) || [])[1];
    assert.equal(uniq[0], cssV, 'css и js пины совпадают');
    assert.equal(html.indexOf('combat-pixi'), -1, 'combat-pixi must not be referenced in index.html');
});

// ===================== CSS :root.perf-eco rules =====================

test('CSS contains :root.perf-eco selector', () => {
    assert.ok(/:root\.perf-eco/.test(css),
        ':root.perf-eco rule must exist in style.css');
});

test('CSS reduces animation-duration in eco mode', () => {
    assert.ok(/:root\.perf-eco\s*\*[\s\S]*?animation-duration:\s*0\.01ms/.test(css),
        'eco mode must clamp CSS animation duration to ~0ms');
});

test('CSS reduces transition-duration in eco mode', () => {
    assert.ok(/:root\.perf-eco\s*\*[\s\S]*?transition-duration:\s*0\.01ms/.test(css),
        'eco mode must clamp CSS transition duration to ~0ms');
});

test('CSS disables backdrop-filter in eco mode', () => {
    assert.ok(/:root\.perf-eco[\s\S]*?backdrop-filter:\s*none/.test(css),
        'eco must disable backdrop-filter');
});

test('CSS hides dust canvas in eco mode', () => {
    assert.ok(/:root\.perf-eco[\s\S]*?#dustCanvas[\s\S]*?display:\s*none/.test(css),
        'eco must hide dust canvas');
});

test('CSS hides mist layer in eco mode', () => {
    assert.ok(/:root\.perf-eco[\s\S]*?#mistLayer[\s\S]*?display:\s*none/.test(css),
        'eco must hide mist layer');
});

// ===================== app.js / combat-pixi.js callbacks =====================

test('app.js exposes __ndSetEcoMode global', () => {
    assert.ok(app.indexOf('window.__ndSetEcoMode') > -1,
        '__ndSetEcoMode must be defined globally');
});

test('app.js __ndSetEcoMode toggles dustRunning', () => {
    var m = app.match(/window\.__ndSetEcoMode\s*=[\s\S]*?\};/);
    assert.ok(m, '__ndSetEcoMode body not found');
    assert.ok(m[0].indexOf('dustRunning') > -1,
        '__ndSetEcoMode must toggle dustRunning');
});

test('app.js __ndSetEcoMode toggles particlesRunning', () => {
    var m = app.match(/window\.__ndSetEcoMode\s*=[\s\S]*?\};/);
    assert.ok(m);
    assert.ok(m[0].indexOf('particlesRunning') > -1,
        '__ndSetEcoMode must toggle particlesRunning');
});

test('app.js set-perf dispatcher applies mode change', () => {
    var m = app.match(/case 'set-perf':[\s\S]*?break;/);
    assert.ok(m, 'set-perf dispatcher case missing');
    assert.ok(m[0].indexOf('setMode(') > -1,
        'set-perf must call setMode on button click');
});

test('app.js set-perf notifies user with five-mode map', () => {
    var m = app.match(/case 'set-perf':[\s\S]*?break;/);
    assert.ok(m);
    assert.ok(m[0].indexOf('showToast') > -1,
        'set-perf should toast user feedback on mode change');
    ['auto', 'eco', 'performance', 'low', 'effects-off'].forEach(function(mode) {
        assert.ok(m[0].indexOf("'" + mode + "'") > -1,
            'feedback map must cover mode: ' + mode);
    });
});






// ===================== Forward paths & safety =====================

test('app.js initPerfMode is invoked at startup', () => {
    var m = app.match(/initPerfMode\(\);/);
    assert.ok(m, 'initPerfMode() must be called at startup');
});

test('app.js __ndSetEcoMode is wrapped in try/catch for safety', () => {
    var m = app.match(/window\.__ndSetEcoMode\s*=[\s\S]*?\};/);
    assert.ok(m);
    // The body should contain at least one try/catch
    assert.ok(/try\s*\{[\s\S]*?catch/.test(m[0]),
        '__ndSetEcoMode must guard against runtime failures');
});


test('perf.js init() does not throw when matchMedia unavailable', () => {
    // Re-require fresh module and call _resetForTests(); if previous test left
    // bad state, init at module-load would already have completed.
    // Simulate by deleting the cache entry:
    delete require.cache[require.resolve('../js/perf.js')];
    var P = require('../js/perf.js');
    P._resetForTests();
    // Simulate listener drop & re-check listener works
    var fired = 0;
    P.onEcoModeChange(function() { fired++; });
    P.setMode('eco');
    assert.ok(fired >= 1, 'listener must fire after re-init');
});

// ===================== Hygiene =====================

test('perf.js itself does not dead-end or leave orphan state', () => {
    var P = require('../js/perf.js');
    P._resetForTests();
    assert.equal(P.getMode(), 'auto');
    assert.equal(P.isEco(), false);
});

test('perf.js file size is reasonable (<300 lines)', () => {
    var lines = perfJs.split('\n').length;
    assert.ok(lines < 300, 'perf.js is too large: ' + lines + ' lines');
});

// ===================== P22: perf-бюджет (payload холодного старта) =====================
// Мини-апп Telegram исполняет весь JS на главном потоке телефона: парс+exec ~1МБ JS дороже
// его загрузки. Бюджет — регрессионный гейт: превысил — режь/выноси, а не поднимай порог
// молча (репин бюджета = осознанный коммит с комментарием, как у parity-эталонов).

// Бюджет прекэша 1525 КБ / app.js 320 КБ / style.css 200 КБ / модули Королевства 720 КБ (2026-12-10: репин под 3.15–3.17 «Цена власти / Кровь и Коалиция / Летопись крови» + пакетная эволюция 0.5; предварительно 36.6 КБ таблиц вынесены в config/c3-world.v1.json и 14 КБ в config/c3-dm-lore.v1.json; app.js ≤ 320 КБ и style.css ≤ 200 КБ не расширены). Картинки assets/art/*.webp в прекэш не входят и грузятся лениво.
const P22_BUDGET_KB = { appJs: 320, styleCss: 200, precacheJsCss: 1525, c3JsCss: 720 };

function precacheLocalEntries() {
    const sw = read('sw.js');
    const entries = [...sw.matchAll(/'([^']+)'/g)]
        .map((m) => m[1].split('?')[0])
        .filter((u) => /^[a-z]+\//.test(u) && /\.(js|css)$/.test(u)); // локальные js/css из SHELL (без https:// SDK)
    assert.ok(entries.length >= 15, 'ожидали весь локальный статик в SHELL, факт: ' + entries.length);
    return entries;
}

function withBuiltSite(fn) {
    const os = require('os');
    const { build } = require('../tools/build-site.cjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-p22-'));
    try {
        build(tmpDir);
        return fn(tmpDir);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

test('P22 perf budget: app.js и style.css в пределах бюджета (сборка _site)', () => {
    const srcApp = fs.statSync(path.join(root, 'js', 'app.js')).size;
    const srcCss = fs.statSync(path.join(root, 'css', 'style.css')).size;
    withBuiltSite((builtRoot) => {
        const appBytes = fs.statSync(path.join(builtRoot, 'js', 'app.js')).size;
        const cssBytes = fs.statSync(path.join(builtRoot, 'css', 'style.css')).size;
        console.log(`P22 app.js: ${(srcApp / 1024).toFixed(2)} -> ${(appBytes / 1024).toFixed(2)} KiB | style.css: ${(srcCss / 1024).toFixed(2)} -> ${(cssBytes / 1024).toFixed(2)} KiB`);
        assert.ok(appBytes <= P22_BUDGET_KB.appJs * 1024,
            'app.js ' + Math.round(appBytes / 1024) + 'KB > бюджета ' + P22_BUDGET_KB.appJs + 'KB — выноси модули (паттерн js/ui/strongholds.js)');
        assert.ok(cssBytes <= P22_BUDGET_KB.styleCss * 1024,
            'style.css ' + Math.round(cssBytes / 1024) + 'KB > бюджета ' + P22_BUDGET_KB.styleCss + 'KB');
    });
});

test('P22 perf budget: суммарный JS+CSS из SW-прекэша в пределах бюджета (сборка _site)', () => {
    const entries = precacheLocalEntries();
    const c3Entries = ['css/campaign3.css', 'css/c3-battle.css', 'js/campaign3/c3-loader.js', 'js/campaign3/c3-data.js', 'js/campaign3/c3-model.js', 'js/campaign3/c3-battle.js', 'js/campaign3/c3-runtime.js', 'js/ui/c3-battle-ui.js', 'js/ui/campaign3.js'];
    c3Entries.forEach((rel) => assert.ok(entries.includes(rel), 'модуль «Королевства» обязан входить в SW-прекэш для офлайн-старта: ' + rel));
    const srcTotal = entries.reduce((sum, rel) => sum + fs.statSync(path.join(root, rel)).size, 0);
    const srcC3 = c3Entries.reduce((sum, rel) => sum + fs.statSync(path.join(root, rel)).size, 0);
    withBuiltSite((builtRoot) => {
        let total = 0;
        const perFile = [];
        entries.forEach((entry) => {
            const rel = entry.split('?')[0];
            const bytes = fs.statSync(path.join(builtRoot, rel)).size;
            total += bytes;
            perFile.push(rel + ':' + Math.round(bytes / 1024) + 'KB');
        });
        const c3Bytes = c3Entries.reduce((sum, rel) => sum + fs.statSync(path.join(builtRoot, rel)).size, 0);
        console.log(`P22 precacheJsCss: ${(srcTotal / 1024).toFixed(2)} -> ${(total / 1024).toFixed(2)} KiB | c3JsCss: ${(srcC3 / 1024).toFixed(2)} -> ${(c3Bytes / 1024).toFixed(2)} KiB`);
        assert.ok(total <= P22_BUDGET_KB.precacheJsCss * 1024,
            'precache JS+CSS ' + Math.round(total / 1024) + 'KB > бюджета ' + P22_BUDGET_KB.precacheJsCss + 'KB (' + perFile.join(', ') + ')');
        assert.ok(c3Bytes <= P22_BUDGET_KB.c3JsCss * 1024, 'модули Королевства ' + Math.round(c3Bytes / 1024) + 'KB > бюджета ' + P22_BUDGET_KB.c3JsCss + 'KB');
    });
});

test('P22 perf budget: версии в SW-прекэше едины и совпадают с index.html', () => {
    const sw = read('sw.js');
    const versions = [...sw.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
    assert.ok(versions.length >= 15, 'версионированных записей ≥ 15, факт: ' + versions.length);
    assert.equal(new Set(versions).size, 1, 'все ?v= в SW одинаковы: ' + JSON.stringify(versions));
    const htmlV = (html.match(/\?v=(\d+)/) || [])[1];
    assert.equal(versions[0], htmlV, 'SW и index.html на одной кэш-версии');
});
