'use strict';
// Wave 35 (v3.48.0, pin 242):
//  W35.1 c3-model: topThreatDilemma excludes away hero's armyPower in garrison-only town defense & ignores unbuilt dwellings in march.hirePower
//  W35.2 c3-model: recommendedMove checks exact nodeCost(s, nid, h) for 1-AP attacks / 3-AP Sloth swamps, skips empty town barracks & distinguishes bound-card Trizna
//  W35.3 c3-model: onOathCardMiss undo restores deleted Named Regiment (s.nr) alongside s.po, army count & unitXp
//  W35.4 c3-model: unlockedBattleSpells requires townOwned(s, si) for Hall Tier-2 spell unlock
//  W35.5 Version v3.48.0 & SW pin >= 242 contracts
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');

test('W35.1 c3-model: topThreatDilemma matches engageDefense (garrison-only without away hero) & ignores unbuilt dwellings', () => {
    const s = M.newState('2026-10-07'); // Wed so sh[6] counts inside current weekShadows
    // Put faction 0 adjacent to Town 0 (node 1 owned by faction 0) with strong shadows so plan targets Town 0 and passes
    s.own = s.own.slice(0, 1) + M.facCode(0) + s.own.slice(2);
    s.gar[1] = 55;
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 8];
    s.fac[0].pl = [M.PLAN.ATK, 0];
    // Hero 0 has huge army (t6 x 2 = 900 power), but is FAR AWAY at node 24 (not adjacent to town 0 or attacker node 1!)
    s.heroes[0].node = 24;
    s.heroes[0].army = { t1: 10, t6: 2 };
    s.ap[0] = 2;
    // Town 0 has small garrison (t1 x 5 = 10 power -> with wall 1.3x = 13 power, far below faction vanguard ~100+)
    s.tg = [{ t1: 5 }, null, null, null];
    // Also place residual pool units in unbuilt t5 dwelling of Town 0 & clear t1 pool
    s.towns[0].pool = { t1: 0, t5: 3 };
    s.towns[0].dw = { t3: 0, t5: 0 };
    for (let ti = 1; ti < 4; ti++) s.towns[ti].pool = { t1: 0, t3: 0, t5: 0 };
    s.res.g = 2000;
    s.res.st = 20; s.res.kn = 20; s.res.wl = 20; s.res['in'] = 20;

    const dil = M.topThreatDilemma(s);
    assert.ok(dil && dil.defense.intercept, 'garrison-only intercept should be available');
    assert.equal(dil.defense.intercept.pPower, Math.round(10 * 1.30), 'pPower must only count town garrison when hero is away');
    assert.equal(dil.defense.intercept.win, false, 'must NOT falsely forecast victory using away hero army');
    assert.equal(dil.march.hirePower, 0, 'unbuilt t5 dwelling pool must NOT be advertised as hireable');
});

test('W35.2 c3-model: recommendedMove checks exact nodeCost, skips empty barracks & clarifies bound-card Trizna', () => {
    // 1. Bound-card Trizna mentions 'связанное дело', unbound mentions sphere name
    const sT = M.newState('2026-10-05');
    sT.trzn = { h: 1, tier: 't3', name: 'Соколы', cid: 42, left: 3 };
    const rBound = M.recommendedMove(sT);
    assert.equal(rBound.kind, 'trizna');
    assert.ok(rBound.text.includes('связанное дело'), 'bound Trizna must instruct doing bound card');

    sT.trzn.cid = 0;
    const rSphere = M.recommendedMove(sT);
    assert.ok(rSphere.text.includes('Разум'), 'unbound Trizna must instruct sphere deed');

    // 2. 1-AP adjacent attack on weak neutral node IS recommended when hero has 1 AP (previously required >= 2 AP)
    const sA = M.newState('2026-10-05');
    sA.heroes[0].node = 1; // adjacent to mine 2 (cost 1, gar 18)
    sA.heroes[0].army = { t1: 30 }; // power 60 >> 18
    sA.ap[0] = 1;
    const rAtk = M.recommendedMove(sA);
    assert.equal(rAtk.kind, 'attack', '1-AP winning attack must be recommended');
    assert.equal(rAtk.node, 2);

    // 3. Empty town barracks must NOT recommend 'hire' even with >= 40 gold
    const sH = M.newState('2026-10-05');
    sH.res.g = 200;
    for (let t = 0; t < 4; t++) sH.towns[t].pool = { t1: 0, t3: 0, t5: 0 };
    const rEmpty = M.recommendedMove(sH);
    assert.equal(rEmpty.kind, 'deck', 'empty town pool must fall through to deck instead of recommending hire');
});

test('W35.3 c3-model: onOathCardMiss undo restores deleted Named Regiment (s.nr) cleanly', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].army = { t1: 5, t3: 1 };
    s.ux = [{ t3: 10 }, {}, {}, {}];
    s.po = { h: 0, tier: 't3', cid: 77, cname: 'Бег', miss: 1 };
    s.nr = [{ h: 0, tier: 't3', name: 'Алые Стрелки', motto: 'Вперёд', cid: 77, b: 4 }];

    const res = M.onOathCardMiss(s, 77);
    assert.equal(res.deserted, true);
    assert.equal(s.heroes[0].army.t3, 0);
    assert.equal(s.po, undefined);
    assert.equal(s.nr, undefined, 's.nr cleaned on desertion to 0');

    const undone = res.undo(s, 77);
    assert.equal(undone, true);
    assert.equal(s.heroes[0].army.t3, 1);
    assert.equal(s.po.cid, 77);
    assert.equal(M.unitXp(s, 0, 't3'), 10);
    const nrAfter = M.namedRegimentOf(s, 0, 't3');
    assert.ok(nrAfter, 'Named Regiment restored on undo');
    assert.equal(nrAfter.name, 'Алые Стрелки');
    assert.equal(nrAfter.b, 4);
});

test('W35.4 c3-model: unlockedBattleSpells ignores Hall in lost (enemy-occupied) town', () => {
    const s = M.newState('2026-10-05');
    // Body school Tier-2 spell (e.g. 'frenzy' or 'firewall' if tier 2 with school 'body')
    const tier2Spell = (D.BATTLE_SPELL_KEYS || []).find((id) => {
        const sp = D.SPELLS && D.SPELLS[id];
        return sp && sp.scope === 'battle' && sp.tier === 2 && id !== 'blind' && D.SPHERES.indexOf(sp.school) >= 0;
    });
    assert.ok(tier2Spell, 'expected at least one Tier-2 school battle spell');
    const si = D.SPHERES.indexOf(D.SPELLS[tier2Spell].school);
    s.heroes[si].lvl = 1;
    s.towns[si].hall = 1;
    assert.ok(M.unlockedBattleSpells(s).includes(tier2Spell), 'owned town hall >= 1 unlocks spell');

    // Town captured by faction -> hall no longer owned -> spell locked again
    const tNode = D.TOWNS[si];
    s.own = s.own.slice(0, tNode) + M.facCode(si) + s.own.slice(tNode + 1);
    assert.equal(M.unlockedBattleSpells(s).includes(tier2Spell), false, 'enemy-occupied town hall must NOT unlock Tier-2 spell');
});

test('W35.5 Version v3.48.0 & SW pin >= 242 contracts', () => {
    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const nb = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    const [maj, min] = String(tauriConf.version).split('.').map(Number);
    assert.ok(maj > 3 || (maj === 3 && min >= 48), 'tauri.conf.json version >= 3.48.0');
    assert.ok(cargo.includes('version = "' + tauriConf.version + '"'), 'Cargo.toml matches tauri.conf.json');
    assert.ok(nb.includes("liveCur || '" + tauriConf.version + "'"), 'native-bridge fallback matches tauri.conf.json');
    const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1] || 0);
    assert.ok(swPin >= 242, 'sw.js pin >= 242');
});
