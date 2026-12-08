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
        st.res.g = 250;
        st.res['in'] = 10;
        st.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 2, t5: 1 };
        renderCampaign3();
    });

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

    // 3. Т3 Осада Оплота Лени (7) → 1 ОД, затем «⚔ Командовать боем»
    await page.locator('.c3-node[data-n="7"]').click();
    await expect(page.locator('[data-c3="siege-on"]')).toBeVisible();
    await page.locator('[data-c3="siege-on"]').click();
    await expect(page.locator('.c3-siegebar')).toBeVisible();

    // 4. Т1–Т2 Открываем интерактивный театр Total War
    await page.locator('[data-c3="tw-open"]').click();
    await expect(page.locator('#c3TwBattle')).toBeVisible();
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

    // Старт боя и проход фаз до завершения
    await page.locator('#c3TwBattle [data-tw="start"]').click();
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
});
