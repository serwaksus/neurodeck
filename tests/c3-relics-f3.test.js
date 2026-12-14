'use strict';
// Ф3 «Реликвии ↔ Королевство»:
// — все 13 реликвий экипировки (ARTIFACTS) и все 11 трофеев боссов (BOSS_ARTIFACTS) имеют пассивный эффект в Королевстве;
// — жёсткие потолки RELIC_CAPS, дедупликация, учёт rewardChoice/pendingReward, 0 байт в сейве c3;
// — инвариант 0 ОД (C4/C18) и неприкосновенность DEED_GOLD_CAP_DAY = 10;
// — проверка всех 9 каналов (atk, attr, def, income, hire, build, shadow, loot, tactic) и рантайма NDC3.syncRelics.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const RT = require('../js/campaign3/c3-runtime.js');
const SD = require('../js/bosses-data.js');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

// The original complete loadout. Mutually exclusive alternatives are tested separately.
const BASE_RELIC_IDS = ['swordDiscipline','shieldWill','amuletFocus','ringCharisma','bootsWanderer',
    'crownArchon','capeShadows','chestVirtue','ringInsight'];
const ALL_BOSS_NUMS = SD.BOSS_ARTIFACTS.map((b) => b.num);

test('Ф3 каталог: все 13 реликвий ARTIFACTS и все 11 трофеев BOSS_ARTIFACTS покрыты и не дают ОД', () => {
    const artBlock = appSrc.slice(appSrc.indexOf('const ARTIFACTS = {'), appSrc.indexOf('const ICON_PATHS ='));
    const appIds = [...artBlock.matchAll(/^\s*([a-zA-Z0-9_]+):\s*\{\s*id:\s*'([a-zA-Z0-9_]+)'/gm)].map((m) => m[2]);
    assert.equal(appIds.length, 13);
    assert.deepEqual(appIds.slice().sort(), Object.keys(D.RELIC_EFFECTS).sort());
    for (const id of appIds) {
        assert.ok(D.RELIC_EFFECTS[id], 'нет эффекта Королевства для реликвии ' + id);
        assert.ok(D.RELIC_EFFECTS[id].label && D.RELIC_EFFECTS[id].label.length > 3, 'нужна подпись для ' + id);
        assert.equal('ap' in D.RELIC_EFFECTS[id], false, 'строго 0 ОД для ' + id);
    }
    assert.equal(ALL_BOSS_NUMS.length, 11, '11 трофеев боссов');
    for (const num of ALL_BOSS_NUMS) {
        assert.ok(D.BOSS_TROPHY_EFFECTS[num], 'нет эффекта Королевства для босса №' + num);
        assert.ok(D.BOSS_TROPHY_EFFECTS[num].label && D.BOSS_TROPHY_EFFECTS[num].label.length > 3);
        assert.equal('ap' in D.BOSS_TROPHY_EFFECTS[num], false, 'строго 0 ОД для босса №' + num);
    }
});

test('Ф3 калькулятор: потолки RELIC_CAPS, дедупликация и фильтрация rewardChoice/pendingReward', () => {
    // Пусто → все нули
    const zero = M.calcRelicBonuses({}, { defeated: [] });
    assert.equal(zero.activeCount, 0);
    assert.equal(zero.atk, 0);
    assert.equal(zero.income, 0);

    // Максимум: все 9 реликвий (с дублем) + все 11 боссов (с дублем) → всё режется по RELIC_CAPS
    const maxEq = {};
    BASE_RELIC_IDS.forEach((id, i) => { maxEq['s' + i] = { id }; });
    maxEq.dup = { id: 'swordDiscipline' }; // дубликат не должен удваиваться
    const maxRb = M.calcRelicBonuses(maxEq, { defeated: ALL_BOSS_NUMS.concat([1, 2]), rewardChoice: {}, pendingReward: null });
    assert.equal(maxRb.eqCount, 9);
    assert.equal(maxRb.bossCount, 11);
    assert.equal(maxRb.activeCount, 20);
    assert.equal(maxRb.atk, 0.07);      // 0.04 + 0.03 <= 0.10
    assert.equal(maxRb.attr, 0.12);     // 0.05 + 0.09 = 0.14 → кап 0.12
    assert.equal(maxRb.def, 0.12);      // 0.06 + 0.08 = 0.14 → кап 0.12
    assert.equal(maxRb.income, 0.15);   // 0.05 + 0.12 = 0.17 → кап 0.15
    assert.equal(maxRb.hire, 0.08);     // 0.04 + 0.04 = 0.08 (кап 0.08)
    assert.equal(maxRb.build, 0.10);    // 0.04 + 0.06 = 0.10 (кап 0.10)
    assert.equal(maxRb.shadow, 0.08);   // 0.08 <= 0.10
    assert.equal(maxRb.loot, 0.15);     // 0.08 + 0.10 = 0.18 → кап 0.15
    assert.equal(maxRb.tactic, 0.02);   // 0.02 <= 0.03

    // Выбран венец/руина или награда ещё не выбрана (pendingReward) → трофей неактивен
    const filtered = M.calcRelicBonuses({}, {
        defeated: [1, 2, 3, 4],
        rewardChoice: { 1: 'artifact', 2: 'crown', 3: 'ruin' },
        pendingReward: 4
    });
    assert.equal(filtered.bossCount, 1, 'активен только босс №1 (№2=crown, №3=ruin, №4=pending)');
    assert.equal(filtered.income, 0.03);
    assert.equal(filtered.attr, 0);
    assert.equal(filtered.def, 0);
});

test('Ф3 модель c3-model: все 9 каналов работают, сейв c3 не растёт (0 байт), 0 ОД и DEED_GOLD_CAP_DAY=10 целы', () => {
    try {
        M.setRelics(null);
        const s0 = M.newState('2026-12-08');
        s0.res = { g: 1000, st: 50, kn: 50, wl: 50, in: 50 };
        s0.heroes[0].army = { t1: 10, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 };
        s0.fac[0].sh = [3];
        const snap0 = JSON.stringify(s0);

        const adjNode = M.ADJ[D.TOWNS[0]][0];
        const baseAtk = M.armyPower(s0, 0);
        const baseDefTown = M.nodeDefense(s0, D.TOWNS[0]);
        const baseDefEnemy = M.nodeDefense(s0, adjNode);
        const baseIncome = M.townIncome(s0, 0);
        const baseHire = M.hireGold(s0, 't1', 10);
        const baseThCost = M.townHallCost(s0, 0).g;
        const baseDwCost = M.dwellingCost(s0, 0, 't2').g;
        const baseFacPow = M.facPower(s0, 0);
        const baseBp = M.battleParams(s0, 0, adjNode, { kind: 'rush', p: 0.15 });

        // Включаем все 9 реликвий + 11 трофеев
        const maxEq = {};
        BASE_RELIC_IDS.forEach((id, i) => { maxEq['s' + i] = { id }; });
        M.setRelics(M.calcRelicBonuses(maxEq, { defeated: ALL_BOSS_NUMS, rewardChoice: {}, pendingReward: null }));

        // 0 байт в сейве c3!
        assert.equal(JSON.stringify(s0), snap0, 'реликвии не мутируют состояние и не раздувают сейв c3');

        // 1. atk (+7%)
        assert.equal(M.armyPower(s0, 0), Math.round(baseAtk * 1.07));
        // 2. def (+12% на свои узлы, вражеские не растут!)
        assert.equal(M.nodeDefense(s0, D.TOWNS[0]), Math.round(baseDefTown * 1.12));
        assert.equal(M.nodeDefense(s0, adjNode), baseDefEnemy, 'оборона врага от наших реликвий не растёт');
        // 3. income (+15%)
        assert.equal(M.townIncome(s0, 0), Math.round(baseIncome * 1.15));
        // 4. hire (−8%) и защита от регрессии Ярмарки 3 ур. (0.70 → 0.62, не режется вверх!)
        assert.ok(M.hireGold(s0, 't1', 10) < baseHire, 'скидка найма снижает цену');
        s0.towns[3].hall = 3;
        const h3WithRelic = M.hireGold(s0, 't7', 1); // 3600 * 0.62 = 2232
        M.setRelics(null);
        const h3NoRelic = M.hireGold(s0, 't7', 1);   // 3600 * 0.70 = 2520
        assert.equal(h3NoRelic, 2520, 'Ярмарка 3 ур. без реликвий даёт −30% (2520)');
        assert.equal(h3WithRelic, Math.ceil(3600 * 0.62), 'Ярмарка 3 ур. + реликвии (−8%) складываются до 0.62');
        M.setRelics(M.calcRelicBonuses(maxEq, { defeated: ALL_BOSS_NUMS, rewardChoice: {}, pendingReward: null }));
        s0.towns[3].hall = 0;
        // 5. build (−10% только золото, ресурсы не тронуты)
        assert.equal(M.townHallCost(s0, 0).g, Math.ceil(baseThCost * 0.9));
        assert.equal(M.dwellingCost(s0, 0, 't2').g, Math.ceil(baseDwCost * 0.9));
        // 6. shadow (−8% к коэффициенту теней)
        assert.ok(M.facPower(s0, 0) < baseFacPow, 'Плащ Теней ослабляет натиск порока');
        // 7. attr (−12% потерь) и tactic (+2% поверх тактики, НЕ удваивается контр-множителем)
        const relBp = M.battleParams(s0, 0, adjNode, { kind: 'rush', p: 0.15 });
        assert.ok(relBp.attrMult < baseBp.attrMult, 'attrMult снижен на 12%');
        assert.equal(Math.round((relBp.effP - baseBp.effP) * 1000) / 1000, 0.02, 'Амулет Фокуса даёт ровно +0.02 к effP (не удваивается)');
        const noTacBp = M.battleParams(s0, 0, adjNode, null);
        assert.equal(noTacBp.effP, 0, 'без выбранной тактики бонус тактики не применяется');
        // 8. loot (+15% добычи золота при победе на враждебном узле)
        const target = D.NODES.findIndex((n, i) => M.isHostile(s0, i) && D.LOOT[n.type] && D.LOOT[n.type].g > 0);
        s0.heroes[0].node = M.ADJ[target][0];
        s0.ap[0] = 5;
        s0.heroes[0].army.t1 = 80;
        const winRes = M.engage(s0, 0, target, null);
        assert.equal(winRes.ok, true);
        assert.equal(winRes.win, true);
        assert.equal(winRes.relicAtk, 0.07);
        assert.equal(winRes.relicAttr, 0.12);
        const expectedLoot = Math.round((D.LOOT[D.NODES[target].type].g || 0) * 1.15);
        assert.equal(winRes.loot.g, expectedLoot, 'добыча золота увеличена на 15%');

        // 9. Жёсткий инвариант C4 / C14: 0 ОД без дела, потолок 6 ОД/день и 10 💰/день с дел
        const sFresh = M.newState('2026-12-08');
        M.dayEnd(sFresh, '2026-12-09', {});
        assert.deepEqual(sFresh.ap, [0, 0, 0, 0], 'C4: без дел 0 ОД даже со всеми 9+11 реликвиями');
        assert.equal(M.addDeedGold(sFresh, 50), D.C.DEED_GOLD_CAP_DAY, 'C14: потолок золота с дел остаётся 10/день');
    } finally {
        M.setRelics(null);
    }
});

test('Ф3 рантайм NDC3: syncRelics подхватывает экипировку и трофеи при boot/sync/reset', () => {
    try {
        const inv = { equipped: { weapon: { id: 'swordDiscipline' } } };
        const bosses = { defeated: [1], rewardChoice: { 1: 'artifact' }, pendingReward: null };
        let renders = 0;
        const rt = RT.create({
            getFlag: () => true,
            dayKey: () => '2026-12-08',
            sanitize: (x) => x,
            save: () => {},
            render: () => { renders++; },
            toast: () => {},
            relicSource: () => ({ equipped: inv.equipped, bosses })
        });
        rt.boot();
        const rb1 = rt.relicBonuses();
        assert.equal(rb1.atk, 0.04);
        assert.equal(rb1.income, 0.03);
        assert.equal(rb1.activeCount, 2);

        // Надеваем Корону Архонта → syncRelics(true) обновляет модель и перерисовывает UI
        inv.equipped.head = { id: 'crownArchon' };
        const beforeR = renders;
        const rb2 = rt.syncRelics(true);
        assert.equal(rb2.atk, 0.07);
        assert.equal(rb2.income, 0.08);
        assert.ok(renders > beforeR, 'syncRelics(true) перерисовывает Королевство');

        // Сброс чистой новой игры
        inv.equipped = {};
        bosses.defeated = [];
        rt.reset();
        assert.equal(M.getRelics().activeCount, 0);
    } finally {
        M.setRelics(null);
    }
});
