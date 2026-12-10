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
