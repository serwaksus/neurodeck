'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

function extractBlock(src, anchor) {
  const start = src.indexOf(anchor);
  assert.ok(start > -1, 'anchor not found: ' + anchor);
  let depth = 0, end = -1;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  assert.ok(end > -1, 'unbalanced braces after: ' + anchor);
  return src.slice(start, end + 1);
}

test('W37.1 c3-battle: Amulet of Focus +0.15 potency is preserved in stepPhase (bloodlust/stoneskin/blind/slow)', () => {
  const makeBt = (withAmulet) => {
    const s = M.newState('2026-10-07');
    s.heroes[0].army = { t1: 12, t2: 6, t3: 4 };
    s.mpw = 4;
    s.scr = ['bloodlust', 'stoneskin', 'blind', 'slow'];
    const bt = B.createBattle(s, 0, 1, null, [], { mode: 'assault' });
    bt.livingRelics = withAmulet ? { amuletFocus: true } : {};
    bt.unlockedSpells = ['bloodlust', 'stoneskin', 'blind', 'slow'];
    bt.manaAvail = 4;
    // Place equal forces on flank 1 so bloodlust dmg delta is deterministic & measurable
    bt.pRegs.forEach((r) => { r.flank = 1; r.hp = 60; r.maxHp = 60; r.morale = 70; });
    bt.eRegs.forEach((r) => { r.flank = 1; r.hp = 200; r.maxHp = 200; r.morale = 70; });
    B.startBattle(bt);
    return bt;
  };

  // Bloodlust with Amulet of Focus deals strictly more damage in Phase 1 than without Amulet
  const btBase = makeBt(false);
  const btAmu = makeBt(true);
  const cBase = B.castBattleSpell(btBase, 'bloodlust', 1);
  const cAmu = B.castBattleSpell(btAmu, 'bloodlust', 1);
  assert.equal(cBase.ok, true);
  assert.equal(cAmu.ok, true);
  assert.equal(btAmu.amuletDiscountUsed, true, 'amuletFocus single-use charge consumed on cast');
  assert.ok(btAmu.bloodlustPot > btBase.bloodlustPot, 'castBattleSpell persists boosted bloodlustPot');
  assert.ok(btAmu.spellCastPot > btBase.spellCastPot, 'castBattleSpell persists boosted spellCastPot');

  // Preview must also match actual stepPhase execution 100%
  btAmu.council = true;
  const prev = B.previewOrder(btAmu, 'charge');
  B.stepPhase(btBase, 'charge');
  B.stepPhase(btAmu, 'charge');
  const eRemBase = btBase.eRegs.reduce((a, r) => a + r.hp, 0);
  const eRemAmu = btAmu.eRegs.reduce((a, r) => a + r.hp, 0);
  assert.ok(eRemAmu < eRemBase, `Amulet of Focus bloodlust must deal more damage (amu eRem=${eRemAmu} < base eRem=${eRemBase})`);
  const actualEnemyDmg = btAmu.eRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0);
  assert.equal(prev.enemy.hp, actualEnemyDmg, 'previewOrder matches actual stepPhase damage with spellCastPot');

  // Stoneskin with Amulet of Focus reduces incoming damage vs without Amulet
  const btS0 = makeBt(false);
  const btS1 = makeBt(true);
  B.castBattleSpell(btS0, 'stoneskin', 1);
  B.castBattleSpell(btS1, 'stoneskin', 1);
  B.stepPhase(btS0, 'shieldwall');
  B.stepPhase(btS1, 'shieldwall');
  const pRemS0 = btS0.pRegs.reduce((a, r) => a + r.hp, 0);
  const pRemS1 = btS1.pRegs.reduce((a, r) => a + r.hp, 0);
  assert.ok(pRemS1 >= pRemS0 && btS1.spellCastPot > btS0.spellCastPot, 'stoneskin preserves boosted spellCastPot');
});

test('W37.2 c3-battle: dispel auto-targets flank with routed regiments & rallies them to fighting morale (>=40)', () => {
  const s = M.newState('2026-10-07');
  s.heroes[2].army = { t1: 10, t2: 6, t3: 4 };
  const bt = B.createBattle(s, 2, 17, null, [], { mode: 'assault' });
  bt.unlockedSpells = ['dispel'];
  bt.manaAvail = 4;
  bt.spellPotency = 1.0;
  bt.pRegs[0].flank = 0; bt.pRegs[0].hp = 40; bt.pRegs[0].routed = false; bt.pRegs[0].morale = 70;
  bt.pRegs[1].flank = 1; bt.pRegs[1].hp = 40; bt.pRegs[1].routed = false; bt.pRegs[1].morale = 70;
  bt.pRegs[2].flank = 2; bt.pRegs[2].hp = 50; bt.pRegs[2].routed = true; bt.pRegs[2].morale = 0;
  bt.pRegs.slice(3).forEach((r) => { r.flank = 0; r.hp = 20; r.routed = false; });
  B.startBattle(bt);

  // Auto target (-1) must pick flank 2 where the routed regiment is
  const res = B.castBattleSpell(bt, 'dispel', -1);
  assert.equal(res.ok, true);
  assert.equal(res.flank, 2, 'Auto-target dispel picks flank with routed player regiment');
  assert.equal(bt.pRegs[2].routed, false, 'Routed regiment rallied back into battle');
  assert.ok(bt.pRegs[2].morale >= 40, `Rallied regiment morale must be >= 40, not 18 panic (got ${bt.pRegs[2].morale})`);
});

test('W37.3 c3-battle: Mind hero trap Evo B does not grant or log phantom mana in 0-mana Ghost Duel', () => {
  const s = M.newState('2026-10-07');
  s.heroes[1].lvl = 4;
  s.ue = [null, 'b', null, null];
  s.gh = { mp: 1, pow: 80, army: { t1: 10, t2: 5 }, deeds: 20 };
  const bt = B.createBattle(s, 1, 8, null, [], { mode: 'ghost' });
  assert.equal(bt.mode, 'ghost');
  assert.equal(bt.manaAvail, 0);
  B.startBattle(bt);

  const ab = B.useAbility(bt);
  assert.equal(ab.ok, true);
  assert.equal(bt.manaAvail, 0, 'Ghost Duel must not gain manaAvail from trap Evo B');
  assert.equal(bt.manaGain, 0, 'Ghost Duel must not record manaGain');
  assert.ok(!ab.log.join(' ').includes('+1✨'), 'Ghost Duel battle log must not promise +1✨ mana');
});

test('W37.4 app.js: stale yesterday dailyQuests cannot close boss gold phase, trigger gold goal, or claim stale quests; Halloween ghostFree saves/renders', () => {
  const bStatsSrc = extractBlock(appSrc, 'function bossTodayStats(');
  const goldGoalSrc = extractBlock(appSrc, 'function checkDailyGoldGoal(');
  const compDqSrc = extractBlock(appSrc, 'function completeDailyQuest(');
  const expGhostSrc = extractBlock(appSrc, 'function expireGhostTasks(');

  // 1. bossTodayStats ignores stale yesterday dailyQuests.progress.gold
  const runBossStats = new Function('HERO', 'dailyQuests', 'getMSKDayKey', bStatsSrc + '\nreturn bossTodayStats();');
  const stStale = runBossStats(
    { dailyCompletions: 0 },
    { day: '2026-10-06', quests: [{ id: 'dq_gold' }], done: { dq_gold: true }, progress: { gold: 999 } },
    () => '2026-10-07'
  );
  assert.equal(stStale.gold, 0, 'Yesterday dailyQuests.progress.gold must not leak into today boss stats');
  assert.equal(stStale.questsAll, false);

  const stToday = runBossStats(
    { dailyCompletions: 2 },
    { day: '2026-10-07', quests: [{ id: 'dq_gold' }], done: { dq_gold: true }, progress: { gold: 80 } },
    () => '2026-10-07'
  );
  assert.equal(stToday.gold, 80);
  assert.equal(stToday.questsAll, true);

  // 2. checkDailyGoldGoal ignores stale yesterday dailyQuests.progress.gold
  let goldCredited = 0;
  const runGoldGoal = new Function(
    'dailyQuests', 'getMSKDayKey', 'dailyGoldGoal', 'dayFlags', 'ndGold', 'ndGoldNow', 'ndC3On', 'showToast', 'sfxGoalComplete', 'haptic', 'renderDashboard',
    goldGoalSrc + '\ncheckDailyGoldGoal();'
  );
  runGoldGoal(
    { day: '2026-10-06', progress: { gold: 500 } },
    () => '2026-10-07',
    () => 50,
    () => ({ day: '2026-10-07', goal: false }),
    (n) => { goldCredited += n; },
    () => goldCredited,
    () => false,
    () => {}, () => {}, () => {}, () => {}
  );
  assert.equal(goldCredited, 0, 'Yesterday progress.gold must not award today Daily Gold Goal');

  // 3. completeDailyQuest rejects stale day & triggers checkDailyReset
  let resetCalled = 0, credited = 0;
  const dqStale = { day: '2026-10-06', quests: [{ id: 'dq_gold', counter: 'gold', goal: 10 }], done: {}, progress: { gold: 50 } };
  const runCompDq = new Function(
    'dailyQuests', 'getMSKDayKey', 'checkDailyReset', 'dqQuestById', 'DQ_POOL', 'bossProgressTick', 'ndGoldCredit', 'ndC3On', 'ndC3Pend', 'showToast', 'sfxGoalComplete', 'haptic', 'burstParticles', 'saveGameState', 'renderStrongholds', 'window',
    compDqSrc + '\ncompleteDailyQuest("dq_gold");'
  );
  runCompDq(
    dqStale, () => '2026-10-07', () => { resetCalled++; },
    () => dqStale.quests[0], [{ id: 'dq_gold', reward: 10, res: 1 }],
    () => {}, () => { credited++; return 10; }, () => false, () => {}, () => {}, () => {}, () => {}, () => {}, () => {}, () => {}, {}
  );
  assert.equal(resetCalled, 1, 'Stale dailyQuest day triggers checkDailyReset');
  assert.equal(credited, 0, 'Stale dailyQuest must not credit gold');
  assert.equal(Boolean(dqStale.done.dq_gold), false);

  // 4. expireGhostTasks on Halloween (ghostFree=true) still renders & saves when tasks mutate
  let rendered = 0, saved = 0, overdueSent = 0;
  const tasks = [{ id: 1, name: 'Test', status: 'active', tier: 'normal', sphere: 'mind', deadline: Date.parse('2026-10-31T10:00:00Z') }];
  const runExpire = new Function(
    'TASKS', 'TASK_TIERS', 'holidayBonus', 'getMSKDayKey', 'daysBetween', 'goldGain', 'showToast', 'ndC3Pend', 'ndGold', 'pluralRu', 'renderTasks', 'renderDashboard', 'updateHeroUI', 'saveSoon',
    expGhostSrc + '\nreturn expireGhostTasks("2026-10-31");'
  );
  const expRes = runExpire(
    tasks, { normal: { gold: 10, doneGraceDays: 2, ghostDays: 3 } },
    () => ({ ghostsFree: true }),
    (ts) => new Date(ts).toISOString().slice(0, 10),
    () => 0, () => {}, () => {}, () => { overdueSent++; }, () => {}, () => '',
    () => { rendered++; }, () => {}, () => {}, () => { saved++; }
  );
  assert.equal(expRes.free, true);
  assert.equal(overdueSent, 1);
  assert.equal(rendered, 1, 'Halloween ghostFree path must still renderTasks when tasks expired');
  assert.equal(saved, 1, 'Halloween ghostFree path must still saveSoon when tasks expired');
});

test('W37.5 Version v3.50.0 & SW pin >= 244 contracts', () => {
  const bridge = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const verMatch = bridge.match(/liveCur\s*\|\|\s*'(\d+\.\d+\.\d+)'/);
  assert.ok(verMatch);
  const cmpVer = (a, b) => {
    const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  assert.ok(cmpVer(verMatch[1], '3.50.0') >= 0, `APP_VERSION >= 3.50.0 (got ${verMatch[1]})`);
  assert.equal(tauri.version, verMatch[1]);
  assert.ok(cargo.includes(`version = "${verMatch[1]}"`));

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 244, `SW pin >= 244 (got ${swPin})`);
  assert.equal(swPin, htmlPin);
});
