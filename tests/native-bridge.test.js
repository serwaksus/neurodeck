'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadNative(tauriInvoke) {
    const store = new Map();
    const sandbox = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt
    };
    if (tauriInvoke) sandbox.__TAURI_INTERNALS__ = { invoke: tauriInvoke };
    sandbox.globalThis = sandbox;
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'native-bridge.js'), 'utf8');
    vm.runInNewContext(src, sandbox);
    return { api: sandbox.NDNative, store };
}

test('NDNative: no-op outside Tauri', async () => {
    const { api } = loadNative(null);
    assert.equal(api.isTauri(), false);
    assert.equal(api.haptic('light'), false);
    assert.equal(await api.invoke('sync_widget_state', {}), null);
});

test('NDNative: builds 3-item widget payload (unfinished first) and consumes widget 1-tap completions', async () => {
    const calls = [];
    const { api } = loadNative(async (cmd, args) => {
        calls.push({ cmd, args });
        if (cmd === 'consume_widget_actions') {
            return [{ id: 2, day: '2026-12-14' }, { id: 1, day: '2026-12-14' }, { id: 3, day: '2026-12-13' }];
        }
        return true;
    });

    assert.equal(api.isTauri(), true);
    const cards = [
        { id: 1, name: 'Вода утром', stat: 'end', lastCompletedAt: Date.parse('2026-12-14T08:00:00Z') },
        { id: 2, name: 'Бег 30 минут каждый день на свежем воздухе', stat: 'str', lastCompletedAt: null },
        { id: 3, name: 'Чтение 20 страниц', stat: 'int', lastCompletedAt: null },
        { id: 4, name: 'Медитация', stat: 'wil', lastCompletedAt: null },
        { id: 5, name: 'Традиция', stat: 'cha', trad: { s: '2026-10-01' } }
    ];
    const getDayKey = (ts) => (ts ? new Date(ts).toISOString().slice(0, 10) : '2026-12-14');
    const c3 = { wk: 2, nodes: [{ t: 'lair', o: 0 }, { t: 'lair', o: 1 }, { t: 'lair', o: 0 }] };

    const payload = api.buildWidgetPayload(cards, { dayStreak: 14 }, c3, '2026-12-14', getDayKey, null);
    assert.equal(payload.day, '2026-12-14');
    assert.equal(payload.streak, 14);
    assert.equal(payload.done, 1);
    assert.equal(payload.total, 4);
    assert.equal(payload.kingdom, 'Нед. 3/12 · Логова 2/5');
    assert.equal(payload.items.length, 3);
    assert.equal(payload.items[0].id, 2);
    assert.equal(payload.items[0].done, false);
    assert.ok(payload.items[0].name.length <= 34);

    const completed = [];
    const toasts = [];
    api.init({
        getCards: () => cards,
        getHero: () => ({ dayStreak: 14 }),
        getC3State: () => c3,
        getDayKey,
        completeCard: (id) => completed.push(id),
        toast: (t, b) => toasts.push(t + ':' + b)
    });
    await new Promise((r) => setTimeout(r, 30));

    // Only card 2 should be completed (card 1 already done today, card 3 is from yesterday)
    assert.deepEqual(completed, [2]);
    assert.equal(toasts.length, 1);
    assert.ok(calls.some((c) => c.cmd === 'sync_widget_state'));
    assert.ok(calls.some((c) => c.cmd === 'schedule_reminders'));
    assert.equal(api.haptic('success'), true);
    assert.ok(calls.some((c) => c.cmd === 'trigger_haptic' && c.args.kind === 'success'));
});

test('NDNative (P1-5/P1-8): real c3State.own lair count, onC3Ready, per-card error isolation, and safe handleBack()', async () => {
    const calls = [];
    let backHandler = null;
    let dosCloseClicks = 0;
    let dosRemoved = false;
    let townCloseClicks = 0;
    let aiModalClosed = false;
    let activeDos = true;
    let activeTown = false;
    let activeAiModal = false;

    const dosEl = {
        querySelector: (sel) => sel === '[data-dos="close"]' ? { click: () => { dosCloseClicks++; activeDos = false; } } : null,
        remove: () => { dosRemoved = true; }
    };
    const townEl = {
        querySelector: (sel) => sel === '[data-c3="town-close"]' ? { click: () => { townCloseClicks++; activeTown = false; } } : null
    };
    const aiModalEl = {
        classList: { contains: (c) => c === 'is-open' && activeAiModal },
        querySelector: (sel) => sel.includes('[data-ndai="forge-close"]') ? { click: () => { aiModalClosed = true; activeAiModal = false; } } : null
    };

    const store = new Map();
    const sandbox = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        document: {
            getElementById: (id) => {
                if (id === 'c3Dossier') return activeDos ? dosEl : null;
                if (id === 'c3Town') return activeTown ? townEl : null;
                return null;
            },
            querySelector: (sel) => {
                if (sel === '.ndai-modal.is-open') return activeAiModal ? aiModalEl : null;
                return null;
            },
            querySelectorAll: () => [],
            addEventListener: () => {}
        },
        addEventListener: (ev, fn) => { if (ev === 'nd-android-back') backHandler = fn; },
        console: { warn: () => {} },
        setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt
    };
    sandbox.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args) => {
            calls.push({ cmd, args });
            if (cmd === 'consume_widget_actions') {
                return [{ id: 10, day: '2026-12-15' }, { id: 11, day: '2026-12-15' }];
            }
            return true;
        }
    };
    sandbox.globalThis = sandbox;
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'native-bridge.js'), 'utf8');
    vm.runInNewContext(src, sandbox);
    const api = sandbox.NDNative;

    // Real C3 state uses 33-char s.own string where '1' = player owned at bastion/lair indices [7, 15, 23, 31, 32]
    const ownArr = '100000021000000310000004100000056'.split('');
    ownArr[7] = '1'; ownArr[15] = '1'; ownArr[23] = '1'; ownArr[31] = '1'; // 4/5 captured, citadel 32 still '6'
    const realC3 = { wk: 4, own: ownArr.join('') };
    const payload = api.buildWidgetPayload([], { dayStreak: 5 }, realC3, '2026-12-15', () => '2026-12-15', null);
    assert.equal(payload.kingdom, 'Нед. 5/12 · Логова 4/5');

    // Per-card error in completeCard must not abort subsequent pending cards
    const okCompleted = [];
    api.init({
        getCards: () => [{ id: 10, name: 'Bad', stat: 'str' }, { id: 11, name: 'Good', stat: 'int' }],
        getHero: () => ({ dayStreak: 5 }),
        getC3State: () => realC3,
        getDayKey: () => '2026-12-15',
        completeCard: (id) => {
            if (id === 10) throw new Error('boom');
            okCompleted.push(id);
        },
        switchView: () => {},
        toast: () => {}
    });
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(okCompleted, [11], 'second card must complete even if first throws');

    // handleBack closes #c3Dossier via [data-dos="close"] without calling .remove()
    assert.ok(typeof backHandler === 'function');
    backHandler();
    assert.equal(dosCloseClicks, 1);
    assert.equal(dosRemoved, false, '#c3Dossier must NOT be detached from DOM');

    // handleBack closes #c3Town and .ndai-modal.is-open
    activeTown = true;
    backHandler();
    assert.equal(townCloseClicks, 1);

    activeAiModal = true;
    backHandler();
    assert.equal(aiModalClosed, true);

    // onC3Ready refreshes widget & reminders
    const beforeCount = calls.length;
    api.onC3Ready();
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(calls.slice(beforeCount).some((c) => c.cmd === 'sync_widget_state'));
    assert.ok(calls.slice(beforeCount).some((c) => c.cmd === 'schedule_reminders'));
});
