'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const NDMerge = require(path.join(ROOT, 'js/sync-merge.js'));
const aiOracleSrc = fs.readFileSync(path.join(ROOT, 'js/ai-oracle.js'), 'utf8');
const dmLoreJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/c3-dm-lore.v1.json'), 'utf8'));

function baseSave(ts, overrides) {
  const day = '2026-12-17';
  const s = {
    v: 14,
    savedAt: ts,
    gen: 1,
    hero: {
      level: 5,
      xp: 100,
      totalXp: 500,
      gold: 50,
      dayStreak: 4,
      bestStreak: 7,
      lastActiveDay: day,
      cardHistory: {}
    },
    forged: [
      { id: 101, name: 'Бег', stat: 'str', rank: 'B', streak: 3, lastCompletedAt: null },
      { id: 102, name: 'Чтение', stat: 'int', rank: 'B', streak: 2, lastCompletedAt: null }
    ],
    tasks: [],
    goals: [],
    c3: {
      v: 7,
      mp: 1,
      wk: 2,
      day,
      own: '1'.repeat(1) + '0'.repeat(32),
      ap: [10, 2, 1, 1],
      apDay: [1, 0, 0, 0],
      apWeek: [5, 2, 1, 1],
      dc: [1, 0, 0, 0],
      deedsToday: 1,
      bc: 2,
      done: false,
      heroes: [{ xp: 20 }, { xp: 10 }, { xp: 5 }, { xp: 5 }]
    }
  };
  return Object.assign(s, overrides || {});
}

test('W40.1 sync-merge: C3 extra AP preserves carryover above 6 (caps at 20) & skips when c3.done', () => {
  const t1 = Date.UTC(2026, 11, 17, 10, 0, 0); // 13:00 MSK
  const t2 = Date.UTC(2026, 11, 17, 11, 0, 0); // 14:00 MSK

  // Local has higher C3 progress AND carryover ap[0] = 10, apDay[0] = 1
  const local = baseSave(t2);
  local.c3.bc = 5;
  local.c3.ap = [10, 2, 1, 1];
  local.c3.apDay = [1, 0, 0, 0];

  // Remote completed extra STR card (id 101) today
  const remote = baseSave(t1);
  remote.c3.bc = 2;
  remote.forged[0].lastCompletedAt = t1;
  remote.hero.cardHistory['2026-12-17'] = { '101': true };

  const res = NDMerge.mergeSaves(local, remote);
  assert.equal(res.ok, true);
  assert.equal(res.merged.c3.ap[0], 11, 'Carryover AP 10 + 1 must become 11 (NOT clamped down to 6)');
  assert.equal(res.merged.c3.apDay[0], 2);

  // Also test cap at 20
  local.c3.ap[0] = 20;
  const resCap = NDMerge.mergeSaves(local, remote);
  assert.equal(resCap.ok, true);
  assert.equal(resCap.merged.c3.ap[0], 20, 'AP caps cleanly at sanitizeC3 ceiling 20');

  // Finished map (done: true) must NOT receive extra AP or dc/deedsToday mutations
  const doneLocal = baseSave(t2);
  doneLocal.c3.bc = 8;
  doneLocal.c3.done = true;
  doneLocal.c3.ap = [4, 2, 1, 1];
  doneLocal.c3.dc = [1, 0, 0, 0];
  doneLocal.c3.deedsToday = 1;
  const resDone = NDMerge.mergeSaves(doneLocal, remote);
  assert.equal(resDone.ok, true);
  assert.equal(resDone.merged.c3.ap[0], 4, 'Completed C3 map must not get extra AP');
  assert.equal(resDone.merged.c3.dc[0], 1, 'Completed C3 map must not mutate dc');
  assert.equal(resDone.merged.c3.deedsToday, 1, 'Completed C3 map must not mutate deedsToday');
});

test('W40.2 sync-merge: living Blood Oath rescues stale offline failed, while explicit same-day fail stays failed', () => {
  const tOlder = Date.UTC(2026, 11, 17, 8, 0, 0);
  const tNewer = Date.UTC(2026, 11, 17, 9, 0, 0);

  // Scenario A: Device A (older ts) completed oath yesterday -> active, streak 3, lastCompletedDay 2026-12-16
  // Device B (newer ts) rolled over offline without yesterday -> failed, streak 2, lastCompletedDay 2026-12-15
  const devA = baseSave(tOlder, {
    bloodOath: { cardId: 101, cardName: 'Бег', assignedMonday: '2026-12-14', status: 'active', streak: 3, requiredDays: 5, lastCompletedDay: '2026-12-16' }
  });
  const devB = baseSave(tNewer, {
    bloodOath: { cardId: 101, cardName: 'Бег', assignedMonday: '2026-12-14', status: 'failed', streak: 2, requiredDays: 5, lastCompletedDay: '2026-12-15' }
  });
  const rescued = NDMerge.mergeSaves(devB, devA);
  assert.equal(rescued.ok, true);
  assert.equal(rescued.merged.bloodOath.status, 'active', 'Newer completion on active side rescues stale offline failed oath');
  assert.equal(rescued.merged.bloodOath.streak, 3);
  assert.equal(rescued.merged.bloodOath.lastCompletedDay, '2026-12-16');

  // Scenario B: Both devices had same yesterday completion (streak 3, 2026-12-16), then user explicitly failed on newer Device B today
  const devA2 = baseSave(tOlder, {
    bloodOath: { cardId: 101, cardName: 'Бег', assignedMonday: '2026-12-14', status: 'active', streak: 3, requiredDays: 5, lastCompletedDay: '2026-12-16' }
  });
  const devB2 = baseSave(tNewer, {
    bloodOath: { cardId: 101, cardName: 'Бег', assignedMonday: '2026-12-14', status: 'failed', streak: 3, requiredDays: 5, lastCompletedDay: '2026-12-16' }
  });
  const explicitFail = NDMerge.mergeSaves(devB2, devA2);
  assert.equal(explicitFail.ok, true);
  assert.equal(explicitFail.merged.bloodOath.status, 'failed', 'Explicit fail with equal streak/day must remain failed');
});

test('W40.3 sync-merge: HERO.bosses preserves undefeated activeNum from other device & validDayKey rejects corrupt date strings', () => {
  const t1 = Date.UTC(2026, 11, 17, 10, 0, 0);
  const t2 = Date.UTC(2026, 11, 17, 11, 0, 0);

  // Case 1: newer has activeNum=null (or defeated boss 1), older has undefeated boss 2 at phase 2
  const older = baseSave(t1);
  older.hero.bosses = { defeated: [1], introSeen: [1, 2], rewardChoice: { '1': 'artifact' }, activeNum: 2, phase: 2, closedDay: 'zzz-corrupt', closedCount: 99, pendingReward: null };
  older.dailyQuests = { day: 'zzz-not-a-date', quests: [{ id: 'bad' }], done: { bad: true }, progress: { cards: 9 } };
  older.hero.lastActiveDay = 'zzz-bad';

  const newer = baseSave(t2);
  newer.hero.bosses = { defeated: [], introSeen: [1], rewardChoice: {}, activeNum: 1, phase: 1, closedDay: '2026-12-17', closedCount: 1, pendingReward: null };
  newer.dailyQuests = { day: '2026-12-17', quests: [{ id: 'q1' }], done: { q1: true }, progress: { cards: 2 } };
  newer.hero.lastActiveDay = '2026-12-17';

  const res = NDMerge.mergeSaves(newer, older);
  assert.equal(res.ok, true);
  assert.deepEqual(res.merged.hero.bosses.defeated, [1]);
  assert.equal(res.merged.hero.bosses.activeNum, 2, 'Adopted undefeated activeNum=2 from older after boss 1 was cleared as defeated');
  assert.equal(res.merged.hero.bosses.phase, 2, 'Preserved phase=2 for adopted activeNum=2');
  assert.equal(res.merged.hero.bosses.closedDay, '2026-12-17', 'Corrupt closedDay string cannot beat valid YYYY-MM-DD');
  assert.equal(res.merged.dailyQuests.day, '2026-12-17', 'Corrupt dailyQuests.day string cannot overwrite valid YYYY-MM-DD');
  assert.equal(res.merged.hero.lastActiveDay, '2026-12-17', 'Corrupt lastActiveDay string cannot overwrite valid YYYY-MM-DD');
});

test('W40.4 ai-oracle: renderForgeModal escapes pr.duration & requestDmScene/sendDmReply ignore stale responses after map switch', async () => {
  assert.ok(aiOracleSrc.includes("esc(pr.duration)"), 'renderForgeModal must escape pr.duration');
  assert.ok(!aiOracleSrc.includes("' + pr.duration + '"), 'renderForgeModal must not interpolate raw pr.duration');

  const store = {
    nd_ai_cfg_v1: JSON.stringify({ url: 'https://mail.finance-uchet.ru/nd-ai', pin: 'test-pin', enabled: true, roles: { advisor: true, commander: true, forge: true, spirit: true } })
  };
  const localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };

  let dmResolve, replyResolve, onDmFetch, onReplyFetch;
  const dmStarted = new Promise((r) => { onDmFetch = r; });
  const replyStarted = new Promise((r) => { onReplyFetch = r; });
  let curState = { mp: 1, wk: 0, day: '2026-12-17', done: false, res: { g: 50, in: 5 }, fac: [{ dead: 0, sh: [0] }, { dead: 0, sh: [0] }, { dead: 0, sh: [0] }, { dead: 0, sh: [0] }] };
  let trustCalls = [];

  const ctx = {
    localStorage,
    fetch: (url, opts) => {
      const body = JSON.parse(opts.body);
      if (body.role === 'dm') {
        return new Promise((res) => {
          dmResolve = () => res({ ok: true, status: 200, json: async () => ({ data: { title: 'Stale Map 1', narration: 'Old map narration', voices: [], memoryLine: 'Stale mem' }, model: 'test' }) });
          onDmFetch();
        });
      }
      if (body.role === 'dm_reply') {
        return new Promise((res) => {
          replyResolve = () => res({ ok: true, status: 200, json: async () => ({ data: { voices: [{ h: 0, text: 'Stale voice' }], trustDelta: { 0: 2 }, memoryLine: 'Stale reply mem' } }) });
          onReplyFetch();
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    },
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Error,
    Promise,
    JSON,
    Math,
    parseInt,
    isFinite,
    NDC3: { getState: () => curState },
    NeuroDeckC3Model: {
      lairsLeft: () => 5,
      citadelReady: () => false,
      adjustHeroTrust: (s, d) => { trustCalls.push({ mp: s.mp, delta: d }); }
    },
    NeuroDeckC3Data: { FACTIONS: [{ name: 'Лень' }, { name: 'Рассеянность' }, { name: 'Уныние' }, { name: 'Отчуждение' }] }
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(aiOracleSrc, ctx);
  const ndai = ctx.NDAI;
  ndai.setDmLore(dmLoreJson);

  // Start requestDmScene on Map 1
  const pScene = ndai.requestDmScene(curState, true);
  await dmStarted;
  // Also start sendDmReply on Map 1
  const pReply = ndai.sendDmReply('Держим строй!');
  await replyStarted;

  // Player advances to Map 2 before either AI response arrives
  curState = Object.assign({}, curState, { mp: 2 });
  ndai.resolveDmScene(curState); // triggers syncDmMap -> cache.dm.map = 2

  // Now stale Map 1 responses resolve
  dmResolve();
  replyResolve();
  const rScene = await pScene;
  const rReply = await pReply;

  assert.equal(rScene, null, 'Stale Map 1 dm scene response must be discarded on Map 2');
  assert.equal(rReply, null, 'Stale Map 1 dm_reply response must be discarded on Map 2');
  const dmMem = ndai.getDmMemory();
  assert.equal(dmMem.map, 2);
  assert.equal(Object.keys(dmMem.scenes || {}).length, 0, 'Map 2 scenes must not be polluted by Map 1 response');
  assert.equal(Object.keys(dmMem.replies || {}).length, 0, 'Map 2 replies must not be polluted by Map 1 response');
  assert.equal(trustCalls.length, 0, 'Stale Map 1 trustDelta must not be applied to Map 2 state');
});

test('W40.5 Version v3.53.0 & SW pin >= 247 contracts', () => {
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const nb = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const cmp = (a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
  const nbVer = (nb.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
  assert.ok(cmp(cargoVer, '3.53.0') >= 0, `Cargo.toml version ${cargoVer} >= 3.53.0`);
  assert.equal(tauri.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
  assert.equal(nbVer, cargoVer, 'native-bridge.js matches Cargo.toml');

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 247, `sw.js pin ${swPin} >= 247`);
  assert.equal(htmlPin, swPin, 'index.html pin matches sw.js');
});
