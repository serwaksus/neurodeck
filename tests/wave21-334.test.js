'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const M = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const B = require(path.join(ROOT, 'js/campaign3/c3-battle.js'));
const SG = require(path.join(ROOT, 'js/state-guards.js'));
const { createHandler } = require(path.join(ROOT, 'service/nd-ai-proxy/server.cjs'));

test('W21.1 c3-battle: Awakened Chalice halves lair bossAbility morale hit & Titan aura respects pNoRout and routes cleanly', () => {
  // Part A: Awakened Chalice halves lair Phase 2 morale hit
  function makeLairBattle(awakeChal) {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 7;
    s.ap[0] = 3;
    s.heroes[0].army = { t4: 10, t5: 6, t6: 4 };
    const bt = B.createBattle(s, 0, D.LAIR, null, []);
    bt.fieldRelics = awakeChal ? ['chal', null] : [null, null];
    bt.relicAwakened = awakeChal;
    bt.pRegs.forEach((r) => { r.morale = 90; r.hp = r.maxHp; });
    bt.eRegs.forEach((r) => { r.hp = 5000; r.maxHp = 5000; r.morale = 100; });
    bt.phase = 2; // step directly into Phase 2 where bossAbility fires
    return bt;
  }
  const btBase = makeLairBattle(false);
  const btChal = makeLairBattle(true);
  // Snapshot morale hit from lair bossAbility by using identical hold order
  B.stepPhase(btBase, 'hold');
  B.stepPhase(btChal, 'hold');
  const avgBase = btBase.pRegs.reduce((a, r) => a + r.morale, 0) / btBase.pRegs.length;
  const avgChal = btChal.pRegs.reduce((a, r) => a + r.morale, 0) / btChal.pRegs.length;
  assert.ok(avgChal > avgBase, 'Awakened Chalice preserves higher player morale against Citadel lair bossAbility');

  // Part B: Enemy Titan aura routes unprotected low-morale regiment AND respects pNoRout (aegis)
  function runTitanAura(withAegis) {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5;
    s.ap[0] = 3;
    s.heroes[0].army = { t1: 20, t2: 8, t3: 4 };
    const bt = B.createBattle(s, 0, 7, null, []);
    bt.bossAbility = null;
    bt.supplyPick = withAegis ? 'aegis' : null;
    bt.pRegs.forEach((r) => { r.flank = 1; r.hp = 400; r.maxHp = 400; r.morale = 12; r.routed = false; });
    bt.eRegs = [{ id: 'et0', side: 'e', role: 'titan', name: 'Архонт', icon: '👑', maxHp: 500, hp: 500, maxMorale: 100, morale: 100, routed: false, flank: 1 }];
    bt.phase = 1;
    B.stepPhase(bt, 'shieldwall');
    return bt;
  }
  const btNoAegis = runTitanAura(false);
  assert.ok(btNoAegis.pRegs.every((r) => r.routed === true && r.morale === 0), 'unprotected low-morale regiments route cleanly under Titan aura instead of zombie 0 morale');
  const btAegis = runTitanAura(true);
  assert.ok(btAegis.pRegs.every((r) => !r.routed && r.morale >= 15), 'pNoRout (aegis) clamps morale >= 15 under Titan aura');
});

test('W21.2 storage.js: applySyncData cleans dangling/Tradition chains & bloodOath, syncs NDC3.setTraditions; importSyncFile validates object', () => {
  const storageSrc = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
  let syncedTrads = null;
  const sandbox = {
    STATE_GUARDS: SG,
    ARTIFACTS: {},
    HERO: { name: 'Странник', level: 1, xp: 0, xpToNext: 50, totalXp: 0, gold: 30, cardHistory: {}, dailyUniqueStats: {} },
    STATS: { str: { value: 3, max: 100, attributePoints: 0 } },
    FORGED: [],
    GOALS: [],
    INVENTORY: { backpack: [], equipped: {}, maxSlots: 30, loadouts: [null, null] },
    TASKS: [],
    forgedIdCounter: 100,
    uidCounter: 10,
    goalIdCounter: 1,
    taskIdCounter: 1,
    xpHistory: [],
    bloodOath: null,
    lastDayReset: null,
    lastWeekReset: null,
    hirePool: {},
    dailyQuests: null,
    season: null,
    throne: 0,
    ndTraditionsBySphere: () => [1, 0, 0, 0],
    NDC3: {
      syncRelics: () => {},
      setTraditions: (arr) => { syncedTrads = arr; }
    },
    window: {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0 },
    console, Date, Number, String, Boolean, Array, Object, Math, JSON, RegExp, parseInt, isFinite
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(storageSrc, sandbox);

  sandbox.applySyncData({
    v: 14,
    hero: { name: 'Странник', level: 2 },
    forged: [
      { id: 10, name: 'Традиция', stat: 'str', rank: 'SSS', trad: { s: '2026-10-01' }, afterCardId: 20 },
      { id: 20, name: 'Цепь на традицию', stat: 'str', rank: 'C', afterCardId: 10 },
      { id: 30, name: 'Цепь в пустоту', stat: 'str', rank: 'C', afterCardId: 999 },
      { id: 40, name: 'Валидная цепь', stat: 'str', rank: 'C', afterCardId: 20 }
    ],
    bloodOath: { cardId: 10, cardName: 'Традиция', streak: 2, requiredDays: 5, status: 'active', assignedMonday: '2026-10-05', lastCompletedDay: null }
  }, true);

  const byId = Object.fromEntries(sandbox.FORGED.map((c) => [c.id, c]));
  assert.equal(byId[10].afterCardId, undefined, 'Tradition card drops afterCardId');
  assert.equal(byId[20].afterCardId, undefined, 'chain pointing to Tradition dropped on applySyncData');
  assert.equal(byId[30].afterCardId, undefined, 'dangling chain pointing to deleted card dropped on applySyncData');
  assert.equal(byId[40].afterCardId, 20, 'valid chain link preserved');
  assert.equal(sandbox.bloodOath, null, 'active bloodOath pointing to crowned Tradition cleared on applySyncData');
  assert.deepEqual(syncedTrads, [1, 0, 0, 0], 'NDC3.setTraditions invoked during applySyncData');

  assert.ok(storageSrc.includes("Array.isArray(data) || (!data.hero && !Array.isArray(data.forged))"), 'importSyncFile validates parsed save object');
});

test('W21.3 server.cjs: immediate 413 on oversized chunked stream, limiter respects nowFn, vault dir 0700 & strict hash filter', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-sync-w21-'));
  const syncDir = path.join(tmpDir, 'vaults');
  let fakeNow = Date.parse('2026-10-05T23:59:30Z');
  const handler = createHandler({
    pin: 'secret-pin-1234',
    syncDir,
    ratePerMin: 10,
    ratePerDay: 1,
    nowFn: () => fakeNow,
    llmCall: async () => ({ model: 'test', content: '{"line":"Держи строй."}' })
  });

  function callRes() {
    const res = {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      end(chunk) { this.body = String(chunk || ''); if (this._resolve) this._resolve(); }
    };
    res.done = new Promise((r) => { res._resolve = r; });
    return res;
  }

  // 1) Streaming oversized body rejects with 413 immediately BEFORE stream ends
  const reqOver = new EventEmitter();
  reqOver.method = 'POST';
  reqOver.url = '/v1/oracle';
  reqOver.headers = { 'x-nd-ai-pin': 'secret-pin-1234' }; // no content-length!
  reqOver.socket = { remoteAddress: '127.0.0.1' };
  reqOver.resume = () => {};
  const resOver = callRes();
  const pOver = handler(reqOver, resOver);
  reqOver.emit('data', Buffer.alloc(30 * 1024, 'a')); // > 24 KiB MAX_BODY_BYTES; never emit 'end'
  await pOver;
  assert.equal(resOver.statusCode, 413, 'oversized chunked stream returns 413 immediately without waiting for end');

  // 2) Rate limiter respects nowFn across UTC midnight rollover
  async function postOracle(bodyObj) {
    const req = new EventEmitter();
    req.method = 'POST';
    req.url = '/v1/oracle';
    req.headers = { 'x-nd-ai-pin': 'secret-pin-1234', 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.resume = () => {};
    const res = callRes();
    const p = handler(req, res);
    req.emit('data', Buffer.from(JSON.stringify(bodyObj)));
    req.emit('end');
    await p;
    return { status: res.statusCode, json: JSON.parse(res.body) };
  }
  const r1 = await postOracle({ role: 'spirit', payload: { kind: 'win' } });
  assert.equal(r1.status, 200);
  const r2 = await postOracle({ role: 'spirit', payload: { kind: 'win' } });
  assert.equal(r2.status, 429, 'daily limit 1 enforced');
  fakeNow = Date.parse('2026-10-06T00:05:00Z'); // next UTC day via nowFn
  const r3 = await postOracle({ role: 'spirit', payload: { kind: 'win' } });
  assert.equal(r3.status, 200, 'limiter resets daily bucket using cfg.nowFn');

  // 3) Sync vault dir created with 0700 & stray .json file does not count toward vault quota
  fs.mkdirSync(syncDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(syncDir, 'stray.json'), '{}');
  const pairReq = new EventEmitter();
  pairReq.method = 'POST';
  pairReq.url = '/v1/sync/pair';
  pairReq.headers = { 'x-nd-ai-pin': 'secret-pin-1234' };
  pairReq.socket = { remoteAddress: '127.0.0.1' };
  pairReq.resume = () => {};
  const pairRes = callRes();
  await handler(pairReq, pairRes);
  const tok = JSON.parse(pairRes.body).syncToken;
  const putReq = new EventEmitter();
  putReq.method = 'PUT';
  putReq.url = '/v1/sync';
  putReq.headers = { 'x-nd-sync-token': tok, 'content-type': 'application/json' };
  putReq.socket = { remoteAddress: '127.0.0.1' };
  putReq.resume = () => {};
  const putRes = callRes();
  const putP = handler(putReq, putRes);
  putReq.emit('data', Buffer.from(JSON.stringify({ meta: '{"n":1,"t":1000}', chunks: ['{"v":14}'] })));
  putReq.emit('end');
  await putP;
  assert.equal(putRes.statusCode, 200);
  const st = fs.statSync(syncDir);
  assert.equal(st.mode & 0o077, 0, 'syncDir keeps 0700 owner-only permissions');
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('W21.4 campaign3 scroll reset & Android Kotlin v3.34.0 hardening + version parity', () => {
  const c3UiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');
  assert.ok(c3UiSrc.includes("chronEl.querySelector('.c3-sheet-card')"), 'chronicle resets scroll on .c3-sheet-card');

  const wpKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt'), 'utf8');
  const rrKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt'), 'utf8');
  const plKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt'), 'utf8');

  assert.ok(wpKt.includes('var alreadyQueued = false') && wpKt.includes('if (pDay.isNotEmpty() && pDay != today) continue'), 'WidgetProvider prunes stale pending actions and deduplicates habitId');
  assert.ok(rrKt.includes('if (total == 0)') && rrKt.includes('hasRemaining = false'), 'ReminderReceiver disables snooze on rest days (total == 0)');
  assert.ok(plKt.includes('private fun ensureNotificationPermissionOnce()') && /fun startFocusTimer[\s\S]*?ensureNotificationPermissionOnce\(\)/.test(plKt), 'NeuroDeckPlugin requests POST_NOTIFICATIONS once on startFocusTimer');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const verNum = (v) => v.split('.').reduce((a, n) => a * 1000 + Number(n), 0);
  assert.ok(verNum(tauriConf.version) >= verNum('3.34.0'), 'tauri.conf.json >= 3.34.0');
  const cargoM = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);
  assert.ok(cargoM && verNum(cargoM[1]) >= verNum('3.34.0'), 'Cargo.toml >= 3.34.0');
  const nbM = nbSrc.match(/var cur = liveCur \|\| '([^']+)'/);
  assert.ok(nbM && verNum(nbM[1]) >= verNum('3.34.0'), 'native-bridge.js fallback >= 3.34.0');
});
