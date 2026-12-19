'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const NDI18n = require('../js/i18n.js');
const { buildRolePrompt, sanitizeRoleOutput } = require('../service/nd-ai-proxy/server.cjs');

test('AAA-14.1: config/i18n-en-content.v1.json covers all 80 events, 8 orders, 11 bosses & 0 Cyrillic', () => {
  const rawEn = fs.readFileSync(path.join(ROOT, 'config', 'i18n-en-content.v1.json'), 'utf8');
  assert.ok(!/[А-Яа-яЁё]/.test(rawEn), 'EN content pack must contain 0 Cyrillic characters');
  const pack = JSON.parse(rawEn);
  const srcEv = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'c3-events.v1.json'), 'utf8'));

  const allEvents = [...srcEv.events, ...srcEv.chainEvents, ...srcEv.chronicleEvents];
  assert.equal(allEvents.length, 80);
  for (const e of allEvents) {
    assert.ok(pack.events[e.id] && pack.events[e.id].title && pack.events[e.id].text, `missing EN event ${e.id}`);
  }
  for (const o of srcEv.orders) {
    assert.ok(pack.orders[o.id] && pack.orders[o.id].name && pack.orders[o.id].sub, `missing EN order ${o.id}`);
  }
  for (let i = 1; i <= 11; i++) {
    const b = pack.bosses[String(i)];
    assert.ok(b && b.name && b.dialogues && b.dialogues.intro && b.artifact && b.artifact.name, `missing EN boss ${i}`);
  }
  // Confirm EN content pack is NOT in sw.js SHELL precache (lazy loaded, 0 B RU overhead)
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(!sw.includes('i18n-en-content.v1.json'), 'EN content pack must stay lazy outside SW precache');
});

test('AAA-14.2: NDI18n trEvent/trOrder/trBoss/trWorld/trOracle return RU untouched and EN when active', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'i18n-en-content.v1.json'), 'utf8'));
  try {
    NDI18n._resetForTests();
    NDI18n.setContentPackForTests(pack);
    const ruEv = { id: 'ev_cart', title: 'Застрявшая подвода', text: 'Русский текст', a: { label: 'А' }, b: { label: 'Б' } };
    assert.equal(NDI18n.trEvent(ruEv).title, 'Застрявшая подвода');

    NDI18n.setLang('en');
    const enEv = NDI18n.trEvent(ruEv);
    assert.equal(enEv.title, 'Mired Merchant Wagon');
    assert.equal(enEv.a.label, 'Collect road toll');
    assert.equal(NDI18n.trOrder({ id: 'march', name: 'Марш' }).name, 'March of {SG}');
    assert.equal(NDI18n.trBoss({ num: 1, name: 'Гнилоух' }).name, 'Rot-Ear, Shepherd of Plague Herds');
    assert.equal(NDI18n.trWorld('HERO_STANCES', 'shield', 'name', 'Щит'), 'Iron Shieldwall');
    assert.ok(NDI18n.trOracle('advisor_verdict', 'Фронт').includes('frontier'));
  } finally {
    NDI18n.setContentPackForTests(null);
    NDI18n._resetForTests();
  }
});

test('AAA-14.3: AI Proxy server.cjs honors payload.lang=en in buildRolePrompt & sanitizeRoleOutput', () => {
  const enPrompt = buildRolePrompt('advisor', { lang: 'en', hero: { level: 3 } });
  assert.ok(enPrompt.messages[0].content.includes('Dark Steel English'), 'EN directive appended to system prompt');
  const enOut = sanitizeRoleOutput('advisor', { verdict: 'Hold the line.' }, '', { lang: 'en' });
  assert.ok(!/[А-Яа-яЁё]/.test(enOut.habitAction + enOut.mapMove), 'EN fallbacks contain no Cyrillic');
});
