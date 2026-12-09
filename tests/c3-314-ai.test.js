'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const proxy = require('../service/nd-ai-proxy/server.cjs');
const NDAI = require('../js/ai-oracle.js');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');

function makeTgInitData(botToken, userObj, authDate) {
    const params = new URLSearchParams();
    params.set('auth_date', String(authDate || Math.floor(Date.now() / 1000)));
    params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
    params.set('user', JSON.stringify(userObj));
    const pairs = [...params.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const dataCheck = pairs.map(([k, v]) => k + '=' + v).join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken, 'utf8').digest();
    const hash = crypto.createHmac('sha256', secret).update(dataCheck, 'utf8').digest('hex');
    params.set('hash', hash);
    return params.toString();
}

function httpReq(port, method, urlPath, headers, bodyObj) {
    return new Promise((resolve, reject) => {
        const body = bodyObj !== undefined ? (typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj)) : '';
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: urlPath,
            method,
            headers: Object.assign(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}, headers || {})
        }, (res) => {
            let text = '';
            res.on('data', (c) => { text += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(text); } catch (e) {}
                resolve({ status: res.statusCode, headers: res.headers, text, json });
            });
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

test('3.14 Proxy: verifyTelegramInitData HMAC-SHA256 валидирует подпись, user.id и срок давности', () => {
    const tok = '123456:TEST_BOT_TOKEN_SECRET';
    const now = 1796760000;
    const valid = makeTgInitData(tok, { id: 777888, username: 'lord' }, now - 60);
    const rOk = proxy.verifyTelegramInitData(valid, tok, { nowSec: now });
    assert.equal(rOk.ok, true);
    assert.equal(rOk.userId, '777888');

    const rBadTok = proxy.verifyTelegramInitData(valid, 'wrong-token', { nowSec: now });
    assert.equal(rBadTok.ok, false);
    assert.equal(rBadTok.reason, 'sig_mismatch');

    const expired = makeTgInitData(tok, { id: 777888 }, now - 90000);
    const rExp = proxy.verifyTelegramInitData(expired, tok, { nowSec: now });
    assert.equal(rExp.ok, false);
    assert.equal(rExp.reason, 'expired');
});

test('3.14 Proxy: CORS allowlist, extractJsonObject и жёсткая санитизация 4 ролей', () => {
    assert.equal(proxy.isOriginAllowed('https://serwaksus.github.io'), true);
    assert.equal(proxy.isOriginAllowed('http://127.0.0.1:4173'), true);
    assert.equal(proxy.isOriginAllowed('https://evil.example'), false);

    const fenced = '```json\n{"taunt":"Слабак!","orders":{"1":"e_flank","2":"HACK_ILLEGAL","3":"e_iron"},"reason":"Фланг открыт"}\n```';
    const parsed = proxy.extractJsonObject(fenced);
    const cmd = proxy.sanitizeRoleOutput('commander', parsed, fenced);
    assert.equal(cmd.taunt, 'Слабак!');
    assert.deepEqual(cmd.orders, { 1: 'e_flank', 3: 'e_iron' }, 'нелегальный ID приказа обязан отбрасываться');

    const frg = proxy.sanitizeRoleOutput('forge', {
        reply: 'Сделаем короче',
        ready: true,
        proposal: { name: 'Зарядка 5 минут', duration: 999, timeOfDay: 'ночь', triggerRule: 'После кофе', why: 'Меньше трения' }
    }, '');
    assert.equal(frg.ready, true);
    assert.equal(frg.proposal.duration, 90);
    assert.equal(frg.proposal.timeOfDay, 'утро');

    const sp = proxy.sanitizeRoleOutput('spirit', { line: '«Тень отступила перед волей.»' }, '');
    assert.equal(sp.line, 'Тень отступила перед волей.');
});

test('3.14 Proxy HTTP: healthz, CORS, auth (PIN + TG whitelist), роли, 413 и rate-limit 429', async () => {
    const botToken = '999999:UNIT_TEST_TOKEN';
    const pin = 'super-secret-pin-99';
    const handler = proxy.createHandler({
        botToken,
        pin,
        allowedTgIds: ['424242'],
        ratePerMin: 3,
        ratePerDay: 10,
        llmCall: async (spec, role) => {
            if (role === 'advisor') return { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', content: JSON.stringify({ verdict: 'Держи строй', habitAction: 'Закрой Зарядку', mapMove: 'Возьми Шахту', weekOrder: 'Ни шагу назад', focusCardName: 'Зарядка' }) };
            if (role === 'commander') return { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', content: JSON.stringify({ taunt: 'Твоя среда слаба', orders: { 1: 'e_flank', 2: 'e_crush', 3: 'e_frenzy' }, reason: 'Удар по пустому флангу' }) };
            if (role === 'spirit') return { model: 'nvidia/nemotron-3.5-bolt-e4b', content: JSON.stringify({ line: 'Клинок закалён дисциплиной.' }) };
            return { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', content: JSON.stringify({ reply: 'Почему сорвался?', ready: false, proposal: null }) };
        }
    });
    const srv = http.createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    try {
        const hz = await httpReq(port, 'GET', '/healthz', { Origin: 'https://serwaksus.github.io' });
        assert.equal(hz.status, 200);
        assert.equal(hz.headers['access-control-allow-origin'], 'https://serwaksus.github.io');

        const opt = await httpReq(port, 'OPTIONS', '/v1/oracle', { Origin: 'https://serwaksus.github.io' });
        assert.equal(opt.status, 204);

        const noAuth = await httpReq(port, 'POST', '/v1/oracle', {}, { role: 'ping' });
        assert.equal(noAuth.status, 401);

        const badTg = makeTgInitData(botToken, { id: 111111 });
        const wrongUser = await httpReq(port, 'POST', '/v1/oracle', { 'X-TG-Init-Data': badTg }, { role: 'ping' });
        assert.equal(wrongUser.status, 401, 'чужой Telegram user_id обязан получить 401');

        const goodTg = makeTgInitData(botToken, { id: 424242 });
        const tgPing = await httpReq(port, 'POST', '/v1/oracle', { 'X-TG-Init-Data': goodTg }, { role: 'ping' });
        assert.equal(tgPing.status, 200);
        assert.equal(tgPing.json.auth, 'telegram');
        assert.equal(tgPing.json.tgUserId, '424242');

        const adv = await httpReq(port, 'POST', '/v1/oracle', { 'X-ND-AI-Pin': pin }, { role: 'advisor', payload: { day: '2026-12-08' } });
        assert.equal(adv.status, 200);
        assert.equal(adv.json.data.focusCardName, 'Зарядка');

        const cmd = await httpReq(port, 'POST', '/v1/oracle', { 'X-ND-AI-Pin': pin }, { role: 'commander', payload: {} });
        assert.equal(cmd.status, 200);
        assert.equal(cmd.json.data.orders['1'], 'e_flank');

        const sp = await httpReq(port, 'POST', '/v1/oracle', { 'X-ND-AI-Pin': pin }, { role: 'spirit', payload: {} });
        assert.equal(sp.status, 200);
        assert.equal(sp.json.data.line, 'Клинок закалён дисциплиной.');

        // 4-й запрос в ту же минуту → 429
        const rl = await httpReq(port, 'POST', '/v1/oracle', { 'X-ND-AI-Pin': pin }, { role: 'spirit', payload: {} });
        assert.equal(rl.status, 429);

        // Тело > 24 KiB → 413
        const big = await httpReq(port, 'POST', '/v1/oracle', { 'X-ND-AI-Pin': pin }, 'x'.repeat(30000));
        assert.equal(big.status, 413);
    } finally {
        await new Promise((r) => srv.close(r));
    }
});

test('3.14 Proxy Native Mode: 0-клик доступ с официального Origin, защита от подделки TG и per-IP лимит', async () => {
    const botToken = '999999:NATIVE_TEST_TOKEN';
    const handler = proxy.createHandler({
        botToken,
        pin: 'fallback-pin-99',
        nativeOpen: true,
        ratePerMin: 20,
        ratePerDay: 100,
        rateIpMin: 2,
        rateIpDay: 10,
        llmCall: async () => ({ model: 'nvidia/nemotron-3.5-bolt-e4b', content: JSON.stringify({ line: 'Тьма отступает.' }) })
    });
    const srv = http.createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    try {
        // 1. Без Origin (чужой curl) → 401
        const noOrig = await httpReq(port, 'POST', '/v1/oracle', {}, { role: 'ping' });
        assert.equal(noOrig.status, 401);

        // 2. Чужой Origin → 401
        const badOrig = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://evil.example' }, { role: 'ping' });
        assert.equal(badOrig.status, 401);

        // 3. Официальный Origin без PIN → 200 (native)
        const okNative = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-Real-IP': '10.0.0.1' }, { role: 'ping' });
        assert.equal(okNative.status, 200);
        assert.equal(okNative.json.auth, 'native');

        // 4. Официальный Origin + валидная подпись Telegram → 200 (telegram-native)
        const goodTg = makeTgInitData(botToken, { id: 555666 });
        const okTg = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-TG-Init-Data': goodTg, 'X-Real-IP': '10.0.0.1' }, { role: 'ping' });
        assert.equal(okTg.status, 200);
        assert.equal(okTg.json.auth, 'telegram-native');
        assert.equal(okTg.json.tgUserId, '555666');

        // 5. Поддельный X-TG-Init-Data даже с официальным Origin → 401!
        const forgedTg = makeTgInitData('wrong-bot-token', { id: 555666 });
        const rejTg = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-TG-Init-Data': forgedTg }, { role: 'ping' });
        assert.equal(rejTg.status, 401);

        // 6. Per-IP лимит (rateIpMin=2): 3-й запрос с того же IP → 429, другой IP → 200
        const r1 = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-Real-IP': '1.2.3.4' }, { role: 'spirit', payload: {} });
        const r2 = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-Real-IP': '1.2.3.4' }, { role: 'spirit', payload: {} });
        const r3 = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-Real-IP': '1.2.3.4' }, { role: 'spirit', payload: {} });
        const rOther = await httpReq(port, 'POST', '/v1/oracle', { Origin: 'https://serwaksus.github.io', 'X-Real-IP': '5.6.7.8' }, { role: 'spirit', payload: {} });
        assert.equal(r1.status, 200);
        assert.equal(r2.status, 200);
        assert.equal(r3.status, 429);
        assert.equal(r3.json.error, 'rate_ip_min');
        assert.equal(rOther.status, 200);
    } finally {
        await new Promise((r) => srv.close(r));
    }
});

test('3.14 Client NDAI: чистый старт 0 px, URL|PIN парсер, строгий HTTPS и кэш всех ролей', async () => {
    const store = {};
    global.localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    };
    NDAI.clearConfig();
    assert.equal(NDAI.isConfigured(), false);
    assert.equal(NDAI.advisorCardHtml(), '', 'на чистом старте Советник даёт 0 px (пустая строка)');
    assert.equal(NDAI.chronicleHtml(), '', 'на чистом старте ИИ-Летописец даёт 0 px');

    assert.equal(NDAI.normalizeUrl('http://remote-insecure.example/ai'), '');
    assert.equal(NDAI.normalizeUrl('javascript:alert(1)'), '');
    assert.equal(NDAI.normalizeUrl('https://ok.example/nd-ai/'), 'https://ok.example/nd-ai');

    const split = NDAI.parseSetupInput('https://ok.example/nd-ai|mypin1234', '');
    assert.equal(split.url, 'https://ok.example/nd-ai');
    assert.equal(split.pin, 'mypin1234');

    NDAI.setConfig({ url: split.url, pin: split.pin, enabled: true });
    assert.equal(NDAI.isConfigured(), true);
    assert.equal(NDAI.isEnabled('advisor'), true);

    let spoken = '';
    NDAI.init({
        getCards: () => [{ id: 10, name: 'Зарядка', stat: 'str', rank: 'B', streak: 2, lastCompletedDate: '' }],
        getHero: () => ({ level: 5 }),
        getDayKey: () => '2026-12-08',
        spiritSay: (t) => { spoken = t; }
    });

    global.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        if (body.role === 'advisor') {
            return { ok: true, status: 200, json: async () => ({ ok: true, model: 'nvidia/nemotron-3.5-lightning-30b-a3b', data: { verdict: 'Тело отстаёт', habitAction: 'Закрой Зарядку', mapMove: 'Укрепи бастион', weekOrder: 'Сталь куётся утром', focusCardName: 'Зарядка' } }) };
        }
        if (body.role === 'spirit') {
            return { ok: true, status: 200, json: async () => ({ ok: true, model: 'nvidia/nemotron-3.5-bolt-e4b', data: { line: 'Цитадель дрогнула под твоим шагом.' } }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, data: {} }) };
    };

    const adv = await NDAI.requestAdvisor(true);
    assert.equal(adv.data.verdict, 'Тело отстаёт');
    const html = NDAI.advisorCardHtml();
    assert.ok(html.includes('Тело отстаёт') && html.includes('data-ndai="advisor-focus"'));

    const line = await NDAI.triggerSpirit('battle_win', { node: 'Оплот' });
    assert.equal(line, 'Цитадель дрогнула под твоим шагом.');
    assert.equal(spoken, '«Цитадель дрогнула под твоим шагом.»');
    assert.ok(NDAI.chronicleHtml().includes('Цитадель дрогнула'));

    NDAI.clearConfig();
    delete global.fetch;
    delete global.localStorage;
});

test('3.14 Battle Engine: легальные приказы bt.aiOrders выполняются, нелегальные игнорируются детерминированно', () => {
    const s = M.newState('2026-12-08');
    s.ap[0] = 6;
    const bt = B.createBattle(s, 0, 2, null, [], { mode: 'assault' });
    B.startBattle(bt);
    bt.aiOrders = { 1: 'e_phalanx', 2: 'NOT_A_LEGAL_ORDER', 3: 'e_iron' };
    const r1 = B.stepPhase(bt, 'volley');
    assert.equal(r1.ok, true);
    assert.equal(bt.lastEnemyOrder.id, 'e_phalanx', 'Фаза 1 должна выполнить легальный приказ ИИ');
    if (!r1.done) {
        const r2 = B.stepPhase(bt, 'hold');
        assert.equal(r2.ok, true);
        assert.ok(bt.lastEnemyOrder && bt.lastEnemyOrder.id !== 'NOT_A_LEGAL_ORDER', 'нелегальный ID должен игнорироваться');
    }
});

test('3.14 Интеграционные пины: index.html, sw.js, app.js, campaign3.js, c3-battle-ui.js, c3-runtime.js', () => {
    const root = path.join(__dirname, '..');
    const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
    const c3ui = fs.readFileSync(path.join(root, 'js/ui/campaign3.js'), 'utf8');
    const bui = fs.readFileSync(path.join(root, 'js/ui/c3-battle-ui.js'), 'utf8');
    const rt = fs.readFileSync(path.join(root, 'js/campaign3/c3-runtime.js'), 'utf8');

    assert.ok(idx.includes('js/ai-oracle.js?v=') && idx.includes('css/ai-oracle.css?v=') && idx.includes('id="ndAiSettingsBox"'));
    assert.ok(sw.includes('js/ai-oracle.js?v=') && sw.includes('css/ai-oracle.css?v='));
    assert.ok(app.includes('NDAI.init') && app.includes('ai-forge-card'));
    assert.ok(c3ui.includes('NDAI.advisorCardHtml'));
    assert.ok(bui.includes('NDAI.requestCommanderPlan') && bui.includes('c3tw-ai-taunt'));
    assert.ok(rt.includes('NDAI.chronicleHtml') && rt.includes('NDAI.triggerSpirit'));
});
