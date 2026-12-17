'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js', 'campaign3', 'c3-data.js'));
const M = require(path.join(ROOT, 'js', 'campaign3', 'c3-model.js'));
const S = require(path.join(ROOT, 'js', 'schedule.js'));
const G = require(path.join(ROOT, 'js', 'state-guards.js'));
const Merge = require(path.join(ROOT, 'js', 'sync-merge.js'));

const worldJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'c3-world.v1.json'), 'utf8'));
if (typeof D.setWorld === 'function') D.setWorld(worldJson);

const ADJ = D.NODES.map(() => []);
D.EDGES.forEach(([a, b]) => { ADJ[a].push(b); ADJ[b].push(a); });

test('W23.1 C3 defeatFaction frees captive of defeated faction, clears its bcv, and releaseCaptive avoids occupied home town', () => {
    const s = M.newState('2026-12-14');
    s.mp = 2;
    const homeTown1 = D.TOWNS[1];
    s.own = s.own.slice(0, homeTown1) + 'b' + s.own.slice(homeTown1 + 1);
    s.gar[homeTown1] = 25;

    // Put hero 1 (Sage) in captivity of faction 1 (Mind / Рассеянность) + active Black Convoy of faction 1
    const b1 = D.FACTIONS[1].bastion;
    s.cap = { h: 1, n: 10, rt: [10, 12, b1], st: 1, left: 2, to: 0 };
    s.heroes[1].node = 12;
    s.bcv = { f: 1, rt: [b1, 12, D.LAIR], st: 0, left: 2 };

    // Hero 0 defeats faction 1's bastion directly
    s.heroes[0].node = ADJ[b1][0];
    s.heroes[0].army = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 25 };
    s.ap[0] = 5;
    s.gar[b1] = 5;

    const res = M.engage(s, 0, b1, null);
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    assert.equal(s.fac[1].dead, 1, 'faction 1 must be defeated');
    assert.equal(s.cap, undefined, 'captive of defeated faction must be freed automatically');
    assert.equal(s.bcv, undefined, 'black convoy of defeated faction must be cleared');
    assert.equal(s.sf, 'i', 'Sage freed by bastion capture gets intercept/rescue fate (s.sf)');

    // Test releaseCaptive fallback when home town is occupied by faction 0 (still alive!)
    const s2 = M.newState('2026-12-14');
    const homeTown0 = D.TOWNS[0];
    s2.own = s2.own.slice(0, homeTown0) + 'a' + s2.own.slice(homeTown0 + 1);
    s2.gar[homeTown0] = 30;
    s2.cap = { h: 0, n: 2, rt: [2, D.FACTIONS[0].bastion], st: 0, left: 1, to: 1 };
    s2.heroes[0].node = 2;
    M.dayEnd(s2, '2026-12-15', { silent: [0, 0, 0, 0] });
    assert.equal(s2.cap, undefined, 'captive escaped');
    assert.notEqual(s2.heroes[0].node, homeTown0, 'freed hero must NOT teleport onto enemy-occupied home town');
    assert.equal(s2.own.charAt(s2.heroes[0].node), '1', 'freed hero must land on a player-owned town/node');

    // Citadel fall clears any active Black Convoy
    const s3 = M.newState('2026-12-14');
    s3.mp = 2;
    s3.bcv = { f: 0, rt: [D.FACTIONS[0].bastion, 4, D.LAIR], st: 0, left: 2 };
    s3.heroes[0].node = ADJ[D.LAIR][0];
    s3.heroes[0].army = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 30 };
    s3.ap[0] = 5;
    s3.gar[D.LAIR] = 5;
    const rLair = M.engage(s3, 0, D.LAIR, null);
    assert.equal(rLair.win, true);
    assert.equal(s3.bcv, undefined, 'Citadel fall must clear active Black Convoy');
});

test('W23.2 C3 auto-battle engage resupplies on supplied node, travel guards s.done, threatPoint skips captives, addFacShadow safe on empty sh[]', () => {
    const s = M.newState('2026-12-14');
    const mine0 = D.NODES.find((n) => n.type === 'mine' && n.sphere === 'body').id;
    s.heroes[0].node = ADJ[mine0][0];
    s.own = s.own.slice(0, s.heroes[0].node) + '1' + s.own.slice(s.heroes[0].node + 1);
    s.heroes[0].army = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 20 };
    s.ap[0] = 5;
    s.sup = [1, 3, 3, 3];
    s.gar[mine0] = 4;
    const res = M.engage(s, 0, mine0, null);
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    assert.equal(M.heroSupply(s, 0), D.C.SUPPLY_MAX, 'auto-battle victory on supplied node must restore hero supply');

    // travel rejects s.done
    const sDone = M.newState('2026-12-14');
    sDone.done = true;
    sDone.ap[0] = 5;
    const tr = M.travel(sDone, 0, ADJ[sDone.heroes[0].node][0]);
    assert.equal(tr.stopped, 'done');
    assert.deepEqual(tr.moved, []);

    // threatPoint skips captive hero when faction chooses weekly plan
    const sCap = M.newState('2026-12-14');
    const b0 = D.FACTIONS[0].bastion;
    const adjB0 = ADJ[b0][0];
    sCap.own = sCap.own.slice(0, adjB0) + '1' + sCap.own.slice(adjB0 + 1);
    sCap.heroes[0].node = adjB0;
    sCap.fac[0].sh = [0, 0, 0, 0, 0, 0, 0];
    const planFree = M.choosePlan(sCap, 0);
    assert.equal(planFree[0], M.PLAN.TAKE, 'free hero adjacent to faction triggers threatPoint counter-move (PLAN.TAKE)');
    sCap.cap = { h: 0, n: adjB0, rt: [adjB0, b0], st: 0, left: 2, to: 1 };
    const planCaptive = M.choosePlan(sCap, 0);
    assert.notEqual(planCaptive[0], M.PLAN.TAKE, 'captive hero must not trigger threatPoint counter-move');

    // Empty sh[] must not produce NaN in blood contract / mirror / captivity escape
    const sSh = M.newState('2026-12-14');
    sSh.fac[0].sh = [];
    sSh.kcon = { f: 0, done: 0, wk: 0 };
    sSh.amb = { f: 0, wd: 1, brk: 0 };
    M.dayEnd(sSh, '2026-12-15', { silent: [1, 0, 0, 0] });
    assert.ok(sSh.fac[0].sh.every((v) => typeof v === 'number' && Number.isFinite(v)), 'faction shadow array must never contain NaN');
});

test('W23.3 Schedule: isHistDone accepts 1, isRequiredForOath skips Tradition, isSilentMissOnDay respects guardDays', () => {
    const card = {
        id: 101,
        name: 'Зарядка',
        stat: 'str',
        firstCompletedAt: Date.parse('2026-12-01T08:00:00Z'),
        lastCompletedAt: Date.parse('2026-12-13T08:00:00Z'),
        guardDays: ['2026-12-14']
    };
    assert.equal(S.isDoneOnDay(card, '2026-12-15', { '2026-12-15': { 101: 1 } }), true);
    assert.equal(S.isSilentMissOnDay(card, '2026-12-15', { '2026-12-15': { 101: 1 } }), false);
    assert.equal(S.isSilentMissOnDay(card, '2026-12-14', {}), false, 'daily guardDays must not count as silent miss');
    const daysCard = Object.assign({}, card, { schedule: { type: 'days', days: [1, 3, 5] } });
    assert.equal(S.isSilentMissOnDay(daysCard, '2026-12-14', {}), false, 'days-schedule guardDays must not count as silent miss');
    const tradCard = Object.assign({}, card, { trad: { s: '2026-12-10' } });
    assert.equal(S.isRequiredForOath(tradCard, '2026-12-16', {}), false, 'Tradition card must not be required for Blood Oath');
});

test('W23.4 StateGuards, SyncMerge, EventBus & Telemetry hardening', () => {
    const rawC3 = M.newState('2026-12-14');
    rawC3.fac[1].dead = 1;
    rawC3.bcv = { f: 1, rt: [15, 12, 32], st: 0, left: 2 };
    rawC3.nr = [
        { h: 0, tier: 't2', name: 'Первый полк', motto: 'Вперёд', b: 3 },
        { h: 0, tier: 't2', name: 'Дубль полка', motto: 'Лишний', b: 1 },
        { h: 1, tier: 't2', name: 'Второй полк', motto: 'Свет', b: 2 }
    ];
    const clean = G.sanitizeC3(rawC3);
    assert.equal(clean.bcv, undefined, 'sanitizeC3 must drop bcv of dead faction');
    assert.equal(clean.nr.length, 2, 'sanitizeC3 must dedup named regiments by (h, tier)');
    assert.equal(clean.nr[0].name, 'Первый полк');
    assert.equal(clean.nr[1].h, 1);

    const local = {
        savedAt: 2000,
        hero: { level: 2, xp: 10, totalXp: 60 },
        forged: [{ id: 1, name: 'Чтение', stat: 'int', rank: 'C', mastery: 1, masteryThreshold: 5 }]
    };
    const remote = {
        savedAt: 1500,
        hero: { level: 2, xp: 10, totalXp: 60 },
        forged: [{ id: 1, name: 'Чтение', stat: 'int', rank: 'C', mastery: 2, masteryThreshold: 5 }]
    };
    const mergedRes = Merge.mergeSaves(local, remote);
    assert.equal(mergedRes.ok, true);
    assert.equal('cue' in mergedRes.merged.forged[0], false, 'merged card without cue must not gain empty cue string');
    assert.equal('spark' in mergedRes.merged.forged[0], false, 'merged card without spark must not gain empty spark string');

    const busCtx = { console };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'event-bus.js'), 'utf8'), busCtx);
    assert.equal(busCtx.NDDBus.listenerCount('toString'), 0);
    assert.equal(busCtx.NDDBus.listenerCount('constructor'), 0);
    let fired = 0;
    const off = busCtx.NDDBus.on('toString', () => { fired++; });
    busCtx.NDDBus.emit('toString', {});
    assert.equal(fired, 1);
    off();
    assert.equal(busCtx.NDDBus.listenerCount('toString'), 0);

    const lsStore = new Map([['neurodeck_diag_counters', JSON.stringify({ toString: 99, '__proto__': { polluted: 1 }, real_ev: 3 })]]);
    const telCtx = {
        console,
        Date,
        setTimeout,
        clearTimeout,
        localStorage: {
            getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
            setItem: (k, v) => lsStore.set(k, String(v))
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'telemetry.js'), 'utf8'), telCtx);
    telCtx.NDTelemetry.event('constructor', { ok: true });
    assert.equal(telCtx.NDTelemetry.counters().real_ev, 3);
    assert.equal(telCtx.NDTelemetry.counters().constructor, 1);
    telCtx.NDTelemetry.clear();
    telCtx.NDTelemetry.event('valueOf', {});
    assert.equal(telCtx.NDTelemetry.counters().valueOf, 1);
});

test('W23.5 C3 loader double-boot guard, Android FocusService v3.36.0 & setup-java@v5 contracts', () => {
    const loaderSrc = fs.readFileSync(path.join(ROOT, 'js', 'campaign3', 'c3-loader.js'), 'utf8');
    assert.match(loaderSrc, /booted\s*=\s*false/, 'c3-loader must declare booted guard');
    assert.match(loaderSrc, /if\s*\(booted\s*\|\|/, 'c3-loader boot() must exit if already booted');

    const focusKt = fs.readFileSync(
        path.join(ROOT, 'src-tauri', 'plugins', 'neurodeck-android', 'android', 'src', 'main', 'java', 'ru', 'neurodeck', 'plugin', 'NeuroDeckFocusService.kt'),
        'utf8'
    );
    const idx60 = focusKt.indexOf('pct >= 60 && lastMilestone < 2');
    const idx20 = focusKt.indexOf('pct >= 20 && lastMilestone < 1');
    assert.ok(idx60 > 0 && idx20 > 0 && idx60 < idx20, 'FocusService must check 60% milestone before 20%');
    assert.match(focusKt, /if\s*\(elapsed\s*>=\s*durationSecs\)\s*\{[\s\S]*postDoneNotification\(\)/, 'FocusService onStartCommand must finish immediately when startedAtMs already expired');

    const wfSrc = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'android.yml'), 'utf8');
    assert.match(wfSrc, /actions\/setup-java@v5/, 'android.yml must use actions/setup-java@v5');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const verTuple = (v) => String(v).split('.').map(Number);
    const ge = (a, b) => a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])));
    assert.ok(ge(verTuple(tauriConf.version), [3, 36, 0]), 'tauri.conf.json version >= 3.36.0');
    const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.toml'), 'utf8');
    const cm = cargo.match(/^version\s*=\s*"(\d+\.\d+\.\d+)"/m);
    assert.ok(cm && cm[1] === tauriConf.version, 'Cargo.toml version matches tauri.conf.json');
    const nb = fs.readFileSync(path.join(ROOT, 'js', 'native-bridge.js'), 'utf8');
    assert.ok(nb.includes("'" + tauriConf.version + "'"), 'native-bridge fallback matches tauri.conf.json');
});
