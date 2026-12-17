'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function makeTgInitData(botToken, userObj, authDate) {
    const params = new URLSearchParams();
    params.set('auth_date', String(authDate || Math.floor(Date.now() / 1000)));
    params.set('user', JSON.stringify(userObj));
    const pairs = [];
    for (const [k, v] of params.entries()) pairs.push(k + '=' + v);
    pairs.sort();
    const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const hash = crypto.createHmac('sha256', secret).update(pairs.join('\n')).digest('hex');
    params.set('hash', hash);
    return params.toString();
}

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

test('Wave 6 Build: UTF-8 esbuild minification preserves Cyrillic & cuts C3/precache payload dramatically', () => {
    const { build } = require('../tools/build-site.cjs');
    const tmpWeb = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w6-web-'));
    const tmpTauri = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w6-tauri-'));
    try {
        build(tmpWeb);
        build(tmpTauri, { tauri: true });
        const c3Min = fs.readFileSync(path.join(tmpWeb, 'js', 'ui', 'campaign3.js'), 'utf8');
        assert.ok(c3Min.includes('Королевство') || c3Min.includes('Город'), 'Cyrillic strings stay native UTF-8');
        assert.equal(/\\u04[0-9a-f]{2}/i.test(c3Min), false, 'no \\u04xx ASCII-escape bloat in minified JS');
        const c3Bytes = Buffer.byteLength(c3Min, 'utf8');
        assert.ok(c3Bytes < 190 * 1024, 'campaign3.js minified < 190 KiB, got ' + Math.round(c3Bytes / 1024) + ' KiB');
        const tauriHtml = fs.readFileSync(path.join(tmpTauri, 'index.html'), 'utf8');
        assert.ok(tauriHtml.includes('data-nd-platform="tauri"'), 'Tauri build marker present');
        assert.ok(tauriHtml.includes('charset="UTF-8"'), 'UTF-8 meta charset preserved');
    } finally {
        fs.rmSync(tmpWeb, { recursive: true, force: true });
        fs.rmSync(tmpTauri, { recursive: true, force: true });
    }
});

test('Wave 6 Merge: breaks 2-node and 3-node cross-device afterCardId cycles deterministically', () => {
    const NDMerge = require('../js/sync-merge.js');
    const now = Date.parse('2026-12-17T12:00:00+03:00');
    // Device A (older) sets 102 -> 101; Device B (newer) sets 101 -> 102
    const devA = {
        savedAt: now - 60000,
        gen: 4,
        hero: { level: 3, xp: 50, totalXp: 300, gold: 100 },
        forged: [
            { id: 101, name: 'Зарядка', stat: 'str', rank: 'C' },
            { id: 102, name: 'Душ', stat: 'end', rank: 'C', afterCardId: 101 },
            { id: 103, name: 'Чтение', stat: 'int', rank: 'C', afterCardId: 102 }
        ],
        tasks: [],
        goals: []
    };
    const devB = {
        savedAt: now,
        gen: 4,
        hero: { level: 3, xp: 60, totalXp: 310, gold: 100 },
        forged: [
            { id: 101, name: 'Зарядка', stat: 'str', rank: 'C', afterCardId: 103 },
            { id: 102, name: 'Душ', stat: 'end', rank: 'C' },
            { id: 103, name: 'Чтение', stat: 'int', rank: 'C' }
        ],
        tasks: [],
        goals: []
    };
    const res = NDMerge.mergeSaves(devA, devB);
    assert.equal(res.ok, true);
    const byId = Object.fromEntries(res.merged.forged.map((c) => [c.id, c]));
    // 101 -> 103 (newer) should survive; one of the older links (102->101 or 103->102) must be broken so graph is acyclic
    assert.equal(byId[101].afterCardId, 103, 'newer device link preserved');
    const NDSmart = require('../js/smart-habits.js');
    for (const c of res.merged.forged) {
        if (c.afterCardId != null) {
            const seen = new Set([c.id]);
            let cur = byId[c.afterCardId];
            while (cur) {
                assert.equal(seen.has(cur.id), false, 'merged chain must be strictly acyclic');
                seen.add(cur.id);
                cur = cur.afterCardId != null ? byId[cur.afterCardId] : null;
            }
        }
    }
    // 2-node direct cross-device cycle
    const twoA = {
        savedAt: now - 30000,
        hero: { level: 3, xp: 10 },
        forged: [
            { id: 1, name: 'A', stat: 'str', rank: 'C' },
            { id: 2, name: 'B', stat: 'int', rank: 'C', afterCardId: 1 }
        ]
    };
    const twoB = {
        savedAt: now,
        hero: { level: 3, xp: 20 },
        forged: [
            { id: 1, name: 'A', stat: 'str', rank: 'C', afterCardId: 2 },
            { id: 2, name: 'B', stat: 'int', rank: 'C' }
        ]
    };
    const res2 = NDMerge.mergeSaves(twoA, twoB);
    assert.equal(res2.ok, true);
    const b2 = Object.fromEntries(res2.merged.forged.map((c) => [c.id, c]));
    assert.equal(b2[1].afterCardId, 2, 'newer link 1->2 kept');
    assert.equal('afterCardId' in b2[2], false, 'older cycle-closing link 2->1 broken');
    assert.equal(NDSmart.wouldCreateChainCycle(res2.merged.forged, 2, 1), true);
});

test('Wave 6 Merge: merges same-day dailyQuests, xpHistory, lastWeeklyReport & t-only timestamp fallback', () => {
    const NDMerge = require('../js/sync-merge.js');
    const now = Date.parse('2026-12-17T15:00:00+03:00');
    const local = {
        t: now - 120000, // intentionally omit savedAt to verify legacy t fallback
        gen: 2,
        hero: { level: 4, xp: 10, totalXp: 400, gold: 50, lastWeeklyReport: '2026-12-14' },
        forged: [{ id: 1, name: 'Бег', stat: 'str', rank: 'C' }],
        dailyQuests: { day: '2026-12-17', quests: [{ id: 'dq_cards' }, { id: 'dq_gold' }], done: { dq_cards: true }, progress: { cards: 3, gold: 10 } },
        xpHistory: [{ date: '2026-12-15', xp: 40 }, { date: '2026-12-17', xp: 25 }]
    };
    const remote = {
        savedAt: now,
        gen: 2,
        hero: { level: 4, xp: 20, totalXp: 420, gold: 60, lastWeeklyReport: '2026-12-07' },
        forged: [{ id: 1, name: 'Бег', stat: 'str', rank: 'C' }],
        dailyQuests: { day: '2026-12-17', quests: [{ id: 'dq_cards' }, { id: 'dq_gold' }], done: { dq_gold: true }, progress: { cards: 2, gold: 50 } },
        xpHistory: [{ date: '2026-12-16', xp: 30 }, { date: '2026-12-17', xp: 55 }]
    };
    const res = NDMerge.mergeSaves(local, remote);
    assert.equal(res.ok, true, 't-only local save merges without false stale_age');
    assert.equal(res.merged.hero.lastWeeklyReport, '2026-12-14', 'newer weekly report date kept monotonically');
    assert.deepEqual(res.merged.dailyQuests.done, { dq_cards: true, dq_gold: true }, 'both same-day quest completions preserved');
    assert.deepEqual(res.merged.dailyQuests.progress, { cards: 3, gold: 50 }, 'max quest progress per key kept');
    assert.equal(res.summary.mergedQuests, 1);
    assert.deepEqual(res.merged.xpHistory, [
        { date: '2026-12-15', xp: 40 },
        { date: '2026-12-16', xp: 30 },
        { date: '2026-12-17', xp: 55 }
    ], 'xpHistory unioned by date with max XP per day');
});

test('Wave 6 E2EE VPS Sync: AES-GCM round-trip, wrong-token & tamper rejection, timeout abort & unlink key wipe', async () => {
    const { createHandler } = require('../service/nd-ai-proxy/server.cjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-e2ee-w6-'));
    const srv = http.createServer(createHandler({ nativeOpen: true, syncDir: tmpDir }));
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const baseUrl = 'http://127.0.0.1:' + port;

    const prevLS = global.localStorage;
    const mem = { nd_vps_sync_url: baseUrl };
    global.localStorage = {
        getItem: (k) => (k in mem ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); },
        removeItem: (k) => { delete mem[k]; }
    };
    delete require.cache[require.resolve('../js/vps-sync.js')];
    const NDVpsSync = require('../js/vps-sync.js');
    try {
        const pairRes = await reqJson(port, 'POST', '/v1/sync/pair', { Origin: 'https://tauri.localhost' }, {});
        assert.equal(pairRes.status, 200);
        const tok = pairRes.json.syncToken;
        assert.equal(NDVpsSync.setToken(tok), true);
        const cs = NDVpsSync.getCloudStorage();
        assert.ok(cs, 'adapter active after setToken');

        // 1. Encrypt & PUT via adapter
        const secretPayload = JSON.stringify({ v: 14, forged: [{ id: 1, name: 'Секретная привычка' }] });
        await new Promise((res, rej) => cs.setItem('nd_0', secretPayload, (e) => e ? rej(e) : res()));
        const metaStr = JSON.stringify({ n: 1, t: Date.now(), id: 'devA', p: 'nd_' });
        await new Promise((res, rej) => cs.setItem('nd_meta', metaStr, (e) => e ? rej(e) : res()));

        // Verify stored vault on server is encrypted (plaintext never on wire/disk)
        const rawGet = await reqJson(port, 'GET', '/v1/sync', { 'X-ND-Sync-Token': tok });
        assert.equal(rawGet.status, 200);
        assert.ok(String(rawGet.json.chunks[0]).startsWith('e2ee_v1:'), 'server stores AES-GCM ciphertext');
        assert.equal(rawGet.raw.includes('Секретная привычка'), false, 'plaintext absent from server response');

        // 2. Decrypt & GET via adapter
        const gotMeta = await new Promise((res, rej) => cs.getItem('nd_meta', (e, v) => e ? rej(e) : res(v)));
        assert.equal(gotMeta, metaStr);
        const gotChunk = await new Promise((res, rej) => cs.getItem('nd_0', (e, v) => e ? rej(e) : res(v)));
        assert.equal(gotChunk, secretPayload, 'decrypted payload matches byte-for-byte');

        // 3. Tamper with ciphertext on disk & restart proxy (simulating disk/MITM tamper) -> decrypt MUST reject
        const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.json') && !f.startsWith('tokens') && !f.startsWith('.'));
        const vaultFile = path.join(tmpDir, files[0]);
        const vaultObj = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
        const parts = vaultObj.chunks[0].split(':');
        const ctBuf = Buffer.from(parts[2], 'base64');
        ctBuf[0] ^= 0xff;
        vaultObj.chunks[0] = parts[0] + ':' + parts[1] + ':' + ctBuf.toString('base64');
        fs.writeFileSync(vaultFile, JSON.stringify(vaultObj));
        const srvTamper = http.createServer(createHandler({ nativeOpen: true, syncDir: tmpDir }));
        await new Promise((r) => srvTamper.listen(0, '127.0.0.1', r));
        try {
            mem.nd_vps_sync_url = 'http://127.0.0.1:' + srvTamper.address().port;
            const tamperErr = await new Promise((res) => cs.getItem('nd_meta', (e) => res(e)));
            assert.ok(tamperErr, 'tampered AES-GCM ciphertext rejected');
            // Also verify wrong token cannot decrypt valid ciphertext
            const prevFetch2 = global.fetch;
            try {
                const wrongTok = 'b'.repeat(64);
                NDVpsSync.setToken(wrongTok);
                const csWrong = NDVpsSync.getCloudStorage();
                global.fetch = async () => ({
                    ok: true,
                    status: 200,
                    json: async () => rawGet.json
                });
                const wrongErr = await new Promise((res) => csWrong.getItem('nd_meta', (e) => res(e)));
                assert.ok(wrongErr, 'wrong AES-GCM token rejected on decrypt');
            } finally {
                global.fetch = prevFetch2;
            }
        } finally {
            mem.nd_vps_sync_url = baseUrl;
            await new Promise((r) => srvTamper.close(r));
        }

        // 4. Unlink clears token and prevents adapter access
        NDVpsSync.unlink();
        assert.equal(NDVpsSync.isLinked(), false);
        assert.equal(NDVpsSync.getCloudStorage(), null);

        // 5. Timeout handling via AbortController
        const prevFetch = global.fetch;
        global.fetch = (_url, opts) => new Promise((_res, rej) => {
            opts.signal.addEventListener('abort', () => {
                const err = new Error('aborted');
                err.name = 'AbortError';
                rej(err);
            });
        });
        try {
            // Confirm doFetch wires AbortController signal
            let capturedSignal = null;
            global.fetch = (_url, opts) => {
                capturedSignal = opts && opts.signal;
                return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
            };
            await assert.rejects(() => NDVpsSync.claimPairCode('ABC123'), /sync_timeout/);
            assert.ok(capturedSignal, 'AbortController signal attached to fetch');
        } finally {
            global.fetch = prevFetch;
        }
    } finally {
        global.localStorage = prevLS;
        await new Promise((r) => srv.close(r));
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('Wave 6 Habit Chains: buildChainStats computes 30d follow-through, longest chain, todayReady & handles empty/cycles', () => {
    const NDSmart = require('../js/smart-habits.js');
    const refNow = Date.parse('2026-12-17T14:00:00+03:00');
    const emptyRes = NDSmart.buildChainStats([{ id: 1, name: 'Бег', stat: 'str' }], { cardHistory: {} }, refNow);
    assert.equal(emptyRes.chainsCount, 0);
    assert.equal(emptyRes.followRate, null);
    assert.equal(emptyRes.summary, '');

    const cards = [
        { id: 1, name: 'Подъём', stat: 'str', lastCompletedAt: refNow - 3600000 }, // done today
        { id: 2, name: 'Зарядка', stat: 'str', afterCardId: 1, lastCompletedAt: refNow - 86400000 }, // pending today -> ready!
        { id: 3, name: 'Душ', stat: 'end', afterCardId: 2, lastCompletedAt: refNow - 86400000 },
        { id: 4, name: 'Книга', stat: 'int', lastCompletedAt: refNow - 86400000 },
        { id: 5, name: 'Конспект', stat: 'int', afterCardId: 4, lastCompletedAt: refNow - 2 * 86400000 }
    ];
    const hero = {
        cardHistory: {
            '2026-12-13': { '1': true, '2': true, '3': true, '4': true },
            '2026-12-14': { '1': true, '2': true, '3': true, '4': true },
            '2026-12-15': { '1': true, '2': true, '4': true, '5': true },
            '2026-12-16': { '1': true, '2': true, '3': true, '4': true }
        }
    };
    const st = NDSmart.buildChainStats(cards, hero, refNow);
    assert.equal(st.chainsCount, 3, '3 valid chain edges');
    assert.equal(st.rootsCount, 2, '2 distinct roots (1 and 4)');
    assert.equal(st.longestChain, 3, '1 -> 2 -> 3 has length 3');
    // Link 1->2: parent done on 13,14,15,16,17 (5 days); child done on 13,14,15,16 (4 days) -> 80%
    // Link 2->3: parent done on 13,14,15,16 (4 days); child done on 13,14,16 (3 days) -> 75%
    // Link 4->5: parent done on 13,14,15,16 (4 days); child done on 15 (1 day) -> 25%
    assert.equal(st.bestLink.parentId, 1);
    assert.equal(st.bestLink.childId, 2);
    assert.equal(st.bestLink.pct, 80);
    assert.equal(st.weakestLink.parentId, 4);
    assert.equal(st.weakestLink.childId, 5);
    assert.equal(st.weakestLink.pct, 25);
    assert.equal(st.todayReady.length, 1);
    assert.equal(st.todayReady[0].id, 2, 'card 2 ready right after card 1 completed today');

    const pm = NDSmart.buildPatternMatrix(cards, hero, refNow);
    assert.ok(pm.chains && pm.chains.chainsCount === 3);
    assert.ok(pm.summary.includes('цепочки'), 'pattern summary surfaces chain follow-through');

    // Cyclic corrupted cards do not hang
    const cyc = NDSmart.buildChainStats([
        { id: 10, name: 'X', stat: 'str', afterCardId: 11 },
        { id: 11, name: 'Y', stat: 'int', afterCardId: 10 }
    ], { cardHistory: {} }, refNow);
    assert.equal(cyc.chainsCount, 2);
    assert.equal(cyc.longestChain, 0);
});

test('Wave 6 Beacon Meta + Proxy + Bot /kingdom, /week & @BotName command normalization', async () => {
    const M = require('../js/campaign3/c3-model.js');
    const { createHandler, sanitizeBeaconMeta } = require('../service/nd-ai-proxy/server.cjs');

    // 1. Model buildBeaconMeta & weekday countdown
    const sMon = M.newState('2026-12-14'); // Monday
    const mMon = M.buildBeaconMeta(sMon);
    assert.equal(mMon.mp, 1);
    assert.equal(mMon.towns, 4);
    assert.equal(mMon.lairs, 0);
    assert.equal(mMon.dtw, 7, 'Monday -> 7 days until next Monday');
    const sSun = M.newState('2026-12-20'); // Sunday
    assert.equal(M.buildBeaconMeta(sSun).dtw, 1, 'Sunday -> 1 day until Monday');

    // 2. Proxy sanitizeBeaconMeta strict bounds & anti-injection
    const clean = sanitizeBeaconMeta({
        mp: 2, wk: 7, lairs: 99, towns: -1, g: 450, pow: 880, ap: 5, apDay: 4, dtw: 3,
        streak: 14, doneToday: 4, plannedToday: 5, wkDeeds: 28, chains: 2,
        __proto__: { polluted: true }, evil: '<script>alert(1)</script>'
    });
    assert.equal(clean.lairs, 5, 'clamped to max 5');
    assert.equal(clean.towns, 0, 'clamped to min 0');
    assert.equal('evil' in clean, false, 'unknown string keys dropped');
    assert.equal(Object.prototype.polluted, undefined, 'no prototype pollution');

    // 3. Proxy POST /v1/beacon -> persist -> reload -> GET /v1/beacon/:uid
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-beacon-w6-'));
    const beaconFile = path.join(tmpDir, 'beacons.json');
    const botTok = '999999:WAVE6_BEACON_TOK';
    let fakeNow = Date.UTC(2026, 11, 17, 12, 0, 0);
    const srv1 = http.createServer(createHandler({ botToken: botTok, beaconFile, nowFn: () => fakeNow }));
    await new Promise((r) => srv1.listen(0, '127.0.0.1', r));
    try {
        const tgInit = makeTgInitData(botTok, { id: 777001 }, Math.floor(fakeNow / 1000) - 10);
        const rPost = await reqJson(srv1.address().port, 'POST', '/v1/beacon', { 'X-TG-Init-Data': tgInit }, {
            lines: ['⚔ Лень идёт на Кузню (80 против 60)'],
            day: '2026-12-17',
            meta: clean
        });
        assert.equal(rPost.status, 200);
        assert.equal(rPost.json.hasMeta, true);
    } finally {
        await new Promise((r) => srv1.close(r));
    }
    // Restart proxy from beaconFile to verify meta persistence
    const srv2 = http.createServer(createHandler({ botToken: botTok, beaconFile, nowFn: () => fakeNow }));
    await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
    try {
        const rGet = await reqJson(srv2.address().port, 'GET', '/v1/beacon/777001', {});
        assert.equal(rGet.status, 200);
        assert.equal(rGet.json.fresh, true);
        assert.equal(rGet.json.meta.mp, 2);
        assert.equal(rGet.json.meta.wkDeeds, 28);
        assert.equal(rGet.json.meta.chains, 2);
    } finally {
        await new Promise((r) => srv2.close(r));
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // 4. Bot /kingdom, /week, and @BotName commands
    process.env.ND_BOT_DATA_DIR = path.join(os.tmpdir(), 'nd-bot-w6-' + process.pid);
    process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';
    const bot = require('../bot/polling.js');
    const sent = [];
    const origFetch = bot.fetchBeacon;
    bot.setApiForTests(async (method, body) => { sent.push({ method, body }); return {}; });
    try {
        assert.equal(bot.normalizeCommand('/kingdom@NeuroDeckBot'), '/kingdom');
        assert.equal(bot.normalizeCommand('/start@NeuroDeckBot 08:30'), '/start 08:30');
        assert.equal(bot.normalizeCommand('обычный текст'), 'обычный текст');

        bot.setBeaconFetcherForTests(async () => ({
            ok: true,
            fresh: true,
            idleDays: 0,
            lines: ['⚔ Лень идёт на Кузню (80 против 60)'],
            meta: { mp: 2, wk: 5, towns: 4, lairs: 3, g: 420, pow: 610, ap: 4, dtw: 3, streak: 12, doneToday: 4, plannedToday: 5, wkDeeds: 26, chains: 2 }
        }));

        await bot.handleMessage({ chat: { id: 1001 }, text: '/kingdom@NeuroDeckBot' });
        assert.equal(sent.length, 1);
        assert.ok(sent[0].body.text.includes('Карта 2 · Неделя 5'));
        assert.ok(sent[0].body.text.includes('Города: 4/4 · 🏴 Логова: 3/5'));
        assert.ok(sent[0].body.text.includes('Армия: 610 · 💰 Казна: 420'));
        assert.ok(sent[0].body.text.includes('До хода пороков: 3 дн.'));
        assert.ok(sent[0].body.text.includes('Лень идёт на Кузню'));

        sent.length = 0;
        await bot.handleMessage({ chat: { id: 1001 }, text: '/week@NeuroDeckBot' });
        assert.equal(sent.length, 1);
        assert.ok(sent[0].body.text.includes('Дел за 7 дней: 26 · Сегодня: 4/5'));
        assert.ok(sent[0].body.text.includes('Серия: 12 дн. · ⛓ Цепочек: 2'));
        assert.ok(sent[0].body.text.includes('Логова 3/5'));

        // Idle >= 3d on /week -> Return x2 nudge
        sent.length = 0;
        bot.setBeaconFetcherForTests(async () => ({
            ok: true,
            fresh: false,
            idleDays: 4,
            lines: [],
            meta: { mp: 2, wk: 5, lairs: 3, dtw: 2, streak: 0, doneToday: 0, plannedToday: 5, wkDeeds: 3, chains: 1 }
        }));
        await bot.handleMessage({ chat: { id: 1001 }, text: '/week' });
        assert.equal(sent.length, 1);
        assert.ok(sent[0].body.text.includes('×2 хода'), 'idle user gets Return x2 nudge');
        assert.ok(sent[0].body.text.includes('4 дн. назад'));

        // Unknown command with @BotName stays silent
        sent.length = 0;
        await bot.handleMessage({ chat: { id: 1001 }, text: '/unknown@NeuroDeckBot' });
        assert.equal(sent.length, 0);
    } finally {
        bot.setBeaconFetcherForTests(origFetch);
        fs.rmSync(process.env.ND_BOT_DATA_DIR, { recursive: true, force: true });
    }
});

test('Wave 6 C3 Long-Campaign Stress: Maps 1->4 across all pacts, biomes & Iron Vow keep save <= 4096 B and invariants intact', () => {
    const D = require('../js/campaign3/c3-data.js');
    const M = require('../js/campaign3/c3-model.js');
    const dayAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

    let day = '2026-01-05';
    let s = M.newState(day);
    const pacts = ['frost', 'tithe', 'duel'];
    const seenBiomes = new Set();

    for (let mapIdx = 1; mapIdx <= 4; mapIdx++) {
        if (mapIdx > 1) {
            s.done = true;
            s.victory = { wk: s.wk + 1, d: s.day };
            s = M.newMap(s, pacts[(mapIdx - 2) % pacts.length], 'Опора ' + mapIdx);
            assert.equal(s.mp, mapIdx);
            assert.equal(s.cyc, mapIdx - 1);
            assert.ok(s.bio, 'Map ' + mapIdx + ' assigns a biome');
            seenBiomes.add(s.bio);
        }
        if (mapIdx === 4) {
            const iv = M.enableIronVow(s);
            assert.equal(iv.ok, true, 'Iron Vow enabled on Map 4 wk 0');
            assert.equal(M.isIronVow(s), true);
        }
        for (let w = 0; w < 14; w++) {
            for (let dd = 0; dd < 7; dd++) {
                day = dayAdd(day, 1);
                for (let h = 0; h < 4; h++) {
                    if ((w + dd + h) % 2 === 0) M.applyDeed(s, { sphere: D.SPHERES[h], rank: 'A', streak: 10 });
                    else if (dd === 6 && h === 3) M.applyDeed(s, { sphere: D.SPHERES[h], miss: true });
                }
                if (dd === 0) {
                    for (let h = 0; h < 4; h++) {
                        M.buyHall(s, h);
                        M.buildTownHall(s, h);
                        M.buildDwelling(s, h, 't2');
                        M.buildDwelling(s, h, 't3');
                        M.hireAll(s, h);
                    }
                    if (w === 2 && mapIdx >= 2) M.setEdict(s, 0, 'tax');
                    if (w === 3) M.openTradeRoute(s, 0, 1);
                    if (w === 4) M.buyUpgrade(s, 'wpn');
                }
                const rec = M.recommendedMove(s);
                if (rec && rec.kind === 'move' && rec.h != null && rec.to != null) M.travel(s, rec.h, rec.to);
                M.dayEnd(s, day);
            }
            M.weekEnd(s);
            const bytes = Buffer.byteLength(JSON.stringify(s), 'utf8');
            assert.ok(bytes <= 4096, 'Map ' + mapIdx + ' wk ' + s.wk + ' save ' + bytes + ' B > 4096 B');
            assert.equal(s.own.length, 33);
            assert.equal(s.seen.length, 33);
            assert.ok(Number.isFinite(s.res.g) && s.res.g >= 0);
            s.heroes.forEach((hr) => {
                assert.ok(Number.isFinite(hr.xp) && hr.xp >= 0);
                D.UNIT_KEYS.forEach((k) => {
                    const cnt = hr.army[k] || 0;
                    assert.ok(Number.isFinite(cnt) && cnt >= 0);
                });
            });
            const meta = M.buildBeaconMeta(s);
            assert.equal(meta.mp, mapIdx);
            assert.ok(meta.dtw >= 1 && meta.dtw <= 7);
            if (s.done) break;
        }
    }
    assert.equal(seenBiomes.size, 3, 'Maps 2-4 cycle through all 3 biomes');
    assert.equal(s.hof.length, 3, 'Hall of Fame records all 3 prior victories');
});

test('Wave 6 CSS Debt: zIndexLiterals=0, rgbaLiterals cut >50%, no self-referencing CSS tokens', () => {
    const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'css-lint.baseline.json'), 'utf8'));
    assert.equal(base.zIndexLiterals, 0, 'all z-index literals eliminated');
    assert.ok(base.rgbaLiterals <= 250, 'rgbaLiterals <= 250 (was 508)');
    assert.ok(base.hexLiterals <= 30, 'hexLiterals <= 30 (was 59)');
    const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
    const selfRefs = [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*[^;]*var\(\1\)/g)];
    assert.equal(selfRefs.length, 0, 'zero self-referencing CSS variables');
});
