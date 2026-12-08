'use strict';
// ============================================================
// Геймплей 3.5, Э2 «Планы пороков» — юнит-приёмка (docs/plan/GAMEPLAY-3.5-SPEC.md, П2.1–П2.2 и «Сейв и миграция»):
//   П2.1 3 сида × 20 недель: каждое действие фракции совпадает с планом, объявленным до хода, либо записано как «план сорван»
//        или отступление; план меняется посреди недели только по видимой причине (взят узел фракции) и со строкой в журнале;
//   П2.2 при T = порог натиск отбит, при T = порог + 1 проходит; герой на цели срывает план; «Укрепить узел» переводит
//        «пройдёт» в «отбит», когда сила / (оборона + 20) ≤ 1,2;
//   миграция: сейв Э1 (c3.v = 7 без pl/fx, образец сделан моделью коммита 66fd587) грузится без сброса, планы появляются той же функцией.
// ============================================================
const test = require('node:test');
const assert = require('node:assert');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const SG = require('../js/state-guards.js');
const R = require('../js/campaign3/c3-runtime.js');

const C = D.C, P = M.PLAN;
const START = Date.UTC(2026, 9, 5); // понедельник
const day = (i) => new Date(START + i * 86400000).toISOString().slice(0, 10);
const own = (s, ids, ch) => { ids.forEach((i) => { s.own = s.own.slice(0, i) + (ch || '1') + s.own.slice(i + 1); }); };
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- П2.1: 3 сида × 20 недель ----------
// Игрок-бот: дела и срывы по сферам случайно (сид), герои с большой армией берут соседние враждебные узлы и бродят.
// Срывы дня кладутся в pend (как делает рантайм), чтобы прогноз воскресенья видел и тени последних суток.
function season(seed, weeks) {
    const rng = M.mulberry32(seed), s = M.newState(day(0)), log = { acts: 0, declared: 0, changes: 0, logged: 0, forecasts: 0, forecastHit: 0, broken: 0 };
    s.heroes.forEach((h) => { h.army.t1 = 60 + Math.floor(rng() * 40); });
    let prevPlans = s.fac.map((f) => (f.pl ? f.pl.join() : ''));
    for (let i = 0; i < weeks * 7; i++) {
        D.SPHERES.forEach((sp, k) => { for (let c = 0; c < 2; c++) { if (rng() < 0.5) M.applyDeed(s, { kind: 'habit', sphere: sp, rank: 'B' }); else if (rng() < 0.5) s.pend.s[k]++; else s.pend.h[k]++; } });
        if (i === 30) M.declareTruce(s, 1);
        if (i === 50) M.lazaretStart(s);
        for (let h = 0; h < 4; h++) {
            const hostile = M.ADJ[s.heroes[h].node].filter((n) => M.isHostile(s, n) && n !== D.LAIR)
                .sort((a, b) => (M.facOf(s.own.charAt(b)) >= 0) - (M.facOf(s.own.charAt(a)) >= 0)); // узлы фракций — в первую очередь (правило 3)
            if (hostile.length && rng() < 0.6) { const f = M.forecast(s, h, hostile[0]); if (f.ratio >= 1.2 && s.ap[h] >= f.ap) M.engage(s, h, hostile[0]); }
            else if (s.ap[h] > 0) { const nb = M.ADJ[s.heroes[h].node].filter((n) => !M.isHostile(s, n)); if (nb.length) M.travel(s, h, nb[Math.floor(rng() * nb.length)]); }
        }
        // смена плана посреди недели — только со строкой «меняет план» в журнале этого дня
        s.fac.forEach((f, k) => {
            const now = f.pl ? f.pl.join() : '';
            if (now !== prevPlans[k] && !f.dead) {
                log.changes++;
                if (s.log.some((l) => l.d === s.day && l.t.indexOf('«' + D.FACTIONS[k].name + '» меняет план:') === 0)) log.logged++;
            }
        });
        const sunday = i % 7 === 6, fc = sunday ? [0, 1, 2, 3].map((f) => M.planForecast(s, f)) : null;
        M.dayEnd(s, day(i + 1), { silent: s.pend.s, honest: s.pend.h, overdue: s.pend.o });
        s.pend = { s: [0, 0, 0, 0], h: [0, 0, 0, 0], o: [0, 0, 0, 0] };
        if (sunday) {
            const plans = s.fac.map((f) => (f.pl ? f.pl.slice() : null)), dead = s.fac.map((f) => f.dead);
            const ev = M.weekEnd(s).events;
            ev.forEach((e) => {
                log.acts++;
                const pl = plans[e.f];
                const ok = e.kind === 'retreat' || (pl && ((['take', 'siege', 'fall', 'repelled', 'broken'].includes(e.kind) && pl[0] <= P.TAKE && e.node === pl[1]) ||
                    (e.kind === 'fortify' && pl[0] === P.FORT && (e.node === pl[1] || e.node === D.FACTIONS[e.f].bastion))));
                if (ok) log.declared++; else assert.fail('сид ' + seed + ', неделя ' + s.wk + ': необъявленное действие ' + JSON.stringify(e) + ' при плане ' + JSON.stringify(pl));
                if (e.kind === 'broken') log.broken++;
            });
            // прогноз воскресенья совпал с исходом понедельника (для натисков, где исход решает сила)
            fc.forEach((f, k) => {
                if (!f || dead[k]) return;
                const e = ev.find((x) => x.f === k);
                if (f.out === 'pass' || f.out === 'repel') {
                    log.forecasts++;
                    const real = e && (e.kind === 'repelled' ? 'repel' : (['take', 'siege', 'fall'].includes(e.kind) ? 'pass' : e.kind));
                    if (real === f.out) log.forecastHit++; else assert.fail('сид ' + seed + ', неделя ' + s.wk + ', «' + D.FACTIONS[k].name + '»: прогноз ' + f.out + ', факт ' + JSON.stringify(e));
                }
                if (f.out === 'retreat' || f.out === 'idle' || f.out === 'lazaret') assert.ok(!e || e.kind === 'retreat', 'прогноз «' + f.out + '» — натиска нет: ' + JSON.stringify(e));
                if (f.out === 'broken') assert.equal(e && e.kind, 'broken', 'прогноз «сорван» сбылся');
            });
        }
        prevPlans = s.fac.map((f) => (f.pl ? f.pl.join() : ''));
        if (s.done) break;
    }
    return { s, log };
}

test('П2.1: 3 сида × 20 недель — каждое действие фракции объявлено заранее, план меняется только со строкой в журнале, прогноз сбывается', () => {
    const tot = { acts: 0, declared: 0, changes: 0, logged: 0, forecasts: 0, forecastHit: 0, broken: 0 };
    [11, 23, 47].forEach((seed) => {
        const { log } = season(seed, 20);
        Object.keys(tot).forEach((k) => { tot[k] += log[k]; });
    });
    console.log('[П2.1] действий фракций ' + tot.acts + ', объявлено ' + tot.declared + ', «план сорван» ' + tot.broken + '; смен плана посреди недели ' + tot.changes + ' (в журнале ' + tot.logged + '); прогнозов натиска ' + tot.forecasts + ', сбылось ' + tot.forecastHit);
    assert.ok(tot.acts >= 60, 'фракции действительно ходили: ' + tot.acts);
    assert.equal(tot.declared, tot.acts);
    assert.ok(tot.broken > 0, 'план срывался хотя бы раз');
    assert.ok(tot.changes > 0, 'контратака хотя бы раз меняла план');
    assert.equal(tot.logged, tot.changes, 'каждая смена плана — со строкой в журнале');
    assert.ok(tot.forecasts > 10); assert.equal(tot.forecastHit, tot.forecasts);
});

test('П2.1: детерминизм — тот же сид → те же планы и тот же хеш (C7)', () => {
    assert.equal(M.stateHash(season(23, 6).s), M.stateHash(season(23, 6).s));
});

// ---------- П2.2: порог, герой на цели, «Укрепить узел» ----------
// Сцена с множителями 1: у игрока ≥ 30 % карты (без «резиновой ленты»), серии нет, обета нет, карта первая.
// Лень владеет Топью (5); цель — обелиск 3 (узел игрока, оборона 40) или город Тела 0 при Лени на дороге 1.
function scene(target) {
    const s = M.newState(day(0));
    own(s, [8, 9, 10, 11, 12, 16, 17, 18, 24, 25, 26]); // доля игрока ≥ 30 %
    if (target === 0) { own(s, [1], M.facCode(0)); s.gar[1] = C.FAC_NODE_GAR; } else { own(s, [3]); own(s, [5], M.facCode(0)); s.gar[5] = C.FAC_NODE_GAR; }
    s.heroes[0].node = 9; s.heroes[1].node = 10; // герои не стоят на цели
    M.planWeek(s);
    assert.deepEqual(s.fac[0].pl, [P.ATK, target], 'Лень объявила натиск на цель');
    return s;
}
function mondayWith(s, T) { // T теней Тела за неделю (по дням), затем большой ход
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 0]; let left = T;
    for (let d = 0; d < 7 && left > 0; d++) { s.fac[0].sh[d] = Math.min(1, left); left -= s.fac[0].sh[d]; }
    return M.weekEnd(s).events.filter((e) => e.f === 0);
}

test('П2.2: порог — при T = порог натиск отбит, при T = порог + 1 проходит (хардкор 3.8: узел 40 → 0, укрепл. 75 → 1, город 80 → 1)', () => {
    assert.ok(M.playerShare(scene(3)) >= C.RUBBER_SHARE, 'множители 1: без резиновой ленты');
    // узел 40: падает от первой же тени (0 теней — отступление, натиска нет)
    let s = scene(3);
    assert.equal(M.planForecast(s, 0).thr, 0);
    let ev = mondayWith(clone(s), 0); assert.ok(ev.every((e) => e.kind !== 'take'), 'T = 0: натиска нет');
    ev = mondayWith(clone(s), 1); assert.equal(ev[0].kind, 'take'); assert.equal(ev[0].node, 3);
    // узел 75 (40 + «Укрепить узел» 35): порог 1
    s = scene(3); s.res.st = 10; assert.equal(M.fortifyNode(s, 3).ok, true);
    assert.equal(M.nodeDefense(s, 3), C.NODE_DEF + C.PLAN_FX_DEF); assert.equal(M.planForecast(s, 0).thr, 1);
    ev = mondayWith(clone(s), 1); assert.equal(ev[0].kind, 'repelled', 'T = 1 → отбит');
    ev = mondayWith(clone(s), 2); assert.equal(ev[0].kind, 'take', 'T = 2 → проходит');
    // город 80 (стены 40 + гарнизон 40): в хардкоре 3.8 порог 1 (осада уже на 2-й тени!)
    s = scene(0); assert.equal(M.nodeDefense(s, 0), 80); assert.equal(M.planForecast(s, 0).thr, 1);
    ev = mondayWith(clone(s), 1); assert.equal(ev[0].kind, 'repelled', 'T = 1 → отбит');
    ev = mondayWith(clone(s), 2); assert.equal(ev[0].kind, 'siege', 'T = 2 → осада');
    // формула спецификации даёт тот же порог: T ≤ (1,2 × оборона / 60 − 1) / k
    [40, 60, 80, 100, 120, 140].forEach((def) => {
        const k = C.SHADOW_K, f = Math.max(0, Math.floor((C.FAC_RATIO * def / C.FAC_BASE - 1) / k + 1e-9));
        const capped = C.FAC_RATIO * def >= C.FAC_BASE * C.SHADOW_CAP; // формула без потолка силы ×2,5: такой узел не падает никогда
        assert.equal(M.planThreshold(scene(3), 0, def, false), capped ? Infinity : f, 'оборона ' + def);
    });
});

test('П2.2: порог совпадает с фактическим исходом на любой обороне и любых множителях (зал Духа, серия, лента, обет)', () => {
    const s = scene(3);
    for (const hall of [0, 2]) for (const stk of [0, 7]) for (const share of [false, true]) for (const truce of [false, true]) {
        const w = clone(s); w.towns[2].hall = hall; w.stk[0] = stk;
        if (share) own(w, [8, 9, 10, 11, 12, 16, 17, 18, 24, 25, 26], '0');
        for (const def of [25, 40, 60, 80, 120]) {
            const thr = M.planThreshold(w, 0, def, truce);
            const pass = (T) => M.powerAt(w, 0, T, truce) / def > C.FAC_RATIO;
            if (thr === Infinity) { assert.ok(!pass(30)); continue; }
            if (thr > 0) assert.equal(pass(thr), false, 'T = порог отбит');
            assert.equal(pass(thr + 1), true, 'T = порог + 1 проходит (оборона ' + def + ', зал ' + hall + ', серия ' + stk + ')');
        }
    }
});

test('П2.2: герой на цели срывает план — «план сорван», узел цел, фракция укрепляется', () => {
    const s = scene(3);
    s.heroes[0].node = 3; // Воитель встал на обелиск
    s.pend.s[0] = 2; // срывы недели есть — фракция пошла бы
    const fc = M.planForecast(s, 0);
    assert.equal(fc.why, 'hero'); assert.equal(fc.out, 'broken');
    s.fac[0].sh = [1, 1, 1, 1, 1, 1, 1];
    const g = s.gar[7], ev = M.weekEnd(s).events.filter((e) => e.f === 0);
    assert.equal(ev.length, 1); assert.equal(ev[0].kind, 'broken'); assert.equal(ev[0].node, 3);
    assert.ok(/План «Лень» на «Обелиск» сорван: на узле герой/.test(ev[0].text), ev[0].text);
    assert.equal(s.own.charAt(3), '1');
    assert.ok(s.gar[5] > C.FAC_NODE_GAR || s.gar[7] > g, 'вместо натиска — укрепление');
});

test('П2.2: «Укрепить узел» переводит «пройдёт» в «отбит», когда сила / (оборона + PLAN_FX_DEF) ≤ FAC_RATIO — и не переводит, когда сила больше', () => {
    const s = scene(3); s.res.st = 3;
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 0]; s.pend.s[0] = 1; // понедельник, срыв сегодня: T = 1, сила 85
    let fc = M.planForecast(s, 0);
    assert.equal(fc.T, 1); assert.equal(fc.power, Math.round(C.FAC_BASE * (1 + C.SHADOW_K))); assert.equal(fc.out, 'pass'); assert.equal(fc.fx, 1); assert.equal(fc.fxOut, 'repel', '85 / 75 ≤ 1,15');
    assert.equal(fc.fxThr, 1);
    const r = M.fortifyNode(s, 3);
    assert.equal(r.ok, true); assert.equal(s.res.st, 0, '3 ⚒ Стали'); assert.deepEqual(s.ap, [0, 0, 0, 0], 'без ОД');
    fc = M.planForecast(s, 0); assert.equal(fc.out, 'repel'); assert.equal(fc.fx, 2);
    // сила 87 (T = 3): 87 / 60 > 1,2 — укрепление не спасает, прогноз это говорит заранее
    const w = scene(3); w.res.st = 3; w.pend.s[0] = 3;
    fc = M.planForecast(w, 0); assert.equal(fc.out, 'pass'); assert.equal(fc.fxOut, 'pass');
    M.fortifyNode(w, 3); assert.equal(M.planForecast(w, 0).out, 'pass');
});

test('«Укрепить узел»: свой узел не город, ресурс сферы региона, раз на узел в неделю, ≤ 8, снимается в понедельник', () => {
    const s = scene(3); s.res = { g: 0, st: 4, kn: 9, wl: 0, in: 0 };
    assert.equal(M.fortifyNode(s, 0).reason, 'node', 'город — нет');
    assert.equal(M.fortifyNode(s, 5).reason, 'node', 'узел фракции — нет');
    assert.equal(M.fortifyNode(s, 32).reason, 'node', 'цитадель — нет');
    assert.equal(M.fortifyNode(s, 9).ok, true, 'узел Разума — за Знание'); assert.equal(s.res.kn, 6); assert.equal(s.res.st, 4);
    assert.equal(M.fortifyNode(s, 9).reason, 'already');
    assert.equal(M.fortifyNode(s, 3).ok, true); assert.equal(s.res.st, 1);
    assert.equal(M.fortifyNode(s, 11).ok, true);
    s.res.wl = 99; assert.equal(M.fortifyNode(s, 17).ok, true); s.res.in = 0; assert.equal(M.fortifyNode(s, 25).reason, 'res');
    assert.deepEqual(s.fx, [9, 3, 11, 17]);
    assert.equal(M.nodeDefense(s, 9), C.NODE_DEF + C.PLAN_FX_DEF);
    s.fx = [9, 3, 11, 17, 18, 25, 26, 10]; s.res.st = 9; assert.equal(M.fortifyNode(s, 1).reason, 'node'); own(s, [1]); assert.equal(M.fortifyNode(s, 1).reason, 'max');
    M.weekEnd(s);
    assert.equal('fx' in s, false, 'укрепления живут до понедельника'); assert.equal(M.nodeDefense(s, 9), C.NODE_DEF);
    s.done = true; assert.equal(M.fortifyNode(s, 9).reason, 'done');
});

// ---------- правила 1 и 3: когда объявляется и когда меняется план ----------
test('правило 1: план объявлен с первого дня карты и в weekEnd сразу после ходов; сид — понедельник недели + фракция', () => {
    const s = M.newState(day(0));
    s.fac.forEach((f, k) => { assert.deepEqual(f.pl, [P.TAKE, D.FACTIONS[k].bastion - 2], 'с оплота — занять Топь своего региона'); });
    const wed = M.newState(day(2)); assert.deepEqual(wed.fac.map((f) => f.pl), s.fac.map((f) => f.pl), 'среда той же недели — те же планы');
    s.fac[0].sh = [1, 0, 0, 0, 0, 0, 0];
    M.weekEnd(s);
    assert.equal(s.own.charAt(5), M.facCode(0), 'Лень взяла Топь по плану');
    assert.notDeepEqual(s.fac[0].pl, [P.TAKE, 5], 'и сразу объявила следующую цель');
    assert.equal(M.planBlock(s, 0, s.fac[0].pl[1]), '', 'новая цель допустима');
});

test('правило 3: игрок взял узел фракции — план меняется на контратаку по слабейшему из взятых (без героя) со строкой в журнале; в понедельник — «возвращает»', () => {
    const s = M.newState(day(0));
    own(s, [5, 6], M.facCode(0)); s.gar[5] = C.FAC_NODE_GAR; s.gar[6] = 20; own(s, [3]); own(s, [4], M.facCode(1)); own(s, [30], M.facCode(3)); // 4 и 30 у других фракций — Лени некуда идти
    s.heroes[0].node = 3; s.ap[0] = 6; s.heroes[0].army = { t1: 400, t3: 0, t5: 0 };
    M.planWeek(s);
    assert.deepEqual(s.fac[0].pl, [P.FORT, 5], 'обелиск под героем недосягаем — Лень укрепляет Топь у угрозы');
    assert.equal(M.engage(s, 0, 5).win, true, 'Воитель взял Топь и стоит на ней');
    assert.deepEqual(s.fac[0].pl, [P.FORT, 7], 'Топь потеряна и под героем — план «укрепить Топь» не протухает на узле игрока, а переходит на оплот');
    assert.ok(s.log.some((l) => /меняет план: укрепляет/.test(l.t)));
    // уход героя через travel освобождает взятый узел — контратака включается немедленно со строкой в журнале
    const s2 = clone(s);
    assert.equal(M.travel(s2, 0, 3).stopped, 'arrived');
    assert.deepEqual(s2.fac[0].pl, [P.ATK, 5], 'герой ушёл с отбитого узла — контратака на Топь включена');
    assert.ok(s2.log.some((l) => l.d === s2.day && l.t === '«Лень» меняет план: контратака на «Топь»'));
    assert.equal(M.engage(s, 0, 6).win, true, 'Воитель взял святилище и ушёл из Топи');
    assert.deepEqual(s.fac[0].lost, [5, 6]);
    assert.deepEqual(s.fac[0].pl, [P.ATK, 5], 'контратака на Топь: взята на этой неделе, рядом с оплотом, без героя');
    assert.ok(s.log.some((l) => l.d === s.day && l.t === '«Лень» меняет план: контратака на «Топь»'), 'строка в журнале');
    s.fac[0].sh = [1, 1, 1, 1, 1, 1, 1]; s.pend.s[0] = 2; // тени к понедельнику; прогноз понедельника видит срывы сегодняшних суток
    const fc = M.planForecast(s, 0); assert.equal(fc.counter, 1); assert.equal(fc.from, 7); assert.equal(fc.out, 'pass');
    const ev = M.weekEnd(s).events.filter((e) => e.f === 0);
    assert.equal(ev.length, 1); assert.equal(ev[0].kind, 'take'); assert.equal(ev[0].node, 5);
    assert.ok(/возвращает «Топь»/.test(ev[0].text), ev[0].text);
});

test('прогноз: тени с понедельника (закрытые дни недели + срывы сегодня), отдых и лазарет их не копят; лазарет до понедельника — хода нет', () => {
    const s = M.newState(day(3)); // четверг: закрыты пн, вт, ср
    s.fac[0].sh = [5, 5, 5, 5, 1, 0.5, 1]; // окно 7 дней: первые четыре — прошлая неделя
    assert.equal(M.weekShadows(s, 0), 2.5);
    s.pend.s[0] = 1; s.pend.h[0] = 1; assert.equal(M.weekShadows(s, 0), 4);
    s.rest = [s.day]; assert.equal(M.weekShadows(s, 0), 2.5, 'объявленный отдых сегодня — срывы дня не считаются');
    delete s.rest; s.lz.on = 1; s.lz.left = 5; assert.equal(M.planForecast(s, 0).out, 'lazaret', 'лазарет идёт и в понедельник');
    s.lz.left = 4; assert.notEqual(M.planForecast(s, 0).out, 'lazaret', 'лазарет кончится до понедельника');
    const mon = M.newState(day(7)); mon.fac[0].sh = [9, 9, 9, 9, 9, 9, 9]; assert.equal(M.weekShadows(mon, 0), 0, 'понедельник: неделя началась');
    const out = M.planForecast(mon, 0); assert.equal(out.out, 'retreat'); assert.equal(out.back, -1, 'Лени отступать некуда — только оплот');
    mon.fac[0].truce = 1; mon.pend.s[0] = 1; const tr = M.planForecast(mon, 0);
    assert.equal(tr.truce, 1); assert.equal(tr.power, M.powerAt(mon, 0, 1, true), 'нарушенный обет — сила ×1,5'); assert.ok(tr.power > M.powerAt(mon, 0, 1, false));
});

// ---------- сейв и миграция ----------
test('миграция: сейв Э1 (образец модели коммита 66fd587, без pl/fx) грузится без сброса — планы появляются, остальное побайтно то же', () => {
    const raw = require('./fixtures/c3-e1-save.json');
    assert.equal(raw.v, 7); assert.ok(raw.fac.every((f) => !('pl' in f)) && !('fx' in raw), 'образец — сейв Э1');
    const calls = { save: 0, backup: 0 };
    const rt = R.create({ getFlag: () => true, dayKey: () => raw.day, sanitize: (r) => SG.sanitizeC3(r), save: () => { calls.save++; }, render() {}, toast() {}, backup: () => { calls.backup++; }, cardsBySphere: () => [1, 1, 1, 1] });
    assert.equal(rt.load(clone(raw)), true, 'загружен, а не сброшен');
    const st = rt.getState();
    assert.equal(calls.backup, 0, 'копия nd_c3_backup_v6 не нужна — сброса нет');
    st.fac.forEach((f, k) => { if (f.dead) assert.equal('pl' in f, false); else { assert.ok(Array.isArray(f.pl) && f.pl.length === 2, 'план у живой фракции ' + k); assert.equal(M.planBlock(st, k, f.pl[1]) === 'gone' && f.pl[0] !== P.HOLD, false); } });
    const strip = clone(st); strip.fac.forEach((f) => delete f.pl);
    assert.equal(JSON.stringify(strip), JSON.stringify(SG.sanitizeC3(clone(raw))), 'всё, кроме планов, то же: карта, казна, герои, тени, журнал');
    assert.deepEqual(st.fac.map((f) => f.pl), M.planWeek(clone(SG.sanitizeC3(clone(raw)))).fac.map((f) => f.pl), 'план — той же функцией, что в начале недели');
    // дальше игра идёт: раундтрип сейва стабилен, неделя закрывается, планы обновляются
    assert.equal(JSON.stringify(SG.sanitizeC3(clone(st))), JSON.stringify(st), 'раундтрип с планами байт-стабилен');
    const bytes0 = JSON.stringify(raw).length, bytes1 = JSON.stringify(st).length;
    console.log('[миграция] сейв Э1 ' + bytes0 + ' байт → с планами ' + bytes1 + ' (+' + (bytes1 - bytes0) + ')');
    assert.ok(bytes1 - bytes0 <= 80, 'прирост сейва ≈ 60 байт');
    const r = rt.dayEnd('2026-11-02'); // образец — пятница 30.10: закрываются выходные и понедельник
    assert.ok(r.days > 0 && r.weekly, 'понедельник прошёл');
    assert.ok(rt.weekPlans().length > 0, 'итоги планов для сводки недели');
});

test('санитайзер: pl и fx — ленивые поля, мусор зажимается, раундтрип байт-стабилен, старый сейв не обрастает полями', () => {
    const s = M.newState(day(0)); s.fx = [3, 9];
    assert.equal(JSON.stringify(SG.sanitizeC3(clone(s))), JSON.stringify(s));
    const old = clone(s); old.fac.forEach((f) => delete f.pl); delete old.fx;
    assert.equal(JSON.stringify(SG.sanitizeC3(clone(old))), JSON.stringify(old), 'без полей — без полей');
    const bad = clone(s); bad.fac[0].pl = [9, 99]; bad.fac[1].pl = 'x'; bad.fac[2].pl = [-3, -9]; bad.fx = [1, 1, 'a', 99, 2, 3, 4, 5, 6, 7, 8, 9];
    const o = SG.sanitizeC3(bad);
    assert.deepEqual(o.fac[0].pl, [3, 32]); assert.equal('pl' in o.fac[1], false); assert.deepEqual(o.fac[2].pl, [0, -1]);
    assert.deepEqual(o.fx, [1, 0, 32, 2, 3, 4, 5, 6], 'узлы без повторов, ≤ 8');
    M.ensurePlans(o); // несогласованный план пересчитывается той же функцией
    assert.deepEqual(o.fac[0].pl, M.choosePlan(o, 0)); assert.deepEqual(o.fac[2].pl, M.choosePlan(o, 2));
    const big = M.newState(day(0)); big.fx = [1, 2, 3, 4, 5, 6, 7, 9]; big.fac.forEach((f) => { f.pl = [0, 31]; });
    const d = JSON.stringify(big).length - JSON.stringify(old).length;
    assert.ok(d <= 80, 'полный прирост сейва ' + d + ' байт');
});

test('аудит Э2: weekEnd возвращает точный summary (kept / calm / idle / lazaret) и lastWk переживает перезагрузку', () => {
    const s = M.newState(day(0));
    s.fac[0].sh = [0, 0, 0, 0, 0, 0, 0]; s.fac[0].truce = 1; // обет соблюдён, отступать некуда (только оплот)
    s.fac[1].sh = [0, 0, 0, 0, 0, 0, 0]; // 0 теней без обета, отступать некуда
    s.fac[2].sh = [0, 0, 0, 0, 0, 0, 0.5]; // 0.5 тени (< FAC_MIN_SHADOW)
    s.fac[3].sh = [1, 0, 0, 0, 0, 0, 0]; // идёт по плану
    const w = M.weekEnd(s);
    assert.equal(w.summary[0].kind, 'kept');
    assert.equal(w.summary[1].kind, 'calm');
    assert.equal(w.summary[2].kind, 'idle');
    assert.equal(w.summary[3].kind, 'take');
    // сохранение и восстановление lastWk через env (переживает перезагрузку страницы в понедельник)
    let savedLw = null;
    const raw = clone(require('./fixtures/c3-e1-save.json'));
    const mkEnv = (dayStr) => ({
        getFlag: () => true, dayKey: () => dayStr, sanitize: (r) => SG.sanitizeC3(r), save() {}, render() {}, toast() {},
        cardsBySphere: () => [1, 1, 1, 1], saveLastWk: (lw) => { savedLw = clone(lw); }, loadLastWk: () => clone(savedLw),
        takeStash: () => clone(after),
    });
    const rt1 = R.create(mkEnv(raw.day));
    rt1.load(raw);
    rt1.dayEnd('2026-11-02');
    assert.ok(savedLw && Array.isArray(savedLw.summary), 'итоги понедельника сохранены');
    const after = clone(rt1.getState());
    const rt2 = R.create(mkEnv('2026-11-02'));
    rt2.boot();
    assert.deepEqual(rt2.weekSummary(), savedLw.summary, 'после перезагрузки в тот же понедельник summary восстановлен');
});
