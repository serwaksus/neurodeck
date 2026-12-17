'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Server = require('../service/nd-ai-proxy/server.cjs');
const C3Runtime = require('../js/campaign3/c3-runtime.js');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const Sched = require('../js/schedule.js');

test('W31.1 server.cjs: extractJsonObject scans past non-JSON braces/unclosed braces & resists brace-flood DoS', () => {
  const fromProse = Server.extractJsonObject('Заметка {черновик: без кавычек} — итоговый JSON: {"verdict":"Держи строй","habitAction":"Бег","mapMove":"Атакуй"}');
  assert.deepEqual(fromProse, { verdict: 'Держи строй', habitAction: 'Бег', mapMove: 'Атакуй' });

  const afterUnclosed = Server.extractJsonObject('Сбойная скобка { ой -> {"line":"Сталь куётся в огне."}');
  assert.deepEqual(afterUnclosed, { line: 'Сталь куётся в огне.' });

  const t0 = Date.now();
  const flood = Server.extractJsonObject('{'.repeat(5000));
  const dt = Date.now() - t0;
  assert.equal(flood, null);
  assert.ok(dt < 200, 'brace flood must stay linear and fast, took ' + dt + 'ms');
});

test('W31.2 server.cjs: sanitizeRoleOutput(dm) rejects prototype keys in choiceNotes even without legalChoiceIds', () => {
  const rawObj = JSON.parse('{"title":"Совет","narration":"Ночь перед походом.","voices":[],"choiceNotes":{"__proto__":"bad","constructor":"bad","prototype":"bad","iron":"Ударь первым"}}');
  const clean = Server.sanitizeRoleOutput('dm', rawObj, '', {});
  assert.ok(clean);
  assert.equal(clean.choiceNotes.iron, 'Ударь первым');
  assert.equal(Object.prototype.hasOwnProperty.call(clean.choiceNotes, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean.choiceNotes, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean.choiceNotes, 'prototype'), false);
});

test('W31.3 bot/polling.js: fetchBeacon settles fast on truncated connection, pollOnce guards non-array updates & saveChats cleans orphan tmp', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w31-bot-'));
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{"fresh":true,"lines":["truncated');
    req.socket.destroy(); // premature drop without FIN end
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  const prevTok = process.env.TELEGRAM_BOT_TOKEN;
  const prevDir = process.env.ND_BOT_DATA_DIR;
  const prevBeacon = process.env.ND_BEACON_URL;
  process.env.TELEGRAM_BOT_TOKEN = '123456:TESTTOKEN';
  process.env.ND_BOT_DATA_DIR = tmpDir;
  process.env.ND_BEACON_URL = 'http://127.0.0.1:' + port;
  const modPath = require.resolve('../bot/polling.js');
  delete require.cache[modPath];
  const bot = require('../bot/polling.js');

  try {
    const t0 = Date.now();
    const b = await bot.fetchBeacon('4242');
    const dt = Date.now() - t0;
    assert.equal(b, null, 'truncated beacon returns null cleanly');
    assert.ok(dt < 1000, 'truncated beacon settled fast without hanging 1.5s timeout: ' + dt + 'ms');

    // pollOnce handles null / non-array and entries without numeric update_id
    bot.setApiForTests(async () => null);
    assert.equal(await bot.pollOnce(77, { sleepMs: 5 }), 77, 'null updates keeps offset unchanged');

    bot.setApiForTests(async () => [{ bad: true }, { update_id: 80 }]);
    assert.equal(await bot.pollOnce(77, { sleepMs: 5 }), 81, 'skips malformed update entry and advances on valid update_id');

    // saveChats cleans up .tmp when target path is a directory (causes renameSync EISDIR/EPERM)
    fs.mkdirSync(path.join(tmpDir, 'chats.json'));
    bot.saveChats({ '1': { mode: 'daily', hour: 21, minute: 30, lastFire: '' } });
    const leftover = fs.readdirSync(tmpDir).filter((f) => f.includes('.tmp-'));
    assert.equal(leftover.length, 0, 'orphan .tmp file unlinked on saveChats rename failure');
  } finally {
    srv.close();
    delete require.cache[modPath];
    if (prevTok === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevTok;
    if (prevDir === undefined) delete process.env.ND_BOT_DATA_DIR; else process.env.ND_BOT_DATA_DIR = prevDir;
    if (prevBeacon === undefined) delete process.env.ND_BEACON_URL; else process.env.ND_BEACON_URL = prevBeacon;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('W31.4 c3-runtime.js: forgedCards honors cardHistory completions (true/1/done) & cardWarBadge matches string cardId', () => {
  const prevForged = global.FORGED;
  const prevHero = global.HERO;
  try {
    const today = '2026-12-17';
    global.FORGED = [
      { id: 10, name: 'Бег', stat: 'str', rank: 'B', streak: 3, lastCompletedAt: null },
      { id: 11, name: 'Книга', stat: 'int', rank: 'C', streak: 1, lastCompletedAt: null }
    ];
    global.HERO = { cardHistory: { '2026-12-17': { 10: 1 } } };

    // Without NDSmart global -> fallback reads history[today][id] === 1
    const env = C3Runtime.browserEnv({
      getMSKDayKey: () => today,
      NeuroDeckSchedule: Sched,
      NeuroDeckC3Data: D
    });
    const list = env.forgedCards();
    const c10 = list.find((c) => c.id === 10);
    const c11 = list.find((c) => c.id === 11);
    assert.equal(c10.due, false, 'card done via cardHistory=1 is not due');
    assert.equal(c10.urgent, false, 'card done via cardHistory=1 is not urgent');
    assert.equal(c11.due, true, 'pending card remains due');

    // cardWarBadge matches numeric po.cid / tz.cid against string dataset cardId
    const s = M.newState(today);
    s.po = { h: 0, tier: 't1', cid: 10, cname: 'Бег', miss: 0 };
    const rt = C3Runtime.create({
      getFlag: () => true,
      dayKey: () => today,
      sanitize: (r) => r,
      save: () => {},
      render: () => {},
      toast: () => {}
    });
    rt.load(s);
    const badge = rt.cardWarBadge('10', 'str');
    assert.ok(badge && badge.text.includes('Присяга'), 'cardWarBadge matches string "10" to numeric po.cid 10');
  } finally {
    if (prevForged === undefined) delete global.FORGED; else global.FORGED = prevForged;
    if (prevHero === undefined) delete global.HERO; else global.HERO = prevHero;
  }
});

test('W31.5 bot/polling.js aborted/close guards & version v3.44.0 / pin >= 238 contracts', () => {
  const botSrc = fs.readFileSync(path.join(ROOT, 'bot/polling.js'), 'utf8');
  assert.ok(botSrc.includes("res.on('aborted'"), 'bot/polling.js handles response aborted');
  assert.ok(botSrc.includes("res.on('close', () => { if (!res.complete)"), 'bot/polling.js handles premature response close');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const verMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(tauriConf.version);
  assert.ok(verMatch && (Number(verMatch[1]) > 3 || (Number(verMatch[1]) === 3 && Number(verMatch[2]) >= 44)));
  assert.ok(cargoToml.includes('version = "' + tauriConf.version + '"'));
  const pinMatch = /nd-shell-v(\d+)/.exec(swJs);
  assert.ok(pinMatch && Number(pinMatch[1]) >= 238);
});
