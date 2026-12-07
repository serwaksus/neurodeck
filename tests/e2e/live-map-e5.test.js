// П5.1–П5.3 (3.5 Э5 «Живая карта»):
// П5.1: с манифестом подложка и токены рисуются картинками с подписями; при 404 — прежний запасной вид без ошибок;
// П5.2: предпросмотр пути с ценой каждого шага и итогом, поход фигурки героя по рёбрам (≤ 250 мс/ребро), 0 переходов в eco / reduced-motion;
// П5.3: на 390×844 у карты нет горизонтальной прокрутки, область нажатия каждого из 33 узлов ≥ 44×44 px, клик по городу открывает вид города.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function initStorage(seedJson, perfMode) {
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', perfMode || 'performance');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', seedJson);
}

test('П5.1 + П5.2 + П5.3: живая карта 390 px без скролла, узлы ≥ 44 px, шаги-цены, поход героя и мгновенный режим в reduced-motion', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(({ j, m }) => {
        localStorage.clear();
        localStorage.setItem('neurodeck_onboarding_done', '1');
        localStorage.setItem('neurodeck_starter_done', '1');
        localStorage.setItem('neurodeck_perf_mode', m);
        ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
        localStorage.setItem('neurodeck_full_save', j);
    }, { j: JSON.stringify(seedSave()), m: 'performance' });

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await page.evaluate(() => {
        const st = NDC3.getState();
        st.nw = 0;
        st.seen = '111111110000000000000000000000001'; // регион Тела + Цитадель открыты, остальные в тумане
        st.ap[0] = 6;
        renderCampaign3();
    });

    // П5.1: подложка и токены картинками, подписи и бейджи боя/стойки на месте
    await expect(page.locator('html')).toHaveClass(/has-art/);
    const mapBg = await page.evaluate(() => getComputedStyle(document.querySelector('.c3-map')).backgroundImage);
    expect(mapBg).toMatch(/c3-map\.webp/);
    await expect(page.locator('.c3-node[data-n="7"] img.c3-mimg')).toHaveAttribute('src', /c3-bastion-body\.webp/);
    await expect(page.locator('.c3-node[data-n="7"] .c3-stbadge')).toBeVisible();
    await expect(page.locator('.c3-node[data-n="32"] .c3-nlabel')).toHaveText('Цитадель');
    await expect(page.locator('.c3-node[data-n="0"]')).toHaveClass(/is-own/);
    await expect(page.locator('.c3-node[data-n="0"]')).toHaveClass(/sp-body/);

    // П5.3: 390×844 — у карты нет горизонтальной прокрутки и все 33 узла ≥ 44×44 px
    const geom = await page.evaluate(() => {
        const wrap = document.querySelector('.c3-mapwrap');
        const map = document.querySelector('.c3-map');
        const nodes = [...document.querySelectorAll('.c3-node')];
        const minW = Math.min(...nodes.map((n) => n.getBoundingClientRect().width));
        const minH = Math.min(...nodes.map((n) => n.getBoundingClientRect().height));
        return {
            docOverflow: document.documentElement.scrollWidth - window.innerWidth,
            wrapOverflow: wrap.scrollWidth - wrap.clientWidth,
            mapW: map.getBoundingClientRect().width,
            count: nodes.length, minW, minH
        };
    });
    expect(geom.docOverflow).toBeLessThanOrEqual(0);
    expect(geom.wrapOverflow).toBeLessThanOrEqual(0);
    expect(geom.mapW).toBeLessThanOrEqual(390);
    expect(geom.count).toBe(33);
    expect(geom.minW).toBeGreaterThanOrEqual(44);
    expect(geom.minH).toBeGreaterThanOrEqual(44);

    // Клик по городу 0 открывает лист города с town-view-body.webp в шапке
    await page.evaluate(() => { document.querySelector('.c3-node[data-n="0"]').click(); });
    await expect(page.locator('.c3-townview img.c3-tvimg')).toHaveAttribute('src', /town-base-body\.webp/);

    // П5.2: предпросмотр маршрута до Топи (узел 5: 0→1→3→5, шаги 1, 1, 2 = 4 хода)
    await page.evaluate(() => { document.querySelector('.c3-node[data-n="5"]').click(); });
    await expect(page.locator('.c3-route')).toHaveCount(1);
    const stepTexts = await page.locator('.c3-steptxt').allTextContents();
    expect(stepTexts).toEqual(['1', '1', '2']);
    await expect(page.locator('.c3-rtinfo')).toContainText('4 хода');
    await expect(page.locator('.c3-rtinfo')).toContainText('хватает');

    // Плавный поход фигурки героя по рёбрам (≤ 250 мс/ребро) → герой стоит на узле 5
    await page.locator('[data-c3="go"]').click();
    await expect(page.locator('.c3-walker')).toHaveCount(1);
    const stepMs = await page.evaluate(() => parseInt(document.querySelector('.c3-walker').style.getPropertyValue('--step-ms'), 10));
    expect(stepMs).toBeGreaterThan(0);
    expect(stepMs).toBeLessThanOrEqual(250);
    await expect(page.locator('.c3-walker')).toHaveCount(0, { timeout: 2500 });
    await expect(page.locator('.c3-node[data-n="5"].is-active .c3-hero')).toBeVisible();

    // При prefers-reduced-motion: reduce перехода нет — фигурка сразу на новом узле (0 .c3-walker)
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { document.querySelector('.c3-node[data-n="3"]').click(); });
    await page.locator('[data-c3="go"]').click();
    await expect(page.locator('.c3-walker')).toHaveCount(0);
    await expect(page.locator('.c3-node[data-n="3"].is-active .c3-hero')).toBeVisible();
    expect(errors).toEqual([]);
});

test('П5.1 запасной вид: при 404 manifest.json карта работает на SVG-медальонах без ошибок', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.route('**/assets/art/manifest.json*', (r) => r.fulfill({ status: 404, body: '' }));
    await page.addInitScript(initStorage, JSON.stringify(seedSave()));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    await expect(page.locator('html')).not.toHaveClass(/has-art/);
    await expect(page.locator('#c3Root .c3-node')).toHaveCount(33);
    await expect(page.locator('#c3Root img.c3-mimg')).toHaveCount(0);
    const wrapOverflow = await page.evaluate(() => {
        const w = document.querySelector('.c3-mapwrap');
        return w.scrollWidth - w.clientWidth;
    });
    expect(wrapOverflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
});
