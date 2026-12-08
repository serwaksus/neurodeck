'use strict';
// Ф14 «Планировщик отдыха на 7 дней вперёд + карточка шаринга Королевства»
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));

test('Ф14.1 модель позволяет планировать отдых на 1..7 дней вперёд с лимитом 2/неделю на каждую календарную неделю', () => {
    const s = M.newState('2026-10-08'); // четверг
    assert.equal(M.declareRest(s, '2026-10-10').ok, true, 'суббота этой недели');
    assert.equal(M.declareRest(s, '2026-10-11').ok, true, 'воскресенье этой недели');
    assert.equal(M.declareRest(s, '2026-10-09').reason, 'cap', 'пятница этой недели — лимит 2/2 исчерпан');
    assert.equal(M.declareRest(s, '2026-10-12').ok, true, 'понедельник следующей недели — отдельный лимит 2/нед');
    assert.equal(M.cancelRest(s, '2026-10-10').ok, true, 'отмена субботы освобождает слот');
    assert.equal(M.declareRest(s, '2026-10-09').ok, true, 'пятница снова доступна');
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'строго 0 ОД');
});

test('Ф14.2 UI планировщика отдыха (7 дней) и шаринг Королевства подключены', () => {
    const ui = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');
    assert.ok(/c3-restdays/.test(ui));
    assert.ok(/data-c3="rest-day"/.test(ui));
    const st = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
    assert.ok(/NeuroDeck — Королевство/.test(st));
});
