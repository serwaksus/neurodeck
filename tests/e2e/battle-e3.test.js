// П3.3 (3.5 Э3 «Бой»): в карточке враждебного узла видны стойка врага и метка «×2» у тактики-ответа;
// после боя открывается экран итога (#c3Battle) с задником battle-*, строками сил, потерь и добычи (или подсказкой при поражении),
// всплывающего тоста нет, кнопка «Дальше» закрывает экран; при prefers-reduced-motion анимаций нет, высота вкладки ≤ 2110 px.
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

test('П3.3: стойка врага + метка ×2 → победа и поражение открывают экран итога без тоста; «Дальше» закрывает; без анимаций при reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [{ id: 1, name: 'Бег', rank: 'SSS', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 }];
    await page.addInitScript(initStorage, JSON.stringify(s));

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // Подготавливаем героя у Оплота Лени (узел 7, сосед — топь 5) со слабой армией → проверяем поражение
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.nw = 0;
        st.heroes[0].node = 5;
        st.ap[0] = 6;
        st.heroes[0].army = { t1: 15, t3: 0, t5: 0 };
        renderCampaign3();
    });
    const h = await page.evaluate(() => document.getElementById('view-strongholds').scrollHeight);
    expect(h).toBeLessThanOrEqual(2110);

    await page.evaluate(() => { document.querySelector('.c3-node[data-n="7"]').click(); });
    await expect(page.locator('.c3-stance')).toBeVisible();
    await expect(page.locator('.c3-stance')).toContainText('Стойка:');
    await expect(page.locator('.c3-stance')).toContainText('×2');

    await page.locator('[data-c3="atk"]').click();
    await expect(page.locator('.c3-tac.is-counter')).toHaveCount(1);
    await expect(page.locator('.c3-tac.is-counter .c3-tac2x')).toHaveText('×2');

    // Поражение (без тактики) → экран итога с подсказкой чего не хватило, тоста нет
    await page.evaluate(() => { document.getElementById('toast').classList.remove('show'); });
    await page.locator('[data-c3="tac"][data-i="none"]').click();
    await expect(page.locator('#c3Battle')).toBeVisible();
    await expect(page.locator('#c3Battle .c3-bcard')).toContainText('Штурм отбит');
    await expect(page.locator('#c3Battle .c3-bmath')).toContainText('Сила');
    await expect(page.locator('#c3Battle .c3-bcard')).toContainText('Не хватило');
    await expect(page.locator('#c3Battle .c3-bcard')).toContainText('Потери:');
    await expect(page.locator('#c3Battle img.c3-bstage-bg')).toHaveAttribute('src', /battle-body\.webp/);
    await expect(page.locator('#toast.show')).toHaveCount(0);

    // Анимаций нет при reduced-motion
    const anim = await page.evaluate(() => {
        const c = document.querySelector('#c3Battle .c3-bcard');
        return c ? getComputedStyle(c).animationName : '';
    });
    expect(anim).toBe('none');

    // Кнопка «Дальше» закрывает экран
    await page.locator('[data-c3="battle-close"]').click();
    await expect(page.locator('#c3Battle')).toHaveCount(0);

    // Победа на оплоте контр-тактикой → добыча, падение оплота и ключ Поверенного, тоста нет
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.heroes[0].army = { t1: 120, t3: 8, t5: 0 };
        st.ap[0] = 6;
        renderCampaign3();
        if (!document.querySelector('[data-c3="atk"]')) document.querySelector('.c3-node[data-n="7"]').click();
    });
    await page.locator('[data-c3="atk"]').click();
    await page.locator('.c3-tac.is-counter').click();
    await expect(page.locator('#c3Battle')).toBeVisible();
    await expect(page.locator('#c3Battle .c3-bcard')).toContainText('Победа');
    await expect(page.locator('#c3Battle .c3-bmath')).toContainText('снята · ответ ×2');
    await expect(page.locator('#c3Battle .c3-bcard')).toContainText('Добыча:');
    await expect(page.locator('#c3Battle .c3-beff')).toContainText('Оплот');
    await expect(page.locator('#c3Battle .c3-beff')).toContainText('ключ');
    await expect(page.locator('#toast.show')).toHaveCount(0);

    await page.locator('[data-c3="battle-close"]').click();
    await expect(page.locator('#c3Battle')).toHaveCount(0);
});
