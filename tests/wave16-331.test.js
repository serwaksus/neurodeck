'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const SG = require('../js/state-guards.js');
const SCHED = require('../js/schedule.js');
const NDMerge = require('../js/sync-merge.js');
const C3Battle = require('../js/campaign3/c3-battle.js');
const C3Data = require('../js/campaign3/c3-data.js');
const C3Model = require('../js/campaign3/c3-model.js');
const { createHandler } = require('../service/nd-ai-proxy/server.cjs');

test('W16.1: sanitizeGoal preserves gold & guards null/boolean timestamps across Card/Hero/Goal', () => {
  const g = SG.sanitizeGoal({
    id: 3, type: 'medium', name: 'Прочитать книгу', gold: 120, xp: 80,
    deadline: null, createdAt: null, lastStepAt: null
  }, 1);
  assert.equal(g.gold, 120, 'goal.gold must survive sanitizeGoal');
  assert.equal(g.deadline, null, 'null deadline stays null');
  assert.equal(g.lastStepAt, null, 'null lastStepAt must NOT coerce to 0');
  assert.ok(g.createdAt > 1700000000000, 'null createdAt falls back to Date.now(), not 0');

  const gBool = SG.sanitizeGoal({ id: 4, gold: -50, deadline: true, createdAt: false, lastStepAt: '' }, 1);
  assert.equal(gBool.gold, 0, 'negative gold clamped to 0');
  assert.equal(gBool.deadline, null, 'boolean true deadline rejected');
  assert.equal(gBool.lastStepAt, null, 'empty string lastStepAt stays null');

  const card = SG.sanitizeCard({ id: 9, name: 'Бег', firstCompletedAt: null, lastCompletedAt: '' }, 1);
  assert.equal(card.firstCompletedAt, null, 'unstarted card firstCompletedAt must stay null, not 0');
  assert.equal(card.lastCompletedAt, null, 'unstarted card lastCompletedAt must stay null, not 0');

  const cardBool = SG.sanitizeCard({ id: 10, name: 'Чтение', firstCompletedAt: false, lastCompletedAt: true }, 1);
  assert.equal(cardBool.firstCompletedAt, null);
  assert.equal(cardBool.lastCompletedAt, null);

  const hero = SG.sanitizeHero({ name: 'Герой', lastSessionAt: null });
  assert.ok(hero.lastSessionAt > 1700000000000, 'null hero.lastSessionAt must NOT coerce to 0');

  // Inverted cardHistory schema sorts date keys before slicing last 120
  const inv = {};
  for (let i = 1; i <= 130; i++) {
    const day = '2026-' + String(Math.floor((i - 1) / 28) + 1).padStart(2, '0') + '-' + String(((i - 1) % 28) + 1).padStart(2, '0');
    inv[day] = true;
  }
  const scrambled = {};
  Object.keys(inv).reverse().forEach((k) => { scrambled[k] = true; });
  const sh = SG.sanitizeHero({ cardHistory: { '1': scrambled } });
  const kept = Object.keys(sh.cardHistory['1']);
  assert.equal(kept.length, 120);
  assert.ok(kept.includes('2026-05-18'), 'newest date survives inverted-schema slice');
  assert.ok(!kept.includes('2026-01-01'), 'oldest dates pruned first');
});

test('W16.2: schedule & sync-merge never count skip/miss cardHistory entries as completed or grant free AP', () => {
  const card = { id: 1, name: 'Спорт', stat: 'str', schedule: { type: 'weekly', target: 3 } };
  const hist = {
    '2026-12-14': { 1: 'skip' },
    '2026-12-15': { 1: 'miss' },
    '2026-12-16': { 1: 'spark' },
    '2026-12-17': { 1: 'done' }
  };
  assert.equal(SCHED.isDoneOnDay(card, '2026-12-14', hist), false, 'skip is not done');
  assert.equal(SCHED.isDoneOnDay(card, '2026-12-15', hist), false, 'miss is not done');
  assert.equal(SCHED.isDoneOnDay(card, '2026-12-16', hist), false, 'spark is not full done');
  assert.equal(SCHED.isDoneOnDay(card, '2026-12-17', hist), true, 'done counts as done');
  assert.deepEqual(SCHED.weekDoneDays(card, '2026-12-17', hist), [4], 'only Thursday done counts');

  const bal = SCHED.sphereBalance([card], hist, ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']);
  assert.equal(bal.spheres.body.done, 1, 'sphereBalance ignores skip/miss/spark');

  // Cross-device midnight-boundary merge: remote has only 'skip'/'miss' on c3Day -> 0 extra AP!
  const c3Base = { v: 1, mp: 1, wk: 0, day: '2026-12-16', ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], apWeek: [1, 0, 0, 0], dc: [1, 0, 0, 0], deedsToday: 1, own: '1'.repeat(33) };
  const local = {
    v: 14, savedAt: 1797500000000,
    hero: { level: 2, xp: 10, lastActiveDay: '2026-12-17', cardHistory: { '2026-12-16': {} } },
    forged: [{ id: 1, name: 'Спорт', stat: 'str', streak: 1, totalCompletions: 1, lastCompletedAt: null }],
    c3: c3Base
  };
  const remote = {
    v: 14, savedAt: 1797490000000,
    hero: { level: 2, xp: 10, lastActiveDay: '2026-12-16', cardHistory: { '2026-12-16': { 1: 'skip' } } },
    forged: [{ id: 1, name: 'Спорт', stat: 'str', streak: 1, totalCompletions: 1, lastCompletedAt: null }],
    c3: Object.assign({}, c3Base, { deedsToday: 0 })
  };
  const mg = NDMerge.mergeSaves(local, remote);
  assert.equal(mg.ok, true);
  assert.equal(mg.merged.c3.ap[0], 1, 'skip in remote cardHistory must NOT grant free C3 AP');
});

test('W16.3: c3-battle.setTactic rejects ghost/convoy; c3-battle-ui forge-repair & c3-loader domReady', () => {
  const s = C3Model.newState('2026-12-17', 1);
  s.gh = { mp: 1, pow: 40, army: { t1: 10 } };
  const ghostBt = C3Battle.createBattle(s, 0, s.heroes[0].node, null, [], { mode: 'ghost' });
  assert.equal(C3Battle.setTactic(ghostBt, { kind: 'rush', p: 0.2 }, s), false, 'setTactic rejected in ghost mode');
  assert.equal(ghostBt.tactic, null);

  const battleUiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/c3-battle-ui.js'), 'utf8');
  const repairBlock = battleUiSrc.slice(battleUiSrc.indexOf("act === 'forge-repair'"), battleUiSrc.indexOf("act === 'stay'"));
  assert.ok(repairBlock.indexOf('var facName =') < repairBlock.indexOf('close();'), 'facName saved before close() nulls bt');
  const afterClose = repairBlock.slice(repairBlock.indexOf('close();'));
  assert.ok(!afterClose.includes('bt.'), 'no null-deref on bt after close()');
  assert.ok(battleUiSrc.includes('M.isHeroCaptive && M.isHeroCaptive(s, h)'), 'openGhost checks hero captivity');

  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/campaign3/c3-loader.js'), 'utf8');
  assert.ok(loaderSrc.includes("document.readyState !== 'loading'"), 'c3-loader checks !== loading so interactive state never stalls boot');
});

test('W16.4: VPS sync server returns bytes on GET /v1/sync and rejects empty chunks PUT; client guards token change & bad chunk count', async () => {
  const h = createHandler({ pin: 'wave16-secret-pin', syncDir: '' });
  const srv = http.createServer(h);
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const port = srv.address().port;
  const req = (method, p, headers, body) => new Promise((resolve, reject) => {
    const r = http.request({ hostname: '127.0.0.1', port, path: p, method, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}) }, (res) => {
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(buf || '{}') }));
    });
    r.on('error', reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
  try {
    const pair = await req('POST', '/v1/sync/pair', { 'X-ND-AI-Pin': 'wave16-secret-pin' }, {});
    const tok = pair.json.syncToken;
    const emptyGet = await req('GET', '/v1/sync', { 'X-ND-Sync-Token': tok });
    assert.equal(emptyGet.json.bytes, 0);

    const badPut = await req('PUT', '/v1/sync', { 'X-ND-Sync-Token': tok }, { meta: '{"n":0}', chunks: [] });
    assert.equal(badPut.status, 400, 'PUT /v1/sync must reject empty chunks array');

    const metaStr = '{"n":1,"t":1,"p":"nd_"}';
    const chunkStr = '{"hello":"мир"}';
    const okPut = await req('PUT', '/v1/sync', { 'X-ND-Sync-Token': tok }, { meta: metaStr, chunks: [chunkStr] });
    assert.equal(okPut.status, 200);
    const expectedBytes = Buffer.byteLength(metaStr, 'utf8') + Buffer.byteLength(chunkStr, 'utf8');
    assert.equal(okPut.json.bytes, expectedBytes);

    const okGet = await req('GET', '/v1/sync', { 'X-ND-Sync-Token': tok });
    assert.equal(okGet.status, 200);
    assert.equal(okGet.json.bytes, expectedBytes, 'GET /v1/sync returns exact UTF-8 byte length');
  } finally {
    await new Promise((res) => srv.close(res));
  }

  // Client-side guards in vps-sync.js
  const vpsSrc = fs.readFileSync(path.join(ROOT, 'js/vps-sync.js'), 'utf8');
  assert.ok(vpsSrc.includes("if (getToken() !== reqTokG) throw new Error('token_changed')"));
  assert.ok(vpsSrc.includes("if (!Number.isInteger(n) || n < 1 || n > 200)"));
});

test('W16.5: ai-oracle DM choice persists cache before saveGameState, forge race guard & beacon wkDeeds ignores skip/miss', () => {
  const aiSrc = fs.readFileSync(path.join(ROOT, 'js/ai-oracle.js'), 'utf8');
  const chooseBlock = aiSrc.slice(aiSrc.indexOf('function chooseDmOption'), aiSrc.indexOf('// --- Настройки подключения'));
  assert.ok(chooseBlock.indexOf('saveCache(cache);') < chooseBlock.indexOf('syncDmTrustToModel('), 'chooseDmOption saves cache before syncDmTrustToModel triggers saveGameState');
  assert.ok(chooseBlock.indexOf('recordDmFact(') < chooseBlock.indexOf('syncDmTrustToModel('), 'chooseDmOption records fact before syncDmTrustToModel');
  assert.ok(aiSrc.includes('if (forgeState !== curForge) return;'), 'sendForgeTurn guards against stale card modal race');
  assert.match(aiSrc, /if \(st === true \|\| (?:st === 1 \|\| )?st === 'done' \|\| st === 'spark'\) wkDeeds\+\+/, 'beacon wkDeeds excludes skip/miss');
});
