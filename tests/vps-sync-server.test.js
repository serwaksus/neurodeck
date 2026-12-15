'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createHandler } = require('../service/nd-ai-proxy/server.cjs');

async function req(handler, method, url, { headers = {}, body = null } = {}) {
    const server = http.createServer(handler);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
        return await new Promise((resolve, reject) => {
            const payload = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
            const h = Object.assign({}, headers);
            if (payload != null) {
                h['Content-Type'] = h['Content-Type'] || 'application/json';
                h['Content-Length'] = Buffer.byteLength(payload, 'utf8');
            }
            const r = http.request({ host: '127.0.0.1', port, path: url, method, headers: h }, (res) => {
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => {
                    const text = Buffer.concat(chunks).toString('utf8');
                    let json = null;
                    try { json = text ? JSON.parse(text) : null; } catch (e) {}
                    resolve({ status: res.statusCode, headers: res.headers, text, json });
                });
            });
            r.on('error', reject);
            if (payload != null) r.write(payload);
            r.end();
        });
    } finally {
        await new Promise((r) => server.close(r));
    }
}

test('VPS sync: pair -> claim (one-time) -> PUT -> GET -> restart persistence -> DELETE', async () => {
    const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-sync-test-'));
    try {
        let now = 1797260000000;
        const h1 = createHandler({ pin: 'owner-secret-pin-123', syncDir, nowFn: () => now });

        // Unauthorized pair rejected
        const unauth = await req(h1, 'POST', '/v1/sync/pair');
        assert.equal(unauth.status, 401);

        // Authorized pair via PIN issues 6-char code + 64-hex token
        const paired = await req(h1, 'POST', '/v1/sync/pair', { headers: { 'X-ND-AI-Pin': 'owner-secret-pin-123' } });
        assert.equal(paired.status, 200);
        assert.equal(paired.json.ok, true);
        assert.match(paired.json.code, /^[A-Z0-9]{6}$/);
        assert.match(paired.json.syncToken, /^[a-f0-9]{64}$/);
        const token = paired.json.syncToken;

        // Claim with formatted lowercase code succeeds once
        const fmtCode = paired.json.code.slice(0, 3).toLowerCase() + '-' + paired.json.code.slice(3);
        const claimed = await req(h1, 'POST', '/v1/sync/claim', { body: { code: fmtCode } });
        assert.equal(claimed.status, 200);
        assert.equal(claimed.json.syncToken, token);

        // Second claim fails (one-time use)
        const claimed2 = await req(h1, 'POST', '/v1/sync/claim', { body: { code: paired.json.code } });
        assert.equal(claimed2.status, 404);

        // Empty vault returns meta: null
        const emptyGet = await req(h1, 'GET', '/v1/sync', { headers: { 'X-ND-Sync-Token': token } });
        assert.equal(emptyGet.status, 200);
        assert.equal(emptyGet.json.meta, null);
        assert.deepEqual(emptyGet.json.chunks, []);

        // PUT stores meta + chunks atomically on disk under sha256(token)
        const meta = JSON.stringify({ n: 2, t: now, c: 'abcd1234', id: 'sv1', sz: 20, p: 'nd_v1_' });
        const putRes = await req(h1, 'PUT', '/v1/sync', {
            headers: { 'X-ND-Sync-Token': token },
            body: { meta, chunks: ['{"v":10,', '"gold":777}'] }
        });
        assert.equal(putRes.status, 200);
        assert.equal(putRes.json.ok, true);
        const files = fs.readdirSync(syncDir);
        assert.equal(files.length, 1);
        assert.ok(!files[0].includes(token), 'filename must hash syncToken, never expose raw token');

        // Fresh handler (simulating proxy restart) reads persisted vault from disk
        const h2 = createHandler({ pin: 'owner-secret-pin-123', syncDir, nowFn: () => now + 5000 });
        const got = await req(h2, 'GET', '/v1/sync', { headers: { 'X-ND-Sync-Token': token } });
        assert.equal(got.status, 200);
        assert.equal(got.json.meta, meta);
        assert.deepEqual(got.json.chunks, ['{"v":10,', '"gold":777}']);

        // DELETE removes vault from memory & disk
        const del = await req(h2, 'DELETE', '/v1/sync', { headers: { 'X-ND-Sync-Token': token } });
        assert.equal(del.status, 200);
        assert.equal(fs.readdirSync(syncDir).length, 0);
        const afterDel = await req(h2, 'GET', '/v1/sync', { headers: { 'X-ND-Sync-Token': token } });
        assert.equal(afterDel.json.meta, null);
    } finally {
        fs.rmSync(syncDir, { recursive: true, force: true });
    }
});

test('VPS sync: invalid token 401, oversized payload 413, expiry & brute-force rate limit', async () => {
    let now = 1797260000000;
    const h = createHandler({ nativeOpen: true, nowFn: () => now });

    const badTok = await req(h, 'GET', '/v1/sync', { headers: { 'X-ND-Sync-Token': 'short' } });
    assert.equal(badTok.status, 401);

    // Pair allowed from https://tauri.localhost with nativeOpen
    const p = await req(h, 'POST', '/v1/sync/pair', { headers: { Origin: 'https://tauri.localhost' } });
    assert.equal(p.status, 200);
    assert.equal(p.headers['access-control-allow-origin'], 'https://tauri.localhost');
    assert.ok(String(p.headers['access-control-allow-methods']).includes('PUT'));
    assert.ok(String(p.headers['access-control-allow-headers']).includes('X-ND-Sync-Token'));

    // Expired code fails
    now += 11 * 60 * 1000;
    const expRes = await req(h, 'POST', '/v1/sync/claim', { body: { code: p.json.code } });
    assert.equal(expRes.status, 404);

    // Brute-force claim rate limit triggers 429 after 10 attempts in 10 min
    for (let i = 0; i < 9; i++) {
        const r = await req(h, 'POST', '/v1/sync/claim', { headers: { 'X-Real-IP': '10.0.0.9' }, body: { code: 'AAAAAA' } });
        assert.equal(r.status, 404);
    }
    const r10 = await req(h, 'POST', '/v1/sync/claim', { headers: { 'X-Real-IP': '10.0.0.9' }, body: { code: 'AAAAAA' } });
    assert.equal(r10.status, 404);
    const r11 = await req(h, 'POST', '/v1/sync/claim', { headers: { 'X-Real-IP': '10.0.0.9' }, body: { code: 'AAAAAA' } });
    assert.equal(r11.status, 429);

    // Oversized PUT rejected with 413
    const big = await req(h, 'PUT', '/v1/sync', {
        headers: { 'X-ND-Sync-Token': p.json.syncToken },
        body: { meta: '{"n":1}', chunks: ['x'.repeat(270000)] }
    });
    assert.equal(big.status, 413);
});

test('VPS sync security (P0-2/P1-7): unissued 64-hex token cannot access /v1/sync or bypass /v1/sync/pair; /v1/sync rate-limited', async () => {
    const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-sync-sec-'));
    try {
        let now = 1797260000000;
        const h = createHandler({ pin: 'secret-pin-xyz', syncDir, nowFn: () => now });
        const forgedTok = 'a'.repeat(64);

        // Forged 64-hex token must be rejected on GET / PUT / DELETE with 401 and leave 0 files on disk
        const g = await req(h, 'GET', '/v1/sync', { headers: { 'X-ND-Sync-Token': forgedTok } });
        assert.equal(g.status, 401);
        assert.equal(g.json.error, 'unknown_sync_token');

        const p = await req(h, 'PUT', '/v1/sync', {
            headers: { 'X-ND-Sync-Token': forgedTok },
            body: { meta: '{"n":1}', chunks: ['{"x":1}'] }
        });
        assert.equal(p.status, 401);
        assert.equal(p.json.error, 'unknown_sync_token');
        assert.equal(fs.readdirSync(syncDir).length, 0);

        const d = await req(h, 'DELETE', '/v1/sync', { headers: { 'X-ND-Sync-Token': forgedTok } });
        assert.equal(d.status, 401);

        // Forged token must NOT bypass auth on POST /v1/sync/pair
        const pairBypass = await req(h, 'POST', '/v1/sync/pair', { headers: { 'X-ND-Sync-Token': forgedTok } });
        assert.equal(pairBypass.status, 401);

        // Legitimate pair succeeds, and re-pair with the issued token also succeeds
        const legit = await req(h, 'POST', '/v1/sync/pair', { headers: { 'X-ND-AI-Pin': 'secret-pin-xyz' } });
        assert.equal(legit.status, 200);
        const rePair = await req(h, 'POST', '/v1/sync/pair', { headers: { 'X-ND-Sync-Token': legit.json.syncToken } });
        assert.equal(rePair.status, 200);
        assert.equal(rePair.json.syncToken, legit.json.syncToken);

        // /v1/sync per-IP rate limit (120/min) triggers 429 on 121st request
        for (let i = 0; i < 120; i++) {
            const r = await req(h, 'GET', '/v1/sync', {
                headers: { 'X-ND-Sync-Token': legit.json.syncToken, 'X-Real-IP': '10.0.0.55' }
            });
            assert.equal(r.status, 200);
        }
        const over = await req(h, 'GET', '/v1/sync', {
            headers: { 'X-ND-Sync-Token': legit.json.syncToken, 'X-Real-IP': '10.0.0.55' }
        });
        assert.equal(over.status, 429);
    } finally {
        fs.rmSync(syncDir, { recursive: true, force: true });
    }
});
