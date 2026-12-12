// 3.6 Т6 «Арсенал войск»: улучшения снаряжения (Оружие / Щиты / Пики / Знамёна, 3 ур. за 💰, 0 ОД, скидка Кузни),
// влияние в armyPower, battleParams и c3-battle.js, перенос carryLegacy и sanitizeC3.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const SG = require('../js/state-guards.js');

test('Т6 Арсенал: покупка 3 уровней за золото (0 ОД), скидка Кузни и реальный прирост силы/защиты', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 2000;
    s.heroes[0].army = { t1: 20, t2: 10, t3: 5, t4: 2 };
    const p0 = M.armyPower(s, 0);
    const bp0 = M.battleParams(s, 0, 2, null);

    // Проверка скидки от уровня Кузни (Тело hall)
    const cNoHall = M.upgradeCost(s, 'wpn');
    s.towns[0].hall = 2; // −20%
    const cWithHall = M.upgradeCost(s, 'wpn');
    assert.ok(cWithHall < cNoHall, 'уровень Кузни удешевляет ковку');

    const r1 = M.buyUpgrade(s, 'wpn');
    assert.equal(r1.ok, true);
    assert.equal(r1.lvl, 1);
    assert.equal(s.ap[0], 0, 'покупка снаряжения строго 0 ОД');
    assert.ok(M.armyPower(s, 0) > p0, 'Оружие I увеличивает силу армии');

    assert.equal(M.buyUpgrade(s, 'wpn').lvl, 2);
    assert.equal(M.buyUpgrade(s, 'wpn').lvl, 3);
    assert.equal(M.buyUpgrade(s, 'wpn').reason, 'max', 'выше 3 уровня ковать нельзя');

    assert.equal(M.buyUpgrade(s, 'arm').ok, true);
    assert.equal(M.buyUpgrade(s, 'arm').ok, true);
    const bp2 = M.battleParams(s, 0, 2, null);
    assert.ok(bp2.attrMult < bp0.attrMult, 'Щиты и латы снижают потери в бою');
});

test('Т6 Арсенал в фазовом бою Total War: Знамёна поднимают мораль, Пики и Щиты улучшают результат', () => {
    const sBase = M.newState('2026-10-05');
    sBase.heroes[0].node = 5; sBase.ap[0] = 3;
    sBase.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 1 };
    const btBase = B.createBattle(sBase, 0, 7, null, []);

    const sUpg = M.newState('2026-10-05');
    sUpg.heroes[0].node = 5; sUpg.ap[0] = 3; sUpg.res.g = 3000;
    sUpg.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 1 };
    M.buyUpgrade(sUpg, 'wpn'); M.buyUpgrade(sUpg, 'arm'); M.buyUpgrade(sUpg, 'rng'); M.buyUpgrade(sUpg, 'bnr');
    M.buyUpgrade(sUpg, 'bnr');
    const btUpg = B.createBattle(sUpg, 0, 7, null, []);

    assert.ok(btUpg.pStartPower > btBase.pStartPower, 'сила полков выросла от Оружия');
    assert.ok(btUpg.pRegs[0].morale > btBase.pRegs[0].morale, 'Знамёна подняли стартовую мораль полков');

    B.startBattle(btBase); B.startBattle(btUpg);
    ['charge', 'breakthrough', 'allout'].forEach((o) => {
        if (btBase.phase <= 3) B.stepPhase(btBase, o, 1);
        if (btUpg.phase <= 3) B.stepPhase(btUpg, o, 1);
    });
    assert.ok(btUpg.outcome.attritionPct <= btBase.outcome.attritionPct, 'улучшенная армия несёт не больше потерь');
});

test('Т6 carryLegacy и sanitizeC3: снаряжение >= 2 переносится на ур. 1, мусор отбрасывается', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 3000;
    M.buyUpgrade(s, 'wpn'); // 1 (не переносится)
    M.buyUpgrade(s, 'arm'); M.buyUpgrade(s, 'arm'); // 2 (переносится на 1)
    M.buyUpgrade(s, 'bnr'); M.buyUpgrade(s, 'bnr'); M.buyUpgrade(s, 'bnr'); // 3 (переносится на 1)

    const clean = SG.sanitizeC3({ ...s, ug: { wpn: 1, arm: 99, bogus: 3, bnr: 3 } });
    assert.deepEqual(clean.ug, { wpn: 1, arm: 3, bnr: 3 }, 'sanitizeC3 зажимает 0..3 и режет мусор');

    s.done = true;
    const next = M.newMap(s);
    assert.equal(M.upgradeLvl(next, 'wpn'), 0, 'уровень 1 не переносится');
    assert.equal(M.upgradeLvl(next, 'arm'), 1, 'уровень 2 переносится на 1');
    assert.equal(M.upgradeLvl(next, 'bnr'), 1, 'уровень 3 переносится на 1');
    assert.ok(Buffer.byteLength(JSON.stringify(next), 'utf8') <= 4096, 'размер сейва <= 4096 Б');
});
