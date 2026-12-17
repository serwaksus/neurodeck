'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const Guards = require('../js/state-guards.js');

test('W30.1 c3-battle: undeployed off-map reserve cannot win battle on score when field army collapses', () => {
  const s = M.newState('2026-12-17');
  s.heroes[0].node = 5;
  s.heroes[0].army = { t1: 4, t5: 10 }; // 1 huge elite regiment + 1 tiny vanguard
  s.ap[0] = 3;
  const bt = B.createBattle(s, 0, 7, null, []);
  // Put the huge regiment into off-map reserve
  const bigReg = bt.pRegs.slice().sort((a, b) => b.maxHp - a.maxHp)[0];
  assert.equal(B.setReserve(bt, bigReg.id), true);
  assert.ok(bt.reserve && bt.reserve.id === bigReg.id);
  B.startBattle(bt);
  // Simulate Phase 2 with all field regiments already wiped while huge reserve was NEVER deployed
  bt.phase = 2;
  bt.pRegs.forEach((r) => { r.hp = 0; r.routed = true; });
  bt.eRegs.forEach((r, i) => { r.hp = i === 0 ? 10 : 0; r.routed = i !== 0; r.morale = 50; });
  const step = B.stepPhase(bt, 'hold');
  assert.equal(step.ok, true);
  assert.equal(step.done, true);
  assert.equal(step.outcome.win, false, 'undeployed reserve must NOT win when field army is wiped and enemy survives');

  // Conversely, when field army wipes all enemies while reserve stays intact, player wins AND reserve lowers attrition
  const bt2 = B.createBattle(s, 0, 7, null, []);
  const big2 = bt2.pRegs.slice().sort((a, b) => b.maxHp - a.maxHp)[0];
  assert.equal(B.setReserve(bt2, big2.id), true);
  B.startBattle(bt2);
  bt2.eRegs.forEach((r, i) => { r.hp = i === 0 ? 1 : 0; r.routed = i !== 0; r.morale = 10; });
  bt2.pRegs.forEach((r) => { r.hp = r.maxHp; r.flank = bt2.eRegs[0].flank; });
  const step2 = B.stepPhase(bt2, 'charge');
  assert.equal(step2.ok, true);
  assert.equal(step2.done, true);
  assert.equal(step2.outcome.win, true, 'wiping all enemies still wins with reserve intact');
});

test('W30.2 c3-battle: flankAssess grants Walls bonus to player in defense mode & stepPhase resets stale spellTarget', () => {
  const s = M.newState('2026-12-17');
  s.heroes[0].node = 0; // town 0 (owned by player)
  s.heroes[0].army = { t1: 12, t3: 4 };
  s.ap[0] = 3;
  const btDef = B.createBattle(s, 0, 0, null, [], { mode: 'defense', defenseFac: 0 });
  btDef.terrains = ['plain', 'walls', 'plain'];
  // Identical single infantry regiments on center (walls) for both sides
  btDef.pRegs = [{ id: 'p0', side: 'p', role: 'inf', hp: 100, maxHp: 100, morale: 80, routed: false, flank: 1 }];
  btDef.eRegs = [{ id: 'e0', side: 'e', role: 'inf', hp: 100, maxHp: 100, morale: 80, routed: false, flank: 1 }];
  const assessDef = B.flankAssess(btDef);
  assert.ok(assessDef[1].pPower > assessDef[1].ePower, 'in defense mode on walls, player pPower (' + assessDef[1].pPower + ') must beat enemy ePower (' + assessDef[1].ePower + ')');
  assert.equal(assessDef[1].pPower, 125);
  assert.equal(assessDef[1].ePower, 100);

  // In assault mode on walls, enemy still gets the walls bonus (125 vs 100)
  const btAtk = Object.assign({}, btDef, { mode: 'assault' });
  const assessAtk = B.flankAssess(btAtk);
  assert.equal(assessAtk[1].pPower, 100);
  assert.equal(assessAtk[1].ePower, 125);

  // stepPhase resets stale bt.spellTarget to -1 when advancing to Phase 2
  const btSp = B.createBattle(s, 0, 5, null, []);
  B.startBattle(btSp);
  assert.equal(B.setSpellTarget(btSp, 0), true);
  assert.equal(btSp.spellTarget, 0);
  const st1 = B.stepPhase(btSp, 'shieldwall');
  assert.equal(st1.ok, true);
  if (!st1.done) {
    assert.equal(btSp.phase, 2);
    assert.equal(btSp.spellTarget, -1, 'stale spellTarget resets to -1 when entering Phase 2');
  }
});

test('W30.3 storage.js: applySyncData breaks circular afterCardId chains & cloud/tab loaders respect SAVE_FROM_FUTURE and stateGen', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
  let storageListener = null;
  let emittedCount = 0;
  let toastCalls = [];
  const lsMap = new Map();
  const pendingTimers = [];
  const flushTimers = () => { while (pendingTimers.length) pendingTimers.shift()(); };
  const sandbox = {
    console: { warn: () => {}, log: () => {} },
    Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error, parseInt, isFinite,
    setTimeout: (fn) => { pendingTimers.push(fn); return pendingTimers.length; },
    clearTimeout: () => {},
    indexedDB: { open: () => ({}) },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k)
    },
    window: {
      addEventListener: (ev, fn) => { if (ev === 'storage') storageListener = fn; },
      location: { origin: 'https://test', pathname: '/', hash: '', reload: () => {} }
    },
    document: { getElementById: () => null },
    STATE_GUARDS: Guards,
    HERO: { name: 'Hero', level: 2, xp: 10, totalXp: 10, gold: 30, cardHistory: {} },
    STATS: { str: { value: 3, max: 100, attributePoints: 0 } },
    FORGED: [],
    GOALS: [],
    INVENTORY: { backpack: [], equipped: {}, maxSlots: 30, loadouts: [null, null] },
    ARTIFACTS: {},
    TASKS: [],
    xpHistory: [],
    bloodOath: null,
    lastDayReset: null,
    lastWeekReset: null,
    forgedIdCounter: 100,
    uidCounter: 10,
    goalIdCounter: 1,
    taskIdCounter: 1,
    hirePool: {},
    dailyQuests: { day: null, quests: [], done: {}, progress: {} },
    NDDBus: { emit: () => { emittedCount++; } },
    showToast: (t, s) => toastCalls.push([t, s]),
    saveGoals: () => {},
    ndTel: () => {},
    ndTelErr: () => {}
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'js/storage.js' });

  // Circular 3-node chain imported via applySyncData must be broken cleanly (highest id unlinked)
  sandbox.applySyncData({
    v: 14,
    gen: 10,
    forged: [
      { id: 1, name: 'A', afterCardId: 3 },
      { id: 2, name: 'B', afterCardId: 1 },
      { id: 3, name: 'C', afterCardId: 2 }
    ]
  }, true);
  const byId = Object.fromEntries(sandbox.FORGED.map((c) => [c.id, c]));
  assert.equal(byId[3].afterCardId, undefined, 'highest id in 3-node cycle unlinked');
  assert.equal(byId[1].afterCardId, 3);
  assert.equal(byId[2].afterCardId, 1);

  // Cross-tab storage listener ignores SAVE_FROM_FUTURE (v: 99) and applies valid schema saves
  assert.equal(typeof storageListener, 'function');
  lsMap.set('neurodeck_full_save', JSON.stringify({ v: 99, gen: 20, forged: [{ id: 99, name: 'Future' }] }));
  storageListener({ key: 'neurodeck_full_save', newValue: lsMap.get('neurodeck_full_save') });
  flushTimers();
  assert.equal(emittedCount, 0, 'SAVE_FROM_FUTURE does not emit nd:state-applied');
  assert.equal(sandbox.FORGED.length, 3, 'FORGED untouched by future schema');

  lsMap.set('neurodeck_full_save', JSON.stringify({ v: 14, gen: 2, forged: [{ id: 77, name: 'TabSync' }] }));
  storageListener({ key: 'neurodeck_full_save', newValue: lsMap.get('neurodeck_full_save') });
  flushTimers();
  assert.equal(emittedCount, 1, 'valid cross-tab save emits nd:state-applied even if gen <= stateGen');
  assert.equal(sandbox.FORGED[0].name, 'TabSync');

  // Contract check: all cloud applySyncData call sites guard `=== false`
  const applyFalseGuards = (src.match(/if \(applySyncData\([^)]*\) === false\)/g) || []).length;
  assert.ok(applyFalseGuards >= 10, 'expected >= 10 applySyncData === false guards across cloud/import/tab paths, got ' + applyFalseGuards);
});

test('W30.4 c3-loader.js: 8s fail-safe timeout on stalled config JSON still completes NDC3.boot()', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/campaign3/c3-loader.js'), 'utf8');
  let booted = 0;
  let abortedCount = 0;
  const timers = [];
  const headChildren = [];
  const sandbox = {
    console: { warn: () => {} },
    Date, Math, Object, Array, String, Number, Boolean,
    AbortController: function MockAbort() {
      this.signal = { aborted: false };
      this.abort = () => { this.signal.aborted = true; abortedCount++; };
    },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    fetch: (url) => {
      if (url.includes('c3-dm-lore')) return new Promise(() => {}); // hangs forever!
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
    },
    document: {
      currentScript: { src: 'https://example.test/js/campaign3/c3-loader.js?v=237' },
      readyState: 'complete',
      documentElement: { classList: { add: () => {} } },
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: () => null,
      createElement: (tag) => ({ tag, rel: '', href: '', src: '', onload: null, onerror: null, remove: () => {} }),
      head: {
        appendChild: (el) => {
          headChildren.push(el);
          if (el.tag === 'script' && typeof el.onload === 'function') {
            Promise.resolve().then(() => el.onload());
          }
        }
      },
      addEventListener: () => {}
    },
    window: {
      NeuroDeckC3Data: { setWorld: () => {}, setCatalog: () => {} },
      NDAI: { setDmLore: () => {} },
      NDC3: { boot: () => { booted++; } }
    }
  };
  sandbox.window.document = sandbox.document;
  sandbox.NDC3 = sandbox.window.NDC3;
  vm.runInNewContext(src, sandbox, { filename: 'js/campaign3/c3-loader.js' });

  // Drain microtasks for script loads and the 2 fast JSON fetches
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(booted, 0, 'waiting while c3-dm-lore.v1.json is stalled');
  assert.ok(timers.some((t) => t.ms === 8000), '8s timeout timer registered for config fetches');

  // Fire the 8s timeout timers
  timers.filter((t) => t.ms === 8000).forEach((t) => t.fn());
  assert.ok(abortedCount >= 1, 'AbortController aborted stalled fetch');
  assert.equal(booted, 1, 'NDC3.boot() still fires after 8s timeout instead of freezing forever');
});

test('W30.5 telemetry.js prototype-key sanitization & version v3.43.0 / pin >= 237 contracts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/telemetry.js'), 'utf8');
  const sandbox = {
    console: { warn: () => {} },
    Date, Math, JSON, Object, Array, String, Number, Boolean, isFinite,
    setTimeout: () => 1,
    clearTimeout: () => {},
    window: { addEventListener: () => {}, location: { href: 'https://test/' } },
    document: { readyState: 'complete', addEventListener: () => {} },
    navigator: { userAgent: 'test' }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'js/telemetry.js' });

  const badPayload = JSON.parse('{"__proto__":{"polluted":true},"constructor":"x","prototype":"y","ok":42}');
  sandbox.NDTelemetry.event('w30_evt', badPayload);
  sandbox.NDTelemetry.error('W30_ERR', 'boom', badPayload);
  const ring = sandbox.NDTelemetry.ring();
  const ev = ring.find((e) => e.n === 'w30_evt');
  const errEv = ring.find((e) => e.n === 'error' && e.d && e.d.code === 'W30_ERR');
  assert.equal(ev.d.ok, 42);
  assert.equal(Object.prototype.hasOwnProperty.call(ev.d, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ev.d, 'prototype'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ev.d, '__proto__'), false);
  assert.equal(ev.d.polluted, undefined);
  assert.equal(errEv.d.ok, 42);
  assert.equal(Object.prototype.hasOwnProperty.call(errEv.d, 'constructor'), false);
  assert.equal(({}).polluted, undefined, 'Object.prototype must never be polluted');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const verMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(tauriConf.version);
  assert.ok(verMatch && (Number(verMatch[1]) > 3 || (Number(verMatch[1]) === 3 && Number(verMatch[2]) >= 43)));
  assert.ok(cargoToml.includes('version = "' + tauriConf.version + '"'));
  const pinMatch = /nd-shell-v(\d+)/.exec(swJs);
  assert.ok(pinMatch && Number(pinMatch[1]) >= 237);
});
