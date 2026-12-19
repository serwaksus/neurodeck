// NeuroDeck QA-Chaos — разрушитель. Роль: .opencode/agent/qa-chaos.md. Каркас — tools/playtest-acceptance.cjs.
// Продукт НЕ меняется: краш/зависание = находка (P1), фиксируется, не чинится. Порт 8840.
const { chromium } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = require('path').join(__dirname, '..');
const OUT = '/tmp/opencode/qa-chaos';
fs.mkdirSync(OUT, { recursive: true });
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};
const srv = http.createServer((req, res) => {
  const rawUrl = (req.url || '/').split('?')[0];
  let rel = rawUrl === '/' ? 'index.html' : rawUrl.replace(/^\/+/, '');
  try { rel = decodeURIComponent(rel); } catch (_) { res.writeHead(400); res.end('bad'); return; }
  const full = path.resolve(ROOT, rel);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
  try { const d = fs.readFileSync(full); res.writeHead(200, { 'Content-Type': mime[path.extname(full)] || 'application/octet-stream' }); res.end(d); }
  catch (e) { res.writeHead(404); res.end('nf'); urls404.push(rawUrl); }
});
const urls404 = [];
// getMSKDayKey-семантика (UTC+3) для node-контекста: все сценарии — от относительных дат, никаких абсолютных
const mskDayKey = (ts) => new Date((ts || Date.now()) + 3 * 3600000).toISOString().slice(0, 10);
const PAST_RESET = mskDayKey(Date.now() - 90 * 86400000); // относительное «далёкое прошлое» для lastWeekReset

const results = [];
const hangs = [];        // шаги >15 c — кандидаты «зависание»
const findings = [];     // { id, sev, title, evidence }
const crashes = [];      // pageerror/консольные ошибки за сессию
let shotN = 0;

async function step(name, fn) {
  const t0 = Date.now();
  try { await fn(); const d = Date.now() - t0; results.push(['OK  ', name, d > 8000 ? 'SLOW ' + d + 'ms' : '']); if (d > 15000) hangs.push(name + ' ' + d + 'ms'); }
  catch (e) { const d = Date.now() - t0; results.push(['FAIL', name, e.message.split('\n')[0].slice(0, 220)]); if (d > 15000) hangs.push(name + ' ' + d + 'ms'); }
}
async function shot(pg, label) {
  shotN++;
  await pg.screenshot({ path: `${OUT}/shot${String(shotN).padStart(2, '0')}_${label}.png` }).catch(() => {});
}
function finding(sev, title, evidence) { findings.push({ sev, title, evidence }); }

(async () => {
  let infraUp = false, infraTried = 0;
  while (!infraUp && infraTried < 2) { // инфра-протокол: падение = 1 повтор
    infraTried++;
    try { await new Promise((res, rej) => { srv.once('error', rej); srv.listen(8840, '127.0.0.1', res); }); infraUp = true; }
    catch (e) { console.error('INFRA: listen 8840 attempt ' + infraTried + ' failed: ' + e.message); }
  }
  if (!infraUp) { console.error('SKIP-infra: порт 8840 недоступен после 1 повтора'); process.exit(3); }

  let b;
  try { b = await chromium.launch(); }
  catch (e) {
    console.error('INFRA: browser launch attempt 1 failed: ' + e.message.split('\n')[0] + ' — повтор…');
    try { b = await chromium.launch(); }
    catch (e2) { console.error('SKIP-infra: браузер не поднялся после 1 повтора: ' + e2.message.split('\n')[0]); process.exit(3); }
  }
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  // Стресс-детерминизм: CHAOS_DAY_SHIFT=±N — сдвиг «сегодня» на N дней ДО загрузки приложения.
  // Все date-ветки продукта (пара дня, праздники, сезоны, недели) отрабатывают на сдвинутом todayKey.
  const DAY_SHIFT = parseInt(process.env.CHAOS_DAY_SHIFT || '0', 10) || 0;
  if (DAY_SHIFT) await pg.addInitScript((d) => { const off = d * 86400000; const real = Date.now.bind(Date); Date.now = function () { return real() + off; }; }, DAY_SHIFT);
  const errors = [];
  pg.on('pageerror', (e) => { const m = 'PAGEERROR: ' + e.message; errors.push(m); crashes.push(m); });
  pg.on('console', (m) => {
    if (m.type() !== 'error' || m.text().includes('ERR_FAILED')) return;
    const t = 'CONSOLE: ' + m.text();
    errors.push(t);
    if (!/Failed to load resource|404/.test(t)) crashes.push(t);
  });
  await pg.route('**/*', (r) => { r.request().url().includes('127.0.0.1') ? r.continue() : r.abort(); });
  await pg.goto('http://127.0.0.1:8840/', { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1500);

  // ---------- Хелперы ----------
  const ev = (fn, arg) => pg.evaluate(fn, arg);

  // Даблклик: 2 подряд .click({force:true}) без waitForTimeout. Второй клик может легально не найти кнопку (DOM-removal guard) — фиксируем.
  async function dblClick(sel) {
    await pg.locator(sel).first().click({ force: true, timeout: 2500 });
    try { await pg.locator(sel).first().click({ force: true, timeout: 2500 }); return { second: 'clicked' }; }
    catch (e) { return { second: 'btn-gone (' + e.message.split('\n')[0].slice(0, 60) + ')' }; }
  }

  // QA-чит: пин Math.random (восстанавливать ОБЯЗАТЕЛЬНО).
  async function pinRandom(v) { await ev((p) => { window.__origRandom = Math.random; Math.random = function () { return p; }; }, v); }
  async function unpinRandom() { await ev(() => { if (window.__origRandom) { Math.random = window.__origRandom; delete window.__origRandom; } }); }

  // QA-чит: подмена clock (Date.now) на MSK 23:59:59 «сегодня». Восстановление обязательно.
  async function fakeClockToMidnightEdge() {
    return ev(() => {
      window.__realNow = Date.now;
      const real = Date.now();
      const mskMs = ((real + 3 * 3600000) % 86400000 + 86400000) % 86400000;
      const target = 23 * 3600000 + 59 * 60000 + 59 * 1000; // 23:59:59.000
      window.__fakeOffset = (target - mskMs + 86400000) % 86400000;
      Date.now = function () { return window.__realNow.call(Date) + window.__fakeOffset; };
      const d = new Date(Date.now() + 3 * 3600000);
      return { fakeDay: d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'), offset: window.__fakeOffset };
    });
  }
  async function restoreClock() {
    await ev(() => {
      if (window.__realNow) { Date.now = window.__realNow; delete window.__realNow; delete window.__fakeOffset; }
    });
    await ev(() => { lastDayReset = getMSKDayKey(); }); // нейтрализация: реальный «сегодня», чтобы интервальный тик был no-op
  }

  // Ручной дневной тик (прод-путь): lastDayReset = вчера → checkDailyReset() → NDC3.dayEnd().
  async function manualTick() {
    return ev(() => {
      var yest = getMSKDayKey(Date.now() - 86400000);
      lastDayReset = yest;
      NDC3.ensure();
      var s = NDC3.getState();
      s.day = yest;
      var before = ndGoldNow();
      checkDailyReset();
      return { delta: ndGoldNow() - before, reset: lastDayReset, c3day: NDC3.getState().day };
    });
  }

  // Фикстура v8 через прод-миграцию applySyncData (skipRender=true).
  function v8payload(mut) {
    const strongholds = [];
    for (let i = 0; i < 20; i++) strongholds.push({ id: 'sh' + String(i + 1).padStart(2, '0'), captured: false, garrison: [], buildings: {}, corruption: { stage: 'ok', debtDays: 0 } });
    const p = {
      v: 8,
      hero: { name: 'QA-CH', level: 1, xp: 0, xpToNext: 5000, totalXp: 0, gold: 100 },
      stats: {},
      forged: [{ id: 1, name: 'QA-карточка', rank: 'C', stat: 'str', mastery: 0, masteryThreshold: 5 }],
      forgedIdCounter: 2, goals: [], inventory: { backpack: [], equipped: {} },
      tasks: [], taskIdCounter: 1,
      tractState: { regions: 0, building: null },
      xpHistory: [], bloodOath: null,
      lastDayReset: null, lastWeekReset: PAST_RESET,
      savedAt: Date.now(),
      strongholds,
      army: { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 0 },
      siege: { week: 1, lastResult: null },
    };
    if (mut) mut(p);
    return p;
  }
  async function applyFixture(p) {
    await ev((d) => {
      applySyncData(d, true);
      renderStrongholds(); updateHeroUI(); updateStrongholdProgress(); renderTasks(); renderDashboard(); renderCards();
    }, p);
    await pg.waitForTimeout(300);
  }

  // ===================== БЛОК C0. Даблклик «Принять» старт-колоды (на свежем профиле) =====================
  await step('C0.1 даблклик «Принять» старт-колоды: ровно 2 карточки, не 4', async () => {
    await pg.waitForSelector('#starterDeckModal.show', { timeout: 6000 });
    const boxes = pg.locator('#starterDeckList input[type="checkbox"]');
    const n = await boxes.count();
    for (let i = 0; i < n; i++) await boxes.nth(i).uncheck();
    await boxes.nth(0).check(); await boxes.nth(1).check();
    const r = await dblClick('[data-action="accept-starter-deck"]');
    await pg.waitForTimeout(400);
    const st = await ev(() => ({ forged: FORGED.length, names: FORGED.map((c) => c.name), modalOpen: document.getElementById('starterDeckModal').classList.contains('show') }));
    if (st.forged !== 2) {
      finding('P2', 'Даблклик «Принять» старт-колоды выдаёт 4 карточки вместо 2 (двойной acceptStarterDeck: нет re-entry guard, список чекбоксов не очищается в closeStarterDeck — app.js acceptStarterDeck/closeStarterDeck)', '2 быстрых клика по [data-action="accept-starter-deck"]; FORGED.length=' + st.forged + '; второй клик: ' + r.second + '; имена: ' + JSON.stringify(st.names));
      throw new Error('старт-колода: ' + st.forged + ' карточек (ожидалось 2), второй клик: ' + r.second);
    }
    if (st.modalOpen) throw new Error('модалка не закрылась');
  });
  await shot(pg, 'c0_starter_double');
  await step('C0.2 онбординг закрыт (если показан)', async () => {
    for (let i = 0; i < 14; i++) {
      if (await ev(() => !document.querySelector('.onboarding-overlay'))) break;
      await ev(() => { const btn = document.querySelector('.onboarding-overlay button'); if (btn) btn.click(); });
      await pg.waitForTimeout(150);
    }
    if (await pg.locator('.onboarding-overlay.show').isVisible().catch(() => false)) throw new Error('онбординг не закрылся');
  });

  // ===================== БЛОК A. Переход суток 23:59:59 → 00:00:10 =====================
  await step('A.1 фиксстура: Королевство чистое, казна 100; неделя «текущая»', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 100; p.forged = []; }));
    await ev(() => {
      lastWeekReset = getThisMondayKey();
      NDC3.reset();
      NDC3.ensure();
      var s = NDC3.getState();
      s.res.g = 100;
      renderStrongholds();
    });
  });
  await step('A.2 clock=MSK 23:59:59, lastDayReset=вчера → тик: ровно один, доход городов начислен без дублей', async () => {
    const fc = await fakeClockToMidnightEdge();
    if (!fc.fakeDay) throw new Error('фейк-клок не встал: ' + JSON.stringify(fc));
    const inc = await ev(() => {
      var s = NDC3.getState(), sum = 0;
      for (var t = 0; t < 4; t++) if (NeuroDeckC3Model.townOwned(s, t)) sum += NeuroDeckC3Model.townIncome(s, t);
      return sum;
    });
    const r = await manualTick();
    if (r.delta !== inc) throw new Error('дельта ' + r.delta + ', ожидался доход городов +' + inc);
    if (r.reset !== fc.fakeDay) throw new Error('lastDayReset=' + r.reset + ', ожидался ' + fc.fakeDay);
    if (r.c3day !== fc.fakeDay) throw new Error('c3.day=' + r.c3day + ', ожидался ' + fc.fakeDay);
  });
  await shot(pg, 'a2_morning_tick');
  await step('A.3 clock +11с = 00:00:10 следующего дня → второй суточный тик: снова ровно один доход, 3 квеста дня', async () => {
    await ev(() => { window.__fakeOffset += 11000; });
    const inc = await ev(() => {
      var s = NDC3.getState(), sum = 0;
      for (var t = 0; t < 4; t++) if (NeuroDeckC3Model.townOwned(s, t)) sum += NeuroDeckC3Model.townIncome(s, t);
      return sum;
    });
    const r = await manualTick();
    if (r.delta !== inc) throw new Error('дельта за новые сутки ' + r.delta + ' (ожидалось ' + inc + ') — двойной тик?');
    await ev(() => renderStrongholds());
    const st = await ev(() => ({ quests: dailyQuests && dailyQuests.quests ? dailyQuests.quests.length : -1, qday: dailyQuests ? dailyQuests.day : null }));
    if (st.quests !== 3) throw new Error('дейли-квесты: ' + JSON.stringify(st));
  });
  await step('A.4 повторный вызов checkDailyReset в тех же сутках = no-op (дельта 0, день не сдвинут)', async () => {
    const dayBefore = await ev(() => NDC3.getState().day);
    const r = await ev(() => { const before = ndGoldNow(); checkDailyReset(); return { delta: ndGoldNow() - before, day: NDC3.getState().day }; });
    if (r.delta !== 0) throw new Error('повторный тик в тот же день изменил казну на ' + r.delta);
    if (r.day !== dayBefore) throw new Error('c3.day сдвинулся в тот же день: ' + dayBefore + ' → ' + r.day);
    await restoreClock();
  });

  // ===================== БЛОК B. Оффлайн −7/−28/−35 =====================
  let delta28 = 0;
  await step('B.1 оффлайн −7 дней: докрутка 7 дней Королевства (7×32=224), без зависания и застрявших модалок', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 0; p.forged = []; }));
    const r = await ev(() => {
      NDC3.reset();
      NDC3.ensure();
      var s = NDC3.getState();
      s.res.g = 0;
      var d7 = getMSKDayKey(Date.now() - 7 * 86400000);
      s.day = d7;
      lastDayReset = d7;
      lastWeekReset = getMSKDayKey(Date.now() - 90 * 86400000);
      var before = ndGoldNow();
      checkDailyReset();
      return { delta: ndGoldNow() - before, c3day: NDC3.getState().day, reset: lastDayReset, today: getMSKDayKey() };
    });
    await pg.waitForTimeout(300);
    await ev(() => { HERO.lastWeeklyReport = getThisMondayKey(); closeWeeklyReportModal(); _pendingModal = null; });
    await pg.waitForTimeout(100);
    const stuck = await ev(() => [...document.querySelectorAll('.modal-overlay.show, .onboarding-overlay.show')].map((e) => e.id || e.className));
    if (stuck.length) throw new Error('модалки остались открыты после B.1: ' + JSON.stringify(stuck));
    if (r.delta !== 224) throw new Error('докручено ' + r.delta + ', ожидалось 224 (7×32)');
    if (r.reset !== r.today || r.c3day !== r.today) throw new Error('даты не довёрнуты: reset=' + r.reset + ' c3=' + r.c3day);
  });
  await step('B.2 оффлайн −28 дней: потолок MAX_CATCHUP_DAYS=28 (28×32=896)', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 0; p.forged = []; }));
    const r = await ev(() => {
      NDC3.reset();
      NDC3.ensure();
      var s = NDC3.getState();
      s.res.g = 0;
      var d28 = getMSKDayKey(Date.now() - 28 * 86400000);
      s.day = d28;
      lastDayReset = d28;
      lastWeekReset = getThisMondayKey();
      var before = ndGoldNow();
      checkDailyReset();
      return { delta: ndGoldNow() - before, c3day: NDC3.getState().day, today: getMSKDayKey() };
    });
    delta28 = r.delta;
    if (r.delta !== 896) throw new Error('−28 дней докрутило ' + r.delta + ', ожидалось 896 (28×32)');
    if (r.c3day !== r.today) throw new Error('c3.day не довёрнут: ' + r.c3day);
  });
  await step('B.3 оффлайн −35 дней: кап MAX_CATCHUP_DAYS=28 (то же 896), без спирали и зависания', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 0; p.forged = []; }));
    const t0 = Date.now();
    const r = await ev(() => {
      NDC3.reset();
      NDC3.ensure();
      var s = NDC3.getState();
      s.res.g = 0;
      var d35 = getMSKDayKey(Date.now() - 35 * 86400000);
      s.day = d35;
      lastDayReset = d35;
      lastWeekReset = getThisMondayKey();
      var before = ndGoldNow();
      checkDailyReset();
      return { delta: ndGoldNow() - before, gold: ndGoldNow(), reset: lastDayReset, c3day: NDC3.getState().day, today: getMSKDayKey() };
    });
    const ms = Date.now() - t0;
    if (ms > 5000) throw new Error('тик −35 дней занял ' + ms + 'ms — признак спирали/зависания');
    if (r.delta !== delta28) throw new Error('−35 дней докрутило ' + r.delta + ', а кап 28 = ' + delta28);
    if (r.gold < 0) throw new Error('казна ушла в минус: ' + r.gold);
    if (r.reset !== r.today || r.c3day !== r.today) throw new Error('reset не довёрнут: ' + r.reset + '/' + r.c3day);
  });
  await shot(pg, 'b3_offline30');

  // ===================== БЛОК C. Даблклики по UI =====================
  await step('C.1 фиксстура: Королевство, казна 500, карточка id1 (C, mastery 0/5)', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 500; }));
    await ev(() => {
      lastWeekReset = getThisMondayKey(); lastDayReset = getMSKDayKey();
      NDC3.reset(); NDC3.ensure(); NDC3.getState().res.g = 500;
      switchView('deck');
    });
    await pg.waitForTimeout(300);
  });
  await step('C.2 даблклик «Выполнить» карточки: XP/💰/мастерство начислены РОВНО один раз', async () => {
    const before = await ev(() => ({ gold: ndGoldNow(), xp: HERO.totalXp, mastery: findCard(1).mastery, comp: findCard(1).totalCompletions || 0, mult: _dailyPairIds[1] ? 2 : 1 })); // #29: карта дня ×2 (id-зависимо от todayKey)
    const r = await dblClick('.card-complete-btn[data-id="1"]');
    await pg.waitForTimeout(300);
    const after = await ev(() => ({ gold: ndGoldNow(), xp: HERO.totalXp, mastery: findCard(1).mastery, comp: findCard(1).totalCompletions || 0 }));
    if (after.comp !== 1 || after.mastery !== before.mastery + 1 || after.gold !== before.gold + 1 * before.mult) {
      throw new Error('двойное начисление? до ' + JSON.stringify(before) + ' после ' + JSON.stringify(after) + ', 2й клик: ' + r.second);
    }
  });
  await step('C.3 даблклик постройки зала в городе Королевства: списано ровно один раз, hall 0→1', async () => {
    await ev(() => {
      NDC3.ensure();
      var s = NDC3.getState();
      s.res = { g: 500, st: 50, kn: 50, wl: 50, in: 50 };
      delete s.towns[0].bd;
      switchView('strongholds'); renderStrongholds();
    });
    await pg.waitForTimeout(200);
    await pg.locator('[data-c3="select"][data-n="0"]').first().click({ force: true, timeout: 3000 });
    await pg.waitForTimeout(200);
    const before = await ev(() => ({ st: NDC3.getState().res.st, hall: NDC3.getState().towns[0].hall }));
    const r = await dblClick('[data-c3="hall-at"][data-town="0"]');
    await pg.waitForTimeout(300);
    const after = await ev(() => ({ st: NDC3.getState().res.st, hall: NDC3.getState().towns[0].hall, bd: NDC3.getState().towns[0].bd }));
    if (after.hall !== before.hall + 1 || after.st >= before.st || !after.bd) {
      throw new Error('постройка города: до ' + JSON.stringify(before) + ' после ' + JSON.stringify(after) + ', 2й клик: ' + r.second);
    }
  });
  await step('C.4 даблклик найма в городе Королевства: армия растёт, казна не уходит в минус', async () => {
    const before = await ev(() => {
      var s = NDC3.getState(); s.res.g = 500; s.towns[0].pool.t1 = 10; renderStrongholds();
      return { gold: ndGoldNow(), t1: s.heroes[0].army.t1 || 0, pool: s.towns[0].pool.t1 || 0 };
    });
    const r = await dblClick('[data-c3="hire"][data-t="t1"]');
    await pg.waitForTimeout(300);
    const after = await ev(() => ({ gold: ndGoldNow(), t1: NDC3.getState().heroes[0].army.t1 || 0, pool: NDC3.getState().towns[0].pool.t1 || 0 }));
    if (after.gold < 0 || after.t1 <= before.t1 || after.pool >= before.pool) {
      throw new Error('найм Королевства: до ' + JSON.stringify(before) + ' после ' + JSON.stringify(after) + ', 2й клик: ' + r.second);
    }
  });
  await step('C.5 даблклик «Нанять всех»: срабатывает чисто без перерасхода и без минуса', async () => {
    const before = await ev(() => {
      var s = NDC3.getState(); s.res.g = 500; s.towns[0].pool.t1 = 5; renderStrongholds();
      return { gold: ndGoldNow(), t1: s.heroes[0].army.t1 || 0 };
    });
    const r = await dblClick('[data-c3="hire-all"]');
    await pg.waitForTimeout(300);
    const after = await ev(() => ({ gold: ndGoldNow(), t1: NDC3.getState().heroes[0].army.t1 || 0, pool: NDC3.getState().towns[0].pool.t1 || 0 }));
    if (after.gold < 0 || after.t1 !== before.t1 + 5 || after.pool !== 0) {
      throw new Error('нанять всех: до ' + JSON.stringify(before) + ' после ' + JSON.stringify(after) + ', 2й клик: ' + r.second);
    }
  });
  await shot(pg, 'c5_kingdom_clicks');

  // ===================== БЛОК D. Стекинг модалок =====================
  await step('D.1 фиксстура: 2 карточки; edit-card открыт', async () => {
    await applyFixture(v8payload((p) => {
      p.strongholds[0].captured = true; p.hero.gold = 100;
      p.forged = [
        { id: 1, name: 'QA-модалка', rank: 'C', stat: 'str', mastery: 0, masteryThreshold: 5, streak: 0, totalCompletions: 0 },
        { id: 2, name: 'QA-вторая', rank: 'C', stat: 'agi', mastery: 0, masteryThreshold: 5, streak: 0, totalCompletions: 0 },
      ];
      p.forgedIdCounter = 3;
    }));
    await ev(() => { lastWeekReset = getThisMondayKey(); lastDayReset = getMSKDayKey(); switchView('deck'); });
    await pg.waitForTimeout(300);
    await ev(() => openEditCardDirect(1));
    const open = await ev(() => document.getElementById('editCardModal').classList.contains('show'));
    if (!open) throw new Error('editCardModal не открылся');
  });
  await step('D.2 edit-card → ранг-ап (QA-чит mastery) → вторая волна edit поверх; поверх — sync; закрытие в обратном порядке', async () => {
    const dom = await ev(() => {
      const el = document.querySelector('[data-id="1"]');
      return { first: el ? el.tagName + '|' + el.className : null, inCard: el ? !!el.closest('.card') : null, cnt: document.querySelectorAll('[data-id="1"]').length };
    });
    const res = await ev(() => {
      try {
        const c = findCard(1); c.mastery = c.masteryThreshold;
        completeCard({ target: document.body, stopPropagation() {} }, 1);
        return { ok: true };
      } catch (e) { return { ok: false, err: e.message, stack: (e.stack || '').split('\n').slice(0, 5).join(' || ') }; }
    });
    if (!res.ok) throw new Error('completeCard упал: ' + res.err + ' | DOM: ' + JSON.stringify(dom) + ' | stack: ' + res.stack);
    await pg.waitForTimeout(1900); // 300ms до rankup-оверлея + 1000ms до openEditCardAfterRankup
    const st = await ev(() => ({
      edit: document.getElementById('editCardModal') && document.getElementById('editCardModal').classList.contains('show'),
      rankOverlay: document.getElementById('rankupOverlay') && document.getElementById('rankupOverlay').classList.contains('show'),
      banner: document.getElementById('rankupBanner') && document.getElementById('rankupBanner').classList.contains('show'),
      rank: findCard(1) ? findCard(1).rank : null,
    }));
    if (!st.edit) throw new Error('вторая волна edit не открылась: ' + JSON.stringify({ st, dom }));
    if (st.rankOverlay || st.banner) throw new Error('ранг-ап оверлей не погас: ' + JSON.stringify(st));
    if (st.rank === 'C') throw new Error('ранг-ап не произошёл');
    await ev(() => openSyncModal());
    const stack = await ev(() => ({ sync: document.getElementById('syncModal').classList.contains('show'), edit: document.getElementById('editCardModal').classList.contains('show') }));
    if (!stack.sync || !stack.edit) throw new Error('стек модалок: ' + JSON.stringify(stack));
    await ev(() => { closeSyncModal(); closeEditCard(); });
    await pg.waitForTimeout(200);
    const closed = await ev(() => ({ sync: document.getElementById('syncModal').classList.contains('show'), edit: document.getElementById('editCardModal').classList.contains('show') }));
    if (closed.sync || closed.edit) throw new Error('модалки не закрылись в обратном порядке: ' + JSON.stringify(closed));
    await ev(() => { renderCards(); switchView('deck'); }); // «всё живо» (view 'dashboard' не существует — только deck/hero/inv/quests/stats/strongholds)
  });
  await shot(pg, 'd2_modals_recovered');
  await step('D.3 sync → конфирм поверх → отмена → всё живо', async () => {
    await ev(() => { switchView('strongholds'); renderStrongholds(); });
    await ev(() => openSyncModal());
    await ev(() => { window.__qaConfirmOk = false; dungeonConfirm('Тест стека', 'Подтверждение поверх syncModal').then(function(ok) { window.__qaConfirmOk = ok; }); });
    await pg.waitForSelector('#confirmOverlay.show', { timeout: 3000 });
    await pg.locator('#confirmNo').click({ force: true });
    await pg.waitForTimeout(200);
    const st = await ev(() => ({ confirm: document.getElementById('confirmOverlay').classList.contains('show'), sync: document.getElementById('syncModal').classList.contains('show'), ok: window.__qaConfirmOk }));
    if (st.confirm) throw new Error('конфирм не закрылся');
    if (!st.sync) throw new Error('sync под конфирмом потерялся');
    if (st.ok) throw new Error('отмена конфирма вернула true');
    await ev(() => { closeSyncModal(); renderStrongholds(); });
  });

  const evReport = [];

  // ===================== БЛОК F. Инъекции ввода =====================
  await step('F.1 forge: пустое имя — блокируется', async () => {
    const before = await ev(() => FORGED.length);
    await ev(() => { openForge(); document.getElementById('forgeName').value = '   '; forgeCard(); });
    const after = await ev(() => FORGED.length);
    if (after !== before) throw new Error('пустое имя (пробелы) прошло валидацию');
    await ev(() => closeForge());
  });
  await step('F.2 forge: имя 1000 символов обрезается до 40 (раунд 4: лимит длины), сейв не падает', async () => {
    await ev(() => { openForge(); document.getElementById('forgeName').value = 'Ж'.repeat(1000); forgeCard(); });
    const st = await ev(() => ({ n: FORGED.length, len: FORGED[0] ? FORGED[0].name.length : -1, saved: (localStorage.getItem('neurodeck_full_save') || '').length }));
    if (st.n < 1 || st.len !== 40) throw new Error('имя должно обрезаться до 40 символов: ' + JSON.stringify({ n: st.n, len: st.len }));
    await shot(pg, 'f2_longname');
    await ev(() => { FORGED.shift(); renderCards(); closeForge(); saveGameState(); }); // прибираем читом
  });
  await step('F.3 forge: имя только эмодзи — отклонено валидацией (P3c, волна 1), без краша', async () => {
    const before = await ev(() => FORGED.length);
    await ev(() => { openForge(); document.getElementById('forgeName').value = '🔥🩸💀⚔️🪦'; forgeCard(); });
    const st = await ev(() => ({ n: FORGED.length, name: FORGED[0] ? FORGED[0].name : null }));
    if (st.n !== before) throw new Error('эмодзи-имя не должно создавать карточку (validDisplayText), создалось: ' + JSON.stringify(st.name));
    await ev(() => { closeForge(); });
  });
  await step('F.4 задача с именем-эмодзи — отклонена валидацией (P3c, волна 1), без краша', async () => {
    const before = await ev(() => TASKS.length);
    await ev(() => { document.getElementById('taskName').value = '🌊😄👉'; createTask(); });
    const st = await ev(() => ({ n: TASKS.length, top: TASKS[0] ? TASKS[0].name : null }));
    if (st.n !== before) throw new Error('задача-эмодзи не должна создаваться (validDisplayText): ' + JSON.stringify(st.top));
  });
  await step('F.5 цель с 50 шагами — создается, рендер без краша', async () => {
    await ev(() => {
      document.getElementById('goalName').value = 'QA-цель-50';
      document.getElementById('goalDeadline').value = '';
      document.getElementById('goalSteps').value = '50';
      createGoal();
    });
    const st = await ev(() => ({ steps: GOALS[0] ? GOALS[0].steps.length : -1, name: GOALS[0] ? GOALS[0].name : null }));
    if (st.steps !== 50) throw new Error('шагов: ' + JSON.stringify(st));
    await ev(() => { renderGoals(); GOALS.shift(); saveGoals(); renderGoals(); });
  });

  // ===================== БЛОК G. Кровавая Клятва × удаление карточки =====================
  await step('G.1 фиксстура: карточка id1; Клятва назначена на неё (QA-чит = assignBloodOath-объект)', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 100; }));
    await ev(() => { lastWeekReset = getThisMondayKey(); lastDayReset = getMSKDayKey(); });
    await ev(() => {
      const c = findCard(1);
      bloodOath = { cardId: c.id, cardName: c.name, streak: 0, requiredDays: BLOOD_OATH_REQUIRED, status: 'active', assignedMonday: getThisMondayKey(), lastCompletedDay: null };
      renderCards();
    });
    const badge = await ev(() => document.querySelector('.blood-oath-badge') ? document.querySelector('.blood-oath-badge').textContent : '');
    if (!badge.includes('Клятва')) throw new Error('бейдж клятвы не отрисовался: ' + JSON.stringify(badge));
  });
  await step('G.2 удаление карточки с активной Клятвой: клятва отменяется, без краша', async () => {
    await ev(() => { switchView('deck'); });
    await pg.waitForTimeout(300);
    const diag = await ev(() => {
      const btn = document.querySelector('[data-action="delete-card"][data-id="1"]');
      if (!btn) return { btn: false };
      btn.scrollIntoView({ block: 'center' });
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const badges = [...document.querySelectorAll('.blood-oath-badge')];
      return {
        btn: true, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        hit: hit ? hit.tagName + '|' + hit.className : null, hitIsDelete: !!(hit && hit.closest && hit.closest('[data-action="delete-card"]')), cardExists: !!findCard(1), badgeCount: badges.length,
        badgeRect: badges[0] ? (function () { const b = badges[0].getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })() : null,
      };
    });
    if (diag.btn && diag.hit && !diag.hitIsDelete) { // аудит R2 L9: раньше искали 'delete-card' в className (это значение data-action) — ложный [P2]
      finding('P2', 'Бейдж Клятвы перекрывает кнопки ✎/🗑 карточки: тап по 🗑 на карточке с активной Клятвой не проходит (делегированный обработчик получает бейдж без data-action — клик умирает)', 'geometry: кнопка ' + JSON.stringify(diag.rect) + ', бейдж ' + JSON.stringify(diag.badgeRect) + ', elementFromPoint(центр кнопки) = ' + diag.hit + '; .blood-oath-badge position:absolute (css) — z над .card-corner-actions');
    }
    // Логика удаления — прямой DOM-клик той же кнопки (мимо перекрытия, тот же делегированный обработчик)
    await ev(() => { const b = document.querySelector('[data-action="delete-card"][data-id="1"]'); if (b) b.click(); });
    await pg.waitForSelector('#confirmOverlay.show', { timeout: 3000 });
    await pg.locator('#confirmYes').click({ force: true });
    await pg.waitForTimeout(500);
    const st = await ev(() => ({ oath: bloodOath, cards: FORGED.length, badge: !!document.querySelector('.blood-oath-badge'), saved: JSON.parse(localStorage.getItem('neurodeck_full_save') || '{}').forged ? JSON.parse(localStorage.getItem('neurodeck_full_save')).forged.length : -1 }));
    if (st.oath !== null) throw new Error('клятва не отменена: ' + JSON.stringify({ oath: st.oath, diag }));
    // карточек после удаления может быть 0 ИЛИ >0 — сработала защита от потери колоды (restore из cards_backup, 5 слоёв)
    if (st.cards !== 0) {
      // Клятва отменена, но карточка «воскресла» — поздний applySyncData из cloud-callback перекрыл свежий локальный стейт
      finding('P3', 'Гонка облачной синхронизации: поздний applySyncData из async-колбэка storage.js восстанавливает удалённую карточку (lost-update)', 'после удаления: FORGED.length=' + st.cards + ' (в localStorage сейв: ' + st.saved + '), bloodOath=null — колбэк принёс устаревший снапшот (места вызовов applySyncData внутри async getItem: storage.js:293/304/372/458/636/700/734)');
    }
    if (st.cards > 1) throw new Error('карточек после удаления: ' + st.cards);
  });
  await shot(pg, 'g2_oath_cancelled');

  // ===================== БЛОК H. Негатив: нулевая/отрицательная казна =====================
  await step('H.1 казна Королевства = 0: найм и постройка блокированы, пул и здания не тронуты', async () => {
    await applyFixture(v8payload((p) => { p.hero.gold = 0; }));
    await ev(() => { lastWeekReset = getThisMondayKey(); lastDayReset = getMSKDayKey(); NDC3.reset(); NDC3.ensure(); var s = NDC3.getState(); s.res.g = 0; s.towns[0].pool.t1 = 5; });
    const pre = await ev(() => { var s = NDC3.getState(); return { pool: s.towns[0].pool.t1, gold: ndGoldNow(), t1: s.heroes[0].army.t1 || 0, hall: s.towns[0].hall }; });
    await ev(() => { NDC3.act.hire(0, 't1'); NDC3.act.hallAt(0); });
    const post = await ev(() => { var s = NDC3.getState(); return { pool: s.towns[0].pool.t1, gold: ndGoldNow(), t1: s.heroes[0].army.t1 || 0, hall: s.towns[0].hall }; });
    if (post.gold !== 0) throw new Error('золото изменилось при заблокированных операциях: ' + pre.gold + ' → ' + post.gold);
    if (post.pool !== pre.pool || post.t1 !== pre.t1 || post.hall !== pre.hall) throw new Error('найм/стройка прошли без золота: ' + JSON.stringify(post));
  });
  await step('H.2 при пустой казне: выполнение карточки +1💰 и пропуск (clamp max(0,…)) — без краша', async () => {
    await ev(() => { switchView('deck'); });
    await pg.waitForTimeout(200);
    const mult = await ev(() => (_dailyPairIds[1] ? 2 : 1)); // #29: карта дня ×2 — ожидание дельты id-зависимо от todayKey
    await ev(() => { completeCard({ target: document.body, stopPropagation() {} }, 1); });
    const g1 = await ev(() => ndGoldNow());
    if (g1 !== 1 * mult) throw new Error('после выполнения карточки казна ' + g1 + ', ожидалось ' + (1 * mult));
    await ev(() => {
      FORGED.push(STATE_GUARDS.sanitizeCard({ id: 2, name: 'QA-пропуск', rank: 'C', stat: 'end', mastery: 0, masteryThreshold: 5, streak: 2 }));
      renderCards();
      failCard({ stopPropagation() {} }, 2);
    });
    const g2 = await ev(() => ({ gold: ndGoldNow(), streak: findCard(2).streak }));
    if (g2.gold < 0) throw new Error('failCard увёл казну в минус: ' + g2.gold);
    if (g2.streak !== 0) throw new Error('стрик не сброшен: ' + g2.streak);
  });
  await shot(pg, 'h2_negative_gold');

  // ===================== Итоги =====================
  console.log('\n===== QA-CHAOS ПРОГОН =====');
  if (DAY_SHIFT) console.log(`[stress] CHAOS_DAY_SHIFT=${DAY_SHIFT} (todayKey=${mskDayKey()})`);
  for (const [st, name, err] of results) console.log(`${st} ${name}${err ? '\n     -> ' + err : ''}`);
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\nИТОГО: ${results.length - fails}/${results.length} OK, провалено: ${fails}`);
  console.log('Крашей (pageerror/консоль): ' + crashes.length);
  crashes.slice(0, 10).forEach((c) => console.log('  CRASH: ' + c.slice(0, 200)));
  console.log('Зависаний (шаг >15с): ' + hangs.length);
  hangs.forEach((h) => console.log('  HANG: ' + h));
  console.log('\n--- СОБЫТИЯ ДНЯ (доказательства) ---');
  console.log(JSON.stringify(evReport, null, 1));
  console.log('\n--- НАХОДКИ ---');
  findings.forEach((f) => console.log(`[${f.sev}] ${f.title}\n   ${f.evidence}`));
  const uniq404 = [...new Set(urls404)];
  console.log('404 URL: ' + JSON.stringify(uniq404.slice(0, 15)));

  fs.writeFileSync(`${OUT}/findings.json`, JSON.stringify({ findings, evReport, crashes, hangs, results }, null, 2));
  await b.close(); srv.close();
  // Аудит 30.09 (P1): exit-код обязан учитывать FAIL шагов, а не только краши страницы —
  // иначе «зелёный» прогон маскирует проваленные проверки. SKIP-infra (exit 3 выше) не тронут.
  process.exit(crashes.length > 0 || fails > 0 || errors.length > 0 || uniq404.length > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL:', e); process.exit(2); });
