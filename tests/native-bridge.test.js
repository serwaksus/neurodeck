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
