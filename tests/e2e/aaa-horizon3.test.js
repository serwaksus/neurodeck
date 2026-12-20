'use strict';
const { test, expect } = require('@playwright/test');
const seedSave = require('./seed.cjs');

test.use({ serviceWorkers: 'block' });

function SEED(arg) {
  if (sessionStorage.getItem('__ndH3Seed')) return;
  sessionStorage.setItem('__ndH3Seed', '1');
  localStorage.clear();
  localStorage.setItem('neurodeck_perf_mode', 'eco');
  localStorage.setItem('neurodeck_onboarding_done', '1');
  localStorage.setItem('neurodeck_starter_done', '1');
  localStorage.setItem('nd_c3', '1');
  localStorage.setItem('neurodeck_full_save', arg.save);
  localStorage.setItem('neurodeck_gen', '1');
}

test.beforeEach(async ({ page }) => {
  await page.route('**/telegram-web-app.js', (r) => r.abort());
});

test('AAA Horizon III E2E: FTUE, Armory Showcase 2.0, Sync QR SVG, WCAG live region & EN content pack', async ({ page }) => {
  test.setTimeout(60000);
  const s = seedSave({ army: { units: { t1: 4, t2: 2, t3: 1, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 3 } });
  s.hero.bosses = { defeated: [1, 2], activeNum: null, phase: 0, attemptDay: null, closedDay: null, closedCount: 0, introSeen: [], rewardChoice: { 1: 'artifact', 2: 'tribute' }, pendingReward: null };
  await page.addInitScript(SEED, { save: JSON.stringify(s) });
  await page.goto('/');
  await page.waitForSelector('.app-wrap');
  await page.waitForFunction(() => window.NDHorizon3 && window.NDI18n && window.NDC3, null, { timeout: 10000 });

  // 1. WCAG AA live region exists
  await expect(page.locator('#ndA11yLive')).toHaveAttribute('aria-live', 'polite');

  // 2. Interactive 3-step FTUE start -> advance -> skip
  const started = await page.evaluate(() => window.NDHorizon3.startFtue({ force: true }));
  expect(started).toBe(true);
  await expect(page.locator('#ndFtueBar')).toBeVisible();
  await page.click('#ndFtueBar [data-ftue-skip]');
  await expect(page.locator('#ndFtueBar')).toBeHidden();

  // 3. Armory Showcase 2.0: Hall of 11 Boss Trophies & 4-Hero Warband
  await page.click('.bnav-btn[data-view="hero"]');
  await page.evaluate(() => window.NDHorizon3.syncArmoryShowcase());
  await expect(page.locator('#ndHallOfTrophies .nd-trophy-cell')).toHaveCount(11);
  await expect(page.locator('#ndHallOfTrophies .nd-trophy-cell.is-won')).toHaveCount(2);
  await expect(page.locator('#ndWarbandInspector .nd-wb-tab')).toHaveCount(4);

  // 4. EN mode loads lazy content pack and translates core UI + events cleanly
  const packOk = await page.evaluate(async () => {
    window.NDI18n.setLang('en');
    const pack = await window.NDI18n.loadContentPack(true);
    return Boolean(pack && pack.events && Object.keys(pack.events).length === 80 && pack.bosses && Object.keys(pack.bosses).length === 11);
  });
  expect(packOk).toBe(true);
  await expect(page.locator('.bnav-btn[data-view="deck"]')).toContainText('Deck');
  await expect(page.locator('.bnav-btn[data-view="strongholds"]')).toContainText('Kingdom');

  // 5. Sync QR SVG renders valid 29x29 QR
  const qrHtml = await page.evaluate(() => window.NDHorizon3.qrSvg('#pair=ABC-123'));
  expect(qrHtml).toContain('viewBox="0 0 29 29"');
});
