// E2E-проверка пилота «Данжн Мастер» (Карта 1: 4 Акта + «Плен Мудреца» + спор героев + общая память) на 390×844.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function makeCleanProfile() {
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Бег', rank: 'A', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 4, daysActive: 3 },
        { id: 102, name: 'Чтение', rank: 'A', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 4, daysActive: 3 },
        { id: 103, name: 'Звонок', rank: 'A', stat: 'cha', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 4, daysActive: 3 }
    ];
    s.strongholds = [];
    s.army = { units: {}, week: 1 };
    return s;
}

function initStorage(opts) {
    if (opts.nonWebdriver) {
        try { Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true }); } catch (e) {}
    }
    if (sessionStorage.getItem('__ndDmSeed')) return;
    sessionStorage.setItem('__ndDmSeed', '1');
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', opts.seedJson);
    localStorage.setItem('neurodeck_gen', '1');
    if (opts.aiCfg) localStorage.setItem('nd_ai_cfg_v1', JSON.stringify(opts.aiCfg));
}

test('DM Пилот (офлайн-режим): Акт I + спор героев → выбор Обета → перезагрузка → Плен Мудреца → обмен из карточки DM → Летопись', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initStorage, { seedJson: JSON.stringify(makeCleanProfile()), nonWebdriver: true });

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3 && window.NDAI, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1. Видна карточка Акта I, 3 спорящих голоса героев, кнопки >= 44px и 0px overflow
    const dm = page.locator('.ndai-dm');
    await expect(dm).toBeVisible();
    await expect(dm).toContainText('Акт I');
    await expect(dm).toContainText('Воитель');
    await expect(dm).toContainText('Мудрец');
    await expect(dm).toContainText('Подвижник');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const heights = await page.evaluate(() => [...document.querySelectorAll('.ndai-dm-choice')].map((b) => Math.round(b.getBoundingClientRect().height)));
    expect(heights.length).toBe(3);
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);

    // 2. Выбор «Обет Подвижника» реально включает Перемирие с Рассеянностью (0 ОД) и сворачивает карточку
    await page.locator('[data-ndai="dm-choose"][data-cid="act1_vow"]').click();
    await expect(page.locator('.ndai-dm.is-done')).toBeVisible();
    expect(await page.evaluate(() => Boolean(NDC3.getState().fac[1].truce))).toBe(true);

    // 3. Перезагрузка сохраняет решение Акта I и сворачивание; кнопка «Совет» раскрывает его обратно
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.ndai-dm.is-done')).toBeVisible();
    await page.locator('[data-ndai="dm-toggle"]').click();
    await expect(page.locator('.ndai-dm-choice.is-picked')).toContainText('Курс Подвижника');

    // 4. Поражение Мудреца на Библиотеке-копи переключает DM на кризис «Плен Мудреца»
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.heroes[1].node = 9; st.ap[1] = 2;
        st.res['in'] = 2; st.res.g = 30;
        saveGameState(); renderCampaign3();
    });
    await page.locator('.c3-tab[data-h="1"]').click();
    await page.locator('.c3-node[data-n="10"]').click();
    await page.locator('[data-c3="atk"][data-n="10"]').click();
    await page.locator('[data-c3="tac"][data-n="10"][data-i="none"]').click();
    await page.locator('#c3Battle [data-c3="battle-close"]').click();

    await expect(page.locator('.ndai-dm')).toContainText('Плен Мудреца');
    await expect(page.locator('.ndai-dm')).toContainText('Посол');
    // Освобождаем прямо из кнопки DM «Путь Посла: выменять пленника»
    await page.locator('[data-ndai="dm-choose"][data-cid="cap_exchange"]').click();
    expect(await page.evaluate(() => ({ cap: NDC3.getState().cap || null, n: NDC3.getState().heroes[1].node, fate: NDAI.getDmMemory().sageFate }))).toEqual({ cap: null, n: 8, fate: 'exchange' });

    // 5. После падения первого оплота (узел 7) Акт II помнит выкуп Мудреца, а Дневник показывает Летопись Мастера
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.fac[0].dead = 1;
        st.own = st.own.slice(0, 7) + '1' + st.own.slice(8);
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('.ndai-dm')).toContainText('Акт II');
    await expect(page.locator('.ndai-dm')).toContainText('Влиянием и золотом');
    await page.locator('.bnav-btn[data-view="stats"]').click();
    await expect(page.locator('#view-stats')).toContainText('Летопись Мастера');
    await expect(page.locator('#view-stats')).toContainText('Посол выменял Мудреца');
});

test('DM Пилот (живой прокси NVIDIA role=dm): запрос сцены, рендер ✦ NVIDIA, кеш через reload и передача памяти', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    const calls = [];
    await page.route('**/v1/oracle', async (route) => {
        const reqBody = JSON.parse(route.request().postData() || '{}');
        calls.push(reqBody);
        if (reqBody.role === 'dm') {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    ok: true,
                    role: 'dm',
                    model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
                    data: {
                        title: 'Живой зов NVIDIA: Ворота открыты',
                        narration: 'Чтение и Бег держат стены Академии, но Лень уже смотрит на шахты. Сделай первый ход кампании.',
                        voices: [
                            { h: 0, text: 'Сталь решает спор быстрее любых речей!' },
                            { h: 1, text: 'Не трать ополчение впустую — сперва расчёт.' }
                        ],
                        choiceNotes: { act1_march: 'Повести Воителя к Сталелитейной шахте' },
                        memoryLine: 'Ворота четырёх городов распахнулись.'
                    }
                })
            });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { verdict: 'Строй крепок', habitAction: 'Закрой Чтение', mapMove: 'Найми полк' } }) });
    });

    await page.addInitScript(initStorage, {
        seedJson: JSON.stringify(makeCleanProfile()),
        nonWebdriver: false,
        aiCfg: { url: 'https://mock-dm.local/nd-ai', pin: 'test-pin-8888', enabled: true, roles: { advisor: true, commander: true, forge: true, spirit: true } }
    });

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await expect(page.locator('.ndai-dm')).toContainText('✦ NVIDIA');
    await expect(page.locator('.ndai-dm')).toContainText('Живой зов NVIDIA: Ворота открыты');
    await expect(page.locator('.ndai-dm')).toContainText('Сталь решает спор быстрее любых речей!');
    const dmCalls1 = calls.filter((c) => c.role === 'dm');
    expect(dmCalls1.length).toBe(1);
    expect(dmCalls1[0].payload.legalChoiceIds).toEqual(['act1_march', 'act1_cautious', 'act1_vow']);

    // Перезагрузка берёт сцену из кэша без повторного запроса к LLM
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.ndai-dm')).toContainText('Живой зов NVIDIA: Ворота открыты');
    expect(calls.filter((c) => c.role === 'dm').length).toBe(1);
});

test('DM Этап 2 (UI 390×844): доверие героев, «Слово Правителя» (dm_reply), развилка Ультиматума и Карта 2 «Ледяной рубеж»', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    const replyCalls = [];
    await page.route('**/v1/oracle', async (route) => {
        if (route.request().method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-ND-AI-Pin, X-TG-Init-Data' } });
        }
        const cors = { 'Access-Control-Allow-Origin': '*' };
        const reqBody = JSON.parse(route.request().postData() || '{}');
        if (reqBody.role === 'dm_reply') {
            replyCalls.push(reqBody);
            return route.fulfill({
                status: 200,
                headers: cors,
                contentType: 'application/json',
                body: JSON.stringify({
                    ok: true, role: 'dm_reply',
                    data: {
                        voices: [{ h: 0, text: 'Принято, владыка — клинки готовы!' }, { h: 3, text: 'Казна запомнит это слово.' }],
                        memoryLine: 'Правитель обратился к совету: ни шагу назад.'
                    }
                })
            });
        }
        return route.fulfill({ status: 400, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_role' }) });
    });

    await page.addInitScript(initStorage, {
        seedJson: JSON.stringify(makeCleanProfile()),
        nonWebdriver: true,
        aiCfg: { url: 'https://mock-dm.local/nd-ai', pin: 'test-pin-8888', enabled: true, roles: { advisor: true, commander: true, forge: true, spirit: true } }
    });

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1. «✍ Ответить Совету» в Акте I → отправляет dm_reply и показывает реакцию 2 героев + переживает reload
    await page.locator('[data-ndai="dm-reply-open"]').click();
    await page.locator('#ndDmSpeech').fill('Ни шагу назад — идём вперёд!');
    await page.locator('[data-ndai="dm-reply-send"]').click();
    await expect(page.locator('.ndai-dm-replyout')).toContainText('Принято, владыка — клинки готовы!');
    expect(replyCalls.length).toBe(1);

    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.ndai-dm-replyout')).toContainText('Ни шагу назад — идём вперёд!');

    // 2. Выбор курса Воителя в Акте I сдвигает доверие (Воитель +1, Посол -1), а тени >= 3 открывают «Ультиматум Порока»
    await page.locator('[data-ndai="dm-choose"][data-cid="act1_march"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.fac[0].sh = [1, 1, 1, 0, 0, 0, 0];
        st.res.g = 60;
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('.ndai-dm')).toContainText('Ультиматум Порока');
    await expect(page.locator('.ndai-dm-trust')).toContainText('+1');
    await expect(page.locator('.ndai-dm-trust')).toContainText('-1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.locator('[data-ndai="dm-choose"][data-cid="wk_provoke"]').click();
    expect(await page.evaluate(() => ({ dp0: NDC3.getState().dp && NDC3.getState().dp[0], trust0: NDAI.getDmMemory().trust[0] }))).toEqual({ dp0: 'provoke', trust0: 2 });

    // 3. Переход на Карту 2 «Ледяной рубеж» открывает пролог биома с переносом эха
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.mp = 2; st.cyc = 1; st.bio = 'frost_march'; st.wk = 0; st.done = 0;
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('.ndai-dm')).toContainText('Карта 2 · Ледяной рубеж');
    expect(await page.evaluate(() => NDAI.getDmMemory().map)).toBe(2);
});

test('Волна 0.5 (UI 390×844): пакетный «Совет эволюции дня» без каскада окон + лента «Вестник Короны» + дедуп плена', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const prof = makeCleanProfile();
    prof.forged[0].mastery = 6; prof.forged[0].masteryThreshold = 7; prof.forged[0].meta = '⚔ 15 мин · утро';
    prof.forged[1].mastery = 6; prof.forged[1].masteryThreshold = 7; prof.forged[1].meta = '🧠 20 мин · вечер';
    await page.addInitScript(initStorage, { seedJson: JSON.stringify(prof), nonWebdriver: true });

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3 && window.NDAI, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // 1. Закрываем 2 карточки, обе повышают ранг → ни одного внезапного #editCardModal!
    await page.locator('.card-complete-btn[data-action="complete-card"][data-id="101"]').last().click();
    await page.locator('.card-complete-btn[data-action="complete-card"][data-id="102"]').last().click();
    await page.waitForTimeout(1200);
    await expect(page.locator('#editCardModal')).not.toHaveClass(/show/);

    // 2. Появился чип «✨ Эволюция дня (2)» — открываем единый пакетный лист и применяем +5 мин + путь к 1-й карточке
    const evoChip = page.locator('#dashboardBar [data-action="open-evo-batch"]');
    await expect(evoChip).toContainText('Эволюция дня (2)');
    await evoChip.click();
    await expect(page.locator('#ndEvoBatchModal')).toHaveClass(/is-open/);
    await expect(page.locator('#ndEvoBatchModal .ndai-evo-item')).toHaveCount(2);
    await page.locator('#ndEvoBatchModal [data-evo="path"][data-id="101"][data-val="depth"]').click();
    await page.locator('#ndEvoBatchModal [data-evo="min"][data-id="101"]').click();
    await page.locator('#ndEvoBatchModal [data-evo="apply-all"]').click();
    await expect(page.locator('#ndEvoBatchModal')).not.toHaveClass(/is-open/);
    await expect(evoChip).toHaveCount(0);
    expect(await page.evaluate(() => {
        const c = FORGED.find((x) => x.id === 101);
        return { evo: c.evolutionPath, meta: c.meta };
    })).toEqual({ evo: 'depth', meta: '⚔ 20 мин · утро' });

    // 3. В Королевстве: лента «Вестник Короны» сворачивает статусы, а при плене с активным DM .c3-capbox не дублируется
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.heroes[1].node = 9; st.ap[1] = 2;
        st.deb = 1;
        NeuroDeckC3Model.engage(st, 1, 10, null);
        saveGameState(); renderCampaign3();
    });
    await expect(page.locator('.c3-herald-strip')).toBeVisible();
    await expect(page.locator('.ndai-dm[data-scene="cap_ambush"] .ndai-dm-capmeta')).toBeVisible();
    await expect(page.locator('.c3-capbox')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
