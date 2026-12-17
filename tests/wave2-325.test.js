'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function reqJson(port, method, urlPath, headers, body) {
    return new Promise((resolve, reject) => {
        const data = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: urlPath,
            method,
            headers: Object.assign(
                data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
                headers || {}
            )
        }, (res) => {
            let raw = '';
            res.on('data', (c) => { raw += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(raw); } catch (e) {}
                resolve({ status: res.statusCode, json, raw });
            });
        });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

test('Wave 2 Merge: midnight-boundary c3.ap credits extra previous-day habit without double-crediting or crediting stale days', () => {
    const NDMerge = require('../js/sync-merge.js');
    // Device A played on 2026-12-15 23:50 MSK (c3.day = 2026-12-15, higher progress bc=4)
    const tsA = Date.parse('2026-12-15T23:50:00+03:00');
    // Device B completed card 2 (int) on 2026-12-15 23:55 MSK, then synced after midnight on 2026-12-16 00:05 MSK
    const tsBCard = Date.parse('2026-12-15T23:55:00+03:00');
    const tsBSync = Date.parse('2026-12-16T00:05:00+03:00');

    const devA = {
        savedAt: tsA,
        gen: 5,
        hero: { level: 4, xp: 10, totalXp: 500, gold: 20, cardHistory: { '2026-12-15': { '1': true } } },
        stats: { str: { value: 4, attributePoints: 0 }, int: { value: 4, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'C', lastCompletedAt: tsA },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', lastCompletedAt: tsA - 86400000 }
        ],
        tasks: [],
        goals: [],
        c3: { mp: 1, wk: 2, day: '2026-12-15', own: '100000021000000310000004100000056', ap: [1, 0, 0, 0], apDay: [1, 0, 0, 0], bc: 4 }
    };
    const devB = {
        savedAt: tsBSync,
        gen: 5,
        hero: { level: 4, xp: 20, totalXp: 510, gold: 25, cardHistory: { '2026-12-15': { '1': true, '2': true } } },
        stats: { str: { value: 4, attributePoints: 0 }, int: { value: 4, attributePoints: 1 } },
        forged: [
            { id: 1, name: 'Бег', stat: 'str', rank: 'C', lastCompletedAt: tsA },
            { id: 2, name: 'Книга', stat: 'int', rank: 'C', lastCompletedAt: tsBCard }
        ],
        tasks: [],
        goals: [],
        c3: { mp: 1, wk: 2, day: '2026-12-15', own: '100000021000000310000004100000056', ap: [1, 1, 0, 0], apDay: [1, 1, 0, 0], bc: 2 }
    };

    const res = NDMerge.mergeSaves(devA, devB);
    assert.equal(res.ok, true);
    assert.equal(res.merged.c3.ap[0], 1, 'card 1 already done on devA — no double credit');
    assert.equal(res.merged.c3.ap[1], 1, 'extra 2026-12-15 int card credited +1 AP across midnight boundary');
    assert.equal(res.merged.c3.apDay[1], 1, 'apDay updated for sphere 1');

    // Stale c3.day (2+ days old) must NOT receive extra AP
    const staleA = JSON.parse(JSON.stringify(devA));
    staleA.c3.day = '2026-12-13';
    const resStale = NDMerge.mergeSaves(staleA, devB);
    assert.equal(resStale.ok, true);
    assert.equal(resStale.merged.c3.ap[1], 0, '2+ days stale c3.day must not receive midnight AP credit');
});

test('Wave 2 VPS Proxy: GET /v1/sync/info enforces token auth and reports vault size & E2EE metadata without payload', async () => {
    const { createHandler } = require('../service/nd-ai-proxy/server.cjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-sync-info-'));
    const handler = createHandler({
        nativeOpen: true,
        syncDir: tmpDir,
        beaconFile: path.join(tmpDir, 'beacons.json')
    });
    const srv = http.createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    try {
        // Forged 64-hex token rejected
        const forged = 'a'.repeat(64);
        const rForged = await reqJson(port, 'GET', '/v1/sync/info', { 'X-ND-Sync-Token': forged });
        assert.equal(rForged.status, 401);
        assert.equal(rForged.json.error, 'unknown_sync_token');

        // Issue real token via pair -> claim
        const rPair = await reqJson(port, 'POST', '/v1/sync/pair', { Origin: 'https://tauri.localhost' }, {});
        assert.equal(rPair.status, 200);
        const tok = rPair.json.syncToken;

        // Before PUT: exists=false
        const rEmpty = await reqJson(port, 'GET', '/v1/sync/info', { 'X-ND-Sync-Token': tok });
        assert.equal(rEmpty.status, 200);
        assert.equal(rEmpty.json.exists, false);
        assert.equal(rEmpty.json.bytes, 0);
        assert.equal(rEmpty.json.encrypted, false);

        // PUT encrypted vault
        const rPut = await reqJson(port, 'PUT', '/v1/sync', { 'X-ND-Sync-Token': tok }, {
            meta: JSON.stringify({ v: 3, n: 1, t: Date.now(), e2ee: 1 }),
            chunks: ['e2ee_v1:abc123:cipherPayloadHere']
        });
        assert.equal(rPut.status, 200);

        // Info reports encrypted=true, bytes>0, chunks=1, and NO raw meta/chunks leaked
        const rInfo = await reqJson(port, 'GET', '/v1/sync/info', { 'X-ND-Sync-Token': tok });
        assert.equal(rInfo.status, 200);
        assert.equal(rInfo.json.exists, true);
        assert.equal(rInfo.json.encrypted, true);
        assert.equal(rInfo.json.chunks, 1);
        assert.ok(rInfo.json.bytes > 30);
        assert.equal(rInfo.json.meta, undefined);

        // DELETE -> exists=false again
        await reqJson(port, 'DELETE', '/v1/sync', { 'X-ND-Sync-Token': tok });
        const rGone = await reqJson(port, 'GET', '/v1/sync/info', { 'X-ND-Sync-Token': tok });
        assert.equal(rGone.status, 200);
        assert.equal(rGone.json.exists, false);
    } finally {
        srv.close();
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Wave 2 Telegram Bot: /today returns live beacon summary, idle comeback hint, or empty fallback; /status includes fresh beacon', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-bot-today-'));
    process.env.ND_BOT_DATA_DIR = tmpDir;
    process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';
    delete require.cache[require.resolve('../bot/polling.js')];
    const bot = require('../bot/polling.js');

    const sent = [];
    bot.setApiForTests(async (method, body) => { sent.push({ method, body }); return {}; });
    try {
        // 1. Fresh beacon
        bot.setBeaconFetcherForTests(async () => ({
            fresh: true,
            lines: ['Нед. 3 · Логова 2/5 · Теней 1', 'Герой Духа готов к походу']
        }));
        await bot.handleMessage({ chat: { id: 901 }, text: '/today' });
        assert.equal(sent.length, 1);
        assert.ok(sent[0].body.text.includes('Сводка дня'));
        assert.ok(sent[0].body.text.includes('Логова 2/5'));

        // /status preserves Напоминания contract AND appends beacon line
        await bot.handleMessage({ chat: { id: 901 }, text: '/status' });
        assert.equal(sent.length, 2);
        assert.ok(sent[1].body.text.includes('Напоминания:'));
        assert.ok(sent[1].body.text.includes('Логова 2/5'));

        // 2. Idle >= 3 days
        bot.setBeaconFetcherForTests(async () => ({ fresh: false, idleDays: 4, lines: [] }));
        await bot.handleMessage({ chat: { id: 901 }, text: '/today' });
        assert.ok(sent[2].body.text.includes('×2 хода'));
        assert.ok(sent[2].body.text.includes('4 дн.'));

        // 3. No beacon
        bot.setBeaconFetcherForTests(async () => null);
        await bot.handleMessage({ chat: { id: 901 }, text: '/today' });
        assert.ok(sent[3].body.text.includes('Свежей депеши пока нет'));
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Wave 2 renderInsights: fixes MSK weekday off-by-1 bug, renders 30d offline matrix SVG, and ignores unstarted cards', () => {
    const appSrc = read('js/app.js');
    const smartSrc = read('js/smart-habits.js');
    const schedSrc = read('js/schedule.js');
    // Extract renderInsights() cleanly from js/app.js
    const start = appSrc.indexOf('function renderInsights()');
    const end = appSrc.indexOf('\nfunction showWeeklyReport()', start);
    assert.ok(start > 0 && end > start, 'renderInsights function located in js/app.js');
    const fnSrc = appSrc.slice(start, end);

    const ctx = {
        window: {},
        Date,
        Math,
        Object,
        Array,
        String,
        Number,
        HERO: { cardHistory: {} },
        FORGED: [],
        esc: (s) => String(s || '').replace(/[&<>"']/g, ''),
        activePomodoro: () => null,
        ndSched: () => ctx.window.NeuroDeckSchedule
    };
    ctx.window = ctx;
    vm.runInNewContext(schedSrc + '\n' + smartSrc + '\n' + fnSrc, ctx);

    // 1. Empty history -> empty string (preserves tab-stats visual baseline!)
    assert.equal(ctx.renderInsights(), '');

    // 2. Exact MSK weekday check: 2026-12-14 is Monday (best: 2 cards), 2026-12-15 is Tuesday (1 card),
    // 2026-12-16 is Wednesday (1 card), 2026-12-17 is Thursday (1 card) — anchor Date.now inside Dec 2026
    const fixedNow = Date.parse('2026-12-17T12:00:00+03:00');
    const RealDate = Date;
    function MockDate(...args) {
        if (!new.target) return RealDate(...args);
        return args.length === 0 ? new RealDate(fixedNow) : new RealDate(...args);
    }
    MockDate.now = () => fixedNow;
    MockDate.UTC = RealDate.UTC;
    MockDate.parse = RealDate.parse;
    MockDate.prototype = RealDate.prototype;
    ctx.Date = MockDate;

    ctx.FORGED = [
        { id: 1, name: 'Зарядка', stat: 'str', streak: 8, meta: '⚔ 15 мин · утро', firstCompletedAt: Date.parse('2026-12-10T08:00:00+03:00'), totalCompletions: 10 },
        { id: 2, name: 'Чтение', stat: 'int', streak: 2, meta: '⚔ 20 мин · вечер', firstCompletedAt: Date.parse('2026-12-10T21:00:00+03:00'), totalCompletions: 5 },
        { id: 3, name: 'Новая привычка', stat: 'wil', streak: 0, meta: '⚔ 10 мин · день', firstCompletedAt: null, lastCompletedAt: null, totalCompletions: 0 }
    ];
    ctx.HERO = {
        cardHistory: {
            '2026-12-14': { '1': true, '2': true }, // Monday: 2 cards (best day)
            '2026-12-15': { '1': true },            // Tuesday: 1 card
            '2026-12-16': { '1': true },            // Wednesday: 1 card
            '2026-12-17': { '1': true }             // Thursday: 1 card
        }
    };
    const html = ctx.renderInsights();
    assert.ok(html.includes('ins-dow-svg'), '30-day offline DOW SVG chart rendered');
    assert.ok(html.includes('ins-slot-pill'), '30-day time-slot breakdown rendered');
    assert.ok(html.includes('Лучший день — <b>понедельник</b>'), 'Monday 2026-12-14 accurately detected as понедельник (not воскресенье!)');
    assert.ok(!html.includes('Новая привычка'), 'brand-new unstarted card excluded from worstCard');
    assert.ok(!/style="/.test(html), 'zero inline style attributes added in renderInsights');
});

test('Wave 2 Task Modal & Sync HTML: manual sphere preserved, createTask toast tier & MSK deadline fixed, zero inline styles in sync sections', () => {
    const appSrc = read('js/app.js');
    const html = read('index.html');

    // Manual sphere preservation & live NLP preview hooks
    assert.ok(appSrc.includes('let _voiceAutoSphere = false;'), '_voiceAutoSphere flag present');
    assert.ok(appSrc.includes("case 'apply-task-nlp': applyTypedTaskNlp(); break;"), 'apply-task-nlp action wired');
    assert.ok(appSrc.includes("new Date(dateVal + 'T' + timeVal + ':00+03:00')"), 'createTask parses deadline explicitly in MSK (+03:00)');
    assert.ok(appSrc.includes('var createdTier = selectedTaskTier;') && appSrc.includes('TASK_TIERS[createdTier].name'), 'createTask captures createdTier before closeTaskModal resets it');

    // Sync section inline styles replaced by CSS classes
    const vpsStart = html.indexOf('id="vpsSyncSection"');
    const cloudStart = html.indexOf('id="cloudSection"');
    assert.ok(vpsStart > 0 && cloudStart > vpsStart);
    const syncChunk = html.slice(vpsStart, cloudStart);
    assert.ok(!syncChunk.includes('style="'), 'zero inline style="..." left inside #vpsSyncSection and #nativeRemSection');
    assert.ok(html.includes('id="taskVoicePreview" hidden'), '#taskVoicePreview present and hidden by default');
});
