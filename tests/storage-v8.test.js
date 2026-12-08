// ============================================================
// tests/storage-v8.test.js — «Твердыни v2»: слой данных (этап 3a)
// ============================================================
// Миграция v7→v8 (фикстура реального v7-сейва), санитайзеры
// strongholds/army/siege, формулы штурма/осады/коррапшна,
// каталоги app.js против пинов BALANCE (круг 3).
// ============================================================

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SG = require('../js/state-guards.js');
const M = require('../js/campaign3/c3-model.js');

const DATA = null;
globalThis.StrongholdData = null;
globalThis.STATE_GUARDS = SG;
globalThis.window = globalThis;
const S = require('../js/storage.js');
const IV = S.__storageInternals;

// ----------------------------------------------------------------
// Миграция v7 → v8 (фикстура реального вида v7-сейва; чтение «Летописи» без stronghold-data.js)
// ----------------------------------------------------------------

function v7Fixture(regions) {
    return {
        v: 7, savedAt: 1726000000000,
        hero: { name: 'Странник', level: 12, gold: 4321, xp: 100, xpToNext: 200, totalXp: 3000,
            lastSessionAt: 1726000000000, dailyUniqueStats: {}, cardHistory: {} },
        stats: {},
        forged: [{ id: 1, name: 'Зарядка', meta: '⚔ 15 мин · день', rank: 'B', streak: 4, stat: 'str',
            progress: 10, mastery: 2, masteryThreshold: 7 }],
        goals: [], inventory: { backpack: [], equipped: {} },
        escapeProgress: 42, lastDayReset: '2026-09-12', forgedIdCounter: 2, uidCounter: 10, goalIdCounter: 1,
        xpHistory: [], bloodOath: null, lastWeekReset: '2026-09-07',
        tasks: [{ id: 1, name: 'Тест-задача', tier: 'normal', deadline: null, status: 'active',
            createdAt: 1, doneAt: null, ghostSince: null }],
        taskIdCounter: 2, tractState: { regions: regions, building: null }
    };
}

test('миграция v7→v8: regions=5 → 5 captured, золото/карточки/задачи целы', () => {
    const d = v7Fixture(5);
    IV.migrateSyncData(d);
    assert.equal(d.v, 14, 'цепочка миграций доводит до текущей схемы (P11: v14)');
    assert.equal(d.strongholds.length, 20);
    d.strongholds.forEach((s, i) => {
        assert.equal(s.id, 'sh' + String(i + 1).padStart(2, '0'), 'порядок/ID sh01..sh20');
        assert.equal(s.captured, i < 5, 'idx ' + i + ': captured = первые N');
        assert.deepEqual(s.garrison, []);
        assert.deepEqual(s.buildings, {});
        assert.deepEqual(s.corruption, { stage: 'ok', debtDays: 0 });
    });
    assert.deepEqual(d.army, { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 0 });
    assert.deepEqual(d.siege, { week: 1, lastResult: null, rams: 0, ladders: 0, approach: 'assault' }); // C4: v12 склад; P11: v14 подход — дефолт «Штурм»
    assert.equal(d.hero.gold, 4321, 'золото цело (ADR §10)');
    assert.equal(d.forged.length, 1, 'карточки целы');
    assert.equal(d.tasks.length, 1);
    assert.equal(d.tasks[0].name, 'Тест-задача');
    assert.equal(d.tractState.regions, 5, 'tractState не удаляем (легаси-снос — отдельный этап)');
});

test('миграция v7→v8: guard\'ы — regions 0 / отсутствие tractState / 99 → clamp 10', () => {
    const d0 = v7Fixture(0);
    IV.migrateSyncData(d0);
    assert.ok(d0.strongholds.every(s => s.captured === false));
    const dNone = v7Fixture(5);
    delete dNone.tractState;
    IV.migrateSyncData(dNone);
    assert.ok(dNone.strongholds.every(s => s.captured === false), 'нет tractState → все false');
    const d99 = v7Fixture(99);
    IV.migrateSyncData(d99);
    assert.equal(d99.strongholds.filter(s => s.captured).length, 10, 'clamp в 0..10');
    const dNeg = v7Fixture(-3);
    IV.migrateSyncData(dNeg);
    assert.equal(dNeg.strongholds.filter(s => s.captured).length, 0);
});

test('миграция v7→v8: повторный вызов не меняет уже смигрированные поля', () => {
    const d = v7Fixture(5);
    IV.migrateSyncData(d);
    const snap = JSON.stringify(d.strongholds);
    IV.migrateSyncData(d);
    assert.equal(JSON.stringify(d.strongholds), snap, 'повторная миграция запрещена (SPEC §9.8)');
    assert.equal(d.siege.week, 1);
});

// ----------------------------------------------------------------
// Миграция v13 → v14 (P11: персистентный подход недели — siege.approach)
// ----------------------------------------------------------------

test('миграция v13→v14: подход появляется с дефолтом «assault», остальное не тронуто', () => {
    const d = { v: 13, hero: {}, forged: [], siege: { week: 7, lastResult: 'win', rams: 2, ladders: 1 } };
    IV.migrateSyncData(d);
    assert.equal(d.v, 14);
    assert.equal(d.siege.approach, 'assault', 'P11: мигрант из v13 начинается с нормы');
    assert.equal(d.siege.week, 7, 'неделя не тронута');
    assert.equal(d.siege.rams, 2, 'склад цел');
    assert.equal(d.siege.lastResult, 'win');
});

test('миграция v13→v14: валидный сохранённый подход сохраняется, мусор/чужой id → «assault»', () => {
    for (const good of ['assault', 'siege', 'trick']) {
        const d = { v: 13, siege: { week: 2, approach: good } };
        IV.migrateSyncData(d);
        assert.equal(d.siege.approach, good, 'валидный подход ' + good + ' прошёл');
    }
    for (const bad of ['ram', 'ASSAULT', 42, null, undefined]) {
        const d = { v: 13, siege: { week: 2, approach: bad } };
        IV.migrateSyncData(d);
        assert.equal(d.siege.approach, 'assault', 'мусор ' + JSON.stringify(bad) + ' → норма');
    }
    const noSiege = { v: 13, hero: {} };
    IV.migrateSyncData(noSiege);
    assert.equal(noSiege.siege.approach, 'assault', 'без siege-объекта — создаётся с дефолтами');
});

test('миграция v13→v14: idempotent — повторный прогон байт-стабилен', () => {
    const d = { v: 13, siege: { week: 5, approach: 'siege' } };
    IV.migrateSyncData(d);
    const snap = JSON.stringify(d.siege);
    IV.migrateSyncData(d);
    assert.equal(JSON.stringify(d.siege), snap, 'sanitize∘migrate не меняет поле');
    assert.equal(d.siege.approach, 'siege', 'выбор игрока не потерян вторым прогоном');
});

// ----------------------------------------------------------------
// Санитайзеры
// ----------------------------------------------------------------

test('sanitizeStrongholds: null/мусор → 20 безопасных записей', () => {
    for (const junk of [null, undefined, 'str', 42, { id: 'sh01' }]) {
        const out = SG.sanitizeStrongholds(junk, DATA);
        assert.equal(out.length, 20);
        assert.ok(out.every(s => s.captured === false && s.garrison.length === 0));
    }
});

test('sanitizeStrongholds: whitelist id, captured bool, мусорные элементы игнорируются', () => {
    const out = SG.sanitizeStrongholds([
        { id: 'sh01', captured: true },
        { id: 'sh02', captured: 'yes' },
        { id: 'sh99', captured: true },
        'string', 42, null,
        { captured: true }
    ], DATA);
    assert.equal(out.length, 20, 'фиктивные/чужие id не создают записей');
    assert.equal(out[0].captured, true);
    assert.equal(out[1].captured === true, false, 'captured: строго boolean true');
    assert.equal(out.filter(s => s.captured).length, 1);
});

test('sanitizeStrongholds: гарнизон — только t1..t7, clamp 0..1e6, дедуп по тиру', () => {
    const out = SG.sanitizeStrongholds([{ id: 'sh01', garrison: [
        { tier: 't1', count: 5 },
        { tier: 't1', count: 2.9 },
        { tier: 't8', count: 100 },
        { tier: 'toString', count: 100 },
        { tier: 't2', count: -7 },
        { tier: 't3', count: 5e6 },
        { tier: 't3' },
        'junk', null
    ] }], DATA);
    assert.deepEqual(out[0].garrison, [
        { tier: 't1', count: 8 },
        { tier: 't2', count: 0 },
        { tier: 't3', count: 1000000 }
    ]);
});

test('sanitizeStrongholds: постройки — только из каталога, стадия whitelist, debtDays 0..365', () => {
    const out = SG.sanitizeStrongholds([{ id: 'sh01', buildings: {
        zh1: { built: true, corruptionStage: 'worn', debtDays: 40 },
        evil: { built: true, corruptionStage: 'ok', debtDays: 1 },
        zh2: { built: 'yes', corruptionStage: 'EXPLOIT', debtDays: 1e9 },
        zh3: 'junk', toString: { built: true }
    } }], DATA);
    assert.deepEqual(Object.keys(out[0].buildings).sort(), ['zh1', 'zh2'], 'чужие id и наследники Object отброшены');
    assert.deepEqual(out[0].buildings.zh1, { built: true, builtAt: null, corruptionStage: 'worn', debtDays: 40 });
    assert.deepEqual(out[0].buildings.zh2, { built: false, corruptionStage: 'ok', debtDays: 0 });
});

test('sanitizeStrongholds: corruption whitelist + debtDays clamp; round-trip стабилен', () => {
    const once = SG.sanitizeStrongholds([{ id: 'sh05', corruption: { stage: 'RUIN', debtDays: 1e9 } },
        { id: 'sh06', corruption: { stage: 'ok', debtDays: -5 } }], DATA);
    assert.deepEqual(once[4].corruption, { stage: 'ok', debtDays: 365 });
    assert.deepEqual(once[5].corruption, { stage: 'ok', debtDays: 0 });
    const twice = SG.sanitizeStrongholds(once, DATA);
    assert.deepEqual(twice, once, 'sanitize(sanitize(x)) === sanitize(x)');
});

test('sanitizeArmy: дефолты, clamp 0..1e6, неделя 0..520, мусор отброшен', () => {
    assert.deepEqual(SG.sanitizeArmy(null), { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 0 });
    const out = SG.sanitizeArmy({ units: { t1: -5, t2: 2e6, t3: 3.7, t8: 99, evil: 1 }, week: 9999, junk: {} });
    assert.deepEqual(out.units, { t1: 0, t2: 1000000, t3: 4, t4: 0, t5: 0, t6: 0, t7: 0 });
    assert.equal(out.week, 520);
    assert.equal(out.junk, undefined);
    assert.equal(SG.sanitizeArmy({ units: 'junk' }).units.t1, 0);
    assert.equal(SG.sanitizeArmy({ week: -1 }).week, 0);
});

test('sanitizeSiege: week 1..520, lastResult — только плоские примитивы', () => {
    assert.deepEqual(SG.sanitizeSiege(null), { week: 1, lastResult: null, assaultDay: null, wkSkips: 0, wkTaskFails: 0, retriedThisWeek: false, rams: 0, ladders: 0, approach: 'assault' }); // C4: счётчики склада; P11: подход всегда в выходе (схема v14)
    assert.equal(SG.sanitizeSiege({ stance: 'defend' }).stance, 'defend', 'Г4: валидная стойка проходит');
    assert.equal(SG.sanitizeSiege({ stance: 'hack' }).stance, null, 'Г4: мусорная стойка → null');
    assert.equal(SG.sanitizeSiege({}).stance, undefined, 'Г4: без стойки поле лениво (байт-стабильный раундтрип)');
    assert.equal(SG.sanitizeSiege({ approach: 'siege' }).approach, 'siege', 'P11: выбранный подход проходит');
    assert.equal(SG.sanitizeSiege({ approach: 'trick' }).approach, 'trick');
    for (const junk of ['ram', 'ASSAULT', 42, null, undefined, {}, '']) {
        assert.equal(SG.sanitizeSiege({ approach: junk }).approach, 'assault', 'P11: мусорный подход → норма: ' + JSON.stringify(junk));
    }
    assert.equal(SG.sanitizeSiege({ week: 0 }).week, 1, 'минимум 1');
    assert.equal(SG.sanitizeSiege({ week: 1e9 }).week, 520);
    const kept = SG.sanitizeSiege({ lastResult: { week: 3, lost: 2, held: 1, evil: { nested: true } } });
    assert.deepEqual(kept.lastResult, { week: 3, lost: 2, held: 1 }, 'вложенные объекты вычищены');
    for (const junk of ['str', 42, ['arr'], { fn: function() {} }, { deep: {} }]) {
        assert.equal(SG.sanitizeSiege({ lastResult: junk }).lastResult, null, JSON.stringify(junk));
    }
});

// ----------------------------------------------------------------
// Боевая формула assaultOutcome (инлайн в c3-model.js в Ф4)
// ----------------------------------------------------------------

test('assaultOutcome: победа/attrition (хардкор 3.8: 0.36/ratio, пол 0.10)', () => {
    const o = M.assaultOutcome(22, 15);
    assert.equal(o.win, true);
    assert.ok(Math.abs(o.attritionPct - (0.36 / (22 / 15))) < 0.000001);
    assert.equal(M.assaultOutcome(1000, 15).attritionPct, 0.10, 'пол attrition 0.10');
    assert.equal(M.assaultOutcome(1e9, 15).attritionPct, 0.10);
    assert.equal(M.assaultOutcome(15.000001, 15).win, true, 'ratio > 1 строго');
    assert.equal(M.assaultOutcome(15, 15).win, false, 'ratio = 1 — не победа');
});

test('assaultOutcome: модификаторы agi (−50% кап) и Кузни Знамён (×0.8)', () => {
    const base = M.assaultOutcome(22, 15).attritionPct;
    assert.ok(Math.abs(M.assaultOutcome(22, 15, { agi: 50 }).attritionPct - base * 0.5) < 1e-12);
    assert.equal(M.assaultOutcome(22, 15, { agi: 100 }).attritionPct, base * 0.5, 'agi > 50 не усиливает');
    assert.equal(M.assaultOutcome(22, 15, { agi: 5 }).attritionPct, base * 0.95);
    assert.ok(Math.abs(M.assaultOutcome(22, 15, { banner: true }).attritionPct - base * 0.8) < 1e-12);
});

test('assaultOutcome: разгром 22–46% (хардкор 3.8, rand), границы; def 0 → победа', () => {
    const loss = M.assaultOutcome(10, 15, { rand: () => 0 });
    assert.equal(loss.win, false);
    assert.equal(loss.attritionPct, 0.22);
    assert.equal(M.assaultOutcome(10, 15, { rand: () => 1 }).attritionPct, 0.46);
    const real = M.assaultOutcome(10, 15);
    assert.equal(real.win, false);
    assert.ok(real.attritionPct >= 0.22 && real.attritionPct <= 0.46, 'хардкор 3.8: 22–46%');
    const open = M.assaultOutcome(10, 0);
    assert.equal(open.win, true);
    assert.equal(open.attritionPct, 0.10);
});
