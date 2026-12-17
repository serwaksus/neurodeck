'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const APP_SRC = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const NDSmart = require('../js/smart-habits.js');

function extractFn(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'function ' + name + ' not found');
  let i = src.indexOf('{', start);
  let depth = 0, inStr = null, esc = false;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced ' + name);
}

test('W32.1 app.js: ndCardDoneOnDay blocks double-complete, spark, fail & undoSkip for cardHistory synced completions', () => {
  const code = [
    extractFn(APP_SRC, 'ndCardDoneOnDay'),
    extractFn(APP_SRC, 'completeCard'),
    extractFn(APP_SRC, 'ndSparkWeekCount'),
    extractFn(APP_SRC, 'sparkCard'),
    extractFn(APP_SRC, 'ndIsSilentMiss'),
    extractFn(APP_SRC, 'failCard'),
    extractFn(APP_SRC, 'undoSkip')
  ].join('\n\n');

  const today = '2026-12-17';
  const toasts = [];
  let saved = 0;
  const card = { id: 42, name: 'Бег', stat: 'str', rank: 'C', streak: 3, mastery: 0, masteryThreshold: 7, totalCompletions: 3, firstCompletedAt: 1700000000000, lastCompletedAt: null, lastFailDay: null };
  const sandbox = {
    console, Date, Math, Object, Array, Number, String, Boolean,
    window: { NDSmart },
    NDSmart,
    FORGED: [card],
    HERO: { xp: 0, totalXp: 0, gold: 50, dailyCompletions: 0, dailySkips: 0, streakShields: 0, cardHistory: { '2026-12-17': { 42: 1 } } },
    STATS: { str: { color: '#fff', icon: '⚔', value: 3 }, int: { value: 3 } },
    bloodOath: null,
    findCard: (id) => (id === 42 ? card : null),
    getMSKDayKey: (ts) => (ts ? new Date(ts + 3 * 3600000).toISOString().slice(0, 10) : today),
    getThisMondayKey: () => '2026-12-14',
    ndSched: () => null,
    showToast: (t, s) => toasts.push([t, s]),
    sfxError: () => {},
    haptic: () => {},
    renderCards: () => {},
    renderDashboard: () => {},
    updateHeroUI: () => {},
    renderStatsView: () => {},
    saveGameState: () => { saved++; },
    ndC3Pend: () => {},
    ndGold: () => {},
    ndGoldNow: () => 50,
    onBloodOathSkip: () => {}
  };
  vm.runInNewContext(code, sandbox);

  assert.equal(sandbox.ndCardDoneOnDay(card, today), true, 'numeric 1 in HERO.cardHistory recognized as done today');
  assert.equal(sandbox.ndIsSilentMiss(card, today), false, 'ndIsSilentMiss fallback recognizes cardHistory done');

  // completeCard must reject already-done card from cardHistory with zero XP/completions
  sandbox.completeCard(null, 42);
  assert.equal(card.totalCompletions, 3, 'completeCard must not double-credit cardHistory completion');
  assert.equal(saved, 0);
  assert.ok(toasts.some(([t]) => t.includes('Уже выполнено')));

  // sparkCard must reject already-done card
  sandbox.sparkCard(null, 42);
  assert.equal(card.spk, undefined, 'sparkCard must not spark card already done in cardHistory');

  // failCard must reject already-done card
  sandbox.failCard(null, 42);
  assert.equal(card.lastFailDay, null, 'failCard must not mark history-done card as failed');

  // undoSkip must reject if card was completed via cardHistory
  card.lastFailDay = today;
  sandbox.undoSkip(42, { streak: 5, shields: 0, gold: 50 });
  assert.equal(card.streak, 3, 'undoSkip must not overwrite streak on history-done card');
});

test('W32.2 app.js: sparkCard blocks double-spark when already sparked today in cardHistory or card.spk.p', () => {
  const code = [
    extractFn(APP_SRC, 'ndCardDoneOnDay'),
    extractFn(APP_SRC, 'ndSparkWeekCount'),
    extractFn(APP_SRC, 'sparkCard')
  ].join('\n\n');

  const today = '2026-12-17';
  let saved = 0;
  const card = { id: 55, name: 'Чтение', stat: 'int', lastCompletedAt: null, lastFailDay: null, spk: { w: '2026-12-14', n: 1, d: '2026-12-15' } };
  const sandbox = {
    console, Date, Math, Object, Array, Number, String, Boolean,
    window: { NDSmart },
    NDSmart,
    HERO: { cardHistory: { '2026-12-17': { 55: 'spark' } } },
    findCard: () => card,
    getMSKDayKey: () => today,
    getThisMondayKey: () => '2026-12-14',
    ndSched: () => null,
    showToast: () => {},
    haptic: () => {},
    renderCards: () => {},
    renderDashboard: () => {},
    saveGameState: () => { saved++; }
  };
  vm.runInNewContext(code, sandbox);

  sandbox.sparkCard(null, 55);
  assert.equal(card.spk.n, 1, 'sparkCard must not burn a second weekly Spark charge on a day already marked spark in cardHistory');
  assert.equal(saved, 0);
});

test('W32.3 app.js: checkDailyReset preserves HERO.dayStreak when HERO.lastActiveDay is already todayKey', () => {
  const code = extractFn(APP_SRC, 'checkDailyReset');
  const today = '2026-12-17';
  const yesterday = '2026-12-16';
  const hero = {
    dayStreak: 14,
    lastActiveDay: today, // already completed on another device today!
    dailyCompletions: 1,
    dailySkips: 0,
    consecutivePerfectDays: 3,
    streakShields: 1,
    cardHistory: { '2026-12-17': { 1: true } },
    streakMilestones: {}
  };
  const sandbox = {
    console, Date, Math, Object, Array, Number, String, Boolean,
    window: {},
    lastDayReset: yesterday,
    lastWeekReset: '2026-12-14',
    HERO: hero,
    FORGED: [{ id: 1, stat: 'str', streak: 5, lastCompletedAt: Date.UTC(2026, 11, 17, 6, 0, 0) }],
    STREAK_MILESTONES: [],
    getMSKDayKey: (ts) => {
      if (!ts) return today;
      return ts < Date.now() - 40000000 ? yesterday : today;
    },
    getThisMondayKey: () => '2026-12-14',
    daysBetween: () => 1,
    expireGhostTasks: () => {},
    applySilentMisses: () => {},
    getCardDaysActive: () => 10,
    checkBloodOathDaily: () => {},
    saveGameState: () => {},
    renderCards: () => {},
    renderDashboard: () => {},
    renderTasks: () => {},
    showToast: () => {},
    spiritSay: () => {},
    burstParticles: () => {},
    goldGain: () => {}
  };
  vm.runInNewContext(code, sandbox);
  sandbox.checkDailyReset();
  assert.equal(hero.dayStreak, 14, 'HERO.dayStreak must stay 14 when HERO.lastActiveDay === todayKey (no cross-device wipe to 0)');
});

test('W32.4 app.js: renderCards/renderOneCard use ndCardDoneOnDay and raw app.js stays < 330 KiB', () => {
  assert.ok(APP_SRC.includes('var done = ndCardDoneOnDay(c, tk);'), 'renderCards pending filter uses ndCardDoneOnDay');
  assert.ok(APP_SRC.includes('const doneToday = ndCardDoneOnDay(card, todayKey);'), 'renderOneCard uses ndCardDoneOnDay');
  const rawKiB = Buffer.byteLength(APP_SRC, 'utf8') / 1024;
  assert.ok(rawKiB < 330, 'raw js/app.js must stay < 330 KiB, got ' + rawKiB.toFixed(2) + ' KiB');
});

test('W32.5 Rust lib.rs unconditional done.min(total) & started_at_ms.max(0) + version v3.45.0 / pin >= 239 contracts', () => {
  const libRs = fs.readFileSync(path.join(ROOT, 'src-tauri/src/lib.rs'), 'utf8');
  assert.ok(libRs.includes('payload.done = payload.done.min(payload.total);'), 'Rust clamps done <= total even when total == 0');
  assert.ok(libRs.includes('config.started_at_ms = config.started_at_ms.max(0);'), 'Rust clamps started_at_ms >= 0');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const verMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(tauriConf.version);
  assert.ok(verMatch && (Number(verMatch[1]) > 3 || (Number(verMatch[1]) === 3 && Number(verMatch[2]) >= 45)));
  assert.ok(cargoToml.includes('version = "' + tauriConf.version + '"'));
  const pinMatch = /nd-shell-v(\d+)/.exec(swJs);
  assert.ok(pinMatch && Number(pinMatch[1]) >= 239);
});
