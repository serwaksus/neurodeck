'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const S = require(path.join(ROOT, 'js/schedule.js'));

function extractFn(src, name) {
  const sig = 'function ' + name + '(';
  const start = src.indexOf(sig);
  assert.ok(start >= 0, 'function not found: ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0, end = -1;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  assert.ok(end > brace, 'unbalanced braces: ' + name);
  return src.slice(start, end + 1);
}

test('W17.1 checkBloodOathDaily защищает ежедневные карточки (без card.schedule) при Искре, Щите и в день назначения', () => {
  const runOath = (nowIso, card, oath) => {
    const now = Date.parse(nowIso);
    class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
    const failed = [];
    const code = 'const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;\n' +
      extractFn(appSrc, 'getMSKDate') + '\n' +
      extractFn(appSrc, 'getMSKDayKey') + '\n' +
      extractFn(appSrc, 'checkBloodOathDaily') +
      '\nreturn checkBloodOathDaily;';
    const fn = new Function('NeuroDeckSchedule', 'HERO', 'bloodOath', 'findCard', 'failBloodOath', 'Date', code)(
      S, { cardHistory: {} }, oath, () => card, (r) => failed.push(r), FakeDate
    );
    fn();
    return failed;
  };

  // Среда 2026-12-09 10:00 МСК, вчера = вторник 2026-12-08
  const baseOath = { cardId: 10, cardName: 'Бег', status: 'active', streak: 1, requiredDays: 5, assignedMonday: '2026-12-07', lastCompletedDay: '2026-12-07' };

  // 1) Ежедневная карточка БЕЗ card.schedule с Искрой вчера → клятва жива!
  const sparkedDaily = { id: 10, spk: { w: '2026-12-07', n: 1, d: '2026-12-08' }, lastCompletedAt: Date.parse('2026-12-07T09:00:00Z') };
  assert.deepEqual(runOath('2026-12-09T07:00:00Z', sparkedDaily, { ...baseOath }), [], 'Искра защищает ежедневную Клятву');

  // 2) Ежедневная карточка БЕЗ card.schedule со Щитом (guardDays) вчера → клятва жива!
  const guardedDaily = { id: 10, guardDays: ['2026-12-08'], lastCompletedAt: Date.parse('2026-12-07T09:00:00Z') };
  assert.deepEqual(runOath('2026-12-09T07:00:00Z', guardedDaily, { ...baseOath }), [], 'Щит стрика защищает ежедневную Клятву');

  // 3) День назначения (понедельник 2026-12-07, вчера = воскресенье < assignedMonday) → клятва жива!
  const monOath = { cardId: 10, cardName: 'Бег', status: 'active', streak: 0, requiredDays: 5, assignedMonday: '2026-12-07', lastCompletedDay: null };
  assert.deepEqual(runOath('2026-12-07T07:00:00Z', { id: 10, lastCompletedAt: null }, monOath), [], 'В понедельник назначения вчера < assignedMonday не ломает клятву');

  // 4) Ежедневная карточка без Искры/Щита/выполнения вчера → провал!
  const missedDaily = { id: 10, lastCompletedAt: Date.parse('2026-12-07T09:00:00Z') };
  assert.equal(runOath('2026-12-09T07:00:00Z', missedDaily, { ...baseOath }).length, 1, 'Реальный пропуск проваливает клятву');

  // 5) completeBloodOath перерисовывает карточки, снимая бейдж Клятвы
  const completeSrc = extractFn(appSrc, 'completeBloodOath');
  assert.ok(completeSrc.includes('renderCards();'), 'completeBloodOath должен звать renderCards()');
});

test('W17.2 Традиции и Роза сфер: ndCanCrownTradition не засчитывает skip/miss/spark, sphereBalance пропускает Традиции', () => {
  // 1) sphereBalance игнорирует card.trad
  const keys = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'];
  const cards = [
    { id: 1, stat: 'str' },
    { id: 2, stat: 'str', trad: { s: '2026-10-01' } } // Традиция — не должна ронять % сферы Тело!
  ];
  const history = {
    '2026-10-05': { 1: true },
    '2026-10-06': { 1: true },
    '2026-10-07': { 1: true },
    '2026-10-08': { 1: true }
  };
  const bal = S.sphereBalance(cards, history, keys);
  assert.equal(bal.spheres.body.cards, 1, 'Традиция не учитывается в числе активных карт сферы');
  assert.equal(bal.spheres.body.pct, 100, 'Традиция не занижает % сферы Тело');

  // 2) ndCanCrownTradition считает только true / 'done' (skip/miss/spark НЕ дают 80%)
  const now = Date.parse('2026-12-15T10:00:00Z');
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const hist = {};
  for (let i = 0; i < 28; i++) {
    const dk = S.shiftDayKey('2026-12-15', -i);
    // 10 реальных выполнений + 18 skip/miss/spark = 35% реальных (ниже 80%!)
    hist[dk] = { 5: i < 10 ? true : (i % 3 === 0 ? 'skip' : (i % 3 === 1 ? 'miss' : 'spark')) };
  }
  const code = 'const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;\n' +
    'var ND_SPHERE_OF_STAT = { str: "body", end: "body", agi: "body", int: "mind", wil: "spirit", cha: "ties" };\n' +
    extractFn(appSrc, 'getMSKDate') + '\n' +
    extractFn(appSrc, 'getMSKDayKey') + '\n' +
    extractFn(appSrc, 'getCardDaysActive') + '\n' +
    extractFn(appSrc, 'ndTraditionSphereCount') + '\n' +
    extractFn(appSrc, 'ndCanCrownTradition') +
    '\nreturn ndCanCrownTradition;';
  const canCrown = new Function('FORGED', 'HERO', 'bloodOath', 'ndSched', 'Date', code)(
    [{ id: 5, stat: 'str', rank: 'S', firstCompletedAt: now - 70 * 86400000 }],
    { cardHistory: hist },
    null,
    () => S,
    FakeDate
  );
  const card5 = { id: 5, stat: 'str', rank: 'S', firstCompletedAt: now - 70 * 86400000 };
  assert.equal(canCrown(card5, '2026-12-15'), false, 'skip/miss/spark не должны давать право на Традицию');

  // 24 реальных выполнения ('done'/true) из 28 → >= 80% → true!
  for (let i = 0; i < 24; i++) hist[S.shiftDayKey('2026-12-15', -i)] = { 5: i % 2 === 0 ? true : 'done' };
  assert.equal(canCrown(card5, '2026-12-15'), true, '24/28 реальных выполнений дают право на Традицию');

  // 3) crownTradition чистит afterCardId; deleteCard обновляет setTraditions при удалении Традиции
  const crownSrc = extractFn(appSrc, 'crownTradition');
  assert.ok(crownSrc.includes('delete card.afterCardId'), 'crownTradition чистит собственный afterCardId');
  assert.ok(crownSrc.includes('delete c.afterCardId'), 'crownTradition чистит ссылки afterCardId на других картах');
  const delSrc = extractFn(appSrc, 'deleteCard');
  assert.ok(delSrc.includes('card.trad') && delSrc.includes('setTraditions'), 'deleteCard обновляет традиции в C3');
});

test('W17.3 showWeeklyReport: честная неделя Пн–Вс без сдвига на −1 день и корректная подсветка today', () => {
  // Вторник 2026-09-15 10:00Z (13:00 МСК), понедельник недели = 2026-09-14
  const now = Date.parse('2026-09-15T10:00:00Z');
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  let renderedHtml = '';
  const fakeModal = {
    classList: { add() {} },
    querySelector: () => ({ set innerHTML(v) { renderedHtml = v; } })
  };
  const code = 'const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;\n' +
    extractFn(appSrc, 'getMSKDate') + '\n' +
    extractFn(appSrc, 'getMSKDayKey') + '\n' +
    extractFn(appSrc, 'getThisMondayKey') + '\n' +
    extractFn(appSrc, 'showWeeklyReport') +
    '\nreturn showWeeklyReport;';
  const HERO = {
    lastWeeklyReport: null,
    cardHistory: {
      '2026-09-13': { 1: true, 2: true, 3: true }, // воскресенье прошлой недели — НЕ должно попасть в Пн!
      '2026-09-14': { 1: true },                   // понедельник: 1
      '2026-09-15': { 1: true, 2: 'done', 3: 'skip' } // вторник (today): 2
    }
  };
  const FORGED = [{ id: 1, streak: 2 }, { id: 2, streak: 1 }];
  const run = new Function(
    'HERO', 'FORGED', 'GOALS', 'NeuroDeckSchedule', 'window', 'document', 'ndGoldNow', 'weeklyDeltaHtml', 'saveWeeklySnapshot', 'saveSoon', 'Date',
    code
  )(HERO, FORGED, [], S, {}, { getElementById: () => fakeModal }, () => 50, () => '', () => {}, () => {}, FakeDate);
  run();

  // 1 + 2 = 3 выполнения из 2 карт × 2 прошедших дня = 4 (а не 3+1+2=6 из 6!)
  assert.ok(renderedHtml.includes('>3<span class="dt-sub">/4</span>'), 'Пн(1)+Вт(2)=3/4, без воскресенья прошлой недели: ' + renderedHtml);
  // Ровно 5 будущих дней (Ср..Вс)
  assert.equal((renderedHtml.match(/digest-col future/g) || []).length, 5, 'Ср..Вс должны быть future (5 колонок)');
  // Подсвечена именно колонка is-today (Вт), без коллизии с карточкой .today
  assert.ok(renderedHtml.includes('<div class="digest-col is-today"><div class="digest-val">2</div>'), 'is-today должен быть на вторнике (val=2)');
});

test('W17.4 c3-runtime, c3-battle-ui, app.js (квесты, свайп, таймеры уведомлений, RU Ctrl+S) и audio/telemetry', () => {
  const c3rt = fs.readFileSync(path.join(ROOT, 'js/campaign3/c3-runtime.js'), 'utf8');
  const c3bu = fs.readFileSync(path.join(ROOT, 'js/ui/c3-battle-ui.js'), 'utf8');
  const audioSrc = fs.readFileSync(path.join(ROOT, 'js/audio.js'), 'utf8');
  const telSrc = fs.readFileSync(path.join(ROOT, 'js/telemetry.js'), 'utf8');

  assert.ok(c3rt.includes('isCardSparkedOnDay(c, today, history)'), 'forgedCards передаёт history в isCardSparkedOnDay');
  assert.ok(c3rt.includes("(D.FACTIONS[r.faction] && D.FACTIONS[r.faction].name) || 'Пороков'"), 'abortFocusSiege защищён от r.faction === -1');
  assert.ok(c3bu.includes("if (mode === 'ghost') return;"), 'battle-ui auto защищён от mode === ghost');
  assert.ok(audioSrc.includes('osc.onended'), 'audio.js освобождает AudioNode по onended');
  assert.ok(telSrc.includes('!Array.isArray(cnt)'), 'telemetry.js отбрасывает массивы в counters');

  assert.ok(extractFn(appSrc, 'completeDailyQuest').includes("ndC3Pend('onDailyQuest'"), 'completeDailyQuest буферизует onDailyQuest в __ndC3Early');
  assert.ok(extractFn(appSrc, 'bossProgressTick').includes('HERO.bosses.defeated.indexOf(b.num) < 0'), 'bossProgressTick дедуплицирует defeated');
  assert.ok(extractFn(appSrc, 'acceptStarterDeck').includes("pluralRu(added, 'карточка добавлена'"), 'acceptStarterDeck склоняет через pluralRu');
  assert.ok(extractFn(appSrc, 'scheduleNotifs').includes('clearNotifTimers()'), 'scheduleNotifs чистит предыдущие таймеры');
  assert.ok(appSrc.includes("addEventListener('touchcancel', function() { swiping = false; }"), 'свайп вкладок сбрасывается на touchcancel');
  assert.ok(appSrc.includes("e.code === 'KeyS'"), 'Ctrl+S работает на русской раскладке');
});

test('W17.5 Android Kotlin: midnight-будильник не вешается при 0 виджетах, единый stripTransientPrefix и версия v3.31.0', () => {
  const widgetKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt'), 'utf8');
  const bootKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckBootReceiver.kt'), 'utf8');
  const remKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt'), 'utf8');

  const schedStart = widgetKt.indexOf('fun scheduleMidnightRefresh(');
  const schedBlock = widgetKt.slice(schedStart, schedStart + 350);
  assert.ok(schedBlock.includes('if (ids.isEmpty())') && schedBlock.includes('cancelMidnightRefresh(context)'), 'scheduleMidnightRefresh отменяет будильник при 0 виджетах');
  assert.ok(widgetKt.includes('internal fun stripTransientPrefix('), 'stripTransientPrefix доступен reminder-ресиверу');
  assert.ok(!bootKt.includes('scheduleMidnightRefresh('), 'BootReceiver не планирует midnight-будильник в обход refreshAll');
  assert.ok(remKt.includes('NeuroDeckWidgetProvider.stripTransientPrefix(rawNm)'), 'ReminderReceiver использует общий stripTransientPrefix');

  const tauriConf = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const verNum = (v) => v.split('.').map(Number).reduce((a, x) => a * 1000 + x, 0);
  assert.ok(verNum(tauriConf.version) >= verNum('3.31.0'), 'tauri.conf.json >= 3.31.0');
  const cargoM = cargoToml.match(/^version\s*=\s*"([^"]+)"/m);
  assert.ok(cargoM && verNum(cargoM[1]) >= verNum('3.31.0'), 'Cargo.toml >= 3.31.0');
  const nbM = nbSrc.match(/var cur = liveCur \|\| '([^']+)'/);
  assert.ok(nbM && verNum(nbM[1]) >= verNum('3.31.0'), 'native-bridge.js fallback >= 3.31.0');
});
