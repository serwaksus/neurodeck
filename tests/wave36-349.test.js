'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const RT = require('../js/campaign3/c3-runtime.js');

test('W36.1 c3-model: declareTruce/revokeTruce reject s.done & canCraftSupply exposes discounted goldCost on failure', () => {
  const s = M.newState('2026-10-07');
  s.done = 1;
  assert.equal(M.declareTruce(s, 0).ok, false);
  assert.equal(M.declareTruce(s, 0).reason, 'done');
  s.fac[0].truce = 1;
  assert.equal(M.revokeTruce(s, 0).ok, false);
  assert.equal(M.revokeTruce(s, 0).reason, 'done');
  assert.equal(s.fac[0].truce, 1, 'revokeTruce must not mutate s.done state');

  const s2 = M.newState('2026-10-07');
  const spId = D.WAR_SUPPLY_KEYS[0];
  const sp = D.WAR_SUPPLIES[spId];
  const expectedDisc = Math.round(sp.gold * 0.70);
  assert.ok(expectedDisc < sp.gold, 'Quartermaster perk must discount supply gold cost');
  s2.hp = [['sup'], [], [], []];
  s2.res.g = 0; // unaffordable gold
  s2.res[sp.res] = 10;
  const chkGold = M.canCraftSupply(s2, 0, spId);
  assert.equal(chkGold.ok, false);
  assert.equal(chkGold.reason, 'gold');
  assert.equal(chkGold.goldCost, expectedDisc, 'gold failure still reports discounted goldCost');

  // Unaffordable resource also reports discounted goldCost
  s2.res.g = expectedDisc;
  s2.res[sp.res] = 0;
  const chkRes = M.canCraftSupply(s2, 0, spId);
  assert.equal(chkRes.ok, false);
  assert.equal(chkRes.reason, 'res');
  assert.equal(chkRes.goldCost, expectedDisc);

  // Full carry capacity also reports discounted goldCost
  s2.res[sp.res] = 10;
  s2.ws = [[spId, spId], [], [], []];
  const chkFull = M.canCraftSupply(s2, 0, spId);
  assert.equal(chkFull.ok, false);
  assert.equal(chkFull.reason, 'full');
  assert.equal(chkFull.goldCost, expectedDisc);

  // Affordable exact discounted cost succeeds
  s2.ws = [[], [], [], []];
  const chkOk = M.canCraftSupply(s2, 0, spId);
  assert.equal(chkOk.ok, true);
  assert.equal(chkOk.goldCost, expectedDisc);
});

test('W36.2 c3-runtime: warChronicleHtml freezes victory week on won map and shows real week on ongoing map', () => {
  const mkRuntime = (st) => {
    const rt = RT.create({
      getFlag: () => true,
      dayKey: () => st.day,
      sanitize: (x) => x,
      save: () => {},
      render: () => {},
      toast: () => {},
      forgedCards: () => [],
      cardsBySphere: () => [1, 1, 1, 1],
      sphereRanks: () => ['C'],
      traditionsBySphere: () => [0, 0, 0, 0]
    });
    rt.load(st);
    return rt;
  };

  // Won on week 7, player still looking at chronicle during week 11 -> frozen at 7/12
  const won = M.newState('2026-10-07');
  won.wk = 10;
  won.done = 1;
  won.victory = { wk: 7, day: '2026-09-10' };
  const htmlWon = mkRuntime(won).warChronicleHtml([]);
  assert.match(htmlWon, /<span>Неделя<\/span><b>7\/12<\/b>/, 'Victory week must freeze at state.victory.wk');

  // Ongoing map at week 14 (0-based 13) -> shows 14 · после Срока
  const live = M.newState('2026-10-07');
  live.wk = 13;
  const htmlLive = mkRuntime(live).warChronicleHtml([]);
  assert.match(htmlLive, /<span>Неделя<\/span><b>14 · после Срока<\/b>/);
});

test('W36.3 ui/campaign3.js: supplyCraftHtml discounted goldCost & honest tooltips + townGarrisonHtml oath/captive guards', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');

  // supplyCraftHtml uses chk.goldCost and distinguishes supply/captive/gold/res/done reasons
  const scIdx = uiSrc.indexOf('function supplyCraftHtml(');
  const scChunk = uiSrc.slice(scIdx, scIdx + 1200);
  assert.match(scChunk, /chk && chk\.goldCost !== undefined\)\s*\?\s*chk\.goldCost\s*:\s*sp\.gold/);
  assert.match(scChunk, /chk\.reason === 'supply' \? 'Нужна линия снабжения'/);
  assert.match(scChunk, /chk\.reason === 'captive' \? 'Герой в плену'/);
  assert.match(scChunk, /chk\.reason === 'gold' \? \('Нужно ' \+ gc \+ ' 💰'\)/);
  assert.match(scChunk, /\(' \+ gc \+ '💰 '/);

  // townGarrisonHtml guards captive hero and last unit of oath-sworn tier
  const garIdx = uiSrc.indexOf('function townGarrisonHtml(');
  const garChunk = uiSrc.slice(garIdx, garIdx + 1700);
  assert.match(garChunk, /isOathLast = Boolean\(s\.po && s\.po\.h === h && s\.po\.tier === k && hc <= 1\)/);
  assert.match(garChunk, /!isCapG && hc > 0 && totalH > 1 && !isOathLast/);
  assert.match(garChunk, /Последний отряд присягнувшего полка нельзя сдать в гарнизон/);
});

test('W36.4 ui/campaign3.js: s.done & captive UI guards across stances, edicts, orders, specs, oaths, truce, dossier & ghost', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');

  const hsChunk = uiSrc.slice(uiSrc.indexOf('function heroStanceHtml('), uiSrc.indexOf('function heroStanceHtml(') + 950);
  assert.match(hsChunk, /isCap = Boolean\(M\.isHeroCaptive && M\.isHeroCaptive\(s, h\)\)/);
  assert.match(hsChunk, /Boolean\(s\.done \|\| isCap/);

  const edChunk = uiSrc.slice(uiSrc.indexOf('function edictHtml('), uiSrc.indexOf('function edictHtml(') + 1100);
  assert.match(edChunk, /disEd = Boolean\(s\.done \|\| riftLock\)/);

  const goChunk = uiSrc.slice(uiSrc.indexOf('function garrisonOrderHtml('), uiSrc.indexOf('function garrisonOrderHtml(') + 300);
  assert.match(goChunk, /s\.done \|\| s\.sg\[t\] !== 1/);

  const spChunk = uiSrc.slice(uiSrc.indexOf('function specPickerHtml('), uiSrc.indexOf('function specPickerHtml(') + 250);
  assert.match(spChunk, /!M\.heroSpec \|\| s\.done \|\| M\.heroSpec\(s, h\)/);

  const roChunk = uiSrc.slice(uiSrc.indexOf('function regimentOathHtml('), uiSrc.indexOf('function regimentOathHtml(') + 2100);
  assert.match(roChunk, /isCapO = Boolean\(M\.isHeroCaptive && M\.isHeroCaptive\(s, h\)\)/);
  assert.match(roChunk, /if \(s\.done\) return nrHtml/);

  const facChunk = uiSrc.slice(uiSrc.indexOf('function facPanel('), uiSrc.indexOf('function facPanel(') + 950);
  assert.match(facChunk, /var can = !s\.done && !s\.lz\.on && \(!anyTruce \|\| fs\.truce\)/);

  const dosChunk = uiSrc.slice(uiSrc.indexOf('function dossierHtml('), uiSrc.indexOf('function openDossier('));
  assert.match(dosChunk, /var perkOfferHtml = \(!s\.done && offer\.length\)/);
  assert.match(dosChunk, /bagFull = bag\.length >= 8/);
  assert.match(dosChunk, /unDis = Boolean\(s\.done \|\| isCapA \|\| bagFull\)/);
  assert.match(dosChunk, /xDis = Boolean\(s\.done \|\| isCapA \|\| ohCap\)/);
  assert.match(dosChunk, /eqDis = Boolean\(s\.done \|\| isCapA\)/);

  const ghChunk = uiSrc.slice(uiSrc.indexOf('function ghostHtml('), uiSrc.indexOf('function ghostHtml(') + 1400);
  assert.match(ghChunk, /duelDis = Boolean\(s\.done \|\| selCap\)/);
  assert.match(ghChunk, /data-c3="ghost-paste"'\s*\+\s*\(duelDis \?/);

  const gsbChunk = uiSrc.slice(uiSrc.indexOf('function ghostSealBoxHtml('), uiSrc.indexOf('function ghostSealBoxHtml(') + 550);
  assert.match(gsbChunk, /selCap = Boolean\(M\.isHeroCaptive && M\.isHeroCaptive\(s, selH\)\)/);
});

test('W36.5 ui/c3-battle-ui.js stale pickedReg cleanup, convoy/defense auto SFX & v3.49.0 / pin 243 contracts', () => {
  const bUiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/c3-battle-ui.js'), 'utf8');
  assert.match(bUiSrc, /if \(!canPickRegs\) pickedReg = null;/, 'render() clears stale pickedReg outside pickable phases');
  const frIdx = bUiSrc.indexOf("if (act === 'force-retreat')");
  assert.match(bUiSrc.slice(frIdx, frIdx + 220), /pickedReg = null;/, 'force-retreat clears pickedReg');
  const ordIdx = bUiSrc.indexOf("if (act === 'order'");
  assert.match(bUiSrc.slice(ordIdx, ordIdx + 360), /pickedReg = null;/, 'order execution clears pickedReg');
  const autoIdx = bUiSrc.indexOf("if (act === 'auto'");
  const autoChunk = bUiSrc.slice(autoIdx, autoIdx + 650);
  assert.match(autoChunk, /var rConv = NDC3\.act\.interceptCaptive\(h\);[\s\S]*sfx\(rConv\.win/);
  assert.match(autoChunk, /var rDef = NDC3\.act\.engageDefense\(h, fac, null\);[\s\S]*sfx\(rDef\.win/);

  const bridge = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const verMatch = bridge.match(/liveCur\s*\|\|\s*'(\d+\.\d+\.\d+)'/);
  assert.ok(verMatch);
  const cmpVer = (a, b) => {
    const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  assert.ok(cmpVer(verMatch[1], '3.49.0') >= 0, `APP_VERSION >= 3.49.0 (got ${verMatch[1]})`);
  assert.equal(tauri.version, verMatch[1]);
  assert.ok(cargo.includes(`version = "${verMatch[1]}"`));

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 243, `SW pin >= 243 (got ${swPin})`);
  assert.equal(swPin, htmlPin);
});
