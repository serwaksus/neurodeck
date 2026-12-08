'use strict';
// Ф9 «Клятва на крови и Задания дня ↔ Королевство»:
// защита Клятвы в объявленный отдых и лазарет, награда Клятвы и Заданий дня строго 0 ОД,
// и достижимая цель dq_gold (10 💰 ≤ DEED_GOLD_CAP_DAY).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const R = require(path.join(ROOT, 'js/campaign3/c3-runtime.js'));

function mkRuntime(day) {
    let curDay = day || '2026-10-05';
    return R.create({
        getFlag: () => true,
        dayKey: () => curDay,
        sanitize: (x) => x,
        save: () => {},
        render: () => {},
        toast: () => {},
        cardsBySphere: () => [1, 1, 1, 1]
    });
}

test('Ф9.1 isProtectedDay защищает Клятву на крови в объявленный отдых и лазарет', () => {
    const rt = mkRuntime('2026-10-05');
    rt.ensure();
    assert.equal(rt.isProtectedDay('2026-10-06'), false, 'обычный день не защищён');
    rt.act.declareRest('2026-10-06');
    assert.equal(rt.isProtectedDay('2026-10-06'), true, 'объявленный отдых защищает клятву');
    assert.equal(rt.isProtectedDay('2026-10-07'), false);
    rt.act.lazaret(true);
    assert.equal(rt.isProtectedDay('2026-10-07'), true, 'лазарет защищает клятву');
});

test('Ф9.2 applyBloodOathComplete снимает тени фракции, даёт +3 ресурса и ослабляет логово −10% при строго 0 ОД', () => {
    const s = M.newState('2026-10-05');
    s.fac[2].sh = [1, 1, 0.5, 0, 0, 0, 0]; // 2.5 тени у Уныния
    const bId = D.FACTIONS[2].bastion;
    const gar0 = s.gar[bId];
    const r = M.applyBloodOathComplete(s, 'spirit');
    assert.equal(r.ok, true);
    assert.equal(r.cleared, 2.5);
    assert.equal(M.facSum(s, 2), 0, 'все тени Уныния сняты');
    assert.equal(s.res.wl, 3, '+3 Воли');
    assert.equal(s.gar[bId], Math.round(gar0 * 0.9), 'гарнизон оплота ослаблен на 10%');
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'инвариант C4: строго 0 ОД');
    assert.equal(s.gd, 0, 'не трогает лимит золота дел');
});

test('Ф9.3 applyDailyQuestReward пополняет самый дефицитный ресурс сферы при строго 0 ОД', () => {
    const s = M.newState('2026-10-05');
    s.res = { g: 40, st: 5, kn: 1, wl: 4, in: 3 };
    const r = M.applyDailyQuestReward(s, 2);
    assert.equal(r.ok, true);
    assert.equal(r.resKey, 'kn', 'выбран самый дефицитный ресурс (Знания)');
    assert.equal(s.res.kn, 3);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'инвариант C4: строго 0 ОД');
    assert.equal(s.gd, 0, 'не обходит DEED_GOLD_CAP_DAY');
});

test('Ф9.4 DQ_POOL: dq_gold достижим в рамках DEED_GOLD_CAP_DAY (10 💰) и checkBloodOathDaily вызывает isProtectedDay', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const m = src.match(/id:\s*'dq_gold'[^}]+goal:\s*(\d+)/);
    assert.ok(m, 'dq_gold найден в DQ_POOL');
    assert.ok(Number(m[1]) <= D.C.DEED_GOLD_CAP_DAY, 'цель dq_gold ≤ DEED_GOLD_CAP_DAY');
    assert.ok(/NDC3\.isProtectedDay\(yesterdayKey\)/.test(src), 'checkBloodOathDaily учитывает отдых/лазарет');
    assert.ok(/NDC3\.onBloodOathComplete/.test(src), 'completeBloodOath подключён к Королевству');
    assert.ok(/NDC3\.onDailyQuest/.test(src), 'completeDailyQuest выдаёт дефицитный ресурс Королевства');
});
