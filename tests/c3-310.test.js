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

test('3.10 Механика 5: Ранения (лечение 2 делами сферы и лекарем 40 💰), Шрамы и 2 ветки специализации (0 ОД)', () => {
    const s = fresh();
    s.heroes[0].node = 5; s.ap[0] = 2; s.heroes[0].army = { t1: 4, t5: 1 };
    // Разгром ≥25% наносит ранение
    const lossRes = M.engage(s, 0, 7, null);
    assert.equal(lossRes.ok, true);
    assert.equal(lossRes.win, false);
    const w = M.heroWound(s, 0);
    assert.ok(w, 'тяжёлое поражение обязано наложить ранение');
    assert.equal(w.d, 3);
    assert.equal(w.need, 2);

    // 2 реальных дела сферы исцеляют ранение досрочно!
    M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'C' });
    assert.ok(M.heroWound(s, 0), 'после 1 дела ранение ещё активно (осталось 1)');
    const d2 = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'C' });
    assert.ok(d2.woundHealed, 'после 2 дел сферы ранение исцелено');
    assert.equal(M.heroWound(s, 0), null);

    // Лекарь в городе за 40 💰 (0 ОД)
    s.wn = [{ id: 'lame', d: 3, need: 2 }, null, null, null];
    s.wk = 6; // зима: обычно топь 1 ОД, но с Хромотой = 2 ОД!
    assert.equal(M.nodeCost(s, 5, 0), 2, 'Хромота делает топи 2 ОД даже зимой');
    s.heroes[0].node = 0; s.res.g = 60; s.ap[0] = 0;
    assert.equal(M.healWound(s, 0).ok, true);
    assert.equal(s.res.g, 20);
    assert.equal(s.ap[0], 0);
    assert.equal(M.nodeCost(s, 5, 0), 1);

    // Выбор ветки специализации при sk >= 1 (0 ОД)
    assert.equal(M.chooseSpec(s, 0, 'b').reason, 'skill');
    s.heroes[0].sk = 2;
    s.heroes[0].army = { t1: 8, t5: 4 }; // 4×2.5 = 10 💰/д
    const upkBefore = M.armyUpkeep(s);
    assert.equal(M.chooseSpec(s, 0, 'b').ok, true); // Маршал: −20% жалования
    assert.ok(M.armyUpkeep(s) < upkBefore, 'ветка Маршал снижает жалование армии');
    assert.equal(M.chooseSpec(s, 0, 'a').reason, 'chosen', 'ветку нельзя поменять');
});

test('3.10 Механика 6: Капитаны-Немезиды (спавн, эскалация, уязвимость от серии 3+ дн., награда) и Кризис на 6-й неделе', () => {
    const s = fresh();
    s.heroes[0].node = 5; s.ap[0] = 4; s.heroes[0].army = { t1: 4 };
    // Поражение на Оплоте Лени (узел 7) порождает Немезиду!
    M.engage(s, 0, 7, null);
    const nem1 = M.nemesisAt(s, 7);
    assert.ok(nem1 && nem1.f === 0 && nem1.lvl === 1 && nem1.gold === 35);
    assert.equal(M.nemesisExposed(s, 7), false);

    // Серия 3 дней сферы вскрывает уязвимость Немезиды (−25% силы врага)
    const defUnexp = M.battleParams(s, 0, 7, null).def;
    s.stk[0] = 3;
    assert.equal(M.nemesisExposed(s, 7), true);
    const defExp = M.battleParams(s, 0, 7, null).def;
    assert.ok(defExp < defUnexp, 'уязвимая Немезида слабее на 25%');

    // Победа над Немезидой приносит награду за голову и убирает её
    s.heroes[0].army = { t1: 400 };
    const g0 = s.res.g;
    const winR = M.engage(s, 0, 7, null);
    assert.equal(winR.ok, true);
    assert.equal(winR.win, true);
    assert.equal(M.nemesisAt(s, 7), null);
    assert.ok(s.res.g >= g0 + 35, 'получена награда за голову Немезиды');

    // Кризис середины кампании запускается ровно на неделе 6 (на 2 недели)
    const sc = fresh();
    sc.wk = 5;
    M.weekEnd(sc);
    const cid = M.activeCrisis(sc);
    assert.ok(cid && D.CRISES[cid], 'на 6-й неделе стартует Кризис карты');
    assert.equal(sc.crs.left, 2);
    M.weekEnd(sc);
    assert.equal(sc.crs.left, 1);
    M.weekEnd(sc);
    assert.equal(M.activeCrisis(sc), null, 'через 2 недели кризис завершается');
});

test('3.10 Механика 7: Присяга ветеранского полка к реальной карточке (+10% силы, −50% жалования, срыв → −20 духа / дезертирство)', () => {
    const s = fresh();
    s.heroes[0].army = { t1: 8, t5: 2 };
    // Без ветеранства присягу дать нельзя
    assert.equal(M.swearRegimentOath(s, 0, 't5', 101, 'Бег').reason, 'vet');
    s.ux = [{ t5: 6 }, {}, {}, {}]; // Закалённые ★
    const powBefore = M.armyPower(s, 0);
    const upkBefore = M.armyUpkeep(s);

    assert.equal(M.swearRegimentOath(s, 0, 't5', 101, 'Бег').ok, true);
    assert.ok(M.armyPower(s, 0) > powBefore, 'присяга даёт +10% силы присяжному полку');
    assert.ok(M.armyUpkeep(s) < upkBefore, 'присяга даёт −50% жалования присяжному полку');

    // Срыв карточки → miss=1, −20 духа в бою и снятие бонусов
    const m1 = M.onOathCardMiss(s, 101);
    assert.equal(m1.miss, 1);
    assert.equal(M.armyPower(s, 0), powBefore);
    s.heroes[0].node = 5;
    const btMiss = B.createBattle(s, 0, 7, null, []);
    assert.equal(btMiss.oathBroken, true);

    // Повторный срыв → потеря опыта и дезертирство 1 элиты!
    const m2 = M.onOathCardMiss(s, 101);
    assert.equal(m2.miss, 2);
    assert.equal(m2.deserted, true);
    assert.equal(s.heroes[0].army.t5, 1);

    // Выполнение карточки восстанавливает верность (miss=0) и даёт +1 XP полку
    const doneR = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'A', cardId: 101 });
    assert.ok(doneR.oathBonus && doneR.oathBonus.xpAdded === 1);
    assert.equal(M.regimentOath(s).miss, 0);
});

test('3.10 Механика 8: Штабной Помодоро («Пристрелочный залп») и «Кровавый контракт» (3 чистых дня / срыв)', () => {
    const s = fresh();
    // Завершённый Помодоро даёт +1 пристрелочный залп (0 ОД)
    const pr = M.applyPomodoro(s, 'body');
    assert.equal(pr.ok, true);
    assert.equal(pr.barrage, true);
    assert.equal(M.pomodoroBarrages(s), 1);
    assert.equal(s.ap[0], 0);

    // Пристрелочный залп по Оплоту Лени снимает −10% гарнизона (0 ОД)
    const gBefore = s.gar[7];
    const br = M.usePomodoroBarrage(s, 7);
    assert.equal(br.ok, true);
    assert.ok(s.gar[7] < gBefore);
    assert.equal(M.pomodoroBarrages(s), 0);

    // Кровавый контракт: 3 чистых дня дел сферы → −25% гарнизона оплота и +45 💰
    assert.equal(M.signBloodContract(s, 0).ok, true);
    assert.equal(M.signBloodContract(s, 1).reason, 'used', 'не больше 1 контракта в неделю');
    const bastBefore = s.gar[7], goldBefore = s.res.g;
    for (let d = 1; d <= 3; d++) {
        M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'C' });
        M.dayEnd(s, '2026-09-2' + (1 + d), { silent: [0, 0, 0, 0] });
    }
    assert.equal(M.bloodContract(s), null, 'контракт завершён');
    assert.ok(s.gar[7] < bastBefore, 'оплот ослаблен на 25%');
    assert.ok(s.res.g >= goldBefore + 45);

    // Срыв контракта: тень сферы → +2 тени и −30 💰
    const sFail = fresh();
    sFail.res.g = 100;
    M.signBloodContract(sFail, 0);
    M.dayEnd(sFail, '2026-09-22', { silent: [1, 0, 0, 0] });
    assert.equal(M.bloodContract(sFail), null);
    assert.ok(sFail.fac[0].sh[sFail.fac[0].sh.length - 1] >= 3, 'добавлено +2 тени за срыв контракта');
});

test('3.10 Санитайзер: wn/sc2/sp/nem/crs/po/pb/kcon ленивые, переживают roundtrip и режут мусор', () => {
    const s = fresh();
    const c0 = G.sanitizeC3(s);
    ['wn', 'sc2', 'sp', 'nem', 'crs', 'crsd', 'po', 'pb', 'kcon'].forEach((k) => assert.equal(c0[k], undefined));

    s.wn = [{ id: 'concuss', d: 2, need: 1 }, { id: 'fake', d: 9 }, null, null];
    s.sc2 = ['bane', 'bad', null, 'fearless'];
    s.sp = ['a', 'z', 'b', null];
    s.nem = { '7': { f: 0, mut: 'iron', lvl: 2, gold: 60 }, '99': { f: 0, mut: 'iron' } };
    s.crs = { id: 'black_winter', left: 2 }; s.crsd = 1;
    s.po = { h: 0, tier: 't5', cid: 12, cname: 'Спорт', miss: 1 };
    s.pb = 5;
    s.kcon = { f: 2, done: 1, wk: 3 };
    const c1 = G.sanitizeC3(s);
    assert.deepEqual(c1.wn, [{ id: 'concuss', d: 2, need: 1 }, null, null, null]);
    assert.deepEqual(c1.sc2, ['bane', null, null, 'fearless']);
    assert.deepEqual(c1.sp, ['a', null, 'b', null]);
    assert.deepEqual(c1.nem, { '7': { f: 0, mut: 'iron', lvl: 2, gold: 60 } });
    assert.deepEqual(c1.crs, { id: 'black_winter', left: 2 });
    assert.equal(c1.crsd, 1);
    assert.equal(c1.po.cid, 12);
    assert.equal(c1.pb, 2);
    assert.deepEqual(c1.kcon, { f: 2, done: 1, wk: 3 });
});
