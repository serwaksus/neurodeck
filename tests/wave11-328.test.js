'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 11 Merge: chest_open strictly beats done (no double-chest exploit), goals merge completed/failed/currentStep & spark clears lastFailDay', () => {
    const NDMerge = require('../js/sync-merge.js');
    const t0 = Date.parse('2026-12-17T10:00:00+03:00');
    const t1 = Date.parse('2026-12-17T10:15:00+03:00');

    const devOlder = {
        savedAt: t0,
        forged: [
            { id: 1, name: 'Медитация', stat: 'wil', spk: { w: '2026-12-14', n: 1, d: '2026-12-17' } }
        ],
        tasks: [
            { id: 10, name: 'Отчёт', status: 'chest_open', doneAt: t0 }
        ],
        goals: [
            {
                id: 5, name: 'Пробежать 10км', totalSteps: 3, currentStep: 3, completed: true, failed: false,
                steps: [{ text: '1', done: true }, { text: '2', done: true }, { text: '3', done: true }]
            },
            {
                id: 6, name: 'Книга', totalSteps: 3, currentStep: 1, completed: false, failed: false,
                steps: [{ text: '1', done: true }, { text: '2', done: false }, { text: '3', done: false }]
            }
        ],
        hero: {
            level: 5, xp: 10,
            bosses: { defeated: [1, 2], introSeen: [1, 2], rewardChoice: { '1': 'artifact', '2': 'crown' }, closedDay: '2026-12-17', closedCount: 2 },
            pomodoro: { done: { '1_2026-12-17': '2026-12-17' }, active: { '2': t1 + 600000 } }
        }
    };
    const devNewer = {
        savedAt: t1,
        forged: [
            { id: 1, name: 'Медитация', stat: 'wil', lastFailDay: '2026-12-17' }
        ],
        tasks: [
            { id: 10, name: 'Отчёт', status: 'done', doneAt: t0 }
        ],
        goals: [
            {
                id: 5, name: 'Пробежать 10км', totalSteps: 3, currentStep: 2, completed: false, failed: false,
                steps: [{ text: '1', done: true }, { text: '2', done: true }, { text: '3', done: false }]
            },
            {
                id: 6, name: 'Книга', totalSteps: 3, currentStep: 1, completed: false, failed: false,
                steps: [{ text: '1', done: false }, { text: '2', done: true }, { text: '3', done: false }]
            }
        ],
        hero: {
            level: 5, xp: 15,
            bosses: { defeated: [1], introSeen: [1], rewardChoice: { '1': 'artifact' }, closedDay: '2026-12-17', closedCount: 1 },
            pomodoro: { done: {}, active: { '1': t1 + 500000 } }
        }
    };

    const res = NDMerge.mergeSaves(devOlder, devNewer);
    assert.equal(res.ok, true);
    const m = res.merged;

    // 1. Task chest_open MUST NOT revert back to done
    const t10 = m.tasks.find((x) => x.id === 10);
    assert.equal(t10.status, 'chest_open', 'chest_open strictly wins over done');

    // 2. Goal completed & currentStep recomputed from unioned steps
    const g5 = m.goals.find((x) => x.id === 5);
    assert.equal(g5.completed, true, 'completed goal preserved even if newer device had completed: false');
    assert.equal(g5.currentStep, 3);
    assert.ok(g5.steps.every((s) => s.done));

    const g6 = m.goals.find((x) => x.id === 6);
    assert.equal(g6.currentStep, 2, 'currentStep synced to unioned done step count (step 1 + step 2)');
    assert.equal(g6.steps[0].done, true);
    assert.equal(g6.steps[1].done, true);

    // 3. Spark on same day clears lastFailDay
    assert.equal(m.forged[0].lastFailDay, null, 'same-day spark clears conflicting lastFailDay');

    // 4. Bosses rewardChoice & closedCount merged
    assert.deepEqual(m.hero.bosses.defeated, [1, 2]);
    assert.equal(m.hero.bosses.rewardChoice['2'], 'crown', 'boss #2 rewardChoice preserved from older device');
    assert.equal(m.hero.bosses.closedCount, 2, 'same-day boss closedCount keeps max');

    // 5. Pomodoro done cap unioned & active timer for done card pruned while live card 2 timer preserved
    assert.equal(m.hero.pomodoro.done['1_2026-12-17'], '2026-12-17', 'same-day pomodoro done cap preserved');
    assert.equal(m.hero.pomodoro.active['1'], undefined, 'active timer for already-done card pruned');
    assert.equal(m.hero.pomodoro.active['2'], t1 + 600000, 'active timer from older device preserved');
});

test('Wave 11 AI Oracle: disabling AI preserves DM 3.0 memory, Advisor snapshot includes sparked & chains, Escape respects confirmOverlay & init binds keydown once', () => {
    const NDSmart = require('../js/smart-habits.js');
    const store = {};
    let keydownCount = 0;
    const sandbox = {
        console,
        Date,
        Promise,
        setTimeout,
        clearTimeout,
        NDSmart,
        localStorage: {
            getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
            setItem(k, v) { store[k] = String(v); },
            removeItem(k) { delete store[k]; }
        },
        document: {
            getElementById() { return null; },
            querySelector() { return null; },
            addEventListener(ev) { if (ev === 'keydown') keydownCount++; }
        }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/ai-oracle.js'), sandbox);
    const AI = sandbox.NDAI;

    const today = '2026-12-17';
    AI.init({
        getCards: () => [
            { id: 1, name: 'Подъём', stat: 'str', rank: 'B', streak: 5, lastCompletedAt: Date.parse('2026-12-17T08:00:00+03:00') },
            { id: 2, name: 'Зарядка', stat: 'end', rank: 'C', streak: 3, afterCardId: 1, spk: { w: '2026-12-14', n: 1, d: today } }
        ],
        getHero: () => ({ level: 7, cardHistory: {} }),
        getDayKey: () => today
    });
    AI.init({});
    assert.equal(keydownCount, 1, 'repeated init() binds keydown listener only once');

    // Seed DM 3.0 memory, then toggle AI off -> DM memory MUST survive!
    AI.importDmSync({
        map: 2,
        act: 3,
        sageFate: 'intercept',
        stance: { iron: 2, guile: 1, vow: 0 },
        trust: [1, 2, 0, -1],
        seen: { '2:intro': 'march' },
        facts: [{ day: today, act: 3, tag: 'sage', text: 'Спасли Мудреца боем' }]
    });
    AI.setConfig({ enabled: true, url: 'https://mail.finance-uchet.ru/nd-ai', pin: '123456' });
    AI.handleAction('ai-disable');
    assert.equal(AI.getConfig().enabled, false);
    const dmAfter = AI.getDmMemory();
    assert.equal(dmAfter.map, 2, 'DM map preserved when disabling AI');
    assert.equal(dmAfter.sageFate, 'intercept', 'DM sageFate preserved when disabling AI');
    assert.equal(dmAfter.seen['2:intro'], 'march', 'DM seen scenes preserved when disabling AI');
    assert.equal(dmAfter.facts.length, 1, 'DM story facts preserved when disabling AI');

    // Advisor snapshot includes sparked & chain parent name
    const snap = AI.buildAdvisorSnapshot();
    const c2 = snap.cards.find((c) => c.name === 'Зарядка');
    assert.equal(c2.sparked, true, 'Advisor sees card sparked today');
    assert.equal(c2.after, 'Подъём', 'Advisor sees habit chain parent');

    // Contract checks
    const ver = JSON.parse(read('src-tauri/tauri.conf.json')).version.split('.').map(Number);
    assert.ok(ver[0] > 3 || (ver[0] === 3 && ver[1] >= 28), 'Android version >= 3.28.0');
    assert.ok(read('js/ai-oracle.js').includes("root.document.querySelector('#confirmOverlay.show')"), 'ai-oracle Escape guards confirmOverlay');
    assert.ok(read('js/ai-oracle.js').includes('new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)'), 'readDayKey fallback uses MSK');
});
