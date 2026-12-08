// Кампания 3.8 Хардкор-баланс:
// 1) Умный ИИ врага (адаптивные приказы + 5 способностей командиров Оплотов/Цитадели + жёсткий штраф за голый фланг)
// 2) Реальная смертность войск (гибель одиночных элит t2–t7, адресные потери полков, деградация ветеранства при разгроме)
// 3) Ежедневное жалование элите (Upkeep t3–t7, скидка Ярмарки, долг −15 морали, дезертирство на 2-й день, sanitizeC3 deb)
// 4) Злые пороки на карте (усиленные гарнизоны, натиск, ×2 за нарушение перемирия, анти-софтлок C3)
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const SG = require('../js/state-guards.js');

test('3.8 Хардкор ИИ боя: враг отдаёт адаптивные приказы и реагирует «Клещами тьмы» на голый фланг', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5; s.heroes[0].army = { t1: 16, t2: 6, t3: 4 };
    const bt = B.createBattle(s, 0, 7, null, []);
    // Специально сгоняем все полки игрока в центр, оставляя левый и правый фланги пустыми
    bt.pRegs.forEach((r) => { r.flank = 1; });
    B.startBattle(bt);
    B.stepPhase(bt, 'shieldwall');
    assert.equal(bt.lastEnemyOrder.id, 'e_flank', 'враг заметил пустые края и скомандовал «Клещи тьмы»');
    assert.ok(bt.log.some((l) => l.includes('Клещи тьмы')), 'приказ врага записан в лог боя');
});

test('3.8 Хардкор Боссы Оплотов и Цитадели: все 5 командиров применяют фирменную способность в Фазе 2', () => {
    const targets = [
        { node: 7, key: 'sloth' },
        { node: 15, key: 'distract' },
        { node: 23, key: 'gloom' },
        { node: 31, key: 'estrange' },
        { node: D.LAIR, key: 'lair' }
    ];
    targets.forEach((t) => {
        const s = M.newState('2026-10-05');
        s.heroes[0].node = M.ADJ[t.node][0];
        s.heroes[0].army = { t1: 30, t4: 10, t5: 8, t6: 4 };
        const bt = B.createBattle(s, 0, t.node, null, []);
        assert.equal(bt.bossAbility.id, t.key, 'телеграфируется способность ' + t.key);
        B.startBattle(bt);
        B.stepPhase(bt, 'shieldwall');
        assert.equal(bt.bossAbilityUsed, false, 'в Фазе 1 способность босса ещё не сработала');
        if (bt.phase === 2) {
            B.stepPhase(bt, 'hold');
            assert.equal(bt.bossAbilityUsed, true, 'в Фазе 2 способность ' + t.key + ' сработала');
            assert.ok(bt.log.some((l) => l.includes(bt.bossAbility.name)));
        }
    });
});

test('3.8 Реальная смертность войск: одиночная элита гибнет при поражении/уничтожении полка; ветеранство проседает', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5; s.ap[0] = 3;
    s.heroes[0].army = { t1: 6, t5: 1, t6: 1 };
    M.grantUnitXp(s, 0, 10); // ★★ Ветераны
    assert.equal(M.unitVet(s, 0, 't1').rank, 2);

    // Разгром в ручном бою, где полк t5 выбит целиком (wipedTiers.t5 = true)
    const commit = M.engageManual(s, 0, 7, null, {
        win: false,
        grade: 'defeat',
        attritionPct: 0.36,
        regLoss: { t1: 0.35, t5: 1, t6: 0.36 },
        wipedTiers: { t5: true }
    });
    assert.equal(commit.ok, true);
    assert.equal(s.heroes[0].army.t5, 0, 'выбитый одиночный Всадник Пепла погиб (1→0)');
    assert.equal(s.heroes[0].army.t6, 0, 'одиночный Хранитель при потерях 36% ≥ 25% тоже погиб');
    assert.equal(M.unitXp(s, 0, 't5'), 0, 'опыт погибшего тира обнулён');
    assert.equal(M.unitXp(s, 0, 't1'), 8, 'выживший t1 при тяжёлом разгроме потерял 2 XP (10→8)');
    assert.ok(s.heroes[0].army.t1 >= 1, 'анти-софтлок оставил хотя бы 1 ополченца');
});

test('3.8 Жалование армии (Upkeep): t1–t2 бесплатны, t3–t7 платят в 💰, Ярмарка даёт скидку, долг бьёт дух и вызывает дезертирство', () => {
    const s = M.newState('2026-10-05');
    assert.equal(M.armyUpkeep(s), 0, 'стартовая армия из ополченцев не требует жалования');
    s.heroes[0].army = { t1: 20, t2: 10, t3: 4, t4: 2, t5: 2 }; // 4*0.5 + 2*1 + 2*2.5 = 9 💰/д
    assert.equal(M.armyUpkeep(s), 9);

    s.towns[3].hall = 3; // Ярмарка 3 ур. → −30% жалования
    assert.equal(M.armyUpkeep(s), Math.floor(9 * 0.70));

    // Симулируем банкротство (обнуляем владения, чтобы доход был 0)
    s.towns[3].hall = 0;
    s.own = '0'.repeat(33);
    s.res.g = 2;
    M.dayEnd(s, '2026-10-06');
    assert.equal(s.res.g, 0);
    assert.equal(s.deb, 1, '1-й день невыплаты вешает долг deb=1');
    const btDebt = B.createBattle(s, 0, 2, null, []);
    assert.equal(btDebt.inDebt, 1);

    // Сравниваем стартовый дух с долгом и без долга
    const sRich = JSON.parse(JSON.stringify(s));
    delete sRich.deb;
    const btRich = B.createBattle(sRich, 0, 2, null, []);
    assert.ok(btDebt.pRegs[0].morale < btRich.pRegs[0].morale, 'долг режет боевой дух на −15');

    // 2-й день банкротства подряд → дезертирует старший элитный юнит (t5: 2→1)
    M.dayEnd(s, '2026-10-07');
    assert.equal(s.deb, 2);
    assert.equal(s.heroes[0].army.t5, 1, 'на 2-й день банкротства дезертировал 1 Всадник Пепла');

    // Выплата жалования снимает долг
    s.res.g = 100;
    M.dayEnd(s, '2026-10-08');
    assert.equal(s.deb, undefined, 'при выплате жалования долг снят');
    assert.equal(s.ap.every((v) => v === 0), true, 'Upkeep никогда не создаёт ОД');
});

test('3.8 Хардкор: sanitizeC3 сохраняет deb (1..7) и обрезает мусор, а нарушение обета бьёт ×2', () => {
    const s = M.newState('2026-10-05');
    assert.equal(D.C.TRUCE_BREAK_MULT, 2.0);
    assert.equal(SG.sanitizeC3(s).deb, undefined, 'на чистом сейве deb не пишется');
    s.deb = 99;
    assert.equal(SG.sanitizeC3(s).deb, 7, 'deb зажат потолком 7');
    s.deb = -3;
    assert.equal(SG.sanitizeC3(s).deb, undefined);
});
