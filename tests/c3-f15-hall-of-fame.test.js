'use strict';
// Ф15 «Зал Славы сезонов (s.hof)» в Летописи
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const G = require(path.join(ROOT, 'js/state-guards.js'));

test('Ф15.1 newMap записывает пройденную карту в hof (≤ 8 записей), пропускает незавершённый сезон и даёт 0 ОД', () => {
    let s = M.newState('2026-10-05');
    assert.equal(s.hof, undefined, 'на свежей Карте 1 поля hof нет (0 байт)');

    // Незавершённый сезон по таймеру не попадает в Зал Славы
    s.wk = 12;
    const lost = M.newMap(s);
    assert.equal(lost.hof, undefined, 'без победы запись в hof не добавляется');

    // Проходим 10 карт подряд с разными пактами — хранятся последние 8
    let cur = M.newState('2026-10-05');
    for (let i = 1; i <= 10; i++) {
        cur.wk = 9 + (i % 3);
        cur.done = true;
        cur = M.newMap(cur, i >= 1 ? ['frost', 'tithe', 'duel'][i % 3] : undefined);
    }
    assert.equal(cur.hof.length, 8, 'потолок Зала Славы — 8 записей');
    assert.equal(cur.hof[0].mp, 3, 'сохранены самые свежие 8 карт (3..10)');
    assert.equal(cur.hof[7].mp, 10);
    assert.ok(['frost', 'tithe', 'duel'].includes(cur.hof[7].p), 'пакт сохранён в записи');
    assert.deepEqual(cur.ap, [0, 0, 0, 0], 'строго 0 ОД');
    assert.ok(Buffer.byteLength(JSON.stringify(cur), 'utf8') <= 4096, 'сейв с полным hof ≤ 4096 Б');
});

test('Ф15.2 STATE_GUARDS.sanitizeC3 сохраняет валидный hof и отбрасывает мусор', () => {
    let s = M.newState('2026-10-05');
    s.wk = 10; s.done = true;
    const m2 = M.newMap(s, 'duel');
    m2.hof.push({ mp: 99999, wk: -5, cyc: 3, p: '<xss>', d: 'bad-date' });
    const clean = G.sanitizeC3(m2);
    assert.equal(clean.hof.length, 2);
    assert.equal(clean.hof[0].mp, 1);
    assert.equal(clean.hof[0].wk, 11);
    assert.equal(clean.hof[1].mp, 999);
    assert.equal(clean.hof[1].wk, 1);
    assert.equal(clean.hof[1].p, undefined, 'невалидный пакт отброшен');
    assert.equal(clean.hof[1].d, m2.day, 'битая дата заменена на day');
});
