'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const StateGuards = require(path.join(ROOT, 'js/state-guards.js'));
const C3Model = require(path.join(ROOT, 'js/campaign3/c3-model.js'));
const C3Battle = require(path.join(ROOT, 'js/campaign3/c3-battle.js'));
const { createHandler } = require(path.join(ROOT, 'service/nd-ai-proxy/server.cjs'));

test('W13.1 storage.applySyncData удаляет устаревшие опциональные ключи HERO и поднимает *IdCounter без коллизий', () => {
  const storageSrc = read('js/storage.js');
  const ctx = {
    window: {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    STATE_GUARDS: StateGuards,
    HERO: { name: 'Old', level: 5, sparkWeek: { wk: '2026-12-14', byCard: { '1': 2 } }, staleExtra: 123 },
    STATS: { str: { value: 3, max: 100, attributePoints: 0 }, end: { value: 3, max: 100, attributePoints: 0 }, int: { value: 3, max: 100, attributePoints: 0 }, cha: { value: 3, max: 100, attributePoints: 0 }, wil: { value: 3, max: 100, attributePoints: 0 }, agi: { value: 3, max: 100, attributePoints: 0 } },
    FORGED: [],
    GOALS: [],
    TASKS: [],
    INVENTORY: { backpack: [], equipped: { head: null, amulet: null, chest: null, cape: null, weapon: null, shield: null, ring1: null, ring2: null, boots: null }, maxSlots: 30, loadouts: [null, null] },
    ARTIFACTS: {},
    forgedIdCounter: 100,
    uidCounter: 10,
    goalIdCounter: 1,
    taskIdCounter: 1,
    xpHistory: [],
    bloodOath: null,
    lastDayReset: null,
    lastWeekReset: null,
    hirePool: null,
    dailyQuests: null,
    season: null,
    throne: 0,
    TECHS: {},
    TECH_PTS: 0,
    TECH_IDEA: null,
    TECH_ACTIVES: {},
    dailyEvent: null,
    console, Date, Math, Number, String, Boolean, Object, Array, JSON, RegExp, Error, parseInt, isFinite, setTimeout, clearTimeout
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(storageSrc, ctx);

  // Импортируем сейв БЕЗ sparkWeek и БЕЗ *IdCounter, но с существующими id=555/44/77
  ctx.applySyncData({
    v: 14,
    hero: { name: 'Clean', level: 2, gold: 50 },
    forged: [{ id: 555, name: 'Бег', stat: 'str', rank: 'C' }],
    goals: [{ id: 44, name: 'Цель', type: 'short', stat: 'int', deadline: Date.now() + 86400000, steps: [{ text: '1', done: false }] }],
    tasks: [{ id: 77, name: 'Задача', tier: 'normal', status: 'active' }]
  }, true);

  assert.equal(ctx.HERO.sparkWeek, undefined, 'устаревший sparkWeek удалён при applySyncData');
  assert.equal(ctx.HERO.staleExtra, undefined, 'постороннее поле удалено при applySyncData');
  assert.ok(ctx.forgedIdCounter > 555, `forgedIdCounter (${ctx.forgedIdCounter}) > 555 без forgedIdCounter в импорте`);
  assert.ok(ctx.goalIdCounter > 44, `goalIdCounter (${ctx.goalIdCounter}) > 44 без goalIdCounter в импорте`);
  assert.ok(ctx.taskIdCounter > 77, `taskIdCounter (${ctx.taskIdCounter}) > 77 без taskIdCounter в импорте`);
});

test('W13.2 state-guards: sanitizeCardHistory/DailyUniqueStats сортируют перед обрезкой, dayStatCounts проверяет VALID_STATS', () => {
  // 200 дней в перемешанном порядке: старые вставлены ПОСЛЕ новых
  const rawHist = {};
  rawHist['2026-12-17'] = { 1: true };
  rawHist['2026-12-16'] = { 1: true };
  for (let i = 1; i <= 198; i++) {
    const d = new Date(Date.UTC(2025, 0, 1) + i * 86400000).toISOString().slice(0, 10);
    rawHist[d] = { 1: true };
  }
  const hero = StateGuards.sanitizeHero({
    cardHistory: rawHist,
    dayStatCounts: { str: 3, int: 2, evilKey: 99, __proto__: 5 }
  });
  assert.equal(Object.keys(hero.cardHistory).length, 180);
  assert.ok(hero.cardHistory['2026-12-17'], 'самый свежий день сохранён несмотря на порядок вставки');
  assert.ok(hero.cardHistory['2026-12-16'], 'предпоследний свежий день сохранён');
  assert.equal(hero.dayStatCounts.str, 3);
  assert.equal(hero.dayStatCounts.int, 2);
  assert.equal(hero.dayStatCounts.evilKey, undefined, 'неизвестный стат отброшен из dayStatCounts');
});

test('W13.3 E2E server.cjs PUT /v1/sync возвращает bytes и vps-sync.js сразу обновляет размер сейва в статусе', async () => {
  const handler = createHandler({ pin: '123456', nativeOpen: true });
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const store = new Map([
      ['nd_vps_sync_url', baseUrl],
      ['nd_ai_cfg_v1', JSON.stringify({ url: baseUrl, pin: '123456' })]
    ]);
    const statusEl = { textContent: '' };
    const sb = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
      },
      document: { getElementById: (id) => (id === 'vpsSyncStatus' ? statusEl : null) },
      fetch: global.fetch,
      AbortController,
      crypto: globalThis.crypto,
      TextEncoder, TextDecoder, btoa, atob,
      Date, Math, Number, String, Boolean, Object, Array, JSON, Error, Promise, parseInt, setTimeout, clearTimeout
    };
    sb.globalThis = sb;
    vm.runInNewContext(read('js/vps-sync.js'), sb);

    const pair = await sb.NDVpsSync.createPairCode();
    assert.ok(pair.syncToken.length === 64);

    const cs = sb.NDVpsSync.getCloudStorage();
    await new Promise((resolve, reject) => cs.setItem('nd_p_0', JSON.stringify({ v: 14, forged: [{ id: 1, name: 'Test' }] }), (e) => e ? reject(e) : resolve()));
    await new Promise((resolve, reject) => cs.setItem('nd_meta', JSON.stringify({ n: 1, t: Date.now(), p: 'nd_p_' }), (e) => e ? reject(e) : resolve()));

    assert.ok(/\d+(\.\d+)?\s*(Б|КБ)/.test(statusEl.textContent), `статус сразу показывает размер после PUT: ${statusEl.textContent}`);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});

test('W13.4 c3-battle: vow evo A поднимает павший полк с моралью >= 50 (не зомби-0) и distractWeaver защищён от пустого массива', () => {
  const st = C3Model.newState('2026-12-17');
  const bt = C3Battle.createBattle(st, 2, 16, null, [], { mode: 'assault' });
  bt.phase = 2;
  bt.ultEvo = 'a';
  bt.pRegs.forEach((r) => { r.hp = r.maxHp; r.routed = false; r.morale = 80; });
  bt.pRegs[0].hp = 0;
  bt.pRegs[0].routed = false;
  bt.pRegs[0].morale = 0;
  const res = C3Battle.useAbility(bt);
  assert.equal(res.ok, true);
  assert.ok(bt.pRegs[0].hp > 0, 'павший полк воскрешён');
  assert.ok(bt.pRegs[0].morale >= 50, `воскрешённый полк имеет боеспособную мораль (${bt.pRegs[0].morale}), не 0`);

  // distractWeaver при пустых pRegs не падает с TypeError
  const bt2 = C3Battle.createBattle(st, 1, 9, null, [], { mode: 'assault' });
  bt2.phase = 1;
  bt2.distractWeaver = true;
  bt2.distractMirror = true;
  bt2.pRegs.forEach((r) => { r.hp = 0; r.routed = true; });
  assert.doesNotThrow(() => C3Battle.stepPhase(bt2, 'charge', 1));
});

test('W13.5 ai-oracle clearConfig() сохраняет память DM 3.0 и c3-battle-ui честно пишет про 0 потерь в Дуэли Чести', () => {
  const store = new Map([
    ['nd_ai_cfg_v1', JSON.stringify({ url: 'https://mail.finance-uchet.ru/nd-ai', pin: '123456', enabled: true })],
    ['nd_ai_cache_v1', JSON.stringify({ advisor: { verdict: 'x' }, dm: { map: 2, act: 3, facts: [{ tag: 'a', text: 'b' }] } })]
  ]);
  const sb = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    Date, Math, Number, String, Boolean, Object, Array, JSON, RegExp, Error, Promise, parseInt, setTimeout, clearTimeout
  };
  sb.globalThis = sb;
  vm.runInNewContext(read('js/ai-oracle.js'), sb);
  sb.NDAI.clearConfig();
  const cached = JSON.parse(store.get('nd_ai_cache_v1') || 'null');
  assert.ok(cached && cached.dm && cached.dm.map === 2, 'clearConfig() сохраняет cache.dm');
  assert.equal(cached.advisor, undefined, 'clearConfig() очищает advisor-кэш');

  const bui = read('js/ui/c3-battle-ui.js');
  assert.ok(bui.includes("bt.mode === 'ghost'") && bui.includes('0 ОД и 0 потерь армии'), 'Дуэль Чести показывает честный текст выхода без ложных потерь');
});

test('W13.6 Android 3.29.0: checkAppUpdate сбрасывает устаревший 24h-кэш после апгрейда APK, onC3Ready восстанавливает Помодоро и FocusService различает Помодоро/Осаду', async () => {
  const store = new Map([
    ['nd_apk_upd_v1', JSON.stringify({ current: '3.28.0', latest: '3.29.0', hasUpdate: true, url: 'https://github.com/serwaksus/neurodeck/releases/tag/v3.29.0', checkedAt: Date.now() })]
  ]);
  const statusEl = { textContent: '' };
  let pomoSynced = 0;
  const sb = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    document: { getElementById: (id) => (id === 'nativeApkUpdateStatus' ? statusEl : null) },
    __TAURI_INTERNALS__: {
      invoke: async (cmd) => (cmd === 'get_native_info' ? { version: '3.29.0' } : null)
    },
    syncNativePomodoroTimer: () => { pomoSynced++; },
    Date, Math, Number, String, Boolean, Object, Array, JSON, Error, Promise, parseInt, setTimeout, clearTimeout
  };
  sb.globalThis = sb;
  vm.runInNewContext(read('js/native-bridge.js'), sb);

  const upd = await sb.NDNative.checkAppUpdate(false);
  assert.equal(upd.current, '3.29.0');
  assert.equal(upd.hasUpdate, false, 'после установки v3.29.0 устаревший 24h-кэш v3.28.0 сразу показывает актуальную версию');
  assert.ok(statusEl.textContent.includes('v3.29.0') && statusEl.textContent.includes('актуально'));

  sb.NDNative.init({
    getCards: () => [],
    getHero: () => ({ dayStreak: 1 }),
    getC3State: () => ({ wk: 0, own: '1' }),
    getDayKey: () => '2026-12-17'
  });
  sb.NDNative.onC3Ready();
  assert.equal(pomoSynced, 1, 'onC3Ready восстанавливает нативный Помодоро при отсутствии активной Фокус-осады');

  const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
  const verNum = (v) => { const p = String(v).split('.').map(Number); return (p[0] || 0) * 10000 + (p[1] || 0) * 100 + (p[2] || 0); };
  assert.ok(verNum(tauriVer) >= verNum('3.29.0'), 'tauri.conf.json >= 3.29.0: ' + tauriVer);
  const cargoMatch = read('src-tauri/Cargo.toml').match(/version\s*=\s*"([^"]+)"/);
  assert.ok(cargoMatch && verNum(cargoMatch[1]) >= verNum('3.29.0'), 'Cargo.toml >= 3.29.0');
  const fsKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt');
  assert.ok(fsKt.includes('isPomodoroSession()'), 'FocusService различает Помодоро и Фокус-осаду');
  assert.ok(fsKt.includes('🍅 Помодоро завершён!'), 'отдельный финал-текст для Помодоро');
  assert.ok(fsKt.includes('pct >= 20') && fsKt.includes('pct >= 60'), 'вибро-этапы синхронизированы с 20% и 60%');
  assert.ok(fsKt.includes('Locale.US') && fsKt.includes('NeuroDeckPlugin.EXTRA_SHORTCUT'), 'Locale.US и переход по тапу в нужную вкладку');
  assert.ok(read('src-tauri/src/lib.rs').includes('"deck" => "deck".to_string()'), 'Rust normalize_shortcut_action пропускает shortcut deck из Помодоро-уведомления');
});
