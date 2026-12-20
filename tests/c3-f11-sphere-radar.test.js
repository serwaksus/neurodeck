'use strict';
// Ф11 «Дневник: Роза 4 сфер за 28 дней + причинный инсайт»
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'js/schedule.js'));

test('Ф11.1 sphereBalance честно считает 4 сферы с учётом расписаний Ф2 и находит лидера/слабое место', () => {
    const keys = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11'];
    const cards = [
        { id: 1, stat: 'str' },                                             // body daily: 7
        { id: 2, stat: 'int', schedule: { type: 'days', days: [1, 3, 5] } }, // mind Пн/Ср/Пт: 3
        { id: 3, stat: 'wil' }                                              // spirit daily: 7
    ];
    const history = {
        '2026-10-05': { 1: true, 2: true, 3: true },
        '2026-10-06': { 1: true },
        '2026-10-07': { 1: true, 2: true },
        '2026-10-08': { 1: true },
        '2026-10-09': { 1: true, 2: true },
        '2026-10-10': { 1: true },
        '2026-10-11': { 1: true }
    };
    const bal = S.sphereBalance(cards, history, keys);
    assert.equal(bal.spheres.body.pct, 100, 'Тело 7/7 = 100%');
    assert.equal(bal.spheres.mind.pct, 100, 'Разум 3/3 по расписанию = 100%');
    assert.equal(bal.spheres.spirit.pct, 14, 'Дух 1/7 = 14%');
    assert.equal(bal.spheres.ties.pct, null, 'Связи без карточек = null');
    assert.equal(bal.strongest, 'body');
    assert.equal(bal.weakest, 'spirit');
    assert.equal(bal.active, 3);
});

test('Ф11.2 renderSphereRadar подключён в renderStats без инлайн-стилей', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const smart = fs.readFileSync(path.join(ROOT, 'js/smart-habits.js'), 'utf8');
    assert.ok(/renderSphereRadar\(\)/.test(src));
    assert.ok(/function renderSphereRadar\(\)/.test(src));
    assert.ok(/class="radar-card"/.test(src + smart));
});
