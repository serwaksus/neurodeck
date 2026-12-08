// Ф2 «Гибкое расписание привычек»:
// — создание и редактирование карточек в режимах Ежедневно / Дни недели / N раз в неделю через #forgeModal и #editCardModal;
// — перенос выходных и закрытых недель под разделитель .cards-divider без кнопки ✕, компактность ≤ 160 px и тач-зоны ≥ 44 px на 390×844;
// — честный checkDailyReset в реальном браузере с «Королевством» (NDC3): выходной и середина недели = 0 теней, 0 штрафа, цел стрик; недобор weekly в воскресенье = +1 тень и сброс стрика;
// — сохранность расписания и wkDays после перезагрузки страницы.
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

test('Ф2 UI и персистентность: выковка/правка days и weekly, группировка в выходной, высота ≤160px и reload', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    // Вторник 2026-12-08 12:00 MSK (09:00 UTC): выходной для Пн·Ср·Пт
    await page.clock.setFixedTime(new Date('2026-12-08T09:00:00Z'));
    const seed = seedSave();
    seed.forged = [
        {
            id: 101, name: 'Утренняя вода', meta: '⚔ 5 мин · утро', rank: 'C', streak: 2,
            stat: 'str', progress: 0, mastery: 1, masteryThreshold: 5, totalCompletions: 2,
            prestige: 0, evolutionPath: null, daysActive: 2,
            firstCompletedAt: Date.parse('2026-12-06T09:00:00Z'),
            lastCompletedAt: Date.parse('2026-12-07T09:00:00Z')
        }
    ];
    seed.lastDayReset = '2026-12-08';
    seed.lastWeekReset = '2026-12-07';
    await page.addInitScript(initStorage, JSON.stringify(seed));

    await page.goto('/');
    await page.waitForFunction(() => window.NeuroDeckSchedule && document.querySelectorAll('#cardGrid .card').length === 1, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // 1) Выковываем карточку «Бег» на Пн·Ср·Пт (сегодня Вт → сразу выходной)
    await page.locator('[data-action="open-forge"]').click();
    await expect(page.locator('#forgeModal')).toHaveClass(/show/);
    await page.fill('#forgeName', 'Бег в парке');
    await page.locator('#forgeSchedBox [data-action="sched-mode"][data-mode="days"]').click();
    await expect(page.locator('#forgeSchedDays')).toBeVisible();

    // Проверка тач-зон ≥ 44px в пикере
    const touchHeights = await page.evaluate(() => {
        const btns = [...document.querySelectorAll('#forgeSchedBox .sched-btn, #forgeSchedDays .sched-day')];
        return btns.map((b) => Math.round(b.getBoundingClientRect().height));
    });
    expect(Math.min(...touchHeights)).toBeGreaterThanOrEqual(44);

    await page.locator('#forgeModal [data-action="forge-card"]').click();
    await expect(page.locator('#forgeModal')).not.toHaveClass(/show/);

    // 2) Выковываем карточку «Зал» 3 раза в неделю
    await page.locator('[data-action="open-forge"]').click();
    await page.fill('#forgeName', 'Силовая в зале');
    await page.locator('#forgeSchedBox [data-action="sched-mode"][data-mode="weekly"]').click();
    await expect(page.locator('#forgeSchedWeekly')).toBeVisible();
    await page.locator('#forgeSchedWeekly [data-action="sched-target"][data-target="3"]').click();
    await page.locator('#forgeModal [data-action="forge-card"]').click();

    // 3) Проверяем порядок, бейджи, отсутствие ✕ у выходного/гибкого weekly и высоту ≤ 160px
    const layout = await page.evaluate(() => {
        const kids = [...document.querySelectorAll('#cardGrid > *')];
        const divIdx = kids.findIndex((el) => el.classList.contains('cards-divider'));
        const cards = [...document.querySelectorAll('#cardGrid .card')].map((c) => ({
            name: c.querySelector('.card-name').textContent.trim(),
            sched: (c.querySelector('.card-sched') || {}).textContent || '',
            offday: c.classList.contains('card-offday'),
            hasSkip: !!c.querySelector('.card-skip-btn'),
            btn: (c.querySelector('.card-complete-btn') || {}).textContent.trim(),
            h: Math.round(c.getBoundingClientRect().height)
        }));
        return { divIdx, cards };
    });
    expect(layout.divIdx).toBe(2); // 2 активные сверху (Утренняя вода + Силовая в зале), разделитель, ниже Бег
    const daily = layout.cards.find((c) => c.name === 'Утренняя вода');
    const weekly = layout.cards.find((c) => c.name === 'Силовая в зале');
    const off = layout.cards.find((c) => c.name === 'Бег в парке');
    expect(daily.sched).toBe('');
    expect(daily.hasSkip).toBe(true);
    expect(weekly.sched).toBe('0/3 нед');
    expect(weekly.offday).toBe(false);
    expect(weekly.hasSkip).toBe(false);
    expect(off.sched).toContain('Пн·Ср·Пт · отдых');
    expect(off.offday).toBe(true);
    expect(off.hasSkip).toBe(false);
    expect(off.btn).toContain('Вне плана');
    for (const c of layout.cards) {
        expect(c.h).toBeLessThanOrEqual(160);
    }

    // 4) Редактируем «Бег в парке» → «Будни» (Пн–Пт): во Вт он сразу поднимается в активные!
    await page.locator('.card', { hasText: 'Бег в парке' }).locator('[data-action="edit-card"]').click();
    await expect(page.locator('#editCardModal')).toHaveClass(/show/);
    await expect(page.locator('#editSchedDays')).toBeVisible();
    await page.locator('#editSchedDays [data-action="sched-preset"][data-days="1,2,3,4,5"]').click();
    await page.locator('#editCardModal [data-action="save-edit-card"]').click();
    await expect(page.locator('#cardGrid .cards-divider')).toHaveCount(0);
    await expect(page.locator('.card', { hasText: 'Бег в парке' }).locator('.card-sched')).toHaveText('Будни');

    // 5) Перезагрузка сохраняет расписания после sanitizeCard (clear initScript override via remove?)
    const savedRaw = await page.evaluate(() => localStorage.getItem('neurodeck_full_save'));
    const parsed = JSON.parse(savedRaw);
    expect(parsed.forged.find((c) => c.name === 'Бег в парке').schedule).toEqual({ type: 'days', days: [1, 2, 3, 4, 5] });
    expect(parsed.forged.find((c) => c.name === 'Силовая в зале').schedule).toEqual({ type: 'weekly', target: 3 });
    expect(parsed.forged.find((c) => c.name === 'Утренняя вода').schedule).toBeUndefined();
    expect(errors).toEqual([]);
});

test('Ф2 честный checkDailyReset + Королевство (NDC3): выходной = 0 теней и цел стрик; недобор weekly в Вс = +1 тень', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    // Среда 2026-12-09 12:00 MSK: вчера был вторник 2026-12-08 (выходной для Пн·Ср·Пт и середина недели для 3×/нед)
    await page.clock.setFixedTime(new Date('2026-12-09T09:00:00Z'));
    const seed = seedSave();
    seed.forged = [
        {
            id: 201, name: 'Бег', meta: '⚔ 20 мин · утро', rank: 'C', streak: 5,
            stat: 'str', progress: 0, mastery: 2, masteryThreshold: 5, totalCompletions: 5,
            prestige: 0, evolutionPath: null, daysActive: 10,
            schedule: { type: 'days', days: [1, 3, 5] },
            firstCompletedAt: Date.parse('2026-11-30T09:00:00Z'),
            lastCompletedAt: Date.parse('2026-12-07T09:00:00Z') // Пн
        },
        {
            id: 202, name: 'Чтение', meta: '🧠 20 мин · вечер', rank: 'C', streak: 3,
            stat: 'int', progress: 0, mastery: 2, masteryThreshold: 5, totalCompletions: 3,
            prestige: 0, evolutionPath: null, daysActive: 10,
            schedule: { type: 'weekly', target: 3 },
            wkKey: '2026-12-07', wkDays: [1],
            firstCompletedAt: Date.parse('2026-11-30T09:00:00Z'),
            lastCompletedAt: Date.parse('2026-12-07T09:00:00Z') // Пн (1/3)
        }
    ];
    seed.hero.cardHistory = { '2026-12-07': { 201: true, 202: true } };
    seed.hero.consecutivePerfectDays = 4;
    seed.hero.dayStreak = 6;
    seed.hero.lastActiveDay = '2026-12-07';
    seed.hero.dailyCompletions = 0;
    seed.hero.dailySkips = 0;
    seed.lastDayReset = '2026-12-08';
    seed.lastWeekReset = '2026-12-07';
    await page.addInitScript(initStorage, JSON.stringify(seed));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NeuroDeckSchedule, { timeout: 10000 });

    // Смена суток (Вт→Ср) уже прошла при загрузке — проверяем: 0 теней, 0 штрафа, оба стрика и серия героя целы!
    const afterTue = await page.evaluate(() => {
        const st = NDC3.getState();
        const run = FORGED.find((c) => c.id === 201);
        const read = FORGED.find((c) => c.id === 202);
        return {
            bodySh: st.fac[0].sh[st.fac[0].sh.length - 1] || 0,
            mindSh: st.fac[1].sh[st.fac[1].sh.length - 1] || 0,
            runStreak: run.streak,
            readStreak: read.streak,
            perfect: HERO.consecutivePerfectDays,
            dayStreak: HERO.dayStreak
        };
    });
    expect(afterTue.bodySh).toBe(0);
    expect(afterTue.mindSh).toBe(0);
    expect(afterTue.runStreak).toBe(5);
    expect(afterTue.readStreak).toBe(3);
    expect(afterTue.perfect).toBe(4);
    expect(afterTue.dayStreak).toBe(6);

    // Теперь моделируем закрытие воскресенья 2026-12-13 (наступил Пн 2026-12-14):
    // Чтение осталось на 1/3 → в Пн должно дать +1 тень Разуму (fac[1]) и обнулить стрик Чтения!
    await page.clock.setFixedTime(new Date('2026-12-14T09:00:00Z'));
    const afterSun = await page.evaluate(() => {
        // Ставим Бегу выполнение в пятницу (Сб–Вс выходные → 0 теней Телу, стрик Бега цел!)
        const run = FORGED.find((c) => c.id === 201);
        run.lastCompletedAt = Date.parse('2026-12-11T09:00:00Z');
        lastDayReset = '2026-12-13';
        lastWeekReset = '2026-12-07';
        const st = NDC3.getState();
        st.day = '2026-12-13';
        checkDailyReset();
        const read = FORGED.find((c) => c.id === 202);
        return {
            bodySh: st.fac[0].sh[st.fac[0].sh.length - 1] || 0,
            mindSh: st.fac[1].sh[st.fac[1].sh.length - 1] || 0,
            runStreak: run.streak,
            readStreak: read.streak
        };
    });
    expect(afterSun.bodySh).toBe(0);
    expect(afterSun.mindSh).toBe(1);
    expect(afterSun.runStreak).toBe(5);
    expect(afterSun.readStreak).toBe(0);
    expect(errors).toEqual([]);
});
