'use strict';
// Ф5 «Психология честности и возврата»: заморозка s.stk в отдых/лазарет, спокойный честный пропуск (без крови/тряски/sfxFail),
// Offset Framing на экране возврата и маяк ×2 в Королевстве, позитивный фрейм капа 6/6 ОД.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const M = require('../js/campaign3/c3-model.js');
const R = require('../js/campaign3/c3-runtime.js');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const uiSrc = fs.readFileSync(path.join(ROOT, 'js', 'ui', 'campaign3.js'), 'utf8');

function extractFn(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start > -1, 'function not found: ' + name);
    let depth = 0, end = -1;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > -1);
    return src.slice(start, end + 1);
}

test('Ф5-1: dayEnd замораживает s.stk в объявленный отдых и в лазарет (включая последний день лазарета), но сбрасывает в обычный простой', () => {
    const s = M.newState('2026-10-05');
    s.stk = [4, 2, 6, 1];
    // Объявленный отдых на 2026-10-05
    s.rest = ['2026-10-05'];
    M.dayEnd(s, '2026-10-06', { silent: [1, 1, 1, 1] });
    assert.deepEqual(s.stk, [4, 2, 6, 1], 'отдых заморозил серии всех 4 сфер');

    // Лазарет: последний день (left = 1 → после тика lz.on = 0, но текущий день был защищён)
    s.lz = { on: 1, left: 1 };
    M.dayEnd(s, '2026-10-07', { silent: [1, 1, 1, 1] });
    assert.equal(s.lz.on, 0, 'лазарет завершился');
    assert.deepEqual(s.stk, [4, 2, 6, 1], 'последний день лазарета тоже заморозил серии');

    // Обычный день без дел: серии сбрасываются; с делом в Тело — Тело растёт
    s.apDay = [1, 0, 0, 0];
    M.dayEnd(s, '2026-10-08', { silent: [0, 1, 0, 0] });
    assert.deepEqual(s.stk, [5, 0, 0, 0], 'без защиты Тело +1, остальные сброшены в 0');
});

test('Ф5-2: failCard не бьёт кровью, тряской, sfxFail и haptic(error); даёт спокойный тост с 0,5 тени', () => {
    const fn = extractFn(appSrc, 'failCard');
    assert.equal(fn.includes('spawnBloodRain'), false, 'без spawnBloodRain на честном пропуске');
    assert.equal(fn.includes('screenShake'), false, 'без screenShake на честном пропуске');
    assert.equal(fn.includes('sfxFail'), false, 'без резкого sfxFail на честном пропуске');
    assert.equal(fn.includes("haptic('error')"), false, 'без error-вибрации');
    assert.ok(fn.includes("haptic('light')"), 'мягкий тактильный отклик light');
    assert.ok(fn.includes('+0,5 тени'), 'объясняет 0,5 тени');
    assert.ok(fn.includes("ndC3Pend('onHonestSkip'"), 'хук честного пропуска на месте');
});

test('Ф5-3: signalText даёт позитивный фрейм на капе 6/6 и 5/5; comeback() видит паузу ≥ 3 дн. до первого дела', () => {
    let saved = 0;
    const api = R.create({
        getFlag: () => true,
        dayKey: () => '2026-10-10',
        takeStash: () => undefined,
        takeEarly: () => null,
        legacySource: () => ({}),
        sphereRanks: () => [],
        cardsBySphere: () => [0, 0, 0, 0],
        sanitize: (x) => x,
        save: () => { saved++; },
        render: () => {},
        toast: () => {},
        signal: () => {},
    });
    const st = api.ensure();
    st.idle = 3;
    assert.deepEqual(api.comeback(), { active: true, idle: 3, towns: 4 });
    api.onDeed({ kind: 'habit', stat: 'str', rank: 'SS' }); // +6 (comeback ×2 capped at 6)
    assert.equal(api.comeback().active, false, 'после первого дела маяк возвращения гаснет');
    const capTxt = api.signalText({ gained: 0, reason: 'cap', hero: 0 });
    assert.ok(capTxt.includes('ходы дня собраны (6/6)') && capTxt.includes('ранг и серию'), capTxt);
    const taskCapTxt = api.signalText({ gained: 0, reason: 'cap' });
    assert.ok(taskCapTxt.includes('ходы дня собраны (5/5)'), taskCapTxt);
    assert.ok(saved >= 0);
});

test('Ф5-4: showReturnScreen использует Offset Framing (×2 хода), не упоминает налоги Твердынь; applySilentMisses уважает quiet', () => {
    const ret = extractFn(appSrc, 'showReturnScreen');
    assert.ok(ret.includes('c3-comeback') && ret.includes('×2 хода'), 'Offset Framing ×2 на экране возврата');
    assert.equal(ret.includes('налоги Твердынь'), false, 'легаси-подпись удалена');
    assert.ok(uiSrc.includes('function comebackHtml(') && uiSrc.includes('c3-comeback'), 'маяк возвращения в Королевстве');
    const sm = extractFn(appSrc, 'applySilentMisses');
    assert.ok(sm.includes('opts && opts.quiet'), 'applySilentMisses поддерживает подавление дубля тоста при gap≥3');
});
