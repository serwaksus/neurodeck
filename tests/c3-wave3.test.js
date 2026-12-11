// Волна 3 (3.17 «Летопись крови и Джокеры»): Именные полки + Стена Павших + Тризна + эхо в Призраке, Сшивка 4 островов + Личности Пороков, Печать Призрака и Железный Обет.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh(opts) { return M.newState('2026-10-12', null, opts); }

test('Волна 3.1: Именные полки, Стена Павших, Тризна (восстановление ★) и эхо имён в Призраке', () => {
    const s = fresh();
    s.heroes[0].army = { t1: 10, t4: 1 };
    // Без ★ (ранг 0) наречь нельзя
    assert.equal(M.nameRegiment(s, 0, 't4', 'Железный Клинок', 'Не отступим', 42).reason, 'vet');

    // После 4 XP (★) можно наречь за 0 ОД
    M.grantUnitXp(s, 0, 4);
    const nr = M.nameRegiment(s, 0, 't4', 'Железный Клинок', 'Сталь и слово', 42);
    assert.equal(nr.ok, true);
    assert.equal(M.namedRegiments(s, 0).length, 1);

    // В бою полк сражается под своим именем
    const bt = B.createBattle(s, 0, 2, null, []);
    assert.ok(bt.pRegs.some(r => r.name === 'Железный Клинок'), 'имя полка попало в Total War');

    // Снимок Призрака несёт именные полки на Карту 2!
    const snap = M.buildGhostSnapshot(s, 'Бег');
    assert.equal(snap.nr && snap.nr.t4, 'Железный Клинок');
    const s2 = fresh({ mp: 2, cyc: 1 });
    s2.gh = snap;
    const btGh = B.createBattle(s2, 0, 0, null, [], { mode: 'ghost' });
    assert.ok(btGh.eRegs.some(r => r.name.includes('Железный Клинок')), 'Призрак вывел наш именной полк!');

    // Гибель полка → Стена Павших (s.wf) + квест Тризна (s.trzn) на 3 дня
    s.heroes[0].node = 5; s.ap[0] = 3;
    M.engageManual(s, 0, 7, null, { win: false, attritionPct: 0.45, wipedTiers: { t4: true } });
    assert.equal(s.heroes[0].army.t4 || 0, 0, 'полк t4 погиб');
    assert.equal(M.fallenWall(s).length, 1);
    assert.equal(M.fallenWall(s)[0].name, 'Железный Клинок');
    const tz = M.triznaInfo(s);
    assert.ok(tz && tz.cid === 42 && tz.left === 3, 'открыта Тризна на 3 дня');

    // Выполнение привязанной карточки #42 поднимает заново 1 бойца t4 со звездой ★ (4 XP)
    const dRes = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'D', cardId: 42 });
    assert.ok(dRes.triznaDone, 'Тризна исполнена');
    assert.equal(s.heroes[0].army.t4, 1, 'знамя поднято: +1 боец t4');
    assert.ok(M.unitVet(s, 0, 't4').rank >= 1, 'возрождённый полк сразу имеет ★');
    assert.equal(M.triznaInfo(s), null);
});

test('Волна 3.2: Тень Поверенного Тьмы (−8% Цитадели при победе) и 4 Личности Пороков на Картах 2+', () => {
    // 1. Тень Поверенного Тьмы: активна при кризисе или ≥2 Немезидах; снимается onBossDefeated + −8% Цитадели
    const s1 = fresh();
    assert.equal(M.envoyCurseActive(s1), false, 'на спокойном Дне 1 Тени Поверенного нет');
    const pBase = M.powerAt(s1, 0, 3, false, 0);
    s1.crs = { id: 'famine_year', left: 2 };
    assert.equal(M.envoyCurseActive(s1), true);
    assert.ok(M.powerAt(s1, 0, 3, false, 0) > pBase, '+5% к натиску при Тени Поверенного');
    const cit0 = s1.gar[D.LAIR];
    const bd = M.onBossDefeated(s1);
    assert.equal(bd.ok, true);
    assert.equal(bd.curseLifted, true);
    assert.ok(bd.citadelDrop > 0 && s1.gar[D.LAIR] < cit0, 'победа над Поверенным бьёт −8% по Цитадели');
    assert.equal(M.envoyCurseActive(s1), false, 'Тень Поверенного снята до конца недели');

    // 2. Личности Пороков (строго Карты 2+, на Карте 1 выключены)
    assert.equal(M.vicePersonality(s1, 0), null, 'на Карте 1 личности Пороков не включены');
    const m2 = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    assert.equal(M.vicePersonality(m2, 0).id, 'sloth');

    // Лень: пропуск укрепляет Оплот 7 на +6 гарн.
    const g7 = m2.gar[7];
    M.dayEnd(m2, '2026-10-13', { silent: [1, 0, 0, 0] });
    assert.equal(m2.gar[7], g7 + 6, 'Хранитель тишины укрепил Оплот 7 на +6');

    // Рассеянность: +8% защиты без разведки, снимается разведкой
    m2.heroes[1].node = 13;
    const defUnsc = M.battleParams(m2, 1, 15, null).def;
    m2.sc = [15];
    const defSc = M.battleParams(m2, 1, 15, null).def;
    assert.ok(defUnsc > defSc, 'Ткач суеты даёт +8% защиты без разведки');

    // Уныние: Жнец −6 духа в Ф2 при серии Духа < 3, контрится серией ≥ 3
    m2.heroes[2].node = 21; m2.stk[2] = 0;
    const btG0 = B.createBattle(m2, 2, 23, null, []);
    assert.equal(btG0.gloomReaper, true);
    m2.stk[2] = 3;
    const btG3 = B.createBattle(m2, 2, 23, null, []);
    assert.equal(btG3.gloomReaper, false, 'серия Духа ≥ 3 нейтрализует Жнеца уныния');

    // Отчуждение: +10% натиска при открытых торговых путях + ×2 выкуп за разгром оплота
    const estP0 = M.powerAt(m2, 3, 2, false, 0);
    m2.trd = ['3-0'];
    assert.ok(M.powerAt(m2, 3, 2, false, 0) > estP0, 'Купец разлада усиливается против торговых путей');
    m2.heroes[3].node = 29; m2.ap[3] = 3; m2.heroes[3].army = { t1: 400 };
    const win31 = M.engage(m2, 3, 31, null);
    assert.equal(win31.win, true);
    assert.ok(win31.loot.g >= D.LOOT.bastion.g * 2, 'двойной золотой выкуп за Оплот Отчуждения');
});

test('Волна 3.3: Печать Призрака (офлайн PvP-код + CRC) и Железный Обет (без анти-спирали, без вайпа карточек) + sanitizeC3 ≤ 4096 B', () => {
    // 1. Печать Призрака: encode → decode → защита от подделки → дуэль 0 ОД / 0 потерь
    const sA = fresh({ mp: 2, cyc: 1 });
    sA.heroes[0].army = { t1: 20, t4: 3 };
    M.grantUnitXp(sA, 0, 5);
    M.nameRegiment(sA, 0, 't4', 'Алый Авангард', 'Не отступим');
    const code = M.encodeGhostSeal(sA, 'Сон');
    assert.ok(code.startsWith('NDG1.') && code.length < 180, 'компактный код Печати: ' + code.length);
    const dec = M.decodeGhostSeal(code);
    assert.ok(dec && dec.external === true && dec.army.t4 === 3 && dec.nr.t4 === 'Алый Авангард');
    // Подделка 1 символа отвергается контрольной суммой
    const bad = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
    assert.equal(M.decodeGhostSeal(bad), null, 'битая контрольная сумма отвергнута');

    // Внешняя дуэль по Печати: 0 ОД, не трогает s.gh.beaten
    const sB = fresh({ mp: 2, cyc: 1 });
    sB.gh = M.buildGhostSnapshot(sA, 'Сон');
    const btExt = B.createBattle(sB, 0, 0, null, [], { mode: 'ghost', externalGhost: dec });
    assert.equal(btExt.externalGhost, true);
    assert.ok(btExt.eRegs.some(r => r.name.includes('Алый Авангард')));
    const extRes = M.resolveGhostDuel(sB, 0, { win: true }, true);
    assert.equal(extRes.ok, true);
    assert.equal(extRes.external, true);
    assert.equal(sB.gh.beaten, 0, 'личная дуэль со своим Призраком не затёрта');

    // 2. Железный Обет (Карта 2+, неделя 1): отключает rubber, падение последнего города → imfail без вайпа Зала Славы
    const m1 = fresh();
    assert.equal(M.enableIronVow(m1).ok, false, 'на Карте 1 Железный Обет закрыт');
    const im = fresh({ mp: 2, cyc: 1 });
    im.hof = [{ mp: 1, wk: 9, cyc: 0, d: '2026-10-01' }];
    im.bk = 2;
    assert.equal(M.enableIronVow(im).ok, true);
    assert.equal(M.isIronVow(im), true);
    // Анти-спираль отключена (rubber = 1 даже при 1 городе)
    const f0c = M.facCode(0);
    im.own = '1' + f0c + im.own.slice(2, 8) + f0c + im.own.slice(9, 16) + f0c + im.own.slice(17, 24) + f0c + im.own.slice(25);
    assert.equal(M.townsOwned(im), 1);
    assert.equal(M.facPower(im, 0) > 0, true);
    // Падение последнего города при Железном Обете честно прогнозируется (C15) и завершает карту (s.imfail = 1)
    im.sg[0] = 1; im.pend.s[0] = 20; im.fac[0].sh[6] = 20; im.fac[0].pl = [M.PLAN.ATK, 0]; im.heroes[0].node = 2;
    assert.equal(M.planForecast(im, 0).falls, 1, 'C15: при Железном Обете прогноз честно предупреждает о падении последнего города');
    const imOff = JSON.parse(JSON.stringify(im)); delete imOff.im;
    assert.equal(M.planForecast(imOff, 0).falls, 0, 'без Железного Обета последний город не падает');
    M.weekEnd(im);
    assert.equal(im.done, true);
    assert.equal(im.imfail, 1, 'зафиксировано поражение по Железному Обету');
    assert.equal(im.bk, 2, 'ключи боссов целы');
    assert.equal(im.hof.length, 1, 'Зал Славы не тронут');
    // Переход на новую карту после imfail НЕ накручивает сложность и НЕ пишет фейл в Зал Славы
    const nextAfterFail = M.newMap(im);
    assert.equal(nextAfterFail.cyc, 1, 'cyc не вырос после поражения');
    assert.equal(nextAfterFail.hof.length, 1);

    // Победа под Железным Обетом даёт медаль im:1 в Зале Славы!
    const imWin = fresh({ mp: 2, cyc: 1 });
    M.enableIronVow(imWin);
    imWin.done = true;
    const nextAfterWin = M.newMap(imWin);
    assert.equal(nextAfterWin.hof[0].im, 1, 'медаль Железного Обета записана в Зал Славы');

    // 3. Round-trip sanitizeC3 со ВСЕМИ полями Волны 3 и проверка C6 (≤ 4096 B)
    sA.wf = [{ name: 'Первый', tier: 't3', node: 7, day: '2026-10-12', cid: 11 }];
    sA.trzn = { h: 0, tier: 't3', name: 'Первый', cid: 11, left: 2 };
    sA.ec = 3; sA.im = 1;
    sA.gh = M.buildGhostSnapshot(sA, 'Бег');
    sA.hof = [{ mp: 1, wk: 8, cyc: 0, d: '2026-10-01', im: 1 }];
    const clean = G.sanitizeC3(sA);
    assert.deepEqual(clean.nr, sA.nr);
    assert.deepEqual(clean.wf, sA.wf);
    assert.deepEqual(clean.trzn, sA.trzn);
    assert.equal(clean.ec, 3);
    assert.equal(clean.im, 1);
    assert.equal(clean.gh.nr.t4, 'Алый Авангард');
    assert.equal(clean.hof[0].im, 1);
    const bytes = Buffer.byteLength(JSON.stringify(clean), 'utf8');
    assert.ok(bytes <= 4096, 'размер сейва с активными Волнами 1–3 ≤ 4096 B: ' + bytes);
});

test('Волна 3.4 (Telegram Mini App & сигнал): 0 нативных window.prompt и сигналы Тризны/Братства/Ультиматума даже на капе 6/6 ОД', () => {
    const fs = require('node:fs'), path = require('node:path');
    const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui', 'campaign3.js'), 'utf8');
    assert.equal(uiSrc.includes('window.prompt'), false, 'в campaign3.js нет нативного window.prompt (ломается в Telegram WebView)');
    assert.ok(uiSrc.includes('c3PromptSheet'), 'есть Dark Steel диалог #c3PromptSheet');
    const R = require('../js/campaign3/c3-runtime.js');
    const rt = R.create({
        getFlag: () => true, dayKey: () => '2026-10-12', sanitize: G.sanitizeC3,
        save: () => {}, render: () => {}, toast: () => {}, signal: () => {},
        cardsBySphere: () => [1, 1, 1, 1], sphereRanks: () => ['C'], forgedCards: () => []
    });
    const st = rt.ensure();
    st.apDay[0] = D.C.AP_CAP_DAY; // кап 6/6 ОД уже выбран
    st.trzn = { h: 0, tier: 't4', name: 'Железный Клинок', cid: 42, left: 2 };
    const rCap = rt.onDeed({ kind: 'habit', stat: 'str', rank: 'D', cardId: 42 });
    assert.ok(rCap && rCap.triznaDone, 'Тризна сработала даже при капе 6/6 ОД');
    const sig = rt.signalText(rCap);
    assert.ok(sig.includes('Тризна') && sig.includes('Железный Клинок'), 'сигнал на капе ОД сообщает о Тризне: ' + sig);
});

test('Волна 3.5 (регресс 3.17.2): r.motto в бою, cid Присяги при гибели Именного, глухая оборона Лени К2+ и Призрак после imfail', () => {
    // 1. Девиз r.motto пробрасывается в bt.pRegs (в т.ч. при делении стека)
    const s = fresh();
    s.heroes[0].army = { t1: 12, t4: 2 };
    M.grantUnitXp(s, 0, 5);
    M.nameRegiment(s, 0, 't4', 'Клинок Зари', 'Сталь и слово');
    const bt = B.createBattle(s, 0, 2, null, []);
    const regT4 = bt.pRegs.find(r => r.tier === 't4');
    assert.equal(regT4 && regT4.motto, 'Сталь и слово', 'девиз именного полка доходит до Total War UI');

    // 2. Именной полк + Присяга полка: при гибели cid Присяги сохраняется в Тризне
    M.swearRegimentOath(s, 0, 't4', 77, 'Бег');
    s.heroes[0].army.t4 = 1;
    s.heroes[0].node = 5; s.ap[0] = 3;
    M.engageManual(s, 0, 7, null, { win: false, attritionPct: 0.45, wipedTiers: { t4: true } });
    assert.equal(M.triznaInfo(s) && M.triznaInfo(s).cid, 77, 'cid Присяги сохранён в Тризне именного полка');

    // 3. Хранитель тишины (Лень на Карте 2+): тянет бой в глухую оборону (e_phalanx → e_brace → e_iron)
    const m2 = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    m2.heroes[0].node = 5; m2.heroes[0].army = { t1: 30 };
    const btSl = B.createBattle(m2, 0, 7, null, []);
    assert.equal(btSl.slothTurtle, true);
    B.startBattle(btSl);
    B.stepPhase(btSl, 'charge');
    assert.equal(btSl.lastEnemyOrder.id, 'e_phalanx', 'Ф1 Лени на К2+ — глухая оборона');

    // 4. Железный Обет (imfail): НЕ затирает сильного Призрака прошлой победы, не пишет «последний город не падёт» и не спавнит после поражения
    const im = fresh({ mp: 2, cyc: 1 });
    M.enableIronVow(im);
    im.gh = { mp: 1, wk: 9, h: 0, army: { t1: 20, t6: 5 }, pow: 2500, lw: [0, 1, 2, 3, 5], pillar: 'Бег', beaten: 0 };
    const f0c = M.facCode(0);
    im.own = '1' + f0c + im.own.slice(2, 8) + f0c + im.own.slice(9, 16) + f0c + im.own.slice(17, 24) + f0c + im.own.slice(25);
    im.sg[0] = 0; im.fac[0].sh[6] = 20; im.fac[0].pl = [M.PLAN.ATK, 0]; im.heroes[0].node = 2;
    const wk1 = M.weekEnd(im);
    assert.equal(wk1.events.some(ev => ev.text.includes('последний город не падёт')), false, 'под Железным Обетом не врём про неуязвимость последнего города');
    im.fac[0].sh[6] = 20; im.fac[0].pl = [M.PLAN.ATK, 0]; im.heroes[0].node = 2;
    M.weekEnd(im);
    assert.equal(im.done, true);
    assert.equal(im.imfail, 1);
    assert.equal(M.blackConvoyInfo(im), null, 'после imfail в weekEnd не спавнится Чёрный обоз');
    const nextIm = M.newMap(im);
    assert.equal(nextIm.gh && nextIm.gh.pow, 2500, 'поражение по Железному Обету не затирает Призрака прежней победы');
});
