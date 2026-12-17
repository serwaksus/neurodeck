'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 8 Audit Fix 1: buildBeaconMeta emits 1-based human week (>= 1) and bot /kingdom guards legacy wk=0', async () => {
    const D = require('../js/campaign3/c3-data.js');
    D.setWorld(JSON.parse(read('config/c3-world.v1.json')));
    const M = require('../js/campaign3/c3-model.js');

    const fresh = M.newState('2026-12-14'); // wk = 0 internally -> Week 1 for users
    const meta = M.buildBeaconMeta(fresh);
    assert.equal(meta.wk, 1, 'Week 1 (s.wk=0) reports wk=1, never Неделя 0');

    const s5 = M.newState('2026-12-14');
    s5.wk = 4;
    assert.equal(M.buildBeaconMeta(s5).wk, 5, 's.wk=4 reports Week 5');

    process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'test-token';
    const bot = require('../bot/polling.js');
    const sent = [];
    bot.setApiForTests(async (method, body) => { sent.push({ method, body }); return {}; });
    bot.setBeaconFetcherForTests(async () => ({
        ok: true,
        fresh: true,
        idleDays: 0,
        lines: [],
        meta: { mp: 1, wk: 0, towns: 4, lairs: 0, g: 40, pow: 100, ap: 0, dtw: 7 }
    }));
    await bot.handleMessage({ chat: { id: 8801 }, text: '/kingdom' });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].body.text.includes('Неделя 1'), 'bot /kingdom clamps legacy wk=0 to Неделя 1');
    assert.ok(!sent[0].body.text.includes('Неделя 0'), 'bot /kingdom never displays Неделя 0');
});

test('Wave 8 Audit Fix 2 & 3: widget pending excludes skipped habits (no false reminder nag) and ai-oracle wkDeeds bounds future dates', async () => {
    const sentCmds = [];
    const sandbox = {
        console,
        Date,
        Promise,
        setTimeout,
        clearTimeout,
        localStorage: {
            _d: { nd_native_rem_v1: JSON.stringify({ enabled: true, hour: 21, min: 0 }) },
            getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
            setItem(k, v) { this._d[k] = String(v); }
        },
        document: { hidden: false, getElementById() { return null; }, addEventListener() {} },
        addEventListener() {},
        __TAURI_INTERNALS__: {
            async invoke(cmd, args) { sentCmds.push({ cmd, args }); return {}; }
        }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/smart-habits.js') + '\n' + read('js/native-bridge.js'), sandbox);
    const api = sandbox.NDNative;
    const today = '2026-12-17';
    const tsToday = Date.parse('2026-12-17T10:00:00+03:00');
    const getDayKey = (ts) => new Date((Number(ts) || tsToday) + 3 * 3600000).toISOString().slice(0, 10);

    const cards = [
        { id: 1, name: 'Зарядка', stat: 'str', meta: '⚔ 15 мин · утро', lastCompletedAt: tsToday },
        { id: 2, name: 'Чтение', stat: 'int', meta: '⚔ 15 мин · вечер', lastFailDay: today }
    ];
    const p = api.buildWidgetPayload(cards, { dayStreak: 5, cardHistory: {} }, null, today, getDayKey, null);
    assert.equal(p.done, 1);
    assert.equal(p.total, 2);
    assert.equal(p.pending, 0, 'skipped habit does not count as pending');
    assert.equal(p.items[0].id, 1, 'completed habit ranks ahead of skipped habit');
    assert.ok(p.items[1].name.startsWith('✕ '), 'skipped habit clearly marked with ✕ prefix');

    api.init({
        getCards: () => cards,
        getHero: () => ({ dayStreak: 5, cardHistory: {} }),
        getC3State: () => null,
        getDayKey,
        getSched: () => null
    });
    sentCmds.length = 0;
    await api.syncReminders();
    const remCall = sentCmds.find((c) => c.cmd === 'schedule_reminders');
    assert.ok(remCall && !remCall.args.config.title.includes('Осталось дел:'), 'reminder does not falsely nag about skipped habit');

    // ai-oracle wkDeeds upper-bound check
    const aiSrc = read('js/ai-oracle.js');
    assert.ok(aiSrc.includes('ts >= cutoffTs && ts <= todayTs'), 'ai-oracle wkDeeds excludes future-dated keys');
});

test('Wave 8 UX & CSS Contracts: chain jump toast, task filter strip (4+ tasks), unified Escape closer & tightened CSS debt', () => {
    const appSrc = read('js/app.js');
    const html = read('index.html');
    const base = JSON.parse(read('tools/css-lint.baseline.json'));

    assert.ok(appSrc.includes('function scrollToCard(cardId)'), 'scrollToCard helper present');
    assert.ok(appSrc.includes("var _chainAct = (_nextStackCard && _nextStackCard.afterCardId != null"), 'completeCard attaches 1-tap chain jump action to toast');
    assert.ok(html.includes('id="tasksFilterBar" hidden'), '#tasksFilterBar present and hidden by default (0px visual drift on empty seed)');
    assert.ok(appSrc.includes('if (!active || active.length < 4)'), 'task filter bar only appears for 4+ tasks');
    assert.ok(appSrc.includes("case 'set-task-filter': setTaskFilter"), 'set-task-filter wired');
    assert.ok(appSrc.includes("'#c3PromptSheet'") && appSrc.includes("'#c3Dossier'") && appSrc.includes("'.ndai-modal.is-open'"), 'Escape closes C3 and AI modals');

    assert.equal(base.zIndexLiterals, 0, 'zIndexLiterals stays at 0');
    assert.ok(base.rgbaLiterals <= 170, 'rgbaLiterals substantially reduced (got ' + base.rgbaLiterals + ')');
    assert.ok(base.hexLiterals <= 27, 'hexLiterals <= 27 (got ' + base.hexLiterals + ')');
    assert.ok(base.inlineStylesInJs <= 20, 'inlineStylesInJs <= 20 (got ' + base.inlineStylesInJs + ')');
});
