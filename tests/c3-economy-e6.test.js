// Кампания 3.5, Э6 «Экономика: полное дерево» — юнит-тесты П6.1 и П6.2.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js', 'campaign3', 'c3-data.js'));
const M = require(path.join(ROOT, 'js', 'campaign3', 'c3-model.js'));
const G = require(path.join(ROOT, 'js', 'state-guards.js'));
const LEGACY_UNIT_POWER = { t1: 2, t2: 6, t3: 16, t4: 45, t5: 140, t6: 450, t7: 1400 };

const BODY = 0, MIND = 1, SPIRIT = 2, TIES = 3;

test('П6.1 существа t1..t7: сила совпадает с UNIT_TIERS, цены с соседним и противоположным ресурсами', () => {
    assert.deepEqual(D.UNIT_KEYS, ['t1', 't2', 't3', 't4', 't5', 't6', 't7']);
    D.UNIT_KEYS.forEach((k) => {
        assert.equal(D.UNITS[k].power, LEGACY_UNIT_POWER[k], k + ' power parity');
    });
    // T6 в городе Тела (0): 10 стали (own), 5 знаний (nb=1), 2 воли (opp=2)
    assert.deepEqual(M.resNeed(D.UNITS.t6, 1, BODY), { st: 10, kn: 5, wl: 2 });
    // T7 в городе Духа (2): 16 воли (own=2), 8 влияния (nb=3), 4 стали (opp=0)
    assert.deepEqual(M.resNeed(D.UNITS.t7, 1, SPIRIT), { wl: 16, in: 8, st: 4 });
});

test('П6.1 дерево из 8 построек: все условия, цены (own/nb/opp), 1 стройка/день на город и дистанционная стройка (Д6)', () => {
    const s = M.newState('2026-10-05');
    s.res = { g: 5000, st: 200, kn: 200, wl: 200, in: 200 };
    s.heroes[BODY].node = 5; // герой далеко — стройка издалека всё равно работает (Д6)

    // Без Зала 1 Казармы t2 закрыты
    assert.equal(M.buildDwellingAt(s, BODY, 't2').reason, 'prereq');
    // Строим Зал 1 издалека
    assert.equal(M.buyHallAt(s, BODY).ok, true);
    assert.equal(s.towns[BODY].hall, 1);
    assert.equal(M.townBuiltToday(s, BODY), true);
    // Вторая стройка в тот же день в том же городе отклоняется с причиной 'day'
    assert.equal(M.buildTownHall(s, BODY).reason, 'day');
    assert.equal(M.buildDwellingAt(s, BODY, 't2').reason, 'day');
    assert.equal(M.buyHallAt(s, BODY).reason, 'day');
    // Но в ДРУГОМ своём городе в тот же день строить можно
    assert.equal(M.buildTownHall(s, MIND).ok, true);
    assert.equal(M.townHall(s, MIND), 1);

    // Проходим всё дерево в городе Тела (по 1 стройке в день)
    const nextDay = (i) => M.dayEnd(s, '2026-10-' + String(6 + i).padStart(2, '0'), {});
    nextDay(0);
    assert.equal(M.townBuiltToday(s, BODY), false);
    assert.equal(M.buildDwellingAt(s, BODY, 't3').reason, 'prereq', 't3 требует t2');
    assert.equal(M.buildDwellingAt(s, BODY, 't2').ok, true);

    nextDay(1); assert.equal(M.buildDwellingAt(s, BODY, 't3').ok, true);
    nextDay(2);
    assert.equal(M.buildDwellingAt(s, BODY, 't4').reason, 'prereq', 't4 требует Ратушу 1');
    assert.equal(M.buildTownHall(s, BODY).ok, true); // th=1

    nextDay(3); assert.equal(M.buildDwellingAt(s, BODY, 't4').ok, true);
    nextDay(4);
    assert.equal(M.buildDwellingAt(s, BODY, 't5').reason, 'prereq', 't5 требует Зал 2');
    assert.equal(M.buyHallAt(s, BODY).ok, true); // hall=2

    nextDay(5); assert.equal(M.buildDwellingAt(s, BODY, 't5').ok, true);
    nextDay(6);
    assert.equal(M.buildDwellingAt(s, BODY, 't6').reason, 'prereq', 't6 требует Ратушу 2');
    assert.equal(M.buildTownHall(s, BODY).ok, true); // th=2

    nextDay(7);
    const wlBefore6 = s.res.wl;
    assert.equal(M.buildDwellingAt(s, BODY, 't6').ok, true);
    assert.equal(s.res.wl, wlBefore6 - 4, 'Роща Терна в Теле списывает 4 Воли (противоположная сфера)');

    nextDay(8);
    assert.equal(M.buildDwellingAt(s, BODY, 't7').reason, 'prereq', 't7 требует Ратушу 3 и Зал 3');
    assert.equal(M.buildTownHall(s, BODY).ok, true); // th=3
    nextDay(9); assert.equal(M.buyHallAt(s, BODY).ok, true); // hall=3
    nextDay(10);
    assert.equal(M.townFullyBuilt(s, BODY), false);
    const wlBefore7 = s.res.wl;
    assert.equal(M.buildDwellingAt(s, BODY, 't7').ok, true);
    assert.equal(s.res.wl, wlBefore7 - 8, 'Чертог Угасания списывает 8 противоположного ресурса');
    assert.equal(M.townFullyBuilt(s, BODY), true);

    // Потерянный город строить нельзя
    s.own = s.own.slice(0, D.TOWNS[TIES]) + '5' + s.own.slice(D.TOWNS[TIES] + 1);
    assert.equal(M.buildTownHall(s, TIES).reason, 'lost');
});

test('П6.1 доход и оборона города по уровню Ратуши + перенос Ратуши на новую карту', () => {
    const s = M.newState('2026-10-05');
    s.heroes[BODY].node = 1; // убрали героя из города, чтобы мерить чистые стены + гарнизон
    const def0 = M.nodeDefense(s, D.TOWNS[BODY]);
    assert.equal(M.townIncome(s, BODY), D.C.GOLD_TOWN_DAY);

    const expectedGold = [15, 22, 30];
    expectedGold.forEach((eg, idx) => {
        s.towns[BODY].th = idx + 1;
        assert.equal(M.townIncome(s, BODY), eg, 'доход при Ратуше ' + (idx + 1));
        assert.equal(M.nodeDefense(s, D.TOWNS[BODY]), def0 + (idx + 1) * D.C.TOWN_HALL_DEF, 'стены +' + ((idx + 1) * 20));
    });

    // Суточный доход реально начисляет 30💰 за Ратушу 3 (и 8💰 за остальные 3 города)
    const g0 = s.res.g;
    M.dayEnd(s, '2026-10-06', {});
    assert.equal(s.res.g, g0 + 30 + 3 * D.C.GOLD_TOWN_DAY);

    // Перенос на новую карту: Ратуша ≥ 2 → 1, Ратуша 1 → 0, жилища не переносятся
    s.towns[BODY].th = 3; s.towns[MIND].th = 2; s.towns[SPIRIT].th = 1; s.towns[TIES].th = 0;
    s.towns[BODY].dw = { t2: 1, t3: 1, t4: 1, t5: 1, t6: 1, t7: 1 };
    const next = M.newMap(s);
    assert.equal(M.townHall(next, BODY), 1);
    assert.equal(M.townHall(next, MIND), 1);
    assert.equal(M.townHall(next, SPIRIT), 0);
    assert.equal(M.townHall(next, TIES), 0);
    assert.equal(next.towns[BODY].dw.t2 || 0, 0, 'жилища не переносятся');
    assert.equal(next.towns[BODY].dw.t7 || 0, 0);
});

test('П6.1 прирост 7 видов существ (t7 — только чётные недели) и hireAll по всем 7 тирам', () => {
    const s = M.newState('2026-10-05');
    s.towns[BODY].dw = { t2: 1, t3: 1, t4: 1, t5: 1, t6: 1, t7: 1 };
    s.apWeek = [7, 0, 0, 0];
    // Неделя 1 (wk становится 1 — нечётная): t1..t6 растут, t7 НЕ растёт
    M.weekEnd(s);
    assert.equal(s.wk, 1);
    assert.equal(s.towns[BODY].pool.t2, 9);
    assert.equal(s.towns[BODY].pool.t4, 4);
    assert.equal(s.towns[BODY].pool.t6, 1);
    assert.equal(s.towns[BODY].pool.t7 || 0, 0, 't7 не растёт в нечётную неделю');

    // Неделя 2 (wk становится 2 — чётная): t7 растёт на 1
    s.apWeek = [7, 0, 0, 0];
    M.weekEnd(s);
    assert.equal(s.wk, 2);
    assert.equal(s.towns[BODY].pool.t7, 1, 't7 растёт в чётную неделю');

    // hireAll нанимает жадно t7 → t6 → ... → t1
    s.res = { g: 10000, st: 200, kn: 200, wl: 200, in: 200 };
    const r = M.hireAll(s, BODY);
    assert.equal(r.ok, true);
    assert.equal(s.heroes[BODY].army.t7, 1);
    assert.equal(s.heroes[BODY].army.t6, 2);
    assert.equal(s.heroes[BODY].army.t4, 8);
    assert.equal(s.heroes[BODY].army.t2, 18);
    assert.equal(s.towns[BODY].pool.t7, 0);
});

test('П6.2 миграция сейва v7 эпохи Э1/Э5 без потерь и sanitizeC3 расширенной формы', () => {
    // 1. Фикстура Э1 грузится без сброса, новые ключи отсутствуют/0, старые целы
    const e1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'c3-e1-save.json'), 'utf8'));
    const c1 = G.sanitizeC3(JSON.parse(JSON.stringify(e1)));
    assert.equal(c1.v, 7);
    assert.equal(c1.res.g, e1.res.g);
    assert.equal(c1.towns[0].hall, e1.towns[0].hall);
    assert.equal(M.townHall(c1, 0), 0);
    assert.equal(c1.towns[0].dw.t2, undefined);

    // 2. Сейв Э5 со старыми dw.t3=1, dw.t5=1 (без t2/t4/th) сохраняет dw.t3 и dw.t5!
    const e5 = M.newState('2026-10-05');
    e5.towns[0].dw = { t3: 1, t5: 1 };
    e5.towns[0].hall = 2;
    const c5 = G.sanitizeC3(JSON.parse(JSON.stringify(e5)));
    assert.equal(c5.towns[0].dw.t3, 1);
    assert.equal(c5.towns[0].dw.t5, 1, 'старые dw.t5 из сейва Э5 не теряются при миграции');
    assert.equal(c5.towns[0].hall, 2);

    // 3. Расширенная форма Э6 проходит байт-стабильный раундтрип, а мусор отсекается
    const e6 = M.newState('2026-10-05');
    e6.heroes[0].army.t2 = 5; e6.heroes[0].army.t7 = 1;
    e6.towns[0].pool.t4 = 3; e6.towns[0].dw = { t2: 1, t3: 1, t4: 1, t5: 1, t6: 1, t7: 1 };
    e6.towns[0].th = 2; e6.towns[0].bd = '2026-10-05';
    const r1 = G.sanitizeC3(JSON.parse(JSON.stringify(e6)));
    assert.deepEqual(r1.heroes[0].army, e6.heroes[0].army);
    assert.deepEqual(r1.towns[0], e6.towns[0]);

    const dirty = JSON.parse(JSON.stringify(e6));
    dirty.towns[0].th = 99;
    dirty.towns[0].bd = '2026-10-04'; // вчерашняя отметка
    dirty.towns[1].dw = { t3: 0, t5: 1, t6: 1, t7: 1 }; // нарушение цепочки
    const fixed = G.sanitizeC3(dirty);
    assert.equal(fixed.towns[0].th, 3);
    assert.equal(fixed.towns[0].bd, undefined, 'чужой день стройки отброшен');
    assert.equal(fixed.towns[1].dw.t5, 0);
    assert.equal(fixed.towns[1].dw.t6, 0);
    assert.equal(fixed.towns[1].dw.t7, 0);
});
