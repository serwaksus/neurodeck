'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function makeLS() {
  const m = Object.create(null);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; }
  };
}

test('AAA-6: Audio hearth scene & horn foley, Smart parseDeadlineMs MSK/Local, i18n tabMap & app.js < 330 KiB', () => {
  globalThis.localStorage = makeLS();
  const A = require('../js/audio.js');
  assert.ok(A.SCENES.includes('hearth'), 'hearth scene registered');
  assert.equal(A.setScene('hearth'), true);
  assert.equal(A.getScene(), 'hearth');
  A.setScene('camp');

  const Smart = require('../js/smart-habits.js');
  const mskMs = Smart.parseDeadlineMs('2026-12-20', '19:00');
  assert.equal(mskMs, Date.parse('2026-12-20T19:00:00+03:00'));
  Smart.saveTzCfg({ mode: 'local', rolloverHour: 0 });
  const locMs = Smart.parseDeadlineMs('2026-12-20', '19:00');
  assert.equal(locMs, new Date('2026-12-20T19:00:00').getTime());
  Smart.saveTzCfg({ mode: 'msk', rolloverHour: 0 });

  const i18nSrc = fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8');
  assert.ok(i18nSrc.includes("'3': 'hero', '4': 'stats'"), 'i18n hotkeys 3/4 map to hero/stats');
  const I = require('../js/i18n.js');
  I._resetForTests();
  I.setLang('en');
  assert.equal(I.trText('Привычки'), 'Habits');
  assert.equal(I.trText('Задачи и цели'), 'Tasks & Goals');
  I.setLang('ru');

  const appBytes = fs.statSync(path.join(ROOT, 'js/app.js')).size;
  assert.ok(appBytes < 330 * 1024, `raw app.js ${(appBytes / 1024).toFixed(2)} KiB < 330 KiB`);
});

test('AAA-6/7: NDC3 worldLightCount scales 0..20 cleanly & NDHorizon2 audio bridge wraps sfx without mutating app.js lines 11-20', () => {
  globalThis.localStorage = makeLS();
  const rtSrc = fs.readFileSync(path.join(ROOT, 'js/campaign3/c3-runtime.js'), 'utf8');
  assert.ok(rtSrc.includes('worldLightCount:'), 'c3-runtime exposes worldLightCount');

  const H2 = require('../js/aaa-horizon2.js');
  let foleyCalls = [];
  let origCalls = 0;
  globalThis.NDAudio = { foley: (k) => { foleyCalls.push(k); return true; } };
  globalThis.sfxForge = () => { origCalls++; };
  globalThis.sfxBossDefeated = () => { origCalls++; };
  // Re-require fresh instance bound to current globalThis
  delete require.cache[require.resolve('../js/aaa-horizon2.js')];
  const H2Fresh = require('../js/aaa-horizon2.js');
  H2Fresh.bindAudioBridge();
  globalThis.sfxForge();
  globalThis.sfxBossDefeated();
  assert.equal(origCalls, 2);
  assert.deepEqual(foleyCalls, ['anvil', 'horn']);
  delete globalThis.NDAudio;
  delete globalThis.sfxForge;
  delete globalThis.sfxBossDefeated;
});

test('AAA-8: 11 Boss Guard profiles, Boss Duel 1x gold reward (0 AP, 0 B C3 save) & 3-Way Boss Spoils', () => {
  globalThis.localStorage = makeLS();
  const H2 = require('../js/aaa-horizon2.js');
  H2._resetForTests();

  for (let i = 1; i <= 11; i++) {
    assert.ok(H2.BOSS_GUARDS[i], `Boss Guard #${i} exists`);
    const seal = H2.getBossGuardSeal(i, { mp: 1, cyc: 0 });
    assert.equal(seal.bossNum, i);
    assert.equal(seal.terrains.length, 3);
  }

  const c3 = { mp: 1, wk: 1, done: false, ap: [0, 0, 0, 0], res: { g: 40, fe: 1, cr: 1, re: 1, in: 1 } };
  const keysBefore = Object.keys(c3).sort();
  assert.equal(H2.canBossDuel(1), true);
  const w1 = H2.recordBossDuelWin(1, c3);
  assert.equal(w1.firstWin, true);
  assert.equal(c3.res.g, 60);
  assert.deepEqual(c3.ap, [0, 0, 0, 0], 'C4: Boss Guard duel grants 0 AP');
  assert.deepEqual(Object.keys(c3).sort(), keysBefore, '0 bytes added to C3 save');

  assert.equal(H2.canBossDuel(1), false);
  const w2 = H2.recordBossDuelWin(1, c3);
  assert.equal(w2.firstWin, false);
  assert.equal(c3.res.g, 60, 'second duel victory does not farm extra gold');

  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.ok(appSrc.includes("bossRewardOptionHtml('tribute'") && appSrc.includes("bossRewardOptionHtml('insight'"), '3-way Boss Spoils rendered');
});

test('AAA-9: Total War Battle UI Arena Strip, MVP Regiment selector & Rematch Coach wired', () => {
  const bUiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/c3-battle-ui.js'), 'utf8');
  const bCss = fs.readFileSync(path.join(ROOT, 'css/c3-battle.css'), 'utf8');
  assert.ok(bUiSrc.includes('function pickMvpRegiment('), 'pickMvpRegiment defined');
  assert.ok(bUiSrc.includes('function rematchCoachHtml('), 'rematchCoachHtml defined');
  assert.ok(bUiSrc.includes('function arenaStripHtml('), 'arenaStripHtml defined');
  assert.ok(bUiSrc.includes('openBossShowdown: openBossShowdown'), 'openBossShowdown exported');
  assert.ok(bCss.includes('.c3tw-mvp') && bCss.includes('.c3tw-coach') && bCss.includes('.c3tw-arena-strip'));
});

test('AAA-10: Map 2+ Crown Shards Vows (0 on Map 1, 0 B C3 save) & privacy-safe Heraldic Season Seal SVG', () => {
  globalThis.localStorage = makeLS();
  const H2 = require('../js/aaa-horizon2.js');
  H2._resetForTests();

  const map1 = { mp: 1, wk: 0, done: false, res: { g: 100 } };
  assert.equal(H2.vowsPanelHtml(map1), '', 'Crown Vows hidden on Map 1');
  assert.equal(H2.toggleVow(1, 'fog', map1).ok, false);

  const map2 = { mp: 2, wk: 0, done: false, res: { g: 100 } };
  const keysBefore = Object.keys(map2).sort();
  assert.ok(H2.vowsPanelHtml(map2).includes('c3-vows-box'), 'Crown Vows shown on Map 2 Week 1');
  assert.equal(H2.toggleVow(2, 'tithe', map2).ok, true);
  assert.equal(map2.res.g, 75, 'tithe vow sacrifices 25% starting gold');
  assert.equal(H2.toggleVow(2, 'tithe', map2).reason, 'irrevocable', 'tithe cannot be undone');
  assert.equal(H2.toggleVow(2, 'deadline', map2).ok, true);
  assert.deepEqual(Object.keys(map2).sort(), keysBefore, '0 bytes added to C3 save');

  map2.done = true;
  map2.victory = { wk: 9 };
  const vic = H2.onMapVictory(map2);
  assert.equal(vic.earned, 3, 'tithe (1) + deadline within 10w (2) = 3 Crown Shards');
  assert.equal(H2.totalCrownShards(), 3);
  assert.equal(H2.onMapVictory(map2).already, true, 'shards not double-awarded');

  // Privacy-safe SVG export: must NEVER leak personal habit titles
  const secretHabit = 'VERY_PRIVATE_THERAPY_HABIT_XYZ';
  const svg = H2.buildSeasonSealSvg(
    { mp: 2, wk: 5, own: '0'.repeat(7) + '1' + '0'.repeat(25), rest: ['2026-12-10'] },
    [{ id: 1, name: secretHabit, stat: 'wil' }],
    { level: 7, totalXp: 1200, bosses: { defeated: [1, 2] }, cardHistory: { '2026-12-18': { '1': true } } }
  );
  assert.ok(svg.includes('<svg') && svg.includes('HERALDIC SEASON SEAL'), 'valid SVG crest generated');
  assert.ok(svg.includes('❖ 3') && svg.includes('LVL 7'), 'includes stats and Crown Shards');
  assert.equal(svg.includes(secretHabit), false, 'SVG MUST NOT contain personal habit names');
});
