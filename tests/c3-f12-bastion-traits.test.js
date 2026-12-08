'use strict';
// Ф12 «Уникальные черты 4 оплотов на Картах 2+» (строго 0 ОД, 0 байт в сейве,
// неактивны на Карте 1, снимаются взятием каждого оплота).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));

function map2() {
    const m1 = M.newState('2026-10-05');
    m1.done = true;
    return M.newMap(m1);
}

test('Ф12.1 черты оплотов неактивны на Карте 1 и активны на Карте 2+ пока оплот стоит', () => {
    const m1 = M.newState('2026-10-05');
    for (let f = 0; f < 4; f++) assert.equal(M.bastionTraitActive(m1, f), false, 'Карта 1: черта выключена');
    const m2 = map2();
    for (let f = 0; f < 4; f++) assert.equal(M.bastionTraitActive(m2, f), true, 'Карта 2: черта активна');
    assert.deepEqual(m2.ap, [0, 0, 0, 0], 'строго 0 ОД');
});

test('Ф12.2 все 4 черты работают механически на Карте 2 и снимаются при падении оплота', () => {
    const m1 = M.newState('2026-10-05');
    const m2 = map2();

    // 1. Лень: топь Тела (узел 5) +1 ОД (3 вместо 2; после падения Оплота Лени снова 2)
    assert.equal(M.nodeCost(m1, 5), 2);
    assert.equal(M.nodeCost(m2, 5), 3, 'Вязкие топи: топь Тела стоит 3 хода');
    m2.fac[0].dead = 1;
    assert.equal(M.nodeCost(m2, 5), 2, 'после падения Оплота Лени топь снова 2 хода');

    // 2. Уныние: натиск +5% пока оплот стоит
    const pWith = M.powerAt(m2, 2, 2, false, 0);
    m2.fac[2].dead = 1;
    const pWithout = M.powerAt(m2, 2, 2, false, 0);
    assert.ok(pWith > pWithout, 'Тяжёлый гнёт усиливает натиск Уныния на +5%');

    // 3. Отчуждение: цена найма +5% пока оплот стоит
    const gWith = M.hireGold(m2, 't4', 1); // 100 * 1.05 = 105
    m2.fac[3].dead = 1;
    const gWithout = M.hireGold(m2, 't4', 1); // 100
    assert.equal(gWith, 105, 'Холодный рынок: +5% цены найма');
    assert.equal(gWithout, 100, 'после падения Оплота Отчуждения цена найма нормальная');

    // 4. Рассеянность: на смене недели укрывает туманом дальний видимый нейтральный узел Разума
    const m2d = map2();
    m2d.seen = m2d.seen.slice(0, 14) + '1' + m2d.seen.slice(15); // узел 14 (тайник Разума, нейтрал, без героя)
    assert.equal(m2d.seen.charAt(14), '1');
    M.weekEnd(m2d);
    assert.equal(m2d.seen.charAt(14), '0', 'Завеса тумана укрыла узел 14 в понедельник');
    assert.deepEqual(m2d.ap, [0, 0, 0, 0], 'строго 0 ОД');
});
