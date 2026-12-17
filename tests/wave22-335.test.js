'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const R = require('../js/campaign3/c3-runtime.js');
const NDSmart = require('../js/smart-habits.js');
const NDVpsSync = require('../js/vps-sync.js');
const NDArmory = require('../js/armory.js');

function read(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('W22.1 c3-battle: defense battle includes hero army when hero is adjacent to enemy origin (matches engageDefense)', () => {
    const s = M.newState('2026-12-17');
    const townNode = D.TOWNS[0];
    // Faction 0 owns node 1 (adjacent to town 0) and attacks town 0 from node 1
    const fromNode = M.ADJ[townNode][0];
    const farAdjToFrom = M.ADJ[fromNode].find(n => n !== townNode && M.ADJ[townNode].indexOf(n) < 0);
    assert.ok(farAdjToFrom !== undefined, 'must find a node adjacent to fromNode but not to townNode');

    const ownArr = s.own.split('');
    ownArr[fromNode] = M.facCode(0);
    s.own = ownArr.join('');
    s.fac[0].sh = [3];
    s.fac[0].pl = [M.PLAN.ATK, townNode];
    s.tg = [{ t1: 4 }, null, null, null];
    s.heroes[0].node = farAdjToFrom;
    s.heroes[0].army = { t5: 6 };
    s.ap[0] = 2;

    assert.equal(M.canDefendPlan(s, 0, 0), true);
    const fc = M.planForecast(s, 0);
    assert.equal(fc.from, fromNode);

    const bt = B.createBattle(s, 0, townNode, null, [], { mode: 'defense', defenseFac: 0 });
    assert.ok(bt.pRegs.some(r => r.tier === 't5'), 'hero t5 regiment must fight when hero is adjacent to enemy origin');
    assert.ok(bt.pRegs.some(r => r.tier === 't1'), 'town garrison t1 must also fight alongside hero');
});

test('W22.2 c3-model: transfers migrate oath & named regiment, garrison blends XP & guards oath, captive/empty-sh guards', () => {
    const s = M.newState('2026-12-17');
    const node = D.TOWNS[0];
    s.heroes[0].node = node;
    s.heroes[1].node = node;
    s.heroes[0].army = { t1: 5, t3: 4 };
    s.heroes[1].army = { t1: 2 };
    s.ux = [{ t3: 20 }, {}, {}, {}];
    assert.equal(M.swearRegimentOath(s, 0, 't3', 101, 'Зарядка').ok, true);
    assert.equal(M.nameRegiment(s, 0, 't3', 'Железная Гвардия', 'Ни шагу назад', 101).ok, true);

    // transferGarrison('toTown') protects the last unit of a sworn oath tier
    const gAll = M.transferGarrison(s, 0, 0, 'toTown', 't3', 4);
    assert.equal(gAll.ok, true);
    assert.equal(gAll.moved, 3, 'leaves 1 sworn unit with hero');
    assert.equal(s.heroes[0].army.t3, 1);
    const gLast = M.transferGarrison(s, 0, 0, 'toTown', 't3', 1);
    assert.equal(gLast.ok, false);
    assert.equal(gLast.reason, 'oath');

    // transferGarrison('toHero') blends XP instead of granting free veteran XP to garrison recruits
    const xpBefore = M.unitXp(s, 0, 't3');
    assert.equal(xpBefore, 20);
    const gBack = M.transferGarrison(s, 0, 0, 'toHero', 't3', 3);
    assert.equal(gBack.ok, true);
    assert.equal(s.heroes[0].army.t3, 4);
    assert.ok(M.unitXp(s, 0, 't3') < xpBefore, 'withdrawing fresh garrison troops dilutes veteran XP honestly');
    assert.equal(M.unitXp(s, 0, 't3'), 5);

    // transferAll migrates Regiment Oath & Named Regiment to receiving hero when source hits 0
    const trAll = M.transferAll(s, 0, 1);
    assert.equal(trAll.ok, true);
    assert.equal(s.po.h, 1, 'Regiment Oath follows moved troops to hero 1');
    assert.equal(M.namedRegimentOf(s, 0, 't3'), null, 'no orphaned named regiment on hero 0');
    assert.equal(M.namedRegimentOf(s, 1, 't3').name, 'Железная Гвардия');

    // Captive guards on buildDwelling, buyHall, resolveGhostDuel + revokeTruce arg check
    s.cap = { h: 1, f: 1, n: 10, left: 3, to: 0 };
    assert.equal(M.buildDwelling(s, 1, 't2').reason, 'captive');
    assert.equal(M.buyHall(s, 1).reason, 'captive');
    assert.equal(M.resolveGhostDuel(s, 1, { win: false, retreated: true }, true).reason, 'captive');
    assert.equal(M.revokeTruce(s, 99).reason, 'arg');

    // Free hero ghost retreat logs clearly
    const gRet = M.resolveGhostDuel(s, 0, { win: false, retreated: true }, true);
    assert.equal(gRet.ok, true);
    assert.match(gRet.effects[0], /Отход/);

    // abortFocusSiege with empty sh[] does not produce NaN
    s.fac[0].sh = [];
    const hostileNode = D.FACTIONS[0].bastion;
    assert.equal(M.startFocusSiege(s, 0, hostileNode, { id: 1, name: 'Test', stat: 'str' }, 1000, 600).ok, true);
    const ab = M.abortFocusSiege(s);
    assert.equal(ab.ok, true);
    assert.ok(Number.isFinite(s.fac[ab.faction].sh[s.fac[ab.faction].sh.length - 1]));
});

test('W22.3 c3-runtime: capped Focus Siege fires honest toast & friendly-captured target stops native timer', () => {
    const toasts = [];
    let stopCalls = 0;
    const prevWin = global.window;
    global.window = {
        NDNative: {
            startFocusTimer() {},
            stopFocusTimer() { stopCalls++; }
        }
    };
    try {
        let saved = 0;
        const env = {
            getFlag: () => true,
            dayKey: () => '2026-12-17',
            sanitize: (x) => x,
            save: () => { saved++; },
            render: () => {},
            toast: (title, body, kind) => { toasts.push({ title, body, kind }); }
        };
        const rt = R.create(env);
        const st = rt.ensure();
        const hostileNode = D.FACTIONS[0].bastion;
        // Mark daily focus siege reward already claimed today
        st.fsd = st.day;
        assert.equal(M.startFocusSiege(st, 0, hostileNode, null, 1000, 60).ok, true);
        const tickRes = rt.act.tickFocusSiege(1000 + 61000);
        assert.equal(tickRes.done, true);
        assert.equal(tickRes.capped, true);
        assert.equal(toasts.length, 1);
        assert.match(toasts[0].title, /Фокус-сессия завершена/);
        assert.match(toasts[0].body, /уже получена сегодня/);
        assert.ok(stopCalls >= 1);

        // Start another siege, then capture the node before timer expires -> tickFocusSiege stops native timer
        const prevStops = stopCalls;
        assert.equal(M.startFocusSiege(st, 0, hostileNode, null, 2000, 600).ok, true);
        const ownArr = st.own.split('');
        ownArr[hostileNode] = '1';
        st.own = ownArr.join('');
        const tickRes2 = rt.act.tickFocusSiege(2500);
        assert.equal(tickRes2.active, false);
        assert.equal(st.fs, undefined);
        assert.equal(stopCalls, prevStops + 1, 'stops Android focus timer when besieged node becomes friendly');
    } finally {
        global.window = prevWin;
    }
});

test('W22.4 smart-habits, vps-sync, armory & UI/version v3.35.0 contracts', async () => {
    // 1. NDSmart excludes crowned Traditions from legacy pattern matrix & insights bestStreak
    const cards = [
        { id: 1, name: 'Активная', stat: 'str', streak: 3, meta: 'Утро', firstCompletedAt: Date.UTC(2026, 11, 1), totalCompletions: 10 },
        { id: 2, name: 'Традиция', stat: 'int', streak: 99, trad: { s: '2026-11-01' }, meta: 'Вечер', totalCompletions: 99 }
    ];
    const hero = {
        cardHistory: {
            '2': { '2026-12-10': 'done', '2026-12-11': 'done', '2026-12-12': 'done' },
            '2026-12-10': { '1': true },
            '2026-12-11': { '1': true },
            '2026-12-12': { '1': true },
            '2026-12-13': { '1': true },
            '2026-12-14': { '1': true },
            '2026-12-15': { '1': true },
            '2026-12-16': { '1': true }
        }
    };
    const pm = NDSmart.buildPatternMatrix(cards, hero, Date.UTC(2026, 11, 17, 12, 0, 0));
    assert.equal(pm.bySlot.evening, undefined, 'Tradition card 2 must not leak into evening slot via legacy history');
    const insHtml = NDSmart.buildInsightsHtml(cards, hero, null, null, false, Date.UTC(2026, 11, 17, 12, 0, 0));
    assert.ok(!/99\s+дн/.test(insHtml), 'Tradition streak 99 must not appear as active bestStreak');

    // 2. NDVpsSync fetchSyncInfo clears stale metadata when exists === false
    const origFetch = global.fetch;
    const origLS = global.localStorage;
    const store = Object.create(null);
    const tok = 'a'.repeat(64);
    store.nd_vps_sync_token = tok;
    global.localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    };
    let infoResp = { exists: true, updatedAt: 1700000000000, bytes: 4321, encrypted: true };
    global.fetch = async () => ({ ok: true, status: 200, json: async () => infoResp });
    try {
        NDVpsSync.setToken(tok);
        const r1 = await NDVpsSync.fetchSyncInfo();
        assert.equal(r1.bytes, 4321);
        infoResp = { exists: false };
        const r2 = await NDVpsSync.fetchSyncInfo();
        assert.equal(r2.exists, false);
    } finally {
        global.fetch = origFetch;
        global.localStorage = origLS;
    }

    // 3. NDArmory.plan tolerates unknown backpack item without throwing
    const planRes = NDArmory.plan(
        { backpack: [{ id: 'unknownLegacy', slot: 'boots' }], equipped: {}, maxSlots: 6 },
        [null, null, null, null, null, null, null, null, null],
        {},
        () => true
    );
    assert.equal(planRes.error, undefined);
    assert.equal(planRes.backpack[0].slot, 'boots');

    // 4. UI & version contracts
    const c3Ui = read('js/ui/campaign3.js');
    assert.ok(c3Ui.includes('!M.isHeroCaptive(s, i)') || c3Ui.includes('!(M.isHeroCaptive && M.isHeroCaptive(s, i))'));
    assert.ok(c3Ui.includes('leftToday = M.restLeft(s, s.day)'));
    assert.ok(c3Ui.includes('!c.trad && c.cue'));
    assert.ok(c3Ui.includes('!c.trad && c.id === tz.cid'));
    assert.ok(c3Ui.includes('title="Герой в плену"'));

    const btUi = read('js/ui/c3-battle-ui.js');
    assert.ok(btUi.includes('bt.pRegs.concat(bt.reserve ? [bt.reserve] : [])'));

    const audioJs = read('js/audio.js');
    assert.ok(audioJs.includes("ctx.state === 'suspended' || ctx.state === 'interrupted'"));

    const tauriConf = JSON.parse(read('src-tauri/tauri.conf.json'));
    const cargoToml = read('src-tauri/Cargo.toml');
    const nativeJs = read('js/native-bridge.js');
    const swJs = read('sw.js');
    const verTuple = (v) => String(v).split('.').map(Number);
    const ge = (a, b) => a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])));
    assert.ok(ge(verTuple(tauriConf.version), [3, 35, 0]), 'tauri.conf.json version >= 3.35.0');
    const cm = cargoToml.match(/^version = "(\d+\.\d+\.\d+)"/m);
    assert.ok(cm && cm[1] === tauriConf.version, 'Cargo.toml version matches tauri.conf.json');
    assert.ok(nativeJs.includes("'" + tauriConf.version + "'"), 'native-bridge fallback matches tauri.conf.json');
    const sm = swJs.match(/nd-shell-v(\d+)/);
    assert.ok(sm && Number(sm[1]) >= 229, 'sw.js shell pin >= 229');
});

test('W22.5 P0 storage/c3-runtime: applySyncData updates traditions silently with zero re-entrant saveGameState ping-pong', () => {
    let saves = 0;
    let renders = 0;
    const rt = R.create({
        getFlag: () => true,
        dayKey: () => '2026-12-17',
        sanitize: (x) => x,
        save: () => { saves++; },
        render: () => { renders++; },
        toast: () => {}
    });
    // Silent call before hydrate must not auto-hydrate or trigger save/render
    rt.setTraditions([1, 0, 0, 0], true);
    assert.equal(rt.getState(), null);
    assert.equal(saves, 0);
    assert.equal(renders, 0);

    // Silent call after state is loaded updates state.tdn without save/render
    const st = rt.ensure();
    saves = 0; renders = 0;
    rt.setTraditions([2, 1, 0, 0], true);
    assert.deepEqual(st.tdn, [2, 1, 0, 0]);
    assert.equal(saves, 0, 'silent setTraditions must never call env.save()');
    assert.equal(renders, 0, 'silent setTraditions must never call env.render()');

    // Non-silent call still saves & renders normally
    rt.setTraditions([1, 0, 0, 0]);
    assert.deepEqual(st.tdn, [1, 0, 0, 0]);
    assert.equal(saves, 1);
    assert.equal(renders, 1);

    // storage.js passes silent=true and guards saveGameState during applySyncData
    const storageJs = read('js/storage.js');
    assert.ok(storageJs.includes('NDC3.setTraditions(ndTraditionsBySphere(), true)'));
    assert.ok(storageJs.includes('if (_applyingSync) return;'));
});
