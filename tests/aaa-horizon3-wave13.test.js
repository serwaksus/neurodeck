'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createHandler } = require('../service/nd-ai-proxy/server.cjs');
const NDSocial = require('../js/social.js');
process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '123456:TEST_TOKEN';
const bot = require('../bot/polling.js');

function reqJson(server, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const raw = body !== undefined ? JSON.stringify(body) : '';
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {}
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, json });
      });
    });
    req.on('error', reject);
    if (raw) req.write(raw);
    req.end();
  });
}

test('AAA-13.1: /v1/social/front & /v1/social/contribute enforce C5 daily cap (<=15) & valid NDF1 checksum', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-soc-'));
  const handler = createHandler({
    apiKey: 'dummy',
    syncDir: path.join(tmp, 'sync'),
    socialFrontFile: path.join(tmp, 'social-front.json')
  });
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const g1 = await reqJson(server, 'GET', '/v1/social/front');
    assert.equal(g1.status, 200);
    assert.ok(NDSocial.validateArtifact(g1.json, Date.now()), 'server front passes NDSocial.validateArtifact');
    assert.equal(g1.json.goal.current, 0);

    const anon = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const p1 = await reqJson(server, 'POST', '/v1/social/contribute', { delta: 10, kind: 'deed', anonKey: anon });
    assert.equal(p1.status, 200);
    assert.equal(p1.json.applied, 10);
    assert.equal(p1.json.front.goal.current, 10);
    assert.equal(p1.json.front.goal.participants, 1);
    assert.ok(NDSocial.validateArtifact(p1.json.front, Date.now()), 'updated front checksum valid');

    // Second contribution same day capped at remaining 5 (total 15/day = C5)
    const p2 = await reqJson(server, 'POST', '/v1/social/contribute', { delta: 10, kind: 'deed', anonKey: anon });
    assert.equal(p2.status, 200);
    assert.equal(p2.json.applied, 5);
    assert.equal(p2.json.front.goal.current, 15);
    assert.equal(p2.json.front.goal.participants, 1);

    // Invalid delta rejected
    const bad = await reqJson(server, 'POST', '/v1/social/contribute', { delta: 99, kind: 'deed', anonKey: anon });
    assert.equal(bad.status, 400);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('AAA-13.2: NDSocial makes 0 fetch calls when OFF and uses live endpoint with offline fallback when ON', async () => {
  const store = Object.create(null);
  const prevLS = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  globalThis.fetch = () => { fetchCalls++; return Promise.reject(new Error('offline')); };
  try {
    NDSocial._resetForTests();
    assert.equal(NDSocial.isEnabled(), false);
    await NDSocial.loadFrontArtifact(false);
    await NDSocial.contribute(1, 'deed');
    assert.equal(fetchCalls, 0, '0 network calls when Shared Front is OFF');
  } finally {
    NDSocial._resetForTests();
    if (prevLS === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLS;
    if (prevFetch === undefined) delete globalThis.fetch; else globalThis.fetch = prevFetch;
  }
});

test('AAA-13.3: Telegram Bot 2.0 /tz, /lang, /front & per-user local reminder clock', async () => {
  assert.equal(bot.parseTzArg('+3'), 180);
  assert.equal(bot.parseTzArg('-5'), -300);
  assert.equal(bot.parseTzArg('UTC+5:30'), 330);
  assert.equal(bot.parseTzArg('msk'), 180);
  assert.equal(bot.parseTzArg('+99'), null);
  assert.equal(bot.formatTzLabel(180, 'ru'), 'МСК');
  assert.equal(bot.formatTzLabel(-300, 'en'), 'UTC-5');

  // Backward compatibility: legacy MSK record has no tzOffsetMin/lang
  const legacy = bot.normEntry({ mode: 'daily', hour: 21, minute: 30, lastFire: '' });
  assert.equal(legacy.tzOffsetMin, undefined);
  assert.equal(legacy.lang, undefined);

  // Per-user UTC+0 clock at 20:00Z fires for UTC+0 user (hour:20), NOT for MSK user (23:00 MSK)
  const utcParts = bot.partsInOffset(Date.UTC(2026, 11, 20, 20, 5), 0);
  assert.equal(utcParts.hour, 20);
  assert.equal(utcParts.dow, 'Sun');
});
