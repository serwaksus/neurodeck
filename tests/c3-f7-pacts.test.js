'use strict';
// Ф7 «Эндгейм Карт 2–4»: newMap с cyc/mp до choosePlan, масштабирование Укрепления узла,
// 3 Сезонных Пакта (frost / tithe / duel, строго 0 ОД), whitelist в STATE_GUARDS.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const G = require(path.join(ROOT, 'js/state-guards.js'));

function map2(pactId) {
    const m1 = M.newState('2026-10-05');
    m1.done = true;
    return M.newMap(m1, pactId);
}

test('Ф7.1 newMap выставляет cyc и mp до инициализации планов, пакт опционален', () => {
    const m1 = M.newState('2026-10-05');
    assert.equal(m1.pact, undefined, 'на Карте 1 поля pact нет (0 байт)');
    assert.equal(M.choosePact(m1, 'frost').ok, false, 'на Карте 1 пакт запрещён');

    const m2 = map2();
    assert.equal(m2.mp, 2);
    assert.equal(m2.cyc, 1);
    assert.equal(m2.pact, undefined);
    assert.ok(m2.fac.every((f) => Array.isArray(f.pl) && f.pl.length === 2), 'планы созданы сразу');

    const r1 = M.choosePact(m2, 'frost');
    assert.equal(r1.ok, true);
    assert.equal(m2.pact, 'frost');
    assert.equal(M.choosePact(m2, 'tithe').reason, 'chosen', 'повторный выбор пакта запрещён');

    const late = map2();
    late.wk = 1;
    assert.equal(M.choosePact(late, 'duel').reason, 'late', 'после недели 1 пакт закрыт');
});

test('Ф7.2 масштабирование Укрепления узла сохраняет порог 1 тени на Картах 2–4 (нет обрыва сложности)', () => {
    assert.equal(M.planFxDef(M.newState('2026-10-05')), D.C.PLAN_FX_DEF, 'на Карте 1 ровно PLAN_FX_DEF (20)');
    for (let cyc = 1; cyc <= 3; cyc++) {
        const s = M.newState('2026-10-05', null, { cyc, mp: cyc + 1 });
        s.own = s.own.slice(0, 1) + '1' + s.own.slice(2);
        s.res.st = 10;
        const before = M.nodeDefense(s, 1);
        assert.equal(before, D.C.NODE_DEF, 'неукреплённый узел остаётся 40');
        const r = M.fortifyNode(s, 1);
        assert.equal(r.ok, true);
        assert.equal(r.def, D.C.NODE_DEF + M.planFxDef(s));
        const p1 = M.powerAt(s, 0, 1, false, 0);
        assert.ok(p1 / r.def <= D.C.FAC_RATIO, `cyc=${cyc}: укреплённый узел (${r.def}) обязан отбивать 1 тень (${p1})`);
    }
});

test('Ф7.3 Сезонные Пакты работают механически и дают строго 0 ОД (инвариант C4)', () => {
    // 1. Холодный фронт: топи стоят 1 ход вместо 2, пороки и логова +10%
    const plain = map2();
    const frost = map2('frost');
    assert.equal(M.nodeCost(plain, 13), 2, 'без пакта топь стоит 2 хода');
    assert.equal(M.nodeCost(frost, 13), 1, 'с Холодным фронтом топь стоит 1 ход');
    assert.equal(M.nodeCost(frost, 5), 1, 'Холодный фронт также снимает Вязкие топи Лени');
    assert.ok(M.nodeDefense(frost, D.LAIR) > M.nodeDefense(plain, D.LAIR), 'Цитадель +10%');
    assert.ok(M.powerAt(frost, 0, 2, false, 0) > M.powerAt(plain, 0, 2, false, 0), 'натиск +10%');
    assert.deepEqual(frost.ap, [0, 0, 0, 0], 'Холодный фронт: 0 ОД');

    // 2. Железная десятина: города -2💰/д, шахты +1 ресурса/д
    const tithe = map2('tithe');
    assert.equal(M.townIncome(tithe, 0), M.townIncome(plain, 0) - D.C.PACT_TITHE_GOLD);
    tithe.own = tithe.own.slice(0, 2) + '1' + tithe.own.slice(3); // занята шахта Стали
    const st0 = tithe.res.st, g0 = tithe.res.g;
    M.dayEnd(tithe, '2026-10-06');
    assert.equal(tithe.res.st - st0, D.C.MINE_DAY + D.C.PACT_TITHE_MINE, 'шахта даёт 2 ресурса/д');
    assert.equal(tithe.res.g - g0, 4 * (D.C.GOLD_TOWN_DAY - D.C.PACT_TITHE_GOLD), '4 города по 6💰/д');
    assert.deepEqual(tithe.ap, [0, 0, 0, 0], 'Железная десятина: 0 ОД');

    // 3. Клятва реванша: ответ ×2 даёт +15💰 за победу, неснятая стойка опаснее
    const duel = map2('duel');
    duel.heroes[0].node = 1;
    duel.heroes[0].army.t1 = 80;
    duel.ap[0] = 3;
    const st = M.nodeStance(duel, 2); // враждебная шахта (узел 2)
    const bpNo = M.battleParams(duel, 0, 2, null);
    const bpPlain = M.battleParams(plain, 0, 2, null);
    if (st === 'wall') assert.ok(bpNo.def > bpPlain.def, 'Стена опаснее под Клятвой реванша');
    if (st === 'ambush') assert.ok(bpNo.atk < bpPlain.atk, 'Засада опаснее под Клятвой реванша');
    if (st === 'onslaught') assert.ok(bpNo.attrMult > bpPlain.attrMult, 'Натиск опаснее под Клятвой реванша');
    const counterKind = D.STANCES[st].counter;
    const gBefore = duel.res.g;
    const res = M.engage(duel, 0, 2, { kind: counterKind, p: 0.15 });
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    assert.equal(res.countered, true);
    assert.equal(res.loot.g, D.C.PACT_DUEL_GOLD, 'ответная тактика принесла +15💰 добычи');
    assert.equal(duel.res.g - gBefore, D.C.PACT_DUEL_GOLD);
    assert.equal(duel.gd, 0, 'боевая добыча пакта не обходит и не тратит дневной лимит золота дел');
});

test('Ф7.4 STATE_GUARDS.sanitizeC3 сохраняет валидный pact на mp >= 2 и отбрасывает мусор / mp === 1', () => {
    const m2 = map2('duel');
    const clean = G.sanitizeC3(m2);
    assert.equal(clean.pact, 'duel');

    const bad = Object.assign({}, m2, { pact: '<script>' });
    assert.equal(G.sanitizeC3(bad).pact, undefined);

    const m1 = Object.assign({}, M.newState('2026-10-05'), { pact: 'frost' });
    assert.equal(G.sanitizeC3(m1).pact, undefined, 'на Карте 1 pact не сохраняется');
});
