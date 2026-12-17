'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 10 End-to-End Integration: real server.cjs /v1/sync/info <-> vps-sync.js fetchSyncInfo() displays live E2EE size & timestamp', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w10-sync-'));
    const { createHandler } = require('../service/nd-ai-proxy/server.cjs');
    const handler = createHandler({
        pin: 'testpin123456',
        syncDir: tmpDir,
        syncTokensFile: path.join(tmpDir, 'tokens.json'),
        beaconsFile: path.join(tmpDir, 'beacons.json')
    });
    const srv = http.createServer(handler);
    await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
        const statusEl = { textContent: '' };
        const store = {
            nd_vps_sync_url: baseUrl,
            nd_ai_cfg_v1: JSON.stringify({ url: baseUrl, pin: 'testpin123456' })
        };
        const sandbox = {
            console,
            Date,
            Promise,
            setTimeout,
            clearTimeout,
            AbortController,
            TextEncoder,
            TextDecoder,
            crypto: globalThis.crypto,
            btoa: globalThis.btoa,
            atob: globalThis.atob,
            fetch: globalThis.fetch,
            localStorage: {
                getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
                setItem(k, v) { store[k] = String(v); },
                removeItem(k) { delete store[k]; }
            },
            document: { getElementById(id) { return id === 'vpsSyncStatus' ? statusEl : null; } }
        };
        sandbox.globalThis = sandbox;
        vm.runInNewContext(read('js/vps-sync.js'), sandbox);
        const vps = sandbox.NDVpsSync;

        // 1. Pair against real server.cjs
        const pair = await vps.createPairCode();
        assert.ok(pair && pair.syncToken && pair.syncToken.length === 64);

        // 2. Push encrypted save via real CloudStorage adapter
        const cs = vps.getCloudStorage();
        const payload = JSON.stringify({ v: 14, forged: [{ id: 1, name: 'Бег' }], savedAt: Date.now() });
        await new Promise((res, rej) => cs.setItem('nd_w10_0', payload, (err) => err ? rej(err) : res()));
        const metaStr = JSON.stringify({ n: 1, t: Date.now(), id: 'w10', p: 'nd_w10_' });
        await new Promise((res, rej) => cs.setItem('nd_meta', metaStr, (err) => err ? rej(err) : res()));

        // 3. Simulate fresh reload (reset in-memory cache via setToken) and call fetchSyncInfo() against real server.cjs!
        vps.setToken(pair.syncToken);
        vps.renderSection();
        assert.ok(!statusEl.textContent.includes('синк'), 'fresh session starts without cached sync time');

        const info = await vps.fetchSyncInfo();
        assert.equal(info.exists, true, 'real server.cjs returns exists: true');
        assert.equal(info.encrypted, true, 'real server.cjs detects E2EE envelope');
        assert.ok(info.bytes > 0, 'real server.cjs reports payload bytes');
        assert.ok(statusEl.textContent.includes('🔒 E2EE'), 'UI shows E2EE badge');
        assert.ok(statusEl.textContent.includes('синк'), 'UI refreshed with real server updatedAt');
        assert.ok(statusEl.textContent.includes('Б') || statusEl.textContent.includes('КБ'), 'UI displays live vault size');
    } finally {
        await new Promise((resolve) => srv.close(resolve));
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Wave 10 Telegram Bot /today: enriches live lines with beacon.meta summary & works with meta-only beacon', async () => {
    process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '123456:TEST_TOKEN_WAVE10';
    const bot = require('../bot/polling.js');
    const sent = [];
    bot.setApiForTests(async (method, body) => {
        sent.push({ method, body });
        return { ok: true };
    });
    bot.setBeaconFetcherForTests(async () => ({
        ok: true,
        fresh: true,
        lines: ['Карта 2 · Неделя 15 · Логова 3/5'],
        meta: { mp: 2, wk: 15, lairs: 3, doneToday: 4, plannedToday: 5, streak: 14, ap: 3 }
    }));
    await bot.handleMessage({ chat: { id: 777001 }, text: '/today' });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].body.text.includes('Карта 2 · Неделя 15'), 'keeps beacon text line');
    assert.ok(sent[0].body.text.includes('📋 Сегодня: 4/5') && sent[0].body.text.includes('🔥 14 дн.') && sent[0].body.text.includes('👣 3 ОД'), 'appends structured live beacon.meta metrics');

    // Meta-only beacon (empty lines) still produces a crisp /today response
    sent.length = 0;
    bot.setBeaconFetcherForTests(async () => ({
        ok: true,
        fresh: true,
        lines: [],
        meta: { doneToday: 2, plannedToday: 4, streak: 7, ap: 1 }
    }));
    await bot.handleMessage({ chat: { id: 777001 }, text: '/today' });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].body.text.includes('📋 Сегодня: 2/4 · 🔥 7 дн. · 👣 1 ОД'), 'meta-only beacon renders clean /today summary');
});

test('Wave 10 App Hardening Contracts: no double-escaped Pomodoro toasts, native timer sync, goal 500ms-race guard, 2-day spark failCard guard & PWA update toast', () => {
    const appSrc = read('js/app.js');
    assert.equal(/showToast\([^\n]*esc\(/.test(appSrc), false, 'zero showToast calls double-escape via esc()');
    assert.ok(appSrc.includes('function syncNativePomodoroTimer()'), 'Pomodoro syncs with native Android Focus Timer');
    assert.ok(appSrc.includes('NDC3.act.abortFocusSiegeIfCard(id)'), 'togglePomodoro cancel also aborts linked Focus Siege');
    assert.ok(appSrc.includes('_goalCompleteTimers'), 'toggleGoalStep tracks and cancels pending goal completion timer');
    assert.ok(appSrc.includes('goal.steps.some(function(s) { return !s.done; })'), 'completeGoal guards against unchecked steps');
    assert.ok(appSrc.includes('NDSmart.isCardSparkedOnDay(card, _failTk, HERO.cardHistory)'), 'failCard uses full 2-day spark detection');
    assert.ok(appSrc.includes("addEventListener('controllerchange'"), 'PWA registers controllerchange listener in app.js (CSP-safe)');
    assert.ok(appSrc.includes('var _ndHadSwCtrl = Boolean(navigator.serviceWorker.controller)'), 'update toast suppressed on initial SW install');
});
