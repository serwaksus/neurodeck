'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function makeMemStorage() {
  const map = Object.create(null);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; }
  };
}

function makeFakeC3State() {
  return {
    mp: 1,
    wk: 2,
    day: '2026-12-18',
    done: false,
    own: '0'.repeat(7) + '1' + '0'.repeat(25), // 1 lair captured (index 7)
    deedsToday: 3,
    apDay: [1, 1, 0, 1],
    ap: [0, 0, 0, 0],
    res: { g: 60, st: 4, kn: 2, wl: 2, in: 2 },
    heroes: [
      { lvl: 1, army: { t1: 10, t2: 0 } },
      { lvl: 1, army: { t1: 10, t2: 0 } },
      { lvl: 1, army: { t1: 10, t2: 0 } },
      { lvl: 1, army: { t1: 10, t2: 0 } }
    ]
  };
}

test('AAA-5.1 NDSocial: default OFF, 0 network, empty panelHtml, 0 C3 save keys added', () => {
  globalThis.localStorage = makeMemStorage();
  const S = require('../js/social.js');
  S._resetForTests();

  assert.equal(S.isEnabled(), false, 'Shared Front must default to OFF');
  const st = makeFakeC3State();
  const keysBefore = Object.keys(st).sort();
  assert.equal(S.panelHtml(st, false), '', 'panelHtml must be empty when OFF');
  assert.deepEqual(Object.keys(st).sort(), keysBefore, 'must not add keys to C3 save state');
});

test('AAA-5.2 NDSocial: callsign validation enforces charset, length, and stopword filter', () => {
  globalThis.localStorage = makeMemStorage();
  const S = require('../js/social.js');
  S._resetForTests();

  assert.equal(S.validateCallsign('Страж Севера').ok, true);
  assert.equal(S.validateCallsign('Iron-Wolf 7').ok, true);
  assert.equal(S.validateCallsign('ab').ok, false, 'too short');
  assert.equal(S.validateCallsign('a'.repeat(17)).ok, false, 'too long');
  assert.equal(S.validateCallsign('<b>Hero</b>').ok, false, 'HTML rejected');
  assert.equal(S.validateCallsign('Admin01').ok, false, 'reserved stopword rejected');
  assert.equal(S.validateCallsign('---').ok, false, 'non-alnum rejected');

  const saved = S.setCallsign('  Страж   Рубежа  ');
  assert.equal(saved.ok, true);
  assert.equal(S.getCallsign(), 'Страж Рубежа');
});

test('AAA-5.3 NDSocial: social-front.v1.json checksum, expiry, tamper rejection & capped contribution', () => {
  globalThis.localStorage = makeMemStorage();
  const S = require('../js/social.js');
  S._resetForTests();

  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/social-front.v1.json'), 'utf8'));
  const valid = S.validateArtifact(doc, Date.parse('2026-12-18T12:00:00Z'));
  assert.ok(valid, 'shipped social-front.v1.json must validate cleanly');

  const tampered = JSON.parse(JSON.stringify(doc));
  tampered.goal.current += 99;
  assert.equal(S.validateArtifact(tampered, Date.parse('2026-12-18T12:00:00Z')), null, 'tampered artifact must be rejected');

  const expired = S.validateArtifact(doc, Date.parse('2030-01-01T00:00:00Z'));
  assert.equal(expired, null, 'expired artifact must be rejected');

  const st = makeFakeC3State();
  const contrib = S.buildContribution(st, doc.week);
  assert.ok(contrib.lairs >= 0 && contrib.lairs <= 5);
  assert.ok(contrib.deeds >= 0 && contrib.deeds <= 42);
  assert.ok(contrib.score >= 0 && contrib.score <= 400);
  assert.equal('userId' in contrib, false);
  assert.equal('tgId' in contrib, false);
  assert.equal('cards' in contrib, false);

  S.setEnabled(true);
  S.setFrontForTests(doc, Date.parse('2026-12-18T12:00:00Z'));
  const gold0 = st.res.g;
  const ap0 = st.ap.slice();
  const claim1 = S.claimFrontTier(st, 't1');
  assert.equal(claim1.ok, true);
  assert.equal(st.res.g, gold0 + 15);
  assert.deepEqual(st.ap, ap0, 'C4 invariant: tier reward grants 0 AP');
  assert.equal(S.claimFrontTier(st, 't1').reason, 'claimed', 'double-claim blocked');
  assert.ok(S.panelHtml(st, true).includes('c3-soc-bar'), 'panel renders when opted-in with valid artifact');
});

test('AAA-5.4 NDSocial: NDS1 Sealed Aid minting, self-redeem block, expiry, weekly/recipe caps & C4 0 AP', () => {
  const senderLs = makeMemStorage();
  const recvLs = makeMemStorage();
  const S = require('../js/social.js');

  // Sender mints 1 code (mercs)
  globalThis.localStorage = senderLs;
  S._resetForTests();
  const senderState = makeFakeC3State();
  const r1 = S.issueAid(senderState, 'mercs', '2026-12-18', () => 0.123456);
  assert.equal(r1.ok, true);
  assert.ok(r1.code.startsWith('NDS1.'));
  assert.equal(senderState.res.g, 45, 'sender pays 15 gold sink');

  // Daily cap (1/day)
  assert.equal(S.issueAid(senderState, 'ration', '2026-12-18', () => 0.222).reason, 'daily_cap');

  // Self-redeem blocked
  assert.equal(S.redeemAid(senderState, r1.code, 0, '2026-12-18', '1:w2').reason, 'self');

  // Mint 2 more codes on later days for recipient cap testing
  const r2 = S.issueAid(senderState, 'aegis', '2026-12-19', () => 0.345678);
  const r3 = S.issueAid(senderState, 'ration', '2026-12-20', () => 0.567891);
  const r4 = S.issueAid(senderState, 'mercs', '2026-12-21', () => 0.789123);
  assert.equal(r2.ok && r3.ok && r4.ok, true);

  // Switch to recipient profile
  globalThis.localStorage = recvLs;
  S._resetForTests();
  const recvState = makeFakeC3State();
  const ap0 = recvState.ap.slice();

  // Expired (> 7 days) rejected
  assert.equal(S.redeemAid(recvState, r1.code, 0, '2026-12-27', '1:w2').reason, 'expired');

  // Redeem mercs (+2 t2, 0 AP)
  const a1 = S.redeemAid(recvState, r1.code, 0, '2026-12-20', '1:w2');
  assert.equal(a1.ok, true);
  assert.equal(recvState.heroes[0].army.t2, 2);
  assert.deepEqual(recvState.ap, ap0, 'C4 invariant: mercs aid grants 0 AP');

  // Duplicate nonce & same-recipe stacking rejected
  assert.equal(S.redeemAid(recvState, r1.code, 0, '2026-12-20', '1:w2').reason, 'duplicate');
  assert.equal(S.redeemAid(recvState, r4.code, 0, '2026-12-21', '1:w2').reason, 'recipe_cap');

  // Redeem aegis (+2 st, +2 wl) & ration (+25 g)
  const a2 = S.redeemAid(recvState, r2.code, 0, '2026-12-20', '1:w2');
  const a3 = S.redeemAid(recvState, r3.code, 0, '2026-12-20', '1:w2');
  assert.equal(a2.ok && a3.ok, true);
  assert.equal(recvState.res.st, 6);
  assert.equal(recvState.res.wl, 4);
  assert.equal(recvState.res.g, 85);
  assert.deepEqual(recvState.ap, ap0, 'C4 invariant: all aid recipes grant 0 AP');

  // Weekly cap (3/week) enforced
  assert.equal(S.redeemAid(recvState, r4.code, 0, '2026-12-21', '1:w2').reason, 'weekly_cap');
});

test('AAA-5.5 NDI18n: defaults to ru, translates RU->EN phrases & patterns, round-trips DOM losslessly', () => {
  globalThis.localStorage = makeMemStorage();
  const I = require('../js/i18n.js');
  I._resetForTests();

  assert.equal(I.getLang(), 'ru');
  assert.equal(I.isEn(), false);
  assert.equal(I.trText('Королевство'), 'Королевство');

  assert.equal(I.setLang('en'), true);
  assert.equal(I.isEn(), true);
  assert.equal(I.trText('Колода'), 'Deck');
  assert.equal(I.trText('Королевство'), 'Kingdom');
  assert.equal(I.trText('Герой'), 'Hero');
  assert.equal(I.trText('Дневник'), 'Journal');
  assert.equal(I.trText('🗺 Карта 2'), '🗺 Map 2');
  assert.equal(I.trText('логова 3/5 · нед. 4/12'), 'lairs 3/5 · wk. 4/12');
  assert.equal(I.trText('2 хода'), '2 moves');
  assert.equal(I.trText('1 ход'), '1 move');
  assert.ok(I.kt('vh_sh').includes('Every deed grants a move'));

  // Minimal fake DOM node round-trip RU -> EN -> RU
  const txtNode = { nodeType: 3, nodeValue: 'Королевство' };
  const el = {
    nodeType: 1,
    tagName: 'BUTTON',
    attrs: { title: 'Куда дойду?' },
    childNodes: [txtNode],
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; }
  };

  I.applyDom(el);
  assert.equal(txtNode.nodeValue, 'Kingdom');
  assert.equal(el.getAttribute('title'), 'Reachable?');

  I.setLang('ru');
  I.applyDom(el);
  assert.equal(txtNode.nodeValue, 'Королевство', 'switching back to ru restores original text');
  assert.equal(el.getAttribute('title'), 'Куда дойду?', 'switching back to ru restores original attribute');
});

test('AAA-5.6 Desktop War Room CSS, PWA manifest & verify-release.cjs gate', () => {
  const c3Css = fs.readFileSync(path.join(ROOT, 'css/campaign3.css'), 'utf8');
  const styleCss = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

  assert.ok(c3Css.includes('container: realm / inline-size;'), 'campaign3.css activates realm container');
  assert.ok(c3Css.includes('@media (min-width:1101px)'), 'campaign3.css defines Desktop War Room grid');
  assert.ok(styleCss.includes('.nd-warroom-bar'), 'style.css defines Desktop hotkey bar');
  assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3, 'manifest.json has >= 3 shortcuts');
  assert.ok(Array.isArray(manifest.display_override) && manifest.display_override.includes('standalone'));

  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools/verify-release.cjs')], { encoding: 'utf8' });
  assert.ok(/RELEASE READY v\d+\.\d+\.\d+/.test(out), `verify-release output: ${out}`);
});
