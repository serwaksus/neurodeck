'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const APP_SRC = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

function extractFn(src, name) {
    const marker = 'function ' + name + '(';
    const start = src.indexOf(marker);
    assert.ok(start >= 0, 'missing function ' + name);
    let i = src.indexOf('{', start);
    let depth = 0;
    for (; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') {
            depth--;
            if (depth === 0) return src.slice(start, i + 1);
        }
    }
    throw new Error('unterminated ' + name);
}

test('W24.1 failCard does not burn Streak Shield on a Blood Oath card about to be destroyed', () => {
    const fnSrc = extractFn(APP_SRC, 'failCard');
    let oathSkipCalled = false;
    let guardCalled = false;
    const card = { id: 42, name: 'Бег', stat: 'str', streak: 9, lastFailDay: null };
    const ctx = {
        HERO: { streakShields: 2, dailySkips: 0, gold: 20, cardHistory: {} },
        bloodOath: { status: 'active', cardId: 42 },
        window: {},
        findCard: () => card,
        getMSKDayKey: () => '2026-12-17',
        haptic: () => {},
        ndC3Pend: () => {},
        ndGuardDay: () => { guardCalled = true; },
        ndGold: () => {},
        ndGoldNow: () => 20,
        showToast: () => {},
        renderCards: () => {},
        updateHeroUI: () => {},
        renderDashboard: () => {},
        renderStatsView: () => {},
        onBloodOathSkip: () => { oathSkipCalled = true; },
        saveGameState: () => {}
    };
    vm.runInNewContext(fnSrc + '\nfailCard(null, 42);', ctx);
    assert.equal(oathSkipCalled, true, 'onBloodOathSkip must fire');
    assert.equal(guardCalled, false, 'ndGuardDay must NOT run on an oath-broken card');
    assert.equal(ctx.HERO.streakShields, 2, 'streakShields must NOT be consumed when Blood Oath destroys the card');
});

test('W24.2 checkGoalDeadlines sets goal.lastStepAt, expireGhostTasks uses holidayBonus(yesterdayKey), dungeonConfirm cancels prior dialog cleanly', async () => {
    // 1) checkGoalDeadlines sets lastStepAt so showReturnScreen/showWeeklyReport count 0-step failed goals
    const goalFn = extractFn(APP_SRC, 'checkGoalDeadlines');
    const goal = { id: 1, name: 'Пробежать 5 км', deadline: Date.now() - 1000, completed: false, failed: false, gold: 5, lastStepAt: null };
    const gCtx = {
        Date,
        GOALS: [goal],
        _goalCompleteTimers: {},
        clearTimeout,
        ndGold: () => {},
        screenShake: () => {},
        spawnBloodRain: () => {},
        sfxFail: () => {},
        haptic: () => {},
        showToast: () => {},
        spiritSay: () => {},
        renderGoals: () => {},
        updateHeroUI: () => {},
        saveSoon: () => {}
    };
    vm.runInNewContext(goalFn + '\ncheckGoalDeadlines();', gCtx);
    assert.equal(goal.failed, true);
    assert.equal(typeof goal.lastStepAt, 'number');
    assert.ok(goal.lastStepAt > 0, 'checkGoalDeadlines must set lastStepAt on failure');

    // 2) expireGhostTasks checks holidayBonus(yesterdayKey) instead of today
    const ghostFn = extractFn(APP_SRC, 'expireGhostTasks');
    let holidayArg = null;
    let goldDelta = 0;
    const tCtx = {
        Date,
        TASK_TIERS: { normal: { gold: 10, ghostDays: 3, doneGraceDays: 2 } },
        TASKS: [{ id: 1, name: 'Отчёт', tier: 'normal', status: 'ghost', ghostSince: Date.parse('2026-10-30T10:00:00Z') }],
        holidayBonus: (k) => { holidayArg = k; return k === '2026-10-31' ? { ghostsFree: true } : null; },
        getMSKDayKey: (ts) => new Date((ts || Date.now()) + 3 * 3600000).toISOString().slice(0, 10),
        daysBetween: (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000),
        ndC3Pend: () => {},
        ndGold: (d) => { goldDelta += d; },
        goldGain: () => {},
        showToast: () => {},
        pluralRu: () => 'призрак',
        renderTasks: () => {},
        renderDashboard: () => {},
        updateHeroUI: () => {},
        saveSoon: () => {}
    };
    const gRes = vm.runInNewContext(ghostFn + '\nexpireGhostTasks("2026-10-31");', tCtx);
    assert.equal(holidayArg, '2026-10-31', 'expireGhostTasks must pass yesterdayKey to holidayBonus');
    assert.equal(gRes.free, true);
    assert.equal(goldDelta, 0);

    // 3) dungeonConfirm resolves prior open dialog with false and restores original labels
    const confirmBlockStart = APP_SRC.indexOf('var _confirmCleanup = null;');
    assert.ok(confirmBlockStart >= 0);
    const confirmFn = APP_SRC.slice(confirmBlockStart, APP_SRC.indexOf('function updateProgressFill', confirmBlockStart));
    const yesBtn = { textContent: 'Подтвердить', onclick: null };
    const noBtn = { textContent: 'Отмена', onclick: null };
    const overlay = { shown: false, classList: { add() { overlay.shown = true; }, remove() { overlay.shown = false; } } };
    const cCtx = {
        Promise,
        document: {
            getElementById: (id) => ({
                confirmOverlay: overlay,
                confirmTitle: { textContent: '' },
                confirmBody: { innerHTML: '' },
                confirmYes: yesBtn,
                confirmNo: noBtn
            }[id])
        }
    };
    vm.runInNewContext(confirmFn, cCtx);
    const p1 = cCtx.dungeonConfirm('Первый', 'A', 'Да-1', 'Нет-1');
    const p2 = cCtx.dungeonConfirm('Второй', 'B', 'Да-2', 'Нет-2');
    assert.equal(await p1, false, 'overlapping dungeonConfirm must resolve previous promise to false');
    assert.equal(yesBtn.textContent, 'Да-2');
    yesBtn.onclick();
    assert.equal(await p2, true);
    assert.equal(yesBtn.textContent, 'Подтвердить', 'original yes label restored after nested dialogs');
    assert.equal(noBtn.textContent, 'Отмена', 'original no label restored after nested dialogs');
});

test('W24.3 App.js contracts: BackButton closes C3/AI sheets, scheduleModal array cleanup, newGameKeepCards syncs Traditions, v===1 history parity', () => {
    assert.match(APP_SRC, /function closeTopC3Sheet\(\)/);
    assert.match(APP_SRC, /if \(closeTopC3Sheet\(\)\) return;/, 'Telegram BackButton must close open C3/AI sheet before switching view');
    assert.match(APP_SRC, /var _modalTimers = \[\];[\s\S]*while \(_modalTimers\.length\) clearTimeout\(_modalTimers\.pop\(\)\);/);
    assert.match(APP_SRC, /NDC3\.ensure\(\);[\s\S]*NDC3\.setTraditions\(ndTraditionsBySphere\(\), true\);[\s\S]*try \{ localStorage\.removeItem\('neurodeck_onboarding_done'\); \} catch/);
    // v === 1 accepted in ndCanCrownTradition, showReturnScreen, showWeeklyReport
    const v1Matches = APP_SRC.match(/v === true \|\| v === 1 \|\| v === 'done'/g) || [];
    assert.ok(v1Matches.length >= 3, 'v === 1 must be accepted in crownTradition, returnScreen & weeklyReport');

    // Battle CSS token fixes (total-war modal only, 0 drift on static baselines)
    const battleCss = fs.readFileSync(path.join(ROOT, 'css', 'c3-battle.css'), 'utf8');
    assert.ok(battleCss.includes('var(--hairline)') && !battleCss.includes('--hairline-strong'));
    const c3Css = fs.readFileSync(path.join(ROOT, 'css', 'campaign3.css'), 'utf8');
    assert.match(c3Css, /\.c3tw-spbtn\s*\{[\s\S]*var\(--font-body\)/);
});

test('W24.4 bot/polling.js: split-chunk UTF-8 Cyrillic fetchBeacon, /start daily|sunday HH:MM & 0o700/0o600 permissions', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-w24-bot-'));
    // Spin up a local HTTP server that splits a multi-byte Cyrillic UTF-8 character across 2 chunks!
    const payloadBuf = Buffer.from(JSON.stringify({ fresh: true, lines: ['⚔ Оплот Рассеянности ждёт штурма'], meta: { mp: 1, wk: 2 } }), 'utf8');
    // Find a multi-byte UTF-8 sequence (> 0x7f) and split right in the middle of the 2-byte char
    let splitIdx = -1;
    for (let i = 0; i < payloadBuf.length - 1; i++) {
        if ((payloadBuf[i] & 0xe0) === 0xc0 && (payloadBuf[i + 1] & 0xc0) === 0x80) {
            splitIdx = i + 1;
            break;
        }
    }
    assert.ok(splitIdx > 0, 'must find 2-byte UTF-8 boundary');

    const srv = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.write(payloadBuf.subarray(0, splitIdx));
        setTimeout(() => {
            res.end(payloadBuf.subarray(splitIdx));
        }, 10);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;

    const prevToken = process.env.TELEGRAM_BOT_TOKEN;
    const prevData = process.env.ND_BOT_DATA_DIR;
    const prevBeacon = process.env.ND_BEACON_URL;
    process.env.TELEGRAM_BOT_TOKEN = 'test-w24-token';
    process.env.ND_BOT_DATA_DIR = tmpDir;
    process.env.ND_BEACON_URL = 'http://127.0.0.1:' + port;
    const botPath = path.join(ROOT, 'bot', 'polling.js');
    delete require.cache[require.resolve(botPath)];
    const bot = require(botPath);

    try {
        // 1) Split UTF-8 chunk decoding in fetchBeacon must not produce replacement char \uFFFD
        const res = await bot.fetchBeacon('123456');
        assert.ok(res && res.fresh);
        assert.equal(res.lines[0], '⚔ Оплот Рассеянности ждёт штурма');
        assert.equal(res.lines[0].includes('\uFFFD'), false, 'split UTF-8 byte must decode cleanly without mojibake');

        // 2) Combined /start sunday 19:30 sets both mode & time in one command
        const sent = [];
        bot.setApiForTests(async (m, b) => { sent.push({ m, b }); return {}; });
        await bot.handleMessage({ chat: { id: 777001 }, text: '/start sunday 19:30' });
        const db = bot.loadChats();
        assert.equal(db['777001'].mode, 'sunday');
        assert.equal(db['777001'].hour, 19);
        assert.equal(db['777001'].minute, 30);
        assert.match(sent[0].b.text, /по воскресеньям в 19:30 МСК/);

        // 3) Second save creates .bak with 0o600 permissions
        await bot.handleMessage({ chat: { id: 777001 }, text: '/start daily 08:15' });
        const db2 = bot.loadChats();
        assert.equal(db2['777001'].mode, 'daily');
        assert.equal(db2['777001'].hour, 8);
        assert.equal(db2['777001'].minute, 15);
        const bakStat = fs.statSync(path.join(tmpDir, 'chats.json.bak'));
        assert.equal(bakStat.mode & 0o077, 0, 'chats.json.bak must be 0o600');
    } finally {
        srv.close();
        delete require.cache[require.resolve(botPath)];
        if (prevToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevToken;
        if (prevData === undefined) delete process.env.ND_BOT_DATA_DIR; else process.env.ND_BOT_DATA_DIR = prevData;
        if (prevBeacon === undefined) delete process.env.ND_BEACON_URL; else process.env.ND_BEACON_URL = prevBeacon;
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('W24.5 Version v3.37.0 & SW pin >= 231 contracts', () => {
    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const verTuple = (v) => String(v).split('.').map(Number);
    const ge = (a, b) => a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])));
    assert.ok(ge(verTuple(tauriConf.version), [3, 37, 0]), 'tauri.conf.json version >= 3.37.0');
    const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const cm = cargo.match(/^version\s*=\s*"(\d+\.\d+\.\d+)"/m);
    assert.ok(cm && cm[1] === tauriConf.version);
    const nb = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    assert.ok(nb.includes("'" + tauriConf.version + "'"));
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const sm = sw.match(/nd-shell-v(\d+)/);
    assert.ok(sm && Number(sm[1]) >= 231, 'sw.js shell pin >= 231');
});
