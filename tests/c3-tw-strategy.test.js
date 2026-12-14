// 3.6 Total War (Т3–Т4): юнит-тесты стоек армий на карте, осад с тараном, указов провинций,
// расширенной дипломатии (Саботаж/Вызов со скидкой Посла), санитизации sanitizeC3 и инварианта 0 ОД.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const SG = require('../js/state-guards.js');

test('Т3 стойки армий на карте: 0 ОД, Лагерь блокирует ход и даёт +25% обороны, Налёт работает у рубежа врага', () => {
    const s = M.newState('2026-10-05');
    const ap0 = s.ap[0];
    s.heroes[0].node = 1; // дорога Тела (свой узел)
    s.own = s.own.slice(0, 1) + '1' + s.own.slice(2);
    const defNorm = M.nodeDefense(s, 1);

    const rCamp = M.setHeroStance(s, 0, 'camp');
    assert.equal(rCamp.ok, true);
    assert.equal(s.ap[0], ap0, 'смена стойки стоит 0 ОД');
    assert.ok(M.nodeDefense(s, 1) > defNorm, 'Лагерь усиливает оборону узла (+25%)');
    s.ap[0] = 3;
    const trBlocked = M.travel(s, 0, 0);
    assert.equal(trBlocked.stopped, 'camp', 'из стойки Лагерь герой не двигается');

    assert.equal(M.setHeroStance(s, 0, 'raid').ok, false, 'Налёт недоступен вдалеке от врага');
    s.heroes[0].node = 5; // сосед Оплота Лени (7)
    const rRaid = M.setHeroStance(s, 0, 'raid');
    assert.equal(rRaid.ok, true);
    const goldBefore = s.res.g, garBefore = s.gar[7];
    M.dayEnd(s, '2026-10-06');
    assert.ok(s.res.g >= goldBefore + D.C.STANCE_RAID_GOLD, 'Налёт приносит +4 золота на конце дня');
    assert.ok(s.gar[7] < garBefore, 'Налёт ослабляет гарнизон соседнего узла фракции');
    assert.equal(s.ap[0], 1, 'Налёт не даёт бесплатных ОД (только перенос AP_CARRY=1)');
});

test('Т3 осада укреплённого узла: стоит 1 ОД, ослабляет гарнизон −8%/д, строит таран и снимается при уходе', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 5;
    s.ap[0] = 2;
    assert.equal(M.canSiege(s, 0, 7), true);
    const r = M.startSiege(s, 0, 7);
    assert.equal(r.ok, true);
    assert.equal(s.ap[0], 1, 'начало осады тратит 1 ОД');
    const gar0 = s.gar[7];
    M.dayEnd(s, '2026-10-06');
    assert.ok(s.gar[7] < gar0, 'осада изматывает гарнизон');
    assert.equal(M.siegeAt(s, 7).ram, 1, 'таран готов на 1-й день осады');
    // Уход героя снимает осаду
    s.ap[0] = 2;
    M.travel(s, 0, 3);
    assert.equal(M.siegeAt(s, 7), null, 'уход героя снимает осаду');
});

test('Т4 указы провинций: открываются при контроле города+шахты, меняют доход/найм/оборону, 0 ОД', () => {
    const s = M.newState('2026-10-05');
    assert.equal(M.edictUnlocked(s, 0), false, 'на старте без шахты указ закрыт');
    assert.equal(M.setEdict(s, 0, 'tax').reason, 'locked');

    // Захватываем шахту Тела (узел 2)
    s.own = s.own.slice(0, 2) + '1' + s.own.slice(3);
    assert.equal(M.edictUnlocked(s, 0), true, 'с городом и шахтой указ открыт');

    const baseInc = M.townIncome(s, 0);
    assert.equal(M.setEdict(s, 0, 'tax').ok, true);
    assert.equal(M.townIncome(s, 0), baseInc + D.C.EDICT_TAX_GOLD, 'Военный налог +4 золота/д');

    const baseHire = M.hireGold(s, 't2', 1, 0);
    assert.equal(M.setEdict(s, 0, 'levy').ok, true);
    assert.ok(M.hireGold(s, 't2', 1, 0) < baseHire, 'Всеобщий призыв снижает цену найма');
    assert.equal(M.townIncome(s, 0), baseInc - D.C.EDICT_LEVY_GOLD);

    const defBase = M.nodeDefense(s, 2);
    const facPowBase = M.powerAt(s, 0, 2);
    assert.equal(M.setEdict(s, 0, 'guard').ok, true);
    assert.equal(M.nodeDefense(s, 2), defBase + D.C.EDICT_GUARD_DEF, 'Осадное положение +20 обороны');
    assert.ok(M.powerAt(s, 0, 2) < facPowBase, 'Осадное положение режет натиск фракции региона');
    assert.equal(s.ap[0], 0, 'указы строго 0 ОД');
});

test('Т4 дипломатия: Саботаж и Вызов работают со скидкой навыка Посла, чистятся в weekEnd, 0 ОД', () => {
    const s = M.newState('2026-10-05');
    s.res.g = 200;
    s.res['in'] = 10;
    const c0 = M.diploCost(s, 'sabotage');
    s.heroes[3].sk = 2; // Посол с Дипломатией 2 ур. (−40%)
    const c2 = M.diploCost(s, 'sabotage');
    assert.ok(c2.g < c0.g, 'навык Дипломатия Посла удешевляет операции');

    const pBefore = M.powerAt(s, 0, 2);
    const gBefore = s.gar[7];
    const rSab = M.diploSabotage(s, 0);
    assert.equal(rSab.ok, true);
    assert.ok(M.powerAt(s, 0, 2) < pBefore, 'Саботаж режет натиск на −20%');
    assert.ok(s.gar[7] < gBefore, 'Саботаж ослабляет оплот');
    assert.equal(M.diploProvoke(s, 0).reason, 'used', 'не более 1 операции на фракцию в неделю');

    const rProv = M.diploProvoke(s, 1);
    assert.equal(rProv.ok, true);
    assert.equal(M.nodeStance(s, 15), 'onslaught', 'Вызов фиксирует стойку фракции на Натиск');

    M.weekEnd(s);
    assert.equal(M.diploState(s, 0), null, 'дипломатия сбрасывается в понедельник');
    assert.equal(M.diploState(s, 1), null);
});

test('Т3–Т4 sanitizeC3: ленивые поля st/bs/ed/dp проходят round-trip и режут мусор', () => {
    const s = M.newState('2026-10-05');
    const clean0 = SG.sanitizeC3(s);
    assert.equal(clean0.st, undefined, 'на чистом сейве 0 лишних байт');
    assert.equal(clean0.bs, undefined);
    assert.equal(clean0.ed, undefined);
    assert.equal(clean0.dp, undefined);

    s.st = ['camp', 'bogus', 'ambush', 'normal'];
    s.bs = { '7': { h: 0, d: 2, ram: 1 }, '999': { h: 0, d: 1, ram: 0 } };
    s.ed = ['tax', 'bad', 'guard', null];
    s.dp = { 0: 'sabotage', 1: 'hack', 2: 'provoke' };
    const clean1 = SG.sanitizeC3(s);
    assert.deepEqual(clean1.st, ['camp', 'normal', 'ambush', 'normal']);
    assert.deepEqual(clean1.bs, { '7': { h: 0, d: 2, ram: 1 } });
    assert.deepEqual(clean1.ed, ['tax', null, 'guard', null]);
    assert.deepEqual(clean1.dp, { 0: 'sabotage', 2: 'provoke' });
    assert.ok(Buffer.byteLength(JSON.stringify(clean1), 'utf8') <= 4096, 'размер сейва с активными полями <= 4096 Б (C6)');
});
