'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const Sched = require(path.join(ROOT, 'js/schedule.js'));
const Smart = require(path.join(ROOT, 'js/smart-habits.js'));
const nbSrc = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
const c3RtSrc = fs.readFileSync(path.join(ROOT, 'js/campaign3/c3-runtime.js'), 'utf8');

test('W41.1 schedule.js: cardHistory spark entries protect silent misses, streaks, Blood Oath & weekly targets', () => {
  const firstAt = Date.UTC(2026, 11, 1, 10, 0, 0); // 2026-12-01
  const doneMon = Date.UTC(2026, 11, 14, 10, 0, 0); // 2026-12-14 (Mon)
  // Card has NO card.spk for 2026-12-15 (e.g. overwritten in a later week or synced via cardHistory only)
  const dailyCard = { id: 201, name: 'Зарядка', stat: 'str', streak: 5, firstCompletedAt: firstAt, lastCompletedAt: doneMon };
  const hist = { '2026-12-14': { '201': true }, '2026-12-15': { '201': 'spark' } };

  assert.equal(Sched.isSilentMissOnDay(dailyCard, '2026-12-15', hist), false, 'cardHistory spark prevents silent miss');
  assert.equal(Sched.shouldBreakStreak(dailyCard, '2026-12-16', hist), false, 'cardHistory spark prevents streak break');
  assert.equal(Sched.isRequiredForOath(dailyCard, '2026-12-15', hist), false, 'cardHistory spark protects Blood Oath');

  // Weekly card (target 2): 1 full done + 1 cardHistory spark in prev week (2026-12-07..13)
  const weeklyCard = {
    id: 202, name: 'Зал', stat: 'str', streak: 3,
    schedule: { type: 'weekly', target: 2 },
    firstCompletedAt: firstAt,
    lastCompletedAt: Date.UTC(2026, 11, 2, 10, 0, 0) // older week
  };
  const wkHist = { '2026-12-08': { '2026-12-08': false }, '2026-12-09': { '202': true }, '2026-12-12': { '202': 'spark' } };
  assert.equal(Sched.isSilentMissOnDay(weeklyCard, '2026-12-13', wkHist), false, 'Weekly cardHistory spark counts toward weekly target');
  assert.equal(Sched.shouldBreakStreak(weeklyCard, '2026-12-14', wkHist), false, 'Weekly cardHistory spark protects streak across week boundary');
});

test('W41.2 smart-habits.js: buildPatternMatrix & buildChainStats strictly exclude tomorrow future MSK dates', () => {
  // 2026-12-17 15:00 MSK (12:00 UTC) -> todayDayKey = 2026-12-17; tomorrow = 2026-12-18 (within +24h!)
  const nowMs = Date.UTC(2026, 11, 17, 12, 0, 0);
  const cards = [
    { id: 1, name: 'Утро', stat: 'str', meta: 'Утро · 10м', firstCompletedAt: Date.UTC(2026, 11, 10, 8, 0, 0) },
    { id: 2, name: 'Чтение', stat: 'int', meta: 'Утро · 15м', afterCardId: 1, firstCompletedAt: Date.UTC(2026, 11, 10, 8, 0, 0) }
  ];
  const hero = {
    cardHistory: {
      '2026-12-17': { '1': true, '2': true },
      '2026-12-18': { '1': true, '2': false } // tomorrow's future date (12h ahead of nowMs)
    }
  };
  const pm = Smart.buildPatternMatrix(cards, hero, nowMs, Sched);
  assert.equal(pm.daysTracked, 1, 'buildPatternMatrix must exclude tomorrow (2026-12-18) even when < +24h');
  assert.equal(pm.overallPct, 100);

  const cs = Smart.buildChainStats(cards, hero, nowMs, Sched);
  assert.equal(cs.parentDoneDays, 1, 'buildChainStats must exclude tomorrow (2026-12-18)');
  assert.equal(cs.bothDoneDays, 1);
  assert.equal(cs.followRate, 100);
});

test('W41.3 native-bridge.js: fallback isSparkedOnDay honors cardHistory spark & checkAppUpdate fills missing c.current', async () => {
  const store = {
    nd_apk_upd_v1: JSON.stringify({ latest: '3.55.0', hasUpdate: true, url: 'https://github.com/serwaksus/neurodeck/releases', checkedAt: Date.now() })
  };
  const statusEl = { textContent: '', appendChild(node) { this.textContent += node.textContent || ''; } };
  const ctx = {
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: {
      getElementById: (id) => (id === 'nativeApkUpdateStatus' ? statusEl : null),
      createElement: () => ({ textContent: '' })
    },
    __TAURI_INTERNALS__: {
      invoke: async (cmd) => (cmd === 'get_native_info' ? { platform: 'android', version: '3.54.0' } : null)
    },
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    JSON,
    Math,
    parseInt,
    isFinite
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(nbSrc, ctx);
  const nb = ctx.NDNative;

  // Without NDSmart loaded, cardHistory spark must still mark card as done/handled in buildWidgetPayload
  const payload = nb.buildWidgetPayload(
    [{ id: 10, name: 'Бег', stat: 'str' }],
    { dayStreak: 2, cardHistory: { '2026-12-17': { '10': 'spark' } } },
    null,
    '2026-12-17',
    null,
    null
  );
  assert.equal(payload.done, 1, 'Fallback isSparkedOnDay must count cardHistory spark as done');
  assert.equal(payload.pending, 0, 'Fallback isSparkedOnDay must reduce pending to 0');
  assert.equal(payload.items[0].done, true);

  // checkAppUpdate with cached entry missing c.current must fill cur instead of vundefined
  const upd = await nb.checkAppUpdate(false);
  assert.equal(upd.current, '3.54.0');
  assert.ok(!statusEl.textContent.includes('undefined'), 'Update status must never render vundefined');
  assert.ok(statusEl.textContent.includes('v3.54.0'));
});

test('W41.4 Android Kotlin & c3-runtime contracts: positive pendingIds, rollover pending reset, FocusService clock clamp & stale notif cancel, Reminder clamp', () => {
  const pluginKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt'), 'utf8');
  const widgetKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt'), 'utf8');
  const focusKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt'), 'utf8');
  const remKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt'), 'utf8');

  assert.ok(pluginKt.includes('if (pId > 0L) pendingIds.add(pId)'), 'NeuroDeckPlugin ignores invalid/0L pendingIds');
  assert.ok(widgetKt.includes('state.put("pending", total.coerceAtLeast(0))'), 'Widget rollover unconditionally resets pending');
  assert.ok(focusKt.includes('rawStart.coerceAtMost(nowMs)'), 'FocusService clamps future startedAtMs to nowMs');
  assert.ok(focusKt.includes('cancel(NOTIF_DONE_ID)'), 'FocusService cancels stale completed notification on new session start');
  assert.ok(remKt.includes('val safeHour = hour.coerceIn(0, 23)') && remKt.includes('val safeMin = min.coerceIn(0, 59)'), 'ReminderReceiver clamps hour/min inside scheduleNext');
  assert.ok(c3RtSrc.includes("hVal === 'spark'"), 'c3-runtime forgedCards fallback checks cardHistory spark');
});

test('W41.5 Version v3.54.0 & SW pin >= 248 contracts', () => {
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const cmp = (a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
  const nbVer = (nbSrc.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
  assert.ok(cmp(cargoVer, '3.54.0') >= 0, `Cargo.toml version ${cargoVer} >= 3.54.0`);
  assert.equal(tauri.version, cargoVer, 'tauri.conf.json matches Cargo.toml');
  assert.equal(nbVer, cargoVer, 'native-bridge.js matches Cargo.toml');

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 248, `sw.js pin ${swPin} >= 248`);
  assert.equal(htmlPin, swPin, 'index.html pin matches sw.js');
});
