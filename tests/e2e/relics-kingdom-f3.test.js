// Ф3 «Реликвии ↔ Королевство»:
// — в «Реликвиях» карточка предмета показывает эффект в Королевстве; экипировка мгновенно обновляет #totalBonuses и c3-модель;
// — в «Королевстве» появляется сворачиваемый блок «🏺 Реликвии и трофеи» (высота вкладки остаётся ≤ 2110 px на 390×844);
// — бой в #c3Battle отображает вклад реликвий в формуле, а сами реликвии строго дают 0 ОД;
// — снятие реликвии мгновенно убирает её бонус.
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

test('Ф3 Реликвии ↔ Королевство: экипировка, трофеи боссов, сводка, формула #c3Battle и строго 0 ОД', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/telegram-web-app.js', (r) => r.abort());

    const seed = seedSave();
    // 2 карточки SSS → открывают экипировку всех рангов (B/A/S)
    seed.forged = [
        { id: 1, name: 'Зарядка', meta: '⚔ 15 мин · утро', rank: 'SSS', streak: 10, stat: 'str', progress: 0, mastery: 5, masteryThreshold: 5, totalCompletions: 40, prestige: 0, evolutionPath: null, daysActive: 40, firstCompletedAt: Date.now() - 86400000 * 40, lastCompletedAt: Date.now() - 86400000 },
        { id: 2, name: 'Чтение', meta: '🧠 20 мин · вечер', rank: 'SSS', streak: 10, stat: 'int', progress: 0, mastery: 5, masteryThreshold: 5, totalCompletions: 40, prestige: 0, evolutionPath: null, daysActive: 40, firstCompletedAt: Date.now() - 86400000 * 40, lastCompletedAt: Date.now() - 86400000 }
    ];
    seed.inventory = {
        maxSlots: 30,
        equipped: { head: null, amulet: null, chest: null, cape: null, weapon: null, shield: null, ring1: null, ring2: null, boots: null },
        backpack: [
            { id: 'swordDiscipline', uid: 'u_sw1', slot: 'weapon' },
            { id: 'crownArchon', uid: 'u_cr1', slot: 'head' }
        ]
    };
    seed.hero.bosses = {
        defeated: [1, 2],
        activeNum: null, phase: 0, attemptDay: null, closedDay: null, closedCount: 0,
        introSeen: [1, 2],
        rewardChoice: { 1: 'artifact', 2: 'artifact' },
        pendingReward: null
    };
    await page.addInitScript(initStorage, JSON.stringify(seed));

    await page.goto('/');
    await page.waitForFunction(() => window.NDC3 && window.NDC3.getState() && window.NeuroDeckC3Data, { timeout: 10000 });
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.show, #toast.show').forEach((m) => m.classList.remove('show')); });

    // Базовые значения до экипировки (активны только 2 трофея боссов: #1 +3% доход, #2 −3% потерь)
    const before = await page.evaluate(() => {
        const st = NDC3.getState();
        st.heroes[0].army.t1 = 20;
        return {
            ap: st.ap.slice(),
            atk: NeuroDeckC3Model.armyPower(st, 0),
            rb: NDC3.relicBonuses()
        };
    });
    expect(before.ap).toEqual([0, 0, 0, 0]);
    expect(before.rb.eqCount).toBe(0);
    expect(before.rb.bossCount).toBe(2);
    expect(before.rb.income).toBe(0.03);
    expect(before.rb.attr).toBe(0.03);

    // 1) Идём на вкладку «Герой → Оружейная» → выбираем Меч Дисциплины → видим строку Королевства → экипируем
    await page.locator('.bnav-btn[data-view="hero"]').click();
    await page.locator('#view-hero .nd-subtab[data-view="inv"]').click();
    await page.locator('#backpackGrid .bp-cell').first().click();
    await expect(page.locator('#itemPanelContent .item-bonus.kingdom')).toContainText('+4% сила армий');
    await page.locator('#itemPanelContent [data-action="equip-item"]').click();

    // Экипируем Корону Архонта (+3% сила, +5% доход)
    await page.locator('#backpackGrid .bp-cell').first().click();
    await expect(page.locator('#itemPanelContent .item-bonus.kingdom')).toContainText('+5% доход городов');
    await page.locator('#itemPanelContent [data-action="equip-item"]').click();

    // #totalBonuses показывает блок Королевства: +7% сила, +8% доход, −3% потерь, 0 ОД
    await expect(page.locator('#totalBonuses .total-bonus-c3')).toContainText('Сила +7%');
    await expect(page.locator('#totalBonuses .total-bonus-c3')).toContainText('Доход +8%');
    await expect(page.locator('#totalBonuses .total-bonus-c3')).toContainText('Потери −3%');
    await expect(page.locator('#totalBonuses .total-bonus-c3')).toContainText('0 ОД');

    // 2) Переходим в «Королевство»: ОД = 0 (реликвии не дают ОД!), сила выросла на +7%, блок реликвий на месте и высота ≤ 2110px
    await page.locator('.bnav-btn[data-view="strongholds"]').click();
    await page.evaluate(() => {
        const st = NDC3.getState();
        delete st.nw;
        renderCampaign3();
    });
    const afterEquip = await page.evaluate(() => {
        const st = NDC3.getState();
        return {
            ap: st.ap.slice(),
            atk: NeuroDeckC3Model.armyPower(st, 0),
            income: NeuroDeckC3Model.townIncome(st, 0),
            tabH: Math.round(document.querySelector('#view-strongholds').scrollHeight),
            rb: NDC3.relicBonuses()
        };
    });
    expect(afterEquip.ap).toEqual([0, 0, 0, 0]);
    expect(afterEquip.atk).toBe(Math.round(before.atk * 1.07));
    expect(afterEquip.rb.activeCount).toBe(4);
    expect(afterEquip.tabH).toBeLessThanOrEqual(2110);

    await expect(page.locator('.c3-facs[data-k="relics"] > summary')).toContainText('Реликвии и трофеи (4)');
    await page.locator('.c3-facs[data-k="relics"] > summary').click();
    await expect(page.locator('.c3-facs[data-k="relics"]')).toContainText('+7%');
    await expect(page.locator('.c3-facs[data-k="relics"]')).toContainText('0 ОД');

    // 3) Бой с соседним враждебным узлом: в #c3Battle отображается вклад реликвий (+7% сила, −3% потерь)
    await page.evaluate(() => {
        const st = NDC3.getState();
        const target = NeuroDeckC3Data.NODES.findIndex((n, i) => NeuroDeckC3Model.isHostile(st, i) && n.sphere === 'body');
        st.heroes[0].node = NeuroDeckC3Model.ADJ[target][0];
        st.seen = '1'.repeat(st.seen.length);
        st.ap[0] = 4;
        st.heroes[0].army.t1 = 60;
        renderCampaign3();
        document.querySelector('.c3-node[data-n="' + target + '"]').click();
    });
    await page.locator('[data-c3="atk"]').first().click();
    await page.locator('[data-c3="tac"]').first().click();
    await expect(page.locator('#c3Battle')).toBeVisible();
    await expect(page.locator('#c3Battle .c3-bmath')).toContainText('Реликвии (+7% сила, −3% потерь)');
    await page.locator('#c3Battle [data-c3="battle-close"]').click();

    // 4) Снятие Меча Дисциплины мгновенно снижает бонус силы 7% → 3%
    await page.locator('.bnav-btn[data-view="hero"]').click();
    await page.locator('#view-hero .nd-subtab[data-view="inv"]').click();
    await page.locator('.slot[data-slot="weapon"]').click();
    await page.locator('#itemPanelContent [data-action="unequip-item"]').click();
    const afterUnequip = await page.evaluate(() => NDC3.relicBonuses());
    expect(afterUnequip.atk).toBe(0.03);
    expect(afterUnequip.eqCount).toBe(1);
    expect(errors).toEqual([]);
});
