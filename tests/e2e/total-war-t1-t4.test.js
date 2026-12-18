// 3.6 Total War (Т1–Т4): E2E проверка на 390×844 — стойки армий, осада с тараном,
// интерактивный 3-фланговый фазовый бой (#c3TwBattle), указы провинций, дипломатия, 0px переполнения и тап-цели ≥ 44px.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function initStorage(seedJson) {
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', seedJson);
}

test('Total War Т1–Т4: стойки, осада, 3-фланговый фазовый бой, указы и дипломатия без переполнения на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [{ id: 1, name: 'Бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 }];
    await page.addInitScript(initStorage, JSON.stringify(s));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1. Подготовка состояния: герой Тела рядом с Оплотом Лени (узел 5 → 7), шахта Тела своя (указ открыт), золото/влияние для дипломатии
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.own = st.own.slice(0, 2) + '1' + st.own.slice(3);
        st.heroes[0].node = 5;
        st.ap[0] = 6;
        st.res.g = 450;
        st.res['in'] = 10;
        st.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 2, t5: 1 };
        renderCampaign3();
    });

    // 3.8 Хардкор: чип ежедневного жалования элите (💸 −X/д) виден при наличии элиты t3–t7
    await expect(page.locator('.c3-upk')).toBeVisible();

    // Высота вкладки по умолчанию ≤ 2110 px и 0 px горизонтального переполнения
    const metrics0 = await page.evaluate(() => ({
        h: document.getElementById('view-strongholds').scrollHeight,
        ov: document.documentElement.scrollWidth - document.documentElement.clientWidth
    }));
    expect(metrics0.h).toBeLessThanOrEqual(2110);
    expect(metrics0.ov).toBeLessThanOrEqual(0);

    // 2. Т3 Стойка армии: клик по узлу героя (5) → выбрать «Засада» (0 ОД)
    await page.locator('.c3-node[data-n="5"]').click();
    await expect(page.locator('[data-c3="hero-st"][data-st="ambush"]')).toBeVisible();
    await page.locator('[data-c3="hero-st"][data-st="ambush"]').click();
    await expect(page.locator('[data-c3="hero-st"][data-st="ambush"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.c3-node[data-n="5"] .c3-sbadge')).toContainText('🌲');

    // 3. Т3/Т11 Разведка + Осада Оплота Лени (7) с выбором проекта «Таран» → 1 ОД, затем «⚔ Командовать боем»
    await page.locator('.c3-node[data-n="7"]').click();
    await expect(page.locator('[data-c3="scout"][data-n="7"]')).toBeVisible();
    await page.locator('[data-c3="scout"][data-n="7"]').click();
    await expect(page.locator('.c3-scoutgrid')).toBeVisible();
    await expect(page.locator('[data-c3="siege-on"][data-eq="ram"]')).toBeVisible();
    await expect(page.locator('[data-c3="siege-on"][data-eq="tower"]')).toBeVisible();
    await expect(page.locator('[data-c3="siege-on"][data-eq="sap"]')).toBeVisible();
    await page.locator('[data-c3="siege-on"][data-eq="ram"]').click();
    await expect(page.locator('.c3-siegebar')).toBeVisible();

    // 4. Т1–Т2 + 3.8 Хардкор: открываем интерактивный театр Total War (видна способность командира Оплота)
    await page.locator('[data-c3="tw-open"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await expect(page.locator('#c3TwBattle .c3tw-bossab')).toBeVisible();
    await expect(page.locator('#c3TwBattle .c3tw-col')).toHaveCount(3);

    // Проверка 0px горизонтального скролла и тап-целей ≥ 44px внутри #c3TwBattle
    const twLayout = await page.evaluate(() => {
        const card = document.querySelector('#c3TwBattle .c3tw-card');
        const btns = Array.from(card.querySelectorAll('button')).filter((b) => b.offsetParent !== null);
        const small = btns.filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width < 43.5 || r.height < 43.5;
        }).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height));
        return { ov: card.scrollWidth - card.clientWidth, small };
    });
    expect(twLayout.ov).toBeLessThanOrEqual(0);
    expect(twLayout.small).toEqual([]);

    // Переставляем полк на правый фланг (2 тапа) + жмём пресет «Охват»
    await page.locator('#c3TwBattle [data-tw="pick"]').first().click();
    await page.locator('#c3TwBattle [data-tw="drop"][data-f="2"]').click();
    await page.locator('#c3TwBattle [data-tw="preset"][data-p="envelop"]').click();

    // Старт боя, применение фирменной способности полководца (Т8) и проход фаз до завершения
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    await expect(page.locator('#c3TwBattle [data-tw="ability"]')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="ability"]').click();
    await expect(page.locator('#c3TwBattle [data-tw="ability"]')).toBeDisabled();
    for (let step = 0; step < 3; step++) {
        const closeBtn = page.locator('#c3TwBattle [data-tw="close"]');
        if (await closeBtn.count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-grade')).toBeVisible();
    await expect(page.locator('#c3TwBattle [data-tw="close"]')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="close"]').click();
    await expect(page.locator('#c3TwBattle')).toHaveCount(0);

    // 5. Т4 Указ провинции, Т6 Арсенал войск и Т7 Муштра ветеранов в городе Тела (0)
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.heroes[0].node = 0; // возвращаем героя в город для проверки Муштры
        st.ux = [{ t1: 2, t2: 2 }, {}, {}, {}]; // после Муштры (+2 XP) достигнут 4 XP → ★
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="0"]').click();
    await expect(page.locator('[data-c3="drill"]')).toBeVisible();
    await page.locator('[data-c3="drill"]').click();
    await expect(page.locator('.c3-hline')).toContainText('★');
    await expect(page.locator('[data-c3="upgrade"][data-ug="wpn"]')).toBeVisible();
    await page.locator('[data-c3="upgrade"][data-ug="wpn"]').click();
    await page.locator('[data-c3="upgrade"][data-ug="arm"]').click();
    await expect(page.locator('.c3-hline')).toContainText('⚔I');
    await expect(page.locator('.c3-hline')).toContainText('🛡I');

    await expect(page.locator('[data-c3="edict"][data-ed="tax"]')).toBeVisible();
    await page.locator('[data-c3="edict"][data-ed="tax"]').click();
    await expect(page.locator('[data-c3="edict"][data-ed="none"]')).toHaveAttribute('aria-pressed', 'true');

    // 6. Т4 Дипломатия (Саботаж на Рассеянность f=1)
    await page.locator('details[data-k="fac"] summary').click();
    await expect(page.locator('[data-c3="sabotage"][data-f="1"]')).toBeVisible();
    await page.locator('[data-c3="sabotage"][data-f="1"]').click();
    await expect(page.locator('.c3-vcard[data-f="1"]')).toContainText('Саботаж проведён');

    // 7. Т8–Т14 Grand Campaign UI: Торговый путь, Наёмники, Черты, Знамёна трофеев, Подкрепление и Перехват авангарда
    await page.evaluate(() => {
        const st = NDC3.getState();
        // Соединяем города 0 и 8 дорогой игрока + ставим лагерь наёмников на узел 1 + добавляем черту + побеждённых боссов
        const path = NeuroDeckC3Model.shortestPath(0, 8).path;
        [0].concat(path).forEach((nid) => { st.own = st.own.slice(0, nid) + '1' + st.own.slice(nid + 1); });
        st.res.g = 500;
        st.mc = { n: 1, i: 0 };
        st.tr = [['unbroken'], [], [], []];
        st.dc = [1, 0, 0, 0];
        st.heroes[0].node = 0;
        if (typeof HERO !== 'undefined' && HERO.bosses) HERO.bosses.defeated = [1, 2];
        renderCampaign3();
    });
    await expect(page.locator('.c3-hline')).toContainText('Несломленный');
    // Узел 0 уже выбран на шаге 5 — кнопка открытия торгового пути 0-1 сразу видна в карточке города
    await expect(page.locator('[data-c3="trade-open"][data-rt="0-1"]')).toBeVisible();
    await page.locator('[data-c3="trade-open"][data-rt="0-1"]').click();
    await expect(page.locator('.c3-trdrow.is-open')).toContainText('+4 💰/д');

    // Наёмники на узле 1
    await page.evaluate(() => { NDC3.getState().heroes[0].node = 1; renderCampaign3(); });
    await page.locator('.c3-node[data-n="1"]').click();
    await expect(page.locator('[data-c3="merc-hire"]')).toBeVisible();
    await page.locator('[data-c3="merc-hire"]').click();
    await expect(page.locator('[data-c3="merc-hire"]')).toHaveCount(0);

    // Перехват авангарда (Т9) + знамёна трофеев (Т14) + подкрепление (Т8) в театре боя
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.fac[1].sh = [0, 0, 0, 0, 0, 1, 2];
        const fc = NeuroDeckC3Model.planForecast(st, 1);
        st.heroes[0].node = fc.node;
        st.heroes[1].node = NeuroDeckC3Model.ADJ[fc.node][0];
        st.heroes[0].army = { t1: 24, t2: 8, t3: 4 };
        st.ap[0] = 3;
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="' + (await page.evaluate(() => NDC3.getState().heroes[0].node)) + '"]').click();
    await expect(page.locator('.c3-detail [data-c3="defend"][data-f="1"]')).toBeVisible();
    await page.locator('.c3-detail [data-c3="defend"][data-f="1"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await expect(page.locator('#c3TwBattle .c3tw-reinf')).toBeVisible();
    await expect(page.locator('#c3TwBattle [data-tw="banner"][data-bn="valor"]')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="banner"][data-bn="valor"]').click();
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 3; step++) {
        const closeBtn = page.locator('#c3TwBattle [data-tw="close"]');
        if (await closeBtn.count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-grade')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="close"]').click();
});

test('Королевство 3.9: гарнизон города, крафт припасов, резерв + вывод в Фазе 2 и Оборона стен без переполнения на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [{ id: 1, name: 'Бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 }];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.heroes[0].node = 0;
        st.heroes[0].army = { t1: 12, t2: 6, t3: 4, t5: 2 };
        st.res.g = 200; st.res.kn = 8; st.res.wl = 8;
        st.ap[0] = 3;
        renderCampaign3();
    });

    // 1. Гарнизон города (−50% жалования) + Крафт полевого припаса (0 ОД)
    await page.locator('.c3-node[data-n="0"]').click();
    await expect(page.locator('.c3-garbox')).toBeVisible();
    await expect(page.locator('.c3-supcraft')).toBeVisible();
    await page.locator('[data-c3="gar-in"][data-tier="t5"]').click();
    expect(await page.evaluate(() => NDC3.getState().tg[0].t5)).toBe(1);
    await page.locator('[data-c3="craft-sup"][data-sp="counter"]').click();
    expect(await page.evaluate(() => NDC3.getState().ws[0])).toEqual(['counter']);

    // 2. Оборона стен + Тактический Резерв + Припас в бою на 390×844
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.fac[0].pl = [NeuroDeckC3Model.PLAN.ATK, 0];
        st.fac[0].sh = [0, 0, 0, 0, 0, 1, 2];
        st.ap[0] = 2;
        renderCampaign3();
    });
    await expect(page.locator('.c3-detail [data-c3="defend"][data-f="0"]')).toContainText('Оборона стен');
    await page.locator('.c3-detail [data-c3="defend"][data-f="0"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-title')).toContainText('Оборона стен');
    await expect(page.locator('#c3TwBattle [data-tw="supply"][data-sp="counter"]')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="supply"][data-sp="counter"]').click();

    // Убираем 1 полк в резерв
    await page.locator('#c3TwBattle [data-tw="pick"]').first().click();
    await expect(page.locator('#c3TwBattle [data-tw="to-res"]')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="to-res"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-resbox.is-filled')).toBeVisible();

    const ov = await page.evaluate(() => {
        const c = document.querySelector('#c3TwBattle .c3tw-card');
        return c.scrollWidth - c.clientWidth;
    });
    expect(ov).toBeLessThanOrEqual(0);

    await page.locator('#c3TwBattle [data-tw="start"]').click();
    await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    if (await page.locator('#c3TwBattle [data-tw="deploy-res"]').count()) {
        await page.locator('#c3TwBattle [data-tw="deploy-res"][data-f="0"]').click();
    }
    for (let step = 0; step < 3; step++) {
        if (await page.locator('#c3TwBattle [data-tw="close"]').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-grade')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="close"]').click();
});

test('Королевство 3.10: кризис, ранение + лекарь, ветки полководца, присяга полка, Немезида, Помодоро-залп и Кровавый контракт на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [{ id: 101, name: 'Утренний бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 }];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.heroes[0].node = 0;
        st.heroes[0].sk = 2;
        st.heroes[0].army = { t1: 12, t5: 2 };
        st.ux = [{ t5: 6 }, {}, {}, {}];
        st.wn = [{ id: 'concuss', d: 3, need: 2 }, null, null, null];
        st.crs = { id: 'black_winter', left: 2 }; st.crsd = 1;
        st.nem = { '7': { f: 0, mut: 'iron', lvl: 2, gold: 60 } };
        st.stk[0] = 3;
        st.pb = 1;
        st.res.g = 200;
        renderCampaign3();
    });

    // 1. Кризис, Ранение + Лекарь, Ветка специализации, Присяга полка
    await expect(page.locator('.c3-crisisbar')).toBeVisible();
    await page.locator('.c3-node[data-n="0"]').click();
    await expect(page.locator('.c3-specbox')).toBeVisible();
    await page.locator('[data-c3="choose-spec"][data-br="b"]').click();
    expect(await page.evaluate(() => NDC3.getState().sp[0])).toBe('b');

    await expect(page.locator('[data-c3="heal-wound"]')).toBeVisible();
    await page.locator('[data-c3="heal-wound"]').click();
    expect(await page.evaluate(() => NDC3.getState().wn)).toBeUndefined();

    await expect(page.locator('.c3-oathbox')).toBeVisible();
    await page.locator('[data-c3="swear-oath"]').first().click();
    expect(await page.evaluate(() => NDC3.getState().po.cid)).toBe(101);

    // 2. Немезида (уязвимость вскрыта) + Помодоро-залп по Оплоту 7
    await page.locator('.c3-node[data-n="7"]').click();
    await expect(page.locator('.c3-nembox')).toContainText('Уязвим');
    const gBefore = await page.evaluate(() => NDC3.getState().gar[7]);
    await page.locator('[data-c3="pomo-barrage"][data-n="7"]').click();
    expect(await page.evaluate(() => NDC3.getState().gar[7])).toBeLessThan(gBefore);

    // 3. Кровавый контракт в панели фракций + 0px переполнения
    await page.locator('details[data-k="fac"] summary').click();
    await page.locator('[data-c3="blood-con"][data-f="0"]').click();
    await expect(page.locator('.c3-vcard[data-f="0"]')).toContainText('Кровавый контракт');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ov).toBeLessThanOrEqual(0);
});

test('Королевство 3.11: живая карта (Немезида/ранение/торговый путь/зима), сводка штаба, 3 вкладки города, бейдж на Колоде и «Разбор боя» на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Утренний бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 },
        { id: 102, name: 'Чтение 30 мин', rank: 'A', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 1, totalCompletions: 6, daysActive: 4 }
    ];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.wk = 6; // зима
        st.heroes[0].node = 0;
        st.heroes[0].army = { t1: 14, t5: 3 };
        st.ap[0] = 3;
        st.wn = [{ id: 'concuss', d: 3, need: 2 }, null, null, null];
        st.sup = [0, 3, 3, 3];
        st.nem = { '7': { f: 0, mut: 'iron', lvl: 2, gold: 60 } };
        st.po = { h: 0, tier: 't5', cid: 101, cname: 'Утренний бег', miss: 0 };
        st.kcon = { f: 1, done: 1, wk: st.wk };
        // Открываем торговый путь 0-1 (между городами Тела и Разума)
        const own = st.own.split('');
        for (let id = 0; id <= 15; id++) { if (id !== 7) { own[id] = '1'; st.gar[id] = 0; } }
        st.own = own.join('');
        st.trd = ['0-1'];
        renderCampaign3();
    });

    // 1. Живая карта: зима, торговая линия, бейдж Немезиды ☠, бейдж ранения 🩸, умная сводка
    await expect(page.locator('.c3-map[data-season="winter"]')).toBeVisible();
    await expect(page.locator('.c3-trdline[data-rt="0-1"]')).toBeVisible();
    await expect(page.locator('.c3-node[data-n="7"] .c3-nembadge')).toBeVisible();
    await expect(page.locator('.c3-node[data-n="0"] .c3-wbadge')).toBeVisible();
    await expect(page.locator('.c3-brief')).toBeVisible();

    // 2. 3-вкладочный штаб города: inline + полноэкранный #c3Town
    await page.locator('.c3-node[data-n="0"]').click();
    await expect(page.locator('.c3-detail .c3-ttabs')).toBeVisible();
    await page.locator('.c3-detail [data-c3="town-tab"][data-tab="armory"]').click();
    await expect(page.locator('.c3-detail .c3-armgrid')).toBeVisible();
    await expect(page.locator('.c3-detail .c3-garbox')).toHaveCount(0);

    await page.locator('[data-c3="town-open"][data-town="0"]').click();
    await expect(page.locator('#c3Town .c3-ttabs .c3-ttab')).toHaveCount(3);
    await expect(page.locator('#c3Town .c3-garbox')).toBeVisible();
    await page.locator('#c3Town [data-c3="town-tab"][data-tab="power"]').click();
    await expect(page.locator('#c3Town .c3-trdlist')).toBeVisible();
    await page.locator('#c3Town [data-c3="town-close"]').click();

    // 3. Живые военные бейджи на карточках в «Колоде» (Присяга + Контракт)
    await page.locator('.bnav-btn[data-view="deck"]').click();
    await expect(page.locator('.card-war-tag')).toHaveCount(2);
    await expect(page.locator('.card-war-tag').first()).toContainText('Присяга');
    await expect(page.locator('.card-war-tag').nth(1)).toContainText('Контракт');

    // 4. «Разбор боя» в Фазе 4 боя Total War + 0px переполнения
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.heroes[0].node = 5;
        st.heroes[0].army = { t1: 40, t5: 8 };
        st.ap[0] = 3;
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="7"]').click();
    await page.locator('[data-c3="tw-open"][data-n="7"]').click();
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle .c3tw-break').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-break')).toBeVisible();
    await page.locator('#c3TwBattle .c3tw-break > summary').click();
    await expect(page.locator('#c3TwBattle .c3tw-break-list li').first()).toBeVisible();
    const ov = await page.evaluate(() => {
        const c = document.querySelector('#c3TwBattle .c3tw-card');
        return Math.max(c.scrollWidth - c.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    expect(ov).toBeLessThanOrEqual(0);
    await page.locator('#c3TwBattle [data-tw="close"]').click();
});

test('Королевство 3.12: перековка реликвий 3→1, сеты экипировки, Военная Летопись в Дневнике, Биом Карты 2 и Гранд-штурм Цитадели на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Утренний бег', rank: 'AAA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 5, totalCompletions: 24, daysActive: 14 },
        { id: 102, name: 'Чтение 30 мин', rank: 'AAA', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 4, totalCompletions: 18, daysActive: 12 }
    ];
    s.inventory = {
        backpack: [
            { uid: 'bp_1', id: 'capeShadows', name: 'Плащ Теней', icon: '🧣', rank: 'A', slot: 'cape', type: 'Плащ', category: 'armor', reqLevel: 6, lore: 'Тест', bonuses: [{ stat: 'wil', value: 5, label: '🧘 Воля' }] },
            { uid: 'bp_2', id: 'chestVirtue', name: 'Кираса Доблести', icon: '🧥', rank: 'A', slot: 'chest', type: 'Нагрудник', category: 'armor', reqLevel: 6, lore: 'Тест', bonuses: [{ stat: 'end', value: 8, label: '🛡 Стойкость' }] },
            { uid: 'bp_3', id: 'ringInsight', name: 'Кольцо Прозрения', icon: '💎', rank: 'A', slot: 'ring2', type: 'Кольцо', category: 'accessory', reqLevel: 6, lore: 'Тест', bonuses: [{ stat: 'int', value: 5, label: '🧠 Интеллект' }] }
        ],
        equipped: {
            head: null, amulet: null, chest: null, cape: null, ring1: null, ring2: null, boots: null,
            weapon: { uid: 'eq_w', id: 'swordDiscipline', name: 'Меч Дисциплины', icon: '⚔', rank: 'A', slot: 'weapon', type: 'Оружие', category: 'weapon', reqLevel: 6, lore: 'Тест', bonuses: [{ stat: 'str', value: 5, label: '⚔ Сила' }] },
            shield: { uid: 'eq_s', id: 'shieldWill', name: 'Щит Воли', icon: '🛡', rank: 'A', slot: 'shield', type: 'Щит', category: 'armor', reqLevel: 6, lore: 'Тест', bonuses: [{ stat: 'end', value: 6, label: '🛡 Стойкость' }] }
        },
        maxSlots: 30
    };
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // Настраиваем Карту 2 с биомом frost_march, ресурсами для перековки, Немезидой в летописи и 3 героями у Цитадели
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0; st.mp = 2; st.bio = 'frost_march'; st.wk = 4; st.nemk = 3;
        st.res.g = 120; st.res.st = 10;
        st.sp = ['a', null, 'b', null];
        st.sc2 = ['bane', null, null, null];
        st.heroes[0].node = 7;  st.heroes[0].army = { t1: 18, t5: 4 }; st.ap[0] = 3;
        st.heroes[1].node = 15; st.heroes[1].army = { t1: 14, t5: 3 };
        st.heroes[2].node = 23; st.heroes[2].army = { t1: 14, t4: 3 };
        NDC3.syncRelics(false);
        renderCampaign3();
    });

    // 1. Кузница Реликвий (3×A → S за 30💰 3⚒) и Сет Осадника во вкладке Оружейная
    await page.locator('.bnav-btn[data-view="hero"]').click();
    await page.locator('#view-hero .nd-subtab[data-view="inv"]').click();
    await expect(page.locator('.c3-setpill')).toContainText('Сет Осадника');
    await expect(page.locator('[data-action="reforge-relics"][data-rank="A"]')).toBeVisible();
    await page.locator('[data-action="reforge-relics"][data-rank="A"]').click();
    expect(await page.evaluate(() => INVENTORY.backpack.length)).toBe(1);
    expect(await page.evaluate(() => INVENTORY.backpack[0].rank)).toBe('S');
    expect(await page.evaluate(() => NDC3.getState().res.st)).toBe(7);

    // 2. Военная Летопись в «Дневнике»
    await page.locator('.bnav-btn[data-view="stats"]').click();
    await expect(page.locator('.c3-chron-panel')).toBeVisible();
    await expect(page.locator('.c3-chron-panel')).toContainText('Ледяной рубеж');
    await expect(page.locator('.c3-chron-panel')).toContainText('Утренний бег');

    // 3. Биом Карты 2 и Гранд-штурм Цитадели (2 подкрепления + 3 фазы Владыки) без переполнения
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.c3-biomebar')).toContainText('Ледяной рубеж');
    await expect(page.locator('.c3-map[data-biome="frost_march"]')).toBeVisible();
    await page.locator('.c3-node[data-n="32"]').click();
    await expect(page.locator('.c3-detail')).toContainText('Гранд-штурм');
    await page.locator('[data-c3="tw-open"][data-n="32"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-reinf')).toHaveCount(2);
    await expect(page.locator('#c3TwBattle')).toContainText('Стена Бездны');
    const ov = await page.evaluate(() => {
        const c = document.querySelector('#c3TwBattle .c3tw-card');
        return Math.max(c.scrollWidth - c.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    expect(ov).toBeLessThanOrEqual(0);
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle [data-tw="close"]').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-break')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="close"]').click();
});

test('Королевство 3.13: Зеркало Порока, Живая Фокус-осада и Дуэль Чести с Призраком Прошлого Себя на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Утренний бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 4, totalCompletions: 20, daysActive: 10 }
    ];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0; st.mp = 2; st.bio = 'frost_march'; st.wk = 2;
        st.amb = { f: 0, wd: 4, brk: 0 };
        st.mww = 16;
        st.gh = { mp: 1, wk: 9, h: 0, army: { t1: 12, t5: 2 }, pow: 140, lw: [0, 1, 2, 3, 5], pillar: 'Утренний бег', beaten: 0 };
        st.heroes[0].node = 5; st.heroes[0].army = { t1: 45, t5: 6 };
        renderCampaign3();
    });

    // 1. Зеркало Порока на карте и бейдж «Слом проклятия» в Колоде
    await expect(page.locator('.c3-mirrorbar')).toContainText('Засада');
    await expect(page.locator('.c3-ghostbar')).toContainText('Призрак Карты 1');
    await page.locator('.bnav-btn[data-view="deck"]').click();
    await expect(page.locator('.card-war-tag')).toContainText('Слом проклятия');

    // 2. Живая Фокус-осада 25 мин на Оплоте 7 → лагерь осады → досрочное снятие (+0,5 тени)
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.locator('.c3-node[data-n="7"]').click();
    await page.locator('[data-c3="fs-start"][data-n="7"]').click();
    await expect(page.locator('#c3FocusSiege')).toBeVisible();
    await expect(page.locator('#c3FocusSiege .c3-fstimer')).toBeVisible();
    const ovFs = await page.evaluate(() => {
        const c = document.querySelector('#c3FocusSiege .c3-fscard');
        return c.scrollWidth - c.clientWidth;
    });
    expect(ovFs).toBeLessThanOrEqual(0);
    await page.locator('#c3FocusSiege [data-c3="fs-abort"]').click();
    await expect(page.locator('#c3FocusSiege')).toHaveCount(0);

    // 3. 3-фланговая Дуэль Чести с Призраком Прошлого Себя (0 ОД) + 0px переполнения
    await page.locator('[data-c3="ghost-duel"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-title')).toContainText('Дуэль Чести');
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle [data-tw="close"]').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await expect(page.locator('#c3TwBattle .c3tw-grade')).toBeVisible();
    const ovGh = await page.evaluate(() => {
        const c = document.querySelector('#c3TwBattle .c3tw-card');
        return Math.max(c.scrollWidth - c.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    expect(ovGh).toBeLessThanOrEqual(0);
    await page.locator('#c3TwBattle [data-tw="close"]').click();
    await expect(page.locator('.c3-ghostbar')).toContainText('Превзошёл себя');

    // 4. Военная Летопись в Дневнике показывает отвоёванный день и Призрака
    await page.locator('.bnav-btn[data-view="stats"]').click();
    await expect(page.locator('.c3-chron-panel')).toContainText('Отвоёванные дни');
    await expect(page.locator('.c3-chron-panel')).toContainText('Призрак Карты 1');
});

test('Королевство 3.14: ИИ-Советник NVIDIA (все 4 роли: Настройки, Советник, Живой ИИ-враг, Кузня-перековка, ИИ-Летописец) на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.route('https://mock-nd-ai.test/nd-ai/v1/oracle', async (route) => {
        const body = JSON.parse(route.request().postData() || '{}');
        const role = body.role;
        if (role === 'ping') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, auth: 'pin', remainingDay: 149 }) });
        }
        if (role === 'advisor') {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ok: true,
                    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
                    data: {
                        verdict: 'Фронт Тела проседает — возьми инициативу утром.',
                        habitAction: 'Сделай короткую версию «Утренний бег» прямо сейчас.',
                        mapMove: 'Штурмуй Оплот Тела, пока гарнизон ослаблен.',
                        weekOrder: 'Сталь куётся в трудные утра',
                        focusCardName: 'Утренний бег'
                    }
                })
            });
        }
        if (role === 'commander') {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ok: true,
                    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
                    data: {
                        taunt: 'Ты снова бросил бег в среду — мой строй ждёт твой левый фланг.',
                        orders: { 1: 'e_phalanx', 2: 'e_crush', 3: 'e_iron' },
                        reason: 'Ставка на стену мрака и давление центра.'
                    }
                })
            });
        }
        if (role === 'forge') {
            const h = (body.payload && body.payload.history) || [];
            if (!h.length) {
                return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { reply: 'В какой момент утра ты ломаешься?', ready: false, proposal: null } }) });
            }
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ok: true,
                    data: {
                        reply: 'Снижаем порог входа до 7 минут и ставим жёсткий триггер.',
                        ready: true,
                        proposal: { name: 'Разминка 7 мин', duration: 7, timeOfDay: 'утро', triggerRule: 'Сразу после стакана воды', why: 'Ломает барьер старта' }
                    }
                })
            });
        }
        if (role === 'spirit') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, model: 'nvidia/nemotron-3.5-bolt-e4b', data: { line: 'Оплот пал, и тень запомнила твою волю.' } }) });
        }
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_role' }) });
    });

    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Утренний бег', rank: 'AA', stat: 'str', meta: '⚔ 30 мин · утро', mastery: 0, masteryThreshold: 7, streak: 0, totalCompletions: 10, daysActive: 5 }
    ];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NDAI, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // 0. На чистом старте без настройки ИИ-элементы не рендерятся (0 px)
    await expect(page.locator('[data-action="ai-forge-card"]')).toHaveCount(0);

    // 1. Подключаем ИИ через #syncModal строкой URL|PIN (под свернутой секцией «Свой прокси»)
    await page.locator('[data-action="open-sync-modal"]').click();
    await page.locator('#ndAiSettingsBox .ndai-adv > summary').click();
    await page.fill('#ndAiUrl', 'https://mock-nd-ai.test/nd-ai|testpin123');
    await page.locator('[data-action="ai-save-test"]').click();
    await expect(page.locator('#ndAiStatus')).toContainText('Связь OK');
    await page.locator('[data-action="close-sync-modal"]').first().click();

    // 2. Роль 1: Совет Стратега в Штабе Королевства + 0 px переполнения
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0; st.heroes[0].node = 5; st.heroes[0].army = { t1: 45, t5: 8 }; st.ap[0] = 3;
        renderCampaign3();
    });
    await expect(page.locator('.ndai-advisor')).toContainText('Фронт Тела проседает');
    await expect(page.locator('[data-ndai="advisor-focus"]')).toContainText('Утренний бег');

    // 3. Роль 2 + Роль 4: Живой ИИ-враг в Total War + Живой Дух и Летописец
    await page.locator('.c3-node[data-n="7"]').click();
    await page.locator('[data-c3="tw-open"][data-n="7"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-ai-taunt')).toContainText('бросил бег в среду');
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle .c3tw-break').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await page.locator('#c3TwBattle .c3tw-break > summary').click();
    await expect(page.locator('#c3TwBattle .c3tw-break-list')).toContainText('Замысел ИИ-врага');
    await page.locator('#c3TwBattle [data-tw="close"]').click();

    // 4. Роль 3: Кузня Привычек с ИИ — диалог и перековка карточки в 1 клик
    await page.locator('.bnav-btn[data-view="deck"]').click();
    await page.locator('[data-action="ai-forge-card"][data-id="101"]').click();
    await expect(page.locator('#ndAiForgeModal')).toContainText('В какой момент утра');
    await page.locator('#ndAiForgeModal [data-ndai="forge-chip"]').first().click();
    await expect(page.locator('#ndAiForgeModal .ndai-proposal')).toContainText('Разминка 7 мин');
    await page.locator('#ndAiForgeModal [data-ndai="forge-apply"]').click();
    await expect(page.locator('#ndAiForgeModal')).not.toHaveClass(/is-open/);
    await expect(page.locator('.card-name').first()).toContainText('Разминка 7 мин');

    // 5. Роль 4: Военная Летопись показывает записи ИИ-Летописца + Девиз недели + 0 px переполнения
    await page.locator('.bnav-btn[data-view="stats"]').click();
    await expect(page.locator('.c3-chron-panel')).toContainText('Записи ИИ-Летописца');
    await expect(page.locator('.c3-chron-panel')).toContainText('Оплот пал');
    await expect(page.locator('.c3-chron-panel')).toContainText('Сталь куётся в трудные утра');
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ov).toBeLessThanOrEqual(0);
});

test('3.14.2 Фиксы прогона: сравнение 17.6 vs 18.0 и 18=18, Гнилоух X/100 с пояснением и подготовка Цитадели 4/5 на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Бег', rank: 'B', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 },
        { id: 102, name: 'Планка', rank: 'B', stat: 'end', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 },
        { id: 103, name: 'Растяжка', rank: 'B', stat: 'agi', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 }
    ];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NDC3BattleUI && window.NeuroDeckC3Battle, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1а. Дефект #1: Сталелитейная шахта (узел 2, gar=18) — точная ничья 18=18 (20 × 0.90)
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.heroes[0].node = 1;
        st.ap[0] = 5;
        for (let wk = 0; wk < 30; wk++) {
            st.wk = wk;
            if (NeuroDeckC3Model.nodeStance(st, 2) === 'ambush') break;
        }
        st.heroes[0].army = { t1: 10, t3: 0, t5: 0 };
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="2"]').click();
    await expect(page.locator('.c3-detail')).toContainText('ничья');
    await expect(page.locator('.c3-detail')).toContainText('нужно ≥ 19');
    await page.locator('[data-c3="atk"][data-n="2"]').click();
    await expect(page.locator('.c3-tactics')).toContainText('ничья');
    await page.locator('[data-c3="tac"][data-n="2"][data-i="none"]').click();
    await expect(page.locator('#c3Battle')).toContainText('Ничья по силе');
    await expect(page.locator('#c3Battle')).toContainText('+1');
    await page.locator('#c3Battle [data-c3="battle-close"]').click();

    // 1б. Дефект #1: округлённые равны (16 и 16), фактические различаются (16.0 vs 16.1 с тактикой Хитрость 10.5% от карточки B)
    await page.evaluate(() => {
        const st = NDC3.getState();
        for (let wk = 0; wk < 30; wk++) {
            st.wk = wk;
            if (NeuroDeckC3Model.nodeStance(st, 2) === 'onslaught') break;
        }
        delete st.wn; // сбрасываем случайное ранение от поражения в 1а (напр. concuss −10% в отдельные календарные даты)
        st.heroes[0].army = { t1: 8, t3: 0, t5: 0 }; // 16.0 vs 18 / 1.105 = 16.29 → round 16 vs 16 (симметричная Хитрость 3.15)
        st.ap[0] = 4;
        renderCampaign3();
    });
    await page.locator('[data-c3="atk"][data-n="2"]').click();
    const cunBtn = page.locator('.c3-tactics .c3-tac', { hasText: 'Хитрость' });
    await expect(cunBtn).toContainText('16.0 vs 16.3');
    await cunBtn.click();
    await expect(page.locator('#c3Battle')).toContainText('Фактическая сила');
    await expect(page.locator('#c3Battle')).toContainText('16.0');
    await expect(page.locator('#c3Battle')).toContainText('16.3');
    await page.locator('#c3Battle [data-c3="battle-close"]').click();

    // 2. Дефект #2: Гнилоух фаза «Заработать 100 💰» — прогресс X/100 и пояснение; доход Королевства не засчитывается
    await page.evaluate(() => {
        const gnil = window.BOSSES.find((b) => b.name && b.name.includes('Гнилоух'));
        const gIdx = gnil.phases.findIndex((p) => p.type === 'gold');
        HERO.bosses.activeNum = gnil.num;
        HERO.bosses.phase = gIdx;
        HERO.bosses.attemptDay = getMSKDayKey();
        dailyQuests.day = getMSKDayKey();
        dailyQuests.progress = { gold: 0 };
        NDC3.getState().res.g += 200;
        renderCampaign3();
    });
    await expect(page.locator('.c3-boss')).toContainText('0/100 💰');
    await expect(page.locator('.c3-boss')).toContainText('Доход городов и боевая добыча');
    await page.evaluate(() => { goldGain(35); renderCampaign3(); });
    await expect(page.locator('.c3-boss')).toContainText('35/100 💰');

    // 3. Темп после 4/5: Кольцо блокады + Подрыв стен на Цитадели + ручной Гранд-штурм на 390×844
    await page.evaluate(() => {
        const st = NDC3.getState();
        const own = st.own.split('');
        [7, 15, 23, 31].forEach((b, fi) => { own[b] = '1'; st.gar[b] = 0; st.fac[fi].dead = 1; });
        st.own = own.join('');
        st.heroes[0].node = 7; st.heroes[1].node = 15; st.heroes[2].node = 23;
        st.ap = [5, 5, 5, 0];
        st.res = { g: 200, st: 20, kn: 20, wl: 20, in: 20 };
        st.heroes[0].army = { t1: 30, t3: 10, t4: 6, t5: 8 };
        st.heroes[1].army = { t1: 12, t3: 6, t5: 3 };
        st.heroes[2].army = { t1: 12, t3: 6, t5: 3 };
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="32"]').click();
    await expect(page.locator('[data-c3="cit-seal"]')).toBeEnabled();
    await expect(page.locator('[data-c3="cit-blast"]')).toBeDisabled();
    await page.locator('[data-c3="cit-seal"]').click();
    await expect(page.locator('[data-c3="cit-seal"]')).toContainText('1/3');
    await page.locator('[data-c3="siege-on"][data-eq="tower"]').click();
    await expect(page.locator('[data-c3="cit-blast"]')).toBeEnabled();
    await page.locator('[data-c3="cit-blast"]').click();
    await expect(page.locator('[data-c3="cit-blast"]')).toContainText('Подорвано ✓');

    const ovMap = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ovMap).toBeLessThanOrEqual(0);

    await page.locator('[data-c3="tw-open"][data-n="32"]').click();
    await expect(page.locator('#c3TwBattle')).toContainText('Подготовка 4/5');
    const ovTw = await page.evaluate(() => {
        const c = document.querySelector('#c3TwBattle .c3tw-card');
        return c.scrollWidth - c.clientWidth;
    });
    expect(ovTw).toBeLessThanOrEqual(0);
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle .c3tw-break').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await page.locator('#c3TwBattle .c3tw-break > summary').click();
    await expect(page.locator('#c3TwBattle .c3tw-break-list')).toContainText('Блокада 1/3');
    await expect(page.locator('#c3TwBattle .c3tw-break-list')).toContainText('Подрыв стен');
    await page.locator('#c3TwBattle [data-tw="close"]').click();
});

test('3.14.2 Уточнения UI: оборона Цитадели, шаг vs маршрут с подсветкой и «Подвести итог дня» на 390×844', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    const s = seedSave();
    s.forged = [{ id: 101, name: 'Бег', rank: 'B', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 }];
    await page.addInitScript(initStorage, JSON.stringify(s));
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NeuroDeckC3Model, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1. Разъяснение обороны Цитадели: старт (база 2600 → сейчас 2600, эффект следующего оплота) и после 4/5 (1300 + тени)
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="32"]').click();
    await expect(page.locator('.c3-citdef')).toContainText('база 2600');
    await expect(page.locator('.c3-citdef')).toContainText('сейчас 2600');
    await expect(page.locator('.c3-citdef')).toContainText('Следующий оплот (осталось 4)');
    await expect(page.locator('.c3-citdef')).toContainText('1300');
    await expect(page.locator('.c3-citdef')).toContainText('910');

    await page.evaluate(() => {
        const st = NDC3.getState();
        const own = st.own.split('');
        [7, 15, 23, 31].forEach((b, fi) => { own[b] = '1'; st.gar[b] = 0; st.fac[fi].dead = 1; });
        st.own = own.join('');
        for (let i = 0; i < 20; i++) NeuroDeckC3Model.weakenLairOnRankUp(st, 'body');
        st.fac[0].sh = [2, 2, 0, 0, 0, 0, 0];
        renderCampaign3();
    });
    await expect(page.locator('.c3-citdef')).toContainText('гарнизон 1300 (−50%)');
    await expect(page.locator('.c3-citdef')).toContainText('тени ×');
    await expect(page.locator('.c3-citdef')).toContainText('Пассивный порог (1300) достигнут');

    // 2. Разделение цены одного клика и всего маршрута: соседний, дальний с частичным ОД + подсветка, нехватка на топь, путь до границы боя
    await page.evaluate(() => {
        const st = NDC3.getState();
        const own = st.own.split('');
        own[4] = '1'; st.gar[4] = 0;
        own[12] = '1'; st.gar[12] = 0;
        own[7] = '2'; st.gar[7] = 165; st.fac[0].dead = 0;
        st.own = own.join('');
        st.heroes[0].node = 0;
        st.ap[0] = 2;
        renderCampaign3();
    });
    // 2а) Соседний узел 1 (1 ОД)
    await page.locator('.c3-node[data-n="1"]').click();
    await expect(page.locator('[data-c3="go"]')).toContainText('Шаг до «дорога Тела»: 1 ОД');
    await page.locator('[data-c3="go"]').click();
    expect(await page.evaluate(() => ({ n: NDC3.getState().heroes[0].node, ap: NDC3.getState().ap[0] }))).toEqual({ n: 1, ap: 1 });

    // 2б) Дальний узел 12 (маршрут 3 ОД, но есть 1 ОД → кнопка на 1 шаг + подсветка всего маршрута и шага клика)
    await page.locator('.c3-node[data-n="12"]').click();
    await expect(page.locator('.c3-rtinfo')).toContainText('До «Застава»: 3 хода');
    await expect(page.locator('[data-c3="go"]')).toContainText('Шаг до «обелиск Тела»: 1 ОД');
    await expect(page.locator('.c3-route')).toHaveCount(1);
    await expect(page.locator('.c3-route-now')).toHaveCount(1);
    await page.locator('[data-c3="go"]').click();
    expect(await page.evaluate(() => ({ n: NDC3.getState().heroes[0].node, ap: NDC3.getState().ap[0] }))).toEqual({ n: 3, ap: 0 });

    // 2в) Нехватка ОД на первый шаг Топи (2 ОД, есть 1 ОД) → кнопка disabled с честной ценой 2 ОД
    await page.evaluate(() => { NDC3.getState().ap[0] = 1; renderCampaign3(); });
    await page.locator('.c3-node[data-n="5"]').click();
    await expect(page.locator('.c3-rtinfo')).toContainText('на шаг нужно 2 ОД');
    await expect(page.locator('[data-c3="go"]')).toContainText('Шаг до «топь Тела»: 2 ОД');
    await expect(page.locator('[data-c3="go"]')).toBeDisabled();

    // 2г) Путь до границы боя (вражеский узел 7: граница 4 за 1 ОД, всего со штурмом 2 ОД)
    await page.evaluate(() => { NDC3.getState().ap[0] = 4; renderCampaign3(); });
    await page.locator('.c3-node[data-n="7"]').click();
    await expect(page.locator('.c3-rtinfo')).toContainText('До границы («застава Тела»): 1 ход');
    await expect(page.locator('.c3-rtinfo')).toContainText('до «Оплот Лени»: 2 ОД');
    await expect(page.locator('[data-c3="go"]')).toContainText('Шаг до «застава Тела»: 1 ОД');
    await page.locator('[data-c3="go"]').click();
    expect(await page.evaluate(() => ({ n: NDC3.getState().heroes[0].node, ap: NDC3.getState().ap[0] }))).toEqual({ n: 4, ap: 3 });

    // 3. «Подвести итог дня»: не обещает закрытие действий или смену даты, указывает 00:00 МСК, дела после клика всё ещё дают ОД
    const eotRow = page.locator('.c3-lz').first();
    await expect(eotRow).toContainText('00:00 МСК');
    await expect(page.locator('[data-c3="eot"]')).toHaveText('📋 Подвести итог дня');
    await page.locator('[data-c3="eot"]').click();
    await expect(page.locator('[data-c3="eot"]')).toHaveText('Итог дня подведён ✓');
    await expect(eotRow).not.toContainText('Ход завершён');
    const gainedAfter = await page.evaluate(() => NDC3.onDeed({ kind: 'habit', stat: 'str', rank: 'B' }).gained);
    expect(gainedAfter).toBeGreaterThan(0);

    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ov).toBeLessThanOrEqual(0);
});
