// E2E-проверка подключения WebP-арта (Э2.5):
// — с manifest.json все ключевые экраны (Колода, Герой, Инвентарь, Королевство, город, пороки, босс) рендерят <img> без битых ссылок, высота Королевства ≤ 2110 px;
// — при недоступном manifest.json (404 / офлайн до первой загрузки) игра безопасно откатывается на медальоны/SVG/эмодзи без ошибок консоли.
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

function seedWithRelics() {
    const s = seedSave();
    s.hero.level = 8;
    s.strongholds[0].captured = true;
    s.hero.totem = null;
    s.inventory = {
        maxSlots: 30,
        equipped: {
            head: { id: 'crownArchon', name: 'Корона Архонта', icon: '👑', rank: 'S', slot: 'head', type: 'Головной убор', category: 'armor', lore: '', bonuses: [{ stat: 'str', value: 3, label: '⚔ Сила' }] },
            amulet: null, chest: null, cape: null, weapon: null, shield: null, ring1: null, ring2: null, boots: null
        },
        backpack: [
            { uid: 'i1', id: 'amuletFocus', name: 'Амулет Фокуса', icon: '💠', rank: 'S', slot: 'amulet', type: 'Амулет', category: 'accessory', lore: '', bonuses: [{ stat: 'int', value: 8, label: '🧠 Интеллект' }] }
        ]
    };
    return s;
}

function initStorage(seedJson) {
    localStorage.clear();
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    localStorage.setItem('neurodeck_full_save', seedJson);
}

test('Э2.5: manifest.json загружается, арт горит на всех вкладках без битых картинок и ошибок', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const txt = m.text();
        if (/net::ERR_FAILED|navigator\.vibrate/.test(txt)) return; // заглушка telegram-web-app.js и политика вибрации до первого жеста
        errors.push(txt);
    });
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.addInitScript(initStorage, JSON.stringify(seedWithRelics()));

    await page.goto('/');
    await page.waitForFunction(() => window.art && window.art.loaded() && window.NDC3 && window.NDC3.getState(), { timeout: 10000 });

    // html.has-art и CSS-переменные фонов выставлены
    const rootState = await page.evaluate(() => ({
        hasArt: document.documentElement.classList.contains('has-art'),
        bgDeck: document.documentElement.style.getPropertyValue('--art-bg-deck'),
        c3Map: document.documentElement.style.getPropertyValue('--art-c3-map'),
    }));
    expect(rootState.hasArt).toBe(true);
    expect(rootState.bgDeck).toContain('bg-deck.webp');
    expect(rootState.c3Map).toContain('c3-map.webp');

    // Герой: портрет evo-3, мини-аватар, 6 статов и 3 тотема
    await page.locator('.bnav-btn[data-view="hero"]').click();
    await expect(page.locator('#heroAvatar img.hero-evo-img')).toHaveAttribute('src', /evo-3\.webp/);
    await expect(page.locator('.hero-avatar-mini img.hero-evo-mini')).toHaveAttribute('src', /evo-3\.webp/);
    await expect(page.locator('#statsGrid img.stat-art-img')).toHaveCount(6);
    await expect(page.locator('#totemCard img.totem-art-img')).toHaveCount(3);

    // Инвентарь: экипированный слот + рюкзак + превью предмета
    await page.locator('#view-hero .nd-subtab[data-view="inv"]').click();
    await expect(page.locator('.slot[data-slot="head"] img.slot-art-img')).toHaveAttribute('src', /relic-crownArchon\.webp/);
    await expect(page.locator('.bp-cell.has-item img.bp-art-img')).toHaveAttribute('src', /relic-amuletFocus\.webp/);
    await page.locator('.bp-cell.has-item').first().click();
    await expect(page.locator('#itemPanel img.item-art-img')).toHaveAttribute('src', /relic-amuletFocus\.webp/);

    // Королевство: герои, узлы, город, пороки, босс + проверка отсутствия битых <img> и высоты ≤ 2110 px
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const s = NDC3.getState();
        s.seen = '1'.repeat(s.seen.length);
        s.bk = 1;
        s.nw = 0;
        renderCampaign3();
    });
    await expect(page.locator('.c3-tabs img.c3-mimg')).toHaveCount(4);
    await expect(page.locator('.c3-boss img.c3-boss-art')).toHaveAttribute('src', /boss-01\.webp/);
    await expect(page.locator('.c3-boss img.c3-relic-sm')).toHaveAttribute('src', /relic-boss-01\.webp/);

    const h = await page.evaluate(() => document.getElementById('view-strongholds').scrollHeight);
    expect(h).toBeLessThanOrEqual(2110);

    // Город + Пороки
    await page.evaluate(() => {
        document.querySelector('.c3-node[data-n="0"]').click();
        document.querySelector('details[data-k="fac"]').open = true;
    });
    await expect(page.locator('.c3-townview img.c3-tvimg')).toHaveAttribute('src', /town-base-body\.webp/);
    await expect(page.locator('details[data-k="fac"] img.c3-mimg')).toHaveCount(4);

    // Все загруженные на экране <img> имеют naturalWidth > 0
    const broken = await page.evaluate(async () => {
        const imgs = [...document.querySelectorAll('img')].filter((i) => i.offsetParent !== null);
        await Promise.race([
            Promise.all(imgs.map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))),
            new Promise((r) => setTimeout(r, 3000))
        ]);
        return imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src'));
    });
    expect(broken).toEqual([]);
    expect(errors).toEqual([]);
});

test('Э2.5 фолбэк: при 404 manifest.json игра рисует медальоны и SVG-силуэты без ошибок', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/telegram-web-app.js', (r) => r.abort());
    await page.route('**/assets/art/manifest.json', (r) => r.fulfill({ status: 404, body: '' }));
    await page.addInitScript(initStorage, JSON.stringify(seedWithRelics()));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState(), { timeout: 10000 });
    await page.waitForTimeout(300);

    const hasArt = await page.evaluate(() => document.documentElement.classList.contains('has-art') || (window.art && window.art.loaded()));
    expect(hasArt).toBe(false);

    // Герой откатывается на SVG-чемпиона
    await page.locator('.bnav-btn[data-view="hero"]').click();
    await expect(page.locator('#heroAvatar svg.champion')).toBeVisible();
    await expect(page.locator('#heroAvatar img.hero-evo-img')).toHaveCount(0);

    // Королевство откатывается на CSS-медальоны без <img>
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await expect(page.locator('.c3-tabs .nd-medal')).toHaveCount(4);
    await expect(page.locator('#c3Root img.nd-art-img')).toHaveCount(0);
    expect(errors).toEqual([]);
});
