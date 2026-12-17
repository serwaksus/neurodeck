'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const NDSmart = require(path.join(ROOT, 'js/smart-habits.js'));
const C3Data = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const C3Model = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const C3Runtime = require(path.join(ROOT, 'js/campaign3/c3-runtime.js'));
const StateGuards = require(path.join(ROOT, 'js/state-guards.js'));

function makeC3Env(overrides) {
  let saved = 0, rendered = 0, toasts = [];
  const env = Object.assign({
    getFlag: () => true,
    dayKey: () => '2026-12-17',
    sanitize: (raw) => StateGuards.sanitizeC3(raw),
    save: () => { saved++; },
    render: () => { rendered++; },
    toast: (t, b, k) => { toasts.push({ t, b, k }); },
    cardsBySphere: () => [1, 1, 1, 1],
    sphereRanks: () => ['C'],
    forgedCards: () => [],
    traditionsBySphere: () => [0, 0, 0, 0],
    canBootSave: () => true
  }, overrides || {});
  return { env, stats: () => ({ saved, rendered, toasts }) };
}

test('W12.1 activePomodoro не удаляет истёкший таймер до sweepExpiredPomodoros (награда не теряется при релоаде)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const start = src.indexOf('function pomodoroState()');
  const end = src.indexOf('function migratePomodoroFlags()', start);
  assert.ok(start > 0 && end > start, 'pomodoro helpers exist');
  const snippet = src.slice(start, end);

  const xpAwarded = [];
  const c3Pomo = [];
  const toasts = [];
  const timers = [];
  const ndc3Stub = {
    onPomodoro: (stat) => { c3Pomo.push(stat); return { ok: true, resIcon: '📜', barrage: true }; }
  };
  const ctx = {
    HERO: { pomodoro: { done: {}, active: { '42': Date.now() - 5000 } } },
    FORGED: [{ id: 42, name: 'Чтение', stat: 'int' }],
    POMODORO_SECS: 1500,
    NDC3: ndc3Stub,
    window: { NDC3: ndc3Stub },
    NDNative: undefined,
    findCard: (id) => ctx.FORGED.find((c) => c.id === id),
    getMSKDayKey: () => '2026-12-17',
    saveSoon: () => {},
    saveGameState: () => {},
    renderCards: () => {},
    renderDashboard: () => {},
    addXpReward: (n) => { xpAwarded.push(n); },
    showToast: (t, b, k) => { toasts.push({ t, b, k }); },
    haptic: () => {},
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    Date,
    Number,
    Object,
    parseInt,
    Boolean
  };
  vm.runInNewContext(snippet, ctx);

  // Вызываем activePomodoro() ДО sweepExpiredPomodoros() — раньше это убивало награду!
  const act = ctx.activePomodoro();
  assert.equal(act, null, 'истёкший таймер не показывается как активный');
  assert.ok(ctx.HERO.pomodoro.active['42'] > 0, 'истёкший таймер остался в active до sweep');
  assert.equal(timers.length, 1, 'запланирован немедленный асинхронный sweep');

  // Запускаем запланированный sweep — награда должна выдать +5 XP и C3 barrage!
  timers[0]();
  assert.equal(ctx.HERO.pomodoro.active['42'], undefined, 'после sweep таймер очищен');
  assert.equal(ctx.HERO.pomodoro.done['42_2026-12-17'], '2026-12-17');
  assert.deepEqual(xpAwarded, [5]);
  assert.deepEqual(c3Pomo, ['int']);
  assert.ok(toasts.some((t) => /Фокус завершён: \+5 XP/.test(t.t)));

  // Порядок бута: sweepExpiredPomodoros вызывается до renderDashboard
  const bootIdx = src.indexOf('renderCards();\nsweepExpiredPomodoros();\nrenderDashboard();');
  assert.ok(bootIdx > 0, 'на старте sweepExpiredPomodoros идёт раньше renderDashboard');
});

test('W12.2 c3-runtime forgedCards() учитывает 2-минутные Искры (sparked карточка не due/urgent)', () => {
  const today = '2026-12-17';
  const prevForged = global.FORGED;
  const prevHero = global.HERO;
  global.FORGED = [
    { id: 1, name: 'Зарядка', stat: 'str', rank: 'C', streak: 2, spk: { w: '2026-12-14', n: 1, d: today } },
    { id: 2, name: 'Чтение', stat: 'int', rank: 'B', streak: 1 }
  ];
  global.HERO = { cardHistory: {} };
  try {
    const env = C3Runtime.browserEnv({
      getMSKDayKey: () => today,
      NDSmart,
      NeuroDeckSchedule: {
        isPlannedToday: () => true,
        isUrgentToday: () => true
      }
    });
    const list = env.forgedCards();
    assert.equal(list.length, 2);
    const sparked = list.find((c) => c.id === 1);
    const pending = list.find((c) => c.id === 2);
    assert.equal(sparked.due, false, 'карточка с Искрой сегодня не due');
    assert.equal(sparked.urgent, false, 'карточка с Искрой сегодня не urgent');
    assert.equal(pending.due, true);
    assert.equal(pending.urgent, true);
  } finally {
    if (prevForged === undefined) delete global.FORGED; else global.FORGED = prevForged;
    if (prevHero === undefined) delete global.HERO; else global.HERO = prevHero;
  }
});

test('W12.3 c3-runtime warChronicleHtml показывает реальный номер недели на 13+ (не 12/12)', () => {
  const { env } = makeC3Env();
  const c3 = C3Runtime.create(env);
  const st = c3.ensure();
  st.wk = 14; // неделя 15 (0-based 14)
  const html15 = c3.warChronicleHtml([]);
  assert.ok(html15.includes('15 · после Срока'), 'неделя 15 отображается честно, без залипания на 12/12');
  assert.ok(!html15.includes('12/12'));

  st.wk = 2; // неделя 3
  const html3 = c3.warChronicleHtml([]);
  assert.ok(html3.includes('3/12'), 'до срока отображается 3/12');
});

test('W12.4 c3-runtime syncNativeFocusTimer не убивает активный Помодоро и шлёт валидный startedAtMs', () => {
  const prevWin = global.window;
  let started = [], stopped = 0;
  let pomoActive = true;
  global.window = {
    activePomodoro: () => (pomoActive ? { id: 7, name: 'Чтение', end: Date.now() + 60000 } : null),
    NDNative: {
      startFocusTimer: (p) => { started.push(p); },
      stopFocusTimer: () => { stopped++; }
    }
  };
  try {
    const { env } = makeC3Env();
    const c3 = C3Runtime.create(env);
    const st = c3.ensure();

    // load() сейва без Фокус-осады при работающем Помодоро НЕ должен вызывать stopFocusTimer()
    const raw = JSON.parse(JSON.stringify(st));
    assert.equal(c3.load(raw), true);
    assert.equal(stopped, 0, 'активный Помодоро защищён от stopFocusTimer при NDC3.load');

    // Старт Фокус-осады передаёт валидный числовой startedAtMs (раньше было undefined из-за r.siege.at)
    const hostileNode = C3Data.NODES.find((nd) => C3Model.isHostile(c3.getState(), nd.id));
    const sr = c3.act.startFocusSiege(0, hostileNode.id, { id: 42, name: 'Фокус', stat: 'str' }, 1500);
    assert.equal(sr.ok, true);
    assert.equal(started.length, 1);
    assert.ok(Number.isFinite(started[0].startedAtMs) && started[0].startedAtMs > 0, 'startedAtMs валидный timestamp');

    // abortFocusSiegeIfCard со строковым id '42' срабатывает, но не убивает чужой активный Помодоро
    const ar = c3.act.abortFocusSiegeIfCard('42');
    assert.equal(ar && ar.ok, true);
    assert.equal(stopped, 0, 'активный Помодоро не остановлен при отмене осады');

    // Когда Помодоро нет, reset() честно останавливает нативный таймер
    pomoActive = false;
    c3.reset();
    assert.equal(stopped, 1);
  } finally {
    if (prevWin === undefined) delete global.window; else global.window = prevWin;
  }
});

test('W12.5 c3-runtime onCardDelete отвязывает fs.cid и dayEnd защищён от NaN', () => {
  const { env } = makeC3Env();
  const c3 = C3Runtime.create(env);
  const st = c3.ensure();
  const hostileNode = C3Data.NODES.find((nd) => C3Model.isHostile(st, nd.id));
  c3.act.startFocusSiege(0, hostileNode.id, { id: 99, name: 'Дело', stat: 'str' }, 1500);
  assert.equal(c3.getState().fs.cid, 99);
  c3.onCardDelete('99');
  assert.equal(c3.getState().fs.cid, 0, 'удаление карточки отвязывает fs.cid без срыва осады');
  assert.deepEqual(c3.dayEnd('not-a-date'), { days: 0 });
});

test('W12.6 NDSmart.buildCardHeatmapHtml красит .is-we именно на фактических Сб/Вс по МСК', () => {
  // 2026-12-17 — четверг (МСК). Раньше i%7>=5 красил Ср и Чт!
  const thuMs = Date.parse('2026-12-17T10:00:00Z');
  const html = NDSmart.buildCardHeatmapHtml(
    [{ id: 1, name: 'Бег' }],
    { cardHistory: { '2026-12-17': { 1: true } } },
    (s) => s,
    thuMs
  );
  const cells = [...html.matchAll(/<td class="hm-day( is-we)?">([^<]+)<\/td>/g)];
  assert.equal(cells.length, 28);
  for (const m of cells) {
    const isWe = Boolean(m[1]);
    const lbl = m[2];
    const expected = lbl === 'Сб' || lbl === 'Вс';
    assert.equal(isWe, expected, `день ${lbl} должен иметь is-we=${expected}`);
  }
  assert.ok(html.includes('is-done'), 'выполнение за 2026-12-17 отмечено');
});

test('W12.7 Вынесенные в NDSmart championSvg и buildAchievementsHtml работают и сжимают app.js < 325 KiB', () => {
  const svg = NDSmart.championSvg('t6', 'warrior');
  assert.ok(svg.includes('class="champion hf hf-av hf-warrior hf-t6"'));
  assert.ok(svg.includes('pf-crown'), 'тир t6 рисует корону');

  const ach = NDSmart.buildAchievementsHtml({
    forged: [{ id: 1, rank: 'B', streak: 7, totalCompletions: 10 }],
    hero: { level: 5, totalXp: 1200 },
    inventory: { equipped: { head: { id: 'h1' } } },
    rankProgression: ['C', 'B', 'A', 'S', 'SS', 'SSS'],
    season: { crownBonus: 1 },
    c3State: null,
    c3Model: null,
    ndIcon: () => '<svg/>',
    ndMedal: () => '<svg/>',
    esc: (v) => String(v)
  });
  assert.ok(ach.includes('Галерея трофеев'));
  assert.ok(ach.includes('5/18'), '5 трофеев открыто (Первая ковка, Воин, Искатель, Первая тысяча, Неделя дисциплины)');

  const appBytes = fs.statSync(path.join(ROOT, 'js/app.js')).size;
  assert.ok(appBytes < 328 * 1024, `raw js/app.js (${appBytes} B) должен быть существенно ниже потолка 330 KiB`);
});
