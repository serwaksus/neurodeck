'use strict';
// Wave 34 (v3.47.0, pin 241):
//  W34.1 c3-model: travelPreview / reachableNodes / route match travel 100% with Logistics perk & bootsWanderer across multi-swamp paths
//  W34.2 c3-model: one-shot s.hpd discount is NOT wasted on already-1-AP swamps (winter / obelisk 13 / border pact)
//  W34.3 c3-model: tickUpkeep desertion, tickSupply winter starvation & transferGarrison clear stale s.po & s.nr when a tier hits 0
//  W34.4 c3-model: swearRegimentOath blocks captive heroes with reason 'captive'
//  W34.5 ui/campaign3.js: townModalHtml uses travelPreview (camp/swamp AP guard), openTown preserves scrollTop, terrainHtml uses stepCosts & v3.47.0/pin 241
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');

test('W34.1 c3-model: Logistics/bootsWanderer multi-swamp travelPreview & reachableNodes match travel() AP exactly', () => {
    // Path 3 -> 5 (swamp, cost 2->1 via log) -> 6 (cache, 1) -> 30 (cache, 1) -> 29 (swamp, cost 2 because s.hpd spent!) = 5 AP total
    const s = M.newState('2026-10-05');
    s.seen = '1'.repeat(D.NODES.length);
    s.own = '1'.repeat(D.NODES.length);
    s.gar = s.gar.map(() => 0);
    s.heroes[0].node = 3;
    s.hp = [['log'], [], [], []]; // hero 0 has Logistics perk
    s.ap[0] = 4;

    const preview4 = M.travelPreview(s, 0, 29);
    assert.deepEqual(preview4.steps, [5, 6, 30, 29]);
    assert.deepEqual(preview4.stepCosts, [1, 1, 1, 2], 'first swamp costs 1 AP, second swamp costs 2 AP');
    assert.equal(preview4.cost, 5, 'full multi-swamp route costs 5 AP, not 4');
    assert.equal(preview4.clickDest, 30, 'with 4 AP hero can only reach node 30, not 29');
    assert.equal(preview4.clickCost, 3);
    assert.equal(preview4.partial, true);

    const reach4 = M.reachableNodes(s, 0);
    assert.equal(reach4[29], undefined, 'node 29 must NOT be marked reachable with 4 AP');
    assert.equal(reach4[30], 3, 'node 30 is reachable for 3 AP');

    // Now give exact 5 AP and verify travel() arrives cleanly at 29 spending exactly 5 AP
    s.ap[0] = 5;
    const reach5 = M.reachableNodes(s, 0);
    assert.equal(reach5[29], 5, 'node 29 reachable for exact 5 AP');
    const tr = M.travel(s, 0, 29);
    assert.equal(tr.stopped, 'arrived');
    assert.equal(s.heroes[0].node, 29);
    assert.equal(s.ap[0], 0, 'exact 5 AP spent matching preview');
    assert.equal((s.hpd & 1) !== 0, true, 's.hpd marked spent');

    // Exhaustive check: every node reported by reachableNodes with Logistics arrives at destination for exact quoted cost
    const base = M.newState('2026-10-05');
    base.seen = '1'.repeat(D.NODES.length);
    base.own = '1'.repeat(D.NODES.length);
    base.gar = base.gar.map(() => 0);
    base.hp = [['log'], [], [], []];
    for (const startNode of [3, 5, 11, 27]) {
        for (let ap = 1; ap <= 6; ap++) {
            const st = structuredClone(base);
            st.heroes[0].node = startNode;
            st.ap[0] = ap;
            const costs = M.reachableNodes(st, 0);
            for (const [k, quoted] of Object.entries(costs)) {
                const dest = Number(k);
                const run = structuredClone(st);
                const res = M.travel(run, 0, dest);
                assert.equal(res.stopped, 'arrived', `start=${startNode} ap=${ap} dest=${dest} must arrive`);
                assert.equal(run.heroes[0].node, dest);
                assert.equal(ap - run.ap[0], quoted, `start=${startNode} ap=${ap} dest=${dest} spent must equal quoted ${quoted}`);
            }
        }
    }
});

test('W34.2 c3-model: one-shot Logistics discount s.hpd is NOT wasted on already-free swamps (winter or obelisk 13)', () => {
    const s = M.newState('2026-10-05');
    s.seen = '1'.repeat(D.NODES.length);
    s.own = '1'.repeat(D.NODES.length);
    s.gar = s.gar.map(() => 0);
    s.ob[1] = 2; // Mind obelisk completed -> swamp 13 already costs 1 AP naturally!
    s.hp = [[], ['log'], [], []]; // hero 1 has Logistics
    s.heroes[1].node = 11;
    s.ap[1] = 5;

    // Walk 11 -> 13 (obelisk-free 1 AP, must NOT spend s.hpd) -> 14 (1) -> 22 (1) -> 21 (swamp 2->1 via preserved Logistics!) = 4 AP!
    const prev = M.travelPreview(s, 1, 21);
    assert.deepEqual(prev.stepCosts, [1, 1, 1, 1], 'obelisk swamp 13 does not burn Logistics, saving it for swamp 21');
    const res = M.travel(s, 1, 21);
    assert.equal(res.stopped, 'arrived');
    assert.equal(s.ap[1], 1, '4 AP spent, 1 AP left');

    // Step only onto node 13 -> s.hpd must still be unset
    const s2 = M.newState('2026-10-05');
    s2.seen = '1'.repeat(D.NODES.length);
    s2.own = '1'.repeat(D.NODES.length);
    s2.gar = s2.gar.map(() => 0);
    s2.ob[1] = 2;
    s2.hp = [[], ['log'], [], []];
    s2.heroes[1].node = 11;
    s2.ap[1] = 2;
    M.travel(s2, 1, 13);
    assert.equal(Boolean(s2.hpd && (s2.hpd & (1 << 1))), false, 'obelisk-free swamp 13 must not burn s.hpd');
});

test('W34.3 c3-model: desertion (dayEnd->tickUpkeep), winter starvation (dayEnd->tickSupply) & transferGarrison clean stale s.po and s.nr', () => {
    // 1. dayEnd -> tickUpkeep desertion clears s.po and s.nr when last unit of tier deserts
    const s1 = M.newState('2026-10-05');
    s1.own = '0'.repeat(D.NODES.length); // no town gold income so upkeep fails
    s1.res.g = 0;
    s1.deb = 1; // next unpaid day triggers desertion
    s1.heroes[0].army = { t1: 5, t5: 1 };
    s1.ux = [{ t5: 12 }, {}, {}, {}];
    s1.po = { h: 0, tier: 't5', cid: 101, cname: 'Спорт', miss: 0 };
    s1.nr = [{ h: 0, tier: 't5', name: 'Гвардия', cid: 101, b: 3 }];
    M.dayEnd(s1, '2026-10-06');
    assert.equal(s1.heroes[0].army.t5, 0);
    assert.equal(s1.po, undefined, 'stale s.po cleared when deserted to 0');
    assert.equal(s1.nr, undefined, 'stale s.nr cleared when deserted to 0');
    assert.equal(M.unitXp(s1, 0, 't5'), 0);

    // 2. dayEnd -> tickSupply winter starvation clears s.po, s.nr & unitXp when last unit of tier starves
    const s2 = M.newState('2026-10-05');
    s2.wk = 6; // winter (wk % 12 === 6 -> index 2 = winter)
    s2.res.g = 500; // plenty of gold so upkeep does not desert
    s2.heroes[0].node = 5; // swamp -> unsupplied
    s2.sup = [0, 3, 3, 3];
    s2.heroes[0].army = { t1: 0, t2: 1, t3: 2 };
    s2.ux = [{ t2: 10 }, {}, {}, {}];
    s2.po = { h: 0, tier: 't2', cid: 102, cname: 'Чтение', miss: 0 };
    s2.nr = [{ h: 0, tier: 't2', name: 'Щитоносцы', cid: 102, b: 2 }];
    M.dayEnd(s2, '2026-10-06');
    assert.equal(s2.heroes[0].army.t2, 0);
    assert.equal(s2.po, undefined, 'stale s.po cleared when starved to 0');
    assert.equal(s2.nr, undefined, 'stale s.nr cleared when starved to 0');
    assert.equal(M.unitXp(s2, 0, 't2'), 0);

    // 3. transferGarrison toTown clears stale s.nr when all units of tier move to town garrison
    const s3 = M.newState('2026-10-05');
    s3.heroes[0].node = D.TOWNS[0];
    s3.heroes[0].army = { t1: 5, t3: 2 };
    s3.ux = [{ t3: 10 }, {}, {}, {}];
    s3.nr = [{ h: 0, tier: 't3', name: 'Стрелки', cid: 0, b: 4 }];
    const tg = M.transferGarrison(s3, 0, 0, 'toTown', 't3', 2);
    assert.equal(tg.ok, true);
    assert.equal(s3.heroes[0].army.t3, 0);
    assert.equal(s3.nr, undefined, 'stale s.nr cleared when tier transferred completely to town garrison');
});

test('W34.4 c3-model: swearRegimentOath rejects captive hero with reason captive', () => {
    const s = M.newState('2026-10-05');
    s.heroes[1].army = { t1: 5, t3: 2 };
    s.ux = [{}, { t3: 10 }, {}, {}];
    s.cap = { h: 1, n: 12, rt: [12, 15], left: 2, st: 0, to: 0 };
    const r = M.swearRegimentOath(s, 1, 't3', 101, 'Чтение');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'captive');
    assert.equal(s.po, undefined);
});

test('W34.5 ui/campaign3.js travelPreview/scrollTop/stepCosts contracts & v3.47.0 / pin >= 241', () => {
    const uiSrc = fs.readFileSync(path.join(ROOT, 'js', 'ui', 'campaign3.js'), 'utf8');
    assert.ok(uiSrc.includes('rt.stepCosts && si < rt.stepCosts.length'), 'terrainHtml uses exact per-step costs from travelPreview');
    assert.ok(uiSrc.includes("tp && tp.camp ? 'Герой в лагере'"), 'townModalHtml uses travelPreview to guard camp stance and multi-AP first step');
    assert.ok(uiSrc.includes('var keepScroll = (townEl && townModal === t) ? townEl.scrollTop : 0;'), 'openTown preserves scrollTop on same-town refresh');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const nb = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const [maj, min] = String(tauriConf.version).split('.').map(Number);
    assert.ok(maj > 3 || (maj === 3 && min >= 47), 'tauri.conf.json version >= 3.47.0');
    assert.ok(cargo.includes('version = "' + tauriConf.version + '"'), 'Cargo.toml matches tauri.conf.json');
    assert.ok(nb.includes("liveCur || '" + tauriConf.version + "'"), 'native-bridge fallback matches tauri.conf.json');
    const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1] || 0);
    assert.ok(swPin >= 241, 'sw.js pin >= 241');
});
