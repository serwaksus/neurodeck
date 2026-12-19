'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const NDHorizon3 = require('../js/aaa-horizon3.js');
const NDSmart = require('../js/smart-habits.js');
const NDArmory = require('../js/armory.js');
const NDNative = require('../js/native-bridge.js');

test('AAA-11.1: raw js/app.js trimmed cleanly below 315 KiB with shims intact', () => {
  const appBytes = fs.statSync(path.join(ROOT, 'js', 'app.js')).size;
  assert.ok(appBytes < 315 * 1024, `raw js/app.js (${(appBytes / 1024).toFixed(2)} KiB) must be < 315 KiB`);
  assert.equal(typeof NDSmart.buildSphereRadarHtml, 'function');
  assert.equal(typeof NDSmart.buildGrimoireHtml, 'function');
  assert.equal(typeof NDSmart.renderGoalsDom, 'function');
  assert.equal(typeof NDArmory.bindUI, 'function');
  assert.equal(typeof NDArmory.ui.renderPaperdollFigure, 'function');
  assert.equal(typeof NDArmory.ui.renderBackpack, 'function');
  assert.equal(typeof NDNative.tg.initTelegram8, 'function');
});

test('AAA-11.2: #bossRewardModal.reveal uses crisp <= 220ms cascade without blank opacity: 0 delay', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  assert.ok(css.includes('ndRevealFade 0.22s ease both'), 'boss reward reveal uses snappy 0.22s animation');
  assert.ok(!css.includes('--nd-rv: 0.45s'), 'legacy 450ms blank delay removed');
  assert.ok(css.includes('--nd-rv: 0.07s'), '70ms stagger present');
});

test('AAA-11.3: NDHorizon3 3-step Interactive Guided FTUE lifecycle (start -> advance -> finish / skip)', () => {
  const store = Object.create(null);
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  try {
    NDHorizon3.resetFtue();
    assert.equal(NDHorizon3.isFtueDone(), false);
    assert.equal(NDHorizon3.getFtueStep(), 0);

    assert.equal(NDHorizon3.startFtue({ force: true }), true);
    assert.equal(NDHorizon3.getFtueStep(), 1);
    NDHorizon3.advanceFtue(2);
    assert.equal(NDHorizon3.getFtueStep(), 2);
    NDHorizon3.advanceFtue(3);
    assert.equal(NDHorizon3.getFtueStep(), 3);
    NDHorizon3.advanceFtue(4);
    assert.equal(NDHorizon3.getFtueStep(), 0);
    assert.equal(NDHorizon3.isFtueDone(), true);
    assert.equal(store[NDHorizon3.FTUE_KEY], 'done');

    // Second start without force must be no-op
    assert.equal(NDHorizon3.startFtue(), false);

    // Skip flow
    NDHorizon3.resetFtue();
    NDHorizon3.startFtue({ force: true });
    NDHorizon3.skipFtue();
    assert.equal(NDHorizon3.getFtueStep(), 0);
    assert.equal(NDHorizon3.isFtueDone(), true);
    assert.equal(store[NDHorizon3.FTUE_KEY], 'skipped');
  } finally {
    NDHorizon3.resetFtue();
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});
