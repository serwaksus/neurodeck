const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js', 'campaign3', 'c3-data.js'));
const M = require(path.join(ROOT, 'js', 'campaign3', 'c3-model.js'));
const B = require(path.join(ROOT, 'js', 'campaign3', 'c3-battle.js'));
const BossesData = require(path.join(ROOT, 'js', 'bosses-data.js'));
const NDAI = require(path.join(ROOT, 'js', 'ai-oracle.js'));
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'c3-events.v1.json'), 'utf8'));

test('AAA-4.1: 80 authored node events (24 base + 44 chronicle + 12 chain), unique IDs, C4 zero-AP & SPEC bounds', () => {
    assert.equal(CAT.events.length, 24, 'base events stay 24 for 24-bit evu mask');
    assert.equal(CAT.chronicleEvents.length, 44, '44 regional/biome chronicle events');
    assert.equal(CAT.chainEvents.length, 12, '12 multi-step chain follow-up events');
    const all = D.allEvents();
    assert.equal(all.length, 80, 'total authored node events === 80 (>= 75)');

    const ids = new Set(all.map((e) => e.id));
    assert.equal(ids.size, 80, 'all 80 events have unique IDs');

    all.forEach((ev) => {
        assert.ok(ev.title && ev.title.length <= 50, 'title <= 50: ' + ev.id);
        assert.ok(ev.text && ev.text.length >= 20 && ev.text.length <= 220, 'text 20..220: ' + ev.id);
        ['a', 'b'].forEach((ch) => {
            const opt = ev[ch];
            assert.ok(opt && opt.label && opt.eff && typeof opt.eff === 'object', ev.id + '.' + ch);
            assert.equal(opt.eff.ap, undefined, 'C4 invariant: no event may grant AP: ' + ev.id + '.' + ch);
            assert.ok(Object.keys(opt.eff).length > 0, ev.id + '.' + ch + ' has effect');
            if (opt.eff.g !== undefined) assert.ok(opt.eff.g >= 15 && opt.eff.g <= 40, ev.id + ' gold 15..40');
            if (opt.eff.r !== undefined) assert.ok(opt.eff.r >= 2 && opt.eff.r <= 5, ev.id + ' res 2..5');
            if (opt.eff.xp !== undefined) assert.ok(opt.eff.xp >= 2 && opt.eff.xp <= 4, ev.id + ' xp 2..4');
            if (opt.eff.sh !== undefined) assert.equal(opt.eff.sh, 1, ev.id + ' sh === 1');
            if (opt.eff.def !== undefined) assert.equal(opt.eff.def, 20, ev.id + ' def === 20');
            if (opt.eff.rev !== undefined) assert.equal(opt.eff.rev, 2, ev.id + ' rev === 2');
        });
    });

    // Verify every chainTrigger points to an existing chainEvent
    for (const [srcId, map] of Object.entries(D.CHAIN_TRIGGERS)) {
        assert.ok(ids.has(srcId), 'trigger source exists: ' + srcId);
        for (const nextId of Object.values(map)) {
            assert.ok(D.CHAIN_BY_ID[nextId], 'trigger target exists in CHAIN_BY_ID: ' + nextId);
        }
    }
});

test('AAA-4.2: Multi-step consequence chain (ev_cart -> ch_caravan_2 -> ch_caravan_3) adds 0 bytes to C3 save', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 1; // body road
    s.ap[0] = 6;
    const cartIdx = D.EVENTS.findIndex((e) => e.id === 'ev_cart');
    s.ev = [[1, cartIdx]];

    // Week 1 Map 1: base event surfaces verbatim
    const f1 = M.eventAt(s, 1);
    assert.equal(f1.ev.id, 'ev_cart');

    // Resolve choice b (-1 AP, +38g) -> queues ch_caravan_2 for wk + 1 (wk = 2)
    const r1 = M.resolveEvent(s, 0, 'b');
    assert.equal(r1.ok, true);
    assert.equal(r1.chainNext, 'ch_caravan_2');
    assert.equal(Object.keys(s).includes('_evc'), false, '_evc is non-enumerable (0 bytes in C3 save)');
    assert.equal(JSON.stringify(s).includes('_evc'), false, 'JSON.stringify(s) omits _evc');

    // Advance to week 2 and place an event on body node 1 -> surfaces ch_caravan_2 (chainStep 2)
    s.wk = 2;
    s.ev = [[1, 0]];
    const f2 = M.eventAt(s, 1);
    assert.equal(f2.ev.id, 'ch_caravan_2');
    assert.equal(f2.ev.chainStep, 2);

    // Resolve ch_caravan_2 -> queues ch_caravan_3 for wk 3
    const r2 = M.resolveEvent(s, 0, 'a');
    assert.equal(r2.ok, true);
    assert.equal(r2.chainNext, 'ch_caravan_3');

    s.wk = 3;
    s.ev = [[1, 0]];
    const f3 = M.eventAt(s, 1);
    assert.equal(f3.ev.id, 'ch_caravan_3');
    assert.equal(f3.ev.chainStep, 3);
});

test('AAA-4.3: M.unfoldingTier progresses cleanly across Tiers I -> II -> III -> IV', () => {
    const s = M.newState('2026-10-05');
    assert.equal(M.unfoldingTier(s).tier, 1);
    assert.equal(M.unfoldingTier(s).roman, 'I');
    assert.equal(M.unfoldingTier(s).ladder.length, 4);

    s.wk = 3;
    assert.equal(M.unfoldingTier(s).tier, 2);
    assert.equal(M.unfoldingTier(s).roman, 'II');

    s.mp = 2; s.wk = 1;
    assert.equal(M.unfoldingTier(s).tier, 2);

    s.mp = 3;
    assert.equal(M.unfoldingTier(s).tier, 3);
    assert.equal(M.unfoldingTier(s).roman, 'III');

    s.mp = 4;
    assert.equal(M.unfoldingTier(s).tier, 4);
    assert.equal(M.unfoldingTier(s).roman, 'IV');
});

test('AAA-4.4: All 11 Bosses (Поверенные Тьмы) have complete narrative dialogues and dialogueFor() helper', () => {
    assert.equal(BossesData.BOSSES.length, 11);
    BossesData.BOSSES.forEach((b) => {
        assert.ok(b.dialogues && typeof b.dialogues === 'object', 'boss ' + b.num + ' has dialogues');
        for (const k of ['intro', 'phase2', 'phase3', 'defeat', 'vow']) {
            assert.ok(typeof b.dialogues[k] === 'string' && b.dialogues[k].length >= 15, `boss ${b.num}.${k}`);
        }
        assert.equal(BossesData.dialogueFor(b.num, 'phase2'), b.dialogues.phase2);
    });
});

test('AAA-4.5: NDAI seamless offline fallbacks (Advisor, Commander, Forge) preserve clean-start 0px invariant', async () => {
    const store = {};
    const prevLS = global.localStorage;
    const prevFetch = global.fetch;
    global.localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    };
    try {
        NDAI.clearConfig();
        assert.equal(NDAI.isConfigured(), false);
        assert.equal(NDAI.advisorCardHtml(), '', 'clean start remains 0px');
        assert.equal(NDAI.canForge(), true, 'local Forge Master works offline even before proxy setup');

        // Local Forge Turn builds a concrete 1-click proposal
        const fTurn = NDAI.buildLocalForgeTurn({
            mode: 'repair',
            card: { id: 1, name: 'Чтение', meta: '🧠 20 мин · вечер', stat: 'int', rank: 'B', streak: 1 },
            mirror: { weakestDay: 'Чт', slips: 2 }
        }, 'Срываюсь вечером от усталости');
        assert.ok(fTurn.ready && fTurn.proposal && fTurn.proposal.duration >= 5 && fTurn.proposal.cue);

        // Local Commander Plan returns legal orders
        const s = M.newState('2026-10-05');
        const bt = B.createBattle(s, 0, 2, null, [], { mode: 'assault' });
        const cPlan = NDAI.buildLocalCommanderPlan(bt, {});
        assert.ok(cPlan && cPlan.taunt && cPlan.reason && Object.keys(cPlan.orders).length === 3);

        // Configured Advisor falls back seamlessly to local/tactician when fetch rejects offline
        NDAI.setConfig({ url: 'https://ok.example/nd-ai', pin: 'testpin123', enabled: true });
        NDAI.init({
            getCards: () => [{ id: 10, name: 'Зарядка', stat: 'str', rank: 'B', streak: 1, lastCompletedDate: '' }],
            getHero: () => ({ level: 3 }),
            getDayKey: () => '2026-12-18'
        });
        global.fetch = async () => { throw new Error('offline'); };
        const adv = await NDAI.requestAdvisor(true);
        assert.ok(adv && adv.offline === true && adv.model === 'local/tactician', 'offline fallback active');
        assert.ok(adv.data.verdict && adv.data.habitAction.includes('Зарядка'));
    } finally {
        NDAI.clearConfig();
        if (prevLS === undefined) delete global.localStorage;
        else global.localStorage = prevLS;
        if (prevFetch === undefined) delete global.fetch;
        else global.fetch = prevFetch;
    }
});
