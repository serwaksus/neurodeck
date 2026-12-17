'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const NDSmart = require('../js/smart-habits.js');
const NDMerge = require('../js/sync-merge.js');
const Guards = require('../js/state-guards.js');
const Sched = require('../js/schedule.js');

test('W29.1 smart-habits: isCardDoneOnDay & cardHistory parity in sortCardsForNow, nextStackedCard & buildDayRitual (including bonus non-planned parent chains)', () => {
  const dayKey = '2026-12-17';
  const nowMs = Date.UTC(2026, 11, 17, 7, 0, 0); // 10:00 MSK (morning)
  const getDayKey = (ts) => new Date(ts + 3 * 3600000).toISOString().slice(0, 10);

  // Parent weekly card already met its weekly target earlier in the week (Mon+Tue -> 2/2),
  // so isPlannedToday is false today (Thu), YET user completed it today via synced cardHistory (numeric 1, no lastCompletedAt).
  const parentWeekly = {
    id: 10,
    name: 'Пробежка',
    meta: 'утро · 20 мин',
    stat: 'str',
    schedule: { type: 'weekly', target: 2 },
    lastCompletedAt: null
  };
  const childCard = {
    id: 11,
    name: 'Растяжка',
    meta: 'вечер · 10 мин',
    stat: 'agi',
    afterCardId: 10,
    lastCompletedAt: null
  };
  const otherMorning = {
    id: 12,
    name: 'Вода',
    meta: 'утро · 1 мин',
    stat: 'end',
    lastCompletedAt: null
  };
  const syncedDoneToday = {
    id: 13,
    name: 'Чтение',
    meta: 'утро · 15 мин',
    stat: 'int',
    lastCompletedAt: null
  };
  const hist = {
    '2026-12-14': { 10: true },
    '2026-12-15': { 10: true },
    '2026-12-17': { 10: 1, 13: 'done' }
  };

  assert.equal(NDSmart.isCardDoneOnDay(parentWeekly, dayKey, getDayKey, hist), true, 'numeric 1 in cardHistory counts as done');
  assert.equal(NDSmart.isCardDoneOnDay(syncedDoneToday, dayKey, getDayKey, hist), true, 'string "done" in cardHistory counts as done');
  assert.equal(NDSmart.isCardDoneOnDay(childCard, dayKey, getDayKey, hist), false);
  assert.equal(Sched.isPlannedToday(parentWeekly, dayKey, hist), false, 'weekly target already met before today');

  // sortCardsForNow: childCard boosted to #1 via parentWeekly done in hist; syncedDoneToday sinks to bottom
  const sorted = NDSmart.sortCardsForNow([otherMorning, childCard, syncedDoneToday], 'morning', dayKey, getDayKey, [parentWeekly, otherMorning, childCard, syncedDoneToday], hist);
  assert.equal(sorted[0].id, 11, 'childCard boosted above morning card when parent done via cardHistory');
  assert.equal(sorted[sorted.length - 1].id, 13, 'card done via cardHistory sinks to done bucket');

  // nextStackedCard skips syncedDoneToday even without lastCompletedAt
  const next = NDSmart.nextStackedCard([parentWeekly, syncedDoneToday, otherMorning], parentWeekly, dayKey, getDayKey, Sched, hist);
  assert.equal(next && next.id, 12, 'nextStackedCard skips card already done in cardHistory');

  // buildDayRitual: counts syncedDoneToday in doneCount AND finds nextChainCard from unplanned-today bonus parent
  const rit = NDSmart.buildDayRitual([parentWeekly, childCard, otherMorning, syncedDoneToday], { dayStreak: 4, cardHistory: hist }, { ap: [1, 0, 0, 0] }, dayKey, getDayKey, nowMs, Sched);
  assert.equal(rit.doneCount, 1, 'syncedDoneToday counted in doneCount');
  assert.equal(rit.totalPlanned, 3, 'childCard + otherMorning + syncedDoneToday planned today');
  assert.equal(rit.nextChainCard && rit.nextChainCard.id, 11, 'nextChainCard sees bonus completion of unplanned weekly parent');
  assert.equal(rit.topPending[0] && rit.topPending[0].id, 11, 'sortedPending boosts chain child from allNonTrad');
});

test('W29.2 smart-habits: buildInsightsHtml ignores future cardHistory dates, heatmap sees lastCompletedAt, buildXpAreaChartHtml guards 0/empty', () => {
  const nowMs = Date.UTC(2026, 11, 17, 12, 0, 0); // 2026-12-17 15:00 MSK
  const cardA = { id: 1, name: 'Медитация', meta: 'утро', stat: 'wil', firstCompletedAt: nowMs - 10 * 86400000, lastCompletedAt: nowMs, totalCompletions: 4, streak: 3 };
  const hist = {
    '2026-12-14': { 1: true },
    '2026-12-15': { 1: true },
    '2026-12-16': { 1: true },
    '2026-12-17': { 1: true },
    '2099-01-01': { 1: 'miss' },
    '2099-01-02': { 1: 'miss' },
    '2099-01-03': { 1: 'miss' },
    '2099-01-04': { 1: 'miss' }
  };
  const insHtml = NDSmart.buildInsightsHtml([cardA], { cardHistory: hist }, Sched, null, false, nowMs);
  assert.ok(insHtml.includes('100% выполнения'), 'future 2099 keys must not drag 100% rate down: ' + insHtml);

  // buildCardHeatmapHtml renders check mark when lastCompletedAt is today even if history lacks today
  const hmHtml = NDSmart.buildCardHeatmapHtml([cardA], { cardHistory: {} }, null, nowMs);
  assert.ok(hmHtml.includes('✓'), 'heatmap renders ✓ from card.lastCompletedAt');

  // buildXpAreaChartHtml handles empty days and maxXp=0 without NaN/Infinity
  assert.equal(NDSmart.buildXpAreaChartHtml([], 100), '');
  const zeroChart = NDSmart.buildXpAreaChartHtml([{ date: '2026-12-17', xp: 0 }], 0);
  assert.ok(zeroChart.includes('<svg'), 'maxXp=0 renders valid svg');
  assert.ok(!/NaN|Infinity/.test(zeroChart), 'no NaN or Infinity in svg: ' + zeroChart);
});

test('W29.3 sync-merge: cardHistory parity for C3 extra AP (no double credit, honors numeric 1), midnight boundary, and stale lastFailDay cleanup', () => {
  const tsToday = Date.UTC(2026, 11, 17, 10, 0, 0);
  const tsEarlier = Date.UTC(2026, 11, 17, 8, 0, 0);
  const baseC3 = { mp: 1, wk: 2, bc: 5, day: '2026-12-17', own: '1'.repeat(33), ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], apWeek: [1, 0, 0, 0], dc: [1, 0, 0, 0], deedsToday: 1, heroes: [{ xp: 10 }, { xp: 0 }, { xp: 0 }, { xp: 0 }] };

  // Case A: Local has higher C3 and ALREADY completed card 1 via cardHistory[today]=1 (without lastCompletedAt),
  // Remote completed card 1 via lastCompletedAt AND completed card 2 via cardHistory[today]=1 only.
  // Result: card 1 must NOT double-credit AP; card 2 MUST credit +1 AP to sphere 1 (int).
  const localA = {
    savedAt: tsToday,
    hero: { level: 5, xp: 100, totalXp: 500, cardHistory: { '2026-12-17': { 1: 1 }, '2026-12-16': { 1: 'done' } } },
    forged: [
      { id: 1, name: 'Бег', stat: 'str', lastCompletedAt: null, lastFailDay: null },
      { id: 2, name: 'Книга', stat: 'int', lastCompletedAt: null, lastFailDay: null }
    ],
    c3: Object.assign({}, baseC3, { bc: 6 })
  };
  const remoteA = {
    savedAt: tsEarlier,
    hero: { level: 5, xp: 100, totalXp: 500, cardHistory: { '2026-12-17': { 1: true, 2: 1 } } },
    forged: [
      { id: 1, name: 'Бег', stat: 'str', lastCompletedAt: tsEarlier, lastFailDay: '2026-12-16' },
      { id: 2, name: 'Книга', stat: 'int', lastCompletedAt: null, lastFailDay: null }
    ],
    c3: Object.assign({}, baseC3, { bc: 5 })
  };
  const resA = NDMerge.mergeSaves(localA, remoteA);
  assert.equal(resA.ok, true);
  assert.equal(resA.merged.c3.ap[0], 1, 'card 1 already done in local cardHistory -> no double AP credit');
  assert.equal(resA.merged.c3.ap[1], 1, 'card 2 done via remote cardHistory=1 -> credits +1 AP to int hero');
  const mergedCard1 = resA.merged.forged.find((c) => c.id === 1);
  assert.equal(mergedCard1.lastFailDay, null, 'stale lastFailDay from 2026-12-16 cleared because local cardHistory had done on 2026-12-16');

  // Case B: Midnight-boundary C3 merge recognizes numeric 1 in cardHistory[c3Day]
  const localB = {
    savedAt: Date.UTC(2026, 11, 18, 0, 10, 0), // 2026-12-18 03:10 MSK
    hero: { level: 5, xp: 100, totalXp: 500, cardHistory: { '2026-12-17': { 1: 1 } } },
    forged: [{ id: 1, name: 'Бег', stat: 'str', lastCompletedAt: null }],
    c3: Object.assign({}, baseC3, { day: '2026-12-17', bc: 6, ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0] })
  };
  const remoteB = {
    savedAt: Date.UTC(2026, 11, 17, 20, 0, 0), // 2026-12-17 23:00 MSK
    hero: { level: 5, xp: 100, totalXp: 500, cardHistory: { '2026-12-17': { 1: 1, 2: 1 } } },
    forged: [
      { id: 1, name: 'Бег', stat: 'str', lastCompletedAt: null },
      { id: 2, name: 'Книга', stat: 'int', lastCompletedAt: null }
    ],
    c3: Object.assign({}, baseC3, { day: '2026-12-17', bc: 5, ap: [1, 1, 0, 0], apDay: [1, 1, 0, 0] })
  };
  const resB = NDMerge.mergeSaves(localB, remoteB);
  assert.equal(resB.ok, true);
  assert.equal(resB.merged.c3.ap[0], 1, 'midnight boundary: picked cardHistory=1 prevents double credit');
  assert.equal(resB.merged.c3.ap[1], 1, 'midnight boundary: other cardHistory=1 credits +1 AP');
});

test('W29.4 state-guards: sanitizeCardHistory preserves numeric 1 entries as true (no silent data loss)', () => {
  const cleanHero = Guards.sanitizeHero({
    name: 'Воин',
    cardHistory: {
      '2026-12-15': { 101: 1, 102: true, 103: 'spark', 104: 'bad', 105: 2 }
    }
  });
  assert.equal(cleanHero.cardHistory['2026-12-15']['101'], true, 'numeric 1 preserved as true');
  assert.equal(cleanHero.cardHistory['2026-12-15']['102'], true);
  assert.equal(cleanHero.cardHistory['2026-12-15']['103'], 'spark');
  assert.equal(cleanHero.cardHistory['2026-12-15']['104'], undefined);
  assert.equal(cleanHero.cardHistory['2026-12-15']['105'], undefined);
});

test('W29.5 state-guards: sanitizeC3 and sanitizeSiege reject Object.prototype keys in whitelists', () => {
  const c3 = Guards.sanitizeC3({
    v: 7,
    mp: 2,
    day: '2026-12-17',
    own: '1' + '0'.repeat(32),
    heroes: [{ lvl: 6 }, { lvl: 6 }, { lvl: 6 }, { lvl: 6 }],
    bag: ['toString', 'constructor', 'valueOf', 'std'],
    eq: [['toString', 'constructor'], [null, null], [null, null], [null, null]],
    hp: [['toString', 'log'], [], [], []],
    tr: [['constructor', 'flanker'], [], [], []],
    st: ['toString', 'camp', 'normal', 'normal'],
    ed: ['valueOf', 'tax', null, null],
    ws: [['toString', 'bolts'], [], [], []],
    wn: [{ id: 'toString', d: 2, need: 2 }, null, null, null],
    sc2: ['constructor', 'fearless', null, null],
    nem: { 5: { f: 0, mut: 'toString', lvl: 1, gold: 40 } },
    crs: { id: 'constructor', left: 2 },
    po: { h: 0, tier: 'toString', cid: 1, cname: 'Test' },
    bio: 'toString',
    brg: { id: 'valueOf', left: 2 },
    co: ['toString', 'hold', null, null],
    trd: ['constructor', '0-1']
  });
  assert.ok(c3);
  assert.deepEqual(c3.bag, ['std'], 'bag drops prototype keys');
  assert.equal(c3.eq, undefined, 'eq drops prototype keys');
  assert.deepEqual(c3.hp, [['log'], [], [], []], 'hp drops prototype keys');
  assert.deepEqual(c3.tr, [['flanker'], [], [], []], 'tr drops prototype keys');
  assert.deepEqual(c3.st, ['normal', 'camp', 'normal', 'normal'], 'st drops prototype keys');
  assert.deepEqual(c3.ed, [null, 'tax', null, null], 'ed drops prototype keys');
  assert.deepEqual(c3.ws, [['bolts'], [], [], []], 'ws drops prototype keys');
  assert.equal(c3.wn, undefined, 'wn drops prototype keys');
  assert.deepEqual(c3.sc2, [null, 'fearless', null, null], 'sc2 drops prototype keys');
  assert.equal(c3.nem, undefined, 'nem drops prototype keys');
  assert.equal(c3.crs, undefined, 'crs drops prototype keys');
  assert.equal(c3.po, undefined, 'po drops prototype keys');
  assert.equal(c3.bio, undefined, 'bio drops prototype keys');
  assert.equal(c3.brg, undefined, 'brg drops prototype keys');
  assert.deepEqual(c3.co, [null, 'hold', null, null], 'co drops prototype keys');
  assert.deepEqual(c3.trd, ['0-1'], 'trd drops prototype keys');

  const siege = Guards.sanitizeSiege({
    week: 2,
    lastResult: JSON.parse('{"__proto__":"bad","constructor":"bad","won":true}')
  });
  assert.equal(Object.prototype.hasOwnProperty.call(siege.lastResult, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(siege.lastResult, '__proto__'), false);
  assert.equal(siege.lastResult.won, true);
});
