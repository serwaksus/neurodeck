'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 9 Smart Habits: formatDayDigestText, copy buttons in Ritual/Insights & RU/EN resolveHotkey', () => {
    const NDSmart = require('../js/smart-habits.js');
    const today = '2026-12-17';
    const tsToday = Date.parse('2026-12-17T10:00:00+03:00');
    const getDayKey = (ts) => new Date((Number(ts) || tsToday) + 3 * 3600000).toISOString().slice(0, 10);
    const cards = [
        { id: 1, name: 'Подъём', stat: 'str', meta: '⚔ 5 мин · утро', lastCompletedAt: tsToday, streak: 12 },
        { id: 2, name: 'Зарядка', stat: 'end', meta: '⚔ 15 мин · утро', afterCardId: 1, spk: { w: '2026-12-14', n: 1, d: today } },
        { id: 3, name: 'Чтение', stat: 'int', meta: '⚔ 20 мин · вечер' }
    ];
    const hero = {
        level: 14,
        totalXp: 4250,
        dayStreak: 12,
        cardHistory: {
            '2026-12-14': { '1': true, '2': true },
            '2026-12-15': { '1': true, '2': true },
            '2026-12-16': { '1': true },
            '2026-12-17': { '1': true }
        }
    };
    const own = '1' + '0'.repeat(6) + '1' + '1' + '0'.repeat(6) + '1' + '1' + '0'.repeat(6) + '4' + '1' + '0'.repeat(6) + '5' + '6';
    const c3 = { mp: 2, wk: 14, own, ap: [2, 1, 0, 1] };

    const txt = NDSmart.formatDayDigestText(cards, hero, c3, today, getDayKey, null, tsToday);
    assert.ok(txt.includes('⚔ NeuroDeck · 17.12.2026'), 'MSK date formatted as DD.MM.YYYY');
    assert.ok(txt.includes('Привычки: 1/3') && txt.includes('Искр: 1') && txt.includes('Серия: 12 дн.'), 'habit/spark/streak counts accurate');
    assert.ok(txt.includes('Цепочки:'), 'includes 30d chain follow rate');
    assert.ok(txt.includes('Карта 2 · Нед. 15 · Логова 2/5 · ОД 4'), 'Map 2+ Kingdom summary accurate');
    assert.ok(txt.includes('ур. 14 · 4250 XP'), 'hero level & XP included');

    const rit = NDSmart.buildDayRitual(cards, hero, c3, today, getDayKey, tsToday, null);
    const ritHtml = NDSmart.buildDayRitualHtml(rit, null, null, '', 0);
    assert.ok(ritHtml.includes('data-action="copy-day-digest"'), 'Day Ritual exposes 1-tap digest copy button');

    const insHtml = NDSmart.buildInsightsHtml(cards, hero, null, null, false, tsToday);
    assert.ok(insHtml.includes('data-action="copy-day-digest"'), 'Insights panel exposes 1-tap digest copy button');
    assert.equal(NDSmart.buildInsightsHtml([], { cardHistory: {} }, null, null, false, tsToday), '', 'empty seed produces 0 HTML (0 px drift)');

    assert.deepEqual(NDSmart.resolveHotkey('1'), { kind: 'view', view: 'deck' });
    assert.deepEqual(NDSmart.resolveHotkey('5'), { kind: 'view', view: 'strongholds' });
    assert.deepEqual(NDSmart.resolveHotkey('6'), { kind: 'view', view: 'stats' });
    assert.deepEqual(NDSmart.resolveHotkey('n'), { kind: 'action', action: 'new-task' });
    assert.deepEqual(NDSmart.resolveHotkey('Т'), { kind: 'action', action: 'new-task' });
    assert.deepEqual(NDSmart.resolveHotkey('r'), { kind: 'action', action: 'day-ritual' });
    assert.deepEqual(NDSmart.resolveHotkey('К'), { kind: 'action', action: 'day-ritual' });
    assert.deepEqual(NDSmart.resolveHotkey('f'), { kind: 'action', action: 'forge-card' });
    assert.deepEqual(NDSmart.resolveHotkey('А'), { kind: 'action', action: 'forge-card' });
    assert.equal(NDSmart.resolveHotkey('z'), null);
});

test('Wave 9 Mobile AudioContext Resume: tone() and visibilitychange resume suspended AudioContext only after unlock', () => {
    let resumeCalls = 0;
    let visCb = null;
    const fakeCtx = {
        state: 'suspended',
        currentTime: 0,
        destination: {},
        resume() { resumeCalls++; this.state = 'running'; return Promise.resolve(); },
        createGain() { return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; },
        createOscillator() { return { type: 'square', frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
    };
    const sandbox = {
        console,
        setTimeout,
        clearTimeout,
        window: { AudioContext: function() { return fakeCtx; } },
        document: {
            hidden: false,
            addEventListener(ev, fn) { if (ev === 'visibilitychange') visCb = fn; }
        },
        localStorage: { getItem() { return null; }, setItem() {} }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/audio.js'), sandbox);
    const A = sandbox.NeuroDeckAudio;

    // Rule 20: before unlock, tone() MUST stay silent and never create/resume AudioContext
    A.tone('ui', 440, 0.1);
    assert.equal(resumeCalls, 0, 'silent before first user gesture');

    A.unlock();
    assert.equal(resumeCalls, 1, 'unlock resumes initial suspended context');

    // Simulate OS backgrounding suspending AudioContext
    fakeCtx.state = 'suspended';
    A.tone('ui', 440, 0.1);
    assert.equal(resumeCalls, 2, 'tone() auto-resumes suspended AudioContext after unlock');

    // Simulate returning to foreground via visibilitychange while interrupted (iOS)
    fakeCtx.state = 'interrupted';
    assert.ok(typeof visCb === 'function', 'visibilitychange listener attached');
    visCb();
    assert.equal(resumeCalls, 3, 'visibilitychange resumes interrupted AudioContext');
});

test('Wave 9 C3 Battle maneuverUsed & VPS Sync fetchSyncInfo + keyCache wipe', async () => {
    const D = require('../js/campaign3/c3-data.js');
    const M = require('../js/campaign3/c3-model.js');
    const B = require('../js/campaign3/c3-battle.js');

    const s = M.newState('2026-12-17');
    s.heroes[0].army.t1 = 12;
    const bt = B.createBattle(s, 0, 1, null, [], { mode: 'assault' });
    bt.phase = 2;
    bt.maneuverLeft = 2;
    const targetReg = bt.pRegs[0];
    const destFlank = (targetReg.flank + 1) % 3;
    const mRes = B.maneuverFlank(bt, targetReg.id, destFlank);
    assert.equal(mRes.ok, true);
    assert.equal(bt.maneuverLeft, 1, 'still 1 maneuver remaining');
    assert.equal(bt.maneuverUsed, true, 'maneuverUsed flagged on first maneuver');
    bt.phase = 3;
    B.stepPhase(bt, 'retreat');
    assert.equal(bt.outcome.maneuverUsed, true, 'outcome preserves maneuverUsed even with 1 maneuver left');

    // VPS sync fetchSyncInfo
    const tok = 'a'.repeat(64);
    const calls = [];
    const store = { nd_vps_sync_token: tok };
    const statusEl = { textContent: '' };
    const sandbox = {
        console,
        Date,
        Promise,
        setTimeout,
        clearTimeout,
        localStorage: {
            getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
            setItem(k, v) { store[k] = String(v); },
            removeItem(k) { delete store[k]; }
        },
        document: { getElementById(id) { return id === 'vpsSyncStatus' ? statusEl : null; } },
        fetch(url, opts) {
            calls.push({ url, method: opts && opts.method });
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ hasSave: true, updatedAt: Date.parse('2026-12-17T10:30:00Z'), encrypted: true, sizeBytes: 4096 })
            });
        }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/vps-sync.js'), sandbox);
    const info = await sandbox.NDVpsSync.fetchSyncInfo();
    assert.equal(info.hasSave, true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/v1/sync/info'));
    assert.ok(statusEl.textContent.includes('синк'), 'renderSection refreshed with live timestamp from /v1/sync/info');
    assert.ok(read('js/vps-sync.js').includes('keyCache = Object.create(null)'), 'setToken/unlink clear keyCache');
});

test('Wave 9 Android 3.27+ Contracts & Double-Escape / Battle UI / Storage Hardening', () => {
    const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
    const parts = String(tauriVer).split('.').map(Number);
    assert.ok(parts[0] > 3 || (parts[0] === 3 && parts[1] >= 27), 'tauri.conf.json version >= 3.27.0');
    assert.ok(read('src-tauri/Cargo.toml').includes(`version = "${tauriVer}"`));
    assert.ok(read('js/native-bridge.js').includes(`'${tauriVer}'`));
    assert.ok(read('js/native-bridge.js').includes('native-upd-link'), 'clickable APK download link rendered');

    const modelsRs = read('src-tauri/plugins/neurodeck-android/src/models.rs');
    assert.ok(modelsRs.includes('pub pending: Option<u32>'), 'Rust WidgetPayload supports pending count');

    const pluginKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt');
    assert.ok(pluginKt.includes('var pending: Int? = null') && pluginKt.includes('root.put("pending"'), 'Kotlin plugin persists pending count safely');

    const widgetKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt');
    assert.ok(widgetKt.includes('stripTransientPrefix'), 'widget strips stale ✕/⛓ prefixes on midnight rollover');
    assert.ok(widgetKt.includes('isSkipped -> name'), 'widget avoids double ✓ ✕ prefix on skipped cards');
    assert.ok(widgetKt.includes('state.has("pending")'), 'widget tracks pending count on local 1-tap completions');

    const remKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt');
    assert.ok(remKt.includes('wObj.has("pending")'), 'reminder receiver honors pending count excluding honest skips');
    assert.ok(remKt.includes('if (hasRemaining)'), 'reminder omits +1h snooze button when all habits are already done');
    assert.ok(remKt.includes('stripTransientPrefix(') || remKt.includes('removePrefix("✕ ").removePrefix("⛓ ")'), 'reminder quick-action strips stale prefixes');

    const appSrc = read('js/app.js');
    assert.ok(appSrc.includes("if (document.querySelector('#confirmOverlay.show')) return;"), 'Escape respects active confirmOverlay');
    assert.ok(appSrc.includes('e.stopImmediatePropagation()'), 'Escape prevents double-handling across app.js and campaign3.js');
    assert.ok(appSrc.includes('NDSmart.resolveHotkey'), 'power-user keyboard shortcuts wired');

    const c3Src = read('js/ui/campaign3.js');
    assert.ok(c3Src.includes("if (ev.defaultPrevented || document.querySelector('#confirmOverlay.show')) return;"), 'campaign3 Escape honors defaultPrevented & confirmOverlay');
    assert.ok(c3Src.includes('else if (dosEl) openDossier(false);'), 'campaign3 Escape also closes dossier sheet');

    const bUiSrc = read('js/ui/c3-battle-ui.js');
    assert.ok(bUiSrc.includes('var stCard1 = el && el.querySelector'), 'c3-battle-ui guards scrollTop after render()');
    assert.ok(bUiSrc.includes("fld.classList.remove('is-clash')"), 'clash animation classes cleaned cleanly on timeout');

    const storageSrc = read('js/storage.js');
    assert.ok(storageSrc.includes("clearSurplusChunks(chunks.length, chunkPrefix, prevMeta);\nupdateSyncBadge('synced');"), 'saveToCloud marks syncBadge synced on success');
});
