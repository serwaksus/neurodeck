// ============================================================
// Геймплей 3.5, Э1 «Королевство» — e2e-приёмка (docs/plan/GAMEPLAY-3.5-SPEC.md, П1.1–П1.6):
//   П1.1 на вкладке только кампания, высота ≤ 2110 px на 390×844, «Летопись Твердынь» — только просмотр;
//   П1.2 сигнал «дело → ход» в отклике дела, строка ходов на «Колоде», число на кнопке вкладки, текст про предел;
//   П1.3 единая казна: золото дел ≤ 10 в день, HERO.gold не меняется;
//   П1.4 смена суток и понедельника не меняет состояние «Твердынь 2.0»;
//   П1.5 взятый оплот даёт ключ, вызов запускает прежний поток босса, без ключа вызова нет;
//   П1.6 сейв с кампанией v6 → свежая карта v7, копия в nd_c3_backup_v6, всё вне c3 то же.
// ============================================================
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');
const D = require('../../js/campaign3/c3-data.js');
const M = require('../../js/campaign3/c3-model.js');

test.use({ serviceWorkers: 'block' });

function SEED_IN_PAGE(arg) {
    if (sessionStorage.getItem('__ndSeeded')) return;
    sessionStorage.setItem('__ndSeeded', '1');
    localStorage.clear();
    localStorage.setItem('neurodeck_perf_mode', 'eco');
    localStorage.setItem('neurodeck_onboarding_done', '1');
    localStorage.setItem('neurodeck_starter_done', '1');
    localStorage.setItem('neurodeck_full_save', arg.save); // ключа nd_c3 нет: «Королевство» — режим по умолчанию
    localStorage.setItem('neurodeck_gen', '1');
}
test.beforeEach(async ({ page }) => { await page.route('**/telegram-web-app.js', (r) => r.abort()); });

const DAY = (offset = 0) => new Date(Date.now() + 3 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const card = (id, stat, rank) => ({ id, name: 'Дело ' + id, rank: rank || 'C', stat, streak: 3, mastery: 0, masteryThreshold: 7, totalCompletions: 5, progress: 0, prestige: 0, evolutionPath: 'depth', daysActive: 10, meta: '⚔ 15 мин · день', firstCompletedAt: Date.now() - 20 * 86400000, lastCompletedAt: Date.now() - 86400000, lastFailDay: null });
const CARDS = () => [card(1, 'str', 'A'), card(2, 'str', 'A'), card(3, 'str', 'A'), card(4, 'str', 'A'), card(5, 'int', 'C'), card(6, 'wil', 'C'), card(7, 'cha', 'C')];
const NO_ARMY = { army: { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 3 } }; // без армии 2.0 — карта без наследия и без карточки «Новая кампания»

async function boot(page, over) {
    const s = seedSave(Object.assign({}, NO_ARMY, over || {}));
    if (!(over && over.forged)) s.forged = CARDS();
    await page.addInitScript(SEED_IN_PAGE, { save: JSON.stringify(s) });
    await page.goto('/');
    await page.waitForSelector('.app-wrap');
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 }); // модули кампании грузятся лениво
    await page.waitForTimeout(1200);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); });
    return s;
}
const complete = (page, id) => page.evaluate((i) => completeCard({ stopPropagation() {}, target: document.body }, i), id);
const openKingdom = async (page) => { await page.click('.bnav-btn[data-view="strongholds"]'); await page.waitForTimeout(300); };
const c3 = (page) => page.evaluate(() => JSON.parse(JSON.stringify(NDC3.getState())));
const patch = (page, src) => page.evaluate((code) => { new Function('s', code)(NDC3.getState()); renderCampaign3(); }, src);
// записывает каждый показанный тост (заголовок, текст, кнопка) — чтобы проверить «один отклик на дело»
const recordToasts = (page) => page.evaluate(() => {
    window.__seen = [];
    const el = document.getElementById('toast');
    new MutationObserver(() => {
        const t = el.querySelector('.t-title').textContent, b = el.querySelector('.t-body').textContent, a = el.querySelector('.t-action');
        const last = window.__seen[window.__seen.length - 1];
        if (!last || last.t !== t || last.b !== b) window.__seen.push({ t, b, act: a && a.style.display !== 'none' ? a.textContent : '' });
    }).observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
});
const snapshot20 = (page) => page.evaluate(() => JSON.stringify({ strongholds, army, siege, season, throne, hirePool, gold: HERO.gold, scouts: HERO.scouts || null }));

test('П1.1: по умолчанию на вкладке только «Королевство» — содержимого 2.0 нет, высота ≤ 2110 px, «Летопись» только для просмотра', async ({ page }) => {
    await boot(page, { strongholds: seedSave().strongholds.map((x, i) => Object.assign({}, x, { captured: i < 3 })) });
    await expect(page.locator('html')).toHaveClass(/nd-kingdom/);
    await expect(page.locator('.bnav-btn[data-view="strongholds"]')).toContainText('Королевство');
    // подпись «Королевство» длиннее «Твердынь»: нижняя навигация не должна переполняться и резать её (390 и 320 px)
    for (const w of [390, 320]) {
        await page.setViewportSize({ width: w, height: 844 });
        const nav = await page.evaluate(() => { const n = document.querySelector('.bottom-nav'), b = n.querySelector('.bnav-btn[data-view="strongholds"]'); const r = b.getBoundingClientRect(); return { over: n.scrollWidth - n.clientWidth, cut: b.scrollWidth - b.clientWidth, left: r.left, right: r.right, vw: window.innerWidth }; });
        console.log('[П1.1] нижняя навигация на ' + w + ' px: переполнение ' + nav.over + ' px, обрезка подписи ' + nav.cut + ' px');
        expect(nav.over, 'навигация не прокручивается на ' + w).toBeLessThanOrEqual(1);
        expect(nav.cut, 'подпись не обрезана на ' + w).toBeLessThanOrEqual(1);
        expect(nav.left >= 0 && nav.right <= nav.vw + 1).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await openKingdom(page);
    await expect(page.locator('#view-strongholds .view-title')).toContainText('Королевство');
    await expect(page.locator('#view-strongholds .view-subtitle')).toHaveText('Четыре героя-сферы · ходы дают только реальные дела · пороки ходят по понедельникам');
    await expect(page.locator('#c3Root .c3')).toBeVisible();
    await expect(page.locator('.c3-tab')).toHaveCount(4);
    // содержимого «Твердынь 2.0» нет: корень пуст и скрыт, осадной плашки, казны 2.0 и карты провинций нет
    await expect(page.locator('#strongholdsRoot')).toBeHidden();
    expect(await page.evaluate(() => document.getElementById('strongholdsRoot').innerHTML)).toBe('');
    await expect(page.locator('#siegePill')).toBeHidden();
    for (const sel of ['.sh-treasury', '.siege-alarm', '.km-map', '#shPanel', '.sh-node']) await expect(page.locator(sel)).toHaveCount(0);
    await expect(page.locator('#c3Root .c3-legacy')).toHaveCount(0); // панель «Наследие» переехала в «Летопись»
    // шапка: логова и неделя сезона вместо твердынь и сезона 2.0
    await expect(page.locator('.progress-control .pc-text')).toHaveText('Логова');
    await expect(page.locator('#progressVal')).toHaveText('0/5');
    await expect(page.locator('#seasonChip')).toHaveText(/^нед\. 1\/\d+$/);
    // высота вкладки: вся страница на 390×844 — не больше 2,5 экрана
    const height = () => page.evaluate(() => { // полная высота прокрутки вкладки: ближайший прокручиваемый предок (или сам блок вкладки)
        const view = document.getElementById('view-strongholds');
        let scroll = view.offsetHeight;
        for (let el = view.parentElement; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1) { scroll = Math.max(scroll, el.scrollHeight); break; }
        return { view: view.offsetHeight, scroll: Math.max(scroll, document.documentElement.scrollHeight) };
    });
    const h = await height();
    console.log('[П1.1] высота вкладки «Королевство» на 390×844: блок ' + h.view + ' px, вся прокрутка ' + h.scroll + ' px (предел 2110)');
    expect(h.scroll).toBeLessThanOrEqual(2110);
    // середина игры: тени у всех фракций, карточка вызова босса, журнал из 6 записей — отдых, лазарет, фракции и журнал свёрнуты
    await patch(page, 's.fac.forEach(function(f) { f.sh = [2, 1, 0, 0, 3, 0, 1]; }); s.pend.s = [2, 1, 0, 0]; s.bk = 1; s.log = [1, 2, 3, 4, 5, 6].map(function(i) { return { d: s.day, t: "Запись журнала №" + i + " — длинная строка события кампании для проверки высоты" }; });');
    await expect(page.locator('.c3-boss')).toBeVisible();
    await expect(page.locator('.sh-quest-board .sh-quest')).toHaveCount(3);
    await expect(page.locator('.c3-facs[data-k="fac"] > summary')).toContainText('опаснее всех');
    await expect(page.locator('.c3-facs[open]')).toHaveCount(0);
    const h2 = await height();
    console.log('[П1.1] середина игры (тени, карточка босса, журнал; блоки свёрнуты): блок ' + h2.view + ' px, вся прокрутка ' + h2.scroll + ' px');
    expect(h2.scroll).toBeLessThanOrEqual(2110);
    await page.click('.c3-node.t-town.is-active'); // справочно: игрок раскрыл свой город (найм и стройка) — это уже его действие
    const h3 = await height();
    console.log('[П1.1] справочно, с раскрытой панелью города: вся прокрутка ' + h3.scroll + ' px');
    await page.click('.c3-node.t-town.is-active');
    // «Летопись Твердынь»: открывается, показывает итоги 2.0, действий нет
    await page.click('[data-c3="chron"]');
    const sheet = page.locator('#c3Chronicle');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Летопись Твердынь');
    await expect(sheet).toContainText('Взято твердынь');
    await expect(sheet).toContainText('3/20');
    await expect(sheet).toContainText('5000 💰 (заморожены)');
    await expect(sheet.locator('[data-action]')).toHaveCount(0); // ни одной кнопки действия игры
    await expect(sheet.locator('input, select, textarea, a')).toHaveCount(0);
    await expect(sheet.locator('button')).toHaveCount(1); // только «Закрыть»
    await expect(sheet.locator('button')).toHaveText('Закрыть');
    const before = await snapshot20(page);
    await sheet.locator('button').click();
    await expect(sheet).toHaveCount(0);
    expect(await snapshot20(page)).toBe(before);
});

test('П1.2 + П1.3: отметка привычки — одна строка с героем, счётом ходов и ресурсом; строка на «Колоде» и число на вкладке; при потолке — текст про предел; золото идёт в единую казну', async ({ page }) => {
    await boot(page);
    await page.waitForFunction(() => !toastActive && toastQueue.length === 0, null, { timeout: 15000 }); // тосты старта отыграли
    await recordToasts(page);
    const g0 = (await c3(page)).res.g;
    await expect(page.locator('#c3Moves')).toContainText('Ходы сегодня: Тело 0 · Разум 0 · Дух 0 · Связи 0');
    await expect(page.locator('.bnav-btn[data-view="strongholds"] .c3-badge')).toHaveCount(0);
    await complete(page, 1); // Сила, ранг A → Воитель +2 хода
    await page.waitForTimeout(400);
    // показанные тосты + очередь (первое дело может сначала показать обучающую подсказку — отклик дела тогда ждёт в очереди)
    const allToasts = () => page.evaluate(() => window.__seen.concat(toastQueue.map((q) => ({ t: q.title, b: q.body, act: q.action ? q.action.label : '' }))));
    let seen = await allToasts();
    const deedToasts = seen.filter((x) => /ход/.test(x.b));
    expect(deedToasts.length).toBe(1); // строка кампании дописана к отклику дела, второго тоста нет
    expect(deedToasts[0].t).toBe('✅ Выполнено');
    expect(deedToasts[0].b).toMatch(/\n⚔ Воитель: \+2 хода \(2\/6 сегодня\) · \+1 ⚒ Сталь$/);
    expect(deedToasts[0].act).toBe('На карту');
    expect(seen.some((x) => x.t === '🗺 Королевство')).toBe(false);
    await expect(page.locator('#c3Moves')).toContainText('Ходы сегодня: Тело 2 · Разум 0 · Дух 0 · Связи 0');
    await expect(page.locator('.bnav-btn[data-view="strongholds"] .c3-badge')).toHaveText('2');
    await expect(page.locator('#dashboardBar')).toContainText('Королевство'); // плитка панели «Сегодня» вместо «Твердыни n/20»
    await expect(page.locator('#dashboardBar')).not.toContainText('Твердыни');
    // казна: +1 за дело в казну кампании, HERO.gold (монеты 2.0) не меняется
    let s = await c3(page);
    expect(s.res.g).toBe(g0 + 1); expect(s.gd).toBe(1);
    expect(await page.evaluate(() => HERO.gold)).toBe(5000);
    await expect(page.locator('#goldChipVal')).toHaveText(String(g0 + 1));
    // дела другой сферы двигают другого героя
    await complete(page, 5);
    await expect(page.locator('#c3Moves')).toContainText('Тело 2 · Разум 1');
    // потолок: 3 дела ранга A дают Воителю 6 ходов, 4-е — текст про предел
    await complete(page, 2); await complete(page, 3);
    await expect(page.locator('#c3Moves')).toContainText('Тело 6');
    await page.evaluate(() => { toastQueue.length = 0; window.__seen = []; });
    await page.waitForTimeout(5600); // дождаться конца текущего тоста
    await complete(page, 4);
    await page.waitForTimeout(600);
    seen = await allToasts();
    const capToasts = seen.filter((x) => /ходы дня собраны/.test(x.b));
    expect(capToasts.length).toBe(1);
    expect(capToasts[0].t).toBe('✅ Выполнено');
    expect(capToasts[0].b).toMatch(/\nВоитель: ходы дня собраны \(6\/6\) · дело растит ранг и серию( · в казну \+\d+ из \d+ 💰 \(предел дня 10\))?$/); // хвост — если потолок казны срезал золото этого дела
    s = await c3(page);
    expect(s.apDay[0]).toBe(6);
    await expect(page.locator('.bnav-btn[data-view="strongholds"] .c3-badge')).toHaveText('7'); // 6 ходов Воителя + 1 Мудреца, ничего не потрачено
    // кнопка строки ходов ведёт на карту
    await page.click('#c3Moves [data-view="strongholds"]');
    await expect(page.locator('#view-strongholds')).toBeVisible();
    await expect(page.locator('#c3Root .c3')).toBeVisible();
    // потолок казны: сколько бы ни начисляли за день, из дел и заданий в казну попадает не больше 10
    await page.evaluate(() => { for (let i = 0; i < 6; i++) goldGain(5, 'test'); });
    s = await c3(page);
    expect(s.gd).toBe(10);
    expect(s.res.g).toBe(g0 + 10);
    expect(await page.evaluate(() => HERO.gold)).toBe(5000);
    // штраф — из той же казны и не ниже нуля
    await page.evaluate(() => { ndGold(-3); });
    expect((await c3(page)).res.g).toBe(g0 + 7);
    await page.evaluate(() => { ndGold(-100000); });
    expect((await c3(page)).res.g).toBe(0);
});

test('П1.4: смена суток и понедельника в «Королевстве» не меняет состояние «Твердынь 2.0»', async ({ page }) => {
    await boot(page, {
        strongholds: seedSave().strongholds.map((x, i) => Object.assign({}, x, { captured: i < 4, buildings: i === 0 ? { b1: 1 } : {} })),
        army: { units: { t1: 40, t2: 10, t3: 5, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 3 },
        siege: { week: 4, lastResult: { outcome: 'win', dmg: 120 }, assaultDay: DAY(-1), wkSkips: 2, wkHonest: 1, wkTaskFails: 1, approach: 'sap' },
    });
    await page.evaluate(() => { if (NDC3.getState().nw) NDC3.act.intro(); saveGameState(); });
    const before = await snapshot20(page);
    const savedBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('neurodeck_full_save')));
    const c3Before = await c3(page);
    // вчера было воскресенье прошлой недели: один вызов закрывает и сутки, и неделю
    await page.evaluate(() => {
        lastDayReset = getMSKDayKey(Date.now() - 86400000);
        lastWeekReset = '2000-01-03';
        NDC3.getState().day = lastDayReset;
        checkDailyReset();
        saveGameState();
    });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => lastDayReset === getMSKDayKey() && lastWeekReset === getThisMondayKey())).toBe(true); // сутки и неделя действительно сменились
    expect(await snapshot20(page)).toBe(before); // твердыни, армия, осада, сезон, трон, пул найма, технологии, монеты 2.0 — как были
    const savedAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('neurodeck_full_save')));
    for (const k of ['strongholds', 'army', 'siege', 'season', 'throne', 'hirePool']) expect(JSON.stringify(savedAfter[k]), 'сейв: ' + k).toBe(JSON.stringify(savedBefore[k]));
    expect(savedAfter.hero.gold).toBe(savedBefore.hero.gold);
    const c3After = await c3(page);
    expect(c3After.day).toBe(DAY()); // а кампания сутки закрыла
    expect(c3After.gd).toBe(0);
    expect(c3After.res.g).toBeGreaterThanOrEqual(c3Before.res.g); // доход городов пришёл в единую казну
    await expect(page.locator('#weeklyReportModal.show .digest-kp')).toHaveCount(0); // отчёта осады и модалки сезона нет
    await expect(page.locator('#siegeReportModal.show, #seasonModal.show')).toHaveCount(0);
});

test('П1.5: взятый оплот даёт ключ вызова; вызов запускает прежний поток Поверенного; без ключа вызова нет; побеждённые целы', async ({ page }) => {
    const hero = Object.assign({}, seedSave().hero, { bosses: { defeated: [1, 2], activeNum: null, phase: 0, attemptDay: null, closedDay: null } });
    await boot(page, { hero });
    await openKingdom(page);
    // ключа нет — карточки вызова нет, прямой вызов отклонён
    await expect(page.locator('.c3-boss')).toHaveCount(0);
    expect(await page.evaluate(() => NDC3.act.boss())).toEqual({ ok: false, reason: 'nokey' });
    expect(await page.evaluate(() => HERO.bosses.activeNum)).toBeNull();
    // взять оплот фракции «Тела»: герой у стен, армия с запасом
    const bastion = D.FACTIONS[0].bastion, near = M.ADJ[bastion][0];
    await patch(page, 's.heroes[0].node = ' + near + '; s.heroes[0].army = { t1: 9000, t3: 900, t5: 300 }; s.ap[0] = 6; s.seen = "1".repeat(s.seen.length);');
    const r = await page.evaluate((b) => NDC3.act.engage(0, b, null), bastion);
    expect(r.ok && r.win).toBe(true);
    expect((await c3(page)).bk).toBe(1);
    const cardEl = page.locator('.c3-boss');
    await expect(cardEl).toBeVisible();
    await expect(cardEl).toContainText('Поверенный Тьмы: бросить вызов');
    await expect(cardEl).toContainText('ключей вызова: 1');
    const next = await page.evaluate(() => { const b = bossOf(3); return { name: b.name, phases: b.phases.length }; });
    await expect(cardEl).toContainText(next.name); // следующий непобеждённый по возрастанию номера, провинция не учитывается
    await cardEl.locator('[data-c3="boss"]').click();
    await page.waitForTimeout(300);
    const b1 = await page.evaluate(() => JSON.parse(JSON.stringify(HERO.bosses)));
    expect(b1.activeNum).toBe(3);
    expect(b1.attemptDay).toBe(DAY());
    expect(b1.defeated).toEqual([1, 2]); // список побеждённых цел
    expect((await c3(page)).bk).toBe(0); // ключ потрачен
    await expect(page.locator('.c3-boss')).toContainText('Вызов принят');
    // прежний поток: условия фазы считает bossProgressTick по делам дня
    const phase0 = await page.evaluate(() => { const b = bossOf(3); return b.phases[0]; });
    expect(phase0.type).toBe('cards');
    for (const id of [1, 2, 3, 4, 5, 6, 7]) await complete(page, id);
    await page.waitForTimeout(300);
    const b2 = await page.evaluate(() => JSON.parse(JSON.stringify(HERO.bosses)));
    expect(b2.phase).toBeGreaterThanOrEqual(1); // фаза «карточки за день» закрыта существующим тиком
    expect(b2.activeNum).toBe(3);
    await expect(page.locator('.c3-boss .c3-bph.is-done').first()).toBeVisible();
    // второй вызов в тот же день недоступен; ключей нет — новый босс не открывается
    expect(await page.evaluate(() => NDC3.act.boss())).toEqual({ ok: false, reason: 'day' });
    // состояние переживает перезагрузку
    await page.evaluate(() => saveGameState());
    await page.reload();
    await page.waitForFunction(() => window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    expect(await page.evaluate(() => HERO.bosses.activeNum)).toBe(3);
    expect((await c3(page)).bk).toBe(0);
});

test('П1.6: сейв с кампанией v6 → свежая карта v7 с наследием, копия в nd_c3_backup_v6, карточка «Новая кампания» один раз; всё вне c3 то же', async ({ browser }) => {
    const v6 = JSON.parse(JSON.stringify(M.newState(DAY())));
    v6.v = 6; delete v6.gd; delete v6.bk; v6.res.g = 777; v6.wk = 4; v6.mp = 2;
    const v7 = JSON.parse(JSON.stringify(M.newState(DAY())));
    const cards = CARDS(); // один набор карточек на оба запуска (в карточках — отметки времени)
    const bootWith = async (c3State) => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
        const page = await ctx.newPage();
        await page.route('**/telegram-web-app.js', (r) => r.abort());
        const s = seedSave({ c3: c3State, savedAt: 1700000000000 }); // армия 2.0 по умолчанию (по 5 существ) → есть бонусы наследия
        s.forged = cards;
        s.bloodOath = { cardId: 1, cardName: 'Дело 1', streak: 0, requiredDays: 5, status: 'active', assignedMonday: DAY(), lastCompletedDay: null }; // детерминизм по понедельникам (иначе assignBloodOath тянет случайную карту)
        await page.addInitScript(SEED_IN_PAGE, { save: JSON.stringify(s) });
        await page.goto('/');
        await page.waitForSelector('.app-wrap');
        await page.waitForFunction(() => window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
        await page.waitForTimeout(1200);
        return { ctx, page };
    };
    const a = await bootWith(v6);
    const st = await c3(a.page);
    expect(st.v).toBe(7); expect(st.gd).toBe(0); expect(st.bk).toBe(0); expect(st.wk).toBe(0); expect(st.mp).toBe(1);
    expect(st.res.g).not.toBe(777); // казна прежней кампании не перенесена
    expect(st.lg).toBeTruthy(); // бонусы наследия 2.0 начислены заново
    expect(st.nw).toBe(1);
    const backup = await a.page.evaluate(() => JSON.parse(localStorage.getItem('nd_c3_backup_v6')));
    expect(JSON.stringify(backup)).toBe(JSON.stringify(v6)); // копия старого состояния целиком
    const savedA = await a.page.evaluate(() => { saveGameState(); return JSON.parse(localStorage.getItem('neurodeck_full_save')); });
    expect(savedA.c3.v).toBe(7);
    // карточка «Новая кампания»: видна один раз, после «Понятно» не возвращается
    await a.page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); });
    await a.page.click('.bnav-btn[data-view="strongholds"]');
    await expect(a.page.locator('.c3-intro')).toContainText('Новая кампания');
    await expect(a.page.locator('.c3-intro')).toContainText('Карточки, ранги и характеристики на месте');
    await a.page.click('[data-c3="intro"]');
    await expect(a.page.locator('.c3-intro')).toHaveCount(0);
    await a.page.reload();
    await a.page.waitForFunction(() => window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await a.page.click('.bnav-btn[data-view="strongholds"]');
    await expect(a.page.locator('#c3Root .c3')).toBeVisible();
    await expect(a.page.locator('.c3-intro')).toHaveCount(0);
    expect((await c3(a.page)).v).toBe(7);
    expect(JSON.stringify(await a.page.evaluate(() => JSON.parse(localStorage.getItem('nd_c3_backup_v6'))))).toBe(JSON.stringify(v6)); // копия не перезаписана
    // «Летопись»: бонусы наследия перечислены
    await a.page.click('[data-c3="chron"]');
    await expect(a.page.locator('#c3Chronicle')).toContainText('Что перешло в Королевство');
    await expect(a.page.locator('#c3Chronicle')).toContainText('к старту');
    // всё вне c3 — то же, что при загрузке того же сейва с уже новой кампанией v7
    const b = await bootWith(v7);
    const savedB = await b.page.evaluate(() => { saveGameState(); return JSON.parse(localStorage.getItem('neurodeck_full_save')); });
    const strip = (s) => { const o = JSON.parse(JSON.stringify(s)); delete o.c3; delete o.savedAt; delete o.gen; if (o.hero) delete o.hero.lastSessionAt; return o; };
    const A = strip(savedA), B = strip(savedB);
    for (const k of Object.keys(B)) expect(JSON.stringify(A[k]), 'ключ сейва «' + k + '»').toBe(JSON.stringify(B[k]));
    expect(Object.keys(A).sort()).toEqual(Object.keys(B).sort());
    expect(await b.page.evaluate(() => localStorage.getItem('nd_c3_backup_v6'))).toBeNull(); // v7 копию не создаёт
    await a.ctx.close(); await b.ctx.close();
});

test('Ф4: параметр ?c3=0 больше не возвращает «Твердыни 2.0» — «Королевство» всегда активно без ошибок', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const s = seedSave();
    await page.addInitScript(SEED_IN_PAGE, { save: JSON.stringify(s) });
    await page.goto('/?c3=0');
    await page.waitForSelector('.app-wrap');
    await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show').forEach((m) => m.classList.remove('show')); });
    await expect(page.locator('html')).toHaveClass(/nd-kingdom/);
    expect(await page.evaluate(() => typeof NDC3)).toBe('object');
    await expect(page.locator('.bnav-btn[data-view="strongholds"]')).toContainText('Королевство');
    await page.click('.bnav-btn[data-view="strongholds"]');
    await expect(page.locator('#c3Root .c3')).toBeVisible();
    await expect(page.locator('#strongholdsRoot')).toBeHidden();
    expect(errors).toEqual([]);
});

// ---------- Аудит 2026-12-07: браузерные регрессии P0 и P1 ----------
test('Аудит 2026-12-07 P0: отметка задачи после загрузки NDC3, но до NDC3.boot() сохраняет неделю 12 и 731 💰', async ({ page }) => {
    let releaseCatalog;
    const catHold = new Promise((r) => { releaseCatalog = r; });
    await page.route('**/config/c3-events.v1.json', async (route) => {
        await catHold;
        await route.continue();
    });
    const c3Saved = M.newState(DAY(0));
    c3Saved.wk = 12; c3Saved.res.g = 731;
    c3Saved.own = c3Saved.own.slice(0, 1) + '1' + c3Saved.own.slice(2);
    const s = seedSave(Object.assign({}, NO_ARMY, {
        c3: c3Saved,
        tasks: [{ id: 1, name: 'Ранняя задача', tier: 'normal', deadline: null, status: 'active', sphere: 'mind', createdAt: Date.now() - 1000, doneAt: null, ghostSince: null }],
        taskIdCounter: 2,
    }));
    s.forged = CARDS();
    await page.addInitScript(SEED_IN_PAGE, { save: JSON.stringify(s) });
    await page.goto('/');
    await page.waitForSelector('.app-wrap');
    // Ждём ровно окно гонки: c3-runtime.js уже создал window.NDC3, но c3-events.v1.json удерживается → boot() ещё не вызывался
    await page.waitForFunction(() => !!window.NDC3 && window.__ndC3Raw !== undefined, null, { timeout: 8000 });
    await page.evaluate(() => { completeTask(1); });
    const mid = await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('neurodeck_full_save') || 'null');
        return { wk: saved && saved.c3 && saved.c3.wk, g: saved && saved.c3 && saved.c3.res && saved.c3.res.g, ap1: saved && saved.c3 && saved.c3.ap && saved.c3.ap[1] };
    });
    expect(mid.wk, 'неделя 12 не сбросилась в 0').toBe(12);
    expect(mid.g, '731 золотой не сбросился в 40').toBe(731);
    expect(mid.ap1, 'задача дала 2 ОД Разуму поверх сохранённой кампании').toBe(2);
    releaseCatalog();
    await page.waitForFunction(() => window.renderCampaign3 && NDC3.getState(), null, { timeout: 8000 });
    await page.reload();
    await page.waitForFunction(() => window.renderCampaign3 && NDC3.getState(), null, { timeout: 8000 });
    const after = await c3(page);
    expect(after.wk).toBe(12);
    expect(after.res.g).toBe(731);
});

test('Аудит 2026-12-07 P1: после потери города в осаде (3 города) сохранение и перезагрузка не возвращают 4-й город', async ({ page }) => {
    const c3Saved = M.newState(DAY(0));
    c3Saved.own = M.facCode(0) + c3Saved.own.slice(1); // город Тела (узел 0) пал в осаде → осталось 3 города
    c3Saved.gar[0] = D.C.FAC_TOWN_GAR;
    await boot(page, { c3: c3Saved });
    const before = await page.evaluate(() => ({ owned: NeuroDeckC3Model.townsOwned(NDC3.getState()), ch0: NDC3.getState().own.charAt(0) }));
    expect(before.owned).toBe(3);
    expect(before.ch0).toBe(M.facCode(0));
    await page.evaluate(() => saveGameState());
    await page.reload();
    await page.waitForFunction(() => window.renderCampaign3 && NDC3.getState(), null, { timeout: 8000 });
    const after = await page.evaluate(() => ({ owned: NeuroDeckC3Model.townsOwned(NDC3.getState()), ch0: NDC3.getState().own.charAt(0) }));
    expect(after.owned, 'после перезагрузки по-прежнему 3 города').toBe(3);
    expect(after.ch0, 'захваченный город остался у фракции').toBe(M.facCode(0));
});

test('Аудит 2026-12-07 + QA 2026-12-08 P1: «Новая игра» сбрасывает героя, Королевство, цели (в т.ч. завершённые), рюкзак и экипировку, карточки сохраняются', async ({ page }) => {
    const c3Saved = M.newState(DAY(0));
    c3Saved.wk = 12; c3Saved.res.g = 731; c3Saved.towns[0].hall = 3;
    c3Saved.own = c3Saved.own.slice(0, 1) + '1' + c3Saved.own.slice(2);
    const completedGoal = { id: 1, title: 'Пробежать 10 км', type: 'milestone', stat: 'str', target: 10, current: 10, completed: true, completedAt: DAY(0), rewardXp: 50, rewardGold: 30 };
    await boot(page, {
        c3: c3Saved,
        hero: Object.assign(seedSave().hero, { level: 12, xp: 400, totalXp: 5000, ascension: 2, bosses: { defeated: [1, 2], activeNum: null, phase: 0 } }),
        goals: [completedGoal],
        inventory: {
            backpack: [{ id: 'ringCharisma', uid: 'i11' }],
            equipped: { head: null, amulet: null, chest: null, cape: null, weapon: { id: 'swordDiscipline', uid: 'i12' }, shield: null, ring1: null, ring2: null, boots: null },
            maxSlots: 20,
        },
        throne: 3,
    });
    await page.evaluate((g) => {
        localStorage.setItem('neurodeck_goals', JSON.stringify({ goals: [g], counter: 2 }));
    }, completedGoal);
    const before = await page.evaluate(() => ({
        cards: FORGED.length,
        goals: GOALS.length,
        bp: INVENTORY.backpack.length,
        eqWeapon: !!(INVENTORY.equipped && INVENTORY.equipped.weapon),
    }));
    expect(before.goals).toBe(1);
    expect(before.bp).toBe(1);
    expect(before.eqWeapon).toBe(true);

    await page.evaluate(() => newGameKeepCards());
    await expect(page.locator('#confirmOverlay')).toHaveClass(/show/);
    await page.click('#confirmYes');
    await page.waitForTimeout(300);
    const check = async () => page.evaluate(() => {
        const st = NDC3.getState();
        const saved = JSON.parse(localStorage.getItem('neurodeck_full_save') || 'null');
        const lsGoals = JSON.parse(localStorage.getItem('neurodeck_goals') || 'null');
        const eqCount = Object.values(INVENTORY.equipped || {}).filter(Boolean).length;
        const savedEqCount = saved && saved.inventory && saved.inventory.equipped
            ? Object.values(saved.inventory.equipped).filter(Boolean).length : -1;
        return {
            heroLvl: HERO.level, heroGold: HERO.gold, cards: FORGED.length,
            goals: GOALS.length, lsGoals: lsGoals && Array.isArray(lsGoals.goals) ? lsGoals.goals.length : -1,
            bp: INVENTORY.backpack.length, eqCount,
            savedGoals: saved && Array.isArray(saved.goals) ? saved.goals.length : -1,
            savedBp: saved && saved.inventory && Array.isArray(saved.inventory.backpack) ? saved.inventory.backpack.length : -1,
            savedEqCount,
            wk: st.wk, g: st.res.g, hall0: st.towns[0].hall, own1: st.own.charAt(1), lg: st.lg || null,
            savedWk: saved && saved.c3 && saved.c3.wk, savedG: saved && saved.c3 && saved.c3.res && saved.c3.res.g,
        };
    });
    const assertClean = (snap, phase) => {
        expect(snap.heroLvl, phase + ': hero.level').toBe(1);
        expect(snap.heroGold, phase + ': hero.gold').toBe(30);
        expect(snap.cards, phase + ': карточки сохранены').toBe(before.cards);
        expect(snap.goals, phase + ': GOALS сброшены').toBe(0);
        expect(snap.lsGoals, phase + ': localStorage neurodeck_goals очищен').toBe(0);
        expect(snap.bp, phase + ': рюкзак пуст').toBe(0);
        expect(snap.eqCount, phase + ': экипировка пуста').toBe(0);
        expect(snap.savedGoals, phase + ': saved.goals пуст').toBe(0);
        expect(snap.savedBp, phase + ': saved.inventory.backpack пуст').toBe(0);
        expect(snap.savedEqCount, phase + ': saved.inventory.equipped пуст').toBe(0);
        expect(snap.wk, phase + ': Королевство сброшено на неделю 0').toBe(0);
        expect(snap.g, phase + ': казна сброшена к стартовым 40 💰').toBe(D.C.START_GOLD);
        expect(snap.hall0, phase + ': hall0').toBe(0);
        expect(snap.own1, phase + ': own1').toBe('0');
        expect(snap.lg, phase + ': старое наследие не перенеслось').toBeNull();
        expect(snap.savedWk, phase + ': saved.c3.wk').toBe(0);
        expect(snap.savedG, phase + ': saved.c3.res.g').toBe(D.C.START_GOLD);
    };
    assertClean(await check(), 'сразу после сброса');
    // Проверка после перезагрузки: ни старое Королевство, ни цель, ни рюкзак/экипировка не воскресают
    await page.reload();
    await page.waitForFunction(() => window.renderCampaign3 && NDC3.getState(), null, { timeout: 8000 });
    assertClean(await check(), 'после reload');
});
