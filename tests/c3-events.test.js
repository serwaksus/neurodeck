// Кампания 3.5, Э4: юнит-тесты приказов дня (П4.1), событий узлов и обещаний (П4.2), «Нанять всех» и sanitizeC3.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'js', 'campaign3', 'c3-data.js'));
const M = require(path.join(ROOT, 'js', 'campaign3', 'c3-model.js'));
const G = require(path.join(ROOT, 'js', 'state-guards.js'));
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'c3-events.v1.json'), 'utf8'));

function deed(s, sphere, kind, rank) {
    return M.applyDeed(s, { kind: kind || 'habit', sphere: sphere, rank: rank || 'B' });
}

function forceOrder(s, code) {
    const o = M.offerOrders(s);
    s.ord = { d: s.day, o: [code, o[1] === code ? o[0] : o[1], o[2] === code ? 'muster' : o[2]], k: code, n: 0, f: 0, m: 0 };
}

// ===================== Каталог config/c3-events.v1.json (П4.2) =====================

test('П4.2 каталог: 8 приказов и 24 события, ≥8 обещаний, ни один исход не даёт ОД и все значения в пределах SPEC', () => {
    assert.equal(CAT.v, 1);
    assert.equal(CAT.orders.length, 8);
    assert.equal(D.ORDERS.length, 8);
    assert.deepEqual(CAT.orders.map((o) => o.id).sort(), ['convoy', 'drill', 'march', 'muster', 'purge', 'raid', 'supply', 'watch']);

    assert.equal(CAT.events.length, 24);
    assert.equal(D.EVENTS.length, 24);
    const ids = new Set(CAT.events.map((e) => e.id));
    assert.equal(ids.size, 24, 'у всех 24 событий уникальные id');

    let promises = 0;
    CAT.events.forEach((ev) => {
        assert.ok(ev.title && ev.title.length <= 50, 'заголовок: ' + ev.id);
        assert.ok(ev.text && ev.text.length >= 20 && ev.text.length <= 220, 'текст: ' + ev.id);
        ['a', 'b'].forEach((ch) => {
            const opt = ev[ch];
            assert.ok(opt && opt.label && opt.eff && typeof opt.eff === 'object', ev.id + '.' + ch);
            assert.equal(opt.eff.ap, undefined, 'ИНВАРИАНТ C4: событие ' + ev.id + '.' + ch + ' не смеет давать ОД');
            assert.ok(Object.keys(opt.eff).length > 0, ev.id + '.' + ch + ' должен иметь эффект');
            if (opt.eff.g !== undefined) assert.ok(opt.eff.g >= 15 && opt.eff.g <= 40, ev.id + ' gold out of 15..40');
            if (opt.eff.r !== undefined) assert.ok(opt.eff.r >= 2 && opt.eff.r <= 5, ev.id + ' res out of 2..5');
            if (opt.eff.xp !== undefined) assert.ok(opt.eff.xp >= 2 && opt.eff.xp <= 4, ev.id + ' xp out of 2..4');
            if (opt.eff.sh !== undefined) assert.equal(opt.eff.sh, 1, ev.id + ' sh === 1');
            if (opt.eff.def !== undefined) assert.equal(opt.eff.def, 20, ev.id + ' def === 20');
            if (opt.eff.rev !== undefined) assert.equal(opt.eff.rev, 2, ev.id + ' rev === 2');
            if (opt.promise) promises++;
        });
    });
    assert.ok(promises >= 8, 'событий с обещанием ≥ 8, факт: ' + promises);
});

// ===================== П4.1: Приказ дня =====================

test('П4.1 предложения дня: детерминизм, 3 уникальных приказа (слабейшая сфера, сильнейшая живая фракция, общий)', () => {
    const s = M.newState('2026-10-08'); // четверг — закрытые дни недели учитываются в weekShadows
    s.apWeek = [5, 4, 1, 6]; // слабейшая — spirit (2)
    s.fac[1].sh = [0, 0, 0, 0, 2, 2, 2]; // сильнейшая фракция — Рассеянность (1)
    const o1 = M.offerOrders(s);
    const o2 = M.offerOrders(s);
    assert.deepEqual(o1, o2, 'предложения детерминированы');
    assert.equal(o1.length, 3);
    assert.equal(new Set(o1).size, 3, 'все 3 предложения уникальны');
    assert.equal(M.parseOrder(o1[0]).sp, 2, 'первый — для слабейшей сферы (Дух)');
    assert.equal(M.parseOrder(o1[1]).sp, 1, 'второй — для сильнейшей живой фракции (Разум)');
    assert.equal(M.parseOrder(o1[2]).sp, -1, 'третий — общий приказ');

    // Даже если слабейшая сфера совпадает с сильнейшей фракцией — повтора нет
    s.apWeek = [5, 0, 4, 6];
    const oSame = M.offerOrders(s);
    assert.equal(new Set(oSame).size, 3, 'при совпадении сфер повторов нет');
    assert.equal(M.parseOrder(oSame[0]).sp, 1);
    assert.equal(M.parseOrder(oSame[1]).sp, 1);
    assert.notEqual(oSame[0], oSame[1]);
});

test('П4.1 дела до выбора не идут в зачёт; менять приказ в тот же день нельзя; без дел приказ не даёт ничего', () => {
    const s = M.newState('2026-10-05');
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 3];
    deed(s, 'body');
    deed(s, 'body');
    // Выбрали после 2 дел — счётчик 0, тень не списана
    forceOrder(s, 'purge:0');
    assert.equal(s.ord.n, 0);
    assert.equal(M.facSum(s, 0), 3);
    // Повторный выбор в тот же день запрещён
    assert.deepEqual(M.chooseOrder(s, 1), { ok: false, reason: 'chosen' });
    // Нужно ещё 2 дела после выбора
    const r1 = deed(s, 'body');
    assert.equal(r1.orderDone, false);
    assert.equal(M.facSum(s, 0), 3);
    const r2 = deed(s, 'body');
    assert.equal(r2.orderDone, true);
    assert.equal(M.facSum(s, 0), 2);

    // Без дел ни один из 8 приказов не даёт награды и очищается в dayEnd
    ['march:0', 'drill:0', 'supply:0', 'purge:0', 'convoy', 'watch', 'raid', 'muster'].forEach((code, idx) => {
        const st = M.newState('2026-10-0' + (5 + idx % 4));
        st.fac[0].sh = [0, 0, 0, 0, 0, 0, 2];
        const snap = M.newState(st.day);
        snap.fac[0].sh = [0, 0, 0, 0, 0, 0, 2];
        forceOrder(st, code);
        M.dayEnd(st, '2026-10-10', {});
        M.dayEnd(snap, '2026-10-10', {});
        assert.equal(st.ord, undefined, code + ' сбрасывается в dayEnd');
        assert.equal(M.stateHash(st), M.stateHash(snap), code + ' без дел не меняет состояние');
    });
});

test('П4.1 Марш S: +1 ОД за первое дело сферы S, но НИКОГДА не пробивает потолок 6 (ни apDay, ни ap)', () => {
    // Обычный случай: 1 дело ранга B (+1 ОД) + Марш (+1 ОД) = 2 ОД
    const s = M.newState('2026-10-05');
    forceOrder(s, 'march:0');
    const r = deed(s, 'body');
    assert.equal(r.orderDone, true);
    assert.equal(s.ap[0], 2);
    assert.equal(s.apDay[0], 2);
    assert.equal(s.ord.f, 1);
    // Второе дело уже не даёт бонус Марша
    deed(s, 'body');
    assert.equal(s.ap[0], 3);
    assert.equal(s.apDay[0], 3);

    // Потолок apDay = 6: было 5 ОД за день, сделали дело (+1 → 6), Марш НЕ даёт 7-е ОД
    const sCap = M.newState('2026-10-05');
    sCap.apDay[0] = 5; sCap.ap[0] = 0;
    forceOrder(sCap, 'march:0');
    deed(sCap, 'body');
    assert.equal(sCap.apDay[0], 6);
    assert.equal(sCap.ap[0], 1, 'потолок apDay=6 не пробит');

    // Потолок ap = 6 с переносом (carry=2 + comeback 2*2=4 → ap=6, apDay=4): Марш НЕ пробивает ap=6
    const sCarry = M.newState('2026-10-05');
    sCarry.ap[0] = 2; sCarry.idle = 5;
    forceOrder(sCarry, 'march:0');
    deed(sCarry, 'body', 'task'); // comeback 2*2 = 4 → ap=6, apDay=4
    assert.equal(sCarry.ap[0], 6, 'потолок ap=6 не пробит при переносе ОД');
});

test('П4.1 Учения S и Заготовка S: +1 опыта / +1 ресурса за каждое дело сферы S до 3 (4-е не даёт)', () => {
    const s1 = M.newState('2026-10-05');
    forceOrder(s1, 'drill:1');
    const xp0 = s1.heroes[1].xp;
    deed(s1, 'body'); // чужая сфера — 0 в зачёт
    assert.equal(s1.ord.n, 0);
    for (let i = 0; i < 4; i++) deed(s1, 'mind'); // 4 дела ранга B (+1 xp базово) + 3 бонуса Учений = +7 xp
    assert.equal(s1.ord.n, 3);
    assert.equal(s1.ord.f, 1);
    const totalXp1 = (s1.heroes[1].lvl - 1) * D.C.XP_PER_LVL + s1.heroes[1].xp;
    assert.equal(totalXp1 - xp0, 7, '4 базовых опыта + 3 от Учений (4-е дело бонус не даёт)');

    const s2 = M.newState('2026-10-05');
    forceOrder(s2, 'supply:2');
    for (let i = 0; i < 4; i++) deed(s2, 'spirit'); // 4 базовых + 3 от Заготовки = 7 воли
    assert.equal(s2.ord.n, 3);
    assert.equal(s2.ord.f, 1);
    assert.equal(s2.res.wl, 7);
});

test('П4.1 Очищение S: 2 дела снимают −1 тень (из sh и из сегодняшних pend, не ниже 0)', () => {
    const s = M.newState('2026-10-05');
    s.pend.o[3] = 1; // сегодняшняя просрочка в Связях (sh пуст)
    forceOrder(s, 'purge:3');
    deed(s, 'ties');
    assert.equal(s.pend.o[3], 1);
    deed(s, 'ties');
    assert.equal(s.pend.o[3], 0, 'при пустом sh снимает сегодняшнюю тень в pend');

    // Не ниже 0
    const s0 = M.newState('2026-10-05');
    forceOrder(s0, 'purge:0');
    deed(s0, 'body'); deed(s0, 'body');
    assert.equal(M.facSum(s0, 0), 0);
});

test('П4.1 Обоз, Дозор, Вылазка, Смотр: точные условия, эффекты и сброс сроков', () => {
    // Обоз: 3 дела в 1 сфере НЕ закрывают; 3 дела в ≥ 2 сферах → +1 ресурса КАЖДОЙ активной после выбора сферы
    const sc = M.newState('2026-10-05');
    forceOrder(sc, 'convoy');
    deed(sc, 'body'); deed(sc, 'body'); deed(sc, 'body');
    assert.equal(sc.ord.f, 0, '3 дела в 1 сфере недостаточно');
    const rConv = deed(sc, 'mind');
    assert.equal(rConv.orderDone, true);
    assert.equal(sc.ord.f, 1);
    assert.equal(sc.res.st, 4, '3 базовых + 1 от Обоза');
    assert.equal(sc.res.kn, 2, '1 базовый + 1 от Обоза');
    assert.equal(sc.res.wl, 0, 'неактивные сферы не получают');
    assert.equal(sc.res.in, 0);

    // Дозор: дела в ≥ 3 сферах → +10 обороны всем своим узлам и городам до понедельника
    const sw = M.newState('2026-10-05');
    const defTown0 = M.nodeDefense(sw, D.TOWNS[0]);
    sw.own = sw.own.slice(0, 1) + '1' + sw.own.slice(2); // узел 1 — свой
    const defNode0 = M.nodeDefense(sw, 1);
    forceOrder(sw, 'watch');
    deed(sw, 'body'); deed(sw, 'mind');
    assert.equal(sw.wd, undefined);
    deed(sw, 'spirit');
    assert.equal(sw.wd, 1);
    assert.equal(M.nodeDefense(sw, D.TOWNS[0]), defTown0 + 10);
    assert.equal(M.nodeDefense(sw, 1), defNode0 + 10);
    M.dayEnd(sw, '2026-10-06', {});
    assert.equal(sw.wd, 1, 'Дозор переживает смену суток до понедельника');
    M.weekEnd(sw);
    assert.equal(sw.wd, undefined, 'Дозор сбрасывается в понедельник');

    // Вылазка: ≥ 2 дел до боя → первый бой дня потери ×0,8; второй бой уже без бонуса
    const sr = M.newState('2026-10-05');
    sr.heroes[0].node = 1; sr.heroes[0].army = { t1: 40, t3: 0, t5: 0 }; sr.ap[0] = 6;
    forceOrder(sr, 'raid');
    const r1 = deed(sr, 'body'); assert.equal(r1.orderDone, false); assert.equal(M.raidActive(sr), false);
    const r2 = deed(sr, 'mind'); assert.equal(r2.orderDone, true); assert.equal(M.raidActive(sr), true);
    const r3 = deed(sr, 'spirit'); assert.equal(r3.orderDone, false, '3-е дело до боя не сигналит повторно');
    const fWith = M.forecast(sr, 0, 2, null);
    const srBase = JSON.parse(JSON.stringify(sr)); delete srBase.ord;
    const fBase = M.forecast(srBase, 0, 2, null);
    assert.ok(fWith.attritionPct < fBase.attritionPct, 'Вылазка снижает прогнозируемые потери');
    const b1 = M.engage(sr, 0, 2, null);
    assert.equal(b1.ok, true);
    assert.equal(b1.raidUsed, true);
    assert.equal(sr.ord.f, 1);
    assert.equal(M.raidActive(sr), false, 'второй бой дня уже без Вылазки');

    // Смотр: ≥ 4 дел → +1 t1 в пул каждого СВОЕГО города (потерянный не получает)
    const sm = M.newState('2026-10-05');
    sm.own = sm.own.slice(0, D.TOWNS[3]) + '5' + sm.own.slice(D.TOWNS[3] + 1); // город Связей потерян
    const p0 = sm.towns.map((t) => t.pool.t1);
    forceOrder(sm, 'muster');
    deed(sm, 'body'); deed(sm, 'mind'); deed(sm, 'spirit');
    assert.equal(sm.ord.f, 0);
    deed(sm, 'ties');
    assert.equal(sm.ord.f, 1);
    assert.equal(sm.towns[0].pool.t1, p0[0] + 1);
    assert.equal(sm.towns[1].pool.t1, p0[1] + 1);
    assert.equal(sm.towns[2].pool.t1, p0[2] + 1);
    assert.equal(sm.towns[3].pool.t1, p0[3], 'потерянный город не получает ополченца');
});

// ===================== П4.2: События узлов и обещания =====================

test('П4.2 спавн по понедельникам: ≤1/регион, ≤4 на карте, только незанятые невраждебные, 24 без повторов за 6 недель', () => {
    const s = M.newState('2026-10-05');
    assert.equal(s.ev, undefined, 'в новом состоянии до понедельника событий нет');
    const seenIds = new Set();
    for (let w = 0; w < 6; w++) {
        M.weekEnd(s);
        assert.ok(Array.isArray(s.ev) && s.ev.length >= 1 && s.ev.length <= 4);
        const regs = new Set();
        const occ = new Set(s.heroes.map((h) => h.node));
        s.ev.forEach(([nid, eid]) => {
            assert.ok(!occ.has(nid), 'узел не занят героем');
            assert.ok(!M.isHostile(s, nid), 'узел не враждебен');
            assert.ok(D.NODES[nid].type !== 'town' && D.NODES[nid].type !== 'bastion' && nid !== D.LAIR);
            const reg = Math.floor(nid / 8);
            assert.ok(!regs.has(reg), 'не больше 1 события на регион');
            regs.add(reg);
            assert.ok(!seenIds.has(eid), 'без повторов, пока пул 24 не исчерпан (нед. ' + w + ', id=' + eid + ')');
            seenIds.add(eid);
        });
    }
    assert.equal(seenIds.size, 24, 'за 6 недель выпадают все 24 уникальных события');
    assert.equal(s.evu, (1 << 24) - 1);
    // 7-я неделя: пул сбрасывается и спавн продолжается
    M.weekEnd(s);
    assert.equal(s.ev.length, 4);
    assert.ok(s.evu > 0 && s.evu < (1 << 24) - 1, 'маска сбросилась после исчерпания пула');
});

test('П4.2 путь останавливается на узле события; resolveEvent проверяет цену, применяет эффект и снимает событие', () => {
    const s = M.newState('2026-10-05');
    s.ap[0] = 6;
    const cartIdx = D.EVENTS.findIndex((e) => e.id === 'ev_cart'); // a: +20g; b: -1ap, +38g
    s.ev = [[1, cartIdx]]; // дорога Тела (узел 1) между городом 0 и заставой/шахтой
    const rt = M.route(s, 0, 3);
    assert.equal(rt.eventNode, 1);
    assert.deepEqual(rt.steps, [1]);

    const tr = M.travel(s, 0, 3);
    assert.equal(tr.stopped, 'event');
    assert.equal(tr.eventNode, 1);
    assert.equal(s.heroes[0].node, 1);
    assert.equal(s.ap[0], 5);

    // Если нажать «Позже» и пойти дальше — узел 1 уже старт, путь не застревает
    const rtNext = M.route(s, 0, 3);
    assert.deepEqual(rtNext.steps, [3]);

    // Нехватка ОД на платный вариант b
    s.ap[0] = 0;
    assert.deepEqual(M.resolveEvent(s, 0, 'b'), { ok: false, reason: 'ap' });
    assert.ok(M.eventAt(s, 1), 'при отказе событие остаётся');

    // Хватает ОД → списывается 1 ОД, прибавляется +38 💰, событие исчезает
    s.ap[0] = 2;
    const g0 = s.res.g;
    const res = M.resolveEvent(s, 0, 'b');
    assert.equal(res.ok, true);
    assert.equal(s.ap[0], 1);
    assert.equal(s.res.g, g0 + 38);
    assert.equal(M.eventAt(s, 1), null);
    assert.equal(s.ev, undefined);
});

test('П4.2 обещание: награда при следующем деле сферы S в тот же день; без дела сгорает в полночь без штрафа', () => {
    const smithIdx = D.EVENTS.findIndex((e) => e.id === 'ev_smith'); // b: promise, +5 ресурса сферы
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 1; // регион body
    s.ev = [[1, smithIdx]];
    const res = M.resolveEvent(s, 0, 'b');
    assert.equal(res.ok, true);
    assert.equal(res.promise, true);
    assert.deepEqual(s.evp, { s: 0, n: 1, id: smithIdx });
    assert.equal(s.res.st, 0, 'награда ещё не выдана');

    // Дело чужой сферы не триггерит
    const rOther = deed(s, 'mind');
    assert.equal(rOther.promiseDone, false);
    assert.ok(s.evp);

    // Дело своей сферы выдаёт награду и очищает evp
    const rMatch = deed(s, 'body');
    assert.equal(rMatch.promiseDone, true);
    assert.equal(s.evp, undefined);
    assert.equal(s.res.st, 1 + 5, '1 базовый + 5 за обещание');

    // Сгорание в полночь без штрафа
    const s2 = M.newState('2026-10-05');
    s2.heroes[1].node = 9; // регион mind
    s2.ev = [[9, smithIdx]];
    M.resolveEvent(s2, 1, 'b');
    assert.ok(s2.evp);
    const gBefore = s2.res.g;
    M.dayEnd(s2, '2026-10-06', {});
    assert.equal(s2.evp, undefined, 'обещание сгорело в полночь');
    assert.equal(s2.res.kn, 0, 'ресурс не выдан');
    assert.ok(s2.res.g >= gBefore, 'никакого штрафа золотом');
    assert.equal(M.facSum(s2, 1), 0, 'никакого штрафа тенями');
});

test('П4.2 событие с def: 20 и rev: 2 укрепляет узел до понедельника и открывает туман в радиусе 2', () => {
    const barIdx = D.EVENTS.findIndex((e) => e.id === 'ev_barricade'); // b: -1ap, def:20
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 1; s.ap[0] = 2; s.ev = [[1, barIdx]];
    const r = M.resolveEvent(s, 0, 'b');
    assert.equal(r.ok, true);
    assert.equal(s.own.charAt(1), '1');
    assert.ok(s.fx.includes(1));
    assert.equal(M.nodeDefense(s, 1), D.C.NODE_DEF + D.C.PLAN_FX_DEF);

    const scIdx = D.EVENTS.findIndex((e) => e.id === 'ev_scouts'); // a: rev:2
    s.ev = [[1, scIdx]];
    const seenBefore = s.seen.split('1').length - 1;
    M.resolveEvent(s, 0, 'a');
    const seenAfter = s.seen.split('1').length - 1;
    assert.ok(seenAfter > seenBefore, 'разведка открывает новые узлы в радиусе 2');
});

// ===================== «Нанять всех» и sanitizeC3 =====================

test('Э4 hireAll: нанимает максимум доступного t5 → t3 → t1 одним вызовом с учётом пула, ресурсов и золота', () => {
    const s = M.newState('2026-10-05');
    s.heroes[0].node = 1;
    assert.equal(M.hireAll(s, 0).reason, 'away');

    s.heroes[0].node = D.TOWNS[0];
    s.towns[0].dw.t3 = 1; s.towns[0].dw.t5 = 1;
    s.towns[0].pool = { t1: 10, t3: 5, t5: 2 };
    s.res = { g: 500, st: 10, kn: 4, wl: 0, in: 0 };
    // t5: 1 шт = 320g + 6st + 3kn (ост: 180g, 4st, 1kn) → t3: 2 шт = 60g + 4st (ост: 120g, 0st) → t1: 10 шт = 20g (ост: 100g)
    const r = M.hireAll(s, 0);
    assert.equal(r.ok, true);
    assert.deepEqual(r.hired, { t1: 10, t3: 2, t5: 1 });
    assert.equal(r.total, 13);
    assert.equal(r.cost, 400);
    assert.equal(s.res.g, 100);
    assert.equal(s.towns[0].pool.t5, 1);
    assert.equal(s.towns[0].pool.t3, 3);
    assert.equal(s.towns[0].pool.t1, 0);
});

test('Э4 sanitizeC3: раундтрип ord/wd/ev/evu/evp и отсечение чужого дня/мусора', () => {
    const s = M.newState('2026-10-05');
    M.weekEnd(s);
    M.chooseOrder(s, 0);
    s.wd = 1;
    s.evp = { s: 2, n: 17, id: 1 };
    const clean = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(clean.ord, s.ord);
    assert.equal(clean.wd, 1);
    assert.deepEqual(clean.ev, s.ev);
    assert.equal(clean.evu, s.evu);
    assert.deepEqual(clean.evp, s.evp);

    // Мусор и чужой день выбрасываются
    const dirty = JSON.parse(JSON.stringify(s));
    dirty.ord.d = '2026-10-04'; // вчерашний приказ
    dirty.ev = [[1, 0], [1, 2], [99, 1], [2, 99], [3, 4], [4, 5], [5, 6], [6, 7]]; // дубликат узла, выход за пределы, > 4
    dirty.evu = 999999999;
    dirty.evp = { s: 9, n: 99, id: 99 };
    const fixed = G.sanitizeC3(dirty);
    assert.equal(fixed.ord, undefined, 'вчерашний приказ отброшен');
    assert.equal(fixed.ev.length, 4, 'не больше 4 валидных уникальных узлов');
    assert.equal(fixed.ev[0][0], 1);
    assert.equal(fixed.ev[0][1], 0);
    assert.equal(fixed.evu, 16777215);
    assert.deepEqual(fixed.evp, { s: 3, n: 32, id: 23 });
});
