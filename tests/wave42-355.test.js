'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const storageSrc = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

function extractBlock(src, startMarker) {
  const idx = src.indexOf(startMarker);
  assert.ok(idx >= 0, `Missing ${startMarker}`);
  let depth = 0;
  let started = false;
  for (let i = idx; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') {
      depth--;
      if (started && depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`Unbalanced block for ${startMarker}`);
}

test('W42.1 storage.js: autoCloudSave aborts cleanly on cs.getItem error without blind PUT', () => {
  const fnSrc = extractBlock(storageSrc, 'function autoCloudSave(');
  const calls = { push: 0, badges: [] };
  const csErr = { getItem(_k, cb) { cb(new Error('network_down'), null); } };
  const runErr = new Function(
    'window', '_pushInFlight', 'getCloudStorage', 'FORGED', 'pushCloudChunks',
    'updateSyncBadge', 'showToast', 'CLOUD_META_KEY', 'ndCloudDiverged', 'smartCloudSync', 'setTimeout', 'ndTel',
    fnSrc + '; return autoCloudSave;'
  );

  // Regular auto-save & non-bypass force-save MUST NOT push on GET error
  const autoSave = runErr({}, false, () => csErr, [{ id: 1 }], () => { calls.push++; }, (b) => calls.badges.push(b), () => {}, 'nd_meta', () => false, () => {}, () => {}, () => {});
  autoSave('{"savedAt":1700000000000}', false, false);
  autoSave('{"savedAt":1700000000000}', true, false);
  assert.equal(calls.push, 0, 'GET nd_meta failure must never fall through to blind pushCloudChunks');
  assert.deepEqual(calls.badges, ['offline', 'offline']);

  // Explicit user override (force=true, bypassConflictCheck=true) still allowed
  autoSave('{"savedAt":1700000000000}', true, true);
  assert.equal(calls.push, 1, 'Explicit force+bypass override still pushes');
});

test('W42.2 storage.js: saveGameState multi-tab adopt aborts without overwriting future-schema save', () => {
  const saveFnSrc = extractBlock(storageSrc, 'function saveGameState(');
  const store = {
    neurodeck_gen: '10',
    neurodeck_full_save: JSON.stringify({ v: 99, gen: 10, forged: [{ id: 1, name: 'Future' }] })
  };
  const ls = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  let toastCount = 0;
  let applyCalls = 0;
  const saveGameState = new Function(
    'window', 'localStorage', 'GEN_KEY', 'EVER_SAVED_KEY', 'SCHEMA_VERSION',
    '_applyingSync', 'stateGen', 'localEpoch', 'FORGED', 'HERO', 'STATS', 'GOALS', 'INVENTORY',
    'lastDayReset', 'forgedIdCounter', 'uidCounter', 'goalIdCounter', 'xpHistory', 'bloodOath', 'lastWeekReset',
    'TASKS', 'taskIdCounter', 'hirePool', 'applySyncData', 'showToast', 'ensureStrongholdState',
    'pruneAgedHistory', 'saveToIDB', 'saveGoals', 'autoCloudSave', 'NDNative', 'NDC3', 'NDAI', 'STATE_GUARDS',
    saveFnSrc + '; return saveGameState;'
  )(
    {}, ls, 'neurodeck_gen', 'neurodeck_ever_saved', 14,
    false, 1, 0, [{ id: 1, name: 'Old' }], {}, {}, [], {},
    '2026-12-17', 100, 1, 1, [], null, null,
    [], 1, [],
    () => { applyCalls++; return false; }, // simulates SAVE_FROM_FUTURE rejection
    () => { toastCount++; },
    () => {}, () => {}, () => {}, () => {}, () => {}, undefined, undefined, undefined, undefined
  );

  saveGameState();
  assert.equal(applyCalls, 1);
  assert.equal(toastCount, 0, 'Rejected adopt must not show synced toast');
  assert.equal(store.neurodeck_gen, '10', 'GEN_KEY must NOT be incremented over future-schema save');
  assert.equal(JSON.parse(store.neurodeck_full_save).v, 99, 'Future-schema save in localStorage must stay intact');
});

test('W42.3 app.js: renderGoals parses full ISO deadline strings without NaN & createGoal uses MSK +03:00', () => {
  const renderSrc = extractBlock(appSrc, 'function renderGoals(');
  const createSrc = extractBlock(appSrc, 'function createGoal(');

  assert.ok(createSrc.includes("+ ':00+03:00'"), 'createGoal parses deadline in MSK (+03:00)');
  assert.ok(createSrc.includes('isNaN(deadline.getTime())'), 'createGoal guards invalid Date');

  // Execute renderGoals deadline normalization directly against ISO, date-only, and invalid strings
  const goals = [
    { id: 1, type: 'short', name: 'ISO', deadline: '2026-12-20T00:00:00.000Z', totalSteps: 1, currentStep: 0, steps: [{ text: 's', done: false }], stat: 'str', xp: 30, gold: 10, statBonus: 1 },
    { id: 2, type: 'short', name: 'DateOnly', deadline: '2026-12-21', totalSteps: 1, currentStep: 0, steps: [{ text: 's', done: false }], stat: 'str', xp: 30, gold: 10, statBonus: 1 },
    { id: 3, type: 'short', name: 'Broken', deadline: 'not-a-date', totalSteps: 1, currentStep: 0, steps: [{ text: 's', done: false }], stat: 'str', xp: 30, gold: 10, statBonus: 1 }
  ];
  const fakeList = { innerHTML: '', appendChild() {} };
  const renderGoals = new Function(
    'document', 'GOALS', 'currentGoalFilter', 'GOAL_REWARDS', 'STATS', 'esc', 'updateHeroSummary',
    renderSrc + '; return renderGoals;'
  )(
    { getElementById: () => fakeList, createElement: () => ({ className: '', innerHTML: '' }) },
    goals, 'all', { short: { label: 'Краткая' } }, { str: { color: '#fff', icon: '⚔' } }, (s) => String(s), () => {}
  );
  renderGoals();
  assert.equal(goals[0].deadline, Date.parse('2026-12-20T00:00:00.000Z'), 'Full ISO string parsed cleanly without NaN');
  assert.equal(goals[1].deadline, Date.parse('2026-12-21T23:59:59+03:00'), 'Date-only string parsed at MSK end of day');
  assert.equal(goals[2].deadline, null, 'Invalid deadline string normalized to null instead of NaN');
});

test('W42.4 app.js: dqProgress ignores stale non-today dailyQuests', () => {
  const dqSrc = extractBlock(appSrc, 'function dqProgress(');
  const stale = { day: '2026-12-16', progress: { gold: 0 } };
  const fresh = { day: '2026-12-17', progress: { gold: 0 } };
  const makeRun = (dq) => new Function('dailyQuests', 'getMSKDayKey', dqSrc + '; return dqProgress;')(dq, () => '2026-12-17');

  makeRun(stale)('gold', 25);
  assert.equal(stale.progress.gold, 0, 'Stale yesterday dailyQuests must not accumulate today progress');

  makeRun(fresh)('gold', 25);
  assert.equal(fresh.progress.gold, 25, 'Current-day dailyQuests accumulates progress normally');
});

test('W42.5 Version v3.55.0, SW pin >= 249 & app.js size budget contracts', () => {
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const nb = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const cmp = (a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
  const nbVer = (nb.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
  assert.ok(cmp(cargoVer, '3.55.0') >= 0, `Cargo.toml version ${cargoVer} >= 3.55.0`);
  assert.equal(tauri.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
  assert.equal(nbVer, cargoVer, 'native-bridge.js matches Cargo.toml');

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 249, `sw.js pin ${swPin} >= 249`);
  assert.equal(htmlPin, swPin, 'index.html pin matches sw.js');
  assert.ok(Buffer.byteLength(appSrc, 'utf8') < 330 * 1024, 'raw js/app.js stays under 330 KiB');
});
