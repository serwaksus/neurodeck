const { test, expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const M = require('../../js/campaign3/c3-model.js');

// P12 (Ф4: «Королевство»): полный поток Поверенного Тьмы в браузере на реальном app.js + NDC3.
// День 1: ключ вызова (bk=1) → карточка .c3-boss → вызов [data-c3="boss"] → фазовые переходы
// cards→streak с соблюдением G2 (кап 2 фазы/день).
// День 2 (продолжение активного босса без расхода ключа): gold-фаза → босс повержен →
// #bossRewardModal с трофеем Королевства → закрытие без выбора → reload → pending возвращается →
// получение трофея потребляет pending и синкает реликвии Королевства.

// ---- зеркало getMSKDayKey/getThisMondayKey из app.js (см. campaign-flows) ----
const DAY = (offset = 0) => new Date(Date.now() + 3 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const MONDAY = (() => {
  const d = new Date(Date.now() + 3 * 3600000);
  const diff = d.getUTCDay() === 0 ? 6 : d.getUTCDay() - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
})();

function shState(captured) {
  return Array.from({ length: 20 }, (_, i) => ({
    id: 'sh' + String(i + 1).padStart(2, '0'),
    captured: i < captured,
    garrison: [],
    buildings: {},
    corruption: { stage: 'ok', debtDays: 0 },
  }));
}
function makeSave(opts = {}) {
  const o = Object.assign({ captured: 5, bosses: null, tasks: null, bk: 1 }, opts);
  const c3 = M.newState(DAY(0));
  c3.bk = o.bk;
  // 3 карты с разными статами: фаза «cards n=3» закрывается кликами по колоде
  const cards = ['str', 'agi', 'int'].map((stat, i) => ({
    id: i + 1, name: 'Карта босса ' + (i + 1), rank: 'C', stat, streak: 0, mastery: 0, masteryThreshold: 5,
    totalCompletions: 0, progress: 0, prestige: 0, evolutionPath: null, daysActive: 1, meta: '',
    firstCompletedAt: 1750000000000, lastCompletedAt: null, lastFailDay: null,
  }));
  // 10 срочных задач: клейм золота сундука по +20💰
  const tasks = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1, name: 'Гейт-долг ' + (i + 1), tier: 'urgent', deadline: Date.now() + 86400000,
    status: 'active', createdAt: Date.now(), doneAt: null, ghostSince: null,
  }));
  return {
    v: 14, gen: 1, savedAt: Date.now(), t: Date.now(),
    hero: {
      name: 'Босс-гейт', level: 5, xp: 10, xpToNext: 200, totalXp: 500, gold: 500,
      lastSessionAt: Date.now(), consecutivePerfectDays: 0, dailyCompletions: 0, dailySkips: 0,
      bosses: Object.assign(
        { defeated: [], activeNum: null, phase: 0, attemptDay: null, closedDay: null, closedCount: 0, introSeen: [], rewardChoice: {}, pendingReward: null },
        o.bosses || {}
      ),
    },
    stats: {}, forged: cards,
    goals: [], tasks: o.tasks || tasks, taskIdCounter: 11, forgedIdCounter: 4, uidCounter: 1, goalIdCounter: 1,
    xpHistory: [], bloodOath: null, hirePool: null,
    lastDayReset: DAY(0), lastWeekReset: MONDAY,
    strongholds: shState(o.captured),
    army: { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 3 },
    siege: { week: 1, lastResult: null, assaultDay: DAY(-1), wkSkips: 0, wkTaskFails: 0, retriedThisWeek: false, rams: 0, ladders: 0 },
    season: { num: 1, start: DAY(0), crownBonus: 0, snapshot: { totalXp: 500, gold: 500, captured: o.captured, completions: 0, level: 5 } },
    throne: 0,
    c3,
  };
}

// Сид едет через sessionStorage с самоочисткой в init-скрипте:
// переживёт reload, не даст beforeunload перезатереть собой localStorage.
async function bootWithSave(page, save) {
  await page.route('**/telegram-web-app.js', route => route.abort());
  await page.addInitScript(() => {
    const j = sessionStorage.getItem('__nd_e2e_save');
    if (j) {
      sessionStorage.removeItem('__nd_e2e_save');
      localStorage.setItem('neurodeck_full_save', j);
      try { localStorage.setItem('neurodeck_gen', String(JSON.parse(j).gen || 1)); } catch (e) {}
      localStorage.setItem('neurodeck_onboarding_done', '1');
      localStorage.setItem('neurodeck_starter_done', '1');
    }
  });
  await page.goto('/e2e-prologue');
  await page.evaluate((s) => sessionStorage.setItem('__nd_e2e_save', JSON.stringify(s)), save);
  await page.goto('/');
  await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
  await openStrongholds(page);
}
async function openStrongholds(page) {
  await page.waitForSelector('.bnav-btn[data-view="strongholds"]', { state: 'visible' });
  await page.click('.bnav-btn[data-view="strongholds"]');
  await page.waitForSelector('#view-strongholds.active');
  await page.waitForSelector('#c3Root .c3');
}

// Спай тостов: интро-лор и фазовые переходы — фактические вызовы showToast,
// без гонки с длительностью тоста в DOM. Ставится после загрузки страницы.
async function spyToasts(page) {
  await page.evaluate(() => {
    window.__ndToasts = [];
    const orig = window.showToast;
    window.showToast = function (title, body, kind, action) {
      try { window.__ndToasts.push(String(title)); } catch (e) {}
      return orig.call(this, title, body, kind, action);
    };
  });
}
async function toastCount(page, re) {
  return page.evaluate((src) => (window.__ndToasts || []).filter((t) => new RegExp(src).test(t)).length, re.source);
}

// ===================== День 1: вызов за ключ + фазовые переходы =====================
test('P12: вызов Поверенного Тьмы в Королевстве и фазы cards→streak (G2: 2 фазы/день)', async ({ page }) => {
  await bootWithSave(page, makeSave({ bk: 1 }));
  await spyToasts(page);

  // карточка Поверенного в Королевстве: босс I «Гнилоух», 3 фазы, кнопка вызова за ключ
  const card = page.locator('.c3-boss');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Гнилоух, Пастух Чумных Стад');
  await expect(card).toContainText('ключей вызова: 1');
  await expect(card.locator('.c3-bph')).toHaveCount(3);
  await expect(card.locator('.c3-bph.is-now')).toContainText('Выполнить 3 карт. за день');
  await expect(card.locator('[data-c3="boss"]')).toBeVisible();

  // вызов принят: ключ потрачен, попытка дня сгорает, фаза 1/3 в работе
  await card.locator('[data-c3="boss"]').click();
  await expect(card).toContainText('Вызов принят');
  await expect(card.locator('[data-c3="boss"]')).toHaveCount(0);
  assert.equal(await page.evaluate(() => NDC3.getState().bk), 0, 'ключ потрачен');

  // 3 карты в колоде: 3-я закрывает фазу cards, её же gold-тик — фазу streak.
  await page.click('.bnav-btn[data-view="deck"]');
  const done = page.locator('#cardGrid button.card-complete-btn[data-action="complete-card"]');
  await expect(done).toHaveCount(3);
  for (let i = 0; i < 3; i++) await done.first().click();
  await expect.poll(() => toastCount(page, /^⚔ Фаза 1\/3 пройдена$/)).toBe(1);
  await expect.poll(() => toastCount(page, /^⚔ Фаза 2\/3 пройдена$/)).toBe(1);

  // G2-контракт: за день закрыто ровно 2 фазы, третья (gold) ждёт завтра
  const bs = await page.evaluate(() => ({ phase: HERO.bosses.phase, closedCount: HERO.bosses.closedCount, attempt: HERO.bosses.attemptDay }));
  assert.equal(bs.phase, 2);
  assert.equal(bs.closedCount, 2);
  assert.equal(bs.attempt, DAY(0), 'попытка босса потрачена сегодня');

  // карточка отражает прогресс: 2 пройденные фазы и активная 3-я
  await openStrongholds(page);
  await expect(card).toBeVisible();
  await expect(card.locator('.c3-bph.is-done')).toHaveCount(2);
  await expect(card.locator('.c3-bph.is-now')).toContainText('Заработать 200 💰 за день');
  await expect(card).toContainText('Вызов принят');
});

// ============== День 2: gold-фаза → повержен → трофей → pending после reload ==============
test('P12: gold-фаза честным доходом → босс повержен; трофей и pending после reload', async ({ page }) => {
  test.setTimeout(60000);
  await bootWithSave(page, makeSave({
    bk: 0, // активный босс продолжается без дополнительного ключа
    bosses: { activeNum: 1, phase: 2, attemptDay: DAY(-1), closedDay: DAY(-1), closedCount: 2, introSeen: [1] },
  }));
  await spyToasts(page);

  // арка продолжается со 2/3; кнопка вызова доступна (attemptDay вчера)
  const card = page.locator('.c3-boss');
  await expect(card).toBeVisible();
  await expect(card.locator('.c3-bph.is-done')).toHaveCount(2);
  await expect(card.locator('.c3-bph.is-now')).toContainText('Заработать 200 💰 за день');
  await card.locator('[data-c3="boss"]').click();
  await expect(card).toContainText('Вызов принят');

  // gold-фаза: 1 сундук срочной задачи (+20💰 в счётчик gold дня; в Королевстве казна дел ограничена 10/день, дальше кнопка «💰 лимит») + 180💰 дохода
  await page.click('.bnav-btn[data-view="deck"]');
  await page.click('#view-deck .nd-subtab[data-view="quests"]');
  await page.locator('.task-btn.primary[data-action="complete-task"]').first().click();
  await page.locator('.task-btn.gold[data-action="claim-task-gold"]').first().click();
  await page.evaluate(() => goldGain(180, 'tax'));

  // доход 200💰 дня закрывает фазу 3/3 → босс повержен → модалка награды
  const modal = page.locator('#bossRewardModal');
  await expect(modal).toHaveClass(/show/);
  await expect(modal).toContainText('Гнилоух, Пастух Чумных Стад повержен');
  await expect(modal.locator('.boss-reward-opt[data-reward="artifact"]')).toBeEnabled();
  await expect(modal.locator('.boss-reward-opt[data-reward="artifact"]')).toContainText('Пастуший Посох');
  assert.equal(await page.evaluate(() => HERO.bosses.defeated.indexOf(1) !== -1), true, 'босс в списке поверженных');

  // закрыть без выбора — награда остаётся pending
  await page.click('#bossRewardModal .modal-close');
  await expect(modal).not.toHaveClass(/show/);
  assert.equal(await page.evaluate(() => HERO.bosses.pendingReward), 1);

  // reload → вход в Королевство снова предлагает трофей
  await page.evaluate(() => saveGameState());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
  await openStrongholds(page);
  await expect(modal).toHaveClass(/show/);

  // получение трофея потребляет pending и синкает бонусы Королевства
  await page.click('.boss-reward-opt[data-reward="artifact"]');
  await expect(modal).not.toHaveClass(/show/);
  await expect(page.locator('#toast .t-title')).toContainText('🏆 Трофей твой: Пастуший Посох');
  assert.equal(await page.evaluate(() => HERO.bosses.pendingReward), null);
  assert.equal(await page.evaluate(() => HERO.bosses.rewardChoice[1]), 'artifact');
  assert.ok(await page.evaluate(() => NeuroDeckC3Model.getRelics().income > 0), 'трофей активировал бонус дохода в Королевстве');

  // выбор один и навсегда: reload больше не предлагает
  await page.evaluate(() => saveGameState());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.renderCampaign3 && window.NDC3 && NDC3.getState(), null, { timeout: 8000 });
  await openStrongholds(page);
  await expect(modal).not.toHaveClass(/show/);
});
