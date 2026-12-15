'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadC3() {
    const D = require('../js/campaign3/c3-data.js');
    const world = JSON.parse(read('config/c3-world.v1.json'));
    D.setWorld(world);
    const M = require('../js/campaign3/c3-model.js');
    const B = require('../js/campaign3/c3-battle.js');
    return { D, M, B };
}

test('P0-1: completeCard(null, id) guards missing event & target without TypeError', () => {
    const app = read('js/app.js');
    const m = app.match(/function completeCard\(e,\s*id\)\s*\{[\s\S]*?const x\s*=[^\n]+/);
    assert.ok(m, 'completeCard signature found');
    assert.ok(m[0].includes('if (e && e.stopPropagation) e.stopPropagation()'), 'must guard e.stopPropagation');
    assert.ok(m[0].includes('e && e.target'), 'must guard e.target');
    assert.ok(m[0].includes('window.innerWidth'), 'must fallback coordinates when invoked from widget');
});

test('P0-3: tauri.conf.json uses https://tauri.localhost & ai-oracle recognizes native runtime', () => {
    const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
    assert.equal(cfg.app.windows[0].useHttpsScheme, true, 'Android WebView must run on https://tauri.localhost');
    assert.ok(String(cfg.app.security.csp).includes("media-src 'self' data: blob:"), 'CSP includes media-src');

    const store = new Map();
    const sandbox = {
        location: { origin: 'https://tauri.localhost' },
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        Date, JSON, Object, Array, String, Number, Boolean, Error, Promise, Math, RegExp
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/ai-oracle.js'), sandbox);
    assert.equal(sandbox.NDAI.isConfigured(), true, 'NDAI must be configured on https://tauri.localhost without PIN');
});

test('P0-4: syncAfterVpsClaim exists, vps-claim uses it, and vps-pair avoids overwriting cloud from empty deck', () => {
    const storage = read('js/storage.js');
    const app = read('js/app.js');
    assert.ok(storage.includes('function syncAfterVpsClaim()'), 'syncAfterVpsClaim must exist in storage.js');
    assert.ok(storage.includes('if (FORGED.length === 0) {'), 'syncAfterVpsClaim handles empty local device');
    assert.ok(app.includes("case 'vps-claim':") && app.includes('syncAfterVpsClaim()'), 'vps-claim must call syncAfterVpsClaim()');
    const pairCase = app.match(/case 'vps-pair':[^\n]+/);
    assert.ok(pairCase && pairCase[0].includes('if (FORGED.length > 0) saveToCloud()'), 'vps-pair must not overwrite cloud when FORGED is empty');
    const remCase = app.match(/case 'native-rem-save':[^\n]+/);
    assert.ok(remCase && remCase[0].includes('Number.isFinite(_h)'), '00:xx hour must not fall back to 21');
});

test('P0-5 & P1-10: android.yml covers app code paths and fails fast without ANDROID_KEYSTORE_B64 on main/tags', () => {
    const yml = read('.github/workflows/android.yml');
    for (const p of ["'js/**'", "'css/**'", "'index.html'", "'config/**'", "'assets/**'", "'tools/build-site.cjs'"]) {
        assert.ok(yml.includes(p), 'android.yml paths must include ' + p);
    }
    assert.ok(yml.includes("refs/heads/main") && yml.includes("ANDROID_KEYSTORE_B64"), 'main/tag builds require persistent keystore');
    assert.ok(yml.includes('exit 1'), 'missing release keystore on main/tags must fail the workflow');
});

test('P1-1: calcRelicBonuses accepts STATS { value } objects and setRelics preserves totemCount', () => {
    const { M } = loadC3();
    const objStats = {
        str: { value: 20 }, end: { value: 20 }, int: { value: 20 },
        cha: { value: 20 }, wil: { value: 20 }, agi: { value: 20 }
    };
    const flatStats = { str: 20, end: 20, int: 20, cha: 20, wil: 20, agi: 20 };
    const eq = { weapon: { id: 'axeMoon' } };
    const rbObj = M.calcRelicBonuses(eq, {}, 'wolf', objStats);
    const rbFlat = M.calcRelicBonuses(eq, {}, 'wolf', flatStats);
    assert.deepEqual(rbObj.wStats, rbFlat.wStats);
    assert.ok(rbObj.wStats.atk > 0 && rbObj.wStats.def > 0 && rbObj.wStats.spwr > 0 && rbObj.wStats.lead > 0);

    assert.equal(rbObj.totemCount, 1);
    assert.equal(rbObj.activeCount, 2);
    const applied = M.setRelics(rbObj);
    assert.equal(applied.totemCount, 1);
    assert.equal(applied.activeCount, 2);
    M.setRelics(null);

    const rt = read('js/campaign3/c3-runtime.js');
    assert.ok(rt.includes("typeof STATS !== 'undefined' ? STATS"), 'c3-runtime must pass STATS to calcRelicBonuses');
    const app = read('js/app.js');
    const poolGrowth = app.match(/function checkAttributePoolGrowth[\s\S]*?function renderStats/);
    assert.ok(poolGrowth && poolGrowth[0].includes('ndC3SyncRelics(true)'), 'attribute level-up must refresh C3 relic stats');
});

test('P1-2: setTactic preserves extraMor and oathBroken morale penalty', () => {
    const { M, B } = loadC3();
    const s = M.newState('2026-10-05');
    s.heroes[0].army = { t1: 12, t2: 6 };
    s.fsb = 1; // focusBreach -> extraMor +15
    s.po = { h: 0, tier: 't1', cid: 101, miss: 1 }; // oathBroken on t1 -> -20 morale
    const bt = B.createBattle(s, 0, 1, 'rush', null, {});
    assert.equal(bt.extraMor, 15);
    assert.equal(bt.oathBroken, true);
    assert.equal(bt.oathTier, 't1');
    const morBefore = bt.pRegs.map((r) => r.morale);

    // Switching tactic to formation and back to rush WITH s must keep extraMor + oathTier intact
    B.setTactic(bt, 'formation', s);
    B.setTactic(bt, 'rush', s);
    const morAfterBack = bt.pRegs.map((r) => r.morale);
    assert.deepEqual(morAfterBack, morBefore, 'switching tactic back to rush must preserve exact morale with extraMor + oathTier');

    // Compare against a clean state without oathBroken/focusBreach: t1 morale differs strictly
    const sClean = M.newState('2026-10-05');
    sClean.heroes[0].army = { t1: 12, t2: 6 };
    const btClean = B.createBattle(sClean, 0, 1, 'rush', null, {});
    B.setTactic(btClean, 'formation', sClean);
    B.setTactic(btClean, 'rush', sClean);
    const t1Dirty = bt.pRegs.find((r) => r.tier === 't1');
    const t1Clean = btClean.pRegs.find((r) => r.tier === 't1');
    assert.notEqual(t1Dirty.morale, t1Clean.morale, 'oathBroken + extraMor must still be reflected after setTactic');
});

test('P1-3: trap Evo B tracks manaGain in battle outcome and settleBattleMana nets spellCost - manaGain', () => {
    const { M, B } = loadC3();
    const s = M.newState('2026-10-05');
    s.heroes[1].army = { t1: 20, t2: 12 };
    s.heroes[1].node = 8; // mind hero home town adjacent to node 9
    s.own = s.own.slice(0, 9) + '3' + s.own.slice(10); // hostile enemy node
    s.ue = [null, 'b', null, null]; // Hero 1 (mind) ult Evo B: Контрудар ума (+1 mana)
    s.mpw = 2; // 2 mana
    s.ap = [6, 6, 6, 6];
    const bt = B.createBattle(s, 1, 9, 'rush', null, {});
    B.startBattle(bt);
    const abRes = B.useAbility(bt, 0);
    assert.equal(abRes.ok, true, 'mind ult Evo B ok: ' + JSON.stringify(abRes));
    assert.equal(bt.manaGain, 1, 'trap Evo B must increment bt.manaGain');
    assert.equal(bt.spellCost, 0, 'no spell cast yet');
    const phaseOrders = { 1: 'charge', 2: 'breakthrough', 3: 'allout' };
    while (bt.phase < 4) {
        const sr = B.stepPhase(bt, phaseOrders[bt.phase]);
        assert.equal(sr.ok, true, 'stepPhase ok: ' + JSON.stringify(sr));
    }
    assert.equal(bt.phase, 4);
    assert.equal(bt.outcome.manaGain, 1);

    // Commit battle via M.engageManual with manual outcome: net mana spend = spellCost(0) - manaGain(1) -> grants +1 mana
    const manaBefore = M.mana(s);
    const res = M.engageManual(s, 1, 9, 'rush', bt.outcome);
    assert.equal(res.ok, true, 'engageManual 1 ok: ' + JSON.stringify(res));
    assert.equal(M.mana(s), manaBefore + 1, 'net mana must increase by +1 when spellCost=0 and manaGain=1');

    // Also verify when spellCost=1 and manaGain=1 -> net 0 mana spent
    const s2 = M.newState('2026-10-05');
    s2.heroes[1].army = { t1: 20, t2: 12 };
    s2.heroes[1].node = 8;
    s2.own = s2.own.slice(0, 9) + '3' + s2.own.slice(10);
    s2.mpw = 2;
    s2.ap = [6, 6, 6, 6];
    const outNet0 = Object.assign({}, bt.outcome, { spellCost: 1, manaGain: 1 });
    const res2 = M.engageManual(s2, 1, 9, 'rush', outNet0);
    assert.equal(res2.ok, true, 'engageManual 2 ok: ' + JSON.stringify(res2));
    assert.equal(M.mana(s2), 2, 'net mana change must be 0 when spellCost=1 and manaGain=1');
});

test('P1-4: esc() escapes quotes and angle brackets', () => {
    const app = read('js/app.js');
    const m = app.match(/function esc\(s\)\s*\{[^\n]+\}/);
    assert.ok(m, 'esc function found');
    const sandbox = {};
    vm.runInNewContext(m[0] + '; globalThis.esc = esc;', sandbox);
    assert.equal(sandbox.esc('a"b\'c<>&'), 'a&quot;b&#39;c&lt;&gt;&amp;');
    assert.equal(sandbox.esc(null), '');
});

test('P1-5 & P2-10: Android Kotlin plugin uses Europe/Moscow, merges pending, uses monochrome icon, drops exported COMPLETE_HABIT', () => {
    const manifest = read('src-tauri/plugins/neurodeck-android/android/src/main/AndroidManifest.xml');
    assert.ok(!manifest.includes('ru.neurodeck.action.COMPLETE_HABIT'), 'COMPLETE_HABIT must not be exported in AndroidManifest');

    const widgetKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt');
    assert.ok(widgetKt.includes('Europe/Moscow'), 'Widget must compute day in Europe/Moscow');
    assert.ok(widgetKt.includes('1000 + i'), 'PendingIntent requestCode must avoid collision with appWidgetId');

    const remKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt');
    assert.ok(remKt.includes('Europe/Moscow'), 'Reminder receiver must use Europe/Moscow');
    assert.ok(remKt.includes('ic_stat_neurodeck'), 'Notification must use monochrome status icon');

    const plugKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt');
    assert.ok(plugKt.includes('KEY_PENDING') && plugKt.includes('asked_notif_perm'), 'Plugin merges pending taps & asks notif permission once');

    const iconXml = read('src-tauri/plugins/neurodeck-android/android/src/main/res/drawable/ic_stat_neurodeck.xml');
    assert.ok(iconXml.includes('#FFFFFF'), 'Monochrome vector icon exists');
});

test('P1-6: ARTIFACTS removes unimplemented .special promises while keeping crownArchon', () => {
    const app = read('js/app.js');
    for (const fake of ['+10% XP за привычки', 'Защита стрика +15%', '+15% XP за привычки', 'Шанс крита +5%', 'Невидимость от искушений']) {
        assert.ok(!app.includes(fake), 'fake unimplemented special removed: ' + fake);
    }
    assert.ok(app.includes("crownArchon:") && app.includes("special: 'Все атрибуты +3'"));
});

test('P1-9: Focus Siege rewards capped to once per day while keeping distract bargain clear', () => {
    const { M } = loadC3();
    const SG = require('../js/state-guards.js');
    const s = M.newState('2026-10-05');
    s.gar[1] = 30;
    const st1 = M.startFocusSiege(s, 0, 1, { name: 'Учёба' }, Date.now(), 900);
    assert.equal(st1.ok, true, 'startFocusSiege 1 ok: ' + JSON.stringify(st1));
    const r1 = M.completeFocusSiege(s);
    assert.equal(r1.ok, true);
    assert.equal(r1.capped, false);
    assert.equal(s.fsd, '2026-10-05');
    const steelAfter1 = s.res.steel;
    const xpAfter1 = s.heroes[0].xp;
    const garAfter1 = s.gar[1];

    // Second siege same day: grants 0 extra res/XP/gar-drop, but clears distract bargain
    s.brg = { id: 'distract', left: 3 };
    const st2 = M.startFocusSiege(s, 0, 1, { name: 'Учёба 2' }, Date.now(), 900);
    assert.equal(st2.ok, true, 'startFocusSiege 2 ok: ' + JSON.stringify(st2));
    const r2 = M.completeFocusSiege(s);
    assert.equal(r2.ok, true);
    assert.equal(r2.capped, true);
    assert.equal(s.res.steel, steelAfter1, 'no extra steel on 2nd siege same day');
    assert.equal(s.heroes[0].xp, xpAfter1, 'no extra XP on 2nd siege same day');
    assert.equal(s.gar[1], garAfter1, 'no extra garrison drop on 2nd siege same day');
    assert.equal(s.brg, undefined, 'distract bargain still clears on 2nd siege');

    // sanitizeC3 preserves valid fsd and rejects invalid
    const baseState = M.newState('2026-10-05');
    const clean = SG.sanitizeC3(Object.assign({}, baseState, { fsd: '2026-10-05' }));
    assert.equal(clean.fsd, '2026-10-05');
    const cleanBad = SG.sanitizeC3(Object.assign({}, baseState, { fsd: 'bad-date' }));
    assert.equal(cleanBad.fsd, undefined);
});

test('P2-3: buildBeaconLines displays real estrange bargain due and gloom battles unit', () => {
    const { M } = loadC3();
    const s = M.newState('2026-10-05');
    s.res.g = 10; // low gold + wk>0 unlocks estrange bargain
    s.wk = 2;
    const b1 = M.acceptBargain(s, 'estrange');
    assert.equal(b1.ok, true, 'acceptBargain estrange ok: ' + JSON.stringify(b1));
    assert.ok(s.brg && s.brg.due > 0, 'real estrange bargain uses s.brg.due');
    const lines1 = M.buildBeaconLines(s);
    assert.ok(lines1.some((l) => l.includes('долг ' + s.brg.due)), 'beacon must render real due amount: ' + JSON.stringify(lines1));

    s.brg = { id: 'gloom', left: 3 };
    const lines2 = M.buildBeaconLines(s);
    assert.ok(lines2.some((l) => l.includes('3 боёв')), 'gloom must display боёв, not дн.: ' + JSON.stringify(lines2));
});

test('P2-4: shieldWill living relic saves player regiment from lethal Phase 1 archer volley', () => {
    const { M, B } = loadC3();
    try {
        M.setRelics(M.calcRelicBonuses({ shield: { id: 'shieldWill' } }, {}, null, null));
        const s = M.newState('2026-10-05');
        s.heroes[0].u = { t1: 1 }; // tiny player regiment so Phase 1 archer volley is lethal
        s.gar[1] = 200;
        const bt = B.createBattle(s, 0, 1, 'rush', null, {});
        const pf = bt.pRegs[0].flank;
        bt.eRegs = [{
            id: 'ea0', side: 'e', tier: 't2', role: 'arch', name: 'Лучники', icon: '🏹',
            count: 30, maxHp: 300, hp: 300, maxMorale: 100, morale: 90, baseMorale: 90,
            routed: false, flank: pf
        }];
        B.startBattle(bt);
        const sr = B.stepPhase(bt, 'volley'); // Phase 1: enemy archers fire lethal volley
        assert.equal(sr.ok, true);
        assert.equal(bt.shieldWillUsed, true, 'shieldWill must trigger during Phase 1 volley');
        assert.ok(bt.log.some((l) => l.includes('Щит Воли спас полк') && l.includes('от залпа')), 'volley save logged: ' + JSON.stringify(bt.log));
    } finally {
        M.setRelics(null);
    }
});

test('P2-12: sanitizeHero rejects array pollution for object maps', () => {
    const SG = require('../js/state-guards.js');
    const h = SG.sanitizeHero({
        cardHistory: ['x'],
        streakMilestones: ['y'],
        dailyUniqueStats: ['z'],
        lastWeeklyReport: ['w']
    });
    assert.equal(Array.isArray(h.cardHistory), false);
    assert.equal(Array.isArray(h.streakMilestones), false);
    assert.equal(Array.isArray(h.dailyUniqueStats), false);
    assert.equal(Array.isArray(h.lastWeeklyReport), false);
    assert.deepEqual(h.cardHistory, {});
    assert.deepEqual(h.streakMilestones, {});
    assert.equal(h.lastWeeklyReport, null);
});

test('P2-13: bot/polling.js catches up 23:30 reminder after midnight rollover at 00:15 MSK', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-bot-midnight-'));
    const chatsFile = path.join(tmpDir, 'chats.json');
    const prevDataDir = process.env.ND_BOT_DATA_DIR;
    const prevTok = process.env.TELEGRAM_BOT_TOKEN;
    try {
        // 2026-10-06 00:15 MSK = 2026-10-05 21:15 UTC; target was 23:30 MSK on 2026-10-05 (45 min ago < 120 min catchup)
        fs.writeFileSync(chatsFile, JSON.stringify({
            '12345': { mode: 'daily', hour: 23, minute: 30, lastFire: '2026-10-4' }
        }));
        process.env.ND_BOT_DATA_DIR = tmpDir;
        process.env.TELEGRAM_BOT_TOKEN = 'test:token';
        delete require.cache[require.resolve('../bot/polling.js')];
        const bot = require('../bot/polling.js');
        const sent = [];
        bot.setApiForTests(async (method, params) => {
            sent.push({ method, params });
            return { ok: true };
        });
        await bot.schedulerTick(Date.UTC(2026, 9, 5, 21, 15, 0));
        assert.equal(sent.length, 1, 'midnight rollover catchup must fire reminder');
        const saved = JSON.parse(fs.readFileSync(chatsFile, 'utf8'));
        assert.equal(saved['12345'].lastFire, '2026-10-5', 'lastFire must record previous MSK day key');

        // Calling again at 00:20 MSK must NOT duplicate
        await bot.schedulerTick(Date.UTC(2026, 9, 5, 21, 20, 0));
        assert.equal(sent.length, 1, 'must not duplicate after catchup');
    } finally {
        if (prevDataDir === undefined) delete process.env.ND_BOT_DATA_DIR; else process.env.ND_BOT_DATA_DIR = prevDataDir;
        if (prevTok === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevTok;
        delete require.cache[require.resolve('../bot/polling.js')];
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
