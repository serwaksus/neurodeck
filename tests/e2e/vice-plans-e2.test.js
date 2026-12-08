// ============================================================
// Геймплей 3.5, Э2 «Планы пороков» — e2e-приёмка (docs/plan/GAMEPLAY-3.5-SPEC.md, П2.3):
//   у каждой живой фракции есть строка плана и стрелка на карте, вверху вкладки — строка «Угрозы недели»;
//   на подготовленном сейве «натиск пройдёт» → нажали «Укрепи узел» → «натиск отбит», укрепление переживает перезагрузку;
//   в понедельничной сводке у каждой фракции одна строка «план исполнен» / «план сорван»; высота вкладки ≤ 2110 px.
// ============================================================
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ serviceWorkers: 'block' });

function SEED_IN_PAGE(arg) {
    if (sessionStorage.getItem('__ndSeeded')) return;
    sessionStorage.setItem('__ndSeeded', '1');
    localStorage.clear();
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_full_save', arg.save);
    localStorage.setItem('neurodeck_gen', '1');
}
test.beforeEach(async ({ page }) => { await page.route('**/telegram-web-app.js', (r) => r.abort()); });

const card = (id, stat, rank) => ({ id, name: 'Дело ' + id, rank: rank || 'C', stat, streak: 3, mastery: 0, masteryThreshold: 7, totalCompletions: 5, progress: 0, prestige: 0, evolutionPath: 'depth', daysActive: 10, meta: '⚔ 15 мин · день', firstCompletedAt: Date.now() - 20 * 86400000, lastCompletedAt: Date.now() - 86400000, lastFailDay: null });
const NO_ARMY = { army: { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 3 } }; // без наследия 2.0 и без карточки «Новая кампания»

async function boot(page) {
    const s = seedSave(NO_ARMY);
    s.forged = [card(1, 'str', 'A'), card(2, 'int', 'C'), card(3, 'wil', 'C'), card(4, 'cha', 'C')];
    await page.addInitScript(SEED_IN_PAGE, { save: JSON.stringify(s) });
    await page.goto('/');
    await page.waitForSelector('.app-wrap');
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); });
}
const openKingdom = async (page) => { await page.click('.bnav-btn[data-view="strongholds"]'); await page.waitForTimeout(300); };
const patch = (page, src) => page.evaluate((code) => { new Function('s', 'M', code)(NDC3.getState(), NeuroDeckC3Model); renderCampaign3(); }, src);
const tabHeight = (page) => page.evaluate(() => document.getElementById('view-strongholds').scrollHeight);

test('П2.3: у каждой живой фракции — строка плана в панели и стрелка с кольцом угрозы на карте; строка «Угрозы недели» открывает панель', async ({ page }) => {
    await boot(page);
    await openKingdom(page);
    const line = page.locator('#c3Root .c3-threats');
    await expect(line).toBeVisible();
    await expect(line).toContainText('Угрозы недели');
    // свежая карта: каждая фракция объявила занять Топь своего региона
    const marks = await page.evaluate(() => [...document.querySelectorAll('#c3Root .c3-plan')].map((g) => ({ f: +g.dataset.f, n: +g.dataset.n, arrow: !!g.querySelector('.c3-parrow') && !!g.querySelector('.c3-phead'), ring: !!g.querySelector('.c3-pring') })));
    expect(marks.map((m) => m.f).sort()).toEqual([0, 1, 2, 3]);
    marks.forEach((m) => { expect(m.arrow, 'стрелка фракции ' + m.f).toBe(true); expect(m.ring).toBe(true); expect(m.n).toBe(5 + 8 * m.f); });
    await expect(page.locator('#c3Root details[data-k="fac"]')).not.toHaveAttribute('open', '');
    await line.click();
    await expect(page.locator('#c3Root details[data-k="fac"]')).toHaveAttribute('open', '');
    const plans = page.locator('#c3Root .c3-vcard .c3-vplan');
    await expect(plans).toHaveCount(4);
    for (const [i, name] of ['Лень', 'Рассеянность', 'Уныние', 'Отчуждение'].entries()) await expect(plans.nth(i)).toContainText(name + ' идёт занять «Топь»');
    // разбитая фракция плана не объявляет: ни строки, ни стрелки
    await patch(page, 's.fac[2].dead = 1; delete s.fac[2].pl;');
    await expect(page.locator('#c3Root .c3-plan')).toHaveCount(3);
    await expect(page.locator('#c3Root .c3-vcard .c3-vplan')).toHaveCount(3);
    await expect(page.locator('#c3Root .c3-vcard.is-dead')).toContainText('разбита');
});

test('П2.3: подготовленный сейв — «натиск пройдёт» → «Укрепи узел» → «натиск отбит»; −3 ⚒, без ОД, переживает перезагрузку; высота ≤ 2110 px', async ({ page }) => {
    await boot(page);
    await openKingdom(page);
    // Лень на Топи (5) идёт на обелиск Тела (3, оборона 40); у игрока ≥ 30 % карты — множители 1; сегодня 1 срыв Тела → сила 69
    await patch(page, `
        const own = (ids, ch) => ids.forEach((i) => { s.own = s.own.slice(0, i) + ch + s.own.slice(i + 1); });
        own([1, 2, 3, 9, 10, 11, 12, 17, 18, 25, 26, 27], '1'); own([5], '2'); s.gar[5] = 40;
        s.fac.forEach((f) => { f.sh = [0, 0, 0, 0, 0, 0, 0]; }); s.pend.s = [1, 0, 0, 0]; s.res.st = 5; s.ap = [2, 0, 0, 0]; delete s.rest; s.lz.on = 0;
        M.planWeek(s);`);
    expect(await page.evaluate(() => JSON.stringify(NDC3.getState().fac[0].pl))).toBe('[0,3]');
    await expect(page.locator('#c3Root .c3-threats')).toContainText('Лень → обелиск Тела (пройдёт)');
    await expect(page.locator('#c3Root .c3-plan[data-f="0"]')).toHaveClass(/is-pass/);
    const h = await tabHeight(page);
    console.log('[П2.3] высота вкладки на 390×844 (середина игры, панель свёрнута): ' + h + ' px');
    expect(h).toBeLessThanOrEqual(2110);
    await page.click('#c3Root .c3-threats');
    const lazy = page.locator('#c3Root .c3-vcard[data-f="0"]');
    await expect(lazy.locator('.c3-vplan')).toContainText('Лень идёт на «Обелиск» (оборона 40). Узел падает от первой же тени, сейчас их 1: натиск пройдёт');
    const fx = lazy.locator('[data-c3="fx"]');
    await expect(fx).toContainText('Укрепи узел: +35 обороны за 3 ⚒ — выдержит 1 тень за неделю');
    await expect(lazy.locator('[data-c3="pick"]')).toContainText('Поставь героя на узел — план сорвётся');
    await fx.click();
    await expect(lazy.locator('.c3-vplan')).toContainText('(оборона 75). Узел выдержит 1 тень, сейчас их 1: натиск отбит');
    await expect(lazy).toContainText('Узел укреплён: +35 обороны до понедельника');
    await expect(page.locator('#c3Root .c3-threats')).toContainText('Лень → обелиск Тела (отбит)');
    await expect(page.locator('#c3Root .c3-plan[data-f="0"]')).toHaveClass(/is-repel/);
    const st = await page.evaluate(() => { const s = NDC3.getState(); return { st: s.res.st, ap: s.ap, fx: s.fx }; });
    expect(st).toEqual({ st: 2, ap: [2, 0, 0, 0], fx: [3] });
    // второй раз на той же неделе — нельзя; после перезагрузки укрепление и план на месте (сейв и санитайзер)
    await expect(lazy.locator('[data-c3="fx"]')).toHaveCount(0);
    await page.evaluate(() => saveGameState());
    await page.reload();
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); });
    const after = await page.evaluate(() => { const s = NDC3.getState(); return { fx: s.fx, pl: s.fac[0].pl, st: s.res.st }; });
    expect(after).toEqual({ fx: [3], pl: [0, 3], st: 2 });
    await openKingdom(page);
    await expect(page.locator('#c3Root .c3-plan[data-f="0"]')).toHaveClass(/is-repel/);
    // «Поставь героя»: цель выбрана на карте — герой ведётся кнопкой «Идти»
    await page.click('#c3Root .c3-threats');
    await page.click('#c3Root .c3-vcard[data-f="0"] [data-c3="pick"]');
    await expect(page.locator('#c3Root .c3-node[data-n="3"]')).toHaveClass(/is-sel/);
});

test('П2.3: понедельник — в сводке недели у каждой фракции одна строка «план исполнен» или «план сорван»', async ({ page }) => {
    await boot(page);
    // неделя: Лень с тенями берёт Топь по плану, Рассеянность без теней отступать некуда (хода нет), Уныние под героем — план сорван
    await patch(page, `
        const today = getMSKDayKey(), mon = M.weekKey(today);
        s.day = new Date(Date.parse(mon + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10); // воскресенье прошлой недели
        s.fac[0].sh = [1, 1, 1, 1, 1, 1, 1]; s.fac[1].sh = [0, 0, 0, 0, 0, 0, 0]; s.fac[2].sh = [1, 1, 1, 1, 1, 1, 1]; s.fac[3].sh = [0, 0, 0, 0, 0, 0, 1];
        M.planWeek(s);
        s.heroes[2].node = 21; // Мудрец Духа встал на Топь — план Уныния сорвётся`);
    const r = await page.evaluate(() => { const x = NDC3.dayEnd(getMSKDayKey()); return { days: x.days, weekly: !!x.weekly }; });
    expect(r.weekly).toBe(true);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); showWeeklyReport(); });
    const rows = page.locator('#weeklyReportModal .c3-wkplans li');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Лень: план исполнен — заняла «Топь»');
    await expect(rows.nth(1)).toContainText('Рассеянность: план сорван — без теней — затихла');
    await expect(rows.nth(2)).toContainText('Уныние: план сорван — цель «Топь» недосягаема: на узле герой');
    await expect(rows.nth(3)).toContainText('Отчуждение: план исполнен — заняла «Топь»');
    // итог понедельника переживает перезагрузку страницы (nd_c3_lastwk)
    await page.evaluate(() => saveGameState());
    await page.reload();
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); showWeeklyReport(); });
    await expect(page.locator('#weeklyReportModal .c3-wkplans li')).toHaveCount(4);
    await expect(page.locator('#weeklyReportModal .c3-wkplans li').nth(1)).toContainText('без теней — затихла');
});
