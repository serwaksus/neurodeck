'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

test('W19.1 sync-merge: prestige wins over pre-prestige SSS rank, Traditions strip afterCardId & AP, captive AP redirects, comboDayXp & bloodOath merge', () => {
  const NDMerge = require(path.join(ROOT, 'js/sync-merge.js'));
  const todayKey = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const dayTs = Date.parse(todayKey + 'T10:00:00+03:00');
  const olderTs = dayTs - 60000;

  // 1) Prestige vs SSS rank: Device A prestiged SSS -> C (prestige 1), Device B still has SSS (prestige 0)
  const local = {
    v: 14, savedAt: dayTs, gen: 10,
    hero: { level: 10, xp: 50, gold: 100, lastActiveDay: todayKey, dailyCompletions: 2, comboDayXp: null },
    forged: [
      { id: 1, name: 'Отжимания', stat: 'str', rank: 'C', mastery: 1, masteryThreshold: 9, prestige: 1, streak: 30, lastCompletedAt: dayTs },
      { id: 2, name: 'Чтение', stat: 'int', rank: 'SSS', mastery: 7, trad: { s: todayKey }, afterCardId: 1, lastCompletedAt: dayTs },
      { id: 3, name: 'Медитация', stat: 'wil', rank: 'B', afterCardId: 2, lastCompletedAt: dayTs },
      { id: 4, name: 'Дневник', stat: 'int', rank: 'A', lastCompletedAt: dayTs }
    ],
    bloodOath: { cardId: 1, assignedMonday: '2026-12-14', status: 'active', streak: 3, lastCompletedDay: '2026-12-16' },
    c3: {
      day: todayKey, wk: 2, mp: 1, bc: 1,
      ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], apWeek: [2, 0, 0, 0], dc: [1, 0, 0, 0], deedsToday: 1,
      cap: { h: 1, to: 0, left: 2 } // Sage (hero 1, int) is captive, AP must redirect to hero 0
    }
  };
  const remote = {
    v: 14, savedAt: olderTs, gen: 9,
    hero: { level: 10, xp: 40, gold: 100, lastActiveDay: todayKey, dailyCompletions: 1, comboDayXp: 1.1 },
    forged: [
      { id: 1, name: 'Отжимания', stat: 'str', rank: 'SSS', mastery: 7, masteryThreshold: 7, prestige: 0, streak: 29, lastCompletedAt: dayTs - 86400000 },
      { id: 2, name: 'Чтение', stat: 'int', rank: 'SSS', mastery: 7, afterCardId: 1, lastCompletedAt: dayTs - 86400000 },
      { id: 3, name: 'Медитация', stat: 'wil', rank: 'B', afterCardId: 2, lastCompletedAt: dayTs - 86400000 },
      { id: 4, name: 'Дневник', stat: 'int', rank: 'A', lastCompletedAt: dayTs - 86400000 }
    ],
    bloodOath: { cardId: 1, assignedMonday: '2026-12-14', status: 'active', streak: 4, lastCompletedDay: todayKey },
    c3: {
      day: todayKey, wk: 2, mp: 1, bc: 5,
      ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], apWeek: [2, 0, 0, 0], dc: [0, 0, 0, 0], deedsToday: 2,
      cap: { h: 1, to: 0, left: 2 }
    }
  };

  const res = NDMerge.mergeSaves(local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.summary.c3Side, 'remote');
  const m = res.merged;
  const c1 = m.forged.find((c) => c.id === 1);
  const c2 = m.forged.find((c) => c.id === 2);
  const c3 = m.forged.find((c) => c.id === 3);

  // Prestige 1 must keep rank 'C' and mastery 1, NOT revert to 'SSS'
  assert.equal(c1.prestige, 1);
  assert.equal(c1.rank, 'C');
  assert.equal(c1.mastery, 1);
  assert.equal(c1.masteryThreshold, 9);

  // Tradition card strips own afterCardId, and card 3 pointing to Tradition 2 also drops afterCardId
  assert.equal(c2.afterCardId, undefined);
  assert.equal(c3.afterCardId, undefined);

  // Same-day comboDayXp keeps 1.1 multiplier (Вихрь)
  assert.equal(m.hero.comboDayXp, 1.1);

  // bloodOath merges active streak & lastCompletedDay
  assert.equal(m.bloodOath.streak, 4);
  assert.equal(m.bloodOath.lastCompletedDay, todayKey);

  // Extra local cards done today on C3: id 1 (str->h0), id 3 (wil->h2), id 4 (int->h1 captive->redirects to h0); id 2 (trad) skipped!
  assert.equal(m.c3.ap[1], 0, 'captive hero 1 must NOT receive direct AP');
  assert.equal(m.c3.ap[0], 3, 'hero 0 receives own str card + redirected int card from captive hero 1');
  assert.equal(m.c3.ap[2], 1, 'hero 2 receives wil card');
  assert.equal(m.c3.dc[1], 1, 'native sphere dc[1] incremented only for non-trad int card 4 (trad card 2 skipped)');

  // bloodOath pointing to crowned Tradition gets cleared
  const tradOathLocal = JSON.parse(JSON.stringify(local));
  tradOathLocal.bloodOath = { cardId: 2, assignedMonday: '2026-12-14', status: 'active', streak: 2 };
  const tradOathRemote = JSON.parse(JSON.stringify(remote));
  tradOathRemote.bloodOath = { cardId: 2, assignedMonday: '2026-12-14', status: 'active', streak: 2 };
  const resTradBo = NDMerge.mergeSaves(tradOathLocal, tradOathRemote);
  assert.equal(resTradBo.merged.bloodOath, null, 'bloodOath on crowned Tradition must be cleared');
});

test('W19.2 ai-oracle: crowned Traditions excluded from advisor/commander/DM/forge/evoQueue; beacon counts sparks & history done', () => {
  const store = {};
  const sandbox = {
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    NDSmart: require(path.join(ROOT, 'js/smart-habits.js')),
    NeuroDeckSchedule: require(path.join(ROOT, 'js/schedule.js')),
    NeuroDeckC3Model: {
      buildBeaconLines: () => ['Линия 1'],
      buildBeaconMeta: () => ({ mp: 1, wk: 1 })
    },
    NDC3: {
      getState: () => ({ day: '2026-12-17', mp: 1, wk: 0, res: { g: 50, in: 2 }, fac: [{ dead: 0, sh: [0] }, { dead: 0, sh: [0] }, { dead: 0, sh: [0] }, { dead: 0, sh: [0] }], lz: { on: 0 } })
    },
    Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error, Promise, parseInt, isFinite
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/ai-oracle.js'), 'utf8'), sandbox);
  const NDAI = sandbox.NDAI;
  const cards = [
    { id: 1, name: 'Традиция', stat: 'str', rank: 'SSS', streak: 0, trad: { at: '2026-12-01' } },
    { id: 2, name: 'Зарядка', stat: 'str', rank: 'B', streak: 5, lastCompletedDate: '2026-12-17' },
    { id: 3, name: 'Чтение', stat: 'int', rank: 'A', streak: 3 }
  ];
  const hero = {
    level: 4, dayStreak: 5,
    cardHistory: { '2026-12-17': { '3': 'spark' } }
  };
  NDAI.init({
    getCards: () => cards,
    getHero: () => hero,
    getDayKey: () => '2026-12-17'
  });

  // Advisor snapshot excludes Tradition
  const adv = NDAI.buildAdvisorSnapshot();
  assert.equal(adv.cardsTotal, 2);
  assert.equal(adv.cards.some((c) => c.name === 'Традиция'), false);

  // Commander snapshot excludes Tradition from weakCards
  const cmd = NDAI.buildCommanderSnapshot({ pRegs: [], eRegs: [] });
  assert.equal(cmd.weakCards.includes('Традиция'), false);
  assert.equal(cmd.weakCards.includes('Чтение'), true);

  // Rankup queue filters out crowned Tradition
  NDAI.queueRankup(1, 'SS', 'SSS');
  NDAI.queueRankup(2, 'BB', 'B');
  const q = NDAI.getRankupQueue();
  assert.deepEqual(q.map((x) => x.id), [2]);

  // openForgeModal refuses crowned Tradition even when AI enabled
  NDAI.setConfig({ url: 'https://mail.finance-uchet.ru/nd-ai', enabled: true });
  assert.equal(NDAI.openForgeModal(1), false);

  // Beacon payload excludes Tradition, counts card 2 (lastCompletedDate) AND card 3 (spark in cardHistory)
  const beacon = NDAI.buildBeaconPayload();
  assert.equal(beacon.meta.plannedToday, 2);
  assert.equal(beacon.meta.doneToday, 2);
});

test('W19.3 storage deepRecovery prioritizes forged cards over newer goal-only save + MSK backup filename + safe fallbackCopy', () => {
  const storageSrc = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
  assert.ok(storageSrc.includes('var bestHasCards = false;'), 'deepRecovery tracks bestHasCards');
  assert.ok(storageSrc.includes('(hasCards && !bestHasCards)'), 'cards save strictly outranks goal-only save');
  assert.ok(storageSrc.includes("'neurodeck-backup-' + mskDayKey() + '.ndsync'"), 'downloadSyncFile uses MSK date');
  assert.ok(storageSrc.includes("copied = document.execCommand('copy') !== false"), 'fallbackCopy checks execCommand result');

  // Behavioral check of deepRecovery priority via VM
  const lsMap = {
    neurodeck_full_save: JSON.stringify({ savedAt: 1000, forged: [{ id: 1, name: 'Бег' }] }),
    neurodeck_goals: JSON.stringify({ savedAt: 999999, goals: [{ id: 1, name: 'Цель' }] })
  };
  let confirmedData = null;
  const sb = {
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(lsMap, k) ? lsMap[k] : null),
      setItem: (k, v) => { lsMap[k] = String(v); },
      removeItem: (k) => { delete lsMap[k]; }
    },
    window: { addEventListener: () => {} },
    document: { getElementById: () => null },
    indexedDB: null,
    FORGED: [], HERO: {}, STATS: {}, GOALS: [], INVENTORY: {}, TASKS: [],
    loadFromIDB: (cb) => cb(null),
    getCloudStorage: () => null,
    dungeonConfirm: (title, body) => {
      confirmedData = { title, body };
      return Promise.resolve(false);
    },
    showToast: () => {},
    Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error, Promise, setTimeout, clearTimeout, parseInt, isFinite
  };
  sb.window = sb;
  vm.runInNewContext(storageSrc, sb);
  sb.deepRecovery();
  assert.ok(confirmedData, 'deepRecovery opened confirm dialog');
  assert.ok(confirmedData.body.includes('карточками') && confirmedData.body.includes('Восстановить 1 карточек'), 'recovered cards save, NOT newer goal-only save');
});

test('W19.4 schedule: crowned Traditions are never planned or urgent today', () => {
  const S = require(path.join(ROOT, 'js/schedule.js'));
  const tradCard = { id: 9, name: 'Традиция', stat: 'str', trad: { at: '2026-12-01' } };
  assert.equal(S.isPlannedToday(tradCard, '2026-12-17', {}), false);
  assert.equal(S.isUrgentToday(tradCard, '2026-12-17', {}), false);
});

test('W19.5 Android v3.32.0 version consistency & FocusService dynamic Pomodoro duration text', () => {
  const focusKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt'), 'utf8');
  assert.ok(focusKt.includes('val mins = (durationSecs / 60).coerceAtLeast(1)'), 'FocusService computes actual minutes');
  assert.ok(focusKt.includes('$mins мин фокуса выдержаны'), 'FocusService renders dynamic Pomodoro minutes');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const verNum = (v) => v.split('.').map(Number).reduce((a, x) => a * 1000 + x, 0);
  assert.ok(verNum(tauriConf.version) >= verNum('3.32.0'), 'tauri.conf.json >= 3.32.0');
  const cargoM = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);
  assert.ok(cargoM && verNum(cargoM[1]) >= verNum('3.32.0'), 'Cargo.toml >= 3.32.0');
  const nbM = nbSrc.match(/var cur = liveCur \|\| '([^']+)'/);
  assert.ok(nbM && verNum(nbM[1]) >= verNum('3.32.0'), 'native-bridge.js fallback >= 3.32.0');
});
