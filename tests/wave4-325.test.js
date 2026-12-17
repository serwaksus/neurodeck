'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 4 Native Bridge 3.25: App Shortcuts dispatch & notification permission status UI', async () => {
    const dispatched = [];
    const hintEl = { hidden: true };
    const sandbox = {
        console,
        Date,
        Promise,
        setTimeout,
        clearTimeout,
        localStorage: {
            _d: { nd_native_rem_v1: JSON.stringify({ enabled: true, hour: 21, min: 0 }) },
            getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
            setItem(k, v) { this._d[k] = String(v); }
        },
        document: {
            hidden: false,
            getElementById(id) { return id === 'nativeNotifPermHint' ? hintEl : null; },
            addEventListener() {}
        },
        addEventListener() {},
        __TAURI_INTERNALS__: {
            async invoke(cmd) {
                if (cmd === 'consume_launch_shortcut') return 'day_ritual';
                if (cmd === 'get_notification_status') return { granted: false, apiLevel: 34 };
                if (cmd === 'consume_widget_actions') return [];
                return {};
            }
        }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(read('js/native-bridge.js'), sandbox);
    const api = sandbox.NDNative;
    api.init({
        onShortcut(act) { dispatched.push(act); },
        getCards() { return []; },
        getHero() { return null; },
        getC3State() { return null; },
        getDayKey() { return '2026-12-17'; }
    });

    const sc = await api.consumeLaunchShortcut();
    assert.equal(sc, 'day_ritual');
    assert.ok(dispatched.includes('day_ritual'), 'onShortcut hook invoked with consumed launcher shortcut');

    const ns = await api.getNotificationStatus();
    assert.equal(ns.granted, false);
    assert.equal(ns.apiLevel, 34);
    assert.equal(hintEl.hidden, false, '#nativeNotifPermHint revealed when reminders enabled and permission denied');
});

test('Wave 4 Android 3.25 Contracts: version >= 3.25.0, dynamic shortcuts, 44dp widget buttons, Rust whitelist & app wiring', () => {
    const NDNative = require('../js/native-bridge.js');
    const tauriVer = JSON.parse(read('src-tauri/tauri.conf.json')).version;
    assert.ok(NDNative.compareSemver(tauriVer, '3.25.0') >= 0, 'tauri.conf.json version >= 3.25.0 (got ' + tauriVer + ')');
    const cargoVer = (read('src-tauri/Cargo.toml').match(/^version\s*=\s*"([^"]+)"/m) || [])[1] || '';
    assert.equal(cargoVer, tauriVer, 'Cargo.toml version matches tauri.conf.json');

    const kt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckPlugin.kt');
    assert.ok(kt.includes('ShortcutManager') && kt.includes('registerDynamicShortcuts()'), 'dynamic App Shortcuts registered');
    assert.ok(kt.includes('nd_voice_task') && kt.includes('nd_day_ritual') && kt.includes('nd_strongholds'), '3 launcher shortcuts defined');
    assert.ok(kt.includes('fun consumeLaunchShortcut') && kt.includes('fun getNotificationStatus'), 'Kotlin commands present');

    const iconXml = read('src-tauri/plugins/neurodeck-android/android/src/main/res/drawable/ic_shortcut_neurodeck.xml');
    assert.ok(iconXml.includes('#FFD4A574'), 'Dark Steel gold vector icon for launcher shortcuts present');

    const widgetXml = read('src-tauri/plugins/neurodeck-android/android/src/main/res/layout/widget_neurodeck.xml');
    assert.ok(widgetXml.includes('android:id="@+id/nd_widget_root"'), 'widget root id wired for full-widget tap');
    const minHMatches = widgetXml.match(/android:minHeight="44dp"/g) || [];
    assert.equal(minHMatches.length, 3, 'all 3 widget habit buttons upgraded to 44dp minHeight');

    const widgetKt = read('src-tauri/plugins/neurodeck-android/android/src/main/java/ru/neurodeck/plugin/NeuroDeckWidgetProvider.kt');
    assert.ok(widgetKt.includes('R.id.nd_widget_root') && widgetKt.includes('Все дела закрыты'), 'widget root click & all-done state present');

    const rustLib = read('src-tauri/src/lib.rs');
    assert.ok(rustLib.includes('fn normalize_shortcut_action') && rustLib.includes('consume_launch_shortcut') && rustLib.includes('get_notification_status'), 'Rust commands & shortcut whitelist present');

    const appSrc = read('js/app.js');
    assert.ok(appSrc.includes('onShortcut:') && appSrc.includes("act === 'voice_task'"), 'app.js handles launcher shortcuts');
    assert.ok(read('index.html').includes('id="nativeNotifPermHint"'), '#nativeNotifPermHint present in index.html');
});
