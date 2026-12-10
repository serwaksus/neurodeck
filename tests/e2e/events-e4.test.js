// П4.3 (3.5 Э4 «Приказ дня и события узлов»):
// карточка приказа на Колоде и в Королевстве → выбор → плашка с прогрессом (переживает reload) → рост от дела;
// вход героя на узел с событием останавливает путь → карточка с явными исходами → «Позже» → выбор → видимое изменение ресурса;
// обещание → плашка → выполнение дела сферы → награда и снятие плашки; «Нанять всех» нанимает доступное в 1 клик; высота ≤ 2110 px.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function initStorage(seedJson) {
    if (localStorage.getItem('__e4_seeded')) return;
    localStorage.clear();
    localStorage.setItem('__e4_seeded', '1');
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'].forEach((k) => localStorage.setItem('neurodeck_hint_view_' + k, '1'));
    localStorage.setItem('neurodeck_full_save', seedJson);
}

test('П4.3: Приказ дня (Колода + Королевство + reload), событие узла («Позже» + выбор), обещание и «Нанять всех»', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    const s = seedSave();
    s.forged = [
        { id: 1, name: 'Бег', rank: 'B', stat: 'str', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 },
        { id: 2, name: 'Чтение', rank: 'B', stat: 'int', mastery: 0, masteryThreshold: 7, streak: 2, totalCompletions: 10, daysActive: 5 }
    ];
    await page.addInitScript(initStorage, JSON.stringify(s));

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState() && window.NeuroDeckC3Data && window.NeuroDeckC3Data.ORDERS.length === 8, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // 1. Приказ дня виден на «Колоде» с 3 вариантами и без сырых плейсхолдеров
    await expect(page.locator('#c3OrderDeck .c3-ord')).toBeVisible();
    await expect(page.locator('#c3OrderDeck [data-c3="ord"]')).toHaveCount(3);
    const deckOrdText = await page.locator('#c3OrderDeck .c3-ord').innerText();
    expect(deckOrdText).not.toMatch(/\{[SRF]G?\}/);

    // 2. Переходим в «Королевство»: та же карточка приказа, высота ≤ 2110 px
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.nw = 0;
        renderCampaign3();
    });
    await expect(page.locator('#c3Root .c3-ord')).toBeVisible();
    await expect(page.locator('#c3Root [data-c3="ord"]')).toHaveCount(3);
    const hBefore = await page.evaluate(() => document.getElementById('view-strongholds').scrollHeight);
    expect(hBefore).toBeLessThanOrEqual(2110);

    // 3. Выбор 1-го приказа → плашка .c3-ord-bar вместо 3 кнопок, переживает reload
    await page.locator('#c3Root [data-c3="ord"]').first().click();
    await expect(page.locator('#c3Root .c3-ord')).toHaveCount(0);
    await expect(page.locator('#c3Root .c3-ord-bar')).toBeVisible();
    await expect(page.locator('#c3OrderDeck .c3-ord-bar')).toHaveCount(1);
    const chosenCode = await page.evaluate(() => NDC3.getState().ord.k);
    expect(chosenCode).toBeTruthy();

    await page.reload();
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NeuroDeckC3Data && window.NeuroDeckC3Data.ORDERS.length === 8, { timeout: 10000 });
    await expect(page.locator('#c3OrderDeck .c3-ord-bar')).toBeVisible();
    expect(await page.evaluate(() => NDC3.getState().ord.k)).toBe(chosenCode);

    // Дело по сфере приказа двигает прогресс (или закрывает его)
    await page.evaluate(() => {
        const st = NDC3.getState();
        const sp = NeuroDeckC3Model.parseOrder(st.ord.k).sp;
        const stat = ['str', 'int', 'wil', 'cha'][sp >= 0 ? sp : 0];
        NDC3.onDeed({ kind: 'habit', stat: stat, rank: 'B' });
    });
    const ordAfterDeed = await page.evaluate(() => ({ n: NDC3.getState().ord.n, f: NDC3.getState().ord.f }));
    expect(ordAfterDeed.n).toBeGreaterThanOrEqual(1);

    // 4. Событие узла: ставим ev_cart на узел 1, идём к узлу 3 → путь останавливается на 1 и открывается карточка
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.seen = '1'.repeat(st.seen.length);
        st.heroes[0].node = 0;
        st.ap[0] = 5;
        st.ev = [[1, 0]]; // ev_cart: a (+20g), b (-1ap, +38g)
        renderCampaign3();
    });
    await expect(page.locator('.c3-node[data-n="1"] .c3-evbadge')).toBeVisible();
    await page.evaluate(() => { document.querySelector('.c3-node[data-n="3"]').click(); });
    await page.locator('[data-c3="go"]').click();

    await expect(page.locator('.c3-evcard')).toBeVisible();
    await expect(page.locator('.c3-evcard')).toContainText('Застрявшая подвода');
    await expect(page.locator('.c3-evbtn')).toHaveCount(2);
    await expect(page.locator('.c3-evbtn').first()).toContainText('+20 💰');

    // «Позже» сворачивает карточку, сохраняя событие на узле; «Открыть событие» возвращает её
    await page.locator('[data-c3="ev-later"]').click();
    await expect(page.locator('.c3-evcard')).toHaveCount(0);
    await expect(page.locator('.c3-node[data-n="1"] .c3-evbadge')).toBeVisible();
    await page.locator('[data-c3="ev-open"]').click();
    await expect(page.locator('.c3-evcard')).toBeVisible();

    // Выбор a → +20 💰, событие удалено с карты
    const gold0 = await page.evaluate(() => NDC3.getState().res.g);
    await page.locator('[data-c3="ev"][data-c="a"]').click();
    await expect(page.locator('.c3-evcard')).toHaveCount(0);
    await expect(page.locator('.c3-node[data-n="1"] .c3-evbadge')).toHaveCount(0);
    expect(await page.evaluate(() => NDC3.getState().res.g)).toBe(gold0 + 20);

    // 5. Событие-обещание (ev_smith, индекс 1): выбор b → плашка .c3-prom → дело сферы Тело → +6 стали и снятие плашки
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.ev = [[1, 1]]; // ev_smith: b promise (+5 стали)
        st.res.st = 0;
        st.apDay[0] = 0;
        if (st.ord) st.ord.f = 1;
        renderCampaign3();
    });
    await expect(page.locator('.c3-evcard')).toContainText('Бродячий кузнец');
    await page.locator('[data-c3="ev"][data-c="b"]').click();
    await expect(page.locator('#c3Root .c3-prom')).toBeVisible();
    await expect(page.locator('#c3Root .c3-prom')).toContainText('Обещание');

    await page.evaluate(() => { NDC3.onDeed({ kind: 'habit', stat: 'str', rank: 'B' }); });
    await expect(page.locator('#c3Root .c3-prom')).toHaveCount(0);
    expect(await page.evaluate(() => NDC3.getState().res.st)).toBe(6);

    // 6. Кнопка «Нанять всех» в городе нанимает всё доступное (t5 → t3 → t1) за 1 нажатие
    await page.evaluate(() => {
        const st = NDC3.getState();
        st.heroes[0].node = 0;
        st.heroes[0].army = { t1: 0, t3: 0, t5: 0 };
        st.towns[0].dw = { t3: 1, t5: 1 };
        st.towns[0].pool = { t1: 8, t3: 2, t5: 1 };
        st.res = { g: 500, st: 10, kn: 4, wl: 0, in: 0 };
        renderCampaign3();
        document.querySelector('.c3-node[data-n="0"]').click();
    });
    await expect(page.locator('[data-c3="hire-all"]')).toBeVisible();
    await page.locator('[data-c3="hire-all"]').click();
    const afterHire = await page.evaluate(() => {
        const st = NDC3.getState();
        return { army: st.heroes[0].army, pool: st.towns[0].pool, g: st.res.g };
    });
    expect(afterHire.army).toEqual({ t1: 8, t3: 2, t5: 1 });
    expect(afterHire.pool).toEqual({ t1: 0, t3: 0, t5: 0 });
    expect(afterHire.g).toBe(500 - 320 - 60 - 16);
});
