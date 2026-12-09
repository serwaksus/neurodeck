// Прототип «Плен Мудреца»: сквозные UI-прогоны через обычные кнопки интерфейса на 390×844.
// Проверяет: поражение на Библиотеке-копи → плен и маршрут конвоя на карте → перенаправление ОД Разума →
// перезагрузка (сохранение состояния) → освобождение (перехват / обмен через Посла / выход по сроку) → перезагрузка.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function initProfile(seedJson) {
    if (sessionStorage.getItem('__ndCapSeed')) return;
    sessionStorage.setItem('__ndCapSeed', '1');
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', seedJson);
    localStorage.setItem('neurodeck_gen', '1');
}

function makeProfile() {
    const s = seedSave();
    s.forged = [
        { id: 101, name: 'Бег', rank: 'AA', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 },
        { id: 102, name: 'Чтение', rank: 'A', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 },
        { id: 103, name: 'Звонок', rank: 'A', stat: 'cha', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 5, daysActive: 3 }
    ];
    return s;
}

test('Плен Мудреца (UI): поражение на Библиотеке-копи → карта и перенаправление ОД → перезагрузка → перехват конвоя → перезагрузка', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initProfile, JSON.stringify(makeProfile()));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // 1. На вкладке Королевство подготавливаем слабый отряд Мудреца у Библиотеки-копи (10) и идём в штурм кнопками
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.heroes[1].node = 9;
        st.heroes[1].army = { t1: 7, t3: 0, t5: 0 }; // 14 < 18 → поражение
        st.ap[1] = 2;
        st.heroes[0].node = 0;
        st.heroes[0].army = { t1: 15, t3: 0, t5: 0 }; // 30 > эскорт 20
        st.ap[0] = 3;
        saveGameState();
        renderCampaign3();
    });

    await page.locator('.c3-tab[data-c3="hero"][data-h="1"]').click();
    await page.locator('.c3-node[data-n="10"]').click();
    await page.locator('[data-c3="atk"][data-n="10"]').click();
    await page.locator('[data-c3="tac"][data-n="10"][data-i="none"]').click();
    await expect(page.locator('#c3Battle')).toContainText('Мудрец попал в плен');
    await page.locator('#c3Battle [data-c3="battle-close"]').click();

    // 2. На карте видны конвой, маршрут, срок и перенаправление ОД Разума → Воителю
    await expect(page.locator('.c3-capbox')).toContainText('Плен Мудреца');
    await expect(page.locator('.c3-capbox')).toContainText('осталось 3 дня');
    await expect(page.locator('.c3-capbox')).toContainText('Библиотека-копи');
    await expect(page.locator('.c3-capbox')).toContainText('Застава');
    await expect(page.locator('.c3-capbox')).toContainText('Воитель');
    await expect(page.locator('.c3-caproute')).toHaveCount(1);
    await expect(page.locator('.c3-tab[data-h="1"] .c3-tabap')).toContainText('в плену');
    await expect(page.locator('.c3-node[data-n="10"]')).toContainText('⛓');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // Tap-target >= 44px для обеих кнопок развязки на 390x844
    const btnSizes = await page.evaluate(() => ['cap-intercept', 'cap-exchange'].map((k) => {
        const r = document.querySelector('[data-c3="' + k + '"]').getBoundingClientRect();
        return { k, w: Math.round(r.width), h: Math.round(r.height) };
    }));
    for (const b of btnSizes) expect(b.h).toBeGreaterThanOrEqual(44);

    // 3. Перезагрузка сохраняет плен и маршрут
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.c3-capbox')).toContainText('осталось 3 дня');
    await expect(page.locator('.c3-caproute')).toHaveCount(1);

    // 4. Карточка Разума на «Колоде» засчитывается в личный прогресс, а ОД идёт Воителю (Мудрецу 0)
    const beforeDeed = await page.evaluate(() => ({ ap0: NDC3.getState().ap[0], ap1: NDC3.getState().ap[1], kn: NDC3.getState().res.kn, comps: HERO.dailyCompletions }));
    await page.locator('.bnav-btn[data-view="deck"]').click();
    await expect(page.locator('.card-war-tag', { hasText: 'В плену' })).toContainText('Воитель');
    await page.locator('.card-complete-btn[data-action="complete-card"][data-id="102"]').last().click();
    const afterDeed = await page.evaluate(() => ({ ap0: NDC3.getState().ap[0], ap1: NDC3.getState().ap[1], kn: NDC3.getState().res.kn, comps: HERO.dailyCompletions }));
    expect(afterDeed.comps).toBe(beforeDeed.comps + 1);
    expect(afterDeed.ap0).toBeGreaterThan(beforeDeed.ap0);
    expect(afterDeed.ap1).toBe(beforeDeed.ap1);
    expect(afterDeed.kn).toBe(beforeDeed.kn + 1);

    // 5. Воитель марширует кнопками на рубеж (0 → 1 → 3) и перехватывает конвой кнопкой UI
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.locator('.c3-tab[data-c3="hero"][data-h="0"]').click();
    await page.locator('.c3-node[data-n="3"]').click();
    await page.locator('[data-c3="go"]').click(); // 0 → 1 → 3 (Обелиск)
    await expect(page.locator('[data-c3="cap-intercept"]')).toBeEnabled();
    await page.locator('[data-c3="cap-intercept"]').click();
    await expect(page.locator('.c3-capbox')).toHaveCount(0);
    await expect(page.locator('.c3-caproute')).toHaveCount(0);
    expect(await page.evaluate(() => ({ n: NDC3.getState().heroes[1].node, capd: NDC3.getState().capd }))).toEqual({ n: 8, capd: 1 });

    // 6. Перезагрузка сохраняет освобождение; на следующий день карточка Разума снова даёт ОД Мудрецу
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.c3-capbox')).toHaveCount(0);
    expect(await page.evaluate(() => NDC3.getState().heroes[1].node)).toBe(8);
    // Ускоряем только смену суток → проверяем возврат ОД Разума на Мудреца
    const nextRes = await page.evaluate(() => {
        NDC3.dayEnd(getMSKDayKey(Date.now() + 86400000));
        const ap0B = NDC3.getState().ap[0], ap1B = NDC3.getState().ap[1];
        const r = NDC3.onDeed({ kind: 'habit', stat: 'int', rank: 'A' });
        return { r, ap0Delta: NDC3.getState().ap[0] - ap0B, ap1Delta: NDC3.getState().ap[1] - ap1B };
    });
    expect(nextRes.r.hero).toBe(1);
    expect(nextRes.ap1Delta).toBeGreaterThan(0);
    expect(nextRes.ap0Delta).toBe(0);
});

test('Плен Мудреца (UI): обмен через Посла (2 🤝 + 15 💰, 0 ОД) и гарантированный выход по сроку без ресурсов', async ({ page }) => {
    test.setTimeout(60000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initProfile, JSON.stringify(makeProfile()));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && NDC3.getState() && window.renderCampaign3, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // Ветка А: Обмен через Посла
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length); st.nw = 0;
        st.heroes[1].node = 9; st.heroes[1].army = { t1: 7, t3: 0, t5: 0 }; st.ap[1] = 2;
        st.res['in'] = 2; st.res.g = 30;
        saveGameState(); renderCampaign3();
    });
    await page.locator('.c3-tab[data-h="1"]').click();
    await page.locator('.c3-node[data-n="10"]').click();
    await page.locator('[data-c3="atk"][data-n="10"]').click();
    await page.locator('[data-c3="tac"][data-n="10"][data-i="none"]').click();
    await page.locator('#c3Battle [data-c3="battle-close"]').click();
    await expect(page.locator('[data-c3="cap-exchange"]')).toBeEnabled();
    await page.locator('[data-c3="cap-exchange"]').click();
    await expect(page.locator('.c3-capbox')).toHaveCount(0);
    expect(await page.evaluate(() => ({ n: NDC3.getState().heroes[1].node, g: NDC3.getState().res.g, inf: NDC3.getState().res['in'], dp1: NDC3.getState().dp && NDC3.getState().dp[1] }))).toEqual({ n: 8, g: 15, inf: 0, dp1: 'exchange' });

    // Ветка Б: Проигрыш перехвата + 0 ресурсов + выход по сроку за 3 смены суток
    await page.evaluate(() => {
        const st = NDC3.getState();
        delete st.capd; delete st.dp;
        st.heroes[1].node = 9; st.heroes[1].army = { t1: 7, t3: 0, t5: 0 }; st.ap[1] = 2;
        st.heroes[0].node = 3; st.heroes[0].army = { t1: 6, t3: 0, t5: 0 }; st.ap[0] = 3;
        st.res = { g: 0, st: 0, kn: 0, wl: 0, in: 0 };
        saveGameState(); renderCampaign3();
    });
    await page.locator('.c3-tab[data-h="1"]').click();
    await page.locator('.c3-node[data-n="10"]').click();
    await page.locator('[data-c3="atk"][data-n="10"]').click();
    await page.locator('[data-c3="tac"][data-n="10"][data-i="none"]').click();
    await page.locator('#c3Battle [data-c3="battle-close"]').click();
    await expect(page.locator('[data-c3="cap-exchange"]')).toBeDisabled();
    await page.locator('.c3-tab[data-h="0"]').click();
    await page.locator('[data-c3="cap-intercept"]').click(); // проигрыш перехвата
    await expect(page.locator('.c3-capbox')).toBeVisible();

    // 3 смены суток → конвой 10 → 12 → 15 → гарантированный выход в Академию (8)
    const steps = await page.evaluate(() => {
        const out = [];
        for (let d = 1; d <= 3; d++) {
            const next = new Date(Date.parse(NDC3.getState().day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
            NDC3.dayEnd(next);
            const ci = NeuroDeckC3Model.captiveInfo(NDC3.getState());
            out.push(ci ? { node: ci.node, left: ci.left } : { freedAt: NDC3.getState().heroes[1].node });
        }
        return out;
    });
    expect(steps).toEqual([{ node: 12, left: 2 }, { node: 15, left: 1 }, { freedAt: 8 }]);
    await expect(page.locator('.c3-capbox')).toHaveCount(0);
});
