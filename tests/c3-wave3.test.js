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

    // Рассеянность: +8% защиты без разведки (снимается разведкой) + слабый день Зеркала и охота за флангами в бою
    m2.heroes[1].node = 13;
    const defUnsc = M.battleParams(m2, 1, 15, null).def;
    m2.sc = [15];
    const defSc = M.battleParams(m2, 1, 15, null).def;
    assert.ok(defUnsc > defSc, 'Ткач суеты даёт +8% защиты без разведки');

    // Уныние: Жнец −6 духа в Ф2 при серии Духа < 3, контрится Подвижником (h=2) или серией Духа ≥ 3 (конвои исключены)
    m2.heroes[0].node = 21; m2.heroes[2].node = 21; m2.stk[2] = 0;
    const btG0 = B.createBattle(m2, 0, 23, null, []);
    assert.equal(btG0.gloomReaper, true, 'Жнец уныния активен против не-Подвижника при серии Духа < 3');
    const btG2 = B.createBattle(m2, 2, 23, null, []);
    assert.equal(btG2.gloomReaper, false, 'Подвижник (h=2) контрит Жнеца уныния');
    m2.stk[2] = 3;
    const btG3 = B.createBattle(m2, 0, 23, null, []);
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

test('Волна 3.6 (регресс 3.17.3): Личности Пороков К2+ — Жнец уныния (контр Подвижником + !isConvoy) и Ткач суеты (фланги без разведки + слабый день Зеркала)', () => {
    const m2 = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    // 1. Жнец уныния (Уныние К2+): в Ф2 бьёт −6 духа и пишет оба контра; Подвижник и конвой исключены
    m2.heroes[0].node = 21; m2.heroes[0].army = { t1: 35 }; m2.stk[2] = 0;
    const btGl = B.createBattle(m2, 0, 23, null, []);
    assert.equal(btGl.gloomReaper, true);
    B.startBattle(btGl);
    B.stepPhase(btGl, 'shieldwall');
    const p2Gl = B.stepPhase(btGl, 'hold');
    assert.ok(p2Gl.log.some(l => l.includes('Жнец уныния') && l.includes('Подвижник')), 'лог Ф2 Жнеца указывает оба контра: ' + p2Gl.log.join(' | '));
    // Конвой Уныния не включает Жнеца уныния
    m2.cap = { h: 2, n: 20, rt: [20, 23], st: 0, left: 3, to: 0 };
    const btGlConv = B.createBattle(m2, 0, 20, null, [], { mode: 'convoy' });
    assert.equal(btGlConv.gloomReaper, false, 'конвой исключён из Жнеца уныния');
    delete m2.cap;

    // 2. Ткач суеты (Рассеянность К2+): без разведки охотится за флангами (e_flank Ф1 → e_pinch Ф2) + засада на фланги
    m2.heroes[1].node = 13; m2.heroes[1].army = { t1: 35 }; m2.sc = [];
    const btDu = B.createBattle(m2, 1, 15, null, []);
    assert.equal(btDu.distractWeaver, true);
    assert.equal(btDu.nodeScouted, false);
    assert.equal(btDu.distractMirror, false);
    B.startBattle(btDu);
    const duP1 = B.stepPhase(btDu, 'shieldwall');
    assert.equal(btDu.lastEnemyOrder.id, 'e_flank', 'Ф1 Ткача суеты без разведки — охота за флангами');
    assert.ok(duP1.log.some(l => l.includes('Ткач суеты')), 'в логе Ф1 зафиксирована засада Ткача суеты');
    btDu.eRegs.forEach(r => { r.morale = 80; }); // без клича Ф2 проверяем именно приказ Ткача
    B.stepPhase(btDu, 'hold');
    assert.equal(btDu.lastEnemyOrder.id, 'e_pinch', 'Ф2 Ткача суеты — клещи по флангам');

    // Разведка снимает Ткача суеты в обычный день
    m2.sc = [15];
    const btDs = B.createBattle(m2, 1, 15, null, []);
    assert.equal(btDs.distractWeaver, false, 'разведка снимает охоту за флангами в обычный день');

    // Слабый день Зеркала (не сломанный) включает Ткача суеты даже на разведанном узле и усиливает def в автобое
    const defCalm = M.battleParams(m2, 1, 15, null).def;
    m2.amb = { f: 1, wd: 2, brk: 0 };
    const defMir = M.battleParams(m2, 1, 15, null).def;
    assert.ok(defMir > defCalm, 'слабый день Зеркала усиливает Ткача суеты в battleParams');
    const btDm = B.createBattle(m2, 1, 15, null, []);
    assert.equal(btDm.distractMirror, true);
    assert.equal(btDm.distractWeaver, true);
    B.startBattle(btDm);
    const dmP1 = B.stepPhase(btDm, 'shieldwall');
    assert.equal(btDm.lastEnemyOrder.id, 'e_flank');
    assert.ok(dmP1.log.some(l => l.includes('Зеркала')), 'лог Ф1 объясняет засаду в слабый день Зеркала');

    // Слом проклятия Зеркала снимает distractMirror
    m2.amb.brk = 1;
    assert.equal(B.createBattle(m2, 1, 15, null, []).distractWeaver, false);

    // Комбинация: неразведанный узел + слабый день Зеркала пишет в лог +8% флангам и −10 духа
    m2.sc = []; m2.amb = { f: 1, wd: 2, brk: 0 };
    const btBoth = B.createBattle(m2, 1, 15, null, []);
    B.startBattle(btBoth);
    const bothP1 = B.stepPhase(btBoth, 'shieldwall');
    assert.ok(bothP1.log.some(l => l.includes('+8% флангам') && l.includes('−10 духа')), 'комбо-лог Ф1 явно фиксирует +8% флангам и −10 духа');

    // Оборона против авангарда Рассеянности (mode: defense, defenseFac: 1): активна только в слабый день Зеркала
    const btDefMir = B.createBattle(m2, 1, 9, null, [], { mode: 'defense', defenseFac: 1 });
    assert.equal(btDefMir.distractMirror, true);
    assert.equal(btDefMir.distractWeaver, true, 'оборона против Рассеянности в слабый день Зеркала включает Ткача суеты');
    B.startBattle(btDefMir);
    const defP1 = B.stepPhase(btDefMir, 'shieldwall');
    assert.equal(btDefMir.lastEnemyOrder.id, 'e_flank');
    assert.ok(defP1.log.some(l => l.includes('Зеркала') && l.includes('−5 духа')));
    delete m2.amb;
    assert.equal(B.createBattle(m2, 1, 9, null, [], { mode: 'defense', defenseFac: 1 }).distractWeaver, false, 'в обычный день оборона без Ткача суеты');

    // Конвой Рассеянности и Карта 1 исключены
    m2.sc = []; m2.amb = { f: 1, wd: 2, brk: 0 };
    m2.cap = { h: 1, n: 10, rt: [10, 15], st: 0, left: 3, to: 0 };
    assert.equal(B.createBattle(m2, 0, 10, null, [], { mode: 'convoy' }).distractWeaver, false, 'конвой исключён из Ткача суеты');
    const m1 = fresh();
    m1.heroes[1].node = 13; m1.amb = { f: 1, wd: 2, brk: 0 };
    assert.equal(B.createBattle(m1, 1, 15, null, []).distractWeaver, false, 'на Карте 1 Ткач суеты выключен');
});

test('Волна 0.3 «Срок Короны»: флаг ct=1 в Зале Славы при победе ≤ 12 нед., отсутствие при > 12 нед. и санитайзер', () => {
    const SG = require('../js/state-guards.js');
    const sIn = fresh();
    sIn.wk = 10; sIn.done = true; // 11-я неделя ≤ 12
    const mIn = M.newMap(sIn);
    assert.equal(mIn.hof && mIn.hof[0] && mIn.hof[0].wk, 11);
    assert.equal(mIn.hof[0].ct, 1, 'победа на 11-й неделе ставит ct=1');

    const sLate = fresh();
    sLate.wk = 15; sLate.done = true; // 16-я неделя > 12
    const mLate = M.newMap(sLate);
    assert.equal(mLate.hof && mLate.hof[0] && mLate.hof[0].wk, 16);
    assert.equal(mLate.hof[0].ct, undefined, 'победа после 12-й недели без ct');

    const sanIn = SG.sanitizeC3(JSON.parse(JSON.stringify(mIn)));
    const sanLate = SG.sanitizeC3(JSON.parse(JSON.stringify(mLate)));
    assert.equal(sanIn.hof[0].ct, 1, 'sanitizeC3 сохраняет ct=1');
    assert.equal(sanLate.hof[0].ct, undefined, 'sanitizeC3 не добавляет ct, если его не было');
});

test('Волна 0.4: sanitizeHero сохраняет и клампит pityCounter (0..25)', () => {
    const SG = require('../js/state-guards.js');
    assert.equal(SG.sanitizeHero({ pityCounter: 17 }).pityCounter, 17);
    assert.equal(SG.sanitizeHero({ pityCounter: 99 }).pityCounter, 25);
    assert.equal(SG.sanitizeHero({ pityCounter: -3 }).pityCounter, 0);
    assert.equal(SG.sanitizeHero({}).pityCounter, 0);
});

test('Волна A.1 «Искра»: sanitizeCard spk (0..2), 0 тени в isSilentMissOnDay и заморозка серии в shouldBreakStreak', () => {
    const SG = require('../js/state-guards.js');
    const S = require('../js/schedule.js');
    const cClean = SG.sanitizeCard({ id: 10, name: 'Чтение', stat: 'int', spk: { w: '2026-10-05', n: 5, d: '2026-10-06' } });
    assert.deepEqual(cClean.spk, { w: '2026-10-05', n: 2, d: '2026-10-06' });
    assert.equal(SG.sanitizeCard({ id: 11, name: 'Тест' }).spk, undefined);

    const card = { id: 10, stat: 'int', streak: 7, firstCompletedAt: Date.parse('2026-10-01T10:00:00Z'), lastCompletedAt: Date.parse('2026-10-05T10:00:00Z'), spk: { w: '2026-10-05', n: 1, d: '2026-10-06' } };
    assert.equal(S.isSilentMissOnDay(card, '2026-10-06', {}), false, 'в день Искры нет молчаливого пропуска');
    assert.equal(S.shouldBreakStreak(card, '2026-10-07', {}), false, 'Искра вчера замораживает серию на сегодня');
    const noSpk = Object.assign({}, card, { spk: undefined });
    assert.equal(S.isSilentMissOnDay(noSpk, '2026-10-06', {}), true);
    assert.equal(S.shouldBreakStreak(noSpk, '2026-10-07', {}), true);
});

test('Волна A.2 «Якорь»: sanitizeCard cue (≤40, без <> и переносов) и proxy.sanitizeRoleOutput forge proposal.cue', () => {
    const SG = require('../js/state-guards.js');
    const proxy = require('../service/nd-ai-proxy/server.cjs');
    const c1 = SG.sanitizeCard({ id: 12, name: 'Чтение', stat: 'int', cue: '<b>после\nкофе</b>   и длинный текст сверх сорока символов' });
    assert.equal(c1.cue.length <= 40, true);
    assert.equal(/[<>]|\n|\r/.test(c1.cue), false);
    assert.ok(c1.cue.startsWith('b после кофе /b'));
    assert.equal(SG.sanitizeCard({ id: 13, name: 'Бег', cue: '   <>  ' }).cue, undefined);

    const out = proxy.sanitizeRoleOutput('forge', {
        reply: 'Усиливаем',
        ready: true,
        proposal: { name: 'Чтение 25 мин', duration: 25, timeOfDay: 'вечер', cue: '<script>после ужина и чая перед сном очень длинно</script>', triggerRule: 'Если 21:00, то книга', why: 'Закрепит ранг' }
    });
    assert.ok(out && out.proposal && out.proposal.cue);
    assert.equal(out.proposal.cue.length <= 40, true);
    assert.equal(/[<>]/.test(out.proposal.cue), false);
});

test('Волна A.3 «Традиция»: nodeDefense +10/+20, sanitizeCard.trad, sanitizeC3.tdn и schedule.js', () => {
    const SG = require('../js/state-guards.js');
    const S = require('../js/schedule.js');
    const s = fresh();
    const baseDef = M.nodeDefense(s, 0);
    M.setTraditions(s, [1, 0, 0, 0]);
    assert.deepEqual(s.tdn, [1, 0, 0, 0]);
    assert.equal(M.nodeDefense(s, 0), baseDef + 10, '+10 защиты города за 1 традицию');
    M.setTraditions(s, [5, 0, 0, 0]);
    assert.deepEqual(s.tdn, [2, 0, 0, 0], 'лимит 2 традиции на сферу');
    assert.equal(M.nodeDefense(s, 0), baseDef + 20, '+20 защиты города за 2 традиции');
    M.setTraditions(s, [0, 0, 0, 0]);
    assert.equal(s.tdn, undefined, 'при нулях tdn не хранится в сейве');

    const sanCard = SG.sanitizeCard({ id: 14, name: 'Чтение', stat: 'int', rank: 'S', trad: { s: '2026-10-06' } });
    assert.deepEqual(sanCard.trad, { s: '2026-10-06' });
    assert.equal(SG.sanitizeCard({ id: 15, name: 'Бег', stat: 'str', trad: { s: 'bad' } }).trad, undefined);

    const sanS = SG.sanitizeC3(Object.assign(fresh(), { tdn: [2, 9, -1, 1] }));
    assert.deepEqual(sanS.tdn, [2, 2, 0, 1]);

    const tradCard = {
        id: 14, stat: 'int', rank: 'S', streak: 30, trad: true,
        firstCompletedAt: Date.parse('2026-06-01T10:00:00Z'),
        lastCompletedAt: Date.parse('2026-10-01T10:00:00Z')
    };
    assert.equal(S.isSilentMissOnDay(tradCard, '2026-10-06', {}), false, 'Традиция не даёт молчаливого пропуска');
    assert.equal(S.shouldBreakStreak(tradCard, '2026-10-07', {}), false, 'Традиция не ломает серию');
    assert.equal(S.anyRequiredOnDay([tradCard], '2026-10-06', {}), false, 'Традиция не считается ежедневным обязательством');
});
