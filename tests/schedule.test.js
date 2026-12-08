'use strict';
// Ф2 «Гибкое расписание привычек»: чистый модуль js/schedule.js, санитайзер js/state-guards.js
// и интеграция с checkDailyReset / applySilentMisses / checkBloodOathDaily / pickTodayCard в js/app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const S = require('../js/schedule.js');
const SG = require('../js/state-guards.js');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

function extractFn(name) {
    const anchor = 'function ' + name + '(';
    const start = appSrc.indexOf(anchor);
    assert.ok(start > -1, 'function not found: ' + name);
    let depth = 0, end = -1;
    for (let i = appSrc.indexOf('{', start); i < appSrc.length; i++) {
        if (appSrc[i] === '{') depth++;
        else if (appSrc[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > -1, 'unbalanced braces: ' + name);
    return appSrc.slice(start, end + 1);
}

// MSK-полдень по ключу YYYY-MM-DD (UTC+3 → 09:00 UTC)
const mskNoon = (dayKey) => Date.parse(dayKey + 'T09:00:00Z');

// ==================== 1. Календарь и санитайзер ====================

test('schedule: ISO-дни недели и границы недели Пн–Вс', () => {
    // 2026-12-07 — понедельник, 2026-12-13 — воскресенье
    assert.equal(S.isoWeekday('2026-12-07'), 1);
    assert.equal(S.isoWeekday('2026-12-08'), 2);
    assert.equal(S.isoWeekday('2026-12-13'), 7);
    assert.equal(S.mondayOf('2026-12-07'), '2026-12-07');
    assert.equal(S.mondayOf('2026-12-10'), '2026-12-07');
    assert.equal(S.mondayOf('2026-12-13'), '2026-12-07');
    assert.equal(S.sundayOf('2026-12-07'), '2026-12-13');
    assert.equal(S.shiftDayKey('2026-12-14', -1), '2026-12-13');
    assert.equal(S.diffDays('2026-12-07', '2026-12-10'), 3);
    assert.equal(S.mskDayFromTs(Date.parse('2026-12-07T21:30:00Z')), '2026-12-08'); // 00:30 MSK
});

test('schedule: sanitize и sanitizeCard сохраняют days/weekly и не раздувают daily', () => {
    assert.equal(S.sanitize(null), null);
    assert.equal(S.sanitize({ type: 'daily' }), null);
    assert.equal(S.sanitize({ type: 'days', days: [] }), null);
    assert.equal(S.sanitize({ type: 'days', days: [1, 2, 3, 4, 5, 6, 7] }), null);
    assert.deepEqual(S.sanitize({ type: 'days', days: [5, 1, 3, 1, 9, 0, 'x'] }), { type: 'days', days: [1, 3, 5] });
    assert.equal(S.sanitize({ type: 'weekly', target: 7 }), null);
    assert.equal(S.sanitize({ type: 'weekly', target: 99 }), null);
    assert.deepEqual(S.sanitize({ type: 'weekly', target: 0 }), { type: 'weekly', target: 1 });
    assert.deepEqual(S.sanitize({ type: 'weekly', target: 3 }), { type: 'weekly', target: 3 });

    const dailyCard = SG.sanitizeCard({ id: 1, name: 'Зарядка' }, 1);
    assert.equal('schedule' in dailyCard, false, 'daily не добавляет лишний ключ в сейв');

    const daysCard = SG.sanitizeCard({ id: 2, name: 'Бег', schedule: { type: 'days', days: [5, 1, 3] }, wkKey: '2026-12-07', wkDays: [1] }, 2);
    assert.deepEqual(daysCard.schedule, { type: 'days', days: [1, 3, 5] });
    assert.equal('wkKey' in daysCard, false, 'wkKey хранится только для weekly');

    const wkCard = SG.sanitizeCard({ id: 3, name: 'Зал', schedule: { type: 'weekly', target: 3 }, wkKey: '2026-12-07', wkDays: [5, 1, 1, 9] }, 3);
    assert.deepEqual(wkCard.schedule, { type: 'weekly', target: 3 });
    assert.equal(wkCard.wkKey, '2026-12-07');
    assert.deepEqual(wkCard.wkDays, [1, 5]);
});

test('schedule: короткие русские подписи расписания', () => {
    assert.equal(S.formatLabel({ id: 1 }), '');
    assert.equal(S.formatLabel({ id: 2, schedule: { type: 'days', days: [1, 2, 3, 4, 5] } }), 'Будни');
    assert.equal(S.formatLabel({ id: 3, schedule: { type: 'days', days: [6, 7] } }), 'Выходные');
    assert.equal(S.formatLabel({ id: 4, schedule: { type: 'days', days: [1, 3, 5] } }), 'Пн·Ср·Пт');
    assert.equal(S.formatLabel({ id: 5, schedule: { type: 'weekly', target: 3 }, wkKey: '2026-12-07', wkDays: [1, 3] }, '2026-12-09', {}), '2/3 нед');
});

// ==================== 2. Режим «Дни недели» (days) ====================

test('days (Пн·Ср·Пт): в выходной Вт нет пропуска, нет кнопки ✕ и стрик не рвётся', () => {
    const card = {
        id: 10, stat: 'str', streak: 4,
        schedule: { type: 'days', days: [1, 3, 5] },
        firstCompletedAt: mskNoon('2026-12-01'),
        lastCompletedAt: mskNoon('2026-12-07') // Пн выполнен
    };
    const hist = { '2026-12-07': { 10: true } };

    // Вторник 2026-12-08 — выходной
    assert.equal(S.isPlannedToday(card, '2026-12-08', hist), false);
    assert.equal(S.isSkippableToday(card, '2026-12-08', hist), false);
    assert.equal(S.isSilentMissOnDay(card, '2026-12-08', hist), false, 'Вт — выходной, не молчаливый пропуск');
    assert.equal(S.shouldBreakStreak(card, '2026-12-08', hist), false, 'Вт утром стрик цел');
    assert.equal(S.shouldBreakStreak(card, '2026-12-09', hist), false, 'Ср утром после выходного Вт стрик цел');

    // Среда 2026-12-09 — рабочий день расписания
    assert.equal(S.isPlannedToday(card, '2026-12-09', hist), true);
    assert.equal(S.isSkippableToday(card, '2026-12-09', hist), true);

    // Если Ср пропущена → Чт утром пропуск + сброс стрика
    assert.equal(S.isSilentMissOnDay(card, '2026-12-09', hist), true);
    assert.equal(S.shouldBreakStreak(card, '2026-12-10', hist), true);

    // Если Пт 2026-12-11 выполнен → Сб и Вс выходные → Пн 2026-12-14 утром стрик жив!
    const friCard = Object.assign({}, card, { lastCompletedAt: mskNoon('2026-12-11') });
    assert.equal(S.isSilentMissOnDay(friCard, '2026-12-12', {}), false);
    assert.equal(S.isSilentMissOnDay(friCard, '2026-12-13', {}), false);
    assert.equal(S.shouldBreakStreak(friCard, '2026-12-14', {}), false, 'выходные Сб–Вс не ломают стрик Пн·Ср·Пт');
    assert.equal(S.shouldBreakStreak(friCard, '2026-12-15', {}), true, 'пропущенный Пн ломает стрик ко вторнику');
});

// ==================== 3. Режим «N раз в неделю» (weekly) ====================

test('weekly (3×/нед): в середине недели нет ложных пропусков; проверка только в Вс; без двойного штрафа при ✕', () => {
    const card = {
        id: 20, stat: 'end', streak: 6,
        schedule: { type: 'weekly', target: 3 },
        firstCompletedAt: mskNoon('2026-11-30'),
        lastCompletedAt: mskNoon('2026-12-07'), // Пн (1/3)
        wkKey: '2026-12-07', wkDays: [1]
    };
    const hist = { '2026-12-07': { 20: true } };

    // Вт–Сб: гибкие дни, пропуск НЕ начисляется
    assert.equal(S.isPlannedToday(card, '2026-12-08', hist), true);
    assert.equal(S.isUrgentToday(card, '2026-12-08', hist), false);
    assert.equal(S.isSkippableToday(card, '2026-12-08', hist), false, 'во Вт кнопка ✕ не мешает');
    for (const d of ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']) {
        assert.equal(S.isSilentMissOnDay(card, d, hist), false, d + ' не закрывает неделю');
    }

    // Суббота 2026-12-12 при 1/3: осталось 2 выполнения на Сб+Вс (2 дня) → срочно и доступно ✕
    assert.equal(S.isUrgentToday(card, '2026-12-12', hist), true);
    assert.equal(S.isSkippableToday(card, '2026-12-12', hist), true);

    // Воскресенье 2026-12-13 закрывается с 1/3 → молчаливый пропуск и разрыв стрика в Пн
    assert.equal(S.isSilentMissOnDay(card, '2026-12-13', hist), true);
    assert.equal(S.shouldBreakStreak(card, '2026-12-14', hist), true);

    // Если игрок честно нажал ✕ в субботу — повторного молчаливого пропуска в воскресенье НЕТ
    const honestCard = Object.assign({}, card, { lastFailDay: '2026-12-12' });
    assert.equal(S.isSilentMissOnDay(honestCard, '2026-12-13', hist), false, 'честный ✕ в этой неделе снимает повторный штраф');

    // Выполнил 3/3 (Пн, Ср, Пт): в Сб план уже закрыт, в Пн новой недели стрик ЖИВ (и без cardHistory по wkDays!)
    const doneCard = Object.assign({}, card, {
        lastCompletedAt: mskNoon('2026-12-11'),
        wkKey: '2026-12-07', wkDays: [1, 3, 5]
    });
    assert.equal(S.isPlannedToday(doneCard, '2026-12-11', {}), true, 'в день 3-го выполнения остаётся в плане дня');
    assert.equal(S.isPlannedToday(doneCard, '2026-12-12', {}), false, 'в Сб план недели 3/3 уже закрыт');
    assert.equal(S.isSilentMissOnDay(doneCard, '2026-12-13', {}), false, '3/3 — 0 пропусков');
    assert.equal(S.shouldBreakStreak(doneCard, '2026-12-14', {}), false, 'в новый Пн стрик сохранён');
    assert.equal(S.shouldBreakStreak(doneCard, '2026-12-20', {}), false, 'до конца новой недели стрик ещё жив');
    assert.equal(S.shouldBreakStreak(doneCard, '2026-12-21', {}), true, 'пропущенная целиком новая неделя сбрасывает стрик');
});

test('weekly: неполная первая неделя (старт в Сб/Вс) и возврат во Вт после пропущенного Вс (closedSunday)', () => {
    // Первое выполнение 3×/нед в субботу 2026-12-12 → цель первой недели min(3, 2) = 2
    const satStart = {
        id: 21, stat: 'int', streak: 1,
        schedule: { type: 'weekly', target: 3 },
        firstCompletedAt: mskNoon('2026-12-12'),
        lastCompletedAt: mskNoon('2026-12-12'),
        wkKey: '2026-12-07', wkDays: [6]
    };
    assert.equal(S.effectiveWeeklyTarget(satStart, '2026-12-13'), 2);
    assert.equal(S.effectiveWeeklyTarget(satStart, '2026-12-14'), 3, 'со следующей недели полная цель 3');

    // Первое выполнение в воскресенье 2026-12-13 → цель первой недели 1 → без штрафа в Пн
    const sunStart = Object.assign({}, satStart, {
        firstCompletedAt: mskNoon('2026-12-13'),
        lastCompletedAt: mskNoon('2026-12-13'),
        wkDays: [7]
    });
    assert.equal(S.effectiveWeeklyTarget(sunStart, '2026-12-13'), 1);
    assert.equal(S.isSilentMissOnDay(sunStart, '2026-12-13', {}), false);
    assert.equal(S.shouldBreakStreak(sunStart, '2026-12-14', {}), false);

    // Возврат во вторник 2026-12-15 (yesterdayKey = Пн 2026-12-14), closedSunday = 2026-12-13
    const missedPrev = {
        id: 22, stat: 'wil', streak: 2,
        schedule: { type: 'weekly', target: 3 },
        firstCompletedAt: mskNoon('2026-11-30'),
        lastCompletedAt: mskNoon('2026-12-08'),
        wkKey: '2026-12-07', wkDays: [2]
    };
    assert.equal(S.isSilentMissOnDay(missedPrev, '2026-12-14', {}, { closedSunday: '2026-12-13' }), true);
    assert.equal(S.shouldBreakStreak(missedPrev, '2026-12-15', {}), true);
});

// ==================== 4. Интеграция с функциями js/app.js ====================

test('интеграция checkDailyReset: выходной Пн·Ср·Пт во Вт = 0 теней, заморозка perfect/dayStreak и цел стрик', () => {
    const c3Shadows = [];
    const silentCalls = [];
    const card = {
        id: 1, name: 'Бег', stat: 'str', streak: 5,
        schedule: { type: 'days', days: [1, 3, 5] },
        firstCompletedAt: mskNoon('2026-12-01'),
        lastCompletedAt: mskNoon('2026-12-07') // Пн
    };
    const HERO = {
        gold: 50, dailyCompletions: 0, dailySkips: 0, consecutivePerfectDays: 4, dayStreak: 6,
        lastActiveDay: '2026-12-07', cardHistory: { '2026-12-07': { 1: true } }, streakShields: 0
    };
    // Наступила среда 2026-12-09 (вчера был вторник 2026-12-08 — выходной для Бега)
    const todayKey = '2026-12-09';
    const yesterdayKey = '2026-12-08';
    const vars = {
        NeuroDeckSchedule: S,
        SILENT_MISS_CAP: 3,
        ND_SPHERE_OF_STAT: { str: 'body', end: 'body', agi: 'body', int: 'mind', wil: 'spirit', cha: 'ties' },
        FORGED: [card], HERO, TASKS: [], GOALS: [], STATS: { wil: { value: 10 } }, STREAK_MILESTONES: [],
        siege: { wkSkips: 0, wkHonest: 0 }, TECH_ACTIVES: {}, dailyEvent: null,
        lastDayReset: yesterdayKey, lastWeekReset: '2026-12-07',
        window: { innerWidth: 390, innerHeight: 844 },
        ndC3On: () => true,
        getMSKDayKey: (ts) => (ts === undefined ? todayKey : yesterdayKey),
        getThisMondayKey: () => '2026-12-07',
        daysBetween: () => 1,
        getCardDaysActive: () => 8,
        ndC3Pend: (hook, by) => { if (hook === 'onSilentMisses') c3Shadows.push(by); },
        ndGold: (d) => { HERO.gold += d; },
        ndT: (a) => a,
        doctrineOf: () => null,
        showToast: () => {}, spiritSay: () => {}, burstParticles: () => {},
        expireGhostTasks: () => {}, checkBloodOathDaily: () => {},
        saveGameState: () => {}, renderCards: () => {}, renderDashboard: () => {}, renderTasks: () => {},
    };
    const src = [
        extractFn('ndSched'),
        extractFn('ndIsSilentMiss'),
        extractFn('ndSilentMisses'),
        extractFn('ndSilentBySphere'),
        extractFn('applySilentMisses'),
        extractFn('checkDailyReset'),
        'var _orig = applySilentMisses; applySilentMisses = function(k, o) { var n = _orig(k, o); silentCalls.push(n); return n; };',
        'checkDailyReset();'
    ].join('\n');
    vars.silentCalls = silentCalls;
    new Function('scope', 'with (scope) {\n' + src + '\n}')(vars);

    assert.deepEqual(silentCalls, [0], '0 молчаливых пропусков за выходной вторник');
    assert.deepEqual(c3Shadows, [[0, 0, 0, 0]], '0 теней в Королевство за выходной вторник');
    assert.equal(HERO.gold, 50, 'золото не списано');
    assert.equal(card.streak, 5, 'стрик карточки сохранён');
    assert.equal(HERO.consecutivePerfectDays, 4, 'серия идеальных дней заморожена в общий выходной');
    assert.equal(HERO.dayStreak, 6, 'стрик дней героя заморожен в общий выходной');
});

test('интеграция checkBloodOathDaily: не уничтожает карточку Пн·Ср·Пт за выходной вторник, но карает за пропуск среды', () => {
    const mk = (nowIso, card, oath) => {
        const now = Date.parse(nowIso);
        class FakeDate extends Date { static now() { return now; } }
        const failed = [];
        const src = 'const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;\n' +
            extractFn('getMSKDate') + '\n' + extractFn('getMSKDayKey') + '\n' +
            extractFn('checkBloodOathDaily') + '\nreturn checkBloodOathDaily;';
        const run = new Function('NeuroDeckSchedule', 'HERO', 'bloodOath', 'findCard', 'failBloodOath', 'Date', src)(
            S, { cardHistory: {} }, oath, () => card, (r) => failed.push(r), FakeDate
        );
        run();
        return failed;
    };
    const card = { id: 7, schedule: { type: 'days', days: [1, 3, 5] }, lastCompletedAt: mskNoon('2026-12-07') };
    const oath = { cardId: 7, cardName: 'Бег', status: 'active', streak: 1, requiredDays: 5, assignedMonday: '2026-12-07', lastCompletedDay: '2026-12-07' };
    // Среда утром (вчера Вт — выходной): клятва жива!
    assert.deepEqual(mk('2026-12-09T07:00:00Z', card, oath), []);
    // Четверг утром (вчера Ср — рабочий день, не выполнена): провал!
    assert.equal(mk('2026-12-10T07:00:00Z', card, oath).length, 1);
});

test('интеграция pickTodayCard: пропускает выходные/закрытые недели и отдаёт приоритет срочной weekly', () => {
    const pick = new Function('NeuroDeckSchedule', extractFn('pickTodayCard') + '\nreturn pickTodayCard;')(S);
    const cards = [
        { id: 1, name: 'ПнСрПт', streak: 10, mastery: 4, masteryThreshold: 5, schedule: { type: 'days', days: [1, 3, 5] } },
        { id: 2, name: 'Закрыта', streak: 5, mastery: 4, masteryThreshold: 5, schedule: { type: 'weekly', target: 2 }, wkKey: '2026-12-07', wkDays: [1, 2] },
        { id: 3, name: 'Срочная', streak: 0, mastery: 0, masteryThreshold: 5, schedule: { type: 'weekly', target: 3 }, wkKey: '2026-12-07', wkDays: [1] },
        { id: 4, name: 'Гибкая', streak: 4, mastery: 4, masteryThreshold: 5, schedule: { type: 'weekly', target: 2 }, wkKey: '2026-12-07', wkDays: [1] }
    ];
    // Суббота 2026-12-12: #1 выходной, #2 2/2 закрыта, #3 (1/3, осталось 2 за 2 дн.) срочная > #4 гибкая
    const sat = pick(cards, '2026-12-12', null, {});
    assert.equal(sat.card.id, 3, 'срочная weekly в субботу идёт первой');
    assert.equal(sat.total, 2, 'в плане дня только 2 незакрытые карточки');

    // Все на выходном → restDay: true
    const onlyOff = pick([cards[0], cards[1]], '2026-12-12', null, {});
    assert.equal(onlyOff.card, null);
    assert.equal(onlyOff.restDay, true);
});
