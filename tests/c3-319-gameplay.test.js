'use strict';
// Королевство 3.19 («Гримуар и Строй»): HoMM3-заклинания от реальных дел, Глава 1,
// Цена тактики, Оборона или поход, Эстафета полков и Личные рекорды.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const R = require('../js/campaign3/c3-runtime.js');
const SG = require('../js/state-guards.js');

const MON = '2026-10-05';

test('3.19 Мана Дисциплины: 0 дел → 0 маны; 2+ сферы за день (в т.ч. на капе), комбо, Помодоро, цель и клятва (кап 4, 0 ОД)', () => {
    const s = M.newState(MON);
    assert.equal(M.mana(s), 0);
    // 1 сфера → 0 маны
    const d1 = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'B' });
    assert.equal(d1.manaGained, 0);
    assert.equal(M.mana(s), 0);
    // 2-я сфера в тот же день → +1 мана (ровно 1×/день)
    const d2 = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'B' });
    assert.equal(d2.manaGained, 1);
    assert.equal(M.mana(s), 1);
    const d3 = M.applyDeed(s, { kind: 'habit', sphere: 'spirit', rank: 'B' });
    assert.equal(d3.manaGained, 0, 'повторно в тот же день гармония не начисляется');
    assert.equal(M.mana(s), 1);

    // Помодоро, Комбо, Цель и Клятва на крови дают ману до капа 4 и строго 0 ОД
    const apSnap = s.ap.slice();
    const pm = M.applyPomodoro(s, 'body');
    assert.equal(pm.mana, 1);
    assert.equal(M.mana(s), 2);
    const cb = M.applyCombo(s, 'blades');
    assert.equal(cb.mana, 1);
    assert.equal(M.mana(s), 3);
    const gl = M.applyGoalComplete(s, 'mind', 'long');
    assert.equal(gl.mana, 1, 'кап 4 зажимает +2 до +1');
    assert.equal(M.mana(s), 4);
    const bo = M.applyBloodOathComplete(s, 'spirit');
    assert.equal(bo.mana, 0, 'на капе 4 мана не превышает предел');
    assert.deepEqual(s.ap, apSnap, 'C4: Помодоро/комбо/цель/клятва дают строго 0 ОД');

    // Сверх капа AP_CAP_DAY=6 гармония 2+ сфер тоже срабатывает
    const sCap = M.newState(MON);
    sCap.apDay = [6, 6, 6, 6];
    M.applyDeed(sCap, { kind: 'habit', sphere: 'body', rank: 'A' });
    const rc2 = M.applyDeed(sCap, { kind: 'habit', sphere: 'ties', rank: 'A' });
    assert.equal(rc2.gained, 0);
    assert.equal(rc2.manaGained, 1);
    assert.equal(M.mana(sCap), 1);
});

test('3.19 Заклинания карты: Попутный ветер (топь 2→1 ОД, reachableNodes ≡ travel, сброс в полночь) и Орлиный глаз (туман + разведка + −5% гарн.)', () => {
    const s = M.newState(MON);
    s.mpw = 3;
    s.seen = '1'.repeat(D.NODES.length);
    s.heroes[0].node = 3; // рядом топь 5 (обычно 2 ОД)
    s.ap[0] = 1;
    assert.equal(M.nodeCost(s, 5, 0), 2);
    assert.equal(M.reachableNodes(s, 0)[5], undefined, 'без ветра 1 ОД не хватает на топь');

    const hRes = M.castMapSpell(s, 0, 'haste');
    assert.equal(hRes.ok, true);
    assert.equal(M.hasHaste(s, 0), true);
    assert.equal(M.mana(s), 2);
    assert.equal(M.nodeCost(s, 5, 0), 1);
    assert.equal(M.reachableNodes(s, 0)[5], 1, 'reachableNodes согласован с nodeCost');
    const tr = M.travel(s, 0, 5);
    assert.equal(tr.stopped, 'arrived');
    assert.equal(s.heroes[0].node, 5);
    assert.equal(s.ap[0], 0, 'списан ровно 1 ОД — 0 бесплатных ходов');

    // Повторный каст ветра в тот же день отклонён
    assert.equal(M.castMapSpell(s, 0, 'haste').reason, 'active');

    // Орлиный глаз на враждебный оплот 7 с 2 Традициями Тела (+30% силы заклинания)
    M.setTraditions(s, [2, 0, 0, 0]);
    assert.equal(M.spellPotency(s, 0), 1.3);
    s.seen = '0'.repeat(D.NODES.length);
    const garBefore = s.gar[7];
    const vRes = M.castMapSpell(s, 0, 'vision', 7);
    assert.equal(vRes.ok, true);
    assert.equal(s.seen.charAt(7), '1');
    assert.equal(M.isScouted(s, 7), true);
    assert.ok(vRes.drop > 0 && s.gar[7] < garBefore, 'гарнизон ослаблен');
    assert.equal(M.mana(s), 1);

    // Сброс ветра в dayEnd
    M.dayEnd(s, '2026-10-06');
    assert.equal(M.hasHaste(s, 0), false);
    assert.equal(s.hst, undefined);
    assert.equal(s.mpd, undefined);
});

test('3.19 Заклинания боя Total War + аура Традиций: Каменная кожа / Ослепление, 1×/бой, списание при коммите, 0 в дуэли с Призраком', () => {
    const s = M.newState(MON);
    s.mpw = 3;
    M.setTraditions(s, [2, 0, 0, 0]);
    s.heroes[0].node = 5;
    s.heroes[0].army = { t1: 12, t3: 4, t4: 2 };
    s.ap[0] = 2;
    const btBase = B.createBattle(M.newState(MON), 0, 7, null, []);
    const bt = B.createBattle(s, 0, 7, null, []);
    assert.equal(bt.tradCount, 2);
    assert.equal(bt.tradMorale, 12);
    assert.ok(bt.pRegs[0].morale >= btBase.pRegs[0].morale, 'Традиции усиливают стартовый дух в бою');
    assert.equal(bt.manaAvail, 3);
    assert.equal(bt.spellPotency, 1.3);

    B.startBattle(bt);
    const sp1 = B.castBattleSpell(bt, 'blind');
    assert.equal(sp1.ok, true);
    assert.equal(bt.spellUsed, 'blind');
    assert.equal(bt.spellCost, 2);
    assert.equal(bt.manaAvail, 1);
    assert.equal(B.castBattleSpell(bt, 'stoneskin').reason, 'used', 'не больше 1 заклинания за бой');
    assert.equal(M.mana(s), 3, 'до коммита боя мана в сейве ещё не списана');

    while (bt.phase >= 1 && bt.phase <= 3) B.stepPhase(bt, B.ORDERS[bt.phase][0].id);
    assert.equal(bt.outcome.spellUsed, 'blind');
    assert.equal(bt.outcome.spellCost, 2);
    const res = M.engageManual(s, 0, 7, null, bt.outcome);
    assert.equal(res.ok, true);
    assert.equal(M.mana(s), 1, 'после коммита боя списаны ровно 2 маны');

    // В Дуэли с Призраком боевые заклинания недоступны (0 маны на дуэль)
    s.gh = { mp: 1, wk: 8, h: 0, army: { t1: 10 }, pow: 60, lw: [1], pillar: 'Бег', beaten: 0 };
    const btGh = B.createBattle(s, 0, 0, null, [], { mode: 'ghost' });
    B.startBattle(btGh);
    assert.equal(btGh.manaAvail, 0);
    assert.equal(B.castBattleSpell(btGh, 'stoneskin').ok, false);
});

test('3.19 Первая глава (Рубеж): открывается на первой шахте, пути Удержать и Прорыв закрываются с 0 ОД', () => {
    // Путь 1: Прорыв к заставе
    const s1 = M.newState(MON);
    s1.heroes[0].node = 1; s1.heroes[0].army = { t1: 30 }; s1.ap[0] = 4;
    const winMine = M.engage(s1, 0, 2, null);
    assert.equal(winMine.win, true);
    assert.equal(M.chapter1Info(s1).st, 1);
    assert.equal(s1.rec.m1, 1);
    assert.equal(M.chooseChapter1(s1, 'push').ok, true);
    assert.equal(M.chapter1Info(s1).st, 2);
    const gPre = s1.res.g, apPre = s1.ap.slice();
    s1.heroes[0].node = 2; s1.heroes[0].army = { t1: 60 };
    const winCamp = M.engage(s1, 0, 4, null);
    assert.equal(winCamp.win, true);
    const ch1Done = M.chapter1Info(s1);
    assert.equal(ch1Done.done, true);
    assert.equal(ch1Done.inTime, true);
    assert.ok(s1.res.g >= gPre + D.C.CH1_GOLD, 'получено золото Главы 1');
    assert.ok(M.mana(s1) >= 1, 'получена мана Главы 1');
    assert.equal(s1.ap[0], apPre[0] - 1, 'строго 0 бесплатных ОД');

    // Путь 2: Удержать рубеж до понедельника
    const s2 = M.newState(MON);
    s2.heroes[0].node = 1; s2.heroes[0].army = { t1: 30 }; s2.ap[0] = 2;
    M.engage(s2, 0, 2, null);
    M.chooseChapter1(s2, 'hold');
    M.weekEnd(s2);
    assert.equal(M.chapter1Info(s2).done, true);
    assert.equal(M.chapter1Info(s2).inTime, true);
});

test('3.19 Цена тактики, Решающий фактор и Оборона или поход: read-only, точный риск ветеранов/именных полков', () => {
    const s = M.newState(MON);
    s.heroes[0].node = 5;
    s.heroes[0].army = { t1: 10, t4: 1, t5: 1 };
    s.ux = [{ t4: 8, t5: 6 }, {}, {}, {}];
    M.nameRegiment(s, 0, 't4', 'Заревый Щит', 'Стоим');
    M.swearRegimentOath(s, 0, 't5', 42, 'Зарядка');
    const hashBefore = M.stateHash(s);

    const repNone = M.tacticLossReport(s, 0, 7, null);
    assert.equal(M.stateHash(s), hashBefore, 'tacticLossReport не мутирует состояние');
    assert.ok(repNone.vetRisks.some((x) => x.named && x.name === 'Заревый Щит'));
    assert.ok(repNone.vetRisks.some((x) => x.oath && x.tier === 't5'));

    const dfWin = M.decisiveFactor({ win: true, spellUsed: 'blind', ratio: 1.2 });
    assert.match(dfWin, /Ослепление/);
    const dfLose = M.decisiveFactor({ win: false, stance: 'onslaught', countered: false, atk: 50, def: 80 });
    assert.match(dfLose, /Строй режет потери/);

    // Оборона или поход: создаём угрозу на Заставу Тела (id=4, соседнюю с оплотом 7)
    s.own = s.own.slice(0, 4) + '1' + s.own.slice(5);
    s.fac[0].pl = [M.PLAN.ATK, 4];
    s.pend.s[0] = 2;
    const hash2 = M.stateHash(s);
    const dil = M.topThreatDilemma(s);
    assert.equal(M.stateHash(s), hash2, 'topThreatDilemma не мутирует состояние');
    assert.ok(dil);
    assert.equal(dil.threat.node, 4);
    assert.ok(dil.defense.fortify);
    assert.ok(dil.march.hirePower > 0 || dil.march.targetNode >= 0);
});

test('3.19 HoMM3 Эстафета полков и Личные рекорды + байт-стабильный sanitizeC3', () => {
    const s = M.newState(MON);
    s.heroes[0].node = 1; // рядом с городом 0 и тропой 3
    s.heroes[1].node = 3; // соседний узел с героем 0!
    s.heroes[0].army = { t1: 10, t3: 2 };
    s.ux = [{ t3: 6 }, {}, {}, {}];
    M.swearRegimentOath(s, 0, 't3', 77, 'Бег'); // t3 под Присягой — не должен уйти!

    // Без дела сегодня эстафета заблокирована
    assert.equal(M.canRelay(s, 0, 1), false);
    assert.equal(M.relayTransfer(s, 0, 1).reason, 'deed');

    // После реального дела Тела сегодня — эстафета работает 1×/день и бережёт Присягу + ≥1 бойца
    M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'C' });
    assert.equal(M.canRelay(s, 0, 1), true);
    const r = M.relayTransfer(s, 0, 1);
    assert.equal(r.ok, true);
    assert.equal(s.heroes[0].army.t3, 2, 'полк с Присягой остался у своего героя');
    assert.equal(s.heroes[0].army.t1, 1, 'оставлен 1 стражник t1, излишек 9 t1 передан по эстафете');
    assert.ok(s.heroes[1].army.t1 >= 17);
    assert.equal(M.relayTransfer(s, 0, 1).reason, 'used', 'не больше 1×/день от одного героя');

    // Личные рекорды
    s.hof = [{ mp: 1, wk: 10, cyc: 0, d: '2026-10-01', ct: 1 }, { mp: 2, wk: 13, cyc: 1, d: '2026-10-04' }];
    s.rec = { m1: 1, b1: 4 };
    s.nemk = 3; s.ghw = 2;
    const pr = M.personalRecords(s);
    assert.equal(pr.mapsWon, 2);
    assert.equal(pr.bestWk, 10);
    assert.equal(pr.crownWins, 1);
    assert.equal(pr.firstMineWk, 1);
    assert.equal(pr.firstBastionWk, 4);
    assert.equal(pr.nemeses, 3);

    // Байт-стабильный раундтрип sanitizeC3 со всеми 3.19 полями
    s.mpw = 3; s.mpd = s.day; s.hst = 5; s.ch1 = { sp: 0, st: 2, p: 'push' };
    const san1 = SG.sanitizeC3(JSON.parse(JSON.stringify(s)));
    const san2 = SG.sanitizeC3(JSON.parse(JSON.stringify(san1)));
    assert.equal(JSON.stringify(san1), JSON.stringify(san2));
    assert.equal(san1.mpw, 3);
    assert.equal(san1.hst, 5);
    assert.equal(san1.ch1.p, 'push');
    assert.equal(san1.rly, 1);
    assert.equal(san1.rec.b1, 4);

    // Рантайм-обёртки act.castSpell, act.chooseChapter1, act.relay
    const rt = R.create({
        getFlag: () => true, dayKey: () => MON, sanitize: (x) => SG.sanitizeC3(x),
        save: () => {}, render: () => {}, toast: () => {}
    });
    const st = rt.ensure();
    st.mpw = 2;
    assert.equal(rt.act.castSpell(0, 'haste').ok, true);
    st.ch1 = { sp: 0, st: 1 };
    assert.equal(rt.act.chooseChapter1('hold').ok, true);
});
