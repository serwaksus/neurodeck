'use strict';
// Ф10 «Чистка хвостов 2.0 + FTUE-компас первых 3 шагов»
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

test('Ф10.1 в app.js нет ложных подсказок 2.0 и мёртвого достижения Полкоролевства', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const smart = fs.readFileSync(path.join(ROOT, 'js/smart-habits.js'), 'utf8');
    const combined = src + '\n' + smart;
    assert.ok(!/оборона гарнизона, скидка найма/.test(combined), 'устаревшая подсказка вкладки Герой удалена');
    assert.ok(!/только воскресные осады/.test(combined), 'воскресные осады заменены на понедельничный ход пороков');
    assert.ok(!/name:\s*'Полкоролевства',\s*desc:\s*'Захватить твердынь'/.test(combined), 'мёртвое достижение 2.0 заменено на живые узлы Королевства');
    assert.ok(/Узлов под твоим флагом на карте/.test(combined), 'достижение Полкоролевства считает живые узлы Королевства');
    assert.ok(/siege:\s*'⚔ Бой'/.test(src), 'категория микшера обновлена на Бой');
});

test('Ф10.2 FTUE-компас рендерится в campaign3.js только на неделе 1 Карты 1 и сам исчезает', () => {
    const src = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');
    assert.ok(/function ftueHtml\(s\)/.test(src));
    assert.ok(/\(s\.mp \|\| 1\) > 1 \|\| \(s\.wk \|\| 0\) > 0/.test(src), 'автоматически скрывается после недели 1 / Карты 1');
    assert.ok(/if \(d1 && d2 && d3\) return '';/.test(src), 'автоматически исчезает после 3 шагов');
});
