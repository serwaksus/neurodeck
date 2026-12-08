'use strict';
// Ф6 «Гримуар связей, Тотемы и Цели ↔ Королевство»: 0 ОД, строгие потолки RELIC_CAPS, реальный вклад в карту.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const R = require('../js/campaign3/c3-runtime.js');

test('Ф6-1: тотемы Волк (+5% loot) и Медведь (+5% def) работают через calcRelicBonuses в потолках RELIC_CAPS и дают 0 ОД', () => {
    const wolf = M.calcRelicBonuses(null, null, 'wolf');
    assert.equal(wolf.loot, 0.05);
    assert.equal(wolf.totemCount, 1);
    assert.equal(wolf.activeCount, 1);

    const bear = M.calcRelicBonuses(null, null, 'bear');
    assert.equal(bear.def, 0.05);
    assert.equal(bear.totemCount, 1);

    const owl = M.calcRelicBonuses(null, null, 'owl');
    assert.equal(owl.totemCount, 0, 'Сова даёт XP в app.js, без дубля в Kingdom RELIC_KEYS');

    // Потолок RELIC_CAPS не пробивается даже с реликвиями + тотемом
    const maxed = M.calcRelicBonuses(['bootsWanderer'], { defeated: [9] }, 'wolf');
    assert.equal(maxed.loot, D.RELIC_CAPS.loot, '0.08 + 0.10 + 0.05 клампится на RELIC_CAPS.loot = 0.15');
    M.setRelics(null); // чистота глобала после теста
});

test('Ф6-2: Гримуар связей — axis снимает 1 тень самого сильного порока; blades/triumvirate/dawn дают ресурсы и строго 0 ОД', () => {
    const s = M.newState('2026-10-10');
    const apBefore = s.ap.slice();
    s.fac[1].sh = [0, 0, 0, 0, 0.5, 1, 1]; // Разум: 2.5 тени (самый сильный)
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 1];   // Тело: 1 тень
    const rAxis = M.applyCombo(s, 'axis');
    assert.equal(rAxis.ok, true);
    assert.equal(rAxis.fac, 1);
    assert.equal(rAxis.removed, 1);
    assert.equal(M.facSum(s, 1), 1.5);

    const st0 = s.res.st, wl0 = s.res.wl;
    assert.equal(M.applyCombo(s, 'blades').ok, true);
    assert.equal(M.applyCombo(s, 'triumvirate').ok, true);
    assert.equal(M.applyCombo(s, 'dawn').ok, true);
    assert.equal(s.res.st, st0 + 2 + 3 + 1);
    assert.equal(s.res.wl, wl0 + 1);
    assert.deepEqual(s.ap, apBefore, 'C4: Гримуар даёт строго 0 ОД');
});

test('Ф6-3: Цели ↔ Королевство — short/medium/long дают ресурс сферы и ослабляют логово с полом WEAKEN_GAR_FLOOR, 0 ОД', () => {
    const s = M.newState('2026-10-10');
    const apBefore = s.ap.slice();
    const bNode = D.FACTIONS[0].bastion;
    const gar0 = s.gar[bNode];
    const r = M.applyGoalComplete(s, 'body', 'long');
    assert.equal(r.ok, true);
    assert.equal(r.res, 6);
    assert.equal(s.res.st, 6);
    assert.equal(s.gar[bNode], Math.round(gar0 * 0.88), 'длинная цель: −12% гарнизону оплота Тела');
    assert.deepEqual(s.ap, apBefore, 'C4: Цели дают строго 0 ОД');

    // Пол WEAKEN_GAR_FLOOR (50%) не пробивается многократными целями
    for (let i = 0; i < 20; i++) M.applyGoalComplete(s, 'body', 'long');
    assert.equal(s.gar[bNode], Math.round(D.NODES[bNode].gar * D.C.WEAKEN_GAR_FLOOR), 'пол 50% держится');
});

test('Ф6-4: NDC3 рантайм прокидывает onCombo, onGoalComplete и totem в syncRelics', () => {
    let curTotem = 'bear';
    const api = R.create({
        getFlag: () => true,
        dayKey: () => '2026-10-10',
        takeStash: () => undefined,
        takeEarly: () => null,
        legacySource: () => ({}),
        sphereRanks: () => [],
        cardsBySphere: () => [0, 0, 0, 0],
        sanitize: (x) => x,
        save: () => {},
        render: () => {},
        toast: () => {},
        relicSource: () => ({ equipped: null, bosses: null, totem: curTotem }),
    });
    api.ensure();
    assert.equal(M.getRelics().def, 0.05, 'Медведь синхронизировался на ensure()');
    const rg = api.onGoalComplete('int', 'medium');
    assert.equal(rg.ok, true);
    assert.equal(rg.res, 4);
    assert.equal(api.getState().res.kn, 4);
    assert.equal(api.onCombo('blades').ok, true);
    assert.equal(api.getState().res.st, 2);
    curTotem = null;
    api.syncRelics(false);
    assert.equal(M.getRelics().def, 0);
});
