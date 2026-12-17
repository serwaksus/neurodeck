'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadNativeBridgeWithSmart(overrides) {
    const NDSmart = require('../js/smart-habits.js');
    const listeners = Object.create(null);
    const sandbox = Object.assign({
        console,
        Date,
        Promise,
        setTimeout,
        clearTimeout,
        NDSmart,
        localStorage: {
            _d: {},
            getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
            setItem(k, v) { this._d[k] = String(v); }
        },
        document: { hidden: false, getElementById() { return null; }, addEventListener() {} },
        addEventListener(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); }
    }, overrides || {});
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/native-bridge.js'), sandbox);
    return { api: sandbox.NDNative, listeners };
}

test('Wave 7 Widget 3.26: smart chain/slot priority, ⛓ prefix, spark/fail handling & Map 2+/week 13+ kingdom label', () => {
    const { api } = loadNativeBridgeWithSmart();
    const today = '2026-12-17';
    const tsToday = Date.parse('2026-12-17T08:00:00+03:00');
    const tsYesterday = Date.parse('2026-12-16T08:00:00+03:00');
    const getDayKey = (ts) => {
        const d = new Date((Number(ts) || tsToday) + 3 * 3600000);
        return d.toISOString().slice(0, 10);
    };
    const cards = [
        { id: 1, name: 'Вечерний дневник', stat: 'wil', meta: '⚔ 10 мин · вечер', lastCompletedAt: tsYesterday },
        { id: 2, name: 'Подъём', stat: 'str', meta: '⚔ 5 мин · утро', lastCompletedAt: tsToday }, // done today
        { id: 3, name: 'Зарядка', stat: 'str', meta: '⚔ 15 мин · вечер', afterCardId: 2, lastCompletedAt: tsYesterday }, // chain ready!
        { id: 4, name: 'Медитация', stat: 'wil', meta: '⚔ 5 мин · утро', spk: { w: '2026-12-14', n: 1, d: today } }, // sparked today
        { id: 5, name: 'Пробежка', stat: 'end', meta: '⚔ 20 мин · день', lastFailDay: today } // failed today
    ];

    // Map 2, week index 14 (week 15), 2 lairs captured
    const own = '1' + '0'.repeat(6) + '1' + '1' + '0'.repeat(6) + '1' + '1' + '0'.repeat(6) + '4' + '1' + '0'.repeat(6) + '5' + '6';
    const c3 = { mp: 2, wk: 14, own };
    const payload = api.buildWidgetPayload(cards, { dayStreak: 9, cardHistory: {} }, c3, today, getDayKey, null);

    assert.equal(payload.done, 2, 'doneFull (card 2) + sparked (card 4) count as done');
    assert.equal(payload.total, 5);
    assert.equal(payload.kingdom, 'К2 · Нед. 15 · Логова 2/5', 'Map 2+ displays map number and uncapped week');
    assert.equal(payload.items[0].id, 3, 'chain-ready card 3 promoted to #1 on home-screen widget');
    assert.ok(payload.items[0].name.startsWith('⛓ '), 'chain-ready item has ⛓ prefix cue');
    assert.equal(payload.items[0].done, false);
    assert.equal(payload.items[1].id, 1, 'remaining pending card is #2');
    assert.equal(payload.items[2].done, true, '3rd slot is already handled (done/sparked/failed)');

    // Map 1 week 14 (index 13) no longer freezes at 12/12
    const pMap1Late = api.buildWidgetPayload([], null, { mp: 1, wk: 13, own }, today, getDayKey, null);
    assert.equal(pMap1Late.kingdom, 'Нед. 14 · Логова 2/5');
    // Map 1 week 3 keeps classic 3/12 format
    const pMap1Early = api.buildWidgetPayload([], null, { mp: 1, wk: 2, own }, today, getDayKey, null);
    assert.equal(pMap1Early.kingdom, 'Нед. 3/12 · Логова 2/5');
});

test('Wave 7 Native Bridge: consumeWidgetActions skips sparked/failed cards & warm nd-android-shortcut dispatches immediately', async () => {
    const completed = [];
    const shortcuts = [];
    let pendingShortcut = 'voice_task';
    const { api, listeners } = loadNativeBridgeWithSmart({
        __TAURI_INTERNALS__: {
            async invoke(cmd) {
                if (cmd === 'consume_widget_actions') {
                    return [
                        { id: 10, day: '2026-12-17' }, // sparked -> must skip
                        { id: 11, day: '2026-12-17' }, // failed -> must skip
                        { id: 12, day: '2026-12-17' }  // pending -> must complete
                    ];
                }
                if (cmd === 'consume_launch_shortcut') {
                    const out = pendingShortcut;
                    pendingShortcut = '';
                    return out;
                }
                return {};
            }
        }
    });
    const cards = [
        { id: 10, name: 'Искра', spk: { w: '2026-12-14', n: 1, d: '2026-12-17' } },
        { id: 11, name: 'Срыв', lastFailDay: '2026-12-17' },
        { id: 12, name: 'Чтение' }
    ];
    api.init({
        getCards: () => cards,
        getHero: () => ({ cardHistory: {} }),
        getC3State: () => null,
        getDayKey: () => '2026-12-17',
        completeCard: (id) => completed.push(id),
        onShortcut: (act) => shortcuts.push(act)
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(completed, [12], 'only genuinely unfinished card completed from widget queue');
    assert.deepEqual(shortcuts, ['voice_task'], 'initial launch shortcut dispatched');

    // Simulate warm-launch onNewIntent event from Kotlin
    pendingShortcut = 'strongholds';
    assert.ok(Array.isArray(listeners['nd-android-shortcut']) && listeners['nd-android-shortcut'].length > 0, 'warm shortcut listener bound');
    listeners['nd-android-shortcut'][0]();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(shortcuts, ['voice_task', 'strongholds'], 'warm launcher shortcut dispatched immediately');
});

test('Wave 7 Android 3.26+ Contracts: version >= 3.26.0, warm onNewIntent, isolated snooze alarm, live widget reminder & MSK task display', () => {
    const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
    const { api } = loadNativeBridgeWithSmart();
    assert.ok(api.compareSemver(tauriVer, '3.26.0') >= 0, 'tauri.conf.json version >= 3.26.0');
    assert.ok(read('src-tauri/Cargo.toml').includes(`version = "${tauriVer}"`), 'Cargo.toml matches tauri.conf.json version');
    assert.ok(read('js/native-bridge.js').includes(`'${tauriVer}'`), 'native-bridge fallback matches tauri.conf.json version');

    const pluginKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt');
    assert.ok(pluginKt.includes('override fun onNewIntent(intent: Intent)'), 'warm-launch onNewIntent override present');
    assert.ok(pluginKt.includes('nd-android-shortcut') && pluginKt.includes('pendingShortcut'), 'warm shortcut event & buffer wired');

    const remKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt');
    assert.ok(remKt.includes('ACTION_SNOOZE_FIRE') && remKt.includes('REQ_SNOOZE_ALARM'), 'snooze uses dedicated PendingIntent');
    assert.ok(remKt.includes('am.cancel(snoozeAlarmIntent(context))'), 'cancel() clears both daily & snooze alarms');
    assert.ok(remKt.includes('Все дела закрыты! ✓'), 'reminder reflects live widget completions on same day');
    assert.ok(remKt.includes('if (!isSnoozeFire)'), 'snooze alarm does not duplicate daily scheduleNext');

    const appSrc = read('js/app.js');
    assert.ok(appSrc.includes("timeZone: 'Europe/Moscow'"), 'taskCard deadline formats consistently in MSK');
});
