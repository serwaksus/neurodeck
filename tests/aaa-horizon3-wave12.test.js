'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const NDNative = require('../js/native-bridge.js');

test('AAA-12.1: Desktop Tauri real implementation in desktop.rs/lib.rs & desktop.yml workflow', () => {
  const desktopRs = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/src/desktop.rs'), 'utf8');
  const libRs = fs.readFileSync(path.join(ROOT, 'src-tauri/src/lib.rs'), 'utf8');
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/desktop.yml'), 'utf8');
  assert.ok(desktopRs.includes('Command::new("open")'), 'macOS open_external_url wired');
  assert.ok(desktopRs.includes('Command::new("xdg-open")'), 'Linux open_external_url wired');
  assert.ok(desktopRs.includes('set_title'), 'desktop focus timer updates window title');
  assert.ok(desktopRs.includes('reminders.json'), 'desktop schedule_reminders persists config');
  assert.ok(libRs.includes('window-state.json'), 'desktop window geometry persistence wired');
  assert.ok(libRs.includes('pub fn normalize_lang'), 'Rust normalize_lang present');
  assert.ok(yml.includes('macos-latest') && yml.includes('ubuntu-22.04') && yml.includes('windows-latest'), 'desktop.yml builds 3 platforms');
  assert.ok(yml.includes('cargo test --manifest-path src-tauri/Cargo.toml'), 'desktop.yml runs Rust unit tests');
});

test('AAA-12.2: Android Kotlin RU/EN localization & sphereAp widget parity', () => {
  const widgetKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt'), 'utf8');
  const remKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckReminderReceiver.kt'), 'utf8');
  const focusKt = fs.readFileSync(path.join(ROOT, 'src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckFocusService.kt'), 'utf8');
  assert.ok(widgetKt.includes('KEY_LANG') && widgetKt.includes('fun isEn(') && widgetKt.includes('sphereAp'), 'WidgetProvider supports RU/EN and sphereAp');
  assert.ok(remKt.includes('Deeds left:') && remKt.includes('⏳ +1h'), 'ReminderReceiver supports EN strings');
  assert.ok(focusKt.includes('EXTRA_LANG') && focusKt.includes('Focus Siege Breakthrough!'), 'FocusService supports EN strings');
});

test('AAA-12.3: NDNative.buildWidgetPayload emits lang & sphereAp summary', () => {
  const payload = NDNative.buildWidgetPayload(
    [{ id: 1, name: 'Run', stat: 'str' }],
    { dayStreak: 5 },
    { mp: 1, wk: 2, ap: [2, 1, 0, 3], nd: {} },
    '2026-12-19',
    () => '2026-12-19',
    null
  );
  assert.equal(payload.lang, 'ru');
  assert.equal(payload.sphereAp, '💪2 🧠1 🤝3');
});
