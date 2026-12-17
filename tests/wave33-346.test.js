'use strict';
// Wave 33 (v3.46.0, pin 240):
//  W33.1 app.js: checkBloodOathDaily honors cardHistory & lastCompletedAt on yesterday/today (never destroys synced-completed card)
//  W33.2 app.js: pickTodayCard & renderTodayPriority honor cardHistory completions (true/1/done) and sparks (cardHistory + spk.p)
//  W33.3 app.js: recordXpEvent deduplicates out-of-order todayKey; renderSphereRadar bounds future cardHistory keys; dashboard/notif/dailyPair parity
//  W33.4 schedule.js: shouldBreakStreak honors cardHistory completions (even when lastCompletedAt is stale/null) & ignores future keys; sphereBalance counts lastCompletedAt
//  W33.5 ai-oracle.js cardHistory parity, Android Kotlin clamps/Long-before-Int, & version v3.46.0 / pin >= 240 contracts
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const S = require('../js/schedule.js');
const AI = require('../js/ai-oracle.js');

function extractFn(src, name) {
    const anchor = 'function ' + name + '(';
    const start = src.indexOf(anchor);
    assert.ok(start > -1, 'function not found: ' + name);
    let depth = 0, end = -1;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > -1, 'unbalanced braces: ' + name);
    return src.slice(start, end + 1);
}

test('W33.1 app.js: checkBloodOathDaily saves card completed yesterday via cardHistory or lastCompletedAt without lastCompletedDay', () => {
    const wedMs = Date.parse('2026-10-07T07:00:00Z'); // Wed 10:00 MSK, yesterday = Tue 2026-10-06
    function runOath(card, heroHist, lastCompletedDay) {
        class FakeDate extends Date { static now() { return wedMs; } }
        const failed = [];
        const ctx = {
            Date: FakeDate,
            MSK_OFFSET_MS: 3 * 3600000,
            HERO: { cardHistory: heroHist },
            NeuroDeckSchedule: S,
            bloodOath: {
                cardId: card.id,
                cardName: card.name,
                status: 'active',
                streak: 1,
                requiredDays: 5,
                assignedMonday: '2026-10-05',
                lastCompletedDay: lastCompletedDay
            },
            findCard: () => card,
            failBloodOath: (reason) => failed.push(reason),
            window: {}
        };
        const code = [
            extractFn(appSrc, 'getMSKDate'),
            extractFn(appSrc, 'getMSKDayKey'),
            extractFn(appSrc, 'ndCardDoneOnDay'),
            extractFn(appSrc, 'checkBloodOathDaily'),
            'checkBloodOathDaily();'
        ].join('\n');
        vm.runInNewContext(code, ctx);
        return failed;
    }

    // Completed yesterday via synced cardHistory (numeric 1), even though bloodOath.lastCompletedDay is stale (Mon)
    assert.deepEqual(
        runOath({ id: 77, name: 'Бег', lastCompletedAt: Date.parse('2026-10-05T09:00:00Z') }, { '2026-10-06': { 77: 1 } }, '2026-10-05'),
        [],
        'synced cardHistory completion yesterday must keep Blood Oath alive'
    );

    // Completed today via cardHistory (true)
    assert.deepEqual(
        runOath({ id: 77, name: 'Бег', lastCompletedAt: null }, { '2026-10-07': { 77: true } }, null),
        [],
        'synced cardHistory completion today must keep Blood Oath alive'
    );

    // Genuinely missed yesterday (neither lastCompletedDay nor cardHistory nor lastCompletedAt) -> still fails
    assert.equal(
        runOath({ id: 77, name: 'Бег', lastCompletedAt: Date.parse('2026-10-05T09:00:00Z') }, { '2026-10-05': { 77: true } }, '2026-10-05').length,
        1,
        'genuinely missed yesterday must still trigger failBloodOath'
    );
});

test('W33.2 app.js: pickTodayCard & renderTodayPriority honor cardHistory completions and sparks (cardHistory + spk.p)', () => {
    const ctx = {
        NeuroDeckSchedule: S,
        FORGED: [],
        HERO: { cardHistory: {} },
        STATS: { str: { name: 'Сила' }, int: { name: 'Интеллект' } },
        esc: (s) => String(s),
        ndT: () => '',
        getMSKDayKey: () => '2026-10-07'
    };
    vm.runInNewContext(
        extractFn(appSrc, 'pickTodayCard') + '\n' + extractFn(appSrc, 'renderTodayPriority'),
        ctx
    );

    const cards = [
        { id: 1, name: 'СинхрГотово', stat: 'str', streak: 10, mastery: 4, masteryThreshold: 5, lastCompletedAt: Date.parse('2026-10-06T09:00:00Z') },
        { id: 2, name: 'ВтораяИскра', stat: 'int', streak: 8, mastery: 4, masteryThreshold: 5, lastCompletedAt: Date.parse('2026-10-06T09:00:00Z'), spk: { w: '2026-10-05', n: 2, d: '2026-10-06', p: '2026-10-07' } },
        { id: 3, name: 'ИскраИстория', stat: 'str', streak: 7, mastery: 4, masteryThreshold: 5, lastCompletedAt: Date.parse('2026-10-06T09:00:00Z') },
        { id: 4, name: 'Обычная', stat: 'int', streak: 1, mastery: 0, masteryThreshold: 5, lastCompletedAt: Date.parse('2026-10-06T09:00:00Z') }
    ];
    const hist = { '2026-10-07': { 1: 1, 3: 'spark' } };
    const picked = ctx.pickTodayCard(cards, '2026-10-07', null, hist);
    assert.equal(picked.doneToday, 1, 'card #1 synced via cardHistory=1 counts as done');
    assert.equal(picked.card.id, 4, 'unsparked card #4 prioritized over spk.p (#2) and cardHistory spark (#3)');

    // When only card #3 (sparked in cardHistory) remains, renderTodayPriority must show protected, not at-risk
    ctx.FORGED = [cards[2]];
    ctx.HERO.cardHistory = hist;
    const html = ctx.renderTodayPriority();
    assert.ok(html.includes('Серия защищена'), 'cardHistory spark marks card protected in renderTodayPriority');
    assert.ok(!html.includes('под угрозой'), 'cardHistory spark must not warn streak at risk');
});

test('W33.3 app.js: recordXpEvent deduplicates out-of-order todayKey and renderSphereRadar ignores future cardHistory dates', () => {
    const ctx = {
        xpHistory: [
            { date: '2026-10-06', xp: 20 },
            { date: '2026-10-07', xp: 30 },
            { date: '2026-10-08', xp: 5 } // clock-skewed future entry at tail
        ],
        getMSKDayKey: () => '2026-10-07'
    };
    vm.runInNewContext(extractFn(appSrc, 'recordXpEvent') + '\nrecordXpEvent(15);', ctx);
    assert.equal(ctx.xpHistory.filter((x) => x.date === '2026-10-07').length, 1, 'no duplicate todayKey entries');
    assert.equal(ctx.xpHistory.find((x) => x.date === '2026-10-07').xp, 45, 'xp merged into existing todayKey entry');

    // renderSphereRadar filters keys <= getMSKDayKey()
    const radarSrc = extractFn(appSrc, 'renderSphereRadar');
    assert.ok(radarSrc.includes('k <= _radTk'), 'renderSphereRadar must cap cardHistory keys at today');
    // Dashboard, return screen, dailyCardPair, filter bar, notifs all use ndCardDoneOnDay
    for (const fnName of ['dailyCardPair', 'renderDeckFilterBar', 'showReturnScreen', 'renderDashboardBeginner', 'renderDashboardVeteran', 'scheduleNotifs', 'assignBloodOath']) {
        assert.ok(extractFn(appSrc, fnName).includes('ndCardDoneOnDay'), fnName + ' must use ndCardDoneOnDay');
    }
});

test('W33.4 schedule.js: shouldBreakStreak honors cardHistory (stale/null lastCompletedAt), ignores future dates & sphereBalance counts lastCompletedAt', () => {
    // Card has stale lastCompletedAt (Mon), but synced cardHistory has Tue=1 and Wed='done' -> Thu morning streak survives!
    const staleCard = {
        id: 11, stat: 'str', streak: 5,
        firstCompletedAt: Date.parse('2026-10-01T09:00:00Z'),
        lastCompletedAt: Date.parse('2026-10-05T09:00:00Z')
    };
    const hist = { '2026-10-06': { 11: 1 }, '2026-10-07': { 11: 'done' } };
    assert.equal(S.shouldBreakStreak(staleCard, '2026-10-08', hist), false, 'synced cardHistory preserves streak');

    // Card with null lastCompletedAt but cardHistory yesterday -> streak survives
    const nullCard = { id: 12, stat: 'int', streak: 3, lastCompletedAt: null };
    assert.equal(S.shouldBreakStreak(nullCard, '2026-10-08', { '2026-10-07': { 12: true } }), false);
    assert.equal(S.shouldBreakStreak(nullCard, '2026-10-08', {}), true, 'null lastCompletedAt + empty history breaks streak');

    // Future date in cardHistory must NOT save a genuinely missed streak
    assert.equal(
        S.shouldBreakStreak(staleCard, '2026-10-08', { '2099-01-01': { 11: true } }),
        true,
        'future cardHistory dates must not save broken streak'
    );

    // sphereBalance counts completion recorded via lastCompletedAt even when not yet in cardHistory
    const bal = S.sphereBalance(
        [{ id: 13, stat: 'str', lastCompletedAt: Date.parse('2026-10-07T09:00:00Z') }],
        {},
        ['2026-10-07']
    );
    assert.equal(bal.spheres.body.done, 1);
    assert.equal(bal.spheres.body.pct, 100);
});

test('W33.5 ai-oracle cardHistory parity, Android Kotlin clamps/overflow fix & v3.46.0 / pin >= 240 contracts', () => {
    const aiSrc = fs.readFileSync(path.join(ROOT, 'js', 'ai-oracle.js'), 'utf8');
    const isDoneFn = extractFn(aiSrc, 'isCardDoneToday');
    assert.ok(isDoneFn.includes('cardHistory'), 'ai-oracle isCardDoneToday must check hero.cardHistory');

    // Behavioral check via AI.buildAdvisorSnapshot & AI.buildCommanderSnapshot
    AI.init({
        getCards: () => [{ id: 91, name: 'Чтение', stat: 'int', rank: 'B', streak: 3, lastCompletedAt: Date.parse('2026-10-06T09:00:00Z') }],
        getHero: () => ({ level: 3, cardHistory: { '2026-10-07': { 91: 1 } } }),
        getDayKey: () => '2026-10-07'
    });
    const advSnap = AI.buildAdvisorSnapshot();
    assert.equal(advSnap.cards[0].done, true, 'buildAdvisorSnapshot sees cardHistory numeric 1 completion');
    const cmdSnap = AI.buildCommanderSnapshot({ pRegs: [], eRegs: [] });
    assert.deepEqual(cmdSnap.weakCards, [], 'buildCommanderSnapshot excludes cardHistory-completed card from weakCards');

    const pluginKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt'), 'utf8');
    const widgetKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt'), 'utf8');
    const focusKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt'), 'utf8');
    assert.ok(pluginKt.includes('mergedDone.coerceIn(0, args.total.coerceAtLeast(0))'), 'NeuroDeckPlugin clamps done unconditionally to 0..total');
    assert.ok(widgetKt.includes('nextDone.coerceIn(0, total.coerceAtLeast(0))'), 'NeuroDeckWidgetProvider clamps done unconditionally to 0..total');
    assert.ok(focusKt.includes('.coerceIn(0L, durationSecs.toLong()).toInt()'), 'NeuroDeckFocusService clamps elapsed as Long before toInt()');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const nb = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const [maj, min] = String(tauriConf.version).split('.').map(Number);
    assert.ok(maj > 3 || (maj === 3 && min >= 46), 'tauri.conf.json version >= 3.46.0');
    assert.ok(cargo.includes('version = "' + tauriConf.version + '"'), 'Cargo.toml matches tauri.conf.json');
    assert.ok(nb.includes("liveCur || '" + tauriConf.version + "'"), 'native-bridge fallback matches tauri.conf.json');
    const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1] || 0);
    assert.ok(swPin >= 240, 'sw.js pin >= 240');
});
