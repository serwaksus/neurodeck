'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractFn(src, name) {
  const re = new RegExp(`function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  assert.ok(m, `function ${name} not found`);
  let i = src.indexOf('{', m.index);
  let depth = 0;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(m.index, i + 1);
    }
  }
  throw new Error(`unterminated ${name}`);
}

test('W14.1 Задачи: expireGhostTasks не превращает задачи без срока в Призраков, claimTaskChest рендерит вкладку Задач, pluralDays склоняет 0/1/2/5/21/22', () => {
  const appSrc = read('js/app.js');

  const pluralFn = new Function(
    extractFn(appSrc, 'pluralRu') + '\n' + extractFn(appSrc, 'pluralDays') + '\nreturn pluralDays;'
  )();
  assert.equal(pluralFn(0), 'дней');
  assert.equal(pluralFn(1), 'день');
  assert.equal(pluralFn(2), 'дня');
  assert.equal(pluralFn(4), 'дня');
  assert.equal(pluralFn(5), 'дней');
  assert.equal(pluralFn(11), 'дней');
  assert.equal(pluralFn(21), 'день');
  assert.equal(pluralFn(22), 'дня');

  // expireGhostTasks must NOT ghost a task with deadline: null ("без срока")
  const TASKS = [
    { id: 1, name: 'Без срока', tier: 'normal', deadline: null, status: 'active', createdAt: Date.now() - 86400000, doneAt: null, ghostSince: null },
    { id: 2, name: 'Просрочена', tier: 'normal', deadline: Date.parse('2026-12-15T16:00:00Z'), status: 'active', createdAt: Date.parse('2026-12-14T10:00:00Z'), doneAt: null, ghostSince: null }
  ];
  let goldDelta = 0, tasksRendered = 0;
  const expRun = new Function(
    'TASKS', 'TASK_TIERS', 'getMSKDayKey', 'daysBetween', 'holidayBonus', 'goldGain', 'ndGold', 'ndC3Pend', 'showToast', 'pluralRu', 'renderTasks', 'renderDashboard', 'updateHeroUI', 'saveSoon',
    extractFn(appSrc, 'expireGhostTasks') + '\nreturn { expireGhostTasks, getTasks: () => TASKS };'
  )(
    TASKS,
    { normal: { gold: 10, xp: 40, ghostDays: 3, doneGraceDays: 2 } },
    (ts) => {
      const d = new Date((ts || Date.now()) + 3 * 3600000);
      return d.toISOString().slice(0, 10);
    },
    (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000),
    () => null,
    () => {},
    (d) => { goldDelta += d; },
    () => {},
    () => {},
    (n, o, f, m) => n === 1 ? o : (n < 5 ? f : m),
    () => { tasksRendered++; },
    () => {},
    () => {},
    () => {}
  );
  expRun.expireGhostTasks('2026-12-16');
  const after = expRun.getTasks();
  assert.equal(after.find((t) => t.id === 1).status, 'active', 'задача без срока остаётся active');
  assert.equal(after.find((t) => t.id === 2).status, 'ghost', 'просроченная задача становится ghost');
  assert.equal(goldDelta, -1, 'штраф только за 1 реального призрака');
  assert.equal(tasksRendered, 1);

  const claimSrc = extractFn(appSrc, 'claimTaskChest');
  assert.ok(claimSrc.includes('renderTasks();'), 'claimTaskChest сразу обновляет список на вкладке Задач');
  assert.ok(extractFn(appSrc, 'showReturnScreen').includes('pluralDays(gapDays)'), 'showReturnScreen использует pluralDays');
});

test('W14.2 Schedule: Искра и Щит стрика защищают Клятву на крови и недельную норму в isRequiredForOath/anyRequiredOnDay', () => {
  const S = require('../js/schedule.js');
  const sparkedCard = {
    id: 10,
    stat: 'str',
    schedule: { type: 'daily' },
    spk: { w: '2026-12-14', n: 1, d: '2026-12-16' }
  };
  assert.equal(S.isRequiredForOath(sparkedCard, '2026-12-16', {}), false, 'Искра защищает Клятву на крови от уничтожения');
  assert.equal(S.isRequiredForOath(sparkedCard, '2026-12-15', {}), true, 'Другой день без Искры по-прежнему обязателен');

  const guardedCard = {
    id: 11,
    stat: 'int',
    schedule: { type: 'daily' },
    guardDays: ['2026-12-16']
  };
  assert.equal(S.isRequiredForOath(guardedCard, '2026-12-16', {}), false, 'Щит стрика (guardDays) защищает Клятву на крови');

  const weeklyCard = {
    id: 12,
    stat: 'wil',
    schedule: { type: 'weekly', target: 3 },
    spk: { w: '2026-12-14', n: 1, d: '2026-12-18' }
  };
  const hist = { '2026-12-14': { 12: true }, '2026-12-16': { 12: true } };
  // 2 real completions + 1 spark = 3/3 weekly target satisfied on Sunday 2026-12-20
  assert.equal(S.isRequiredForOath(weeklyCard, '2026-12-20', hist), false, 'weekly Клятва учитывает Искру в protectedWeekCount');
  assert.equal(S.anyRequiredOnDay([weeklyCard], '2026-12-20', hist), false, 'anyRequiredOnDay учитывает Искру в weekly норме');
});

test('W14.3 Карточки и Клятва: saveEditCard не затирает firstCompletedAt, failBloodOath/crownTradition чистят хвосты, touchcancel снимает longPress', () => {
  const appSrc = read('js/app.js');
  const editSrc = extractFn(appSrc, 'saveEditCard');
  assert.equal(editSrc.includes('card.firstCompletedAt = Date.now()'), false, 'saveEditCard не обнуляет 66-дневный стаж Традиции и не запускает молчаливый пропуск на новой карте');

  const failOathSrc = extractFn(appSrc, 'failBloodOath');
  assert.ok(failOathSrc.includes('delete c.afterCardId'), 'failBloodOath чистит висячие ссылки afterCardId');
  assert.ok(failOathSrc.includes('HERO.pomodoro.active[cardId]') && failOathSrc.includes('syncNativePomodoroTimer()'), 'failBloodOath останавливает Помодоро уничтоженной карты');
  assert.ok(failOathSrc.includes("ndC3Pend('onCardDelete', cardId)"), 'failBloodOath уведомляет Королевство об удалении карты');

  const crownSrc = extractFn(appSrc, 'crownTradition');
  assert.ok(crownSrc.includes('HERO.pomodoro.active[id]') && crownSrc.includes('syncNativePomodoroTimer()'), 'crownTradition снимает Помодоро у карты-Традиции');

  const cardSrc = extractFn(appSrc, 'renderOneCard');
  assert.ok(cardSrc.includes("el.addEventListener('touchcancel'"), 'renderOneCard сбрасывает longPressTimer по touchcancel');

  assert.ok(extractFn(appSrc, 'deleteGoal').includes('_goalCompleteTimers[id]'), 'deleteGoal снимает отложенный таймер завершения цели');
  assert.ok(extractFn(appSrc, 'checkGoalDeadlines').includes('_goalCompleteTimers[goal.id]'), 'checkGoalDeadlines снимает отложенный таймер просроченной цели');
});

test('W14.4 Буфер __ndC3Early: c3-runtime проигрывает onPomodoro, onCombo, onGoalComplete, onBloodOathComplete и onDailyQuest при поздней загрузке C3', () => {
  const D = require('../js/campaign3/c3-data.js');
  const M = require('../js/campaign3/c3-model.js');
  const R = require('../js/campaign3/c3-runtime.js');

  const saved = [];
  const early = [
    ['onPomodoro', 'str'],
    ['onCombo', 'blades'],
    ['onGoalComplete', { stat: 'int', type: 'medium' }],
    ['onBloodOathComplete', 'wil'],
    ['onDailyQuest', 2]
  ];
  let earlyTaken = false;
  const baseState = M.newState('2026-12-17');
  const env = {
    getFlag: () => true,
    dayKey: () => '2026-12-17',
    takeStash: () => null,
    sanitize: (x) => x,
    takeEarly: () => { if (earlyTaken) return null; earlyTaken = true; return early; },
    save: () => { saved.push(1); },
    render: () => {},
    toast: () => {},
    notify: () => {},
    signal: () => {},
    quest: () => {}
  };
  const rt = R.create(env);
  rt.load(baseState);
  rt.boot();
  const s = rt.getState();
  // onPomodoro('str') -> +1 st, +1 pb; onCombo('blades') -> +2 st, +1 mpw;
  // onGoalComplete({stat:'int',type:'medium'}) -> +kn; onBloodOathComplete('wil') -> +wl
  assert.ok(s.res.st >= 3, 'сталь начислена из onPomodoro (+1) и onCombo blades (+2): ' + s.res.st);
  assert.ok(s.res.kn >= 1, 'знания начислены из onGoalComplete({stat:int,type:medium})');
  assert.ok(s.res.wl >= 1, 'воля начислена из onBloodOathComplete(wil)');
  assert.ok((s.pb || 0) >= 1, 'пристрелочный залп Помодоро сохранён после раннего sweep при старте');
  assert.ok(saved.length > 0, 'ранний replay сохраняет обновлённое состояние C3');

  const appSrc = read('js/app.js');
  assert.ok(extractFn(appSrc, 'sweepExpiredPomodoros').includes("ndC3Pend('onPomodoro', card.stat)"), 'sweepExpiredPomodoros буферизует onPomodoro до загрузки C3');
  assert.ok(extractFn(appSrc, 'sweepExpiredPomodoros').includes('renderCards();'), 'sweepExpiredPomodoros перерисовывает колоду при завершении таймера');
  assert.ok(extractFn(appSrc, 'comboApplyEffect').includes("ndC3Pend('onCombo', c.id)"), 'comboApplyEffect буферизует onCombo до загрузки C3');
  assert.ok(appSrc.includes('renderTasks(); renderDashboard(); syncNativePomodoroTimer();'), 'nd:state-applied синхронизирует нативный Помодоро');
});

test('W14.5 c3-model: пленный герой не может совершать полевые/городские/цитадельные действия, а dayEnd очищает пустой s.lib', () => {
  const D = require('../js/campaign3/c3-data.js');
  const M = require('../js/campaign3/c3-model.js');
  const s = M.newState('2026-12-17');
  s.res = { g: 500, st: 20, kn: 20, wl: 20, in: 20 };
  s.ap = [4, 4, 4, 4];
  s.heroes[1].lvl = 4;
  s.heroes[1].army = { t1: 10, t3: 5, t5: 2 };
  s.wn = [null, { id: 'concuss', d: 2, need: 2 }, null, null];
  s.sup = [3, 1, 3, 3];
  s.eq = [[null, null], ['scep', null], [null, null], [null, null]];
  s.cap = { h: 1, n: D.TOWNS[1], rt: [D.TOWNS[1], 12, 15], st: 0, left: 3, to: 0 };
  s.heroes[1].node = D.TOWNS[1];
  s.mc = { n: D.TOWNS[1], i: 0 };

  assert.equal(M.drillArmy(s, 1).reason, 'captive');
  assert.equal(M.hireMerc(s, 1).reason, 'captive');
  assert.equal(M.resupplyHero(s, 1).reason, 'captive');
  assert.equal(M.transferGarrison(s, 1, 1, 'toTown', 't3', 2).reason, 'captive');
  assert.equal(M.canCraftSupply(s, 1, 'aegis').reason, 'captive');
  assert.equal(M.healWound(s, 1).reason, 'captive');
  assert.equal(M.unequipFieldRelic(s, 1, 0).reason, 'captive');

  // Obelisk on captive hero
  const obNode = D.NODES.find((n) => n.type === 'obelisk');
  s.heroes[1].node = obNode.id;
  assert.equal(M.obeliskActivate(s, 1).reason, 'captive');
  assert.equal(M.obeliskClaim(s, 1).reason, 'captive');

  // Citadel prep excludes captive hero from ring and blocks seal/blast
  for (let f = 0; f < 4; f++) {
    s.fac[f].dead = 1;
    const bId = D.FACTIONS[f].bastion;
    s.own = s.own.slice(0, bId) + '1' + s.own.slice(bId + 1);
  }
  s.heroes[0].node = 7;
  s.heroes[1].node = 15; // captive hero on approach node
  const cp = M.citadelPrepInfo(s);
  assert.equal(cp.ringSectors, 1, 'пленный герой не засчитывается в кольцо осады Цитадели');
  assert.equal(M.sealCitadelApproach(s, 1).reason, 'captive');
  assert.equal(M.citadelBlast(s, 1).reason, 'captive');

  // Free hero 0 transfers all t5 to town -> unitXp cleared
  s.heroes[0].node = D.TOWNS[0];
  s.heroes[0].army = { t1: 5, t5: 2 };
  M.grantUnitXp(s, 0, 10);
  assert.ok(M.unitXp(s, 0, 't5') > 0);
  const tg = M.transferGarrison(s, 0, 0, 'toTown', 't5', 2);
  assert.equal(tg.ok, true);
  assert.equal(M.unitXp(s, 0, 't5'), 0, 'опустевший стек t5 сбрасывает ветеранский XP');

  // tickRaidAndSiege skips captive hero raid & drops siege by captive hero
  s.st = ['normal', 'raid', 'normal', 'normal'];
  s.bs = { '15': { h: 1, d: 1, ram: 0 } };
  const goldBefore = s.res.g;
  M.dayEnd(s, '2026-12-18', {});
  assert.equal(s.bs, undefined, 'осада пленного героя снимается в dayEnd');
  assert.ok(s.res.g >= goldBefore, 'dayEnd завершён без сбоя для пленного рейдера');
});

test('W14.6 Telegram-бот и Android WidgetProvider: mskParts 00:xx без hour=24, chats.json 0600, onDisabled и очистка вложенных префиксов', () => {
  const prevTok = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = 'test-token';
  try {
    delete require.cache[require.resolve('../bot/polling.js')];
    const bot = require('../bot/polling.js');
    // 2026-12-16T21:05:00Z === 2026-12-17 00:05 MSK
    const midnightMsk = bot.mskParts(Date.parse('2026-12-16T21:05:00Z'));
    assert.equal(midnightMsk.hour, 0, 'в полночь МСК hour строго 0, никогда не 24');
    assert.equal(midnightMsk.minute, 5);
  } finally {
    if (prevTok === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prevTok;
  }
  const botSrc = read('bot/polling.js');
  assert.ok(botSrc.includes('mode: 0o600'), 'saveChats пишет chats.json с правами 0600');

  const widgetKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt');
  assert.ok(widgetKt.includes('override fun onDisabled') && widgetKt.includes('cancelMidnightRefresh(context)'), 'WidgetProvider отменяет ночной Alarm при удалении последнего виджета');
  assert.ok(widgetKt.includes('while (cur.startsWith("✕ ") || cur.startsWith("⛓ "))'), 'stripTransientPrefix снимает вложенные префиксы');
});
