// Ф1 «Интерактивный город HoMM3»:
// — на день 1 открывается пустая подложка town-base-* с кликабельными площадками (+ / «Совет») и 0 построенных слоёв;
// — тап по площадке на панораме открывает поповер постройки; постройка «Кузни» (hall) поднимает прозрачный слой town-bld-body-hall.webp;
// — кнопка «⛶ Город» открывает полноэкранный экран города #c3Town с 7 слотами гарнизона (unit-t1..t7), наймом и возвратом на карту (Escape / ✕ На карту);
// — при 404 manifest.json панорама и площадки работают безопасно без ошибок.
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

test('Ф1 HoMM3-город: слои построек на панораме, клик по площадке → стройка, полноэкранный #c3Town и 7 существ', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initStorage, JSON.stringify(seedSave()));

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();

    // День 1: город 0 пустой — 0 построенных слоёв, 8 площадок, подложка town-base-body.webp
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.nw = 0; st.seen = '1'.repeat(st.seen.length);
        st.res = { g: 1500, st: 60, kn: 60, wl: 60, in: 60 };
        renderCampaign3();
        document.querySelector('.c3-node[data-n="0"]').click();
    });
    await expect(page.locator('.c3-townview img.c3-tvimg')).toHaveAttribute('src', /town-base-body\.webp/);
    await expect(page.locator('.c3-townview .c3-tvslot.is-built')).toHaveCount(0);
    await expect(page.locator('.c3-townview .c3-tvslot.is-plot')).toHaveCount(8);

    // Тап по площадке Кузни (hall) прямо на панораме → открывается поповер → строим прямо из поповера
    await page.locator('.c3-townview .c3-tvslot[data-slot="hall"]').click();
    await expect(page.locator('.c3-tvpop')).toBeVisible();
    await page.locator('.c3-tvpop [data-c3="hall-at"][data-town="0"]').click();

    // Здание физически появилось на панораме прозрачным слоем town-bld-body-hall.webp
    await expect(page.locator('.c3-townview .c3-tvslot.is-built[data-slot="hall"] img.c3-tvbld')).toHaveAttribute('src', /town-bld-body-hall\.webp/);
    const hallLoaded = await page.evaluate(async () => {
        const img = document.querySelector('.c3-townview .c3-tvslot[data-slot="hall"] img.c3-tvbld');
        if (!img) return false;
        if (!img.complete) await new Promise((r) => { img.onload = img.onerror = r; });
        return img.naturalWidth > 0;
    });
    expect(hallLoaded).toBe(true);

    // Открываем полноэкранный HoMM3-город #c3Town (кнопка «⛶ Город»)
    await page.locator('[data-c3="town-open"][data-town="0"]').click();
    await expect(page.locator('#c3Town')).toBeVisible();
    await expect(page.locator('#c3Town .c3-tvroster .c3-tvu')).toHaveCount(7);
    await expect(page.locator('#c3Town .c3-tvslot.is-built[data-slot="hall"] img.c3-tvbld')).toHaveAttribute('src', /town-bld-body-hall\.webp/);

    // Строим Казармы (t2) на следующий день внутри #c3Town → слой t2 появляется в #c3Town → нанимаем T2 прямо из поповера здания
    await page.evaluate(() => {
        const st = NDC3.getState();
        delete st.towns[0].bd;
        st.towns[0].pool.t2 = 4;
        renderCampaign3();
    });
    await page.locator('#c3Town .c3-tvslot[data-slot="t2"]').click();
    await page.locator('#c3Town .c3-tvpop [data-c3="dw-at"][data-t="t2"]').click();
    await expect(page.locator('#c3Town .c3-tvslot.is-built[data-slot="t2"] img.c3-tvbld')).toHaveAttribute('src', /town-bld-body-t2\.webp/);
    // Нанимаем +1 Копейщика прямо из поповера построенных Казарм
    await page.locator('#c3Town .c3-tvpop [data-c3="hire"][data-t="t2"]').click();
    expect(await page.evaluate(() => NDC3.getState().heroes[0].army.t2)).toBe(1);

    // Закрытие по кнопке «✕ На карту»
    await page.locator('#c3Town [data-c3="town-close"]').click();
    await expect(page.locator('#c3Town')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('Ф1 фолбэк: при 404 manifest.json интерактивные площадки и #c3Town работают без ошибок', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.route('**/assets/art/manifest.json', (r) => r.fulfill({ status: 404, body: '' }));
    await page.addInitScript(initStorage, JSON.stringify(seedSave()));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState(); st.nw = 0; st.res = { g: 500, st: 20, kn: 20, wl: 20, in: 20 };
        renderCampaign3();
        document.querySelector('.c3-node[data-n="0"]').click();
    });
    await expect(page.locator('.c3-townview.is-fallback')).toBeVisible();
    await expect(page.locator('.c3-townview .c3-tvslot')).toHaveCount(8);
    await page.locator('[data-c3="town-open"][data-town="0"]').click();
    await expect(page.locator('#c3Town')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#c3Town')).toHaveCount(0);
    expect(errors).toEqual([]);
});
