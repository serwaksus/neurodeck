// П6.3 (3.5 Э6 «Экономика: полное дерево»):
// лист города показывает дерево из 8 построек (включая стройку издалека и метку «Совет»);
// постройка Казарм открывает найм T2 с портретом unit-t2; вторая стройка за день заблокирована; «Нанять всех» нанимает в 1 клик.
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

test('П6.3: дерево из 8 построек + «Совет», стройка издалека, 1 стройка/день, Казармы → найм T2, «Нанять всех»', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initStorage, JSON.stringify(seedSave()));

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // 1. Герой Тела стоит ДАЛЕКО (узел 1) — клик по городу 0 показывает вид города и дерево из 8 построек издалека
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.nw = 0; st.seen = '1'.repeat(st.seen.length);
        st.heroes[0].node = 1;
        st.res = { g: 1200, st: 60, kn: 60, wl: 60, in: 60 };
        renderCampaign3();
        document.querySelector('.c3-node[data-n="0"]').click();
    });
    await expect(page.locator('.c3-townview img.c3-tvimg')).toBeVisible();
    await expect(page.locator('.c3-btree .c3-btile')).toHaveCount(8);
    await expect(page.locator('.c3-btree .c3-adv')).toHaveCount(1);
    await expect(page.locator('[data-c3="hire"]')).toHaveCount(0); // найм без героя скрыт

    // Строим Зал 1 (Кузню) издалека → вторая стройка в городе 0 заблокирована
    await page.locator('[data-c3="hall-at"][data-town="0"]').click();
    expect(await page.evaluate(() => NDC3.getState().towns[0].hall)).toBe(1);
    await expect(page.locator('[data-c3="th"][data-town="0"]')).toBeDisabled();
    await expect(page.locator('[data-c3="dw-at"][data-town="0"][data-t="t2"]')).toBeDisabled();

    // В ДРУГОМ своём городе (Академия, узел 8) стройка сегодня ещё доступна — строим Ратушу 1
    await page.evaluate(() => { document.querySelector('.c3-node[data-n="8"]').click(); });
    await expect(page.locator('[data-c3="th"][data-town="1"]')).toBeEnabled();
    await page.locator('[data-c3="th"][data-town="1"]').click();
    expect(await page.evaluate(() => NDC3.getState().towns[1].th)).toBe(1);

    // 2. Следующий день + герой в городе 0 → строим Казармы (t2) → открывается найм T2 с портретом unit-t2.webp
    await page.evaluate(() => {
        const st = NDC3.getState();
        delete st.towns[0].bd;
        st.heroes[0].node = 0;
        st.towns[0].pool.t2 = 5;
        renderCampaign3();
        document.querySelector('.c3-node[data-n="0"]').click();
    });
    await expect(page.locator('[data-c3="dw-at"][data-town="0"][data-t="t2"]')).toBeEnabled();
    await page.locator('[data-c3="dw-at"][data-town="0"][data-t="t2"]').click();
    expect(await page.evaluate(() => NDC3.getState().towns[0].dw.t2)).toBe(1);

    // Кнопка найма T2 открылась с портретом unit-t2.webp; вторая стройка за день снова заблокирована
    await expect(page.locator('[data-c3="hire"][data-t="t2"]')).toBeEnabled();
    await expect(page.locator('[data-c3="hire"][data-t="t2"] img.c3-uimg')).toHaveAttribute('src', /unit-t2\.webp/);
    await expect(page.locator('[data-c3="dw-at"][data-town="0"][data-t="t3"]')).toBeDisabled();

    // 3. «Нанять всех» нанимает T2 и T1 одним нажатием
    await page.locator('[data-c3="hire-all"]').click();
    const army = await page.evaluate(() => NDC3.getState().heroes[0].army);
    expect(army.t2).toBe(5);
    expect(army.t1).toBeGreaterThan(8);
});
