'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('W15.1 sync-merge: доначисление extraCardsForC3 синхронно обновляет ap, apDay, apWeek, dc и deedsToday', () => {
  const NDMerge = require('../js/sync-merge.js');
  const dayMs = Date.parse('2026-12-17T09:00:00Z'); // 12:00 MSK
  const mkBase = (extraCardDone, c3Extra) => ({
    savedAt: dayMs,
    forged: [
      { id: 1, name: 'Бег', stat: 'str', rank: 'C', lastCompletedAt: dayMs },
      { id: 2, name: 'Чтение', stat: 'int', rank: 'C', lastCompletedAt: extraCardDone ? dayMs + 60000 : null }
    ],
    hero: { level: 3, xp: 100, lastActiveDay: '2026-12-17', cardHistory: { '2026-12-17': extraCardDone ? { 1: true, 2: true } : { 1: true } } },
    c3: Object.assign({
      day: '2026-12-17', mp: 1, wk: 2, bc: 5, own: '1'.repeat(33),
      ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], apWeek: [2, 1, 0, 0], dc: [1, 0, 0, 0], deedsToday: 1,
      heroes: [{ xp: 10 }, { xp: 0 }, { xp: 0 }, { xp: 0 }]
    }, c3Extra || {})
  });
  // Local has higher C3 score (bc: 6), remote completed extra card #2 (stat 'int' -> sphere 1)
  const local = mkBase(false, { bc: 6 });
  const remote = mkBase(true, { bc: 5 });
  remote.savedAt = dayMs + 120000;

  const res = NDMerge.mergeSaves(local, remote);
  assert.equal(res.ok, true);
  const c3 = res.merged.c3;
  assert.equal(c3.ap[1], 1, 'ap[1] получил +1 ОД');
  assert.equal(c3.apDay[1], 1, 'apDay[1] получил +1 ОД');
  assert.equal(c3.apWeek[1], 2, 'apWeek[1] вырос 1 -> 2 для прироста пула города');
  assert.equal(c3.dc[1], 1, 'dc[1] вырос 0 -> 1 для мотивации героя и пробуждения реликвий');
  assert.equal(c3.deedsToday, 2, 'deedsToday вырос 1 -> 2');
});

test('W15.2 sync-merge: полное слияние HERO.bosses (односторонние боссы, снятие побеждённого activeNum и сохранение pendingReward)', () => {
  const NDMerge = require('../js/sync-merge.js');
  const t = Date.parse('2026-12-17T10:00:00Z');
  const cards = [{ id: 1, name: 'Дело', stat: 'str', rank: 'C' }];

  // Case A: local defeated boss 1 with pendingReward=1, remote is newer but still has activeNum=1, phase=2, defeated=[]
  const localA = {
    savedAt: t,
    forged: cards,
    hero: {
      level: 5, xp: 50,
      bosses: { defeated: [1], activeNum: null, phase: 0, attemptDay: '2026-12-17', closedDay: '2026-12-17', closedCount: 1, introSeen: [1], rewardChoice: {}, pendingReward: 1 }
    }
  };
  const remoteA = {
    savedAt: t + 30000,
    forged: cards,
    hero: {
      level: 5, xp: 60,
      bosses: { defeated: [], activeNum: 1, phase: 2, attemptDay: '2026-12-17', closedDay: '2026-12-17', closedCount: 1, introSeen: [1], rewardChoice: {}, pendingReward: null }
    }
  };
  const resA = NDMerge.mergeSaves(localA, remoteA);
  assert.equal(resA.ok, true);
  assert.deepEqual(resA.merged.hero.bosses.defeated, [1]);
  assert.equal(resA.merged.hero.bosses.activeNum, null, 'побеждённый босс снимается с activeNum');
  assert.equal(resA.merged.hero.bosses.phase, 0, 'фаза сбрасывается после победы');
  assert.equal(resA.merged.hero.bosses.pendingReward, 1, 'незабранная награда pendingReward=1 сохранена');

  // Case B: only older side has bosses initialized
  const localB = { savedAt: t, forged: cards, hero: { level: 5, xp: 50, bosses: { defeated: [1], activeNum: null, phase: 0, rewardChoice: { 1: 'artifact' }, pendingReward: null } } };
  const remoteB = { savedAt: t + 20000, forged: cards, hero: { level: 5, xp: 60 } };
  const resB = NDMerge.mergeSaves(localB, remoteB);
  assert.equal(resB.ok, true);
  assert.deepEqual(resB.merged.hero.bosses.defeated, [1], 'bosses с единственной стороны не теряются');
});

test('W15.3 smart-habits: русские склонения в buildInsightsHtml и фильтрация Традиций + Искра ⚡ в buildCardHeatmapHtml', () => {
  const S = require('../js/smart-habits.js');
  const now = Date.parse('2026-12-17T12:00:00Z');
  const cards = [
    { id: 1, name: 'Зарядка', stat: 'str', meta: '⚔ 10 мин · утро', streak: 21, firstCompletedAt: Date.parse('2026-11-20T08:00:00Z'), lastCompletedAt: now, spk: { w: '2026-12-14', n: 1, d: '2026-12-16' } },
    { id: 2, name: 'Чтение', stat: 'int', meta: '🧠 15 мин · вечер', streak: 5, firstCompletedAt: Date.parse('2026-11-20T08:00:00Z'), lastCompletedAt: now },
    { id: 3, name: 'Сон 8ч', stat: 'end', meta: '🛡 15 мин · вечер', trad: { s: '2026-10-01' } }
  ];
  const hist = {};
  for (let i = 10; i >= 1; i--) {
    const dk = new Date(now + 3 * 3600000 - i * 86400000).toISOString().slice(0, 10);
    // Vary counts across days: 1 on some days, 2 on others
    hist[dk] = i % 2 === 0 ? { 1: true, 2: true } : { 1: true };
  }
  delete hist['2026-12-16']; // leave 2026-12-16 sparked-only for card 1

  const insHtml = S.buildInsightsHtml(cards, { cardHistory: hist }, null, null, false, now);
  assert.ok(insHtml.includes('21 день'), 'рекорд стрика 21 склоняется как «21 день»');
  assert.ok(insHtml.includes('2 карточки') || insHtml.includes('1 карточка'), 'среднее число карточек склоняется корректно (не «1 карточек»)');
  assert.equal(insHtml.includes('21 дней'), false);

  const hmHtml = S.buildCardHeatmapHtml(cards, { cardHistory: hist }, null, now);
  assert.equal(hmHtml.includes('Сон 8ч'), false, 'Традиции не засоряют таблицу хитмапа');
  assert.ok(hmHtml.includes('Зарядка') && hmHtml.includes('Чтение'));
  assert.ok(hmHtml.includes('>⚡</td>'), 'день с Искрой отображается как ⚡ в хитмапе');
});

test('W15.4 Design System Zero-Literals Milestone (hex:0, rgba:0, zIndex:0) и версия v3.30.0', () => {
  const base = JSON.parse(read('tools/css-lint.baseline.json'));
  assert.equal(base.hexLiterals, 0, 'hexLiterals === 0');
  assert.equal(base.rgbaLiterals, 0, 'rgbaLiterals === 0');
  assert.equal(base.zIndexLiterals, 0, 'zIndexLiterals === 0');
  assert.ok(base.inlineStylesInJs <= 18, 'inlineStylesInJs <= 18');

  const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
  const verNum = (v) => { const p = String(v).split('.').map(Number); return (p[0] || 0) * 10000 + (p[1] || 0) * 100 + (p[2] || 0); };
  assert.ok(verNum(tauriVer) >= verNum('3.30.0'), 'tauri.conf.json >= 3.30.0');
  const cargoMatch = read('src-tauri/Cargo.toml').match(/version\s*=\s*"([^"]+)"/);
  assert.ok(cargoMatch && verNum(cargoMatch[1]) >= verNum('3.30.0'), 'Cargo.toml >= 3.30.0');
});
