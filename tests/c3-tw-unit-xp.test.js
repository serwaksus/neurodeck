// 3.6 Т7 «Ветераны и опыт войск»: пороги 0/4/10/18 (★/★★/★★★), боевые бонусы атаки/защиты/морали,
// усреднение при найме и передаче, Муштра за 💰 (0 ОД, 1 раз/день) и sanitizeC3.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const SG = require('../js/state-guards.js');

test('Т7 ранги ветеранства 0→★→★★→★★★: растут в бою, усиливают armyPower, мораль и защиту полка', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5; s.ap[0] = 5;
    s.heroes[0].army = { t1: 12, t2: 8, t3: 4 };
    const p0 = M.armyPower(s, 0);
    const bt0 = B.createBattle(s, 0, 7, null, []);
    const mor0 = bt0.pRegs.find((r) => r.tier === 't2').morale;

    const promos1 = M.grantUnitXp(s, 0, 4); // Закалённые ★
    assert.ok(promos1.length >= 3, 'все 3 живых тира повысились до ★');
    assert.equal(M.unitVet(s, 0, 't2').rank, 1);
    assert.equal(M.unitVet(s, 0, 't2').stars, '★');
    assert.ok(M.armyPower(s, 0) > p0, 'ветеранство ★ увеличило armyPower');

    M.grantUnitXp(s, 0, 14); // 18 XP → Гвардия ★★★
    assert.equal(M.unitVet(s, 0, 't2').rank, 3);
    assert.equal(M.unitVet(s, 0, 't2').stars, '★★★');

    const bt3 = B.createBattle(s, 0, 7, null, []);
    const reg3 = bt3.pRegs.find((r) => r.tier === 't2');
    assert.equal(reg3.vetRank, 3);
    assert.equal(reg3.vetStars, '★★★');
    assert.ok(reg3.morale > mor0, 'Гвардия ★★★ начинает бой с повышенной моралью');
    assert.ok(reg3.vetDef >= 0.15, 'Гвардия ★★★ получает бонус защиты в бою');
});

test('Т7 усреднение опыта при найме новобранцев и передаче ветеранов между героями', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 500;
    s.heroes[0].army = { t1: 10 };
    M.grantUnitXp(s, 0, 10); // 10 × t1 по 10 XP (Ветераны ★★)
    assert.equal(M.unitXp(s, 0, 't1'), 10);

    // Нанимаем ещё 10 зелёных новобранцев (0 XP) → среднее = 5 XP (Закалённые ★)
    s.towns[0].pool.t1 = 10;
    assert.equal(M.hire(s, 0, 't1', 10).ok, true);
    assert.equal(M.unitXp(s, 0, 't1'), 5, 'опыт честно усреднился с новобранцами');
    assert.equal(M.unitVet(s, 0, 't1').rank, 1);

    // Передача 10 бойцов герою 1 на том же узле переносит их ветеранство
    s.heroes[1].node = 0; s.heroes[1].army = { t1: 0 };
    assert.equal(M.transfer(s, 0, 1, 't1', 10).ok, true);
    assert.equal(M.unitXp(s, 1, 't1'), 5, 'ветеранство передалось вместе с бойцами');
});

test('Т7 Муштра в городе: 0 ОД, 1 раз/день на героя, сброс в dayEnd, скидка Кузни и sanitizeC3', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 500;
    const c0 = M.drillCost(s);
    s.towns[0].hall = 2; // Кузня 2 ур. (−20%)
    assert.ok(M.drillCost(s) < c0, 'Кузня удешевляет Муштру');

    const r1 = M.drillArmy(s, 0);
    assert.equal(r1.ok, true);
    assert.equal(s.ap[0], 0, 'Муштра строго 0 ОД');
    assert.equal(M.unitXp(s, 0, 't1'), 2);
    assert.equal(M.drillArmy(s, 0).reason, 'day', 'повторная Муштра в тот же день запрещена');

    M.dayEnd(s, '2026-10-06');
    const r2 = M.drillArmy(s, 0);
    assert.equal(r2.ok, true, 'на следующий день Муштра снова доступна');
    assert.equal(M.unitVet(s, 0, 't1').rank, 1, '4 XP → Закалённые ★');

    const clean = SG.sanitizeC3({ ...s, ux: [{ t1: 99, bogus: 5 }, null, {}, {}], ud: [s.day, '2000-01-01', 0, 0] });
    assert.equal(clean.ux[0].t1, 24, 'XP зажат по VET_XP_MAX=24');
    assert.equal(clean.ux[0].bogus, undefined, 'чужой ключ отброшен');
    assert.deepEqual(clean.ud, [s.day, 0, 0, 0], 'старые даты муштры очищены');
});
