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

test('3.12 Кузница Реликвий (payReforge 30💰+3⚒, 0 ОД) и 3 сета экипировки строго в потолках RELIC_CAPS', () => {
    const s = fresh();
    s.res.g = 20; s.res.st = 5;
    assert.equal(M.payReforge(s).reason, 'gold');
    s.res.g = 50; s.res.st = 2;
    assert.equal(M.payReforge(s).reason, 'steel');
    s.res.st = 4;
    const ok = M.payReforge(s);
    assert.equal(ok.ok, true);
    assert.equal(s.res.g, 20);
    assert.equal(s.res.st, 1);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'перековка строго 0 ОД');

    // 3 сета экипировки + проверка потолков RELIC_CAPS
    const eq = {
        weapon: { id: 'swordDiscipline', rank: 'A' },
        shield: { id: 'shieldWill', rank: 'A' },
        chest: { id: 'chestVirtue', rank: 'A' },
        head: { id: 'crownArchon', rank: 'S' },
        amulet: { id: 'amuletFocus', rank: 'S' },
        cape: { id: 'capeShadows', rank: 'A' },
        boots: { id: 'bootsWanderer', rank: 'B' }
    };
    const rb = M.calcRelicBonuses(eq, null, null);
    assert.deepEqual(rb.sets, ['sieger', 'warden', 'lord']);
    assert.equal(rb.siegeBonus, 0.15);
    assert.equal(rb.upkeepCut, 0.15);
    assert.equal(rb.moraleBonus, 6);
    assert.ok(rb.atk <= D.RELIC_CAPS.atk);
    assert.ok(rb.def <= D.RELIC_CAPS.def);
    assert.ok(rb.tactic <= D.RELIC_CAPS.tactic);

    // Сет Стража снижает жалование армии, Сет Полководца поднимает мораль
    M.setRelics(M.calcRelicBonuses({}, null, null));
    s.heroes[0].army = { t1: 10, t5: 4 };
    const upk0 = M.armyUpkeep(s);
    M.setRelics(rb);
    const upk1 = M.armyUpkeep(s);
    assert.ok(upk1 < upk0, 'Сет Стража снижает жалование армии на 15%');
    M.setRelics(M.calcRelicBonuses({}, null, null)); // сброс транзиентных реликвий
});

test('3.12 Гранд-штурм Цитадели (node=32): 2 союзных подкрепления (Ф2 и Ф3) + смена фаз Владыки', () => {
    const s = fresh();
    s.heroes[0].node = 7;  s.heroes[0].army = { t1: 20, t5: 4 };
    s.heroes[1].node = 15; s.heroes[1].army = { t1: 16, t5: 3 };
    s.heroes[2].node = 23; s.heroes[2].army = { t1: 14, t4: 2 };
    // На обычном узле — не более 1 подкрепления; на Цитадели — до 2!
    const citReinf = M.alliedReinforcements(s, 0, D.LAIR);
    assert.equal(citReinf.length, 2, 'на Цитадели приходят до 2 союзных героев');
    assert.equal(citReinf[0].hero, 1);
    assert.equal(citReinf[1].hero, 2);

    const bt = B.createBattle(s, 0, D.LAIR, null, []);
    assert.equal(bt.isCitadel, true);
    assert.ok(bt.reinforce && bt.reinforce2);
    B.startBattle(bt);
    B.stepPhase(bt, 'shieldwall');
    assert.ok(bt.log.some((l) => l.includes('Стена Бездны')), 'Фаза 1 Цитадели применяет «Стену Бездны»');
    if (bt.phase === 2) {
        B.stepPhase(bt, 'hold');
        assert.equal(bt.reinforce.arrived, true, '1-е подкрепление прибывает в Фазе 2');
        assert.ok(bt.log.some((l) => l.includes('Ярость Бездны')), 'Фаза 2 Цитадели применяет «Ярость Бездны»');
    }
    if (bt.phase === 3) {
        B.stepPhase(bt, 'secure');
        assert.equal(bt.reinforce2.arrived, true, '2-е подкрепление прибывает в Фазе 3');
        assert.ok(bt.log.some((l) => l.includes('Отчаяние Владыки')), 'Фаза 3 Цитадели применяет «Отчаяние Владыки»');
    }
});

test('3.12 Биомы Карт 2–4 (frost_march, shattered, iron_bastion), счётчик nemk и ленивый sanitizeC3', () => {
    const m1 = fresh();
    assert.equal(m1.bio, undefined, 'Карта 1 не имеет поля bio');
    assert.equal(M.activeBiome(m1), null);
    m1.done = true;

    // Карта 2: Ледяной рубеж (зима wk 3..8, осада +3%, Лагерь +20 духа)
    const m2 = M.newMap(m1);
    assert.equal(m2.mp, 2);
    assert.equal(m2.bio, 'frost_march');
    m2.wk = 4;
    assert.equal(M.currentSeason(m2).id, 'winter', 'в Ледяном рубеже неделя 5 — уже Зима');
    m2.done = true;

    // Карта 3: Расколотые королевства (2 стартовых Немезиды, +6 💰/д торговля, −20% наёмники)
    const m3 = M.newMap(m2);
    assert.equal(m3.mp, 3);
    assert.equal(m3.bio, 'shattered');
    assert.ok(M.nemesisAt(m3, D.FACTIONS[0].bastion) && M.nemesisAt(m3, D.FACTIONS[2].bastion));
    const own3 = m3.own.split('');
    for (let i = 0; i <= 15; i++) if (i !== 7) { own3[i] = '1'; m3.gar[i] = 0; }
    m3.own = own3.join(''); m3.trd = ['0-1'];
    assert.equal(M.tradeIncome(m3), D.C.TRADE_GOLD_DAY + 2, 'в Расколотых королевствах торговый путь даёт +6 💰/д');
    // Победа над Немезидой инкрементирует ленивый счётчик nemk
    m3.heroes[0].node = 5; m3.ap[0] = 3; m3.heroes[0].army = { t1: 500 };
    const winN = M.engage(m3, 0, 7, null);
    assert.equal(winN.win, true);
    assert.equal(m3.nemk, 1);
    m3.done = true;

    // Карта 4: Осадный рубеж (гарнизоны +15%, мгновенная осадная машина, +1 ⚒/д с шахты Стали)
    const m4 = M.newMap(m3);
    assert.equal(m4.mp, 4);
    assert.equal(m4.bio, 'iron_bastion');
    assert.equal(m4.nemk, 1, 'счётчик nemk переносится на новую карту');
    assert.ok(m4.gar[7] > m1.gar[7], 'гарнизоны Осадного рубежа усилены на +15%');
    m4.heroes[0].node = 5; m4.ap[0] = 2;
    const sg = M.startSiege(m4, 0, 7, 'ram');
    assert.equal(sg.ok, true);
    assert.equal(sg.siege.ram, 1, 'в Осадном рубеже осадная машина готова сразу');

    // sanitizeC3: ленивые поля bio/nemk проходят раундтрип, мусор отбрасывается
    const clean = G.sanitizeC3(m4, '2026-09-21');
    assert.equal(clean.bio, 'iron_bastion');
    assert.equal(clean.nemk, 1);
    const bad = Object.assign({}, m1, { bio: 'frost_march', nemk: -5 });
    const cleanBad = G.sanitizeC3(bad, '2026-09-21');
    assert.equal(cleanBad.bio, undefined, 'на Карте 1 bio отбрасывается');
    assert.equal(cleanBad.nemk, undefined, 'отрицательный nemk не сохраняется');
});
