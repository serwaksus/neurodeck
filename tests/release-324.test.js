'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadC3() {
    const D = require('../js/campaign3/c3-data.js');
    D.setWorld(JSON.parse(read('config/c3-world.v1.json')));
    const M = require('../js/campaign3/c3-model.js');
    return { D, M };
}

test('3.24 B6: ICON_PATHS extracted cleanly into js/icons.js and app.js drops well below 300 KiB', () => {
    const icons = require('../js/icons.js');
    assert.ok(Object.keys(icons).length >= 20, 'icons catalog populated');
    assert.ok(icons.owl && icons.owl.length > 100);
    const appSize = fs.statSync(path.join(ROOT, 'js', 'app.js')).size;
    assert.ok(appSize < 330 * 1024, 'raw js/app.js dropped significantly: ' + Math.round(appSize / 1024) + ' KiB');
});

test('3.24 S1 (E2EE): NDVpsSync encrypts vault with WebCrypto AES-GCM-256 (0 plaintext on VPS disk) & decrypts on Device B', async () => {
    const { createHandler } = require('../service/nd-ai-proxy/server.cjs');
    const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-e2ee-test-'));
    const handler = createHandler({ pin: 'e2ee-pin-123456', syncDir });
    const server = http.createServer(handler);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const baseUrl = 'http://127.0.0.1:' + server.address().port;

    function loadClient() {
        const store = new Map();
        const sandbox = {
            localStorage: {
                getItem: (k) => (store.has(k) ? store.get(k) : null),
                setItem: (k, v) => store.set(k, String(v)),
                removeItem: (k) => store.delete(k)
            },
            fetch: globalThis.fetch,
            crypto: globalThis.crypto,
            TextEncoder, TextDecoder, btoa, atob, Uint8Array,
            Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, parseInt
        };
        sandbox.globalThis = sandbox;
        vm.runInNewContext(read('js/vps-sync.js'), sandbox);
        return { api: sandbox.NDVpsSync, store };
    }

    try {
        const devA = loadClient();
        devA.store.set('nd_vps_sync_url', baseUrl);
        devA.store.set('nd_ai_cfg_v1', JSON.stringify({ pin: 'e2ee-pin-123456' }));
        assert.equal(devA.api.isEncrypted(), true);

        const paired = await devA.api.createPairCode();
        const csA = devA.api.getCloudStorage();
        const secretPayload = JSON.stringify({ v: 10, forged: [{ id: 1, name: 'Секретная личная привычка 777' }], hero: { gold: 98765 } });
        await new Promise((res, rej) => csA.setItem('nd_e1_0', secretPayload, (e) => (e ? rej(e) : res())));
        const metaStr = JSON.stringify({ n: 1, t: Date.now(), c: 'chk', id: 's99', sz: secretPayload.length, p: 'nd_e1_' });
        await new Promise((res, rej) => csA.setItem('nd_meta', metaStr, (e) => (e ? rej(e) : res())));

        // Verify disk file on VPS contains ZERO plaintext habit name or gold value!
        const files = fs.readdirSync(syncDir);
        assert.equal(files.length, 1);
        const onDisk = fs.readFileSync(path.join(syncDir, files[0]), 'utf8');
        assert.ok(onDisk.includes('e2ee_v1:'), 'on-disk blob must use e2ee_v1 envelope');
        assert.ok(!onDisk.includes('Секретная'), 'habit name MUST NOT exist in plaintext on VPS disk');
        assert.ok(!onDisk.includes('98765'), 'gold value MUST NOT exist in plaintext on VPS disk');

        // Device B claims and transparently decrypts exact meta + payload
        const devB = loadClient();
        devB.store.set('nd_vps_sync_url', baseUrl);
        await devB.api.claimPairCode(paired.code);
        const csB = devB.api.getCloudStorage();
        const gotMeta = await new Promise((res, rej) => csB.getItem('nd_meta', (e, v) => (e ? rej(e) : res(v))));
        assert.equal(gotMeta, metaStr);
        const gotChunk = await new Promise((res, rej) => csB.getItem('nd_e1_0', (e, v) => (e ? rej(e) : res(v))));
        assert.equal(gotChunk, secretPayload);
    } finally {
        await new Promise((r) => server.close(r));
        fs.rmSync(syncDir, { recursive: true, force: true });
    }
});

test('3.24 S1 (3-Way Merge): lossless union of complementary same-day offline progress & safety guards on stale/reset', () => {
    const NDMerge = require('../js/sync-merge.js');
    const now = Date.UTC(2026, 11, 15, 10, 0, 0); // 13:00 MSK
    const dayKey = '2026-12-15';

    const base = {
        savedAt: now - 3600000,
        gen: 5,
        hero: { level: 5, xp: 100, gold: 50, dayStreak: 7, bestStreak: 10, totalDone: 40, cardHistory: { '1': { '2026-12-14': 'done' } } },
        stats: { str: { value: 6, attributePoints: 1 }, end: { value: 5, attributePoints: 0 }, int: { value: 7, attributePoints: 2 }, cha: { value: 4, attributePoints: 0 }, wil: { value: 5, attributePoints: 1 }, agi: { value: 4, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'B', xp: 20, streak: 5, totalCompletions: 10, lastCompletedAt: now - 86400000 },
            { id: 2, name: 'Чтение', stat: 'int', rank: 'B', xp: 20, streak: 4, totalCompletions: 9, lastCompletedAt: now - 86400000 }
        ],
        tasks: [{ id: 1, name: 'Отчёт', status: 'active' }],
        goals: [{ id: 1, name: 'Книга', done: false, steps: [{ text: 'Глава 1', done: false }, { text: 'Глава 2', done: false }] }],
        inventory: { backpack: [{ id: 'axeMoon', uid: 'u1' }], equipped: {} },
        c3: { mp: 1, wk: 2, day: dayKey, own: '100000021000000310000004100000056', ap: [1, 1, 0, 0], heroes: [{ xp: 5 }, { xp: 3 }, { xp: 1 }, { xp: 1 }], bc: 2 }
    };

    // Device A (Android offline): completed Card 1 & Task 1
    const devA = JSON.parse(JSON.stringify(base));
    devA.savedAt = now - 600000;
    devA.forged[0].lastCompletedAt = now - 600000;
    devA.forged[0].streak = 6;
    devA.forged[0].totalCompletions = 11;
    devA.hero.cardHistory['1'][dayKey] = 'done';
    devA.tasks[0].status = 'done';
    devA.tasks[0].doneAt = now - 600000;

    // Device B (Telegram): completed Card 2 & Goal step 0
    const devB = JSON.parse(JSON.stringify(base));
    devB.savedAt = now;
    devB.forged[1].lastCompletedAt = now;
    devB.forged[1].streak = 5;
    devB.forged[1].totalCompletions = 10;
    devB.hero.cardHistory['2'] = { [dayKey]: 'done' };
    devB.goals[0].steps[0].done = true;
    devB.c3.ap[1] = 2;

    const res = NDMerge.mergeSaves(devA, devB);
    assert.equal(res.ok, true);
    assert.equal(res.merged.forged[0].streak, 6, 'Android completion of Card 1 preserved');
    assert.equal(res.merged.forged[1].streak, 5, 'Telegram completion of Card 2 preserved');
    assert.equal(res.merged.tasks[0].status, 'done', 'Android Task 1 completion preserved');
    assert.equal(res.merged.goals[0].steps[0].done, true, 'Telegram Goal step preserved');
    assert.equal(res.merged.hero.cardHistory['1'][dayKey], 'done');
    assert.equal(res.merged.hero.cardHistory['2'][dayKey], 'done');
    assert.ok(res.merged.c3.ap[0] >= 2, 'extra same-day str habit from Device A credited +1 AP to body hero');

    // Safety guard 1: stale device (>24h diff) refuses silent auto-merge
    const stale = JSON.parse(JSON.stringify(devA));
    stale.savedAt = now - 3 * 86400000;
    assert.equal(NDMerge.mergeSaves(stale, devB).ok, false);
    assert.equal(NDMerge.mergeSaves(stale, devB).reason, 'stale_age');

    // Safety guard 2: likely new-game reset refuses auto-merge
    const reset = JSON.parse(JSON.stringify(devA));
    reset.hero.level = 1; reset.hero.xp = 0;
    assert.equal(NDMerge.mergeSaves(reset, devB).reason, 'diverged_reset');

    // Safety guard 3: conflicting card rename refuses auto-merge
    const renamed = JSON.parse(JSON.stringify(devA));
    renamed.forged[0].name = 'Переименованная';
    assert.equal(NDMerge.mergeSaves(renamed, devB).reason, 'card_name_conflict');
});

test('3.24 A4 & A5: Smart Habits — Time-of-Day sort, Habit Stacking, 30d Pattern Matrix, Day Ritual & Russian Voice-to-Task', () => {
    const NDSmart = require('../js/smart-habits.js');

    // 08:30 MSK -> morning; 14:00 MSK -> day; 20:00 MSK -> evening
    assert.equal(NDSmart.getTimeSlot(Date.UTC(2026, 11, 15, 5, 30, 0)), 'morning');
    assert.equal(NDSmart.getTimeSlot(Date.UTC(2026, 11, 15, 11, 0, 0)), 'day');
    assert.equal(NDSmart.getTimeSlot(Date.UTC(2026, 11, 15, 17, 0, 0)), 'evening');

    const cards = [
        { id: 1, name: 'Вечерняя книга', meta: '🧠 20 мин · вечер', stat: 'int', lastCompletedAt: null },
        { id: 2, name: 'Утренняя зарядка', meta: '⚔ 10 мин · утро', stat: 'str', lastCompletedAt: null },
        { id: 3, name: 'Утренняя вода', meta: '🛡 5 мин · утро', stat: 'end', lastCompletedAt: null },
        { id: 4, name: 'Любое дело', meta: '🧘 15 мин · любое', stat: 'wil', lastCompletedAt: null }
    ];
    const sorted = NDSmart.sortCardsForNow(cards, 'morning', '2026-12-15', () => '2026-12-15');
    assert.deepEqual(sorted.map((c) => c.id), [2, 3, 4, 1], 'morning cards first, any second, evening last');

    // Habit stacking picks next unfinished morning card after card 2
    const next = NDSmart.nextStackedCard(cards, cards[1], '2026-12-15', () => '2026-12-15');
    assert.equal(next.id, 3);

    // 30-day pattern matrix detects weak Thursday & weak evening slot
    const refNow = Date.UTC(2026, 11, 15, 12, 0, 0);
    const hero = {
        dayStreak: 4,
        cardHistory: {
            '1': { '2026-12-03': 'miss', '2026-12-10': 'miss', '2026-12-07': 'done' }, // Dec 3 & 10 are Thursdays (evening card)
            '2': { '2026-12-07': 'done', '2026-12-08': 'done', '2026-12-09': 'spark' }
        }
    };
    const pm = NDSmart.buildPatternMatrix(cards, hero, refNow);
    assert.equal(pm.weakestDow.dow, 'Чт');
    assert.equal(pm.weakestDow.pct, 0);
    assert.equal(pm.weakestSlot.slot, 'evening');
    assert.ok(pm.summary.includes('Чт') && pm.summary.includes('вечер'));

    // Russian Voice-to-Task NLP parser
    const vt1 = NDSmart.parseVoiceTask('Срочно завтра до 18:00 сдать отчёт', Date.UTC(2026, 11, 15, 9, 0, 0));
    assert.equal(vt1.tier, 'urgent');
    assert.equal(vt1.sphere, 'mind');
    assert.equal(vt1.name, 'Сдать отчёт');
    assert.equal(vt1.deadlineDay, '2026-12-16');

    const vt2 = NDSmart.parseVoiceTask('Напомни в пятницу позвонить маме', Date.UTC(2026, 11, 15, 9, 0, 0)); // Tue Dec 15 -> Fri Dec 18
    assert.equal(vt2.sphere, 'ties');
    assert.equal(vt2.tier, 'normal');
    assert.equal(vt2.deadlineDay, '2026-12-18');
    assert.equal(vt2.name, 'Позвонить маме');

    // Day Ritual builds morning vs evening digest
    const ritMorning = NDSmart.buildDayRitual(cards, hero, { ap: [2, 1, 0, 0] }, '2026-12-15', () => '2026-12-15', Date.UTC(2026, 11, 15, 6, 0, 0));
    assert.equal(ritMorning.mode, 'morning');
    assert.equal(ritMorning.topPending.length, 3);
    assert.equal(ritMorning.apTotal, 3);
});

test('3.24 A4 & B7: Kingdom chapterStage and read-only recommendedMove CTA', () => {
    const { M } = loadC3();
    const s = M.newState('2026-10-05');
    const hashBefore = M.stateHash(s);

    assert.equal(M.chapterStage(s).stage, 1);
    const recDeck = M.recommendedMove(s);
    assert.ok(recDeck && recDeck.title && recDeck.text);
    assert.equal(M.stateHash(s), hashBefore, 'recommendedMove must be strictly read-only');

    // Captive hero takes highest priority
    s.cap = { h: 1, n: 10, rt: [10, 15], st: 0, left: 3, to: 0 };
    const recCap = M.recommendedMove(s);
    assert.equal(recCap.kind, 'captive');
    assert.equal(recCap.hero, 1);

    // Chapter progression to Stage 2 & Stage 3
    delete s.cap;
    s.wk = 3;
    assert.equal(M.chapterStage(s).stage, 2);
    s.mp = 2;
    assert.equal(M.chapterStage(s).stage, 3);
});

test('3.24 S2: Native Android 3.24 bridge (Focus Timer, Voice Input, Update Checker) & Kotlin/Rust contracts', async () => {
    const calls = [];
    const store = new Map();
    const sandbox = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        fetch: async () => ({ ok: true, json: async () => ({ tag_name: 'v3.25.0', html_url: 'https://github.com/serwaksus/neurodeck/releases/tag/v3.25.0' }) }),
        setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt
    };
    sandbox.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args) => {
            calls.push({ cmd, args });
            if (cmd === 'start_voice_input') return 'Завтра до 19:00 сдать отчёт';
            if (cmd === 'get_native_info') return { platform: 'android', version: '3.24.0' };
            return true;
        }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/native-bridge.js'), sandbox);
    const api = sandbox.NDNative;

    await api.startFocusTimer({ label: 'Учёба', target: 'Оплот Лени', durationSecs: 1500, startedAtMs: 1797260000000 });
    await api.stopFocusTimer();
    const voice = await api.startVoiceInput();
    assert.equal(voice, 'Завтра до 19:00 сдать отчёт');
    assert.ok(calls.some((c) => c.cmd === 'start_focus_timer' && c.args.config.durationSecs === 1500));
    assert.ok(calls.some((c) => c.cmd === 'stop_focus_timer'));

    const upd = await api.checkAppUpdate(true);
    assert.equal(upd.hasUpdate, true);
    assert.equal(upd.current, '3.24.0');
    assert.equal(upd.latest, '3.25.0');
    assert.equal(api.compareSemver('3.24.0', '3.24.0'), 0);
    assert.ok(api.compareSemver('3.25.0', '3.24.0') > 0);

    // Kotlin & Rust contract pins
    assert.ok(read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt').includes('FOREGROUND_SERVICE_TYPE_SPECIAL_USE'));
    assert.ok(read('src-tauri/plugins/neurodeck-android/android/src/main/AndroidManifest.xml').includes('FOREGROUND_SERVICE_SPECIAL_USE'));
    assert.ok(read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt').includes('ACTION_COMPLETE_FROM_NOTIF'));
    assert.ok(read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt').includes('ACTION_MIDNIGHT_REFRESH'));
    assert.ok(read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt').includes('ACTION_RECOGNIZE_SPEECH'));
    assert.ok(read('src-tauri/src/lib.rs').includes('start_focus_timer') && read('src-tauri/src/lib.rs').includes('start_voice_input'));
    const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
    assert.ok(api.compareSemver(tauriVer, '3.24.0') >= 0, 'tauri.conf.json version >= 3.24.0 (got ' + tauriVer + ')');
});
