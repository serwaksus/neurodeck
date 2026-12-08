'use strict';
// Ф13 «Game Feel Королевства и Помодоро ↔ Королевство»
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const R = require(path.join(ROOT, 'js/campaign3/c3-runtime.js'));

test('Ф13.1 applyPomodoro даёт +1 ресурс сферы и +2 опыта герою при строго 0 ОД (C4)', () => {
    const s = M.newState('2026-10-05');
    const r = M.applyPomodoro(s, 'mind');
    assert.equal(r.ok, true);
    assert.equal(r.resKey, 'kn');
    assert.equal(s.res.kn, 1);
    assert.equal(s.heroes[1].xp, 2);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'инвариант C4: строго 0 ОД');
    assert.equal(s.gd, 0, 'не обходит DEED_GOLD_CAP_DAY');
});

test('Ф13.2 runtime.onPomodoro маппит stat → sphere, app.js и campaign3.js подключены', () => {
    const rt = R.create({
        getFlag: () => true,
        dayKey: () => '2026-10-05',
        sanitize: (x) => x,
        save: () => {},
        render: () => {},
        toast: () => {}
    });
    const r = rt.onPomodoro('wil');
    assert.equal(r.ok, true);
    assert.equal(r.sphere, 'spirit');
    assert.equal(rt.getState().res.wl, 1);

    const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    assert.ok(/NDC3\.onPomodoro\(card\.stat\)/.test(app), 'sweepExpiredPomodoros подключён к NDC3.onPomodoro');

    const ui = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');
    assert.ok(/function tapHaptic\(kind\)/.test(ui), 'haptic-обёртка в campaign3.js');
    assert.ok((ui.match(/tapHaptic\(/g) || []).length >= 10, 'тактильный отклик на ключевых действиях Королевства');
});
