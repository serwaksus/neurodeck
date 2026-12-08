const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh() {
    const s = M.newState('2026-09-21');
    s.seen = '1'.repeat(s.seen.length);
    return s;
}

test('3.9 Механика 1: Тактический Резерв (скрыт от ИИ в Фазе 1, +15% урона/+15 духа в Фазе 2) и переброска', () => {
    const s = fresh();
    s.heroes[0].node = 5;
    s.heroes[0].army = { t1: 14, t2: 6, t3: 4, t4: 2 };
    s.ap[0] = 3;
    const bt = B.createBattle(s, 0, 7, null, [], { mode: 'assault' });
    const startCnt = bt.pRegs.length;
    assert.ok(startCnt >= 3, 'должно быть ≥3 полков');

    // Убираем 1 полк в резерв
    const pickId = bt.pRegs[0].id;
    assert.equal(B.setReserve(bt, pickId), true);
    assert.ok(bt.reserve && bt.reserve.id === pickId);
    assert.equal(bt.pRegs.length, startCnt - 1);

    // Фаза 1: резерв не получает урона и не виден на флангах
    B.startBattle(bt);
    const resHpBefore = bt.reserve.hp;
    const st1 = B.stepPhase(bt, 'charge');
    assert.equal(st1.ok, true);
    if (!st1.done) {
        assert.equal(bt.phase, 2);
        assert.equal(bt.reserve.hp, resHpBefore, 'резерв цел после Фазы 1');
        // Вводим резерв в Фазе 2 на левый фланг
        const dp = B.deployReserve(bt, 0);
        assert.equal(dp.ok, true);
        assert.equal(bt.reserve, null);
        assert.equal(bt.maneuverLeft, 0);
        assert.equal(bt.reserveDeployed, true);
        assert.equal(dp.reg.freshPhase, 2);
        assert.equal(dp.reg.flank, 0);
    }

    // Проверка переброски в Фазе 2 (когда резерва нет)
    const bt2 = B.createBattle(s, 0, 7, null, [], { mode: 'assault' });
    B.startBattle(bt2);
    const p1 = B.stepPhase(bt2, 'shieldwall');
    if (!p1.done) {
        const alive = bt2.pRegs.find((r) => r.hp > 0 && !r.routed);
        assert.ok(alive);
        const toF = (alive.flank + 1) % 3;
        const mv = B.maneuverFlank(bt2, alive.id, toF);
        assert.equal(mv.ok, true);
        assert.equal(alive.flank, toF);
        assert.equal(bt2.maneuverLeft, 0);
        // Второй манёвр за ту же фазу запрещён
        assert.equal(B.maneuverFlank(bt2, alive.id, (toF + 1) % 3).ok, false);
    }
});

test('3.9 Механика 2: Линии снабжения, голод 0/3 (−10 духа, −8% силы), Лагерь и экстренный обоз (0 ОД)', () => {
    const s = fresh();
    assert.equal(M.isNodeSupplied(s, 0), true, 'свой город снабжён');
    assert.equal(M.heroSupply(s, 0), 3);
    assert.equal(s.sup, undefined, 'при полном обозе s.sup не пишется в сейв');

    // Герой ушёл на вражескую/нейтральную топь (узел 5) без владения узлами
    s.heroes[0].node = 5;
    assert.equal(M.isNodeSupplied(s, 5), false);
    M.dayEnd(s, '2026-09-22');
    assert.equal(M.heroSupply(s, 0), 2);
    M.dayEnd(s, '2026-09-23');
    assert.equal(M.heroSupply(s, 0), 1);
    // В стойке Лагерь припасы не падают до 0
    M.setHeroStance(s, 0, 'camp');
    M.dayEnd(s, '2026-09-24');
    assert.equal(M.heroSupply(s, 0), 1, 'Лагерь удерживает припасы ≥ 1');

    // В Походе падают до 0 → голод бьёт по силе и морали в бою
    M.setHeroStance(s, 0, 'normal');
    M.dayEnd(s, '2026-09-25');
    assert.equal(M.heroSupply(s, 0), 0);
    const bpStarve = M.battleParams(s, 0, 7, null);
    const btStarve = B.createBattle(s, 0, 7, null, [], { mode: 'assault' });
    assert.equal(btStarve.starving, true);

    // Пополнение обоза в Лагере за 15 💰, строго 0 ОД
    s.ap[0] = 0;
    s.res.g = 30;
    M.setHeroStance(s, 0, 'camp');
    const rr = M.resupplyHero(s, 0);
    assert.equal(rr.ok, true);
    assert.equal(M.heroSupply(s, 0), 3);
    assert.equal(s.res.g, 15);
    assert.equal(s.ap[0], 0, 'пополнение обоза не даёт ОД');
    const bpFull = M.battleParams(s, 0, 7, null);
    assert.ok(bpFull.atk > bpStarve.atk, 'голод снижает атаку на −8%');
});

test('3.9 Механика 3: Гарнизоны городов (−50% жалования, +60% стен) и интерактивная «Оборона стен»', () => {
    const s = fresh();
    s.heroes[0].node = 0;
    s.heroes[0].army = { t1: 8, t5: 2 }; // 2× t5 = 5 💰/д в поле
    const upkField = M.armyUpkeep(s);
    assert.equal(upkField, 5);
    const defBefore = M.nodeDefense(s, 0);

    // Паркуем 2× t5 в гарнизон города 0 (0 ОД)
    const tr = M.transferGarrison(s, 0, 0, 'toTown', 't5', 2);
    assert.equal(tr.ok, true);
    assert.equal(s.heroes[0].army.t5, 0);
    assert.equal(M.townGarrison(s, 0).t5, 2);
    // Жалование в гарнизоне −50% (floor(2.5) = 2 вместо 5!)
    assert.equal(M.armyUpkeep(s), 2);
    // Сила стен выросла на 60% от силы гарнизона (без героя на узле)
    s.heroes[0].node = 1; // уводим героя из города
    const defWithGar = M.nodeDefense(s, 0);
    assert.ok(defWithGar >= 80 + Math.round(280 * 0.6), 'гарнизон усиливает стены города: ' + defWithGar);
    assert.ok(defBefore > 0);

    // Интерактивная «Оборона стен»: Лень планирует штурм города 0 → герой 0 командует стенами с гарнизоном даже с узла 1 (за 1 ОД)
    s.fac[0].pl = [M.PLAN.ATK, 0];
    s.fac[0].sh = [0, 0, 0, 0, 0, 1, 2];
    s.ap[0] = 2;
    assert.equal(M.isWallDefenseTarget(s, 0), true);
    assert.equal(M.canDefendPlan(s, 0, 0), true);
    const btWall = B.createBattle(s, 0, 0, null, [], { mode: 'defense', defenseFac: 0 });
    assert.equal(btWall.playerWalls, true);
    assert.equal(btWall.terrains[1], 'walls');
    B.startBattle(btWall);
    while (btWall.phase >= 1 && btWall.phase <= 3) B.stepPhase(btWall, B.ORDERS[btWall.phase][0].id);
    const res = M.engageDefense(s, 0, 0, btWall.outcome);
    assert.equal(res.ok, true);
    assert.equal(res.wallDefense, true);
    assert.equal(s.ap[0], 1, 'списан ровно 1 ОД');
});

test('3.9 Механика 4: Полевые припасы (крафт 0 ОД, Контрразведка срывает босса, Знамя держит от бегства, Обоз −20% потерь)', () => {
    const s = fresh();
    s.res.g = 200; s.res.kn = 10; s.res.wl = 10; s.res.in = 10; s.res.st = 10;
    s.heroes[0].node = 0;
    s.ap[0] = 0;

    // Крафт 2 припасов (лимит 2 на героя, 0 ОД)
    assert.equal(M.craftSupply(s, 0, 'counter').ok, true);
    assert.equal(M.craftSupply(s, 0, 'aegis').ok, true);
    assert.equal(M.craftSupply(s, 0, 'bolts').reason, 'full');
    assert.equal(s.ap[0], 0);

    // Свиток контрразведки срывает способность Оплота Лени (Оцепенение) в Фазе 2!
    s.heroes[0].node = 5;
    s.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 1 };
    s.ap[0] = 3;
    const bt = B.createBattle(s, 0, 7, null, [], { mode: 'assault' });
    assert.equal(B.pickSupply(bt, 'counter'), true);
    assert.equal(bt.supplyPick, 'counter');
    B.startBattle(bt);
    const p1 = B.stepPhase(bt, 'shieldwall');
    if (!p1.done) {
        const p2 = B.stepPhase(bt, 'hold');
        assert.equal(p2.ok, true);
        assert.ok(bt.log.some((l) => l.includes('контрразведки сорвал')), 'лог должен фиксировать срыв способности босса');
    }
    while (bt.phase >= 1 && bt.phase <= 3) B.stepPhase(bt, B.ORDERS[bt.phase][0].id);
    assert.equal(bt.outcome.usedSupply, 'counter');
    const cm = M.engageManual(s, 0, 7, null, bt.outcome);
    assert.equal(cm.ok, true);
    assert.deepEqual(M.heroSupplies(s, 0), ['aegis'], 'использованный припас списан из инвентаря героя');
});

test('3.9 Санитайзер: sup, tg, ws ленивые, переживают roundtrip и отбрасывают мусор', () => {
    const s = fresh();
    const clean0 = G.sanitizeC3(s);
    assert.equal(clean0.sup, undefined);
    assert.equal(clean0.tg, undefined);
    assert.equal(clean0.ws, undefined);

    s.sup = [1, 3, -5, 99];
    s.tg = [{ t5: 2, bad: 9 }, null, {}, { t1: -2 }];
    s.ws = [['counter', 'bolts', 'train'], ['fake'], [], ['aegis']];
    const clean1 = G.sanitizeC3(s);
    assert.deepEqual(clean1.sup, [1, 3, 0, 3]);
    assert.deepEqual(clean1.tg, [{ t5: 2 }, null, null, null]);
    assert.deepEqual(clean1.ws, [['counter', 'bolts'], [], [], ['aegis']]);
});
