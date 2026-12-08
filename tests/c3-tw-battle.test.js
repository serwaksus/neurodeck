// 3.6 Total War (Т1): юнит-тесты родов войск (t1..t7), контр-матрицы, рельефа, морали/бегства,
// 3-флангового фазового боя, организованного отхода, детерминизма и коммита в c3-model.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');

test('Т1 рода войск: все 7 тиров t1..t7 имеют класс и контр-связи Total War (копья > конница > лучники > пехота)', () => {
    D.UNIT_KEYS.forEach((k) => {
        const u = D.UNITS[k];
        assert.ok(u.role && D.UNIT_CLASSES[u.role], 'у ' + k + ' есть валидный род войск');
        assert.ok(D.UNIT_CLASSES[u.role].morale >= 50, 'базовая мораль >= 50');
    });
    assert.ok(B.counterMult('spear', 'cav') >= 1.35, 'Копья сильно бьют Конницу');
    assert.ok(B.counterMult('cav', 'spear') <= 0.70, 'Конница слаба против Копий');
    assert.ok(B.counterMult('cav', 'arch') >= 1.40, 'Конница громит Лучников');
    assert.ok(B.counterMult('arch', 'spear') >= 1.25, 'Лучники пробивают Копья');
    assert.ok(B.counterMult('sword', 'spear') >= 1.25, 'Мечники рубят Копья');
});

test('Т1 расстановка, детерминизм, перестановка полков, пресеты и смена тактики', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 1; // сосед шахты (2, gar 15)
    s.ap[0] = 4;
    s.heroes[0].army = { t1: 12, t2: 4, t3: 2, t5: 1 };
    const offer = M.offerTactics(s, 0, ['A', 'B', 'C']);

    const b1 = B.createBattle(s, 0, 2, offer[0], offer);
    const b2 = B.createBattle(s, 0, 2, offer[0], offer);
    assert.deepEqual(b1.terrains, b2.terrains, 'рельеф 3 флангов детерминирован');
    assert.deepEqual(b1.eRegs, b2.eRegs, 'состав врагов детерминирован');
    assert.ok(b1.pRegs.length >= 3 && b1.pRegs.length <= 6, '3–6 полков игрока');
    assert.ok(b1.eRegs.length >= 3 && b1.eRegs.length <= 5, '3–5 полков врага');

    assert.equal(B.moveRegiment(b1, b1.pRegs[0].id, 0), true);
    assert.equal(b1.pRegs[0].flank, 0);
    assert.equal(B.applyPreset(b1, 'wedge'), true);
    assert.ok(b1.pRegs.some((r) => r.flank === 1), 'Клин ставит кулак в центр');
    assert.equal(B.applyPreset(b1, 'envelop'), true);
    assert.ok(b1.pRegs.some((r) => r.flank === 0 || r.flank === 2), 'Охват усиливает фланги');

    const atkBefore = b1.pStartPower;
    B.setTactic(b1, null, s);
    assert.ok(b1.pStartPower <= atkBefore || b1.eStartPower !== b2.eStartPower, 'смена тактики пересчитывает расклад');
    const assess = B.flankAssess(b1);
    assert.equal(assess.length, 3);
    assert.ok(B.balancePct(b1) >= 4 && B.balancePct(b1) <= 96);
});

test('Т1 проход 3 фаз, мораль/бегство, Боевой клич (1 раз) и фиксация engageManual с 0 бесплатных ОД', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5; // сосед Оплота Лени (7, gar 120)
    s.ap[0] = 3;
    s.heroes[0].army = { t1: 10, t2: 6, t3: 4, t4: 2, t5: 1 }; // сила > 250
    const offer = M.offerTactics(s, 0, ['A', 'A', 'A']);
    const bt = B.createBattle(s, 0, 7, offer[0], offer);
    assert.equal(bt.terrains[1], 'walls', 'у Оплота без тарана в центре стены');

    assert.equal(B.startBattle(bt), true);
    assert.equal(bt.phase, 1);
    assert.equal(B.moveRegiment(bt, bt.pRegs[0].id, 2), false, 'после старта полки двигать нельзя');

    const r1 = B.stepPhase(bt, 'outflank', 0);
    assert.equal(r1.ok, true);
    if (!r1.done) {
        const r2 = B.stepPhase(bt, 'rally');
        assert.equal(r2.ok, true);
        assert.equal(bt.rallyUsed, true);
        if (!r2.done) {
            const r3 = B.stepPhase(bt, 'allout');
            assert.equal(r3.ok, true);
            assert.equal(r3.done, true);
        }
    }
    assert.ok(bt.outcome && bt.outcome.win === true, 'сильная армия побеждает в фазовом бою');
    assert.ok(bt.outcome.attritionPct >= 0.04 && bt.outcome.attritionPct <= 0.42);

    const apBefore = s.ap[0];
    const bcBefore = s.bc;
    const res = M.engageManual(s, 0, 7, offer[0], bt.outcome);
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    assert.equal(res.manual, true);
    assert.equal(s.ap[0], apBefore - M.nodeCost(s, 7), 'ручной бой тратит ровно столько же ОД');
    assert.equal(s.bc, bcBefore + 1);
    assert.equal(s.own.charAt(7), '1', 'оплот захвачен');
    assert.equal(s.fac[0].dead, 1, 'фракция Лени разбита');
    assert.equal(s.bk, 1, 'выдан ключ Поверенного Тьмы');
});

test('Т1 организованный отход в Фазе 3 стоит 12–18% потерь (хардкор 3.8) и не захватывает узел', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5;
    s.ap[0] = 2;
    s.heroes[0].army = { t1: 24, t2: 8 }; // слабее Оплота (165)
    const bt = B.createBattle(s, 0, 7, null, []);
    B.startBattle(bt);
    const s1 = B.stepPhase(bt, 'shieldwall');
    assert.equal(s1.ok, true);
    if (!s1.done) {
        const s2 = B.stepPhase(bt, 'hold');
        assert.equal(s2.ok, true);
        if (!s2.done) {
            const s3 = B.stepPhase(bt, 'retreat');
            assert.equal(s3.ok, true);
            assert.equal(s3.done, true);
            assert.equal(bt.outcome.win, false);
            assert.equal(bt.outcome.retreated, true);
            assert.equal(bt.outcome.grade, 'retreat');
            assert.ok(bt.outcome.attritionPct >= 0.12 && bt.outcome.attritionPct <= 0.185, 'потери отхода 12–18%');
            const commit = M.engageManual(s, 0, 7, null, bt.outcome);
            assert.equal(commit.ok, true);
            assert.equal(commit.win, false);
            assert.equal(commit.retreated, true);
            assert.equal(s.own.charAt(7), '2', 'оплот остался за врагом');
        }
    }
});

test('Т1 + Т3 таран при осаде пробивает стены (walls → breach) и снижает мораль врага', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5;
    s.ap[0] = 2;
    s.heroes[0].army = { t1: 20, t4: 2 };
    const sg = M.startSiege(s, 0, 7);
    assert.equal(sg.ok, true);
    M.dayEnd(s, '2026-10-06');
    assert.equal(M.siegeAt(s, 7).ram, 1, 'таран готов через 1 день осады');
    const bt = B.createBattle(s, 0, 7, null, []);
    assert.equal(bt.hasRam, true);
    assert.equal(bt.terrains[1], 'breach', 'стены пробиты тараном');
});
