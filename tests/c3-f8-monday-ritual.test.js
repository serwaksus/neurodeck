'use strict';
// Ф8 «Понедельничный ритуал»: учёт расписания Ф2 в недельном %,
// причинное эхо карты, ≤ 1 фокус-угроза (§3 п.7) и 1-клик действие строго 0 ОД.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const S = require(path.join(ROOT, 'js/schedule.js'));

test('Ф8.1 expectedInDays считает честный план недели для daily, days и weekly карточек', () => {
    const weekKeys = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11'];
    const cards = [
        { id: 1, stat: 'str' },                                        // daily: 7
        { id: 2, stat: 'int', schedule: { type: 'days', days: [1, 3, 5] } }, // Пн/Ср/Пт: 3
        { id: 3, stat: 'wil', schedule: { type: 'weekly', target: 2 } }      // 2×/нед: 2
    ];
    const planned = cards.reduce((acc, c) => acc + S.expectedInDays(c, weekKeys), 0);
    assert.equal(planned, 12, '7 + 3 + 2 = 12 вместо несправедливых 21');
    const rate = Math.min(100, Math.round(12 / planned * 100));
    assert.equal(rate, 100);
});

test('Ф8.2 mondayRitual: позитивное эхо и спокойная неделя → фокус «На карту», 0 рисков', () => {
    const s = M.newState('2026-10-12');
    s.stk = [7, 2, 0, 0];
    const r = M.mondayRitual(s, [
        { f: 0, kind: 'retreat', node: 5 },
        { f: 1, kind: 'calm', node: -1 },
        { f: 2, kind: 'calm', node: -1 },
        { f: 3, kind: 'calm', node: -1 }
    ]);
    assert.equal(r.lead.sphere, 'body');
    assert.equal(r.lead.streak, 7);
    assert.match(r.echoOk, /Лень.*отступила/i);
    assert.equal(r.echoRisk, null, 'при тихой карте негативного блока нет');
    assert.equal(r.action.kind, 'map');
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'ритуал не даёт ОД (C4)');
});

test('Ф8.3 mondayRitual: при угрозе узлу и наличии 3 ресурсов предлагает 1-клик «Укрепить узел» (0 ОД)', () => {
    const s = M.newState('2026-10-12');
    // Узел 5 (топь в регионе Тела, смежный с оплотом Лени 7) принадлежит игроку
    s.own = s.own.slice(0, 5) + '1' + s.own.slice(6);
    s.gar[5] = 0;
    s.fac[0].pl = [M.PLAN.ATK, 5];
    s.fac[0].sh = [0, 0, 0, 0, 0, 1, 0]; // 1 тень → power 69 vs def 40 → pass!
    s.res.st = 5;
    const r = M.mondayRitual(s, null);
    assert.equal(typeof r.echoRisk, 'string', 'ровно 1 риск');
    assert.match(r.echoRisk, /Лень/);
    assert.equal(r.action.kind, 'fortify');
    assert.equal(r.action.node, 5);
    assert.equal(r.action.cost, D.C.PLAN_FX_COST);
    const fr = M.fortifyNode(s, r.action.node);
    assert.equal(fr.ok, true);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'укрепление из ритуала даёт 0 ОД');
});

test('Ф8.4 mondayRitual: без ресурса на укрепление предлагает 1-клик «Обет перемирия» (0 ОД)', () => {
    const s = M.newState('2026-10-12');
    s.own = s.own.slice(0, 5) + '1' + s.own.slice(6);
    s.gar[5] = 0;
    s.fac[0].pl = [M.PLAN.ATK, 5];
    s.fac[0].sh = [0, 0, 0, 0, 0, 1, 0];
    s.res.st = 0; // нет 3 Стали → откат к обету перемирия
    const r = M.mondayRitual(s, null);
    assert.equal(r.action.kind, 'truce');
    assert.equal(r.action.f, 0);
    const tr = M.declareTruce(s, r.action.f);
    assert.equal(tr.ok, true);
    assert.equal(s.fac[0].truce, 1);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'обет из ритуала даёт 0 ОД');
});
