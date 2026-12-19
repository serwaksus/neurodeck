/* NeuroDeck telemetry (фаза 0 «Trust», 2026-09-29):
   — локальный diagnostic ring buffer: последние события + счётчики;
   — типизированные коды ошибок вместо безмолвных catch {};
   — ПРИВАТНОСТЬ: ничего не отправляется по сети. Журнал живёт в памяти и
     localStorage (neurodeck_diag_log / neurodeck_diag_counters), читается
     через NDTelemetry.dump() в консоли и выезжает вместе с бэкапом только
     по явному действию игрока. Ключи с префиксом neurodeck_ стираются
     resetAllData() автоматически.
   Схема событий и кодов ошибок: docs/operations/TELEMETRY.md. */
(function () {
    'use strict';
    var MAX_EVENTS = 200;       // ёмкость кольца: ~25 КБ JSON в localStorage
    var MAX_COUNTERS = 100;     // потолок уникальных ключей счётчиков
    var MAX_NAME_LEN = 64;      // потолок длины имени события
    var DEDUPE_MS = 2000;       // повтор того же имени < 2 c — только в счётчик, не в кольцо
    var LS_LOG_KEY = 'neurodeck_diag_log';
    var LS_COUNTER_KEY = 'neurodeck_diag_counters';

    var hasLS = false;
    try { hasLS = typeof localStorage !== 'undefined' && !!localStorage; } catch (e) { hasLS = false; }
    var hasWindow = typeof window !== 'undefined' && !!window;

    var events = [];
    var counters = Object.create(null);
    var lastByName = Object.create(null); // name → ts последнего попадания в кольцо (для дедупа)
    var dirty = false;
    var flushTimer = null;

    function lsGet(key) {
        if (!hasLS) return null;
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }
    function lsSet(key, val) {
        if (!hasLS) return;
        try { localStorage.setItem(key, val); } catch (e) {} // квота — журнал не должен ронять игру
    }

    function load() {
        try {
            var rawLog = lsGet(LS_LOG_KEY);
            if (rawLog) {
                var arr = JSON.parse(rawLog);
                if (Array.isArray(arr)) events = arr.filter(function (e) { return e && typeof e === 'object'; }).slice(-MAX_EVENTS);
            }
        } catch (e) { events = []; } // битый журнал — не блокируем старт
        try {
            var rawCnt = lsGet(LS_COUNTER_KEY);
            if (rawCnt) {
                var cnt = JSON.parse(rawCnt);
                if (cnt && typeof cnt === 'object' && !Array.isArray(cnt)) {
                    counters = Object.create(null);
                    var cntKeys = Object.keys(cnt);
                    var cntLoaded = 0;
                    for (var ci = 0; ci < cntKeys.length && cntLoaded < MAX_COUNTERS; ci++) {
                        var k = cntKeys[ci];
                        if (!k || k.length > MAX_NAME_LEN || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                        if (typeof cnt[k] === 'number' && isFinite(cnt[k])) { counters[k] = cnt[k]; cntLoaded++; }
                    }
                }
            }
        } catch (e) { counters = Object.create(null); }
    }

    // В событие попадают только плоские примитивы: защита от мусора и циклических ссылок.
    function sanitizeData(data) {
        if (data === undefined || data === null) return undefined;
        var dt = typeof data;
        if (dt === 'function' || dt === 'symbol') return undefined;
        if (dt === 'bigint') return String(data).slice(0, 60);
        if (dt !== 'object') {
            if (dt === 'number') return isFinite(data) ? data : undefined;
            return (dt === 'string') ? data.slice(0, 200) : data;
        }
        var out = {};
        var keys = Object.keys(data).slice(0, 8);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
            var v = data[k];
            if (v === undefined) continue; // undefined не создаёт поле в событии
            var vt = typeof v;
            if (vt === 'function' || vt === 'symbol') continue;
            if (vt === 'bigint') { out[k] = String(v).slice(0, 60); continue; }
            if (v === null || vt === 'boolean') out[k] = v;
            else if (vt === 'number') out[k] = isFinite(v) ? v : String(v);
            else if (vt === 'string') out[k] = v.slice(0, 200);
            else {
                try {
                    var s = JSON.stringify(v);
                    out[k] = (typeof s === 'string' ? s : String(v)).slice(0, 60);
                } catch (e2) { out[k] = String(v).slice(0, 60); }
            }
        }
        return out;
    }

    function safeHref() {
        if (!hasWindow || !window.location) return '';
        var loc = window.location;
        if (loc.origin === 'null') return '';
        if (typeof loc.origin === 'string' && loc.origin) {
            return loc.origin + (typeof loc.pathname === 'string' ? loc.pathname : '');
        }
        if (typeof loc.href === 'string' && loc.href) {
            try {
                var u = new URL(loc.href);
                return (u.origin && u.origin !== 'null') ? (u.origin + (u.pathname || '')) : '';
            } catch (e) {
                return loc.href.split('#')[0].split('?')[0];
            }
        }
        return '';
    }

    function bumpCounter(name) {
        if (counters[name] !== undefined) { counters[name] += 1; return; }
        if (Object.keys(counters).length >= MAX_COUNTERS) return;
        counters[name] = 1;
    }

    function record(name, data, isError) {
        var normName = String(name).slice(0, MAX_NAME_LEN);
        var now = Date.now();
        bumpCounter(normName);
        var isRepeat = lastByName[normName] !== undefined && (now - lastByName[normName]) < DEDUPE_MS && !isError;
        if (!isRepeat) {
            events.push({ t: now, n: normName, d: sanitizeData(data) });
            if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
            if (lastByName[normName] === undefined && Object.keys(lastByName).length >= MAX_EVENTS) {
                var lkeys = Object.keys(lastByName);
                for (var li = 0; li < lkeys.length; li++) {
                    if (now - lastByName[lkeys[li]] >= DEDUPE_MS) delete lastByName[lkeys[li]];
                }
                if (Object.keys(lastByName).length >= MAX_EVENTS) lastByName = Object.create(null);
            }
            lastByName[normName] = now;
        }
        if (isError) { flush(); return; } // ошибка → пишем немедленно, чтобы пережила крах вкладки
        if (!dirty) {
            dirty = true;
            flushTimer = setTimeout(function () { flush(); }, 3000);
        }
    }

    function flush() {
        if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
        dirty = false;
        try { lsSet(LS_LOG_KEY, JSON.stringify(events)); } catch (e) {}
        try { lsSet(LS_COUNTER_KEY, JSON.stringify(counters)); } catch (e) {}
    }

    // ---------- публичный API ----------
    var api = {
        event: function (name, data) {
            try { if (typeof name === 'string' && name) record(name, data, false); } catch (e) {}
        },
        error: function (code, message, detail) {
            try {
                if (typeof code !== 'string' || !code) return;
                var data = { code: code, message: String(message || '').slice(0, 200) };
                if (detail && typeof detail === 'object') {
                    var dkeys = Object.keys(detail).slice(0, 6);
                    for (var i = 0; i < dkeys.length; i++) {
                        var dk = dkeys[i];
                        if (dk === '__proto__' || dk === 'constructor' || dk === 'prototype' || dk === 'code' || dk === 'message') continue;
                        data[dk] = detail[dk]; // плоско: detail.src, detail.line читаются напрямую
                    }
                } else if (detail !== undefined && detail !== null) {
                    data.detail = detail;
                }
                record('error', data, true);
            } catch (e) {}
        },
        counters: function () { return Object.assign({}, counters); },
        ring: function () { return events.slice(); },
        dump: function () {
            var nav = (typeof navigator !== 'undefined' && navigator) ? navigator.userAgent : '';
            return { ts: Date.now(), ua: nav, href: safeHref(), counters: this.counters(), events: this.ring() };
        },
        clear: function () {
            if (flushTimer !== null) { clearTimeout(flushTimer); flushTimer = null; }
            dirty = false;
            events = []; counters = Object.create(null); lastByName = Object.create(null);
            lsSet(LS_LOG_KEY, JSON.stringify(events));
            lsSet(LS_COUNTER_KEY, JSON.stringify(counters));
        },
        flush: flush
    };

    // ---------- самодиагностика среды ----------
    function captureRuntimeErrors() {
        if (!hasWindow) return;
        window.addEventListener('error', function (e) {
            api.error('RUNTIME_ERROR', (e && e.message) || 'unknown', {
                src: (e && e.filename ? String(e.filename).split('/').pop() : ''),
                line: (e && e.lineno) || 0
            });
        });
        window.addEventListener('unhandledrejection', function (e) {
            var r = e && e.reason;
            api.error('UNHANDLED_REJECTION', (r && (r.message || String(r))) || 'unknown', {});
        });
        // гарантированный сброс журнала при уходе со страницы (Telegram закрывает WebView резко)
        window.addEventListener('pagehide', function () { try { flush(); } catch (e) {} });
        try {
            if (typeof document !== 'undefined' && document.addEventListener) {
                document.addEventListener('visibilitychange', function () {
                    if (document.visibilityState === 'hidden') { try { flush(); } catch (e) {} }
                });
            }
        } catch (e) {}
    }

    // ---------- запуск ----------
    load();
    try { captureRuntimeErrors(); } catch (e) {} // экзотический WebView не должен ронять сам журнал
    api.event('diag_boot', { events_restored: events.length });
    if (hasWindow) {
        if (typeof document !== 'undefined' && document.readyState === 'loading') {
            window.addEventListener('DOMContentLoaded', function () { api.event('dom_ready'); });
        } else {
            api.event('dom_ready');
        }
    }

    if (hasWindow) window.NDTelemetry = api;
    if (typeof globalThis !== 'undefined') globalThis.NDTelemetry = api;
})();
