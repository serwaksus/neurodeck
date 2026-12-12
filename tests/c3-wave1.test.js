// Волна 1 (3.15 «Цена власти»): Асимметрия 4 регионов, Биомы 2.0, Автобой 2.0 и Данжн Мастер 3.0.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');
const NDAI = require('../js/ai-oracle.js');
const proxy = require('../service/nd-ai-proxy/server.cjs');
const LORE = require('../config/c3-dm-lore.v1.json');

function fresh(opts) { return M.newState('2026-10-12', null, opts); }

test('Волна 1.1: Асимметрия 4 регионов (Тело/Разум/Дух/Связи) + канон gar=18 Библиотеки-копи', () => {
    const s = fresh();
    assert.equal(D.NODES[10].gar, 18, 'канон Плена Мудреца на Библиотеке-копи (10) сохранён');

    // Тело: взятие Заставы (4) даёт полевую муштру (+2 XP) и 🎯 Стрелы
    s.heroes[0].node = 3; s.ap[0] = 3; s.heroes[0].army = { t1: 45 };
    const r4 = M.engage(s, 0, 4, null);
    assert.equal(r4.win, true);
    assert.ok(M.unitXp(s, 0, 't1') >= 2, 'Застава Тела даёт +2 XP полкам');
    assert.ok(M.heroSupplies(s, 0).includes('bolts'), 'Застава Тела выдаёт Стрелы');

    // Разум: Обелиск (11) после ответа осушает Топь (13) с 2 ОД до 1 ОД; Святилище (14) бесплатно разведывает Оплот (15)
    assert.equal(M.nodeCost(s, 13, 1), 2);
    s.ob[1] = 2;
    assert.equal(M.nodeCost(s, 13, 1), 1, 'Обелиск Разума осушил Топь 13 до 1 ОД');
    s.heroes[1].node = 13; s.ap[1] = 3; s.heroes[1].army = { t1: 40 };
    const r14 = M.engage(s, 1, 14, null);
    assert.equal(r14.win, true);
    assert.equal(M.isScouted(s, 15), true, 'Святилище Разума бесплатно разведало Оплот 15');

    // Дух: владение Заставой (20) даёт +15 обороны региону Духа; Святилище (22) ослабляет Уныние на −10%
    s.own = s.own.slice(0, 1) + '1' + s.own.slice(2); // доля карты ≥ 20%, вне rubber-зоны
    const defBefore = M.nodeDefense(s, 16);
    const powBefore = M.powerAt(s, 2, 2, false, 0);
    s.own = s.own.slice(0, 20) + '1' + s.own.slice(21);
    assert.equal(M.nodeDefense(s, 16), defBefore + 15, 'Застава Духа укрепляет регион на +15');
    s.own = s.own.slice(0, 22) + '1' + s.own.slice(23);
    assert.ok(M.powerAt(s, 2, 2, false, 0) < powBefore, 'Святилище Духа сдерживает Уныние −10%');

    // Связи: Застава (28) даёт +1 🤝 и скидку −15 💰 на торговые пути Связей
    const costBase = M.tradeOpenCost(s, '3-0');
    s.heroes[3].node = 27; s.ap[3] = 3; s.heroes[3].army = { t1: 45 };
    const in0 = s.res['in'];
    const r28 = M.engage(s, 3, 28, null);
    assert.equal(r28.win, true);
    assert.equal(s.res['in'], in0 + 1);
    assert.equal(M.tradeOpenCost(s, '3-0'), costBase - 15, 'Застава Связей снижает цену пути Связей на −15 💰');
});

test('Волна 1.1: Биомы 2.0 (Ледяные форты frost_march, блокада торговли shattered, стены застав iron_bastion)', () => {
    const m1 = fresh();
    // frost_march: 2 Ледяных форта (12, 28) +30% гарнизон и добыча ×3 (+6 ресурса)
    const fm = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    assert.equal(fm.gar[12], Math.round(m1.gar[12] * 1.3));
    fm.heroes[1].node = 11; fm.ap[1] = 3; fm.heroes[1].army = { t1: 60 };
    const kn0 = fm.res.kn;
    const wFm = M.engage(fm, 1, 12, null);
    assert.equal(wFm.win, true);
    assert.equal(fm.res.kn, kn0 + 6, 'Ледяной форт даёт +6 ресурса сферы');

    // shattered: при ≥2 живых Немезидах открытие новых торговых путей заблокировано
    const sh = fresh({ mp: 3, cyc: 2, bio: 'shattered' });
    sh.res.g = 200;
    for (const id of [0, 1, 3, 4, 12, 11, 9, 8]) sh.own = sh.own.slice(0, id) + '1' + sh.own.slice(id + 1);
    assert.equal(M.openTradeRoute(sh, '0-1').reason, 'nemesis', '2 Немезиды блокируют открытие торговли');
    delete sh.nem['7'];
    assert.equal(M.openTradeRoute(sh, '0-1').ok, true, 'после убийства одной Немезиды тракт открывается');

    // iron_bastion: шахты −20% гарнизон, пограничные заставы (4,12,20,28) имеют стены и доступны для осады
    const ib = fresh({ mp: 4, cyc: 3, bio: 'iron_bastion' });
    assert.equal(ib.gar[2], Math.round(m1.gar[2] * 0.8), 'шахты в Осадном рубеже ослаблены на −20%');
    ib.heroes[0].node = 3; ib.ap[0] = 2;
    assert.equal(M.canSiege(ib, 0, 4), true, 'пограничная застава 4 доступна для осады в iron_bastion');
    const btIb = B.createBattle(ib, 0, 4, null, []);
    assert.equal(btIb.terrains[1], 'walls', 'в ручном бою пограничная застава имеет стены');
});

test('Волна 1.2: Автобой 2.0 (кап тактик, симметрия Хитрости, trade-offs и точный сухой прогноз потерь)', () => {
    const s = fresh();
    s.heroes[0].node = 3; s.ap[0] = 5; s.heroes[0].army = { t1: 15, t5: 1 };
    const bRush = M.battleParams(s, 0, 4, { kind: 'rush', p: 0.40 });
    const bCun = M.battleParams(s, 0, 4, { kind: 'cunning', p: 0.40 });
    assert.ok(bRush.effP <= D.C.TACTIC_COUNTER_CAP, 'effP ограничен потолком TACTIC_COUNTER_CAP');
    assert.ok(bCun.effP <= D.C.TACTIC_COUNTER_CAP);

    // Симметрия ratio: при одинаковом effP Натиск (atk*(1+effP)) и Хитрость (def/(1+effP)) равны по силе
    const sSym = fresh(); sSym.heroes[0].node = 3; sSym.heroes[0].army = { t1: 50 };
    // Находим неделю со стойкой onslaught (ни rush, ни cunning не контрят её → одинаковый effP = 0.25)
    for (let w = 0; w < 40; w++) { sSym.wk = w; if (M.nodeStance(sSym, 4) === 'onslaught') break; }
    const fR = M.forecast(sSym, 0, 4, { kind: 'rush', p: 0.25 });
    const fC = M.forecast(sSym, 0, 4, { kind: 'cunning', p: 0.25 });
    assert.ok(Math.abs(fR.ratio - fC.ratio) < 0.05, 'симметрия Натиска и Хитрости: ' + fR.ratio + ' vs ' + fC.ratio);
    assert.ok(fR.attritionPct > fC.attritionPct, 'Натиск несёт +15% риск потерь');

    // Строй поднимает порог гибели одиночной элиты 25%→38% ценой −20% золотой добычи
    const fForm = M.forecast(s, 0, 4, { kind: 'formation', p: 0.2 });
    assert.equal(fForm.soloThr, D.C.FORM_SOLO_THR);
    assert.equal(fForm.lootMult, D.C.FORM_LOOT_MULT);
    assert.ok(fForm.previewLosses && typeof fForm.previewLosses.t1 === 'number', 'сухой прогноз потерь по тирам');

    // Точное совпадение сухого прогноза forecast() и реальных потерь engage()
    const sMatch = fresh();
    sMatch.heroes[0].node = 3; sMatch.ap[0] = 3; sMatch.heroes[0].army = { t1: 35, t3: 2 };
    const prev = M.forecast(sMatch, 0, 4, { kind: 'formation', p: 0.2 });
    const eng = M.engage(sMatch, 0, 4, { kind: 'formation', p: 0.2 });
    assert.deepEqual(eng.losses, prev.previewLosses, 'сухой прогноз потерь 1-в-1 совпадает с engage()');
    assert.equal(eng.loot.g, Math.round(D.LOOT.camp.g * D.C.FORM_LOOT_MULT), 'Строй режет золото добычи на −20%');
});

test('Волна 1.3: Данжн Мастер 3.0 — доверие (+2 Соратник / −2 Раскол + Ультиматум), Доктрина Королевства, dm_reply trustDelta и sanitizeC3', () => {
    const s = fresh();
    // 1. Воитель +2 (Соратник): +5% силы и 2 манёвра в Фазе 2 Total War
    const baseA = M.battleParams(s, 0, 2, null).atk;
    M.adjustHeroTrust(s, { 0: 2 });
    assert.equal(M.heroTrustState(s, 0), 'ally');
    assert.ok(M.battleParams(s, 0, 2, null).atk >= Math.round(baseA * 1.05));
    const btW = B.createBattle(s, 0, 2, null, []);
    assert.equal(btW.maneuverLeft, 2, 'Соратник Воитель даёт 2 манёвра в Фазе 2');

    // 2. Мудрец +2 (Соратник): разведка 5 💰 и мгновенный таран; −2 (Раскол): скрытый прогноз
    M.adjustHeroTrust(s, { 1: 2 });
    assert.equal(M.scoutCost(s), 5);
    s.heroes[1].node = 13; s.ap[1] = 2;
    assert.equal(M.startSiege(s, 1, 15, 'ram').siege.ram, 1, 'Соратник Мудрец собирает осадную машину мгновенно');
    M.adjustHeroTrust(s, { 1: -4 }); // 2 → -2 (Раскол + Ультиматум!)
    assert.equal(M.heroTrustState(s, 1), 'rift');
    assert.equal(M.heroUltimatum(s).h, 1, 'при падении до −2 запускается 3-дневный Ультиматум героя');
    assert.equal(M.forecast(s, 1, 10, null).maskedPreview, true);
    // Дело Разума снимает Ультиматум и возвращает +1 доверия
    const deedU = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'B' });
    assert.equal(deedU.ultimatumDone, true);
    assert.equal(M.heroUltimatum(s), null);
    assert.equal(M.heroTrust(s, 1), -1);

    // 3. Подвижник −2 (Раскол): блокирует указ «Осадное положение» в Духе; +2 (Соратник): иммунитет к бегству в Ф1–2
    s.own = s.own.slice(0, 18) + '1' + s.own.slice(19);
    M.adjustHeroTrust(s, { 2: -2 });
    assert.equal(M.setEdict(s, 2, 'guard').reason, 'rift');
    M.adjustHeroTrust(s, { 2: 4 });
    const btSp = B.createBattle(s, 2, 18, null, []);
    assert.equal(btSp.spiritAlly, true);

    // 4. Посол −2: +15% жалование; +2: −20% дипломатия и 2-й слот в неделю
    s.heroes[3].army = { t1: 10, t5: 2 };
    const upk0 = M.armyUpkeep(s);
    M.adjustHeroTrust(s, { 3: -2 });
    assert.ok(M.armyUpkeep(s) > upk0, 'Раскол Посла повышает жалование');
    M.adjustHeroTrust(s, { 3: 4 }); // +2
    s.res.g = 200; s.res['in'] = 10;
    assert.equal(M.diploSabotage(s, 0).ok, true);
    assert.equal(M.diploProvoke(s, 0).ok, true, 'Соратник Посол открывает 2-е дип. действие за неделю');

    // 5. Доктрина Королевства (Акт II, необратима на карту)
    assert.equal(M.canAdoptDoctrine(s), false);
    M.bumpStance(s, 'iron'); M.bumpStance(s, 'iron');
    assert.equal(M.canAdoptDoctrine(s), true);
    assert.equal(M.adoptDoctrine(s, 'iron').ok, true);
    assert.equal(M.adoptDoctrine(s, 'vow').reason, 'chosen', 'доктрина необратима на карту');
    const docClean = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.equal(docClean.doc, 'iron');
    assert.deepEqual(docClean.dtr, s.dtr);
    assert.equal(docClean.dp2, 1, '2-й слот дипломатии Посла переживает sanitizeC3');
    assert.deepEqual(docClean.dst, s.dst);
    assert.ok(Buffer.byteLength(JSON.stringify(docClean), 'utf8') <= 4096, 'сейв с DM 3.0 ≤ 4096 Б');

    // 6. Proxy dm_reply санитизирует trustDelta (макс 2 героя, [-1..+1], без пленного)
    const repClean = proxy.sanitizeRoleOutput('dm_reply', {
        voices: [{ h: 0, text: 'Идём!' }],
        trustDelta: { '0': 5, '1': 1, '2': -3, '3': 1 },
        memoryLine: 'Слово сказано.'
    }, '', { captiveHero: 1 });
    assert.deepEqual(repClean.trustDelta, { '0': 1, '2': -1 }, 'trustDelta клампит к ±1, исключает пленного и ограничивает 2 героями');
});

test('Волна 1.4 (регресс): сосуществование черт героев (s.tr) и доверия DM (s.dtr), Раскол Воителя в подкреплениях и подкоп Теневого Двора', () => {
    const s = fresh();
    // 1. Черты героя (s.tr) и доверие DM (s.dtr) не перезаписывают друг друга
    M.awardTrait(s, 0, 'guardian');
    M.adjustHeroTrust(s, { 0: 2, 1: -2 });
    assert.deepEqual(M.heroTraits(s, 0), ['guardian']);
    assert.equal(M.heroTrust(s, 0), 2);
    assert.equal(M.heroTrust(s, 1), -2);
    // Серия 7 дней (WEAKEN_STREAK) на dayEnd выдаёт черту unbroken и не ломает dtr
    s.stk[0] = D.C.WEAKEN_STREAK - 1; s.apDay[0] = 1;
    M.dayEnd(s, '2026-10-13');
    assert.ok(M.heroTraits(s, 0).includes('unbroken'), 'черта unbroken добавлена в s.tr');
    assert.equal(M.heroTrust(s, 0), 2, 'доверие s.dtr не повреждено после dayEnd');
    const clean = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.deepEqual(M.heroTraits(clean, 0), ['guardian', 'unbroken']);
    assert.deepEqual(clean.dtr, [2, -2, 0, 0]);
    // Перенос на новую карту ослабляет dtr на 1 к 0 и не ломается от s.tr
    clean.done = true;
    const next = M.newMap(clean);
    assert.deepEqual(next.dtr, [1, -1, 0, 0]);
    // Миграция легаси-сейва с числовым src.tr → out.dtr
    const legacyNum = JSON.parse(JSON.stringify(fresh()));
    legacyNum.tr = [2, 0, -2, 1];
    const mig = G.sanitizeC3(legacyNum);
    assert.deepEqual(mig.dtr, [2, 0, -2, 1]);
    assert.equal(mig.tr, undefined);

    // 2. Раскол Воителя (≤ −2): отказывается приходить подкреплением на чужие штурмы (кроме Цитадели)
    const sr = fresh();
    sr.heroes[0].node = 4; sr.heroes[1].node = 11; // оба рядом с узлом 12
    assert.equal(M.alliedReinforcements(sr, 1, 12).length, 1, 'при доверии 0 Воитель приходит подкреплением');
    M.adjustHeroTrust(sr, { 0: -2 });
    assert.equal(M.alliedReinforcements(sr, 1, 12).length, 0, 'при Расколе −2 Воитель отказывается от подкрепления');
    sr.heroes[0].node = 7; sr.heroes[1].node = 15; // оба у Цитадели 32
    assert.equal(M.alliedReinforcements(sr, 1, D.LAIR).length, 1, 'на штурм Цитадели Воитель приходит даже при Расколе');

    // 3. Доктрина «Теневой Двор» (guile) усиливает подкоп (sap) на +25% (−31% vs −25% центру врага)
    const sg0 = fresh(), sg1 = fresh();
    sg0.heroes[1].node = 13; sg0.bs = { '15': { h: 1, d: 2, ram: 1, eq: 'sap' } };
    sg1.heroes[1].node = 13; sg1.bs = { '15': { h: 1, d: 2, ram: 1, eq: 'sap' } }; sg1.doc = 'guile';
    const cHp0 = B.createBattle(sg0, 1, 15, null, []).eRegs.filter(r => r.flank === 1).reduce((a, r) => a + r.hp, 0);
    const cHp1 = B.createBattle(sg1, 1, 15, null, []).eRegs.filter(r => r.flank === 1).reduce((a, r) => a + r.hp, 0);
    assert.ok(cHp1 < cHp0, 'подкоп под Теневым Двором сильнее бьёт по центру: ' + cHp1 + ' < ' + cHp0);

    // 4. Регресс 3.17.2: смешанный/битый src.tr (числа + массивы черт + null) и усечённый dtr не теряют ни черт, ни доверия
    const mixed = JSON.parse(JSON.stringify(fresh()));
    mixed.tr = [2, ['guardian'], -2, null];
    const mixClean = G.sanitizeC3(mixed);
    assert.deepEqual(mixClean.tr, [[], ['guardian'], [], []], 'черты сохранились из смешанного tr');
    assert.deepEqual(mixClean.dtr, [2, 0, -2, 0], 'числовое доверие мигрировало из смешанного tr');
    const trunc = JSON.parse(JSON.stringify(fresh()));
    trunc.dtr = [2, -1];
    assert.deepEqual(G.sanitizeC3(trunc).dtr, [2, -1, 0, 0], 'усечённый dtr дополнен нулями до 4');

    // 5. Регресс 3.17.2: при возврате s.dtr к [0,0,0,0] (удаление ленивого поля) modelTrust НЕ воскрешает устаревший dm.trust
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    const lsMap = new Map();
    try {
        global.localStorage = { getItem: k => lsMap.has(k) ? lsMap.get(k) : null, setItem: (k, v) => lsMap.set(k, String(v)), removeItem: k => lsMap.delete(k), clear: () => lsMap.clear() };
        global.NeuroDeckC3Model = M; global.NeuroDeckC3Data = D;
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        const st0 = fresh();
        global.NDC3 = { getState: () => st0 };
        NDAI.setDmLore(LORE); NDAI.resetCampaignStory();
        NDAI.init({ getDayKey: () => st0.day });
        assert.equal(NDAI.chooseDmOption('act1_march'), true); // dtr = [1, 0, 0, -1], dst = [1, 0, 0]
        M.adjustHeroTrust(st0, { 0: -1, 3: 1 }); // обнуляет и удаляет s.dtr
        assert.equal(st0.dtr, undefined);
        assert.deepEqual(NDAI.buildAdvisorSnapshot().kingdom.heroTrust, [0, 0, 0, 0], 'нулевое доверие не подменяется старым dm.trust');
    } finally {
        global.localStorage = prevLS; global.NDC3 = prevNDC3; global.NeuroDeckC3Model = prevM; global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
    }
});
