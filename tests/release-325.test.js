'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadC3() {
    const D = require('../js/campaign3/c3-data.js');
    D.setWorld(JSON.parse(read('config/c3-world.v1.json')));
    const M = require('../js/campaign3/c3-model.js');
    return { D, M };
}

test('3.25 Merge: wall-clock-independent same-day AP credit, real cardHistory[day][id], equipped-vs-backpack dedup, spk/guardDays & DM sync', () => {
    const NDMerge = require('../js/sync-merge.js');
    // Historical date far in the past so Date.now() is on a different day
    const pastTs = Date.UTC(2025, 4, 10, 10, 0, 0); // 2025-05-10 13:00 MSK
    const dayKey = '2025-05-10';

    const devA = {
        savedAt: pastTs - 120000,
        gen: 10,
        hero: {
            level: 6, xp: 80, totalXp: 1200, gold: 40, dayStreak: 8, consecutivePerfectDays: 3, streakShields: 2,
            lastActiveDay: dayKey, dailyCompletions: 2, dayStatCounts: { str: 2 },
            cardHistory: { '2025-05-10': { '1': true } },
            tower: { floor: 5, lastFloorDay: dayKey },
            bosses: { defeated: [1], introSeen: [1, 2], activeNum: 2, phase: 1 }
        },
        stats: { str: { value: 6, attributePoints: 2 }, end: { value: 5, attributePoints: 0 }, int: { value: 6, attributePoints: 0 }, cha: { value: 4, attributePoints: 0 }, wil: { value: 5, attributePoints: 0 }, agi: { value: 4, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'B', mastery: 4, masteryThreshold: 7, streak: 6, lastCompletedAt: pastTs - 120000, lastFailDay: null, guardDays: ['2025-05-08'] },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', mastery: 2, masteryThreshold: 7, streak: 3, lastCompletedAt: pastTs - 86400000, spk: { w: '2025-05-05', n: 1, d: dayKey } }
        ],
        tasks: [],
        goals: [],
        inventory: {
            equipped: { weapon: { id: 'swordDiscipline', uid: 'eq1' } },
            backpack: [{ id: 'axeMoon', uid: 'bp1' }]
        },
        c3: { mp: 1, wk: 2, day: dayKey, own: '100000021000000310000004100000056', ap: [2, 0, 0, 0], apDay: [2, 0, 0, 0], heroes: [{ xp: 4 }, { xp: 2 }, { xp: 1 }, { xp: 1 }], bc: 2 },
        dm: { map: 1, act: 2, sageFate: 'intercept', stance: { iron: 2, guile: 0, vow: 1 }, trust: [2, 1, 0, 0], seen: { 'm1_act1': 'a' }, wkSeen: { '1:1': 'wk_tax' }, facts: [{ day: '2025-05-09', act: 1, tag: 't1', text: 'Факт А' }] }
    };

    const devB = {
        savedAt: pastTs,
        gen: 10,
        hero: {
            level: 6, xp: 95, totalXp: 1250, gold: 55, dayStreak: 8, consecutivePerfectDays: 2, streakShields: 1,
            lastActiveDay: dayKey, dailyCompletions: 1, dayStatCounts: { int: 1 },
            cardHistory: { '2025-05-10': { '3': true } },
            tower: { floor: 4, lastFloorDay: '2025-05-09' },
            bosses: { defeated: [1, 2], introSeen: [1, 2, 3], activeNum: 2, phase: 2 }
        },
        stats: { str: { value: 6, attributePoints: 1 }, end: { value: 5, attributePoints: 0 }, int: { value: 6, attributePoints: 1 }, cha: { value: 4, attributePoints: 0 }, wil: { value: 5, attributePoints: 0 }, agi: { value: 4, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'B', mastery: 3, masteryThreshold: 7, streak: 5, lastCompletedAt: pastTs - 86400000, lastFailDay: dayKey, guardDays: ['2025-05-09'] },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', mastery: 2, masteryThreshold: 7, streak: 3, lastCompletedAt: pastTs - 86400000 },
            { id: 3, name: 'Медитация', stat: 'wil', rank: 'C', mastery: 1, masteryThreshold: 7, streak: 1, lastCompletedAt: pastTs }
        ],
        tasks: [],
        goals: [],
        inventory: {
            equipped: { weapon: { id: 'swordDiscipline', uid: 'eq1' } },
            // Device B still has swordDiscipline in backpack (stale) + ringInsight
            backpack: [{ id: 'swordDiscipline', uid: 'bp_dup' }, { id: 'ringInsight', uid: 'bp2' }]
        },
        c3: { mp: 1, wk: 2, day: dayKey, own: '100000021000000310000004100000056', ap: [1, 0, 1, 0], apDay: [1, 0, 1, 0], heroes: [{ xp: 4 }, { xp: 2 }, { xp: 2 }, { xp: 1 }], bc: 3 },
        dm: { map: 1, act: 2, sageFate: '', stance: { iron: 1, guile: 3, vow: 0 }, trust: [0, 0, -2, 1], seen: { 'm1_act2': 'b' }, wkSeen: { '1:2': 'wk_drought' }, facts: [{ day: '2025-05-10', act: 2, tag: 't2', text: 'Факт Б' }] }
    };

    const res = NDMerge.mergeSaves(devA, devB);
    assert.equal(res.ok, true);
    const m = res.merged;
    // C3 from devB (higher bc=3), extra str card 1 from devA credited to ap[0] and apDay[0]
    assert.equal(m.c3.ap[0], 2, 'historical same-day str habit credited +1 AP independent of Date.now()');
    assert.equal(m.c3.apDay[0], 2, 'apDay updated alongside ap');
    // Real cardHistory[day][id] union
    assert.equal(m.hero.cardHistory['2025-05-10']['1'], true);
    assert.equal(m.hero.cardHistory['2025-05-10']['3'], true);
    // Card 1: mastery=4, lastFailDay cleared because completed same day on devA, guardDays union
    const c1 = m.forged.find((c) => c.id === 1);
    assert.equal(c1.mastery, 4);
    assert.equal(c1.lastFailDay, null);
    assert.deepEqual(c1.guardDays, ['2025-05-08', '2025-05-09']);
    // Card 2: spk preserved
    const c2 = m.forged.find((c) => c.id === 2);
    assert.equal(c2.spk.d, dayKey);
    // Equipped item MUST NOT be duplicated in backpack
    const bpIds = m.inventory.backpack.map((i) => i.id).sort();
    assert.deepEqual(bpIds, ['axeMoon', 'ringInsight'], 'equipped swordDiscipline excluded from merged backpack');
    // HERO real fields merged monotonically
    assert.equal(m.hero.totalXp, 1250);
    assert.equal(m.hero.consecutivePerfectDays, 3);
    assert.equal(m.hero.streakShields, 2);
    assert.equal(m.hero.dailyCompletions, 2);
    assert.deepEqual(m.hero.dayStatCounts, { str: 2, int: 1 });
    assert.equal(m.hero.tower.floor, 5);
    assert.deepEqual(m.hero.bosses.defeated, [1, 2]);
    // DM 3.0 memory merged without split-brain
    assert.equal(m.dm.sageFate, 'intercept');
    assert.deepEqual(m.dm.stance, { iron: 2, guile: 3, vow: 1 });
    assert.deepEqual(m.dm.trust, [2, 1, -2, 1]);
    assert.equal(m.dm.seen.m1_act1, 'a');
    assert.equal(m.dm.seen.m1_act2, 'b');
    assert.equal(m.dm.facts.length, 2);
});

test('3.25 Smart Habits: buildPatternMatrix works on REAL cardHistory[dayKey][cardId] + card.spk + schedule awareness', () => {
    const NDSmart = require('../js/smart-habits.js');
    const Sched = require('../js/schedule.js');
    const refNow = Date.UTC(2026, 11, 15, 12, 0, 0); // Tue 2026-12-15
    const cards = [
        { id: 101, name: 'Утренняя зарядка', meta: '⚔ 10 мин · утро', stat: 'str', lastCompletedAt: null },
        { id: 102, name: 'Вечерняя книга', meta: '🧠 20 мин · вечер', stat: 'int', lastCompletedAt: null, spk: { w: '2026-12-14', n: 1, d: '2026-12-14' } },
        { id: 103, name: 'Спорт 2 раза в неделю', meta: '🛡 30 мин · день', stat: 'end', schedule: { type: 'weekly', target: 2 }, wkKey: '2026-12-14', wkDays: [1, 2], lastCompletedAt: null }
    ];
    // REAL production schema: hero.cardHistory[dayKey][cardId] = true
    const hero = {
        dayStreak: 5,
        cardHistory: {
            '2026-12-03': { '101': true }, // Thu: 101 done, 102 missed
            '2026-12-10': { '101': true }, // Thu: 101 done, 102 missed
            '2026-12-07': { '101': true, '102': true }, // Mon: both done
            '2026-12-14': { '101': true, '103': true }, // Mon: 101+103 done, 102 sparked via card.spk!
            '2026-12-15': { '103': true } // Tue: 103 completed 2/2 for week
        }
    };
    const pm = NDSmart.buildPatternMatrix(cards, hero, refNow, Sched);
    assert.equal(pm.daysTracked, 5, 'tracks all 5 real-schema days');
    assert.ok(pm.totalEntries >= 10);
    assert.ok(pm.overallPct > 0 && pm.overallPct <= 100);
    assert.equal(pm.weakestSlot.slot, 'evening', 'evening card missed on Thursdays detected');
    assert.ok(pm.sparkRate > 0, 'counts real card.spk sparks');
    assert.ok(pm.summary.includes('30д: 5 дн.'));

    // Day Ritual respects schedule & real card.spk
    const ritCards = [
        { id: 101, name: 'Зарядка', meta: '⚔ 10 мин · утро', stat: 'str', lastCompletedAt: refNow },
        { id: 102, name: 'Книга', meta: '🧠 20 мин · вечер', stat: 'int', lastCompletedAt: null, spk: { w: '2026-12-14', n: 1, d: '2026-12-15' } },
        { id: 103, name: 'Спорт 2/нед', meta: '🛡 30 мин · день', stat: 'end', schedule: { type: 'weekly', target: 2 }, lastCompletedAt: null },
        { id: 104, name: 'Прогулка', meta: '🧘 15 мин · вечер', stat: 'wil', lastCompletedAt: null }
    ];
    const heroRit = { dayStreak: 5, cardHistory: { '2026-12-14': { '103': true }, '2026-12-15': { '101': true } } };
    // Card 103 has 1/2 done before today so still planned, let's give it 2/2 before today to test off-day filtering
    heroRit.cardHistory['2026-12-14']['103'] = true;
    const weeklyDoneCard = { id: 105, name: 'Бассейн 1/нед', meta: '🛡 40 мин · день', stat: 'end', schedule: { type: 'weekly', target: 1 }, lastCompletedAt: Date.UTC(2026, 11, 14, 10, 0, 0) };
    heroRit.cardHistory['2026-12-14']['105'] = true;
    const rit = NDSmart.buildDayRitual(ritCards.concat([weeklyDoneCard]), heroRit, { ap: [1, 0, 0, 0] }, '2026-12-15', (ts) => new Date(ts + 3 * 3600000).toISOString().slice(0, 10), refNow, Sched);
    assert.equal(rit.sparkCount, 1, 'real card.spk counted in Day Ritual');
    assert.ok(!rit.topPending.some((c) => c.id === 102), 'sparked card not listed as pending');
    assert.ok(!rit.topPending.some((c) => c.id === 105), 'weekly-complete card not listed as pending');

    // nextStackedCard skips sparked & weekly-complete cards
    const stacked = NDSmart.nextStackedCard([ritCards[0], ritCards[1], weeklyDoneCard, ritCards[3]], ritCards[0], '2026-12-15', (ts) => new Date(ts + 3 * 3600000).toISOString().slice(0, 10), Sched, heroRit.cardHistory);
    assert.equal(stacked.id, 104);
});

test('3.25 Voice NLP: rejects quantities, parses Russian AM/PM, Cyrillic ч, time-of-day phrases & relative dates', () => {
    const NDSmart = require('../js/smart-habits.js');
    const refNow = Date.UTC(2026, 11, 15, 9, 0, 0); // Tue 2026-12-15 12:00 MSK

    // Quantity anti-false-positive
    const q1 = NDSmart.parseVoiceTask('Купить молоко в 2 литра', refNow);
    assert.equal(q1.deadline, null, '"в 2 литра" must NOT parse as 02:00');
    assert.equal(q1.name, 'Купить молоко в 2 литра');

    const q2 = NDSmart.parseVoiceTask('Разбить задачу на 3 этапа до 5 штук', refNow);
    assert.equal(q2.deadline, null, '"до 5 штук" must NOT parse as 05:00');
    assert.equal(q2.name, 'Разбить задачу на 3 этапа до 5 штук');

    // Russian AM/PM ("в 7 вечера" -> 19:00 MSK)
    const pm7 = NDSmart.parseVoiceTask('Завтра в 7 вечера пробежка', refNow);
    assert.equal(pm7.sphere, 'body');
    assert.equal(pm7.deadlineDay, '2026-12-16');
    assert.equal(new Date(pm7.deadline + 3 * 3600000).getUTCHours(), 19);
    assert.equal(pm7.name, 'Пробежка');

    // Cyrillic "15 ч"
    const ch15 = NDSmart.parseVoiceTask('В 15 ч отправить письмо', refNow);
    assert.equal(ch15.sphere, 'mind');
    assert.equal(ch15.deadlineDay, '2026-12-15');
    assert.equal(new Date(ch15.deadline + 3 * 3600000).getUTCHours(), 15);
    assert.equal(ch15.name, 'Отправить письмо');

    // "До конца дня" -> today 23:00 MSK
    const eod = NDSmart.parseVoiceTask('До конца дня закрыть баг', refNow);
    assert.equal(eod.deadlineDay, '2026-12-15');
    assert.equal(new Date(eod.deadline + 3 * 3600000).getUTCHours(), 23);
    assert.equal(eod.sphere, 'mind');
    assert.equal(eod.name, 'Закрыть баг');

    // "Через неделю" -> +7d
    const week = NDSmart.parseVoiceTask('Через неделю проверить релиз', refNow);
    assert.equal(week.deadlineDay, '2026-12-22');
    assert.equal(week.name, 'Проверить релиз');

    // "На выходных" -> upcoming Saturday 2026-12-19 12:00 MSK
    const wknd = NDSmart.parseVoiceTask('На выходных сходить в зал', refNow);
    assert.equal(wknd.deadlineDay, '2026-12-19');
    assert.equal(new Date(wknd.deadline + 3 * 3600000).getUTCHours(), 12);
    assert.equal(wknd.sphere, 'body');
    assert.equal(wknd.name, 'Сходить в зал');

    // Empty / whitespace
    assert.equal(NDSmart.parseVoiceTask('   '), null);
});

test('3.25 State Guards & DM Sync: deep hero sanitization blocks proto/arrays, NDAI exportDmSync is 0B when idle and merges across devices', () => {
    const SG = require('../js/state-guards.js');
    const dirty = JSON.parse('{"name":"Герой","cardHistory":{"2026-12-15":{"101":true,"bad":"<script>"},"__proto__":{"polluted":true},"junk":"nope"},"streakMilestones":["bad"],"dailyUniqueStats":{"str":2,"evil":99,"2026-12-15":{"int":true,"hack":true}},"lastWeeklyReport":{"week":5,"arr":[1,2],"obj":{"a":1},"summary":"ok"},"sparkWeek":{"wk":"2026-12-14","byCard":{"101":2,"bad":9}}}');
    const clean = SG.sanitizeHero(dirty);
    assert.deepEqual(clean.cardHistory, { '2026-12-15': { '101': true } });
    assert.deepEqual(clean.streakMilestones, {});
    assert.deepEqual(clean.dailyUniqueStats, { str: 2, '2026-12-15': { int: true } });
    assert.deepEqual(clean.lastWeeklyReport, { week: 5, summary: 'ok' });
    assert.deepEqual(clean.sparkWeek, { wk: '2026-12-14', byCard: { '101': 2 } });

    // Clean hero without sparkWeek does NOT grow a sparkWeek property
    const minimal = SG.sanitizeHero({ name: 'A' });
    assert.equal('sparkWeek' in minimal, false);

    // NDAI exportDmSync / importDmSync
    function loadAi() {
        const store = new Map();
        const sandbox = {
            localStorage: {
                getItem: (k) => (store.has(k) ? store.get(k) : null),
                setItem: (k, v) => store.set(k, String(v)),
                removeItem: (k) => store.delete(k)
            },
            Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt, RegExp
        };
        sandbox.globalThis = sandbox;
        vm.runInNewContext(read('js/ai-oracle.js'), sandbox);
        return sandbox.NDAI;
    }
    const aiA = loadAi();
    assert.equal(aiA.exportDmSync(), null, 'idle DM exports null (0 bytes in save)');
    aiA.recordDmFact('m1_s1', 'Герой выбрал сталь', 'iron', 2);
    const exported = aiA.exportDmSync();
    assert.ok(exported && exported.act === 2 && exported.facts.length === 1);

    const aiB = loadAi();
    assert.equal(aiB.importDmSync(exported), true);
    const memB = aiB.getDmMemory();
    assert.equal(memB.act, 2);
    assert.equal(memB.facts[0].text, 'Герой выбрал сталь');
});

test('3.25 Kingdom: recommendedMove covers focus_siege, citadel & neutral expand while strictly read-only', () => {
    const { M } = loadC3();
    const s = M.newState('2026-10-05');

    // Neutral expand when hero 0 has 1 AP at starting town
    s.ap[0] = 1;
    const h0 = M.stateHash(s);
    const recExp = M.recommendedMove(s);
    assert.equal(recExp.kind, 'expand');
    assert.equal(recExp.hero, 0);
    assert.equal(M.stateHash(s), h0, 'expand recommendation is strictly read-only');

    // Active Focus Siege takes top priority
    s.fs = { h: 0, n: 7, at: Date.now() - 60000, end: Date.now() + 1440000, dur: 1500, brk: 0, cname: 'Бег', cid: 1 };
    const hFs = M.stateHash(s);
    const recFs = M.recommendedMove(s);
    assert.equal(recFs.kind, 'focus_siege');
    assert.equal(recFs.action, 'open-focus');
    assert.equal(M.stateHash(s), hFs, 'focus_siege recommendation is strictly read-only');
    delete s.fs;

    // Citadel ready when 4/5 lairs captured
    let ownArr = s.own.split('');
    [7, 15, 23, 31].forEach((idx) => { ownArr[idx] = '1'; });
    s.own = ownArr.join('');
    s.fac.forEach((f) => { f.dead = 1; f.pl = null; });
    const hCit = M.stateHash(s);
    const recCit = M.recommendedMove(s);
    assert.equal(recCit.kind, 'citadel');
    assert.equal(recCit.node, 32);
    assert.equal(M.stateHash(s), hCit, 'citadel recommendation is strictly read-only');

    // campaign3.js updates focus siege modal in-place & c3-loader has retry without inline handlers
    assert.ok(read('js/ui/campaign3.js').includes('updateFocusSiegeModalInPlace'));
    const loaderSrc = read('js/campaign3/c3-loader.js');
    assert.ok(loaderSrc.includes('showLoadError') && loaderSrc.includes('attempt < 2'));
    assert.ok(!/<[a-zA-Z][^>]*\son[a-z]{3,}\s*=\s*["']/i.test(loaderSrc), 'c3-loader has zero inline HTML on*= handlers');
});

test('3.25 VPS E2EE & Native Bridge: deriveKey recovers from transient failure, cached update renders DOM, Focus Siege restored on C3 ready', async () => {
    // 1. deriveKey recovers from transient failure
    let importCalls = 0;
    const store = new Map();
    const realSubtle = globalThis.crypto.subtle;
    const vpsSandbox = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        crypto: {
            getRandomValues: (arr) => globalThis.crypto.getRandomValues(arr),
            subtle: {
                importKey: (...args) => {
                    importCalls++;
                    if (importCalls === 1) return Promise.reject(new Error('transient_crypto_err'));
                    return realSubtle.importKey(...args);
                },
                deriveKey: (...args) => realSubtle.deriveKey(...args),
                encrypt: (...args) => realSubtle.encrypt(...args),
                decrypt: (...args) => realSubtle.decrypt(...args)
            }
        },
        fetch: async () => ({ ok: true, json: async () => ({ ok: true, updatedAt: Date.now() }) }),
        TextEncoder, TextDecoder, btoa, atob, Uint8Array,
        Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, parseInt
    };
    vpsSandbox.globalThis = vpsSandbox;
    vm.runInNewContext(read('js/vps-sync.js'), vpsSandbox);
    const tok = 'a'.repeat(64);
    vpsSandbox.NDVpsSync.setToken(tok);
    const cs = vpsSandbox.NDVpsSync.getCloudStorage();
    await new Promise((r) => cs.setItem('nd_0', '{"ok":1}', r));
    const meta = JSON.stringify({ n: 1, t: Date.now(), id: 'x', p: 'nd_' });
    const err1 = await new Promise((r) => cs.setItem('nd_meta', meta, (e) => r(e)));
    assert.ok(err1, 'first call fails due to transient crypto error');
    // Second call must succeed because rejected promise was evicted from keyCache!
    const err2 = await new Promise((r) => cs.setItem('nd_meta', meta, (e) => r(e)));
    assert.equal(err2, null, 'second call succeeds after keyCache eviction');

    // 2. Native bridge updates DOM on cached checkAppUpdate + restores active focus timer onC3Ready
    const calls = [];
    const nStore = new Map();
    nStore.set('nd_apk_upd_v1', JSON.stringify({ current: '3.24.0', latest: '3.25.0', hasUpdate: true, url: 'https://example.test', checkedAt: Date.now() }));
    const statusEl = { textContent: '' };
    const nSandbox = {
        localStorage: {
            getItem: (k) => (nStore.has(k) ? nStore.get(k) : null),
            setItem: (k, v) => nStore.set(k, String(v)),
            removeItem: (k) => nStore.delete(k)
        },
        document: {
            getElementById: (id) => (id === 'nativeApkUpdateStatus' ? statusEl : null),
            addEventListener: () => {}
        },
        __TAURI_INTERNALS__: {
            invoke: async (cmd, args) => { calls.push({ cmd, args }); return true; }
        },
        NeuroDeckC3Data: { NODES: { 7: { name: 'Оплот Лени' } } },
        setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt
    };
    nSandbox.globalThis = nSandbox;
    vm.runInNewContext(read('js/native-bridge.js'), nSandbox);
    await nSandbox.NDNative.checkAppUpdate(false);
    assert.ok(statusEl.textContent.includes('v3.25.0'), 'cached update check still updates status DOM element');

    nSandbox.NDNative.init({
        getCards: () => [],
        getHero: () => ({ dayStreak: 1 }),
        getC3State: () => ({ wk: 0, own: '1', fs: { n: 7, cname: 'Учёба', dur: 1500, at: Date.now() - 5000, end: Date.now() + 1495000 } }),
        getDayKey: () => '2026-12-15'
    });
    nSandbox.NDNative.onC3Ready();
    assert.ok(calls.some((c) => c.cmd === 'start_focus_timer' && c.args.config.target === 'Оплот Лени'), 'onC3Ready restores active native focus timer');

    // 3. Android Kotlin contracts
    const fsKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt');
    assert.ok(!fsKt.includes('START_STICKY'), 'FocusService must not use START_STICKY');
    assert.ok(fsKt.includes('START_NOT_STICKY') && fsKt.includes('intent == null') && fsKt.includes('SecurityException'));
    const plKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt');
    assert.ok(plKt.includes('activity.stopService(intent)') && (plKt.includes('coerceAtMost(args.total)') || plKt.includes('coerceIn(0, args.total.coerceAtLeast(0))')) && plKt.includes('resolveActivity'));
});

test('3.25 SOCKS5 RFC 1928 multi-chunk parser (1-byte fragmented replies + pipelined trailing payload) in both server.cjs and bot/polling.js', async () => {
    const { socks5Connect: serverSocks5 } = require('../service/nd-ai-proxy/server.cjs');
    process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '12345:TEST_TOKEN_FOR_SOCKS5';
    const { socks5Connect: botSocks5 } = require('../bot/polling.js');

    // Mock SOCKS5 server sending 1 byte per tick (worst-case TCP fragmentation) + pipelined payload after reply!
    function startMockSocks5(replyBytes, trailingBytes) {
        return new Promise((resolve) => {
            const srv = net.createServer((sock) => {
                sock.on('error', () => {});
                let stage = 0;
                sock.on('data', () => {
                    if (stage === 0) {
                        stage = 1;
                        sock.write(Buffer.from([0x05]));
                        setTimeout(() => sock.write(Buffer.from([0x00])), 5);
                    } else if (stage === 1) {
                        stage = 2;
                        const all = Buffer.concat([replyBytes, trailingBytes]);
                        let idx = 0;
                        const sendNext = () => {
                            if (idx >= all.length || sock.destroyed) return;
                            // Send last chunk with last header byte + all trailing payload together to test unshift!
                            if (idx === replyBytes.length - 1) {
                                sock.write(all.subarray(idx));
                                idx = all.length;
                                return;
                            }
                            sock.write(all.subarray(idx, idx + 1));
                            idx++;
                            setTimeout(sendNext, 3);
                        };
                        sendNext();
                    }
                });
            });
            srv.listen(0, '127.0.0.1', () => resolve(srv));
        });
    }

    // Test 1: ATYP=0x03 (domain) fragmented + pipelined trailing bytes on server.cjs
    const dom = Buffer.from('proxy.local', 'ascii');
    const domReply = Buffer.concat([Buffer.from([0x05, 0x00, 0x00, 0x03, dom.length]), dom, Buffer.from([0x01, 0xbb])]);
    const srv1 = await startMockSocks5(domReply, Buffer.from('HELLO_SERVER'));
    try {
        const port = srv1.address().port;
        const tun = await serverSocks5('socks5h://127.0.0.1:' + port, 'integrate.api.nvidia.com', 443, 3000);
        const data = await new Promise((res) => {
            tun.once('data', (d) => res(d.toString('utf8')));
            tun.resume();
        });
        tun.destroy();
        assert.equal(data, 'HELLO_SERVER', 'server.cjs preserves pipelined trailing bytes after fragmented ATYP=0x03 reply');
    } finally {
        await new Promise((r) => srv1.close(r));
    }

    // Test 2: ATYP=0x01 (IPv4) fragmented + pipelined trailing bytes on bot/polling.js
    const v4Reply = Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0x01, 0xbb]);
    const srv2 = await startMockSocks5(v4Reply, Buffer.from('HELLO_BOT'));
    try {
        const port = srv2.address().port;
        const tun = await botSocks5('api.telegram.org', 443, 3000, 'socks5h://127.0.0.1:' + port);
        const data = await new Promise((res) => {
            tun.once('data', (d) => res(d.toString('utf8')));
            tun.resume();
        });
        tun.destroy();
        assert.equal(data, 'HELLO_BOT', 'bot/polling.js preserves pipelined trailing bytes after fragmented ATYP=0x01 reply');
    } finally {
        await new Promise((r) => srv2.close(r));
    }

    // Test 3: Bad ATYP rejected cleanly
    const badReply = Buffer.from([0x05, 0x00, 0x00, 0x09, 0, 0, 0, 0, 0, 0]);
    const srv3 = await startMockSocks5(badReply, Buffer.alloc(0));
    try {
        const port = srv3.address().port;
        await assert.rejects(() => serverSocks5('socks5h://127.0.0.1:' + port, 'example.com', 443, 2000), /socks_bad_atyp/);
    } finally {
        await new Promise((r) => srv3.close(r));
    }
});

test('3.25 A11y & Hygiene: interactive divs have role+tabindex, sync/rem inputs have aria-label, manifest updated', () => {
    const html = read('index.html');
    const divs = [...html.matchAll(/<div\b[^>]*data-action="[^"]+"[^>]*>/g)];
    assert.ok(divs.length >= 30);
    for (const m of divs) {
        assert.ok(/\brole="/.test(m[0]), 'missing role on: ' + m[0]);
        assert.ok(/\btabindex="0"/.test(m[0]), 'missing tabindex=0 on: ' + m[0]);
    }
    assert.ok(/id="vpsPairInput"[^>]*aria-label=/.test(html), '#vpsPairInput has aria-label');
    assert.ok(/id="nativeRemTime"[^>]*aria-label=/.test(html), '#nativeRemTime has aria-label');
    const manifest = JSON.parse(read('manifest.json'));
    assert.ok(!/20 твердын/i.test(manifest.description), 'manifest.json updated from 2.0 to Kingdom 3.0');
});

test('3.25 Review Regression: inventory swap/equip merge, 2-day same-week spk, dailyUniqueStats deep merge, lastWeeklyReport string, mixed pattern matrix, voice EOD+date, c3 recommendedMove hostile/camp, Android 11+ voice queries & storage auto-merge durability', async () => {
    const NDMerge = require('../js/sync-merge.js');
    const NDSmart = require('../js/smart-habits.js');
    const Sched = require('../js/schedule.js');
    const SG = require('../js/state-guards.js');
    const { M } = loadC3();

    // 1. NDMerge: equipped items on older device + equipment swap + 2-day same-week spk + cross-week spk->guardDays + wkKey + dailyUniqueStats + lastActiveDay alignment
    const t = Date.UTC(2026, 11, 15, 12, 0, 0);
    const devOld = {
        savedAt: t - 60000,
        hero: {
            level: 5, xp: 50,
            lastActiveDay: '2026-12-15', dailyCompletions: 2, dayStatCounts: { str: 2 },
            dailyUniqueStats: { '2026-12-15': { str: true }, str: true },
            dayFlags: { day: '2026-12-15', chests: 1, reroll: false, goal: false },
            sparkWeek: { wk: '2026-12-14', byCard: { '1': 1 } }
        },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'B', spk: { w: '2026-12-14', n: 1, d: '2026-12-14' }, wkKey: '2026-12-14', wkDays: [1] },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', spk: { w: '2026-12-07', n: 1, d: '2026-12-13' } }
        ],
        inventory: {
            equipped: { head: { id: 'helmFocus', uid: 'h1' }, weapon: { id: 'axeMoon', uid: 'w1' } },
            backpack: [{ id: 'swordDiscipline', uid: 'w0' }],
            loadouts: [['helmFocus', null, null, null, 'axeMoon', null, null, null, null], null]
        }
    };
    const devNew = {
        savedAt: t,
        hero: {
            level: 5, xp: 60,
            lastActiveDay: '2026-12-14', dailyCompletions: 5, dayStatCounts: { int: 5 },
            dailyUniqueStats: { '2026-12-15': { int: true }, int: true },
            dayFlags: { day: '2026-12-14', chests: 3, reroll: true, goal: true },
            sparkWeek: { wk: '2026-12-07', byCard: { '1': 2 } }
        },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'B', spk: { w: '2026-12-14', n: 1, d: '2026-12-16' }, wkKey: '2026-12-07', wkDays: [3] },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', spk: { w: '2026-12-14', n: 1, d: '2026-12-15' } }
        ],
        inventory: {
            equipped: { head: null, weapon: { id: 'swordDiscipline', uid: 'w0' } },
            backpack: [],
            loadouts: [null, null]
        }
    };
    const mg = NDMerge.mergeSaves(devOld, devNew).merged;
    assert.equal(mg.inventory.equipped.head.id, 'helmFocus', 'newly equipped item from older device preserved in empty slot');
    assert.equal(mg.inventory.equipped.weapon.id, 'swordDiscipline', 'newer equipped weapon kept');
    assert.deepEqual(mg.inventory.backpack.map((i) => i.id), ['axeMoon'], 'swapped weapon from older.equipped preserved in backpack without duplicating swordDiscipline');
    assert.ok(Array.isArray(mg.inventory.loadouts[0]), 'saved loadout from older device preserved');
    assert.deepEqual(mg.forged[0].spk, { w: '2026-12-14', n: 2, d: '2026-12-16', p: '2026-12-14' }, 'same-week 2 distinct spark days combined into n=2');
    assert.deepEqual(mg.forged[1].guardDays, ['2026-12-13'], 'older-week spark date migrated into guardDays');
    assert.equal(mg.forged[0].wkKey, '2026-12-14');
    assert.deepEqual(mg.forged[0].wkDays, [1]);
    assert.deepEqual(mg.hero.dailyUniqueStats['2026-12-15'], { str: true, int: true }, 'nested dailyUniqueStats deep-merged');
    assert.equal(mg.hero.dailyUniqueStats.str, true, 'flat dailyUniqueStats aligned with newer lastActiveDay');
    assert.equal(mg.hero.dailyUniqueStats.int, undefined, 'stale-day flat dailyUniqueStats not mixed in');
    assert.equal(mg.hero.lastActiveDay, '2026-12-15');
    assert.equal(mg.hero.dailyCompletions, 2, 'dailyCompletions matches newer lastActiveDay instead of stale yesterday count');
    assert.equal(mg.hero.dayFlags.day, '2026-12-15');
    assert.equal(mg.hero.sparkWeek.wk, '2026-12-14');

    // 2. STATE_GUARDS.sanitizeHero preserves string DAY_KEY lastWeeklyReport (production format)
    assert.equal(SG.sanitizeHero({ name: 'H', lastWeeklyReport: '2026-12-14' }).lastWeeklyReport, '2026-12-14');
    assert.equal(SG.sanitizeHero({ name: 'H', lastWeeklyReport: 'bad-str' }).lastWeeklyReport, null);

    // 3. NDSmart.parseVoiceTask: explicit date + "до конца дня" preserves explicit date
    const refNow = Date.UTC(2026, 11, 15, 9, 0, 0); // Tue 2026-12-15 12:00 MSK
    const eodTom = NDSmart.parseVoiceTask('Завтра до конца дня закрыть баг', refNow);
    assert.equal(eodTom.deadlineDay, '2026-12-16');
    assert.equal(new Date(eodTom.deadline + 3 * 3600000).getUTCHours(), 23);
    const eodFri = NDSmart.parseVoiceTask('В пятницу до конца дня сдать отчёт', refNow);
    assert.equal(eodFri.deadlineDay, '2026-12-18');
    assert.equal(new Date(eodFri.deadline + 3 * 3600000).getUTCHours(), 23);

    // 4. NDSmart.buildPatternMatrix: mixed history doesn't drop real days, unstarted card doesn't drag past days to 50%
    const cardsP = [
        { id: 1, name: 'Старая', meta: '⚔ 10 мин · утро', stat: 'str', firstCompletedAt: Date.UTC(2026, 11, 1, 6, 0, 0) },
        { id: 2, name: 'Новая сегодня', meta: '🧠 10 мин · вечер', stat: 'int', firstCompletedAt: null, lastCompletedAt: null, totalCompletions: 0 }
    ];
    const heroP = {
        cardHistory: {
            '99': { '2026-12-01': 'spark' },
            '2026-12-10': { '1': true },
            '2026-12-11': { '1': true },
            '2026-12-12': { '1': true },
            '2026-12-13': { '1': true },
            '2026-12-14': { '1': true }
        }
    };
    const pmMixed = NDSmart.buildPatternMatrix(cardsP, heroP, refNow, Sched);
    assert.equal(pmMixed.daysTracked, 6, 'mixed legacy + date-keyed cardHistory preserves all 6 days');
    assert.equal(pmMixed.overallPct, 100, 'brand-new unstarted card is not counted as missed on historical days');
    assert.equal(NDSmart.isCardSparkedOnDay({ id: 1, spk: { w: '2026-12-14', n: 1, d: '2026-12-15', p: '2026-12-09' } }, '2026-12-09'), false, 'stale spk.p ignored when n !== 2');

    // 5. Kingdom recommendedMove: never recommends hostile garrisoned node for expand, never recommends camped hero
    const sHost = M.newState('2026-10-05');
    sHost.heroes[0].node = 1; // Дорога (adjacent to 0=town owned, 2=mine gar=18 hostile, 3=obelisk gar=0)
    sHost.own = sHost.own.slice(0, 3) + '1' + sHost.own.slice(4); // own obelisk so only hostile neutral nodes remain adjacent
    sHost.ap[0] = 1;
    const recHost = M.recommendedMove(sHost);
    assert.notEqual(recHost.kind, 'expand', 'must not recommend expand on hostile garrisoned node');

    const sCamp = M.newState('2026-10-05');
    sCamp.ap[0] = 2;
    M.setHeroStance(sCamp, 0, 'camp');
    const recCamp = M.recommendedMove(sCamp);
    assert.notEqual(recCamp.kind, 'expand', 'must not recommend moving hero locked in camp stance');
    assert.notEqual(recCamp.kind, 'attack', 'must not recommend attacking with hero locked in camp stance');

    // 6. NDAI: normDm blocks proto pollution, exportDmSync preserves map>1, resetDm resets memory
    const storeAi = new Map();
    const aiSb = {
        localStorage: {
            getItem: (k) => (storeAi.has(k) ? storeAi.get(k) : null),
            setItem: (k, v) => storeAi.set(k, String(v)),
            removeItem: (k) => storeAi.delete(k)
        },
        Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, parseInt, RegExp
    };
    aiSb.globalThis = aiSb;
    vm.runInNewContext(read('js/ai-oracle.js'), aiSb);
    aiSb.NDAI.importDmSync(JSON.parse('{"map":2,"act":1,"seen":{"__proto__":"evil","constructor":"bad","ok":"a"}}'));
    const exp2 = aiSb.NDAI.exportDmSync();
    assert.equal(exp2.map, 2);
    assert.equal(exp2.seen.ok, 'a');
    assert.equal(Object.prototype.hasOwnProperty.call(exp2.seen, 'constructor'), false);
    aiSb.NDAI.resetDm();
    assert.equal(aiSb.NDAI.exportDmSync(), null, 'resetDm clears DM memory back to idle');

    // 7. Android 11+ voice queries, FocusService milestone init & try/catch, storage auto-merge durability, app.js guards
    const manifestXml = read('src-tauri/plugins/neurodeck-android/android/src/main/AndroidManifest.xml');
    assert.ok(manifestXml.includes('<queries>') && manifestXml.includes('android.speech.action.RECOGNIZE_SPEECH'), 'Android 11+ <queries> for RECOGNIZE_SPEECH declared');
    const fsKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt');
    assert.ok(fsKt.includes('initPct >= 60') && fsKt.includes('startForeground(NOTIF_ID'), 'FocusService initializes lastMilestone from elapsed & guards startForeground');
    const stoSrc = read('js/storage.js');
    assert.ok(stoSrc.includes('snapshot.dm = _dmS'), 'saveGameState exports lazy snapshot.dm for autoCloudSave');
    assert.ok(stoSrc.includes('buildLocalMergeSnap') && stoSrc.includes('window._lastCloudSave = Date.now();\n                    saveGameState();\n                    forceCloudSave(true);'), 'auto-merge uses real local savedAt and persists merged state locally');
    const appSrc = read('js/app.js');
    assert.ok(appSrc.includes('t.isContentEditable') && appSrc.includes("t.tagName === 'SELECT'"), 'keydown handler guards e.target interactive controls');
    assert.ok(appSrc.includes("if (dEl) dEl.value = '';"), 'applyVoiceTranscript clears stale deadline when re-dictating without deadline');

    // 8. SOCKS5 rejects invalid port & handles ATYP=0x04 (IPv6) with >512B pipelined payload
    const { socks5Connect: serverSocks5 } = require('../service/nd-ai-proxy/server.cjs');
    const { socks5Connect: botSocks5 } = require('../bot/polling.js');
    await assert.rejects(() => serverSocks5('socks5h://127.0.0.1:1080', 'example.com', 0, 1000), /socks_bad_port/);
    await assert.rejects(() => botSocks5('example.com', 70000, 1000, 'socks5h://127.0.0.1:1080'), /некорректный порт/);
    const v6Reply = Buffer.concat([Buffer.from([0x05, 0x00, 0x00, 0x04]), Buffer.alloc(16, 1), Buffer.from([0x01, 0xbb])]);
    const bigTail = Buffer.from('Z'.repeat(800), 'ascii');
    const srvV6 = await new Promise((resolve) => {
        const s = net.createServer((sock) => {
            let st = 0;
            sock.on('data', () => {
                if (st === 0) { st = 1; sock.write(Buffer.from([0x05, 0x00])); }
                else if (st === 1) { st = 2; sock.write(Buffer.concat([v6Reply, bigTail])); }
            });
        });
        s.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
        const tun = await serverSocks5('socks5h://127.0.0.1:' + srvV6.address().port, 'example.com', 443, 3000);
        const got = await new Promise((res) => {
            let acc = '';
            tun.on('data', (d) => { acc += d.toString('ascii'); if (acc.length >= 800) res(acc); });
            tun.resume();
        });
        tun.destroy();
        assert.equal(got.length, 800, 'ATYP=0x04 IPv6 reply + 800B pipelined tail preserved without false overflow');
    } finally {
        await new Promise((r) => srvV6.close(r));
    }
});
