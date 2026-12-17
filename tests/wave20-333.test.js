'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SG = require(path.join(ROOT, 'js/state-guards.js'));
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const B = require(path.join(ROOT, 'js/campaign3/c3-battle.js'));
const R = require(path.join(ROOT, 'js/campaign3/c3-runtime.js'));
const NDSmart = require(path.join(ROOT, 'js/smart-habits.js'));

test('W20.1 state-guards: sanitizeCard trad strips afterCardId, Iron Vow imfail keeps 0 towns, nem key regex & bloodOath cardId cap', () => {
  const tradCard = SG.sanitizeCard({
    id: 101,
    name: 'Бег',
    stat: 'str',
    rank: 'SSS',
    afterCardId: 99,
    trad: { s: '2026-10-05' }
  }, 1);
  assert.ok(tradCard.trad && tradCard.trad.s === '2026-10-05');
  assert.equal(tradCard.afterCardId, undefined, 'crowned Tradition must drop stale afterCardId');

  // Legitimately lost Iron Vow map (0 player towns) must NOT resurrect town 0
  const lostVow = M.newState('2026-10-05');
  lostVow.mp = 2;
  lostVow.im = 1;
  lostVow.imfail = 1;
  lostVow.done = true;
  lostVow.own = '2' + lostVow.own.slice(1, 8) + '3' + lostVow.own.slice(9, 16) + '4' + lostVow.own.slice(17, 24) + '5' + lostVow.own.slice(25);
  const sanLost = SG.sanitizeC3(JSON.parse(JSON.stringify(lostVow)));
  assert.equal(sanLost.own.charAt(0), '2', 'Iron Vow imfail keeps 0 player towns without resurrecting town 0');
  assert.equal(sanLost.imfail, 1);
  assert.equal(sanLost.done, true);

  // Corrupted non-Iron-Vow save with 0 towns still rescues town 0
  const broken = M.newState('2026-10-05');
  broken.own = '2' + broken.own.slice(1, 8) + '3' + broken.own.slice(9, 16) + '4' + broken.own.slice(17, 24) + '5' + broken.own.slice(25);
  const sanBroken = SG.sanitizeC3(JSON.parse(JSON.stringify(broken)));
  assert.equal(sanBroken.own.charAt(0), '1', 'non-Iron-Vow 0-town save still restores town 0');

  // nem keys must match /^\d{1,2}$/
  const nemSrc = M.newState('2026-10-05');
  nemSrc.nem = {
    '12abc': { f: 0, mut: 'iron', lvl: 1, gold: 40 },
    '7': { f: 0, mut: 'dread', lvl: 2, gold: 60 }
  };
  const sanNem = SG.sanitizeC3(JSON.parse(JSON.stringify(nemSrc)));
  assert.ok(sanNem.nem && sanNem.nem['7'], 'valid numeric nem key preserved');
  assert.equal(sanNem.nem['12'], undefined, 'malformed nem key 12abc must be rejected');

  // sanitizeBloodOath caps huge cardId at 1e9
  const oath = SG.sanitizeBloodOath({
    cardId: 9e15,
    cardName: 'Test',
    streak: 1,
    requiredDays: 5,
    status: 'active',
    assignedMonday: '2026-10-05',
    lastCompletedDay: null
  });
  assert.equal(oath.cardId, 1000000000, 'bloodOath cardId capped at 1e9');
});

test('W20.2 c3-battle: fresh reserve keeps Phase 1 alive into Phase 2 for deployment', () => {
  const s = M.newState('2026-10-05');
  s.heroes[0].node = 5;
  s.ap[0] = 3;
  s.heroes[0].army = { t1: 4, t5: 6 }; // 1 weak regiment + 1 strong reserve regiment
  const bt = B.createBattle(s, 0, 7, null, []);
  const strongReg = bt.pRegs.slice().sort((a, b) => b.maxHp - a.maxHp)[0];
  assert.equal(B.setReserve(bt, strongReg.id), true, 'strong regiment placed in reserve');
  assert.ok(bt.reserve && bt.reserve.id === strongReg.id);

  // Weaken all front-line regiments so they definitely fall in Phase 1
  bt.pRegs.forEach((r) => { r.hp = 1; r.morale = 5; });
  assert.equal(B.startBattle(bt), true);

  const r1 = B.stepPhase(bt, 'shieldwall');
  assert.equal(r1.ok, true);
  assert.equal(r1.done, false, 'battle must NOT terminate at Phase 1 while fresh reserve awaits Phase 2 deployment');
  assert.equal(bt.phase, 2, 'battle advances to Phase 2');
  assert.ok(bt.reserve && bt.reserve.hp > 0 && !bt.reserve.routed, 'reserve stays intact');

  // Deploying reserve in Phase 2 succeeds
  const dep = B.deployReserve(bt, 1);
  assert.equal(dep.ok, true, 'reserve can deploy on center flank in Phase 2');
  assert.equal(bt.reserve, null);

  // Edge case: if player does NOT deploy reserve in Phase 2 and front line is empty, Phase 2 ends cleanly
  const bt2 = B.createBattle(s, 0, 7, null, []);
  const strong2 = bt2.pRegs.slice().sort((a, b) => b.maxHp - a.maxHp)[0];
  B.setReserve(bt2, strong2.id);
  bt2.pRegs.forEach((r) => { r.hp = 1; r.morale = 5; });
  B.startBattle(bt2);
  const p1 = B.stepPhase(bt2, 'shieldwall');
  assert.equal(p1.done, false);
  assert.equal(bt2.phase, 2);
  const p2 = B.stepPhase(bt2, 'hold');
  assert.equal(p2.done, true, 'Phase 2 with 0 active field regiments and undeployed reserve terminates cleanly');
});

test('W20.3 c3-runtime: openTrade toast uses M.tradePerRoute and mirror_broken passes weekday from D.WD_NAMES', () => {
  const toasts = [];
  const spiritCalls = [];
  const origWin = global.window;
  global.window = {
    NDAI: {
      triggerSpirit: (kind, payload) => spiritCalls.push({ kind, payload })
    }
  };
  try {
    const rt = R.create({
      getFlag: () => true,
      dayKey: () => '2026-10-05',
      sanitize: (x) => x,
      save: () => {},
      render: () => {},
      toast: (t, b) => toasts.push({ t, b }),
      cardsBySphere: () => [1, 1, 1, 1]
    });
    const st = rt.ensure();
    // Open road between town 0 (node 0) and town 1 (node 8) and set shattered biome (+2 trade gold)
    st.mp = 2;
    st.bio = 'shattered';
    st.res.g = 200;
    st.res['in'] = 20;
    st.own = '1'.repeat(D.NODES.length);
    const rate = M.tradePerRoute(st);
    assert.ok(rate > D.C.TRADE_GOLD_DAY, 'shattered biome increases tradePerRoute above base');
    const trRes = rt.act.openTrade(D.TRADE_ROUTES[0].id);
    assert.equal(trRes.ok, true);
    const tradeToast = toasts.find((x) => x.t.includes('Торговый путь'));
    assert.ok(tradeToast, 'openTrade emits toast');
    assert.ok(tradeToast.b.includes('+' + rate + ' 💰/д'), 'toast shows real tradePerRoute rate: ' + tradeToast.b);

    // Trigger mirror ambush break and verify weekday string is passed from D.WD_NAMES
    st.amb = { f: 0, wd: 3, brk: 0 }; // 3 => 'Ср'
    const dr = rt.onDeed({ kind: 'habit', stat: 'str', rank: 'B', cardId: 10 });
    assert.ok(dr && dr.mirrorBonus && dr.mirrorBonus.kind === 'ambush');
    const mb = spiritCalls.find((x) => x.kind === 'mirror_broken');
    assert.ok(mb, 'mirror_broken triggered');
    assert.equal(mb.payload.weekday, D.WD_NAMES[3], 'weekday resolved from D.WD_NAMES');
  } finally {
    global.window = origWin;
  }
});

test('W20.4 native-bridge: Android Back clicks #confirmNo, closes topmost modal, and widget passes cardHistory to sortCardsForNow', () => {
  const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  let confirmNoClicked = false;
  let topModalClosed = false;
  let bottomModalClosed = false;
  let capturedHist = null;

  const confirmOverlay = {
    classList: { contains: (c) => c === 'show', remove: () => { throw new Error('must click #confirmNo, not raw classList.remove'); } },
    querySelector: (sel) => sel.includes('#confirmNo') ? { click: () => { confirmNoClicked = true; } } : null
  };
  let showConfirm = true;
  const bottomModal = { querySelector: () => ({ click: () => { bottomModalClosed = true; } }) };
  const topModal = { querySelector: () => ({ click: () => { topModalClosed = true; } }) };

  const fakeDoc = {
    body: { dataset: { view: 'deck' } },
    getElementById: (id) => (id === 'confirmOverlay' && showConfirm) ? confirmOverlay : null,
    querySelector: () => null,
    querySelectorAll: (sel) => sel === '.modal-overlay.show' ? [bottomModal, topModal] : []
  };
  const sandbox = {
    document: fakeDoc,
    NDSmart: {
      isCardSparkedOnDay: NDSmart.isCardSparkedOnDay,
      sortCardsForNow: (cards, h, dk, fn, all, hist) => {
        capturedHist = hist;
        return NDSmart.sortCardsForNow(cards, h, dk, fn, all, hist);
      }
    },
    console,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Math,
    Promise,
    parseInt
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(nbSrc, sandbox);
  const NDNative = sandbox.NDNative;

  assert.equal(NDNative.handleBack(), true);
  assert.equal(confirmNoClicked, true, 'Android Back triggers #confirmNo to resolve dungeonConfirm cleanly');

  showConfirm = false;
  assert.equal(NDNative.handleBack(), true);
  assert.equal(topModalClosed, true, 'Android Back closes topmost modal');
  assert.equal(bottomModalClosed, false, 'Android Back does not close lower modal first');

  // Widget payload passes hero.cardHistory into sortCardsForNow
  const hist = { '2026-10-05': { 1: 'spark' } };
  const cards = [
    { id: 1, name: 'Sparked via hist', stat: 'str', meta: '⚔ 10 мин · утро' },
    { id: 2, name: 'Pending card', stat: 'int', meta: '🧠 10 мин · вечер' }
  ];
  const payload = NDNative.buildWidgetPayload(cards, { dayStreak: 3, cardHistory: hist }, null, '2026-10-05', () => '2026-10-05', null);
  assert.equal(capturedHist, hist, 'buildWidgetPayload passes hero.cardHistory to sortCardsForNow');
  assert.equal(payload.items[0].id, 2, 'pending card ranks before history-sparked card');
  assert.equal(payload.done, 1);
  assert.equal(payload.pending, 1);
});

test('W20.5 Blood Oath C3 protection across cold-start/dayEnd/trad + noMotion NeuroDeckPerf + v3.33.0 parity', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const c3UiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');
  const c3BatUiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/c3-battle-ui.js'), 'utf8');

  // Blood Oath protection captured BEFORE NDC3.dayEnd & raw __ndC3Raw fallback for cold start
  const idxProt = appSrc.indexOf('var _c3ProtYest =');
  const idxDayEnd = appSrc.indexOf('if (window.NDC3 && NDC3.enabled()) NDC3.dayEnd(todayKey);');
  const idxCheckOath = appSrc.indexOf('checkBloodOathDaily(_c3ProtYest);');
  assert.ok(idxProt > 0 && idxDayEnd > idxProt && idxCheckOath > idxDayEnd, '_c3ProtYest captured before NDC3.dayEnd and passed to checkBloodOathDaily');
  assert.ok(/if \(!card \|\| card\.trad\) \{ bloodOath = null; return; \}/.test(appSrc), 'checkBloodOathDaily clears oath without destroying Tradition card');

  // Behavioral check of extracted checkBloodOathDaily: cold-start rest, cold-start lazaret, preProtected (last-day lazaret / Sunday rest), and Tradition card
  const mOath = appSrc.match(/function checkBloodOathDaily\(preProtected\)\s*\{[\s\S]*?\n\}/);
  assert.ok(mOath, 'checkBloodOathDaily extracted');
  function runOathCheck(opts) {
    let failed = false;
    const nowMs = Date.parse('2026-10-12T10:00:00+03:00'); // Monday; yesterday = Sunday 2026-10-11
    const box = {
      window: { __ndC3Raw: opts.rawC3 || null },
      Date: Object.assign(function() { return new Date(nowMs); }, { now: () => nowMs }),
      getMSKDayKey: (ts) => new Date((ts || nowMs) + 3 * 3600000).toISOString().slice(0, 10),
      findCard: () => opts.card,
      bloodOath: { cardId: 1, status: 'active', assignedMonday: '2026-10-05', lastCompletedDay: '2026-10-10' },
      failBloodOath: () => { failed = true; },
      HERO: { cardHistory: {} }
    };
    vm.runInNewContext(mOath[0] + '\ncheckBloodOathDaily(' + (opts.preProtected ? 'true' : 'false') + ');', box);
    return { failed, oath: box.bloodOath };
  }
  const plainCard = { id: 1, name: 'Run', stat: 'str', lastCompletedAt: null };
  assert.equal(runOathCheck({ card: plainCard, rawC3: { rest: ['2026-10-11'], lz: { on: 0, left: 7 } } }).failed, false, 'cold-start rest day protects Blood Oath');
  assert.equal(runOathCheck({ card: plainCard, rawC3: { rest: [], lz: { on: 1, left: 1 } } }).failed, false, 'cold-start lazaret protects Blood Oath');
  assert.equal(runOathCheck({ card: plainCard, preProtected: true }).failed, false, 'preProtected flag protects Blood Oath after dayEnd wipes Sunday rest / last-day lazaret');
  assert.equal(runOathCheck({ card: plainCard }).failed, true, 'unprotected missed day still fails Blood Oath');
  const tradRes = runOathCheck({ card: { id: 1, name: 'Run', stat: 'str', trad: { s: '2026-10-10' } } });
  assert.equal(tradRes.failed, false, 'crowned Tradition card is NEVER destroyed by Blood Oath');
  assert.equal(tradRes.oath, null, 'oath on crowned Tradition is cleared cleanly');

  // 0-minute duration preserved, URL.revokeObjectURL in exportMetrics, MSK date in exportJson, trad guard in NDAI callbacks
  assert.ok(appSrc.includes("e.target.closest('button')"), 'card long-press ignores button taps');
  assert.ok(appSrc.includes('URL.revokeObjectURL(url);'), 'exportMetrics revokes object URL');
  assert.ok(appSrc.includes("a.download = 'neurodeck-export-' + getMSKDayKey() + '.json';"), 'exportJson uses MSK day key');
  assert.ok(appSrc.includes('Number.isFinite(_pDur1) ? _pDur1 : 15'), 'openEditCardAfterRankup preserves 0 min');
  assert.ok(appSrc.includes('Number.isFinite(_pDur2) ? _pDur2 : 15'), 'openEditCardDirect preserves 0 min');
  assert.ok(appSrc.includes('if (!card || card.trad || !proposal) return false;'), 'NDAI applyReforge rejects Traditions');

  // noMotion uses NeuroDeckPerf in both C3 UI modules + hireGold passes town index t
  assert.ok(c3UiSrc.includes('window.NeuroDeckPerf || window.NDPerf'), 'campaign3.js noMotion checks NeuroDeckPerf');
  assert.ok(c3BatUiSrc.includes('window.NeuroDeckPerf || window.NDPerf'), 'c3-battle-ui.js noMotion checks NeuroDeckPerf');
  assert.ok(c3UiSrc.includes('M.hireGold(s, id, 1, t)'), 'slotPopoverHtml passes town index t to M.hireGold');

  // Version consistency 3.33.0
  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const verNum = (v) => v.split('.').reduce((a, n) => a * 1000 + Number(n), 0);
  assert.ok(verNum(tauriConf.version) >= verNum('3.33.0'), 'tauri.conf.json >= 3.33.0');
  const cargoM = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);
  assert.ok(cargoM && verNum(cargoM[1]) >= verNum('3.33.0'), 'Cargo.toml >= 3.33.0');
  const nbM = nbSrc.match(/var cur = liveCur \|\| '([^']+)'/);
  assert.ok(nbM && verNum(nbM[1]) >= verNum('3.33.0'), 'native-bridge.js fallback >= 3.33.0');
});
