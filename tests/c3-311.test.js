const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const AUDIO_PATH = path.join(root, 'js', 'audio.js');

function freshAudio() {
    delete require.cache[require.resolve(AUDIO_PATH)];
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    return require(AUDIO_PATH);
}

test('3.11 Аудио-синтезатор боя NDAudio.battleSfx: Rule 20 до unlock (no-op) и все 8 боевых звуков', () => {
    const A = freshAudio();
    assert.equal(typeof A.battleSfx, 'function', 'NDAudio.battleSfx экспортирован');
    for (const kind of ['horn', 'volley', 'clash', 'rally', 'rout', 'siege', 'win', 'lose', 'unknown']) {
        assert.doesNotThrow(() => A.battleSfx(kind), 'battleSfx(' + kind + ') безопасен в Node до unlock');
    }
    const src = fs.readFileSync(AUDIO_PATH, 'utf8');
    assert.ok(/if\s*\(!_unlocked\)\s*return;/.test(src), 'battleSfx под гейтом Rule 20 (_unlocked)');
});

test('3.11 Интеграционные пины: c3-battle-ui (battleSfx, is-hit, c3tw-break), campaign3 (3-tab HQ, live map, briefing), app.js (cardWarBadge)', () => {
    const bui = fs.readFileSync(path.join(root, 'js/ui/c3-battle-ui.js'), 'utf8');
    assert.ok(bui.includes('A.battleSfx(kind)'), 'c3-battle-ui использует NDAudio.battleSfx');
    assert.ok(bui.includes('is-hit'), 'c3-battle-ui подсвечивает удар по полку');
    assert.ok(bui.includes('c3tw-break'), 'c3-battle-ui содержит раскладку «Разбор боя»');

    const c3ui = fs.readFileSync(path.join(root, 'js/ui/campaign3.js'), 'utf8');
    assert.ok(c3ui.includes('c3-nembadge') && c3ui.includes('c3-wbadge') && c3ui.includes('c3-trdline'), 'живая карта 3.11 подключена');
    assert.ok(c3ui.includes('data-season="') && c3ui.includes('c3-brief'), 'сезонная атмосфера и умная сводка подключены');
    assert.ok(c3ui.includes('data-c3="town-tab"') && c3ui.includes('townTabsHtml'), '3-вкладочный штаб города подключён');

    const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
    assert.ok(app.includes('cardWarBadge') && app.includes('card-war-tag'), 'военные бейджи на карточках в Колоде подключены');
});
