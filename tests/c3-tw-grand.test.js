// Кампания 3.7 Grand Campaign Total War (Т8–Т14):
// Т8 Подкрепления + 4 способности полководцев · Т9 Перехват авангарда · Т10 6 черт + титул в Зале Славы ·
// Т11 3 осадных проекта + Разведка · Т12 4 сезона года · Т13 Торговые пути + Наёмники · Т14 Полковые знамёна + Боевой настрой дня.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const SG = require('../js/state-guards.js');

const own = (s, ids, ch = '1') => {
    ids.forEach((id) => { s.own = s.own.slice(0, id) + ch + s.own.slice(id + 1); });
};

test('Т8 Подкрепления союзного героя: прибывают в Фазе 2 на слабейший фланг и усиливают армию без искажения потерь', () => {
    const s = M.newState('2026-10-05');
    const adj7 = M.ADJ[7].filter((nid) => nid !== D.LAIR);
    s.heroes[0].node = adj7[0]; s.heroes[0].army = { t1: 10, t2: 4, t3: 2 };
    s.heroes[1].node = adj7[adj7.length - 1]; s.heroes[1].army = { t1: 12, t4: 3, t5: 1 }; // сосед узла 7 (Оплот Лени)
    const rf = M.alliedReinforcement(s, 0, 7);
    assert.ok(rf && rf.hero === 1 && rf.power >= 8, 'Мудрец рядом с узлом 7 должен дать подкрепление на штурм 7');

    const bt = B.createBattle(s, 0, 7, null, []);
    assert.ok(bt.reinforce && bt.reinforce.hero === 1 && !bt.reinforce.arrived);
    const pCount0 = bt.pRegs.length;
    B.startBattle(bt);
    B.stepPhase(bt, 'shieldwall');
    assert.equal(bt.reinforce.arrived, false, 'в Фазе 1 подкрепление ещё в пути');
    if (bt.phase === 2) {
        B.stepPhase(bt, 'hold');
        assert.equal(bt.reinforce.arrived, true, 'в Фазе 2 подкрепление прибыло на фланг');
        assert.equal(bt.pRegs.length, pCount0 + 1, 'добавился полк подкрепления');
        assert.ok(bt.pRegs.some((r) => r.isReinforce), 'полк помечен как isReinforce');
    }
});

test('Т8 4 фирменные способности полководцев (smash/trap/vow/dread): работают 1 раз за бой в Фазах 1–3', () => {
    // 0: Воитель (smash), 1: Мудрец (trap), 2: Хранитель (vow), 3: Посол (dread)
    for (let h = 0; h < 4; h++) {
        const s = M.newState('2026-10-05');
        s.heroes[h].node = 5; s.heroes[h].army = { t1: 10, t3: 3 };
        const bt = B.createBattle(s, h, 7, null, []);
        assert.equal(B.useAbility(bt).reason, 'phase', 'на расстановке способность ещё недоступна');
        B.startBattle(bt);
        if (h === 2) { bt.pRegs[0].routed = true; bt.pRegs[0].morale = 0; }
        const eSum0 = bt.eRegs.reduce((a, r) => a + r.hp, 0);
        const eMor0 = bt.eRegs.reduce((a, r) => a + r.morale, 0);
        const r1 = B.useAbility(bt);
        assert.equal(r1.ok, true, 'способность героя ' + h + ' сработала');
        assert.equal(bt.abilityUsed, true);
        assert.equal(B.useAbility(bt).reason, 'used', 'второй раз за бой запрещено');
        if (h === 0) assert.ok(bt.eRegs.reduce((a, r) => a + r.hp, 0) < eSum0, 'smash наносит прямой урон центру');
        if (h === 1) assert.ok(bt.trappedFlank >= 0 && bt.trappedFlank <= 2, 'trap вешает ловушку на сильнейший фланг');
        if (h === 2) assert.equal(bt.pRegs[0].routed, false, 'vow возвращает бежавший полк в строй');
        if (h === 3) assert.ok(bt.eRegs.reduce((a, r) => a + r.morale, 0) < eMor0, 'dread бьёт по морали врага');
    }
});

test('Т9 Перехват авангарда порока: стоит 1 ОД, при победе −2 тени, +35 💰, срывает план и даёт черту Страж рубежа', () => {
    const s = M.newState('2026-10-05');
    s.fac[0].sh = [0, 0, 0, 0, 0, 1, 2]; // 3 тени у Лени
    const pl = M.planForecast(s, 0);
    assert.ok(pl && pl.node >= 0);
    s.heroes[0].node = pl.node; // герой встал на цель плана Лени
    s.heroes[0].army = { t1: 25, t3: 5 };
    s.ap[0] = 2;
    const g0 = s.res.g;
    assert.equal(M.canDefendPlan(s, 0, 0), true);
    assert.equal(M.defendHeroFor(s, 0), 0);

    // Ручной перехват через боевой движок в режиме defense
    const bt = B.createBattle(s, 0, pl.node, null, [], { mode: 'defense', defenseFac: 0 });
    assert.equal(bt.mode, 'defense');
    B.startBattle(bt);
    while (bt.phase >= 1 && bt.phase <= 3) B.stepPhase(bt, bt.phase === 1 ? 'charge' : (bt.phase === 2 ? 'breakthrough' : 'allout'));
    assert.equal(bt.outcome.win, true);

    const res = M.engageDefense(s, 0, 0, bt.outcome);
    assert.equal(res.ok && res.win, true);
    assert.equal(s.ap[0], 1, 'списан ровно 1 ОД');
    assert.equal(res.removed, 2, 'снято 2 тени');
    assert.equal(s.res.g, g0 + D.C.DEFEND_GOLD, '+35 золота за обоз');
    assert.equal(s.fac[0].pl[0], M.PLAN.HOLD, 'план фракции сорван на неделю');
    assert.equal(M.hasTrait(s, 0, 'guardian'), true, 'выдана черта Страж рубежа');
    own(s, [s.heroes[0].node], '1');
    assert.ok(M.nodeDefense(s, s.heroes[0].node) >= D.C.NODE_DEF + 15, 'Страж рубежа даёт +15 обороны своему узлу');
});

test('Т10 Командирские черты: до 3 на героя, 0 ОД, пассивки и титул в Зале Славы при новой карте', () => {
    const s = M.newState('2026-10-05');
    const p0 = M.armyPower(s, 0);
    assert.equal(M.awardTrait(s, 0, 'unbroken'), true);
    assert.equal(M.awardTrait(s, 0, 'unbroken'), false, 'дубликат не добавляется');
    assert.ok(M.armyPower(s, 0) > p0, 'Несломленный даёт +5% силы армии');
    const bp0 = M.battleParams(s, 0, 2, null);
    assert.equal(M.awardTrait(s, 0, 'frugal'), true);
    const bp1 = M.battleParams(s, 0, 2, null);
    assert.ok(bp1.attrMult < bp0.attrMult, 'Бережливый снижает потери в бою на 10%');
    assert.equal(M.awardTrait(s, 0, 'oathkeeper'), true);
    assert.equal(M.awardTrait(s, 0, 'flanker'), false, 'жёсткий потолок 3 черты на героя');
    assert.equal(s.ap.every((v) => v === 0), true, 'черты не создают ОД');

    // Проверка начисления oathkeeper за соблюдённый обет и unbroken за серию 7
    const s2 = M.newState('2026-10-05');
    s2.stk[1] = 6; s2.apDay[1] = 1;
    M.dayEnd(s2, '2026-10-06');
    assert.equal(M.hasTrait(s2, 1, 'unbroken'), true, 'серия 7 дней открывает Несломленного');
    M.declareTruce(s2, 2);
    M.weekEnd(s2);
    assert.equal(M.hasTrait(s2, 2, 'oathkeeper'), true, 'соблюдённый обет открывает Хранителя обета');

    // Титул полководца попадает в Зал Славы (hof[].ti)
    s.done = true;
    const nm = M.newMap(s);
    assert.ok(nm.hof && nm.hof[0] && typeof nm.hof[0].ti === 'string' && nm.hof[0].ti.includes('Несломленный'));
});

test('Т11 3 осадных проекта (Таран / Башня / Подкоп) и Разведка узла (10 💰, 0 ОД)', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5; s.ap[0] = 4; s.res.g = 100; s.heroes[0].army = { t1: 12, t2: 6, t3: 4 };

    // Разведка узла 7 (Оплот Лени): 10 💰, 0 ОД, даёт scoutPreview, чистится в weekEnd
    const sc = M.scoutNode(s, 7);
    assert.equal(sc.ok, true);
    assert.equal(s.res.g, 100 - D.C.SCOUT_COST);
    assert.equal(s.ap[0], 4, 'Разведка не тратит и не даёт ОД');
    assert.equal(M.isScouted(s, 7), true);
    const pv = B.scoutPreview(s, 7);
    assert.equal(pv.terrains.length, 3);
    assert.ok(pv.regs.length >= 3);

    // Подкоп (sap) режет центр врага на −25% до боя
    const stBase = JSON.parse(JSON.stringify(s));
    const btBase = B.createBattle(stBase, 0, 7, null, []);
    const baseCenterHp = btBase.eRegs.filter((r) => r.flank === 1).reduce((a, r) => a + r.hp, 0);

    const sg = M.startSiege(s, 0, 7, 'sap');
    assert.equal(sg.ok, true);
    assert.equal(sg.engine, 'sap');
    M.dayEnd(s, '2026-10-06');
    assert.equal(M.siegeAt(s, 7).ram, 1, 'проект готов через 1 день');
    const btSap = B.createBattle(s, 0, 7, null, []);
    assert.equal(btSap.siegeEngine, 'sap');
    const sapCenterHp = btSap.eRegs.filter((r) => r.flank === 1).reduce((a, r) => a + r.hp, 0);
    assert.ok(sapCenterHp < baseCenterHp, 'Подкоп снижает силу центра врага до боя');

    // Осадная башня (tower) сохраняется в сейве и снижает входящий урон в Фазах 1–2
    M.cancelSiege(s, 7);
    s.ap[0] = 3;
    M.startSiege(s, 0, 7, 'tower');
    M.dayEnd(s, '2026-10-07');
    const btTower = B.createBattle(s, 0, 7, null, []);
    assert.equal(btTower.siegeEngine, 'tower');
    B.startBattle(btTower);
    B.stepPhase(btTower, 'charge');
    assert.ok(btTower.log.some((l) => l.includes('Осадная башня')));

    M.weekEnd(s);
    assert.equal(M.isScouted(s, 7), false, 'разведка сбрасывается в понедельник');
});

test('Т12 4 сезона года (Лето → Осень → Зима → Весна): честные эффекты по 3 недели', () => {
    const s = M.newState('2026-10-05');
    assert.equal(M.currentSeason(s).id, 'summer', 'недели 0–2 — Лето');
    const hireSummer = M.hireGold(s, 't3', 2, 0);
    const swampSummer = M.nodeCost(s, 5);
    assert.equal(swampSummer, 2);

    s.wk = 3;
    assert.equal(M.currentSeason(s).id, 'autumn', 'недели 3–5 — Осень');
    assert.ok(M.hireGold(s, 't3', 2, 0) < hireSummer, 'Осень снижает цену найма воинов на 12%');

    s.wk = 6;
    assert.equal(M.currentSeason(s).id, 'winter', 'недели 6–8 — Зима');
    assert.equal(M.nodeCost(s, 5), 1, 'Зимой топи промерзают и стоят 1 ОД');
    const btWNoCamp = B.createBattle(s, 0, 2, null, []);
    M.setHeroStance(s, 0, 'camp');
    const btWCamp = B.createBattle(s, 0, 2, null, []);
    assert.ok(btWCamp.pRegs[0].morale > btWNoCamp.pRegs[0].morale, 'Зимой без Лагеря мораль ниже');

    s.wk = 9;
    assert.equal(M.currentSeason(s).id, 'spring', 'недели 9–11 — Весна');
    s.towns[0].pool = { t1: 0, t3: 0, t5: 0 };
    s.apWeek = [100, 0, 0, 0];
    M.weekEnd(s);
    assert.ok(s.towns[0].pool.t1 > D.C.POOL_GROW.t1, 'Весной прирост рекрутов +8%');
});

test('Т13 Торговые пути (+4 💰/д, разрыв при потере узла) и полевой лагерь наёмников (0 ОД)', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 500;
    assert.equal(M.tradeConnected(s, '0-1'), false, 'на старте дорога между городами 0 и 8 занята врагами');
    assert.equal(M.openTradeRoute(s, '0-1').reason, 'blocked');

    // Расчищаем путь 0 → 1 → 4 → 9 → 8 (города Тела и Разума)
    const sp = M.shortestPath(D.TOWNS[0], D.TOWNS[1]);
    own(s, [D.TOWNS[0]].concat(sp.path), '1');
    assert.equal(M.tradeConnected(s, '0-1'), true);
    const op = M.openTradeRoute(s, '0-1');
    assert.equal(op.ok, true);
    assert.equal(s.res.g, 500 - D.C.TRADE_OPEN_COST);
    assert.equal(M.tradeIncome(s), D.C.TRADE_GOLD_DAY);

    const gBeforeDay = s.res.g;
    M.dayEnd(s, '2026-10-06');
    const expectedDayInc = [0, 1, 2, 3].reduce((a, t) => a + M.townIncome(s, t), 0) + D.C.TRADE_GOLD_DAY;
    assert.equal(s.res.g - gBeforeDay, expectedDayInc, 'торговый путь приносит +4 золота/д');

    // Порок перерезает дорогу — путь закрывается в dayEnd
    const cutNode = sp.path[0];
    own(s, [cutNode], '2');
    M.dayEnd(s, '2026-10-07');
    assert.equal(M.tradeRouteOpen(s, '0-1'), false, 'перерезанный путь автоматически закрыт');

    // Полевые наёмники: спавнятся в weekEnd (не на wk=0), нанимаются на месте за 💰 (0 ОД)
    const sm = M.newState('2026-10-05');
    assert.equal(sm.mc, undefined, 'на свежем старте wk=0 наёмников нет (стабильность снапшотов)');
    M.weekEnd(sm);
    assert.ok(sm.mc && typeof sm.mc.n === 'number', 'в weekEnd появился полевой лагерь наёмников');
    const offer = M.mercAt(sm, sm.mc.n).offer;
    sm.res.g = 500;
    sm.heroes[0].node = sm.mc.n;
    const prevCnt = sm.heroes[0].army[offer.tier] || 0;
    const hr = M.hireMerc(sm, 0);
    assert.equal(hr.ok, true);
    assert.equal(sm.heroes[0].army[offer.tier], prevCnt + offer.count);
    assert.equal(sm.mc, undefined, 'лагерь исчерпан после найма');
    assert.equal(sm.ap.every((v) => v === 0), true, 'торговля и наёмники дают строго 0 ОД');
});

test('Т14 Полковые знамёна из трофеев боссов и «Боевой настрой дня» (0 ОД)', () => {
    const s = M.newState('2026-10-05');
    assert.equal(M.heroMotivated(s, 0), false);
    const btCold = B.createBattle(s, 0, 2, null, [], { bossCount: 0 });
    assert.equal(btCold.bannersUnlocked.length, 0);
    assert.equal(btCold.motivated, false);

    // Реальное дело сферы Тела включает «Боевой настрой дня»
    M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'B' });
    assert.equal(M.heroMotivated(s, 0), true);
    const btHot = B.createBattle(s, 0, 2, null, [], { bossCount: 4 });
    assert.equal(btHot.motivated, true);
    assert.equal(btHot.bannersUnlocked.length, 3, '4 босса открывают все 3 знамени');
    assert.ok(btHot.pRegs[0].morale > btCold.pRegs[0].morale, 'настрой дня даёт +5 стартового духа');

    // Назначение знамени «Стойкость» (+25 морали) полку p0 и сохранение после смены тактики
    const m0 = btHot.pRegs[0].morale;
    assert.equal(B.assignBanner(btHot, 'p0', 'valor'), true);
    assert.equal(btHot.pRegs[0].banner, 'valor');
    assert.ok(btHot.pRegs[0].morale >= Math.min(100, m0 + 20));
    B.setTactic(btHot, { kind: 'rush', p: 0.2 }, s);
    assert.equal(btHot.pRegs[0].banner, 'valor', 'знамя сохраняется при смене тактики');
});

test('Т8–Т14 sanitizeC3: ленивые поля tr/tc/sc/trd/mc/bs.eq/hof.ti проходят round-trip, мусор режется, сейв ≤ 4096 Б', () => {
    const s = M.newState('2026-10-05');
    s.tr = [['unbroken', 'bogus', 'guardian', 'frugal', 'flanker'], [], ['oathkeeper'], []];
    s.tc = [{ sg: 2, fl: 1, bad: 99 }, {}, {}, {}];
    s.sc = [7, 15, 999, 7];
    s.trd = ['0-1', 'bad', '2-3', '0-1'];
    s.mc = { n: 3, i: 2 };
    s.bs = { '7': { h: 0, d: 1, ram: 1, eq: 'sap' } };
    s.hof = [{ mp: 1, wk: 10, cyc: 0, d: '2026-10-05', ti: 'Воитель — Несломленный' }];

    const clean = SG.sanitizeC3(s);
    assert.deepEqual(clean.tr, [['unbroken', 'guardian', 'frugal'], [], ['oathkeeper'], []]);
    assert.deepEqual(clean.tc, [{ sg: 2, fl: 1 }, {}, {}, {}]);
    assert.deepEqual(clean.sc, [7, 15]);
    assert.deepEqual(clean.trd, ['0-1', '2-3']);
    assert.deepEqual(clean.mc, { n: 3, i: 2 });
    assert.deepEqual(clean.bs, { '7': { h: 0, d: 1, ram: 1, eq: 'sap' } });
    assert.equal(clean.hof[0].ti, 'Воитель — Несломленный');
    assert.ok(Buffer.byteLength(JSON.stringify(clean), 'utf8') <= 4096, 'размер сейва со всеми полями 3.7 ≤ 4096 Б (C6)');
});
