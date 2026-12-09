// Прототип «Плен Мудреца» (Карта 1, первое поражение Мудреца при штурме «Библиотеки-копи»).
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const G = require('../js/state-guards.js');

function fresh(day, opts) {
    const s = M.newState(day || '2026-10-08', null, opts);
    s.seen = '1'.repeat(s.seen.length);
    return s;
}

function triggerSageDefeatAtMine(s) {
    s.heroes[1].node = 9; // Дорога рядом с Библиотекой-копи (10, gar=18)
    s.heroes[1].army = { t1: 7, t3: 0, t5: 0 }; // сила 14 < 18 → гарантированное поражение
    s.ap[1] = 2;
    return M.engage(s, 1, 10, null);
}

test('Плен Мудреца: обычная победа и бои не на Библиотеке-копи / Карте 2 НЕ запускают плен', () => {
    // Обычная победа Мудреца на узле 10
    const sWin = fresh();
    sWin.heroes[1].node = 9;
    sWin.heroes[1].army = { t1: 20, t3: 0, t5: 0 }; // сила 40 > 18
    sWin.ap[1] = 2;
    const rw = M.engage(sWin, 1, 10, null);
    assert.equal(rw.ok, true);
    assert.equal(rw.win, true);
    assert.equal(sWin.cap, undefined);
    assert.equal(sWin.capd, undefined);

    // Поражение другого героя (Воитель на Сталелитейной шахте, узел 2)
    const sOtherHero = fresh();
    sOtherHero.heroes[0].node = 1;
    sOtherHero.heroes[0].army = { t1: 6, t3: 0, t5: 0 };
    sOtherHero.ap[0] = 2;
    const ro = M.engage(sOtherHero, 0, 2, null);
    assert.equal(ro.win, false);
    assert.equal(sOtherHero.cap, undefined);

    // Поражение Мудреца на другом узле (Застава Разума 12)
    const sOtherNode = fresh();
    sOtherNode.heroes[1].node = 11;
    sOtherNode.heroes[1].army = { t1: 6, t3: 0, t5: 0 };
    sOtherNode.ap[1] = 2;
    const rn = M.engage(sOtherNode, 1, 12, null);
    assert.equal(rn.win, false);
    assert.equal(sOtherNode.cap, undefined);

    // Поражение Мудреца на узле 10 на Карте 2 (сценарий только для Карты 1)
    const sMap2 = fresh('2026-10-08', { mp: 2, cyc: 1 });
    const r2 = triggerSageDefeatAtMine(sMap2);
    assert.equal(r2.win, false);
    assert.equal(sMap2.cap, undefined);

    // Организованный отход в ручном бою не запускает плен
    const sRet = fresh();
    sRet.heroes[1].node = 9; sRet.ap[1] = 2;
    const rRet = M.engageManual(sRet, 1, 10, null, { win: false, retreated: true, attritionPct: 0.14 });
    assert.equal(rRet.ok, true);
    assert.equal(sRet.cap, undefined);
});

test('Плен Мудреца: первое поражение запускает конвой без доп. ранения, перенаправляет ОД Разума на Воителя и не даёт дублей', () => {
    const s = fresh();
    const res = triggerSageDefeatAtMine(s);
    assert.equal(res.ok, true);
    assert.equal(res.win, false);
    assert.equal(M.isHeroCaptive(s, 1), true);
    assert.equal(M.heroWound(s, 1), null, 'не наслаиваем дополнительное ранение/оглушение за то же поражение');

    const ci = M.captiveInfo(s);
    assert.deepEqual(ci.route, [10, 12, 15]);
    assert.equal(ci.node, 10);
    assert.equal(ci.nextNode, 12);
    assert.equal(ci.left, 3);
    assert.equal(ci.to, 0);
    assert.equal(s.heroes[1].node, 10);

    // Пленный герой не может ходить, атаковать, нанимать или менять стойку
    assert.equal(M.travel(s, 1, 8).stopped, 'captive');
    assert.equal(M.travelPreview(s, 1, 8), null);
    assert.equal(M.engage(s, 1, 12, null).reason, 'captive');
    assert.equal(M.setHeroStance(s, 1, 'camp').reason, 'captive');

    // Карточка Разума засчитывается: 1 ресурс Знаний, ОД уходит ТОЛЬКО Воителю с учётом его лимита, Мудрецу 0
    const ap0Before = s.ap[0], ap1Before = s.ap[1], knBefore = s.res.kn;
    const d1 = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'A' }); // +2 ОД
    assert.equal(d1.gained, 2);
    assert.equal(d1.hero, 0);
    assert.equal(d1.redirectedFrom, 1);
    assert.equal(s.ap[0], ap0Before + 2);
    assert.equal(s.ap[1], ap1Before, 'никакого двойного начисления ОД Мудрецу');
    assert.equal(s.res.kn, knBefore + 1, 'ровно +1 ресурс Знаний без дублей');

    // Предел дня получателя (AP_CAP_DAY = 6) соблюдается
    s.apDay[0] = D.C.AP_CAP_DAY - 1;
    const dCap = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'A' });
    assert.equal(dCap.gained, 1, 'остался ровно 1 ОД до дневного лимита Воителя');
    const dOver = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'A' });
    assert.equal(dOver.gained, 0);
    assert.equal(dOver.reason, 'cap');
});

test('Плен Мудреца: развязка 1 — перехват конвоя (победа и поражение), одноразовое освобождение и отсутствие фарма', () => {
    const s = fresh();
    triggerSageDefeatAtMine(s);

    // Пока Воитель в городе (0), перехват недоступен
    assert.equal(M.canInterceptCaptive(s, 0).reason, 'pos');

    // Неуспешный перехват слабой армией (сила 14 vs эскорт 20) — реальные потери, плен продолжается без блокировки игры
    s.heroes[0].node = 3; // пограничный рубеж (Обелиск), рейд стоит 2 ОД
    s.heroes[0].army = { t1: 7, t3: 0, t5: 0 };
    s.ap[0] = 4;
    const loseRes = M.interceptCaptive(s, 0);
    assert.equal(loseRes.ok, true);
    assert.equal(loseRes.win, false);
    assert.equal(loseRes.freed, false);
    assert.equal(s.ap[0], 2);
    assert.equal(M.isHeroCaptive(s, 1), true);
    assert.ok(s.heroes[0].army.t1 >= 1, 'анти-софтлок спасателя');

    // Успешный перехват сильной армией (сила 30 vs эскорт 20)
    s.heroes[0].army = { t1: 15, t3: 0, t5: 0 };
    const goldBefore = s.res.g, knBefore = s.res.kn;
    const winRes = M.interceptCaptive(s, 0);
    assert.equal(winRes.ok, true);
    assert.equal(winRes.win, true);
    assert.equal(winRes.freed, true);
    assert.equal(s.ap[0], 0);
    assert.equal(s.res.g, goldBefore, 'перехват не даёт лишнего золота (анти-фарм)');
    assert.equal(s.res.kn, knBefore, 'перехват не даёт лишних ресурсов');
    assert.equal(s.own.charAt(10), '0', 'шахта 10 не захватывается бесплатно');
    assert.equal(M.isHeroCaptive(s, 1), false);
    assert.equal(s.capd, 1);
    assert.equal(s.heroes[1].node, 8, 'Мудрец вернулся в Академию');

    // Повторный вызов освобождения невозможен
    assert.equal(M.interceptCaptive(s, 0).reason, 'none');
    assert.equal(M.exchangeCaptive(s).reason, 'none');

    // После освобождения карточки Разума снова дают ОД Мудрецу, без дубля Воителю
    const ap0After = s.ap[0], ap1After = s.ap[1];
    const dBack = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'B' });
    assert.equal(dBack.hero, 1);
    assert.equal(dBack.redirectedFrom, undefined);
    assert.equal(s.ap[1], ap1After + dBack.gained);
    assert.equal(s.ap[0], ap0After);

    // Второе поражение на узле 10 больше НЕ запускает плен (событие одноразовое)
    const r2 = triggerSageDefeatAtMine(s);
    assert.equal(r2.win, false);
    assert.equal(s.cap, undefined);
});

test('Плен Мудреца: развязка 2 — обмен через Посла (2 🤝 + 15 💰 + дипломатия недели, 0 ОД)', () => {
    const s = fresh();
    triggerSageDefeatAtMine(s);
    s.res['in'] = 1; s.res.g = 20;
    assert.equal(M.exchangeCaptive(s).reason, 'res');

    s.res['in'] = 2; s.res.g = 10;
    assert.equal(M.exchangeCaptive(s).reason, 'gold');

    s.res.g = 25;
    const apBefore = s.ap.slice();
    const ex = M.exchangeCaptive(s);
    assert.equal(ex.ok, true);
    assert.equal(ex.freed, true);
    assert.equal(s.res['in'], 0);
    assert.equal(s.res.g, 10);
    assert.deepEqual(s.ap, apBefore, 'обмен тратит 0 ОД');
    assert.equal(M.diploState(s, 1), 'exchange', 'дипломатия Рассеянности занята на неделю');
    assert.equal(M.diploSabotage(s, 1).reason, 'used');
    assert.equal(M.isHeroCaptive(s, 1), false);
    assert.equal(s.heroes[1].node, 8);
    assert.equal(s.capd, 1);
});

test('Плен Мудреца: гарантированный выход по сроку (3 дня) без ресурсов и совместимость сейвов (sanitizeC3)', () => {
    const s = fresh('2026-10-08');
    triggerSageDefeatAtMine(s);
    s.res = { g: 0, st: 0, kn: 0, wl: 0, in: 0 };

    // Санитайзер сохраняет активный плен и маршрут
    const saved = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(saved.cap, s.cap);

    // Старый сейв без cap/capd не ломается и не обрастает лишними ключами
    const oldSave = fresh('2026-10-08');
    const cleanOld = G.sanitizeC3(JSON.parse(JSON.stringify(oldSave)));
    assert.equal(cleanOld.cap, undefined);
    assert.equal(cleanOld.capd, undefined);

    // 3 смены суток: 10 → 12 (2 дн.) → 15 (1 дн.) → гарантированный побег в Академию (8)
    M.dayEnd(s, '2026-10-09', {});
    assert.equal(M.captiveInfo(s).node, 12);
    assert.equal(M.captiveInfo(s).left, 2);

    M.dayEnd(s, '2026-10-10', {});
    assert.equal(M.captiveInfo(s).node, 15);
    assert.equal(M.captiveInfo(s).left, 1);

    M.dayEnd(s, '2026-10-11', {});
    assert.equal(M.isHeroCaptive(s, 1), false);
    assert.equal(s.cap, undefined);
    assert.equal(s.capd, 1);
    assert.equal(s.heroes[1].node, 8);
    assert.ok(M.armyPower(s, 1) >= 2, 'Мудрец вернулся боеспособным без вечного плена');

    // Раундтрип после освобождения сохраняет capd=1 и дипломатию exchange
    s.dp = { 1: 'exchange' };
    const afterClean = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.equal(afterClean.cap, undefined);
    assert.equal(afterClean.capd, 1);
    assert.equal(afterClean.dp[1], 'exchange');
});
