// 3.14.2: Тесты фиксов ручного прогона (pin 198):
// 1) честное сравнение сил при равенстве округлённых чисел и ничьей («18 vs 18» / «17.6 vs 18.4»);
// 2) прогресс X/100 и источник зачёта в золотой фазе босса (Гнилоух) без молчаливого изменения условия;
// 3) альтернативный выбор подготовки Гранд-штурма Цитадели после 4/5 («Кольцо блокады» + «Подрыв стен») с сохранением риска финала.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh(day) {
    const s = M.newState(day || '2026-10-08');
    s.seen = '1'.repeat(s.seen.length);
    return s;
}

function makeFourOfFive(day) {
    const s = fresh(day || '2026-10-08');
    // Захватываем все 4 региональных оплота, оставляя Цитадель (32) враждебной → 4/5 (lairsLeft === 1)
    let own = s.own.split('');
    [7, 15, 23, 31].forEach((bId, fi) => {
        own[bId] = '1';
        s.gar[bId] = 0;
        s.fac[fi].dead = 1;
    });
    s.own = own.join('');
    return s;
}

// =========================================================================
// 1. Дефект #1: сравнение сил («18 против 18» и округлённые равны, фактические — нет)
// =========================================================================

test('Дефект #1: battleCompareMeta различает равные округлённые (17.6 vs 18.4), округлённую ничью (18.4 vs 17.6) и точную ничью (18 = 18)', () => {
    // Случай А: округлённые равны (18 и 18), но фактическая сила ниже обороны (17.6 < 18.4)
    const fracLow = M.battleCompareMeta({ atk: 18, def: 18, rawAtk: 17.6, rawDef: 18.4, win: false });
    assert.equal(fracLow.showFrac, true);
    assert.equal(fracLow.fracBelow, true);
    assert.equal(fracLow.atkLabel, '17.6');
    assert.equal(fracLow.defLabel, '18.4');
    assert.equal(fracLow.rawGap, 0.8);
    assert.equal(fracLow.isTie, true);
    assert.equal(fracLow.needAtk, 19);
    assert.equal(fracLow.deficit, 1);
    assert.equal(fracLow.lackPct, 6);

    // Случай Б: округлённые равны (18 и 18), фактическая сила чуть выше (18.4 > 17.6), но по целой формуле ничья (18 = 18 → поражение)
    const fracHigh = M.battleCompareMeta({ atk: 18, def: 18, rawAtk: 18.4, rawDef: 17.6, win: false });
    assert.equal(fracHigh.showFrac, true);
    assert.equal(fracHigh.fracBelow, false);
    assert.equal(fracHigh.atkLabel, '18.4');
    assert.equal(fracHigh.defLabel, '17.6');
    assert.equal(fracHigh.isTie, true);
    assert.equal(fracHigh.needAtk, 19);
    assert.equal(fracHigh.deficit, 1);

    // Случай В: точная ничья (18.0 vs 18.0) — десятичные не засоряют вывод, но явно указан порог ≥ 19 и +1
    const exactTie = M.battleCompareMeta({ atk: 18, def: 18, rawAtk: 18, rawDef: 18, win: false });
    assert.equal(exactTie.showFrac, false);
    assert.equal(exactTie.isTie, true);
    assert.equal(exactTie.atkLabel, '18');
    assert.equal(exactTie.defLabel, '18');
    assert.equal(exactTie.needAtk, 19);
    assert.equal(exactTie.deficit, 1);
    assert.equal(exactTie.lackPct, 6);

    // Случай Г: обычное поражение и победа
    const loss = M.battleCompareMeta({ atk: 16, def: 18, rawAtk: 16, rawDef: 18, win: false });
    assert.equal(loss.showFrac, false);
    assert.equal(loss.isTie, false);
    assert.equal(loss.deficit, 3);
    assert.equal(loss.needAtk, 19);

    const win = M.battleCompareMeta({ atk: 20, def: 18, rawAtk: 20, rawDef: 18, win: true });
    assert.equal(win.win, true);
    assert.equal(win.deficit, 0);
    assert.equal(win.showFrac, false);
});

test('Дефект #1: реальный штурм Сталелитейной шахты (узел 2, gar=18) с нецелой силой 17.6 vs 18.0 и точной ничьёй 18 vs 18', () => {
    const s = fresh();
    s.heroes[0].node = 1; // рядом со Сталелитейной шахтой (id=2, gar=18)
    s.ap[0] = 4;

    // Подбираем неделю, где стойка шахты не «Стена» (чтобы def=18), проверяем 17.6 vs 18.0 (baseAtk=16 × rush +10% = 17.6 → round 18)
    let foundWk = -1;
    for (let wk = 0; wk < 20; wk++) {
        s.wk = wk;
        if (M.nodeStance(s, 2) === 'onslaught') { foundWk = wk; break; }
    }
    assert.ok(foundWk >= 0, 'должна найтись неделя со стойкой Натиск на шахте');
    s.heroes[0].army = { t1: 8, t3: 0, t5: 0 }; // baseAtk = 16
    const fFrac = M.forecast(s, 0, 2, { kind: 'rush', p: 0.1 }); // 16 * 1.1 = 17.6 → round 18 vs 18
    assert.equal(fFrac.atk, 18);
    assert.equal(fFrac.def, 18);
    assert.equal(fFrac.rawAtk, 17.6);
    assert.equal(fFrac.rawDef, 18);
    assert.equal(fFrac.win, false);
    const metaFrac = M.battleCompareMeta(fFrac);
    assert.equal(metaFrac.showFrac, true);
    assert.equal(metaFrac.fracBelow, true);
    assert.equal(metaFrac.atkLabel, '17.6');
    assert.equal(metaFrac.defLabel, '18.0');
    assert.equal(metaFrac.rawGap, 0.4);

    // Реальный engage передаёт rawAtk/rawDef в результат боя, формула победы не сломана
    const eng = M.engage(s, 0, 2, { kind: 'rush', p: 0.1 });
    assert.equal(eng.ok, true);
    assert.equal(eng.win, false);
    assert.equal(eng.rawAtk, 17.6);
    assert.equal(eng.rawDef, 18);
    assert.equal(M.battleCompareMeta(eng).atkLabel, '17.6');

    // Точная ничья 18.0 vs 18.0 (baseAtk=20 × Засада 0.90 = 18.0)
    let ambWk = -1;
    for (let wk = 0; wk < 30; wk++) {
        s.wk = wk;
        if (M.nodeStance(s, 2) === 'ambush') { ambWk = wk; break; }
    }
    assert.ok(ambWk >= 0);
    s.heroes[0].army = { t1: 10, t3: 0, t5: 0 }; // baseAtk = 20
    const fTie = M.forecast(s, 0, 2, null);
    assert.equal(fTie.atk, 18);
    assert.equal(fTie.def, 18);
    assert.equal(fTie.rawAtk, 18);
    assert.equal(fTie.rawDef, 18);
    assert.equal(fTie.win, false);
    const metaTie = M.battleCompareMeta(fTie);
    assert.equal(metaTie.showFrac, false);
    assert.equal(metaTie.isTie, true);
    assert.equal(metaTie.needAtk, 19);
    assert.equal(metaTie.deficit, 1);
});

// =========================================================================
// 2. Дефект #2: Гнилоух «Заработать 100 💰» — прогресс X/100 и источник зачёта
// =========================================================================

test('Дефект #2: bossPhaseProgress показывает X/100 и объяснение источника для золотой фазы Гнилоуха без изменения условия зачёта', () => {
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const bossSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'bosses-data.js'), 'utf8');
    const m = appSrc.match(/function bossTodayStats\(\)[\s\S]*?function bossProgressTick\(/);
    assert.ok(m, 'bossTodayStats..bossPhaseProgress должны присутствовать в js/app.js');
    const snippet = m[0].replace(/function bossProgressTick\($/, '');

    const ctx = {
        window: {},
        HERO: { dailyCompletions: 2, gold: 500 },
        dailyQuests: { day: '2026-10-08', quests: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }], done: { q1: true }, progress: { gold: 0 } },
        getMSKDayKey: () => '2026-10-08',
        dailyGoldGoal: () => 50
    };
    vm.createContext(ctx);
    vm.runInContext(bossSrc, ctx);
    vm.runInContext(snippet, ctx);

    const bosses = ctx.BOSSES;
    const gnilouh = bosses.find((b) => b.name && b.name.includes('Гнилоух')) || bosses[0];
    const goldPhase = gnilouh.phases.find((p) => p.type === 'gold');
    assert.ok(goldPhase, 'у Гнилоуха есть золотая фаза');

    // Рост казны HERO.gold / казны Королевства НЕ закрывает фазу — считается именно dailyQuests.progress.gold
    const st0 = ctx.bossTodayStats();
    assert.equal(ctx.bossPhaseCheck(goldPhase, st0, 1), false);
    const p0 = ctx.bossPhaseProgress(goldPhase, st0, 1);
    assert.equal(p0.type, 'gold');
    assert.equal(p0.cur, 0);
    assert.equal(p0.target, 100);
    assert.equal(p0.text, '0/100 💰');
    assert.match(p0.hint, /номинальные награды/i);
    assert.match(p0.hint, /Доход городов и боевая добыча/i);

    // Номинальные награды за дела дня (35 → 35/100, затем 100 → закрывает фазу)
    ctx.dailyQuests.progress.gold = 35;
    const st35 = ctx.bossTodayStats();
    assert.equal(ctx.bossPhaseCheck(goldPhase, st35, 1), false);
    assert.equal(ctx.bossPhaseProgress(goldPhase, st35, 1).text, '35/100 💰');

    ctx.dailyQuests.progress.gold = 100;
    const st100 = ctx.bossTodayStats();
    assert.equal(ctx.bossPhaseCheck(goldPhase, st100, 1), true);
    assert.equal(ctx.bossPhaseProgress(goldPhase, st100, 1).text, '100/100 💰');
});

// =========================================================================
// 3. Темп после 4/5: «Кольцо блокады» + «Подрыв стен Цитадели» + риск финала
// =========================================================================

test('4/5 Подготовка Цитадели: заблокирована до 4/5 (0 B в сейве), открывается на 4/5, требует ≥2 героев на разных подступах и реальные ОД/ресурсы', () => {
    const sEarly = fresh();
    assert.equal(M.citadelReady(sEarly), false);
    assert.equal(sEarly.cb, undefined);
    assert.equal(M.sealCitadelApproach(sEarly, 0).reason, 'locked');
    assert.equal(M.citadelBlast(sEarly, 0).reason, 'locked');
    assert.equal(G.sanitizeC3(sEarly).cb, undefined, 'до 4/5 поле cb отсутствует (0 B)');

    const s = makeFourOfFive();
    assert.equal(M.citadelReady(s), true);
    assert.equal(s.gar[D.LAIR], 2600);

    // 1 герой на подступе 7 — кольца ещё нет
    s.heroes[0].node = 7;
    s.ap[0] = 3; s.res.st = 10; s.res.kn = 10; s.res.wl = 10; s.res['in'] = 10; s.res.g = 120;
    assert.equal(M.sealCitadelApproach(s, 0).reason, 'ring');

    // Второй герой на ТОМ ЖЕ подступе 7 — всё ещё 1 сектор, кольца нет!
    s.heroes[1].node = 7;
    assert.equal(M.citadelPrepInfo(s).ringSectors, 1);
    assert.equal(M.sealCitadelApproach(s, 0).reason, 'ring');

    // Второй герой на ДРУГОМ подступе 15 → кольцо собрано (2/4)!
    s.heroes[1].node = 15;
    s.ap[1] = 2;
    assert.equal(M.citadelPrepInfo(s).ringReady, true);

    const ap0Before = s.ap[0], stBefore = s.res.st;
    const r1 = M.sealCitadelApproach(s, 0);
    assert.equal(r1.ok, true);
    assert.equal(r1.sealed, 1);
    assert.equal(s.ap[0], ap0Before - 1, 'тратит 1 ОД (инвариант C4)');
    assert.equal(s.res.st, stBefore - 3, 'тратит 3 стали сектора Тело');
    assert.equal(s.gar[D.LAIR], Math.round(2600 * 0.86));
    assert.equal(M.sealCitadelApproach(s, 0).reason, 'already', 'повторно тот же подступ перекрыть нельзя');

    // Второй и третий подступы перекрываются героями 1 (15) и 2 (23)
    const r2 = M.sealCitadelApproach(s, 1);
    assert.equal(r2.ok, true);
    assert.equal(r2.sealed, 2);

    s.heroes[2].node = 23; s.ap[2] = 2;
    const r3 = M.sealCitadelApproach(s, 2);
    assert.equal(r3.ok, true);
    assert.equal(r3.sealed, 3);

    // 4-й подступ уже упирается в потолок 3/3
    s.heroes[3].node = 31; s.ap[3] = 2;
    assert.equal(M.sealCitadelApproach(s, 3).reason, 'max');

    // Подрыв стен требует активной осады Цитадели
    assert.equal(M.citadelBlast(s, 0).reason, 'nosiege');
    assert.equal(M.startSiege(s, 0, D.LAIR, 'tower').ok, true);
    const garBeforeBlast = s.gar[D.LAIR], gBefore = s.res.g;
    const rb = M.citadelBlast(s, 0);
    assert.equal(rb.ok, true);
    assert.equal(s.res.g, gBefore - 40);
    assert.equal(M.heroSupply(s, 0), 2, 'подрыв тратит 1 припас обоза героя');
    assert.ok(s.gar[D.LAIR] < garBeforeBlast && s.gar[D.LAIR] >= Math.round(2600 * 0.35), 'гарнизон снижен с уважением к полу 35%');
    assert.equal(M.citadelBlast(s, 0).reason, 'already');

    // sanitizeC3 корректно сохраняет и клампит s.cb
    const clean = G.sanitizeC3(s);
    assert.equal(clean.cb, s.cb);
    const dirty = Object.assign({}, s, { cb: 999 });
    assert.equal(G.sanitizeC3(dirty).cb, 31);
    const zero = Object.assign({}, s, { cb: 0 });
    assert.equal(G.sanitizeC3(zero).cb, undefined);
});

test('4/5 Бой за Цитадель: блокада и подрыв меняют рельеф/мораль, сохраняют ручную расстановку и запускают ответные меры Владыки (Ф1 +12%, Ф2 +10%)', () => {
    const s = makeFourOfFive();
    s.heroes[0].node = 7; s.heroes[1].node = 15; s.heroes[2].node = 23;
    s.ap = [5, 5, 5, 0];
    s.res = { g: 200, st: 20, kn: 20, wl: 20, in: 20 };
    s.heroes[0].army = { t1: 20, t3: 8, t4: 4, t5: 4 };
    s.heroes[1].army = { t1: 10, t3: 4, t5: 2 };
    s.heroes[2].army = { t1: 10, t3: 4, t5: 2 };

    // Сравниваем мораль врага до и после полной подготовки (3/3 блокада + подрыв)
    const btBase = B.createBattle(s, 0, D.LAIR, null, []);
    const baseEnemyMorale = btBase.eRegs.map((r) => r.morale);

    assert.equal(M.sealCitadelApproach(s, 0).ok, true);
    assert.equal(M.sealCitadelApproach(s, 1).ok, true);
    assert.equal(M.sealCitadelApproach(s, 2).ok, true);
    assert.equal(M.startSiege(s, 0, D.LAIR, 'tower').ok, true);
    assert.equal(M.citadelBlast(s, 0).ok, true);

    const btPrep = B.createBattle(s, 0, D.LAIR, null, []);
    assert.equal(btPrep.isCitadel, true);
    assert.ok(btPrep.citadelPrep && btPrep.citadelPrep.sealed === 3 && btPrep.citadelPrep.blasted === true);
    assert.equal(btPrep.terrains[1], 'breach', 'подрыв пробивает центральные стены даже с осадной башней');
    assert.ok(btPrep.terrains[0] !== 'walls' && btPrep.terrains[0] !== 'woods', 'блокада ≥2 очищает левый фланг');
    assert.ok(btPrep.terrains[2] !== 'walls' && btPrep.terrains[2] !== 'woods', 'блокада ≥2 очищает правый фланг');
    assert.ok(btPrep.eRegs[0].morale <= baseEnemyMorale[0] - 10, 'полная блокада роняет стартовый дух врага');

    // Смена тактики на расстановке не стирает дебафф блокады
    const morBeforeTac = btPrep.eRegs[0].morale;
    B.setTactic(btPrep, { kind: 'rush', p: 0.1 }, s);
    assert.equal(btPrep.eRegs[0].morale, morBeforeTac);

    // Ответные меры Владыки срабатывают в Фазе 1 (+12% вылазка) и Фазе 2 (+10% контрудар)
    B.startBattle(btPrep);
    const p1 = B.stepPhase(btPrep, 'charge');
    assert.ok(p1.log.some((l) => l.includes('Вылазка Цитадели')), 'в Ф1 должна сработать вылазка на полную блокаду');
    if (!p1.done) {
        const p2 = B.stepPhase(btPrep, 'breakthrough');
        assert.ok(p2.log.some((l) => l.includes('Контрудар из пролома')), 'в Ф2 должен сработать контрудар на подрыв стен');
    }

    // Сохранение риска финала: слабый герой (сила ~180) даже после полной подготовки проигрывает штурм Цитадели
    const sWeak = JSON.parse(JSON.stringify(s));
    sWeak.heroes[0].army = { t1: 15, t3: 4, t5: 1 }; // ~234 силы против ~1170 гарнизона
    sWeak.heroes[1].army = { t1: 5, t3: 0, t5: 0 };
    sWeak.heroes[2].army = { t1: 5, t3: 0, t5: 0 };
    const btWeak = B.createBattle(sWeak, 0, D.LAIR, null, []);
    B.startBattle(btWeak);
    for (let i = 0; i < 3 && btWeak.phase <= 3; i++) {
        B.stepPhase(btWeak, i === 0 ? 'charge' : (i === 1 ? 'breakthrough' : 'allout'));
    }
    assert.equal(btWeak.outcome.win, false, 'подготовка не делает финал автопобедой для слабой армии');
});

// =========================================================================
// 4. Дополнение к прогону pin 198: оборона Цитадели, цена клика vs маршрута, итог дня
// =========================================================================

test('Уточнение #1: citadelDefenseInfo динамически считает базу, текущую оборону, причины, пороги и эффект оплотов без хардкода', () => {
    const s = fresh();
    const d0 = M.citadelDefenseInfo(s);
    assert.equal(d0.baseGar, D.NODES[D.LAIR].gar);
    assert.equal(d0.gar, D.NODES[D.LAIR].gar);
    assert.equal(d0.currentDef, M.nodeDefense(s, D.LAIR));
    assert.equal(d0.bastionsLeft, 4);
    assert.equal(d0.passiveFloor, Math.round(D.NODES[D.LAIR].gar * D.C.WEAKEN_GAR_FLOOR));
    assert.equal(d0.prepFloor, Math.round(D.NODES[D.LAIR].gar * 0.35));
    assert.equal(d0.atPassiveFloor, false);
    assert.ok(d0.reasons.some((r) => /без ослабления/i.test(r)));

    // После 4 оплотов ранг-апы/цели перенаправляются в Цитадель до пассивного пола 50% (1300) + тени влияют через lairMult
    const s4 = makeFourOfFive();
    for (let i = 0; i < 20; i++) M.weakenLairOnRankUp(s4, 'body');
    assert.equal(s4.gar[D.LAIR], d0.passiveFloor);
    s4.fac[0].sh = [2, 2, 0, 0, 0, 0, 0];
    const d4 = M.citadelDefenseInfo(s4);
    assert.equal(d4.gar, d0.passiveFloor);
    assert.equal(d4.garDropPct, 50);
    assert.equal(d4.atPassiveFloor, true);
    assert.equal(d4.atPrepFloor, false);
    assert.equal(d4.bastionsLeft, 0);
    assert.equal(d4.currentDef, M.nodeDefense(s4, D.LAIR));
    assert.ok(d4.currentDef > d4.gar, 'тени увеличивают текущую оборону Цитадели сверх гарнизона');
    assert.ok(d4.reasons.some((r) => /тени ×/.test(r)));
    assert.ok(d4.reasons.some((r) => /4\/4 оплотов/.test(r)));

    // Карта 2 с биомом iron_bastion и циклом 1: база и множители читаются динамически
    const s2 = M.newState('2026-10-08', null, { cyc: 1, mp: 2, bio: 'iron_bastion', pact: 'frost' });
    const d2 = M.citadelDefenseInfo(s2);
    assert.equal(d2.baseGar, Math.round(D.NODES[D.LAIR].gar * 1.15));
    assert.equal(d2.currentDef, M.nodeDefense(s2, D.LAIR));
    assert.ok(d2.cycMult > 1 && d2.pactMult > 1);
});

test('Уточнение #2: travelPreview точно совпадает с реально списанными ОД и конечным узлом travel (соседний, дальний, граница боя, нехватка ОД)', () => {
    // А) Соседний свободный узел (0 → 1, стоимость 1 ОД)
    const s1 = fresh();
    s1.ap[0] = 3;
    const pAdj = M.travelPreview(s1, 0, 1);
    assert.deepEqual(pAdj.clickSteps, [1]);
    assert.equal(pAdj.clickCost, 1);
    assert.equal(pAdj.cost, 1);
    assert.equal(pAdj.partial, false);
    assert.equal(pAdj.canMove, true);
    const ap1 = s1.ap[0];
    M.travel(s1, 0, 1);
    assert.equal(ap1 - s1.ap[0], pAdj.clickCost, 'списанные ОД совпадают с clickCost');
    assert.equal(s1.heroes[0].node, pAdj.clickDest);

    // Б) Дальний узел (0 → 12, маршрут 4 ОД, но у героя только 1 ОД → клик делает ровно 1 шаг за 1 ОД)
    const s2 = fresh();
    s2.own = s2.own.slice(0, 4) + '1' + s2.own.slice(5, 12) + '1' + s2.own.slice(13);
    s2.gar[4] = 0; s2.gar[12] = 0;
    s2.ap[0] = 1;
    const pFar = M.travelPreview(s2, 0, 12);
    assert.ok(pFar.cost > 1, 'весь маршрут длиннее 1 ОД');
    assert.equal(pFar.partial, true);
    assert.equal(pFar.clickCost, 1);
    assert.deepEqual(pFar.clickSteps, [1]);
    assert.equal(pFar.clickDest, 1);
    const ap2 = s2.ap[0];
    M.travel(s2, 0, 12);
    assert.equal(ap2 - s2.ap[0], pFar.clickCost);
    assert.equal(s2.heroes[0].node, pFar.clickDest);

    // В) Путь до границы боя (0 → вражеский 7 через свободный 4: шаги [1,3,4]=3 ОД, всего со штурмом 4 ОД)
    const s3 = fresh();
    s3.own = s3.own.slice(0, 4) + '1' + s3.own.slice(5); s3.gar[4] = 0;
    s3.ap[0] = 2;
    const pBorPart = M.travelPreview(s3, 0, 7);
    assert.equal(pBorPart.battleNode, 7);
    assert.equal(pBorPart.cost, 3);
    assert.equal(pBorPart.total, 4);
    assert.equal(pBorPart.routeDest, 4);
    assert.equal(pBorPart.clickCost, 2);
    assert.equal(pBorPart.clickDest, 3);
    assert.equal(pBorPart.partial, true);
    M.travel(s3, 0, 7);
    assert.equal(s3.ap[0], 0);
    assert.equal(s3.heroes[0].node, 3);

    // С достаточными ОД доходит ровно до границы (узел 4), не заходя во враждебный 7
    s3.ap[0] = 4;
    const pBorFull = M.travelPreview(s3, 0, 7);
    assert.equal(pBorFull.clickCost, 1);
    assert.equal(pBorFull.clickDest, 4);
    assert.equal(pBorFull.partial, false);
    M.travel(s3, 0, 7);
    assert.equal(s3.ap[0], 3);
    assert.equal(s3.heroes[0].node, 4);

    // Г) Нехватка ОД на первый шаг: Топь (5) стоит 2 ОД, у героя на узле 3 только 1 ОД → canMove=false, travel не двигает
    const s4 = fresh();
    s4.heroes[0].node = 3;
    s4.ap[0] = 1;
    const pSwamp = M.travelPreview(s4, 0, 5);
    assert.equal(pSwamp.firstId, 5);
    assert.equal(pSwamp.firstCost, 2);
    assert.equal(pSwamp.canMove, false);
    assert.equal(pSwamp.clickCost, 0);
    const trSwamp = M.travel(s4, 0, 5);
    assert.equal(trSwamp.stopped, 'ap');
    assert.equal(s4.ap[0], 1);
    assert.equal(s4.heroes[0].node, 3);
});

