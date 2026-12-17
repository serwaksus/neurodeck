'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const proxy = require('../service/nd-ai-proxy/server.cjs');

function signTgInitData(userId, botToken, authDateSec) {
  const userJson = JSON.stringify({ id: Number(userId), username: 'u' + userId });
  const pairs = [
    ['auth_date', String(authDateSec)],
    ['user', userJson]
  ];
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const dataCheck = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken, 'utf8').digest();
  const hash = crypto.createHmac('sha256', secret).update(dataCheck, 'utf8').digest('hex');
  const sp = new URLSearchParams();
  sp.set('auth_date', String(authDateSec));
  sp.set('user', userJson);
  sp.set('hash', hash);
  return sp.toString();
}

function reqJson(port, method, reqPath, headers, body) {
  return new Promise((resolve, reject) => {
    const raw = body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : '';
    const hdrs = Object.assign({}, headers || {});
    if (raw) {
      hdrs['Content-Type'] = 'application/json';
      hdrs['Content-Length'] = String(Buffer.byteLength(raw));
    }
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers: hdrs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    if (raw) req.write(raw);
    req.end();
  });
}

test('W38.1 server.cjs: beaconStore refreshes true LRU order so active user is not evicted first', async () => {
  const botToken = '123456:TEST_BOT_TOKEN_WAVE38';
  let fakeNow = Date.parse('2026-10-07T12:00:00Z');
  const handler = proxy.createHandler({
    botToken,
    nativeOpen: true,
    beaconMaxUsers: 2,
    nowFn: () => fakeNow
  });
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    const authSec = Math.floor(fakeNow / 1000);
    // Insert user 101 then user 202 (capacity = 2)
    let r1 = await reqJson(port, 'POST', '/v1/beacon', { 'X-TG-Init-Data': signTgInitData(101, botToken, authSec) }, { lines: ['u101-v1'], day: '2026-10-07' });
    assert.equal(r1.status, 200);
    let r2 = await reqJson(port, 'POST', '/v1/beacon', { 'X-TG-Init-Data': signTgInitData(202, botToken, authSec) }, { lines: ['u202-v1'], day: '2026-10-07' });
    assert.equal(r2.status, 200);
    // Refresh user 101 -> user 101 must become MRU, user 202 becomes LRU!
    fakeNow += 60000;
    let r1b = await reqJson(port, 'POST', '/v1/beacon', { 'X-TG-Init-Data': signTgInitData(101, botToken, authSec + 60) }, { lines: ['u101-v2'], day: '2026-10-07' });
    assert.equal(r1b.status, 200);
    // Insert user 303 -> must evict user 202 (LRU), keeping user 101 (active)!
    let r3 = await reqJson(port, 'POST', '/v1/beacon', { 'X-TG-Init-Data': signTgInitData(303, botToken, authSec + 60) }, { lines: ['u303-v1'], day: '2026-10-07' });
    assert.equal(r3.status, 200);

    const g101 = await reqJson(port, 'GET', '/v1/beacon/101');
    const g202 = await reqJson(port, 'GET', '/v1/beacon/202');
    const g303 = await reqJson(port, 'GET', '/v1/beacon/303');
    assert.equal(g101.status, 200, 'Recently active user 101 must survive LRU eviction');
    assert.deepEqual(g101.json.lines, ['u101-v2']);
    assert.equal(g202.status, 404, 'Stale user 202 must be evicted first');
    assert.equal(g303.status, 200);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('W38.2 server.cjs: httpsPostJson hard wall-clock timer, upstream_too_large fail-fast & readSyncVault LRU refresh', () => {
  const srvSrc = fs.readFileSync(path.join(ROOT, 'service/nd-ai-proxy/server.cjs'), 'utf8');
  const postIdx = srvSrc.indexOf('function httpsPostJson(');
  const postChunk = srvSrc.slice(postIdx, postIdx + 2400);
  assert.match(postChunk, /hardTimer = setTimeout\(/, 'httpsPostJson arms wall-clock hardTimer');
  assert.match(postChunk, /clearTimeout\(hardTimer\)/, 'httpsPostJson clears hardTimer in cleanup');
  assert.match(postChunk, /total > 512 \* 1024[\s\S]*upstream_too_large/, 'httpsPostJson fails fast on >512KiB response');

  const rvIdx = srvSrc.indexOf('function readSyncVault(');
  const rvChunk = srvSrc.slice(rvIdx, rvIdx + 350);
  assert.match(rvChunk, /syncMemStore\.delete\(h\);\s*syncMemStore\.set\(h, hit\);/, 'readSyncVault refreshes LRU position');
});

test('W38.3 bot/polling.js: handleMessage guards malformed msg.chat, bare /beta3 does not write idle off entry, corrupt backup uses 0600', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w38-bot-'));
  const prevTok = process.env.TELEGRAM_BOT_TOKEN;
  const prevDir = process.env.ND_BOT_DATA_DIR;
  process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_TOKEN_W38';
  process.env.ND_BOT_DATA_DIR = tmpDir;
  const botPath = require.resolve('../bot/polling.js');
  delete require.cache[botPath];
  const bot = require('../bot/polling.js');
  try {
    const sent = [];
    bot.setApiForTests(async (method, body) => { sent.push({ method, body }); return { ok: true }; });

    // Malformed messages without chat or chat.id must silently return (no TypeError)
    await bot.handleMessage(null);
    await bot.handleMessage({});
    await bot.handleMessage({ text: '/start' });
    await bot.handleMessage({ chat: {}, text: '/start' });
    assert.equal(sent.length, 0);

    // Bare /beta3 from an unsubscribed chat replies with status without creating an idle off record in chats.json
    await bot.handleMessage({ chat: { id: 777001 }, text: '/beta3' });
    assert.equal(sent.length, 1);
    assert.match(sent[0].body.text, /выключена/);
    assert.equal(fs.existsSync(path.join(tmpDir, 'chats.json')), false, 'Bare /beta3 must not write chats.json');

    // /beta3 on DOES persist to chats.json
    await bot.handleMessage({ chat: { id: 777001 }, text: '/beta3 on' });
    assert.equal(fs.existsSync(path.join(tmpDir, 'chats.json')), true);
    const db = JSON.parse(fs.readFileSync(path.join(tmpDir, 'chats.json'), 'utf8'));
    assert.equal(db['777001'].c3, true);

    // Corrupt chats.json forensic dump is written with mode 0600
    fs.writeFileSync(path.join(tmpDir, 'chats.json'), '{corrupt', { mode: 0o600 });
    bot.loadChats();
    const corruptFiles = fs.readdirSync(tmpDir).filter((f) => f.startsWith('chats.json.corrupt-'));
    assert.equal(corruptFiles.length, 1);
    const st = fs.statSync(path.join(tmpDir, corruptFiles[0]));
    assert.equal(st.mode & 0o777, 0o600, '.corrupt-* forensic dump must keep 0600 permissions');
  } finally {
    delete require.cache[botPath];
    if (prevTok === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevTok;
    if (prevDir === undefined) delete process.env.ND_BOT_DATA_DIR; else process.env.ND_BOT_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('W38.4 bot/polling.js: api() enforces wall-clock hardTimer, tlsSock cleanup & 2 MiB response cap', () => {
  const botSrc = fs.readFileSync(path.join(ROOT, 'bot/polling.js'), 'utf8');
  const apiIdx = botSrc.indexOf('let api = async function');
  const apiChunk = botSrc.slice(apiIdx, apiIdx + 1700);
  assert.match(apiChunk, /hardTimer = setTimeout\(/, 'bot api() arms wall-clock hardTimer');
  assert.match(apiChunk, /if \(tlsSock && !tlsSock\.destroyed\) tlsSock\.destroy\(\)/, 'bot api() destroys tlsSock on done');
  assert.match(apiChunk, /bytes > 2 \* 1024 \* 1024[\s\S]*response too large/, 'bot api() enforces 2 MiB response cap');
});

test('W38.5 Version v3.51.0 & SW pin >= 245 contracts', () => {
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
  assert.ok(cmpVer(verMatch[1], '3.51.0') >= 0, `APP_VERSION >= 3.51.0 (got ${verMatch[1]})`);
  assert.equal(tauri.version, verMatch[1]);
  assert.ok(cargo.includes(`version = "${verMatch[1]}"`));

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 245, `SW pin >= 245 (got ${swPin})`);
  assert.equal(swPin, htmlPin);
});
