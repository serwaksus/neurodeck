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

function loadOracle(extraGlobals) {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'ai-oracle.js'), 'utf8');
    const lsMap = Object.create(null);
    const root = Object.assign({
        localStorage: {
            getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
            setItem: (k, v) => { lsMap[k] = String(v); },
            removeItem: (k) => { delete lsMap[k]; }
        },
        location: { origin: 'https://serwaksus.github.io' },
        navigator: { webdriver: false },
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
        isFinite
    }, extraGlobals || {});
    root.window = root;
    root.globalThis = root;
    vm.runInNewContext(src, root);
    return { api: root.NDAI, root, lsMap };
}

test('W26.1 ai-oracle: buildBeaconPayload counts v===1, readCards falls back to FORGED, importDmSync uses hasOwnProperty', () => {
    const today = '2026-12-17';
    const { api } = loadOracle({
        FORGED: [
            { id: 10, name: 'Run', stat: 'str', rank: 'B', streak: 4 },
            { id: 11, name: 'Read', stat: 'int', rank: 'A', streak: 7 }
        ],
        HERO: {
            level: 6,
            dayStreak: 14,
            cardHistory: {
                '2026-12-16': { 10: 1, 11: true },
                '2026-12-17': { 10: 1, 11: 'spark' }
            }
        },
        NDC3: {
            getState: () => ({ day: today, mp: 1, wk: 0, res: { g: 50 }, ap: [1, 1, 1, 1], fac: [] })
        },
        NeuroDeckC3Model: {
            buildBeaconLines: () => ['Line 1'],
            buildBeaconMeta: () => ({ map: 1, wk: 1 })
        }
    });

    const payload = api.buildBeaconPayload();
    assert.ok(payload && payload.meta, 'beacon payload built');
    assert.equal(payload.meta.wkDeeds, 4, 'wkDeeds counts numeric 1, true, and spark (4 total)');
    assert.equal(payload.meta.doneToday, 2, 'doneToday counts numeric 1 + spark (2/2)');
    assert.equal(payload.meta.plannedToday, 2);

    const snap = api.buildAdvisorSnapshot();
    assert.equal(snap.cardsTotal, 2, 'readCards reads root.FORGED fallback without hooks.getCards');
    assert.equal(snap.cards[0].name, 'Run');

    assert.equal(api.importDmSync({ map: 1, act: 2, seen: { act1_gates: 'act1_march' }, wkSeen: { '1:0': 'wk_trade' } }), true);
    const dm = api.getDmMemory();
    assert.equal(dm.seen.act1_gates, 'act1_march');
    assert.equal(dm.wkSeen['1:0'], 'wk_trade');
});

test('W26.2 ai-oracle: postOracle keeps timeout armed during res.json() & requestDmScene retries after error', async () => {
    let aborted = false;
    let calls = 0;
    const { api } = loadOracle({});
    api.setConfig({ url: 'https://proxy.example.test', pin: '1234', enabled: true });

    // 1. Headers resolve immediately, but res.json() stalls past timeoutMs -> AbortController aborts
    await assert.rejects(
        () => api.postOracle('ping', {}, {
            timeoutMs: 30,
            fetch: (_u, opts) => new Promise((resolve) => {
                opts.signal.addEventListener('abort', () => { aborted = true; });
                resolve({
                    ok: true,
                    status: 200,
                    json: () => new Promise((_r, rej) => {
                        opts.signal.addEventListener('abort', () => rej(new Error('body_aborted')));
                    })
                });
            })
        }),
        /./
    );
    // res.json().catch(() => ({})) turns body rejection into empty json, OR abort fires before settle:
    assert.equal(aborted, true, 'AbortController stayed armed until res.json() settled');

    // 2. requestDmScene applies 30s cooldown after error (no rerender loop!) then retries automatically once elapsed
    const lore = {
        scenes: {
            act1_gates: {
                act: 1,
                actLabel: 'Акт I',
                title: 'Врата',
                narration: 'Текст',
                voices: [],
                choices: [{ id: 'act1_march', label: 'Вперёд', stake: '—', stance: 'iron', fact: 'Марш' }]
            }
        }
    };
    let fakeNow = 1700000000000;
    const FakeDate = function FakeDate(v) { return arguments.length ? new Date(v) : new Date(fakeNow); };
    FakeDate.now = () => fakeNow;
    FakeDate.parse = Date.parse;
    const { api: api2 } = loadOracle({
        Date: FakeDate,
        fetch: () => {
            calls++;
            if (calls === 1) return Promise.reject(new Error('offline'));
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({
                    ok: true,
                    model: 'test-model',
                    data: { title: 'Врата ИИ', narration: 'Свежий текст ИИ', voices: [], choiceNotes: {} }
                })
            });
        }
    });
    api2.setConfig({ url: 'https://proxy.example.test', pin: '1234', enabled: true });
    api2.setDmLore(lore);
    const s = { mp: 1, wk: 0, day: '2026-12-17', done: false, res: { g: 40, in: 0 }, fac: [{ sh: [] }, { sh: [] }, { sh: [] }, { sh: [] }] };
    // Simulate renderCampaign3() re-calling requestDmScene(s, false) inside hooks.rerender()
    api2.init({ rerender: () => { api2.requestDmScene(s, false); } });

    const first = await api2.requestDmScene(s, false);
    assert.equal(first, null, 'first request fails cleanly');
    assert.equal(calls, 1, 'hooks.rerender during 30s cooldown does NOT spin-loop');

    await api2.requestDmScene(s, false);
    assert.equal(calls, 1, 'immediate retry within 30s cooldown is suppressed');

    fakeNow += 31000;
    const second = await api2.requestDmScene(s, false);
    assert.equal(calls, 2, 'after 30s cooldown expires, automatic retry succeeds');
    assert.ok(second && second.source === 'ai' && second.narration === 'Свежий текст ИИ', 'retry populates AI scene');
});

test('W26.3 c3-battle-ui.js: clears confirmExit on battle actions & preserves scrollTop on async commander plan', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'ui', 'c3-battle-ui.js'), 'utf8');

    for (const act of ['maneuver', 'deploy-res', 'ability', 'spell', 'order']) {
        const idx = src.indexOf("if (act === '" + act + "'");
        assert.ok(idx !== -1, 'found handler for ' + act);
        const block = src.slice(idx, idx + 360);
        assert.ok(block.includes('confirmExit = false'), act + ' clears stale confirmExit banner');
    }

    const planMatches = [...src.matchAll(/NDAI\.requestCommanderPlan\(/g)];
    assert.equal(planMatches.length, 2, 'both open() and openDefense() invoke requestCommanderPlan');
    for (const m of planMatches) {
        const block = src.slice(m.index, m.index + 320);
        assert.ok(block.includes('bt.phase >= 4'), 'skips async re-render after battle ended');
        assert.ok(block.includes('.scrollTop'), 'preserves .c3tw-card scrollTop across async re-render');
    }
});

test('W26.4 campaign3.js: advisor-focus captive fallback, townModal scrollTop preservation & null state guard', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'ui', 'campaign3.js'), 'utf8');

    const advIdx = src.indexOf("if (aiBtn.dataset.ndai === 'advisor-focus')");
    assert.ok(advIdx !== -1, 'advisor-focus handler exists');
    const advBlock = src.slice(advIdx, advIdx + 1200);
    assert.ok(advBlock.includes('M.isHeroCaptive(sAi, hIdx)'), 'advisor-focus guards captive sphere hero');
    assert.ok(advBlock.includes('ciAi.to'), 'advisor-focus falls back to AP recipient hero');

    const twIdx = src.indexOf('if (townModal !== null && townEl)');
    assert.ok(twIdx !== -1, 'townModal refresh exists');
    const twBlock = src.slice(twIdx, twIdx + 420);
    assert.ok(twBlock.includes('prevTw.scrollTop') && twBlock.includes('nextTw.scrollTop = prevTwTop'), 'townModal preserves scrollTop across re-renders');

    assert.ok(src.includes("if (!s && act !== 'chron' && act !== 'tg-fs') return;"), 'onClick guards null C3 state');
    assert.ok(src.includes('if (!w.parentNode) { walkT = null; return; }'), 'walkHero clears walkT on detached walker');
});

test('W26.5 Android NeuroDeckReminderReceiver.kt, version >= 3.39.0 & SW pin >= 233 contracts', () => {
    const remKt = fs.readFileSync(
        path.join(ROOT, 'src-tauri', 'plugins', 'neurodeck-android', 'android', 'src', 'main', 'java', 'ru', 'neurodeck', 'plugin', 'NeuroDeckReminderReceiver.kt'),
        'utf8'
    );
    const qa1Idx = remKt.indexOf('Quick-Action 1:');
    assert.ok(qa1Idx !== -1, 'Quick-Action 1 section found');
    const qa1Head = remKt.slice(qa1Idx, qa1Idx + 220);
    assert.ok(qa1Head.includes('if (hasRemaining)'), 'Quick-Action 1 is gated by if (hasRemaining)');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const bridgeJs = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const cargoVer = (cargoToml.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
    const bridgeVer = (bridgeJs.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
    assert.equal(tauriConf.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
    assert.equal(tauriConf.version, bridgeVer, 'tauri.conf.json matches native-bridge.js fallback');
    assert.ok(ge(verTuple(tauriConf.version), [3, 39, 0]), 'version >= 3.39.0');

    const swPin = Number((swJs.match(/const VERSION = 'nd-shell-v(\d+)';/) || [])[1]);
    assert.ok(swPin >= 233, 'SW shell pin >= 233');
    assert.ok(indexHtml.includes('js/app.js?v=' + swPin), 'index.html app.js pin matches sw.js');
});
