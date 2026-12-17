// E2E-приёмка Волн 1–3 + 3.17.1 (Вестник Короны, DM 3.0 dtr/tr, Сделки, Последний приказ, Именные полки и Печать Призрака без window.prompt, Плен 2.0 и Железный Обет) на 390×844.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function makeProfile() {
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Бег 30 мин', rank: 'A', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 3, totalCompletions: 8, daysActive: 5 },
        { id: 102, name: 'Чтение 20 мин', rank: 'A', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 6, daysActive: 4 },
        { id: 103, name: 'Медитация', rank: 'B', stat: 'wil', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 4 }
    ];
    s.strongholds = [];
    s.army = { units: {}, week: 1 };
    return s;
}

function initStorage(opts) {
    if (opts.nonWebdriver) {
        try { Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true }); } catch (e) {}
    }
    if (sessionStorage.getItem('__ndW13Seed')) return;
    sessionStorage.setItem('__ndW13Seed', '1');
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', opts.seedJson);
    localStorage.setItem('neurodeck_gen', '1');
}

async function openMap(page, nonWebdriver) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initStorage, { seedJson: JSON.stringify(makeProfile()), nonWebdriver: !!nonWebdriver });
    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3 && window.NDC3BattleUI && window.NeuroDeckC3Model, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
}

test('Волны 1–3 UI: компактный Вестник Короны (5+ статусов → чипы ≥44px), DM 3.0 dtr+tr и Сделка переживают reload', async ({ page }) => {
    test.setTimeout(60000);
    await openMap(page, true);

    // Загружаем насыщенный стейт Карты 2 с 7 одновременными статусами + чертами героя (tr) + доверием DM (dtr) + кризисной сделкой Уныния
    await page.evaluate(() => {
        const s = NDC3.getState(), M = NeuroDeckC3Model;
        s.nw = 0; s.mp = 2; s.cyc = 1; s.bio = 'frost_march'; s.wk = 0;
        s.seen = '1'.repeat(s.seen.length);
        M.awardTrait(s, 0, 'guardian');
        M.adjustHeroTrust(s, { 0: 2, 2: -2 }); // Соратник Воитель + Раскол/Ультиматум Подвижника
        M.bumpStance(s, 'iron'); M.bumpStance(s, 'iron');
        M.adoptDoctrine(s, 'iron');
        s.trzn = { h: 0, tier: 't4', name: 'Железный Клинок', cid: 101, left: 2 };
        M.chooseBorderPact(s, 0);
        s.bp.on = 1;
        s.bcv = { f: 0, rt: [7, 4, 32], st: 1, left: 2 };
        s.gh = { mp: 1, wk: 9, h: 0, army: { t1: 12, t4: 2 }, pow: 140, lw: [0, 1, 2, 3, 5], pillar: 'Бег 30 мин', beaten: 0 };
        s.pend.s[0] = 10; // гарантированный натиск Лени → доступна сделка Уныния
        saveGameState();
        renderCampaign3();
    });

    // 1. Вестник Короны свёрнут в компактный режим (.is-compact): 2 верхние плашки + ряд чипов ≥ 44px, 0px overflow
    const strip = page.locator('.c3-herald-strip');
    await expect(strip).toHaveClass(/is-compact/);
    const chipMetrics = await page.evaluate(() => {
        const chips = [...document.querySelectorAll('.c3-herald-chips .c3-hchip')];
        return {
            cnt: chips.length,
            minH: Math.min(...chips.map((b) => Math.round(b.getBoundingClientRect().height))),
            stripH: Math.round(document.querySelector('.c3-herald-strip').getBoundingClientRect().height),
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
    });
    expect(chipMetrics.cnt).toBeGreaterThanOrEqual(4);
    expect(chipMetrics.minH).toBeGreaterThanOrEqual(44);
    expect(chipMetrics.overflow).toBeLessThanOrEqual(0);

    // Раскрытие по чипу показывает все плашки и кнопку «▲ Свернуть», а затем снова сворачивает
    await page.locator('.c3-herald-chips .c3-hchip.is-more').click();
    await expect(strip).not.toHaveClass(/is-compact/);
    await expect(page.locator('.c3-biomebar')).toBeVisible();
    await expect(page.locator('.c3-ghostbar[aria-label="Чёрный обоз"]')).toBeVisible();
    await expect(page.locator('.c3-ghostbar[aria-label="Призрак Прошлого Себя"]')).toBeVisible();
    const expandedH = await page.evaluate(() => Math.round(document.querySelector('.c3-herald-strip').getBoundingClientRect().height));
    expect(expandedH).toBeGreaterThan(chipMetrics.stripH + 100);
    await page.locator('[data-c3="herald-toggle"]').click();
    await expect(strip).toHaveClass(/is-compact/);

    // 2. Принимаем Железный Обет (нед. 1 Карты 2) и Сделку Уныния («Тихая уступка») в блоке Фракций
    await page.locator('[data-c3="iron-vow"]').click();
    await page.locator('.c3-facs[data-k="fac"] > summary').click();
    await expect(page.locator('[data-c3="brg-accept"][data-brg="gloom"]')).toBeVisible();
    await page.locator('[data-c3="brg-accept"][data-brg="gloom"]').click();

    // 3. Перезагрузка страницы: черты (s.tr), доверие (s.dtr), доктрина (s.doc), Железный Обет (s.im) и сделка (dp[0]='bargain') переживают sanitizeC3!
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    const persisted = await page.evaluate(() => {
        const s = NDC3.getState(), M = NeuroDeckC3Model;
        return {
            traits0: M.heroTraits(s, 0),
            trust0: M.heroTrust(s, 0),
            trust2: M.heroTrust(s, 2),
            doc: M.activeDoctrine(s),
            iron: M.isIronVow(s),
            dp0: s.dp && s.dp[0],
            fc0: M.planForecast(s, 0)
        };
    });
    expect(persisted.traits0).toEqual(['guardian']);
    expect(persisted.trust0).toBe(2);
    expect(persisted.trust2).toBe(-2);
    expect(persisted.doc).toBe('iron');
    expect(persisted.iron).toBe(true);
    expect(persisted.dp0).toBe('bargain');
    expect(persisted.fc0.out).toBe('broken');
    expect(persisted.fc0.why).toBe('bargain');
});

test('Волны 2–3 UI (Telegram Mini App safe): Именной полк и Печать Призрака через #c3PromptSheet (0 window.prompt), Последний приказ и Засада на конвой', async ({ page }) => {
    test.setTimeout(60000);
    await openMap(page, false);

    // Блокируем нативный window.prompt — его вызов мгновенно провалит тест!
    await page.evaluate(() => {
        window.prompt = function() { throw new Error('window.prompt запрещён в Telegram Mini App!'); };
        const s = NDC3.getState(), M = NeuroDeckC3Model;
        s.nw = 0; s.mp = 2; s.cyc = 1; s.bio = 'frost_march';
        s.seen = '1'.repeat(s.seen.length);
        s.heroes[0].node = 0; s.ap[0] = 4; s.heroes[0].army = { t1: 12, t4: 3 };
        M.grantUnitXp(s, 0, 5); // ★ на полках → можно наречь полк
        s.sg[0] = 1; // осада 1/2 → доступен Приказ гарнизону
        saveGameState();
        renderCampaign3();
    });

    // 1. В городе (вкладка Войска) нарекаем Именной полк через Dark Steel #c3PromptSheet с выбором девиза
    await page.locator('.c3-node[data-n="0"]').click();
    await page.locator('[data-c3="name-reg"]').first().click();
    const sheet = page.locator('#c3PromptSheet');
    await expect(sheet).toBeVisible();
    await sheet.locator('#c3PromptIn').fill('Клинок Зари');
    await sheet.locator('[data-pr="motto"]').nth(2).click();
    await sheet.locator('[data-pr="ok"]').click();
    await expect(sheet).toHaveCount(0);

    const nrSaved = await page.evaluate(() => NeuroDeckC3Model.namedRegiments(NDC3.getState(), 0));
    expect(nrSaved.length).toBe(1);
    expect(nrSaved[0].name).toBe('Клинок Зари');
    expect(nrSaved[0].motto).toBe('Сталь и слово');

    // 2. В городе (вкладка Власть): Приказ гарнизону «Уйти в подполье» + «Печать Призрака» (копировать → ошибка на битом коде → валидная дуэль 0 ОД)
    await page.locator('[data-c3="town-tab"][data-tab="power"]').click();
    await page.locator('[data-c3="gar-ord"][data-ord="underground"]').click();
    expect(await page.evaluate(() => NeuroDeckC3Model.garrisonOrder(NDC3.getState(), 0))).toBe('underground');

    await page.locator('[data-c3="ghost-copy"]').click();
    await expect(sheet).toBeVisible();
    const sealCode = await sheet.locator('#c3PromptIn').inputValue();
    expect(sealCode.startsWith('NDG1.')).toBe(true);
    await sheet.locator('[data-pr="cancel"]').click();

    await page.locator('[data-c3="ghost-paste"]').click();
    await expect(sheet).toBeVisible();
    // Битый код показывает ошибку прямо в модалке и не закрывает её
    await sheet.locator('#c3PromptIn').fill('NDG1.broken.0000');
    await sheet.locator('[data-pr="ok"]').click();
    await expect(sheet.locator('#c3PromptErr')).toBeVisible();
    // Валидный код открывает Дуэль Чести (0 ОД) с нашим именным полком внутри!
    await sheet.locator('#c3PromptIn').fill(sealCode);
    await sheet.locator('[data-pr="ok"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await expect(page.locator('#c3TwBattle')).toContainText('Призрак: «Клинок Зари»');
    await page.locator('#c3TwBattle [data-tw="x"]').click();

    // 3. Фаза 3 Total War «Последний приказ»: симметричная раскладка (3-я кнопка на всю ширину) и срабатывание ls_shields без ранения
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.heroes[0].node = 5; s.ap[0] = 3; s.heroes[0].army = { t1: 10, t5: 2 };
        NDC3BattleUI.open(0, 7);
        const bt = NDC3BattleUI.getBattle();
        NeuroDeckC3Battle.startBattle(bt);
        bt.phase = 3;
        bt.pRegs.forEach((r) => { r.hp = Math.max(1, Math.round(r.maxHp * 0.1)); });
        // Триггерим перерисовку поля через повторный клик-рендер — вызываем через DOM или pick
    });
    // Выходим и переоткрываем? Нет, проверим через openConvoy + отдельный рендер фазы 3 через естественный бой или trigger render
    await page.evaluate(() => {
        // Естественно обновляем UI Total War кликом по закрытию подтверждения (stay) после x
        const xb = document.querySelector('#c3TwBattle [data-tw="x"]');
        if (xb) xb.click();
    });
    await page.locator('#c3TwBattle [data-tw="stay"]').click();
    const lsBtns = page.locator('#c3TwBattle .c3tw-obtn.is-laststand');
    await expect(lsBtns).toHaveCount(3);
    const lsLayout = await page.evaluate(() => {
        const btns = [...document.querySelectorAll('#c3TwBattle .c3tw-obtn.is-laststand')].map((b) => b.getBoundingClientRect());
        return { w0: Math.round(btns[0].width), w2: Math.round(btns[2].width), ov: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(lsLayout.w2).toBeGreaterThan(lsLayout.w0 + 50); // 3-я кнопка занимает всю ширину (2 колонки)
    expect(lsLayout.ov).toBeLessThanOrEqual(0);
    await page.locator('#c3TwBattle [data-tw="order"][data-o="ls_shields"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-grade')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="close"]').click();
    const afterLs = await page.evaluate(() => ({ t5: NDC3.getState().heroes[0].army.t5, wound: NeuroDeckC3Model.heroWound(NDC3.getState(), 0) }));
    expect(afterLs.t5).toBe(2);
    expect(afterLs.wound).toBeNull();

    // 4. Плен 2.0: ручная 3-фланговая «Засада на конвой» (openConvoy)
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s.heroes[1].node = 4; s.ap[1] = 2; s.heroes[1].army = { t1: 40 };
        renderCampaign3();
    });
    await page.locator('[data-c3="cap-tw"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await expect(page.locator('#c3TwBattle .c3tw-title')).toContainText('Засада');
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle [data-tw="close"]').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await page.locator('#c3TwBattle [data-tw="close"]').click();
    expect(await page.evaluate(() => NeuroDeckC3Model.captiveInfo(NDC3.getState()))).toBeNull();
});

test('Регресс 3.17.2 (prod DM + 320px): Плен 2.0 ручная засада в DM, Железный Обет после Пакта, 2-й слот Посла, Раскол Подвижника и 320×568', async ({ page }) => {
    test.setTimeout(60000);
    await openMap(page, true);

    // 1. Карта 2 нед. 1: выбор Пакта НЕ скрывает кнопку Железного Обета; принятие Обета даёт отдельный чип в компактном Вестнике
    await page.evaluate(() => {
        const s = NDC3.getState(), M = NeuroDeckC3Model;
        s.nw = 0; s.mp = 2; s.cyc = 1; s.bio = 'frost_march'; s.wk = 0;
        s.seen = '1'.repeat(s.seen.length);
        M.choosePact(s, 'frost');
        M.adjustHeroTrust(s, { 2: -2, 3: 2 }); // Раскол Подвижника + Соратник Посол
        M.bumpStance(s, 'iron'); M.bumpStance(s, 'iron');
        M.adoptDoctrine(s, 'iron');
        s.trzn = { h: 0, tier: 't4', name: 'Клинок Зари', cid: 101, left: 2 };
        s.bcv = { f: 0, rt: [7, 4, 32], st: 1, left: 2 };
        s.res.g = 200; s.res['in'] = 10;
        s.pend.s[0] = 10;
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('[data-c3="iron-vow"]')).toBeVisible();
    await page.locator('[data-c3="iron-vow"]').click();
    await expect(page.locator('.c3-herald-strip')).toHaveClass(/is-compact/);
    await expect(page.locator('.c3-herald-chips')).toContainText('Обет');

    // 2. Фракции: Тихая уступка (bargain) без кнопок саботажа; на соседней фракции Соратник Посол открывает 2-й слот дипломатии!
    await page.locator('.c3-facs[data-k="fac"] > summary').click();
    await page.locator('[data-c3="brg-accept"][data-brg="gloom"]').click();
    const fac0 = page.locator('.c3-vcard[data-f="0"]');
    await expect(fac0).toContainText('Тихая уступка');
    await expect(fac0.locator('[data-c3="sabotage"]')).toHaveCount(0);
    const fac1 = page.locator('.c3-vcard[data-f="1"]');
    await fac1.locator('[data-c3="sabotage"]').click();
    await expect(fac1).toContainText('2-й слот Посла');
    await fac1.locator('[data-c3="provoke"]').click();
    await expect(fac1.locator('[data-c3="provoke"]')).toHaveCount(0);

    // 3. Раскол Подвижника (dtr[2] = -2) визуально блокирует указ «Осадное положение» (guard) в Духе
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.own = s.own.slice(0, 18) + '1' + s.own.slice(19);
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="16"]').click();
    await expect(page.locator('[data-c3="edict"][data-r="2"][data-ed="guard"]')).toBeDisabled();

    // 4. Прод-режим DM + Плен 2.0 Воителя: динамический текст (без «Плен Мудреца») + кнопка ручной засады cap-tw ≥ 44px
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s.heroes[1].node = 4; s.ap[1] = 2; s.heroes[1].army = { t1: 40 };
        saveGameState(); renderCampaign3();
    });
    const dmCap = page.locator('.ndai-dm[data-scene="cap_ambush"]');
    await expect(dmCap).toContainText('Плен: Воитель');
    await expect(dmCap).not.toContainText('Плен Мудреца');
    const twBtn = dmCap.locator('[data-c3="cap-tw"]');
    await expect(twBtn).toBeVisible();
    expect(await twBtn.evaluate((b) => Math.round(b.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
    await twBtn.click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await page.locator('#c3TwBattle [data-tw="start"]').click();
    for (let step = 0; step < 4; step++) {
        if (await page.locator('#c3TwBattle [data-tw="close"]').count()) break;
        await page.locator('#c3TwBattle [data-tw="order"]').first().click();
    }
    await page.locator('#c3TwBattle [data-tw="close"]').click();
    expect(await page.evaluate(() => NeuroDeckC3Model.captiveInfo(NDC3.getState()))).toBeNull();

    // 5. Узкий экран 320×568: компактный Вестник и #c3PromptSheet без горизонтального скролла и с тап-целями ≥ 44px
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.heroes[0].node = 0; s.heroes[0].army = { t1: 12, t4: 2 };
        NeuroDeckC3Model.grantUnitXp(s, 0, 5);
        renderCampaign3();
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator('.c3-node[data-n="0"]').click();
    await page.locator('[data-c3="name-reg"]').first().click();
    await expect(page.locator('#c3PromptSheet')).toBeVisible();
    const m320 = await page.evaluate(() => ({
        ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        inH: Math.round(document.getElementById('c3PromptIn').getBoundingClientRect().height),
        okH: Math.round(document.querySelector('#c3PromptSheet [data-pr="ok"]').getBoundingClientRect().height)
    }));
    expect(m320.ov).toBeLessThanOrEqual(0);
    expect(m320.inH).toBeGreaterThanOrEqual(44);
    expect(m320.okH).toBeGreaterThanOrEqual(44);
    await page.locator('#c3PromptSheet [data-pr="cancel"]').click();
});

test('Регресс 3.17.3: отбитый DM-перехват не лочит карточку + единый спасатель + плен Посла + Военный Совет 2×2 без клиппинга (390×844 и 320×568)', async ({ page }) => {
    test.setTimeout(60000);
    await openMap(page, true);

    // 1. Военный Совет (#weeklyReportModal) на 390×844: 4 кнопки Пограничного Пакта в сетке 2×2, все ≥44px, 0px overflow и 0 клиппинга за футер
    await page.evaluate(() => { showWeeklyReport(); });
    const wkModal = page.locator('#weeklyReportModal');
    await expect(wkModal).toBeVisible();
    const wk390 = await page.evaluate(() => {
        const modal = document.querySelector('#weeklyReportModal .modal');
        const footer = document.querySelector('#weeklyReportModal .modal-footer');
        const btns = [...document.querySelectorAll('#weeklyReportModal [data-c3-ritual="bp"]')];
        const fTop = footer.getBoundingClientRect().top;
        const rects = btns.map(b => b.getBoundingClientRect());
        return {
            cnt: btns.length,
            rows: new Set(rects.map(r => Math.round(r.top))).size,
            cols: new Set(rects.map(r => Math.round(r.left))).size,
            minH: Math.min(...rects.map(r => Math.round(r.height))),
            maxBottom: Math.max(...rects.map(r => Math.round(r.bottom))),
            fTop: Math.round(fTop),
            docOv: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            modOv: modal.scrollWidth - modal.clientWidth
        };
    });
    expect(wk390.cnt).toBe(4);
    expect(wk390.rows).toBe(2);
    expect(wk390.cols).toBe(2);
    expect(wk390.minH).toBeGreaterThanOrEqual(44);
    expect(wk390.maxBottom).toBeLessThanOrEqual(wk390.fTop);
    expect(wk390.docOv).toBeLessThanOrEqual(0);
    expect(wk390.modOv).toBeLessThanOrEqual(0);

    // Проверка Военного Совета на узком 320×568: 2×2, ≥44px, 0px overflow
    await page.setViewportSize({ width: 320, height: 568 });
    const wk320 = await page.evaluate(() => {
        const modal = document.querySelector('#weeklyReportModal .modal');
        const btns = [...document.querySelectorAll('#weeklyReportModal [data-c3-ritual="bp"]')];
        const rects = btns.map(b => b.getBoundingClientRect());
        return {
            rows: new Set(rects.map(r => Math.round(r.top))).size,
            cols: new Set(rects.map(r => Math.round(r.left))).size,
            minH: Math.min(...rects.map(r => Math.round(r.height))),
            docOv: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            modOv: modal.scrollWidth - modal.clientWidth
        };
    });
    expect(wk320.rows).toBe(2);
    expect(wk320.cols).toBe(2);
    expect(wk320.minH).toBeGreaterThanOrEqual(44);
    expect(wk320.docOv).toBeLessThanOrEqual(0);
    expect(wk320.modOv).toBeLessThanOrEqual(0);
    await page.locator('#weeklyReportModal [data-action="close-weekly-report"]').first().click();
    await page.setViewportSize({ width: 390, height: 844 });

    // 2. Единый спасатель + отбитый DM auto-intercept: Подвижник (h=2) на конвое слабый → проигрыш НЕ лочит карточку DM и НЕ начисляет trust/stance
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.nw = 0; s.mp = 2; s.cyc = 1; s.bio = 'frost_march';
        s.seen = '1'.repeat(s.seen.length);
        delete s.dtr; delete s.dst; delete s.dp; delete s.dp2;
        s.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s.heroes[1].node = 8; s.ap[1] = 0; // ci.to далеко и без ОД
        s.heroes[2].node = 4; s.ap[2] = 2; s.heroes[2].army = { t1: 1 }; // Подвижник слаб → авто-перехват будет отбит
        s.res.g = 100; s.res['in'] = 5;
        NDAI.resetCampaignStory();
        saveGameState(); renderCampaign3();
    });
    const dmCap = page.locator('.ndai-dm[data-scene="cap_ambush"]');
    await expect(dmCap).toBeVisible();
    await expect(dmCap.locator('[data-c3="cap-tw"]')).toHaveAttribute('data-h', '2');
    await expect(dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_intercept"]')).toContainText('Подвижник');

    // Кликаем auto-intercept → Подвижник проигрывает, но карточка DM остаётся открытой и без фальшивого trust/stance!
    await dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_intercept"]').click();
    const afterFail = await page.evaluate(() => ({
        stillCap: Boolean(NDC3.getState().cap),
        seenCap: NDAI.getDmMemory().seen.cap_ambush || '',
        stance: NeuroDeckC3Model.rulerStance(NDC3.getState()),
        trust: [0, 1, 2, 3].map(i => NeuroDeckC3Model.heroTrust(NDC3.getState(), i))
    }));
    expect(afterFail.stillCap).toBe(true);
    expect(afterFail.seenCap).toBe('');
    expect(afterFail.stance).toEqual({ iron: 0, guile: 0, vow: 0 });
    expect(afterFail.trust).toEqual([0, 0, 0, 0]);
    await expect(dmCap).toBeVisible();
    await expect(dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_exchange"]')).toBeEnabled();

    // Обмен сразу срабатывает после отбитого перехвата
    await dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_exchange"]').click();
    expect(await page.evaluate(() => Boolean(NDC3.getState().cap))).toBe(false);

    // 3. Победа не-ci.to спасателя (Подвижник h=2 спасает Воителя h=0) начисляет доверие Подвижнику, а не Мудрецу!
    await page.evaluate(() => {
        const s = NDC3.getState();
        delete s.dtr; delete s.dst; delete s.dp; delete s.dp2;
        s.cap = { h: 0, n: 4, rt: [4, 7], st: 0, left: 3, to: 1 };
        s.heroes[1].node = 8; s.ap[1] = 0;
        s.heroes[2].node = 4; s.ap[2] = 2; s.heroes[2].army = { t1: 40 };
        NDAI.resetCampaignStory();
        saveGameState(); renderCampaign3();
    });
    await dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_intercept"]').click();
    const afterWinRes = await page.evaluate(() => ({
        cap: Boolean(NDC3.getState().cap),
        trust: [0, 1, 2, 3].map(i => NeuroDeckC3Model.heroTrust(NDC3.getState(), i))
    }));
    expect(afterWinRes).toEqual({ cap: false, trust: [1, 0, 1, 0] });

    // 4. Плен Подвижника (h=2, to=3): нет дублирующих кнопок «Путь Посла»
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.cap = { h: 2, n: 20, rt: [20, 23], st: 0, left: 2, to: 3 };
        s.ap = [0, 0, 0, 0];
        NDAI.resetCampaignStory();
        saveGameState(); renderCampaign3();
    });
    await expect(dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_intercept"]')).not.toContainText('Путь Посла');
    await expect(dmCap.locator('[data-ndai="dm-choose"][data-cid="cap_intercept"]')).toContainText('Перехват (Посол)');

    // 5. Плен Посла (h=3): естественные тексты в DM, вкладке героя (detailHtml) и журнале без «Путь Посла» и «Посол выменял «Посол»»
    await page.evaluate(() => {
        const s = NDC3.getState();
        delete s.dp; delete s.dp2;
        s.cap = { h: 3, n: 28, rt: [28, 31], st: 0, left: 3, to: 0 };
        s.res.g = 100; s.res['in'] = 5;
        NDAI.resetCampaignStory();
        saveGameState(); renderCampaign3();
    });
    await page.locator('.c3-tab[data-h="3"]').click();
    await expect(page.locator('.c3-detail')).toContainText('дипломатический выкуп');
    await expect(page.locator('.c3-detail')).not.toContainText('обмен через Посла');
    const dmEmb = page.locator('.ndai-dm[data-scene="cap_ambush"]');
    await expect(dmEmb).toContainText('Плен: Посол');
    await expect(dmEmb.locator('[data-ndai="dm-choose"][data-cid="cap_exchange"]')).toContainText('Дипломатический выкуп');
    await expect(dmEmb).not.toContainText('Путь Посла');
    await dmEmb.locator('[data-ndai="dm-choose"][data-cid="cap_exchange"]').click();
    const embCheck = await page.evaluate(() => {
        const log = NDC3.getState().log;
        const lastLog = log.length ? log[log.length - 1].t : '';
        return {
            cap: Boolean(NDC3.getState().cap),
            lastHasRansom: lastLog.includes('Дипломатический выкуп освободил Посла'),
            badSelfLog: log.some(l => l.t.includes('Посол выменял «Посол»')),
            badFact: NDAI.getDmMemory().facts.some(f => f.text.includes('Посол выменял'))
        };
    });
    expect(embCheck).toEqual({ cap: false, lastHasRansom: true, badSelfLog: false, badFact: false });

    // 6. Полный 4-блочный Военный Совет (delta + weekPlans + ritual + border pacts) на 390×844 и вкладка Власть города на 320×568
    await page.evaluate(() => {
        delete HERO.lastWeeklyReport;
        const s = NDC3.getState();
        for (let d = 1; d <= 7; d++) {
            const next = new Date(Date.parse(s.day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
            NDC3.dayEnd(next);
        }
        delete s.bp;
        HERO.weeklyPrev = { gold: 10, xp: 100, completions: 5, week: 0 };
        renderCampaign3();
        showWeeklyReport();
    });
    await expect(wkModal).toBeVisible();
    const wkFull = await page.evaluate(() => {
        const modal = document.querySelector('#weeklyReportModal .modal');
        const footer = document.querySelector('#weeklyReportModal .modal-footer');
        modal.scrollTop = modal.scrollHeight;
        const btns = [...document.querySelectorAll('#weeklyReportModal [data-c3-ritual="bp"]')];
        const rects = btns.map(b => b.getBoundingClientRect());
        return {
            hasDelta: Boolean(document.querySelector('#weeklyReportModal .wk-delta-h')),
            hasPlans: Boolean(document.querySelector('#weeklyReportModal .c3-wkplans')),
            hasRitual: Boolean(document.querySelector('#weeklyReportModal .c3-ritual')),
            rows: new Set(rects.map(r => Math.round(r.top))).size,
            cols: new Set(rects.map(r => Math.round(r.left))).size,
            minH: Math.min(...rects.map(r => Math.round(r.height))),
            maxBottom: Math.max(...rects.map(r => Math.round(r.bottom))),
            fTop: Math.round(footer.getBoundingClientRect().top),
            modOv: modal.scrollWidth - modal.clientWidth
        };
    });
    expect(wkFull.hasDelta).toBe(true);
    expect(wkFull.hasPlans).toBe(true);
    expect(wkFull.hasRitual).toBe(true);
    expect(wkFull.rows).toBe(2);
    expect(wkFull.cols).toBe(2);
    expect(wkFull.minH).toBeGreaterThanOrEqual(44);
    expect(wkFull.maxBottom).toBeLessThanOrEqual(wkFull.fTop);
    expect(wkFull.modOv).toBeLessThanOrEqual(0);
    await page.locator('#weeklyReportModal [data-action="close-weekly-report"]').first().click();

    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('.c3-node[data-n="0"]').click();
    await page.locator('[data-c3="town-tab"][data-tab="power"]').click();
    const townBp320 = await page.evaluate(() => {
        const btns = [...document.querySelectorAll('[data-c3="bp-pick"]')];
        const rects = btns.map(b => b.getBoundingClientRect());
        return {
            cnt: btns.length,
            rows: new Set(rects.map(r => Math.round(r.top))).size,
            cols: new Set(rects.map(r => Math.round(r.left))).size,
            minH: Math.min(...rects.map(r => Math.round(r.height))),
            docOv: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
    });
    expect(townBp320.cnt).toBe(4);
    expect(townBp320.rows).toBe(2);
    expect(townBp320.cols).toBe(2);
    expect(townBp320.minH).toBeGreaterThanOrEqual(44);
    expect(townBp320.docOv).toBeLessThanOrEqual(0);
});

test('Волна 0.3 «Срок Короны»: шапка и #seasonChip на неделе 3 и неделе 16 + Зал Славы «👑 В срок»', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
    });
    await page.goto('/');
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const s = NDC3.getState();
        s.wk = 2;
        s.hof = [{ mp: 1, wk: 11, cyc: 0, d: s.day, ct: 1 }];
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('#c3Root .c3-week')).toContainText('нед. 3/12');
    await expect(page.locator('#seasonChip')).toHaveText('нед. 3/12');

    await page.evaluate(() => {
        const s = NDC3.getState();
        s.wk = 15;
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('#c3Root .c3-week')).toContainText('нед. 16 · после Срока');
    await expect(page.locator('#seasonChip')).toHaveText('нед. 16 · после Срока');
    await expect(page.locator('#c3Root .c3-done')).toContainText('👑 Срок Короны прошёл — война продолжается, победа всё ещё засчитается');

    await page.locator('[data-c3="chron"]').click();
    await expect(page.locator('#c3Chronicle')).toContainText('👑 В срок');
});

test('Волна 0.4: детерминированная добыча (одинаковые карточка+день → одинаковый исход) и сохранение pityCounter после reload', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
    });
    await page.clock.setFixedTime(new Date('2026-10-05T10:00:00Z'));
    await page.goto('/');
    await page.waitForSelector('.app-wrap', { timeout: 8000 });

    const r1 = await page.evaluate(() => {
        HERO.pityCounter = 24;
        const c = { id: 707, streak: 5 };
        INVENTORY.backpack = [];
        const hit = lootPityCheck(c);
        dropRandomLoot(10, 10, c);
        const item1 = INVENTORY.backpack[0] ? INVENTORY.backpack[0].id : null;
        HERO.pityCounter = 0;
        INVENTORY.backpack = [];
        dropRandomLoot(10, 10, c);
        const item2 = INVENTORY.backpack[0] ? INVENTORY.backpack[0].id : null;
        HERO.pityCounter = 12;
        saveGameState();
        return { hit, item1, item2, pityAfter: HERO.pityCounter };
    });
    expect(r1.hit).toBe(true);
    expect(r1.item1).toBeTruthy();
    expect(r1.item1).toBe(r1.item2);

    await page.reload();
    await page.waitForSelector('.app-wrap', { timeout: 8000 });
    const pityReloaded = await page.evaluate(() => HERO.pityCounter);
    expect(pityReloaded).toBe(12);
});

test('Волна A.1 «Искра»: кнопка 32px с зоной нажатия 44px и 0px overflow на 390 и 320, 0 ОД / 0 тени / лимит 2/нед.', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
    });
    await page.clock.setFixedTime(new Date('2026-10-06T10:00:00Z'));
    await page.goto('/');
    await page.waitForSelector('.app-wrap', { timeout: 8000 });
    await page.evaluate(() => {
        FORGED = [STATE_GUARDS.sanitizeCard({
            id: 501, name: 'Зарядка', stat: 'str', rank: 'B', streak: 5,
            firstCompletedAt: Date.parse('2026-10-01T10:00:00Z'),
            lastCompletedAt: Date.parse('2026-10-05T10:00:00Z')
        })];
        renderCards(); saveGameState();
    });

    for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(vp);
        const m = await page.evaluate(() => {
            const btn = document.querySelector('.card-spark-btn[data-id="501"]');
            btn.scrollIntoView({ block: 'center' });
            const r = btn.getBoundingClientRect();
            return {
                h: Math.round(r.height),
                w: Math.round(r.width),
                hitL: document.elementFromPoint(r.left - 5, r.top + r.height / 2)?.closest('.card-spark-btn') === btn,
                hitT: document.elementFromPoint(r.left + r.width / 2, r.top - 5)?.closest('.card-spark-btn') === btn,
                ov: document.documentElement.scrollWidth - document.documentElement.clientWidth
            };
        });
        expect(m.h).toBeGreaterThanOrEqual(32);
        expect(m.w).toBeGreaterThanOrEqual(32);
        expect(m.hitL).toBe(true);
        expect(m.hitT).toBe(true);
        expect(m.ov).toBeLessThanOrEqual(0);
    }

    const before = await page.evaluate(() => ({ g: HERO.gold, xp: HERO.xp, st: FORGED[0].streak, ap: NDC3.getState().ap.slice() }));
    await page.locator('.card-spark-btn[data-id="501"]').click();
    const after = await page.evaluate(() => ({
        g: HERO.gold, xp: HERO.xp, st: FORGED[0].streak, ap: NDC3.getState().ap.slice(),
        spk: FORGED[0].spk, silent0: ndSilentBySphere('2026-10-06')[0]
    }));
    expect(after.g).toBe(before.g);
    expect(after.xp).toBe(before.xp);
    expect(after.st).toBe(5);
    expect(after.ap).toEqual([0, 0, 0, 0]);
    expect(after.spk.n).toBe(1);
    expect(after.silent0).toBe(0);

    // После Искры кнопка «Выполнить» остаётся видимой и кликабельной, а полное дело засчитывается
    const compBtn = page.locator('#cardGrid [data-action="complete-card"][data-id="501"]');
    await expect(compBtn).toBeVisible();
    await compBtn.click();
    const afterFull = await page.evaluate(() => ({ ap0: NDC3.getState().ap[0], st: FORGED[0].streak, spkN: FORGED[0].spk.n }));
    expect(afterFull.ap0).toBeGreaterThan(0);
    expect(afterFull.st).toBe(6);
    expect(afterFull.spkN).toBe(1);

    // Проверка лимита 2/нед.: при spk.n === 2 на другой день той же недели кнопка disabled
    await page.evaluate(() => {
        FORGED[0].lastCompletedAt = Date.parse('2026-10-05T10:00:00Z');
        if (HERO.cardHistory && HERO.cardHistory['2026-10-06']) delete HERO.cardHistory['2026-10-06'][501];
        FORGED[0].spk = { w: getThisMondayKey(), n: 2, d: '2026-10-05' };
        renderCards();
    });
    await expect(page.locator('.card-spark-btn[data-id="501"]')).toBeDisabled();
});

test('Волна A.2 «Якорь»: правка в #editCardModal, отображение на 390/320, snapshot, брифинг и кнопка «⚓ Принять якорь» в Кузне', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
        localStorage.setItem('nd_ai_cfg_v1', JSON.stringify({ url: 'https://mock.nd.local', pin: '1234', enabled: true }));
    });
    await page.route('https://mock.nd.local/**', async (route) => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                ok: true,
                data: {
                    reply: 'Отличная серия! Закрепим якорем.',
                    ready: true,
                    proposal: { name: 'Зарядка 15 мин', duration: 15, timeOfDay: 'утро', cue: 'после утреннего душа', triggerRule: 'После душа 15 мин', why: 'Закрепит темп' }
                }
            })
        });
    });
    await page.goto('/');
    await page.waitForSelector('.app-wrap', { timeout: 8000 });
    await page.evaluate(() => {
        FORGED = [STATE_GUARDS.sanitizeCard({ id: 502, name: 'Зарядка', stat: 'str', rank: 'B', streak: 3 })];
        renderCards(); saveGameState();
    });

    await page.locator('[data-action="edit-card"][data-id="502"]').click();
    await expect(page.locator('#editCardModal')).toHaveClass(/show/);
    await page.locator('#editCardCue').fill('после утреннего кофе');
    await page.locator('#editCardModal [data-action="save-edit-card"]').click();
    await expect(page.locator('.card-cue')).toContainText('⚓ после утреннего кофе');

    for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(vp);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(ov).toBeLessThanOrEqual(0);
    }

    const snapCue = await page.evaluate(() => NDAI.buildAdvisorSnapshot().cards[0].cue);
    expect(snapCue).toBe('после утреннего кофе');

    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.evaluate(() => renderCampaign3());
    await expect(page.locator('.c3-brief')).toContainText('⚓ Якорь');

    await page.evaluate(() => NDAI.openForgeModal(502, { mode: 'evolve' }));
    const cueBtn = page.locator('[data-ndai="forge-cue"]');
    await expect(cueBtn).toBeVisible({ timeout: 5000 });
    await cueBtn.click();
    const updatedCue = await page.evaluate(() => FORGED[0].cue);
    expect(updatedCue).toBe('после утреннего душа');
});

test('Волна A.3 «Традиция»: коронация, секция внизу колоды, недельный отчёт (390×844 и 320×568) и срыв в ранг A', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForSelector('.app-wrap', { timeout: 8000 });
    await page.evaluate(() => {
        const now = Date.now();
        const hist = {};
        for (let i = 0; i < 28; i++) {
            const dk = getMSKDayKey(now - i * 86400000);
            hist[dk] = { '601': true };
        }
        HERO.cardHistory = hist;
        FORGED = [
            STATE_GUARDS.sanitizeCard({
                id: 601, name: 'Утренний бег', stat: 'str', rank: 'S', streak: 40,
                firstCompletedAt: now - 70 * 86400000, lastCompletedAt: now - 86400000
            }),
            STATE_GUARDS.sanitizeCard({
                id: 602, name: 'Вода', stat: 'end', rank: 'B', streak: 2
            })
        ];
        renderCards(); saveGameState();
    });

    const crownBtn = page.locator('[data-action="crown-tradition"][data-id="601"]');
    await expect(crownBtn).toBeVisible();
    await crownBtn.click();

    await expect(page.locator('.traditions-section')).toBeVisible();
    await expect(page.locator('.traditions-section .trad-item')).toContainText('Утренний бег');
    expect(await page.locator('.traditions-section [data-action="complete-card"], .traditions-section [data-action="fail-card"], .traditions-section [data-action="spark-card"]').count()).toBe(0);

    await page.evaluate(() => {
        const s = NDC3.getState();
        for (let d = 1; d <= 7; d++) {
            const next = new Date(Date.parse(s.day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
            NDC3.dayEnd(next);
        }
        delete s.bp;
        HERO.weeklyPrev = { gold: 10, xp: 100, completions: 5, week: 0 };
        renderCampaign3();
        showWeeklyReport();
    });

    const wkModal = page.locator('#weeklyReportModal');
    await expect(wkModal).toBeVisible();
    for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(vp);
        const chk = await page.evaluate(() => {
            const modal = document.querySelector('#weeklyReportModal .modal');
            const footer = document.querySelector('#weeklyReportModal .modal-footer');
            modal.scrollTop = modal.scrollHeight;
            const bpBtns = [...document.querySelectorAll('#weeklyReportModal [data-c3-ritual="bp"]')];
            const tradBtns = [...document.querySelectorAll('#weeklyReportModal .c3-trad-btn')];
            const allRects = [...bpBtns, ...tradBtns].map(b => b.getBoundingClientRect());
            return {
                hasBp: bpBtns.length === 4,
                hasTrad: Boolean(document.querySelector('#weeklyReportModal .c3-wk-trad')) && tradBtns.length === 2,
                minH: Math.min(...allRects.map(r => Math.round(r.height))),
                maxBottom: Math.max(...allRects.map(r => Math.round(r.bottom))),
                fTop: Math.round(footer.getBoundingClientRect().top),
                modOv: modal.scrollWidth - modal.clientWidth,
                docOv: document.documentElement.scrollWidth - document.documentElement.clientWidth
            };
        });
        expect(chk.hasBp).toBe(true);
        expect(chk.hasTrad).toBe(true);
        expect(chk.minH).toBeGreaterThanOrEqual(44);
        expect(chk.maxBottom).toBeLessThanOrEqual(chk.fTop);
        expect(chk.modOv).toBeLessThanOrEqual(0);
        expect(chk.docOv).toBeLessThanOrEqual(0);
    }

    await page.locator('#weeklyReportModal .c3-trad-btn[data-c3-ritual="trad-break"][data-id="601"]').click();
    const afterBreak = await page.evaluate(() => {
        const c = FORGED.find(x => x.id === 601);
        const s = NDC3.getState();
        return { trad: Boolean(c && c.trad), rank: c && c.rank, tdn: s.tdn || null };
    });
    expect(afterBreak.trad).toBe(false);
    expect(afterBreak.rank).toBe('A');
    expect(afterBreak.tdn).toBeNull();
});

test('Волна B «Гонец Короны»: TG 8.0 (SettingsButton, fullscreen + safeArea, addToHomeScreen после 7д) и beacon-отправка', async ({ page }) => {
    const beacons = [];
    await page.route('https://mock.nd.local/v1/beacon', async (route) => {
        const req = route.request();
        beacons.push({ headers: req.headers(), body: req.postDataJSON() });
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stored: 1, ttlHours: 48 }) });
    });
    await page.addInitScript(() => {
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
        localStorage.setItem('nd_ai_cfg_v1', JSON.stringify({ url: 'https://mock.nd.local', enabled: true }));
        const evs = {};
        let settingsCb = null;
        window.__tgMock = {
            settingsShown: false,
            homeAddedCalls: 0,
            triggerSettings: () => { if (settingsCb) settingsCb(); },
            emit: (k) => { (evs[k] || []).forEach((fn) => fn()); }
        };
        const tg = {
            initData: 'auth_date=1796760000&user=%7B%22id%22%3A777%7D&hash=' + 'a'.repeat(64),
            isVersionAtLeast: (v) => parseFloat(v) <= 8.0,
            isFullscreen: false,
            safeAreaInset: { top: 44, bottom: 20, left: 0, right: 0 },
            contentSafeAreaInset: { top: 12, bottom: 0, left: 0, right: 0 },
            ready() {}, expand() {}, setHeaderColor() {}, setBackgroundColor() {}, disableVerticalSwipes() {},
            onEvent(k, fn) { if (!evs[k]) evs[k] = []; evs[k].push(fn); },
            SettingsButton: {
                show() { window.__tgMock.settingsShown = true; },
                onClick(cb) { settingsCb = cb; }
            },
            checkHomeScreenStatus(cb) { if (cb) cb('missed'); },
            addToHomeScreen() { window.__tgMock.homeAddedCalls++; window.__tgMock.emit('homeScreenAdded'); },
            requestFullscreen() { tg.isFullscreen = true; window.__tgMock.emit('fullscreenChanged'); },
            exitFullscreen() { tg.isFullscreen = false; window.__tgMock.emit('fullscreenChanged'); }
        };
        window.Telegram = { WebApp: tg };
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForSelector('.app-wrap', { timeout: 8000 });

    // 1) SettingsButton показан и открывает #syncModal
    expect(await page.evaluate(() => window.__tgMock.settingsShown)).toBe(true);
    await page.evaluate(() => window.__tgMock.triggerSettings());
    await expect(page.locator('#syncModal')).toHaveClass(/show/);
    await page.locator('#syncModal [data-action="close-sync-modal"]').first().click();

    // 2) addToHomeScreen появляется после 7-дневной серии, без overflow на 390 и 320
    await page.evaluate(() => {
        FORGED = [STATE_GUARDS.sanitizeCard({ id: 701, name: 'Секретная привычка', stat: 'str', rank: 'A', streak: 7 })];
        renderCards(); renderDashboard(); saveGameState();
    });
    const homeBtn = page.locator('.nd-home-line [data-action="tg-add-home"]');
    await expect(homeBtn).toBeVisible();
    for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(vp);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(ov).toBeLessThanOrEqual(0);
    }
    await homeBtn.click();
    expect(await page.evaluate(() => ({ calls: window.__tgMock.homeAddedCalls, saved: localStorage.getItem('nd_tg_home_v1') }))).toEqual({ calls: 1, saved: 'added' });
    await expect(homeBtn).toHaveCount(0);

    // 3) Fullscreen toggle на карте Королевства + --tg-safe-top: 56px
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.evaluate(() => renderCampaign3());
    const fsBtn = page.locator('.c3-fs-btn[data-c3="tg-fs"]');
    await expect(fsBtn).toBeVisible();
    await fsBtn.click();
    const fsOn = await page.evaluate(() => ({
        cls: document.body.classList.contains('tg-fullscreen'),
        top: getComputedStyle(document.documentElement).getPropertyValue('--tg-safe-top').trim()
    }));
    expect(fsOn).toEqual({ cls: true, top: '56px' });
    await fsBtn.click();
    const fsOff = await page.evaluate(() => ({
        cls: document.body.classList.contains('tg-fullscreen'),
        top: getComputedStyle(document.documentElement).getPropertyValue('--tg-safe-top').trim()
    }));
    expect(fsOff).toEqual({ cls: false, top: '0px' });

    // 4) Beacon-отправка с X-TG-Init-Data и без утечки имён карточек
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.cap = { h: 0, n: 10, rt: [10, 15], st: 0, left: 3, to: 1 };
        return NDAI.maybeSendBeacon({ force: true });
    });
    expect(beacons.length).toBeGreaterThanOrEqual(1);
    const lastB = beacons[beacons.length - 1];
    expect(lastB.headers['x-tg-init-data']).toContain('777');
    expect(Array.isArray(lastB.body.lines)).toBe(true);
    expect(JSON.stringify(lastB.body)).not.toContain('Секретная привычка');

    // 5) Деградация при TG < 8.0: кнопки fullscreen и addToHomeScreen скрыты
    await page.evaluate(() => {
        window.Telegram.WebApp.isVersionAtLeast = () => false;
        localStorage.removeItem('nd_tg_home_v1');
        renderDashboard();
        renderCampaign3();
    });
    await expect(page.locator('.c3-fs-btn')).toHaveCount(0);
    await expect(page.locator('.nd-home-line')).toHaveCount(0);
});

test('Пакт открывает нужное дело без автозачёта, а Тайный побег выбирает оплот пленителей', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openMap(page, false);
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.nw = 0;
        NeuroDeckC3Model.chooseBorderPact(s, 0);
        renderCampaign3();
    });
    const more = page.locator('.c3-herald-chips .is-more');
    if (await more.isVisible()) await more.click();
    const card = page.locator('.c3-pair [data-c3="mission"][data-id="102"]');
    await expect(card).toContainText('Чтение');
    expect((await card.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await card.click();
    await expect(page.locator('#cardGrid [data-action="complete-card"][data-id="102"]')).toBeFocused();
    expect(await page.evaluate(() => NDC3.getState().deedsToday)).toBe(0);
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.mp = 2;
        s.cap = {h:0, n:12, rt:[12,15], left:2, st:0, to:1};
        s.heroes[0].node = 12;
        renderCampaign3();
    });
    const rescue = page.locator('[data-c3="rescue"]');
    await expect(rescue).toContainText('Бег');
    await expect(rescue).toContainText('Оплот Рассеянности');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await rescue.click();
    await expect(page.locator('#c3FocusSiege')).toBeVisible();
    const result = await page.evaluate(() => {
        const s = NDC3.getState();
        const { h, n, cid, dur, end } = s.fs;
        const r = NDC3.act.tickFocusSiege(end);
        return { h, n, cid, dur, freed:r.freedCaptive, count:s.deedsToday };
    });
    expect(result).toEqual({ h:1, n:15, cid:101, dur:1500, freed:true, count:0 });
    await expect(page.locator('[data-c3="rescue"]')).toHaveCount(0);
});

test('Атлас · портрет в колоде, доступные пути и проверка цены без движения', async ({page}) => {
    await openMap(page,false);
    await page.evaluate(()=>{
        const s=NDC3.getState();
        s.nw=0; s.ap=[4,4,4,4]; s.apDay=[1,2,3,4]; s.seen='1'.repeat(s.seen.length);
        renderCampaign3();
        switchView('deck');
    });
    const hero=page.locator('#c3Moves [data-hero-map="1"]');
    await expect(hero).toContainText('Разум 2');
    await hero.click();
    await expect(page.locator('.c3-tab.is-active')).toHaveAttribute('data-h','1');
    const before=await page.evaluate(()=>JSON.stringify([NDC3.getState().ap,NDC3.getState().heroes]));
    const toggle=page.locator('#c3Root [data-c3="range"]');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.c3-node.is-reachable .c3-cost').first()).toBeVisible();
    await expect(page.locator('.c3-node.is-fog .c3-cost')).toHaveCount(0);
    for(const width of [320,390,768,1280]) {
        await page.setViewportSize({width,height:width===320?568:844});
        const over=await page.evaluate(()=>Math.max(...['.content','.c3-stage','.c3-mapwrap'].map(sel=>{
            const el=document.querySelector(sel); return el.scrollWidth-el.clientWidth;
        })));
        expect(over).toBeLessThanOrEqual(1);
    }
    await toggle.click();
    await expect(page.locator('.c3-cost')).toHaveCount(0);
    expect(await page.evaluate(()=>JSON.stringify([NDC3.getState().ap,NDC3.getState().heroes]))).toEqual(before);
});

test('3.19 · Гримуар похода, Глава 1, Оборона или поход, Цена тактики, Эстафета, Заклинания боя и Рекорды', async ({ page }) => {
    await openMap(page, false);
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.nw = 0; s.mpw = 3; s.seen = '1'.repeat(s.seen.length);
        s.own = s.own.slice(0, 4) + '1' + s.own.slice(5);
        s.ch1 = { sp: 0, st: 1 };
        s.fac[0].pl = [0, 4]; s.pend.s[0] = 2;
        s.heroes[0].node = 1; s.heroes[1].node = 3;
        s.heroes[0].army = { t1: 12, t4: 1 }; s.ux = [{ t4: 6 }, {}, {}, {}];
        s.ap = [4, 2, 0, 0]; s.dc = [1, 0, 0, 0];
        s.tdn = [2, 0, 0, 0];
        s.rec = { m1: 1, b1: 4 };
        s.hof = [{ mp: 1, wk: 11, cyc: 0, d: '2026-10-01', ct: 1 }];
        saveGameState();
        renderCampaign3();
    });

    // Глава 1 видна и выбирается; кнопки ≥ 44 px (узел 4 уже наш → Прорыв сразу закрывается и даёт +1✨: 3→4)
    const pushBtn = page.locator('[data-c3="ch1-pick"][data-p="push"]');
    await expect(pushBtn).toBeVisible();
    expect(await pushBtn.evaluate((b) => Math.round(b.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
    await pushBtn.click();
    expect(await page.evaluate(() => NDC3.getState().ch1.p)).toBe('push');
    expect(await page.evaluate(() => NDC3.getState().ch1.st)).toBe(3);

    // Гримуар похода: Попутный ветер (1✨: 4→3)
    const hasteBtn = page.locator('[data-c3="spell-map"][data-sp="haste"]');
    await expect(hasteBtn).toBeVisible();
    expect(await hasteBtn.evaluate((b) => Math.round(b.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
    await hasteBtn.click();
    expect(await page.evaluate(() => NDC3.getState().hst)).toBe(1);
    expect(await page.evaluate(() => NDC3.getState().mpw)).toBe(3);

    // Оборона или поход (внутри Фракций пороков по клику «Угрозы недели»)
    await page.locator('#c3Root .c3-threats').click();
    await expect(page.locator('.c3-dilemma').first()).toBeVisible();

    // Эстафета полков при выборе узла героя 0 (node=1, соседний герой 1 на node=3; у героя 0 есть дело сегодня → data-from="0" активна)
    await page.locator('.c3-node[data-n="1"]').click();
    const relayBtn = page.locator('[data-c3="relay"][data-from="0"]');
    await expect(relayBtn).toBeVisible();
    await expect(relayBtn).toBeEnabled();
    await relayBtn.click();
    expect(await page.evaluate(() => NDC3.getState().rly)).toBeGreaterThan(0);

    // Перезагрузка сохраняет 3.19 состояние
    await page.reload();
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    const persisted = await page.evaluate(() => {
        const s = NDC3.getState();
        return { mpw: s.mpw, hst: s.hst, ch1p: s.ch1 && s.ch1.p, rly: s.rly };
    });
    expect(persisted).toEqual({ mpw: 3, hst: 1, ch1p: 'push', rly: 1 });

    // Заклинания в 3-фланговом бою Total War + аура Традиций + Цена тактики
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.heroes[0].node = 5; s.heroes[0].army = { t1: 12, t4: 1 }; s.ap[0] = 3; s.mpw = 3; s.tdn = [2, 0, 0, 0];
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="7"]').click();
    await page.locator('[data-c3="tw-open"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
    await expect(page.locator('#c3TwBattle')).toContainText('Традиции +12');
    await page.locator('[data-tw="start"]').click();
    const spBtn = page.locator('[data-tw="spell"][data-sp="blind"]');
    await expect(spBtn).toBeVisible();
    expect(await spBtn.evaluate((b) => Math.round(b.getBoundingClientRect().height))).toBeGreaterThanOrEqual(44);
    await spBtn.click();
    await expect(page.locator('#c3TwBattle')).toContainText('Ослепление');
    await page.locator('[data-tw="x"]').click();
    await page.locator('[data-tw="force-retreat"]').click();
    await expect(page.locator('#c3TwBattle .c3-decisive')).toBeVisible();
    await page.locator('[data-tw="close"]').click();

    // Личные рекорды в Летописи + 0 px переполнения на 390 и 320
    await page.locator('[data-c3="chron"]').click();
    await expect(page.locator('#c3Chronicle')).toContainText('Личные рекорды');
    await page.locator('[data-c3="chron-close"]').click();
    for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(vp);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(over).toBeLessThanOrEqual(0);
    }
});

test('3.20 · подготовка похода, тракт и военный совет на 320 и 390', async ({page}) => {
    await openMap(page, false);
    await page.evaluate(() => {
        const s=NDC3.getState();
        s.nw=0; s.heroes[0].node=2; s.heroes[0].army={t1:12,t2:3,t3:3};
        s.own=s.own.slice(0,2)+'1'+s.own.slice(3);
        s.gar[2]=0; s.ap[0]=2; s.rd=[1,0,0,0]; s.ev=[];
        NeuroDeckC3Model.markSeen(s);
        renderCampaign3();
    });
    await page.locator('.c3-node[data-n="4"]').click();
    await page.locator('details.c3-front summary').click();
    await page.locator('[data-c3="exp-plan"][data-kind="raid"]').click();
    await expect(page.locator('.c3-front.is-exp')).toContainText('Трофеи');
    await page.evaluate(() => {
        NDC3.onDeed({kind:'habit',stat:'str',rank:'C',cardId:100});
        saveGameState();
    });
    await expect(page.locator('.c3-front.is-exp')).toContainText('Готово');
    await page.locator('[data-c3="build-front"][data-kind="road"]').click();
    await page.locator('#confirmYes').click();
    await expect(page.locator('.c3-kingroad')).toHaveCount(1);
    await page.reload();
    await page.waitForFunction(()=>window.NDC3 && NDC3.getState() && window.NDC3BattleUI);
    expect(await page.evaluate(()=>[NDC3.getState().rd[0],NDC3.getState().op.a])).toEqual([3,1]);
    await page.locator('#c3Moves [data-guide-map="0"]').click();
    await page.locator('[data-c3="tw-open"]').click();
    await page.locator('[data-tw="preset"][data-p="line"]').click();
    await page.locator('[data-tw="start"]').click();
    const before=await page.evaluate(()=>JSON.stringify([NDC3.getState().ap,NDC3BattleUI.getBattle().pRegs]));
    await page.locator('[data-tw="wing"][data-f="1"]').click();
    await expect(page.locator('[data-tw="wing"][data-f="1"]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[data-tw="order"] .c3tw-projection').first()).toContainText('Враг');
    expect(await page.evaluate(()=>JSON.stringify([NDC3.getState().ap,NDC3BattleUI.getBattle().pRegs]))).toEqual(before);
    for(const width of [320,390]) {
        await page.setViewportSize({width,height:width===320 ? 568 : 844});
        expect(await page.locator('.c3tw-card').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        expect(await page.locator('.c3tw-wings button').first().evaluate(el=>el.offsetHeight)).toBeGreaterThanOrEqual(44);
    }
    await page.locator('[data-tw="order"][data-o="charge"]').click();
    expect(await page.evaluate(()=>NDC3BattleUI.getBattle().pressUsed)).toBe(true);
    await expect(page.locator('[data-tw="wing"]')).toHaveCount(0);
});

test('3.21 · Досье полководца, перки, реликвии и боевая магия 2.0 на 320 и 390', async ({ page }) => {
    await openMap(page, false);
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.nw = 0;
        for (let i = 0; i < 4; i++) { s.heroes[i].lvl = 4; s.dc[i] = 1; }
        s.heroes[0].node = 5; s.heroes[0].army = { t1: 16, t2: 6, t4: 2 };
        s.ap[0] = 4; s.mpw = 4;
        s.bag = ['std', 'horn'];
        NeuroDeckC3Model.markSeen(s);
        saveGameState();
        renderCampaign3();
    });

    // Открываем Досье полководца: выбираем путь, перк (Озарение = 3 выбора) и эволюцию ульты
    await page.locator('[data-c3="dossier"]').click();
    await expect(page.locator('#c3Dossier')).toBeVisible();
    await expect(page.locator('#c3Dossier [data-dos="pick-perk"]')).toHaveCount(3);
    await page.locator('#c3Dossier [data-dos="choose-spec"][data-br="a"]').click();
    await page.locator('#c3Dossier [data-dos="pick-perk"]').first().click();
    await page.locator('#c3Dossier [data-dos="ult-evo"][data-br="a"]').click();
    await expect(page.locator('#c3Dossier')).toContainText('Таран');

    // Вкладка Арсенал: надеваем 2 реликвии → сет Авангарда → передаём Штандарт Мудрецу
    await page.locator('#c3Dossier [data-dos="tab"][data-t="arsenal"]').click();
    await page.locator('#c3Dossier [data-dos="equip"][data-rid="std"]').click();
    await page.locator('#c3Dossier [data-dos="equip"][data-rid="horn"]').click();
    await expect(page.locator('#c3Dossier')).toContainText('Комплект Авангарда');
    await page.locator('#c3Dossier [data-dos="transfer"][data-sl="0"][data-to="1"]').click();
    expect(await page.evaluate(() => NDC3.getState().eq[1][0])).toBe('std');

    // Вкладка Гримуар: Резонанс и 8 заклинаний
    await page.locator('#c3Dossier [data-dos="tab"][data-t="grimoire"]').click();
    await expect(page.locator('#c3Dossier')).toContainText('Резонанс +25%');
    await expect(page.locator('#c3Dossier')).toContainText('Цепная молния');
    await page.locator('#c3Dossier [data-dos="close"]').first().click();
    await expect(page.locator('#c3Dossier')).toHaveCount(0);

    // 3-фланговый бой: таргетинг фланга «Левый» + Цепная молния (Ф1) → Воскрешение (Ф2)
    await page.locator('.c3-node[data-n="7"]').click();
    await page.locator('[data-c3="tw-open"]').click();
    await page.locator('[data-tw="start"]').click();
    await expect(page.locator('#c3TwBattle [data-tw="ability"]')).toContainText('Таран');
    await page.locator('#c3TwBattle .c3tw-tgtbtn[data-tw="sp-target"][data-f="0"]').click();
    await expect(page.locator('#c3TwBattle .c3tw-tgtbtn[data-tw="sp-target"][data-f="0"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#c3TwBattle [data-tw="spell"][data-sp="chain"]').click();
    await expect(page.locator('#c3TwBattle')).toContainText('Цепная молния');
    await page.locator('#c3TwBattle [data-tw="order"][data-o="shieldwall"]').click();
    const stillFighting = await page.evaluate(() => NDC3BattleUI.getBattle().phase === 2);
    if (stillFighting) {
        await page.locator('#c3TwBattle [data-tw="spell"][data-sp="resurrect"]').click();
        await expect(page.locator('#c3TwBattle')).toContainText('Воскрешение');
    }
    for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
        expect(await page.locator('.c3tw-card').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
});
