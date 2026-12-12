// Волна 2 (3.16 «Кровь, Сделка и Коалиция»): Сделки с Пороками, Последний приказ + Приказ гарнизону, Плен 2.0 + Чёрные обозы и Пограничный Пакт.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh(opts) { return M.newState('2026-10-12', null, opts); }

test('Волна 2.1: Сделки с Пороками (4 кризисных сделки, погашение займа, снятие Фокус-осадой и дефолт)', () => {
    // 0. На чистом Дне 1 Карты 1 сделка не предлагается
    const clean = fresh();
    assert.equal(M.availableBargain(clean), null, 'День 1 без кризиса — сделка не навязывается');

    // 1. Лень: долг/рана → снимает долг, лечит рану, +2.5 тени Лени, −15 обороны Тела на 5 дн.
    const s1 = fresh();
    s1.deb = 2; s1.wn = [{ id: 'lame', d: 2, need: 2 }, null, null, null];
    assert.ok(M.heroWound(s1, 0), 'рана активна до сделки');
    const defBefore = M.nodeDefense(s1, 0);
    const av1 = M.availableBargain(s1);
    assert.equal(av1 && av1.id, 'sloth');
    const acc1 = M.acceptBargain(s1, 'sloth');
    assert.equal(acc1.ok, true);
    assert.equal(s1.deb, undefined, 'долг снят');
    assert.equal(M.heroWound(s1, 0), null, 'рана исцелена');
    assert.equal(M.nodeDefense(s1, 0), defBefore - 15, 'оборона Тела −15 на 5 дн.');
    assert.equal(M.availableBargain(s1), null, '1 сделка в неделю (brgd=1)');

    // 2. Рассеянность: пролом −18% по Оплоту, снимается Фокус-осадой или +3 тени на weekEnd
    const s2 = fresh();
    s2.amb = { f: 1, wd: 1, brk: 0 };
    const b0Before = s2.gar[D.FACTIONS[0].bastion];
    assert.equal(M.availableBargain(s2).id, 'distract');
    assert.equal(M.acceptBargain(s2, 'distract').ok, true);
    assert.ok(s2.gar[D.FACTIONS[0].bastion] < b0Before, 'гарнизон оплота проломлен −18%');
    M.startFocusSiege(s2, 1, 10, { id: 1, name: 'Чтение' }, 1000, 60);
    M.tickFocusSiege(s2, 1000 + 61000);
    assert.equal(s2.brg, undefined, 'Фокус-осада честно закрыла долг «Десять огней»');

    // Дефолт «Десяти огней» на понедельнике → +3 тени Рассеянности
    const s2b = fresh();
    s2b.amb = { f: 1, wd: 1, brk: 0 };
    M.acceptBargain(s2b, 'distract');
    const sh1Before = M.facSum(s2b, 1);
    M.weekEnd(s2b);
    assert.equal(s2b.brg, undefined);
    assert.ok(M.facSum(s2b, 1) >= sh1Before + 2.5, 'невыполненная Фокус-осада дала штраф теней Рассеянности');

    // 3. Уныние: срывает ближайший натиск (dp[f]='bargain'), усиливает Оплот Уныния +15%, −8 духа на 3 боя
    const s3 = fresh();
    s3.pend.s[0] = 10; // гарантированный натиск Лени на этой неделе
    const gbBefore = s3.gar[D.FACTIONS[2].bastion];
    assert.equal(M.availableBargain(s3).id, 'gloom');
    assert.equal(M.acceptBargain(s3, 'gloom').ok, true);
    assert.equal(s3.dp[0], 'bargain', 'натиск Лени сорван сделкой');
    assert.equal(M.planForecast(s3, 0).out, 'broken', 'C15: прогноз честно показывает срыв натиска сделкой');
    assert.equal(M.planForecast(s3, 0).why, 'bargain');
    const s3Reload = G.sanitizeC3(JSON.parse(JSON.stringify(s3)));
    assert.equal(s3Reload.dp && s3Reload.dp[0], 'bargain', 'dp[f]="bargain" переживает sanitizeC3 и перезагрузку');
    s3Reload.fac[0].sh[6] = 10; // коммит теней недели до понедельника
    const wkG = M.weekEnd(s3Reload);
    assert.equal(wkG.summary[0].why, 'bargain', 'в понедельник натиск действительно отменён после перезагрузки');
    assert.equal(s3.gar[D.FACTIONS[2].bastion], Math.round(gbBefore * 1.15), 'Оплот Уныния +15%');
    const btG = B.createBattle(s3, 0, 2, null, []);
    const btNoG = B.createBattle(fresh(), 0, 2, null, []);
    assert.ok(btG.pRegs[0].morale < btNoG.pRegs[0].morale, '−8 духа в бою при сделке Уныния');

    // 4. Отчуждение: +80 💰, погашение за 100 💰 ИЛИ просрочка (+2 тени, +10% жалования s.brgp)
    const s4 = fresh();
    s4.wk = 1; s4.res.g = 20;
    assert.equal(M.availableBargain(s4).id, 'estrange');
    assert.equal(M.acceptBargain(s4, 'estrange').ok, true);
    assert.equal(s4.res.g, 100);
    assert.equal(M.repayBargain(s4).ok, true);
    assert.equal(s4.res.g, 0);
    assert.equal(s4.brg, undefined);

    const s4b = fresh();
    s4b.wk = 1; s4b.res.g = 20; s4b.heroes[0].army = { t1: 10, t5: 3 };
    const upkBase = M.armyUpkeep(s4b);
    M.acceptBargain(s4b, 'estrange');
    for (let d = 1; d <= 5; d++) { s4b.res.g = 0; M.dayEnd(s4b, `2026-10-${12 + d}`); }
    assert.equal(s4b.brgp, 1, 'просрочка активировала штраф жалования +10%');
    assert.ok(M.armyUpkeep(s4b) > upkBase, 'жалование выросло на +10%');
});

test('Волна 2.2: Последний приказ в Фазе 3 Total War (ls_shields / ls_breach / ls_banner) и Приказ гарнизону при осаде', () => {
    // 1. ls_shields: выносит элиту t4–t7 и Присягу ценой ополчения
    const s1 = fresh();
    s1.heroes[0].node = 5; s1.ap[0] = 3; s1.heroes[0].army = { t1: 10, t5: 2 };
    const bt1 = B.createBattle(s1, 0, 7, null, []);
    B.startBattle(bt1);
    bt1.phase = 3;
    bt1.pRegs.forEach(r => { r.hp = Math.max(1, Math.round(r.maxHp * 0.1)); });
    assert.equal(B.lastStandAvailable(bt1), true, 'Последний приказ доступен при балансе < 35%');
    const st1 = B.stepPhase(bt1, 'ls_shields');
    assert.equal(st1.ok, true);
    assert.equal(st1.outcome.lastStand, 'ls_shields');
    const res1 = M.engageManual(s1, 0, 7, null, st1.outcome);
    assert.equal(res1.win, false);
    assert.equal(s1.heroes[0].army.t5, 2, 'элита t5 вынесена без потерь');
    assert.equal(M.heroWound(s1, 0), null, 'ls_shields гарантирует отход без ранения героя');

    // 2. ls_breach: −18% гарнизона навсегда и срыв способности командира (s.brk) на след. штурме
    const s2 = fresh();
    s2.heroes[0].node = 5; s2.ap[0] = 5; s2.heroes[0].army = { t1: 10 };
    const gar7Before = s2.gar[7];
    const res2 = M.engageManual(s2, 0, 7, null, { win: false, attritionPct: 0.30, lastStand: 'ls_breach' });
    assert.equal(res2.win, false);
    assert.ok(s2.gar[7] < gar7Before, 'гарнизон оплота проломлен на −18%');
    assert.equal(s2.brk, 7, 's.brk помечен на узел 7');
    const btNext = B.createBattle(s2, 0, 7, null, []);
    assert.equal(btNext.bossAbility, null, 'способность командира сорвана в следующем штурме');
    assert.equal(btNext.breachedBoss, true);

    // 3. ls_banner: отход отменяет возвышение Немезиды и снижает доверие Воителя на −1
    const s3 = fresh();
    s3.heroes[0].node = 5; s3.ap[0] = 3; s3.heroes[0].army = { t1: 10 };
    const bt3 = B.createBattle(s3, 0, 7, null, []);
    B.startBattle(bt3); bt3.phase = 3;
    bt3.pRegs.forEach(r => { r.hp = 1; });
    const st3 = B.stepPhase(bt3, 'ls_banner');
    assert.equal(st3.done, true);
    assert.equal(st3.outcome.retreated, true);
    assert.equal(st3.outcome.lastStand, 'ls_banner');
    M.engageManual(s3, 0, 7, null, st3.outcome);
    assert.equal(M.heroTrust(s3, 0), -1, 'доверие Воителя −1 за сожжённое знамя');
    assert.equal(M.nemesisAt(s3, 7), null, 'Немезида не возвысилась');

    // 4. Приказ гарнизону при осаде города (s.sg[t] === 1): burn (85 гарн., пул 0) vs underground (130, разведка, +15% освобождения)
    const f0c = M.facCode(0);
    const sBurn = fresh();
    sBurn.sg[0] = 1;
    sBurn.own = sBurn.own.slice(0, 1) + f0c + sBurn.own.slice(2); // Лень рядом с городом 0
    sBurn.fac[0].sh[6] = 20;
    sBurn.fac[0].pl = [M.PLAN.ATK, 0, 1, 0]; // приказ Лени бить город 0
    sBurn.heroes[0].node = 2; // герой не в городе
    assert.equal(M.setGarrisonOrder(sBurn, 0, 'burn').ok, true);
    M.weekEnd(sBurn);
    assert.equal(sBurn.own.charAt(0), f0c, 'город пал под Лень');
    assert.equal(sBurn.gar[0], 85, 'Сжечь арсенал оставил врагу гарнизон 85 вместо 130');
    assert.equal(sBurn.towns[0].pool.t1, 0, 'пул города сгорел');

    const sUg = fresh();
    sUg.sg[0] = 1;
    sUg.own = sUg.own.slice(0, 1) + f0c + sUg.own.slice(2);
    sUg.fac[0].sh[6] = 20;
    sUg.fac[0].pl = [M.PLAN.ATK, 0, 1, 0];
    sUg.heroes[0].node = 2;
    assert.equal(M.setGarrisonOrder(sUg, 0, 'underground').ok, true);
    M.weekEnd(sUg);
    assert.equal(sUg.own.charAt(0), f0c);
    assert.equal(sUg.gar[0], 130, 'Подполье оставило обычный гарнизон 130');
    assert.equal(M.isScouted(sUg, 0), true, 'город навсегда разведан');
    assert.ok((sUg.ugt & 1) === 1, 'флаг подполья ugt активен');
    const atkUg = M.battleParams(sUg, 0, 0, null).atk;
    const sUgOff = JSON.parse(JSON.stringify(sUg)); delete sUgOff.ugt;
    assert.ok(atkUg > M.battleParams(sUgOff, 0, 0, null).atk, 'Подполье даёт +15% силы при освобождении города');
});

test('Волна 2.3: Плен 2.0 (все герои, ручная Засада Total War, спасение Фокус-осадой) и Чёрные обозы (Карты 2+)', () => {
    // 1. Плен Воителя (h=0) на Карте 2+ при тяжёлом поражении у Оплота Лени (7)
    const s = fresh({ mp: 2, cyc: 1 });
    s.heroes[0].node = 5; s.ap[0] = 3; s.heroes[0].army = { t1: 8 };
    const defR = M.engageManual(s, 0, 7, null, { win: false, attritionPct: 0.42 });
    assert.equal(defR.captiveStarted, true, 'Воитель попал в плен');
    const ci = M.captiveInfo(s);
    assert.equal(ci.h, 0);
    assert.equal(ci.to, 1, 'кольцевой редирект ОД Тела → Мудрец (1)');

    // Карточка Тела даёт ОД Мудрецу, не теряясь
    const ap1Before = s.ap[1];
    const dr = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'D' });
    assert.equal(dr.redirectedFrom, 0);
    assert.equal(s.ap[1], ap1Before + 1);

    // Ручной бой «Засада на конвой» (mode: 'convoy') в Total War
    s.heroes[1].node = ci.node; s.ap[1] = 2; s.heroes[1].army = { t1: 40 };
    const btConv = B.createBattle(s, 1, ci.node, null, [], { mode: 'convoy' });
    assert.equal(btConv.mode, 'convoy');
    assert.equal(btConv.eStartPower > 0, true);
    const manRes = M.resolveCaptiveBattle(s, 1, { win: true, attritionPct: 0.12 });
    assert.equal(manRes.win, true);
    assert.equal(manRes.freed, true);
    assert.equal(M.captiveInfo(s), null, 'Воитель освобождён вручную');

    // 2. Спасение пленного через Фокус-осаду по Оплоту (0 теней + доп. −10% гарнизона)
    const sFs = fresh();
    sFs.cap = { h: 2, n: 22, rt: [22, 23], st: 0, left: 3, to: 3 };
    const gar23Before = sFs.gar[23];
    M.startFocusSiege(sFs, 3, 23, { id: 2, name: 'Медитация' }, 5000, 60);
    const trFs = M.tickFocusSiege(sFs, 5000 + 61000);
    assert.equal(trFs.done, true);
    assert.equal(M.captiveInfo(sFs), null, 'Фокус-осада освободила Подвижника');
    assert.ok(sFs.gar[23] < Math.round(gar23Before * 0.85), 'дополнительный удар −10% по оплоту при спасении');

    // 3. Чёрные обозы на Карте 2+: спавн на неделе, перехват (+45💰 +3 рес.) и доезд (+40 Цитадели)
    const m2 = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    M.weekEnd(m2); // Пн → спавн Чёрного обоза
    const bc = M.blackConvoyInfo(m2);
    assert.ok(bc && bc.left === 2, 'Чёрный обоз появился на Карте 2');
    m2.heroes[0].node = bc.node; m2.ap[0] = 2;
    const g0 = m2.res.g;
    const ir = M.interceptBlackConvoy(m2, 0);
    assert.equal(ir.ok, true);
    assert.equal(m2.res.g, g0 + 45, '+45 золота за перехват');
    assert.equal(M.blackConvoyInfo(m2), null);

    // Доезд обоза без перехвата → +40 к Цитадели
    const m2b = fresh({ mp: 2, cyc: 1, bio: 'frost_march' });
    M.weekEnd(m2b);
    const cit0 = m2b.gar[D.LAIR];
    M.dayEnd(m2b, '2026-10-20');
    M.dayEnd(m2b, '2026-10-21');
    assert.equal(M.blackConvoyInfo(m2b), null);
    assert.equal(m2b.gar[D.LAIR], cit0 + 40, 'доехавший Чёрный обоз усилил Цитадель на +40');
});

test('Волна 2.4: Пограничный Пакт Союзников (0 перетока ОД, +12% силы, рубеж 1 ОД, подкрепление Ф1) и sanitizeC3 ≤ 4096 B', () => {
    const s = fresh();
    const ch = M.chooseBorderPact(s, 0); // Тело (0) + Разум (1)
    assert.equal(ch.ok, true);
    assert.equal(ch.pact.active, false);

    // Строго 0 перетока ОД (C4/C9): дело Тела даёт ОД только Воителю
    const ap0 = s.ap[0], ap1 = s.ap[1];
    M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'D' });
    assert.equal(s.ap[0], ap0 + 1);
    assert.equal(s.ap[1], ap1, '0 перетока ОД между сферами');
    assert.equal(M.borderPactInfo(s).active, false);

    // Второе дело (Разум) активирует Боевое братство (+1 доверия обоим, рубеж/топь 1 ОД, +12% силы)
    const atkBefore = M.battleParams(s, 0, 4, null).atk;
    const d2 = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'D' });
    assert.equal(d2.borderPactOn, true);
    assert.equal(M.borderPactInfo(s).active, true);
    assert.equal(M.heroTrust(s, 0), 1);
    assert.equal(M.heroTrust(s, 1), 1);
    assert.equal(M.nodeCost(s, 13, 1), 1, 'Топь 13 пограничной пары стоит 1 ОД');
    assert.ok(M.battleParams(s, 0, 4, null).atk > atkBefore, '+12% силы на стыке пары');

    // Союзное подкрепление приходит в Фазе 1 вместо Фазы 2!
    s.heroes[0].node = 3; s.heroes[1].node = 12; // оба рядом с узлом 4
    const bt = B.createBattle(s, 0, 4, null, []);
    assert.equal(bt.bpEarlyReinf, true);
    assert.ok(bt.reinforce, 'союзник Мудрец готов прийти на помощь');
    B.startBattle(bt);
    B.stepPhase(bt, 'charge');
    assert.equal(bt.reinforce.arrived, true, 'подкрепление пришло уже в Фазе 1!');

    // Round-trip sanitizeC3 со всеми полями Волны 2 в пределах бюджета C6 (≤ 4096 B)
    s.brg = { id: 'estrange', left: 4, due: 100 };
    s.brgd = 1; s.brgp = 1; s.brk = 7; s.co = ['burn', null, 'underground', null]; s.ugt = 5;
    s.bcv = { f: 0, rt: [7, 4, 32], st: 1, left: 1 };
    const clean = G.sanitizeC3(s);
    assert.deepEqual(clean.brg, s.brg);
    assert.equal(clean.brgd, 1);
    assert.equal(clean.brgp, 1);
    assert.equal(clean.brk, 7);
    assert.deepEqual(clean.co, s.co);
    assert.equal(clean.ugt, 5);
    assert.deepEqual(clean.bcv, s.bcv);
    assert.deepEqual(clean.bp, s.bp);
    const bytes = Buffer.byteLength(JSON.stringify(clean), 'utf8');
    assert.ok(bytes <= 4096, 'размер сейва с активной Волной 2 ≤ 4096 B: ' + bytes);
});

test('Волна 2.5 (регресс): DM 3.0 в Плену 2.0 Карты 2+ (Воитель в плену) предлагает Мудреца и дипломатию Лени', () => {
    const NDAI = require('../js/ai-oracle.js');
    const LORE = require('../config/c3-dm-lore.v1.json');
    const prevD = globalThis.NeuroDeckC3Data, prevM = globalThis.NeuroDeckC3Model;
    globalThis.NeuroDeckC3Data = D; globalThis.NeuroDeckC3Model = M;
    NDAI.setDmLore(LORE);
    try {
        const s = fresh({ mp: 2, cyc: 1 });
        s.heroes[0].node = 5; s.ap[0] = 3; s.heroes[0].army = { t1: 8 };
        M.engageManual(s, 0, 7, null, { win: false, attritionPct: 0.42 });
        assert.equal(s.cap && s.cap.h, 0);
        // Мудрец (to=1) стоит на конвое с 2 ОД — DM должен разрешить перехват!
        s.heroes[1].node = M.captiveInfo(s).node; s.ap[1] = 2; s.heroes[1].army = { t1: 30 };
        const sc = NDAI.resolveDmScene(s);
        const icCh = sc.choices.find(c => c.id === 'cap_intercept');
        assert.ok(icCh && icCh.label.includes('Перехватить конвой') && icCh.stake.includes('Мудрец'), 'DM предлагает спасение Мудрецом, а не самим пленным Воителем: ' + (icCh && icCh.stake));
        // Дипломатия Рассеянности (1) занята, но Лень (0) свободна → обмен должен быть доступен!
        s.res.g = 50; s.res['in'] = 5; s.dp = { 1: 'sabotage' };
        const sc2 = NDAI.resolveDmScene(s);
        const exCh = sc2.choices.find(c => c.id === 'cap_exchange');
        assert.equal(exCh.disabled, false, 'cap_exchange проверяет дипломатию фракции пленника (0), а не 1');
        // Динамический текст DM для Плена 2.0 (без «Плен Мудреца» и без голоса пленного Воителя) + кнопка ручной засады cap-tw
        assert.match(sc2.actLabel, /Плен: Воитель/);
        assert.equal(sc2.voices.some(v => v.h === 0), false, 'пленный Воитель не говорит в совете');
        const prevBui = globalThis.NDC3BattleUI, prevNav = globalThis.navigator;
        globalThis.NDC3BattleUI = { openConvoy: () => true };
        Object.defineProperty(globalThis, 'navigator', { value: { webdriver: false }, configurable: true });
        try {
            const html = NDAI.dmCardHtml(s);
            assert.ok(html.includes('data-c3="cap-tw"'), 'в карточке DM при плене доступна ручная Засада (cap-tw)');
            assert.equal(html.includes('Плен Мудреца'), false, 'для плена Воителя не показывается текст Мудреца');
        } finally {
            globalThis.NDC3BattleUI = prevBui;
            if (prevNav !== undefined) Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
        }
        // Засада на конвой на узле с Немезидой не подмешивает мутатор Немезиды
        s.nem = { [M.captiveInfo(s).node]: { f: 0, mut: 'iron', lvl: 2, gold: 40 } };
        const btConvNem = B.createBattle(s, 1, M.captiveInfo(s).node, null, [], { mode: 'convoy' });
        assert.equal(btConvNem.nemesis, null, 'конвой не перенимает мутатор Немезиды');
    } finally {
        globalThis.NeuroDeckC3Data = prevD; globalThis.NeuroDeckC3Model = prevM;
    }
});

test('Волна 2.6 (регресс 3.17.2): защита bargain от перезаписи Послом + без двойного bumpStance в DM Плене + Плен 2.0 trust/chronicle', () => {
    // 1. Соратник Посол (+2) не может перезаписать dp[f]='bargain' (Тихая уступка)
    const sb = fresh();
    sb.pend.s[0] = 10; sb.res.g = 200; sb.res['in'] = 10;
    M.adjustHeroTrust(sb, { 3: 2 });
    assert.equal(M.acceptBargain(sb, 'gloom').ok, true);
    assert.equal(M.diploCanAct(sb, 0), false, 'bargain не должен перезаписываться 2-м слотом Посла');
    assert.equal(M.diploSabotage(sb, 0).ok, false);
    assert.equal(sb.dp[0], 'bargain');

    // 2. Карта 1 Плен Мудреца через DM cap_exchange даёт ровно +1 guile (без двойного бампа!)
    const NDAI = require('../js/ai-oracle.js');
    const LORE = require('../config/c3-dm-lore.v1.json');
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    const lsMap = new Map();
    try {
        global.localStorage = { getItem: k => lsMap.has(k) ? lsMap.get(k) : null, setItem: (k, v) => lsMap.set(k, String(v)), removeItem: k => lsMap.delete(k), clear: () => lsMap.clear() };
        global.NeuroDeckC3Data = D; global.NeuroDeckC3Model = M;
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        NDAI.setDmLore(LORE);

        const s1 = fresh(); s1.seen = '1'.repeat(s1.seen.length);
        s1.heroes[1].node = 9; s1.ap[1] = 2; M.engage(s1, 1, 10, null);
        s1.res.g = 100; s1.res['in'] = 5;
        global.NDC3 = { getState: () => s1 };
        NDAI.resetCampaignStory();
        NDAI.init({ getDayKey: () => s1.day, dmExec: (cid) => { if (cid === 'cap_exchange') { const r = M.exchangeCaptive(s1); if (r.ok) { NDAI.onCaptivityResolved('exchange', 1); return { ok: true, resolvedCaptivity: true }; } } return { ok: true }; } });
        assert.equal(NDAI.chooseDmOption('cap_exchange'), true);
        assert.equal(M.rulerStance(s1).guile, 1, 'стойка guile увеличена строго на 1, не на 2');
        assert.equal(M.canAdoptDoctrine(s1), false, '1 обмен не должен преждевременно открывать Доктрину');

        // 3. Карта 2 Плен Воителя (capH=0) через DM cap_exchange обновляет s.dtr и летопись, не затирая sageFate!
        const s2 = fresh({ mp: 2, cyc: 1 }); s2.seen = '1'.repeat(s2.seen.length);
        s2.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s2.res.g = 100; s2.res['in'] = 5;
        global.NDC3 = { getState: () => s2 };
        NDAI.resetCampaignStory();
        NDAI.init({ getDayKey: () => s2.day, dmExec: (cid) => { if (cid === 'cap_exchange') { const r = M.exchangeCaptive(s2); if (r.ok) { NDAI.onCaptivityResolved('exchange', 0); return { ok: true, resolvedCaptivity: true }; } } return { ok: true }; } });
        assert.equal(NDAI.chooseDmOption('cap_exchange'), true);
        assert.equal(M.heroTrust(s2, 3), 1, 'доверие Посла +1 при обмене на Карте 2');
        assert.equal(NDAI.getDmMemory().sageFate, '', 'sageFate не загрязнён пленом Воителя');
        assert.ok(NDAI.getDmMemory().facts.some(f => f.text.includes('Воитель')), 'факт об освобождении Воителя записан в летопись');
    } finally {
        global.localStorage = prevLS; global.NDC3 = prevNDC3; global.NeuroDeckC3Model = prevM; global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
    }
});

test('Волна 2.7 (регресс 3.17.3): отбитый DM-перехват не лочит карточку, единый спасатель, динамика имён/Посла, diploCanAct и fallback captiveInfo', () => {
    const NDAI = require('../js/ai-oracle.js');
    const LORE = require('../config/c3-dm-lore.v1.json');
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator, prevBui = global.NDC3BattleUI;
    const lsMap = new Map();
    try {
        global.localStorage = { getItem: k => lsMap.has(k) ? lsMap.get(k) : null, setItem: (k, v) => lsMap.set(k, String(v)), removeItem: k => lsMap.delete(k), clear: () => lsMap.clear() };
        global.NeuroDeckC3Data = D; global.NeuroDeckC3Model = M;
        global.NDC3BattleUI = { openConvoy: () => true };
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        NDAI.setDmLore(LORE);

        // 1. captiveInfo corrupt fallback: c.h === 0 с битым/пустым to не редиректит на себя
        const sCor = fresh({ mp: 2, cyc: 1 });
        sCor.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 0 };
        assert.equal(M.captiveInfo(sCor).to, 1, 'битый to=0 при h=0 откатывается к (h+1)%4 = 1');
        delete sCor.cap.to;
        assert.equal(M.captiveInfo(sCor).to, 1, 'отсутствующий to при h=0 не откатывается к 0');
        sCor.cap = { h: 3, n: 28, rt: [28, 31], st: 0, left: 3, to: 3 };
        assert.equal(M.captiveInfo(sCor).to, 0, 'битый to=3 при h=3 откатывается к 0');

        // 2. Единый выбор спасателя (captiveRescuer): ci.to недоступен, Подвижник (h=2) рядом с конвоем → и DM cap_intercept, и cap-tw выбирают Подвижника
        const s = fresh({ mp: 2, cyc: 1 }); s.seen = '1'.repeat(s.seen.length);
        s.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s.heroes[1].node = 8; s.ap[1] = 0; // Мудрец (to) далеко и без ОД
        s.heroes[2].node = 4; s.ap[2] = 2; s.heroes[2].army = { t1: 1 }; // Подвижник на конвое, но слишком слаб (проиграет перехват)
        s.res.g = 100; s.res['in'] = 5;
        global.NDC3 = { getState: () => s };
        NDAI.resetCampaignStory();
        assert.equal(M.captiveRescuer(s).h, 2, 'captiveRescuer находит Подвижника, когда ci.to не может перехватить');
        const scPick = NDAI.resolveDmScene(s);
        const icCh = scPick.choices.find(c => c.id === 'cap_intercept');
        assert.ok(icCh.label.includes('Перехватить конвой') && icCh.stake.includes('Подвижник'), 'cap_intercept выбрал Подвижника: ' + icCh.stake);
        const cardHtml = NDAI.dmCardHtml(s);
        assert.ok(cardHtml.includes('data-c3="cap-tw" data-h="2"') && cardHtml.includes('Подвижник'), 'cap-tw совпадает по спасателю с cap_intercept');

        // 3. Отбитый DM-автоперехват (cr.win === false): НЕ лочит dm.seen.cap_ambush, НЕ начисляет trust/stance, оставляет обмен доступным!
        NDAI.init({
            getDayKey: () => s.day,
            dmExec: (cid) => {
                if (cid === 'cap_intercept') {
                    const pick = M.captiveRescuer(s);
                    const cr = M.interceptCaptive(s, pick.h);
                    return { ok: true, resolvedCaptivity: Boolean(cr && cr.win) };
                }
                if (cid === 'cap_exchange') {
                    const er = M.exchangeCaptive(s);
                    if (er.ok) { NDAI.onCaptivityResolved('exchange', 0); return { ok: true, resolvedCaptivity: true }; }
                    return { ok: false };
                }
                return { ok: true };
            }
        });
        assert.equal(NDAI.chooseDmOption('cap_intercept'), true);
        assert.ok(s.cap, 'после отбитого перехвата герой всё ещё в плену');
        assert.equal(NDAI.getDmMemory().seen.cap_ambush, undefined, 'отбитый перехват НЕ блокирует сцену cap_ambush');
        assert.deepEqual(M.rulerStance(s), { iron: 0, guile: 0, vow: 0 }, 'отбитый перехват НЕ начисляет стойку');
        assert.equal(M.heroTrust(s, 0), 0, 'отбитый перехват НЕ начисляет доверие');
        assert.equal(NDAI.resolveDmScene(s).resolved, '', 'карточка DM остаётся открытой для повтора или обмена');
        assert.equal(NDAI.chooseDmOption('cap_exchange'), true, 'после отбитого перехвата можно сразу выменять пленника');
        assert.equal(s.cap, undefined, 'обмен освободил героя');

        // 4. Динамические имена в DM на Карте 2+ (без хардкода «Путь Воителя» / «Путь Подвижника» / «Мудрец» / «Посол выменял «Посол»»)
        const sW = fresh({ mp: 2, cyc: 1 }); sW.seen = '1'.repeat(sW.seen.length);
        sW.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        sW.ap = [0, 0, 0, 0];
        global.NDC3 = { getState: () => sW };
        NDAI.resetCampaignStory();
        const scW = NDAI.resolveDmScene(sW);
        assert.equal(scW.choices.find(c => c.id === 'cap_intercept').label.includes('Воителя'), false, 'при плене Воителя нет «Путь Воителя»');
        assert.ok(scW.choices.find(c => c.id === 'cap_wait').stake.includes('Воитель вырвется сам'), 'cap_wait называет Воителя, не Мудреца');
        for (const ch of scW.choices) assert.equal(ch.fact.includes('Мудрец'), false, 'в fact нет хардкода Мудреца: ' + ch.fact);

        const sA = fresh({ mp: 2, cyc: 1 }); sA.seen = '1'.repeat(sA.seen.length);
        sA.cap = { h: 2, n: 20, rt: [20, 23], st: 0, left: 2, to: 3 };
        sA.ap = [0, 0, 0, 0];
        global.NDC3 = { getState: () => sA };
        NDAI.resetCampaignStory();
        const scA = NDAI.resolveDmScene(sA);
        const waitA = scA.choices.find(c => c.id === 'cap_wait');
        assert.equal(waitA.label.includes('Подвижника'), false, 'при плене Подвижника нет «Путь Подвижника»');
        assert.ok(waitA.stake.includes('Подвижник вырвется сам'));

        const sEmb = fresh({ mp: 2, cyc: 1 }); sEmb.seen = '1'.repeat(sEmb.seen.length);
        sEmb.cap = { h: 3, n: 28, rt: [28, 31], st: 0, left: 3, to: 0 };
        sEmb.res.g = 100; sEmb.res['in'] = 5;
        global.NDC3 = { getState: () => sEmb };
        NDAI.resetCampaignStory();
        const scEmb = NDAI.resolveDmScene(sEmb);
        assert.equal(scEmb.choices.find(c => c.id === 'cap_exchange').label.includes('Путь Посла'), false, 'при плене Посла нет «Путь Посла»');
        assert.equal(M.exchangeCaptive(sEmb).ok, true);
        assert.equal(sEmb.log.some(l => l.t.includes('Посол выменял')), false, 'в журнале нет «Посол выменял «Посол»»');
        NDAI.onCaptivityResolved('exchange', 3);
        assert.equal(NDAI.getDmMemory().facts.some(f => f.text.includes('Посол выменял')), false, 'в хронике DM нет «Посол выменял «Посол»»');

        // 5. Выравнивание exchangeCaptive и cap_exchange по diploCanAct (защита bargain + 2-й слот Посла dp2)
        const sDip = fresh({ mp: 2, cyc: 1 }); sDip.seen = '1'.repeat(sDip.seen.length);
        sDip.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        sDip.res.g = 100; sDip.res['in'] = 5;
        M.adjustHeroTrust(sDip, { 3: 2 }); // Соратник Посол (+2)
        sDip.dp = { 0: 'bargain' };
        global.NDC3 = { getState: () => sDip };
        NDAI.resetCampaignStory();
        assert.equal(NDAI.resolveDmScene(sDip).choices.find(c => c.id === 'cap_exchange').disabled, true, 'bargain блокирует cap_exchange');
        assert.equal(M.exchangeCaptive(sDip).reason, 'diplo', 'bargain блокирует exchangeCaptive');
        sDip.dp = { 0: 'sabotage' }; // Обычный слот занят, но у Соратника Посла есть 2-й слот!
        sDip.fac[0].sh = [2, 2, 2, 2, 2, 2, 2];
        const powSabBefore = M.facPower(sDip, 0);
        assert.equal(NDAI.resolveDmScene(sDip).choices.find(c => c.id === 'cap_exchange').disabled, false, '2-й слот Посла открывает cap_exchange');
        assert.equal(M.exchangeCaptive(sDip).ok, true, '2-й слот Посла разрешает exchangeCaptive');
        assert.equal(sDip.dp2, 1, 'обмен через 2-й слот Посла тратит s.dp2');
        assert.equal(sDip.dp[0], 'sabotage', 'обмен через 2-й слот НЕ затирает активный саботаж в s.dp[0]');
        assert.equal(M.facPower(sDip, 0), powSabBefore, 'ослабление натиска −20% от саботажа сохранено после выкупа');
        // Если dp2 уже потрачен — оба блокируют
        sDip.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        assert.equal(NDAI.resolveDmScene(sDip).choices.find(c => c.id === 'cap_exchange').disabled, true);
        assert.equal(M.exchangeCaptive(sDip).reason, 'diplo');

        // 6. Реальный спасатель в onCaptivityResolved + отсутствие дубля «Путь Посла» + К2+ стейджинг Мудреца + битый cap.h + sig по left
        const sRes = fresh({ mp: 2, cyc: 1 }); sRes.seen = '1'.repeat(sRes.seen.length);
        global.NDC3 = { getState: () => sRes };
        NDAI.resetCampaignStory();
        NDAI.onCaptivityResolved('intercept', 0, 2); // Подвижник (2) спас Воителя (0)
        assert.deepEqual([0, 1, 2, 3].map(i => M.heroTrust(sRes, i)), [1, 0, 1, 0], 'доверие получает реальный спасатель (Подвижник), а не Мудрец');
        assert.ok(NDAI.getDmMemory().facts.slice(-1)[0].text.includes('Подвижник'), 'факт называет реального спасателя');

        const sResSage = fresh({ mp: 2, cyc: 1 }); sResSage.seen = '1'.repeat(sResSage.seen.length);
        global.NDC3 = { getState: () => sResSage };
        NDAI.resetCampaignStory();
        NDAI.onCaptivityResolved('intercept', 1, 2); // На К2+ Подвижник (2) спас Мудреца (1)
        assert.deepEqual([0, 1, 2, 3].map(i => M.heroTrust(sResSage, i)), [0, 1, 1, 0], 'при спасении Мудреца Подвижником доверие получает Подвижник, а не Воитель');
        assert.equal(NDAI.getDmMemory().facts.slice(-1)[0].text.includes('Воитель'), false, 'факт не приписывает спасение Воителю');

        // Плен Подвижника (h=2, to=3): нет двух кнопок «🤝 Путь Посла»
        assert.equal(scA.choices.find(c => c.id === 'cap_intercept').label.includes('Путь Посла'), false, 'cap_intercept не дублирует «Путь Посла» с cap_exchange');
        assert.ok(scA.choices.find(c => c.id === 'cap_intercept').label.startsWith('⚔'), 'cap_intercept сохраняет боевую иконку ⚔');

        // Карта 2+ плен Мудреца на дальнем узле 28: стейджинг по shortestPath <= 2 (без телепорта от Обелиска 2!) и голоса без Обелиска
        const sM2Sage = fresh({ mp: 2, cyc: 1 }); sM2Sage.seen = '1'.repeat(sM2Sage.seen.length);
        sM2Sage.cap = { h: 1, n: 28, rt: [28, 30, 31], st: 0, left: 3, to: 2 };
        sM2Sage.heroes[0].node = 2; sM2Sage.ap[0] = 3; // Обелиск Тела — 5 шагов от узла 28!
        sM2Sage.heroes[3].node = 25; sM2Sage.ap[3] = 3; // 2 шага от узла 28
        assert.equal(M.canInterceptCaptive(sM2Sage, 0).ok, false, 'на К2+ герой у Обелиска (5 шагов) не телепортируется к конвою Мудреца на 28');
        assert.equal(M.canInterceptCaptive(sM2Sage, 3).ok, true, 'на К2+ герой в 2 шагах от конвоя Мудреца может перехватить');
        global.NDC3 = { getState: () => sM2Sage };
        NDAI.resetCampaignStory();
        assert.equal(NDAI.resolveDmScene(sM2Sage).voices.some(v => v.text.includes('Обелиску')), false, 'голоса на К2+ при плене Мудреца не зовут к Обелиску');

        // Битый s.cap без h не даёт пленнику перехватывать себя и безопасно обменивается
        const sBadH = fresh(); sBadH.res.g = 100; sBadH.res['in'] = 5;
        sBadH.cap = { n: 10, rt: [10, 12, 15], st: 0, left: 3 };
        sBadH.heroes[1].node = 10; sBadH.ap[1] = 2;
        assert.equal(M.canInterceptCaptive(sBadH, 1).ok, false, 'при битом s.cap без h пленник не перехватывает сам себя');
        assert.equal(M.exchangeCaptive(sBadH).ok, true, 'exchangeCaptive безопасно обрабатывает битый s.cap без h');

        // sig кеша DM обновляется при уменьшении left на последнем узле 2-узлового маршрута
        const sSig = fresh({ mp: 2, cyc: 1 }); sSig.seen = '1'.repeat(sSig.seen.length);
        sSig.cap = { h: 0, n: 7, rt: [4, 7], st: 1, left: 2, to: 1 };
        global.NDC3 = { getState: () => sSig };
        NDAI.resetCampaignStory();
        const sig2 = NDAI.resolveDmScene(sSig).sig;
        sSig.cap.left = 1;
        assert.notEqual(NDAI.resolveDmScene(sSig).sig, sig2, 'sig DM-кеша обновляется при смене оставшихся дней плена');
    } finally {
        global.localStorage = prevLS; global.NDC3 = prevNDC3; global.NeuroDeckC3Model = prevM; global.NeuroDeckC3Data = prevD; global.NDC3BattleUI = prevBui;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
    }
});
