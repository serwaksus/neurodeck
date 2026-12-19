// NeuroDeck Native Bridge (3.23): Tauri 2.0 Android bridge (widget sync, 1-tap completions, reminders, haptics, Back button).
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDNative = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var REM_KEY = 'nd_native_rem_v1';
    var TZ_KEY = 'neurodeck_tz_cfg';
    var STAT_ICONS = { str: '⚔', end: '🛡', agi: '⚡', int: '🧠', wil: '🧘', cha: '💬' };
    var syncTimer = null;
    var lastBackAt = 0;
    var hooks = null;
    var listenersBound = false;
    var resumeInFlight = null;
    var nativePlatform = null;
    var platformDetectPromise = null;

    function isTauri() {
        try {
            return Boolean(root && root.__TAURI_INTERNALS__ && typeof root.__TAURI_INTERNALS__.invoke === 'function');
        } catch (e) { return false; }
    }

    function isAndroid() {
        if (!isTauri()) return false;
        if (nativePlatform !== null) return nativePlatform === 'android';
        try {
            var ua = root && root.navigator && typeof root.navigator.userAgent === 'string' ? root.navigator.userAgent : '';
            if (ua && !/Android/i.test(ua)) return false;
        } catch (e) {}
        return true;
    }

    function invoke(cmd, args) {
        if (!isTauri()) return Promise.resolve(null);
        try {
            return Promise.resolve(root.__TAURI_INTERNALS__.invoke(cmd, args || {}));
        } catch (e) {
            return Promise.resolve(null);
        }
    }

    function detectPlatform() {
        if (!isTauri()) return Promise.resolve(null);
        if (nativePlatform !== null) return Promise.resolve(nativePlatform);
        if (platformDetectPromise) return platformDetectPromise;
        platformDetectPromise = invoke('get_native_info').then(function(info) {
            if (info && typeof info.platform === 'string' && info.platform) {
                var prev = nativePlatform;
                nativePlatform = info.platform;
                if (prev !== nativePlatform) renderReminderSection();
            }
            return nativePlatform;
        }).catch(function() {
            return nativePlatform;
        });
        return platformDetectPromise;
    }

    function trunc(s, max) {
        var str = String(s || '').replace(/[\r\n\t]+/g, ' ').trim();
        var chars = Array.from(str);
        return chars.length > max ? (chars.slice(0, Math.max(0, max - 1)).join('') + '…') : str;
    }

    function safeHttpsUrl(raw) {
        var s = String(raw || '').trim();
        return /^https:\/\/[^\s]+$/i.test(s) ? s : '';
    }

    function getTzConfig() {
        var mode = 'msk';
        var rolloverHour = 0;
        try {
            var raw = root && root.localStorage ? root.localStorage.getItem(TZ_KEY) : null;
            if (raw) {
                var cfg = JSON.parse(raw);
                if (cfg && typeof cfg === 'object') {
                    if (cfg.mode === 'local') mode = 'local';
                    rolloverHour = parseClampInt(cfg.rolloverHour, 0, 5, 0);
                }
            }
        } catch (e) {}
        var tzOffsetMin = 180;
        if (mode === 'local') {
            try {
                var off = -new Date().getTimezoneOffset();
                if (isFinite(off)) tzOffsetMin = Math.max(-720, Math.min(840, Math.round(off)));
            } catch (e2) {}
        }
        return { tzMode: mode, tzOffsetMin: tzOffsetMin, rolloverHour: rolloverHour };
    }

    function countCapturedLairs(c3State) {
        if (!c3State || typeof c3State !== 'object') return 0;
        if (typeof c3State.own === 'string') {
            if (root && root.NeuroDeckC3Model && typeof root.NeuroDeckC3Model.lairsLeft === 'function') {
                return Math.max(0, Math.min(5, 5 - root.NeuroDeckC3Model.lairsLeft(c3State)));
            }
            var idx = [7, 15, 23, 31, 32], cnt = 0;
            for (var li = 0; li < idx.length; li++) if (c3State.own.charAt(idx[li]) === '1') cnt++;
            return cnt;
        }
        return Array.isArray(c3State.nodes) ? c3State.nodes.filter(function(n) { return n && n.t === 'lair' && n.o === 0; }).length : 0;
    }

    function isSparkedOnDay(card, dayKey, hist) {
        if (!card || !dayKey) return false;
        if (root && root.NDSmart && typeof root.NDSmart.isCardSparkedOnDay === 'function') {
            return root.NDSmart.isCardSparkedOnDay(card, dayKey, hist);
        }
        if (card.spk && (card.spk.d === dayKey || (card.spk.n === 2 && card.spk.p === dayKey))) return true;
        if (hist && typeof hist === 'object' && hist[dayKey] && typeof hist[dayKey] === 'object' && card.id != null) {
            if (hist[dayKey][card.id] === 'spark') return true;
        }
        return false;
    }

    function isDoneOnDay(card, dayKey, getDayKeyFn, hist, sched) {
        if (!card || !dayKey) return false;
        if (card.lastCompletedAt && typeof getDayKeyFn === 'function' && getDayKeyFn(card.lastCompletedAt) === dayKey) return true;
        if (sched && typeof sched.isDoneOnDay === 'function' && sched.isDoneOnDay(card, dayKey, hist)) return true;
        if (hist && typeof hist === 'object' && hist[dayKey] && typeof hist[dayKey] === 'object' && card.id != null) {
            var hv = hist[dayKey][card.id];
            if (hv === true || hv === 1 || hv === 'done') return true;
        }
        return false;
    }

    function buildWidgetPayload(cards, hero, c3State, dayKey, getDayKeyFn, sched) {
        var list = Array.isArray(cards) ? cards : [];
        var plannedCards = [];
        var doneCount = 0;
        var doneIds = Object.create(null);
        var hist = (hero && hero.cardHistory) || null;
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || c.trad) continue;
            var isDoneFull = isDoneOnDay(c, dayKey, getDayKeyFn, hist, sched);
            if (isDoneFull && c.id != null) doneIds[String(c.id)] = true;
            if (sched && typeof sched.isPlannedToday === 'function' && !sched.isPlannedToday(c, dayKey, hist)) continue;
            plannedCards.push(c);
        }
        var ordered = (root && root.NDSmart && typeof root.NDSmart.sortCardsForNow === 'function')
            ? root.NDSmart.sortCardsForNow(plannedCards, null, dayKey, getDayKeyFn, list, hist)
            : plannedCards.slice();
        var planned = [];
        var pendingCount = 0;
        for (var j = 0; j < ordered.length; j++) {
            var oc = ordered[j];
            var doneFull = isDoneOnDay(oc, dayKey, getDayKeyFn, hist, sched);
            var sparked = isSparkedOnDay(oc, dayKey, hist);
            var failed = Boolean(dayKey && oc.lastFailDay === dayKey);
            var handled = doneFull || sparked || failed;
            if (doneFull || sparked) doneCount++;
            if (!handled) pendingCount++;
            var chainReady = !handled && oc.afterCardId != null && Boolean(doneIds[String(oc.afterCardId)]);
            var prefix = chainReady ? '⛓ ' : (failed && !doneFull && !sparked ? '✕ ' : '');
            planned.push({
                id: Number(oc.id) || 0,
                name: trunc(prefix + String(oc.name || ''), 34),
                icon: STAT_ICONS[oc.stat] || '⚔',
                done: handled,
                _prio: !handled ? 0 : ((doneFull || sparked) ? 1 : 2)
            });
        }
        planned.sort(function(a, b) { return a._prio - b._prio; });
        var itemsOut = planned.slice(0, 3).map(function(it) {
            return { id: it.id, name: it.name, icon: it.icon, done: it.done };
        });
        var kingdom = '';
        if (c3State && typeof c3State === 'object') {
            var mp = Math.max(1, Math.floor(Number(c3State.mp) || 1));
            var wk = (Number(c3State.wk) || 0) + 1;
            var lairs = countCapturedLairs(c3State);
            var wkPart = mp >= 2
                ? ('К' + mp + ' · Нед. ' + wk)
                : (wk <= 12 ? ('Нед. ' + wk + '/12') : ('Нед. ' + wk));
            kingdom = wkPart + ' · Логова ' + lairs + '/5';
        }
        var sphereAp = '';
        if (c3State && Array.isArray(c3State.ap)) {
            var spIcons = ['💪', '🧠', '🕯', '🤝'];
            var parts = [];
            for (var si = 0; si < 4; si++) {
                var v = Math.max(0, Math.floor(Number(c3State.ap[si]) || 0));
                if (v > 0) parts.push(spIcons[si] + v);
            }
            sphereAp = parts.join(' ');
        }
        var curLang = (root && root.NDI18n && typeof root.NDI18n.isEn === 'function' && root.NDI18n.isEn()) ? 'en' : 'ru';
        var tz = getTzConfig();
        return {
            day: String(dayKey || ''),
            streak: Number(hero && hero.dayStreak) || 0,
            done: doneCount,
            total: planned.length,
            pending: pendingCount,
            kingdom: kingdom,
            items: itemsOut,
            tzMode: tz.tzMode,
            tzOffsetMin: tz.tzOffsetMin,
            rolloverHour: tz.rolloverHour,
            lang: curLang,
            sphereAp: sphereAp || undefined
        };
    }

    function syncWidgetNow() {
        if (!isAndroid() || !hooks) return Promise.resolve(null);
        var payload = buildWidgetPayload(
            hooks.getCards ? hooks.getCards() : [],
            hooks.getHero ? hooks.getHero() : null,
            hooks.getC3State ? hooks.getC3State() : null,
            hooks.getDayKey ? hooks.getDayKey() : '',
            hooks.getDayKey,
            hooks.getSched ? hooks.getSched() : null
        );
        return invoke('sync_widget_state', { payload: payload }).catch(function() { return null; });
    }

    function syncWidget() {
        if (!isAndroid()) return;
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = setTimeout(function() {
            syncTimer = null;
            syncWidgetNow();
            syncReminders();
        }, 300);
    }

    function onC3Ready() {
        if (!isAndroid() || !hooks) return;
        syncWidgetNow();
        syncReminders();
        var c3s = hooks.getC3State ? hooks.getC3State() : null;
        if (c3s && c3s.fs && Number(c3s.fs.end) > Date.now() && Number(c3s.fs.dur) > 0) {
            var targetName = 'Оплот Порока';
            try {
                var nodes = root && root.NeuroDeckC3Data && root.NeuroDeckC3Data.NODES;
                if (nodes && nodes[c3s.fs.n] && nodes[c3s.fs.n].name) targetName = nodes[c3s.fs.n].name;
            } catch (e) {}
            startFocusTimer({
                label: c3s.fs.cname || 'Фокус-осада',
                target: targetName,
                durationSecs: Number(c3s.fs.dur),
                startedAtMs: Number(c3s.fs.at) || (Number(c3s.fs.end) - Number(c3s.fs.dur) * 1000)
            });
        } else if (root && typeof root.syncNativePomodoroTimer === 'function') {
            root.syncNativePomodoroTimer();
        }
    }

    function consumeWidgetActions() {
        if (!isAndroid() || !hooks || typeof hooks.completeCard !== 'function') return Promise.resolve(0);
        var today = hooks.getDayKey ? hooks.getDayKey() : '';
        return invoke('consume_widget_actions').then(function(actions) {
            if (!Array.isArray(actions) || actions.length === 0) return 0;
            var applied = 0;
            var cards = hooks.getCards ? hooks.getCards() : [];
            actions.forEach(function(act) {
                if (!act || (act.day && today && act.day !== today)) return;
                var id = Number(act.id);
                var card = cards.find(function(c) { return c && c.id === id; });
                if (!card || card.trad) return;
                var histC = hooks.getHero ? (hooks.getHero() && hooks.getHero().cardHistory) : null;
                var schedC = hooks.getSched ? hooks.getSched() : null;
                var already = isDoneOnDay(card, today, hooks.getDayKey, histC, schedC) ||
                    isSparkedOnDay(card, today, histC) ||
                    Boolean(today && card.lastFailDay === today);
                if (already) return;
                try {
                    hooks.completeCard(id);
                    applied++;
                } catch (err) {
                    if (typeof console !== 'undefined' && console.warn) console.warn('[native-bridge] completeCard failed:', err);
                }
            });
            if (applied > 0 && hooks.toast) {
                hooks.toast('✓ Засчитано с виджета', 'Выполнено дел: ' + applied, 'save');
            }
            return applied;
        }).catch(function(err) {
            if (typeof console !== 'undefined' && console.warn) console.warn('[native-bridge] consumeWidgetActions:', err);
            return 0;
        });
    }

    function parseClampInt(val, min, max, fallback) {
        var n = parseInt(val, 10);
        return isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }

    function getReminderConfig() {
        var def = { enabled: true, hour: 21, min: 0 };
        try {
            var raw = root && root.localStorage ? root.localStorage.getItem(REM_KEY) : null;
            if (!raw) return def;
            var p = JSON.parse(raw);
            if (!p || typeof p !== 'object') return def;
            return {
                enabled: p.enabled !== false,
                hour: parseClampInt(p.hour, 0, 23, 21),
                min: parseClampInt(p.min, 0, 59, 0)
            };
        } catch (e) { return def; }
    }

    function saveReminderConfig(cfg) {
        var clean = {
            enabled: Boolean(cfg && cfg.enabled),
            hour: parseClampInt(cfg && cfg.hour, 0, 23, 21),
            min: parseClampInt(cfg && cfg.min, 0, 59, 0)
        };
        try { if (root && root.localStorage) root.localStorage.setItem(REM_KEY, JSON.stringify(clean)); } catch (e) {}
        return clean;
    }

    function syncReminders(cfgOverride) {
        if (!isTauri()) return Promise.resolve(null);
        var cfg = cfgOverride ? saveReminderConfig(cfgOverride) : getReminderConfig();
        var payload = hooks ? buildWidgetPayload(
            hooks.getCards ? hooks.getCards() : [],
            hooks.getHero ? hooks.getHero() : null,
            hooks.getC3State ? hooks.getC3State() : null,
            hooks.getDayKey ? hooks.getDayKey() : '',
            hooks.getDayKey,
            hooks.getSched ? hooks.getSched() : null
        ) : { done: 0, total: 0, kingdom: '', lang: 'ru' };
        var left = typeof payload.pending === 'number' ? payload.pending : Math.max(0, payload.total - payload.done);
        var en = payload.lang === 'en';
        var title = left > 0
            ? (en ? ('⚔ NeuroDeck · Deeds left: ' + left) : ('⚔ NeuroDeck · Осталось дел: ' + left))
            : (en ? '⚔ NeuroDeck · Kingdom awaits' : '⚔ NeuroDeck · Королевство ждёт');
        var body = payload.kingdom
            ? (payload.kingdom + (en ? ' · Complete today\'s deeds' : ' · Отметь привычки дня'))
            : (en ? 'Complete today\'s deeds to empower the Kingdom' : 'Отметь привычки дня, чтобы усилить Королевство');
        var tz = getTzConfig();
        var resP = invoke('schedule_reminders', {
            config: {
                enabled: cfg.enabled,
                hour: cfg.hour,
                min: cfg.min,
                title: title,
                body: body,
                tzMode: tz.tzMode,
                tzOffsetMin: tz.tzOffsetMin,
                rolloverHour: tz.rolloverHour,
                requestPermission: Boolean(cfgOverride),
                lang: payload.lang || 'ru'
            }
        }).catch(function() { return null; });
        if (cfgOverride) {
            resP.then(function() { getNotificationStatus(); });
        }
        return resP;
    }

    function haptic(kind) {
        if (!isAndroid()) return false;
        invoke('trigger_haptic', { kind: String(kind || 'light') }).catch(function() {});
        return true;
    }

    function clickCloseOrBackdrop(el, sel) {
        if (!el) return false;
        var btn = sel ? el.querySelector(sel) : null;
        if (btn) { btn.click(); return true; }
        el.click();
        return true;
    }

    function handleBack() {
        if (typeof document === 'undefined') return false;
        var confirmEl = document.getElementById('confirmOverlay');
        if (confirmEl && confirmEl.classList.contains('show')) {
            var cancelBtn = confirmEl.querySelector('#confirmNo, [data-action="confirm-cancel"], .modal-close');
            if (cancelBtn) cancelBtn.click();
            else confirmEl.classList.remove('show');
            return true;
        }
        var promptEl = document.getElementById('c3PromptSheet');
        if (promptEl) return clickCloseOrBackdrop(promptEl, '[data-pr="cancel"]');
        var twEl = document.getElementById('c3TwBattle');
        if (twEl) return clickCloseOrBackdrop(twEl, '[data-tw="x"], [data-tw="close"]');
        var batEl = document.getElementById('c3Battle');
        if (batEl) return clickCloseOrBackdrop(batEl, '[data-c3="battle-close"]');
        var fsEl = document.getElementById('c3FocusSiege');
        if (fsEl) return clickCloseOrBackdrop(fsEl, '[data-c3="fs-close"]');
        var dos = document.getElementById('c3Dossier');
        if (dos) return clickCloseOrBackdrop(dos, '[data-dos="close"]');
        var townEl = document.getElementById('c3Town');
        if (townEl) return clickCloseOrBackdrop(townEl, '[data-c3="town-close"]');
        var chronEl = document.getElementById('c3Chronicle');
        if (chronEl) return clickCloseOrBackdrop(chronEl, '[data-c3="chron-close"]');
        var aiModal = document.querySelector('.ndai-modal.is-open');
        if (aiModal) return clickCloseOrBackdrop(aiModal, '[data-ndai="forge-close"], [data-evo="close"], .ndai-close');
        var openModals = document.querySelectorAll('.modal-overlay.show');
        var openModal = openModals.length ? openModals[openModals.length - 1] : null;
        if (openModal) {
            var closeBtn = openModal.querySelector('.modal-close');
            if (closeBtn) closeBtn.click();
            else openModal.classList.remove('show');
            return true;
        }
        var view = document.body && document.body.dataset ? document.body.dataset.view : 'deck';
        if (view && view !== 'deck' && hooks && typeof hooks.switchView === 'function') {
            hooks.switchView('deck');
            return true;
        }
        var now = Date.now();
        if (now - lastBackAt < 2000) {
            invoke('exit_app');
            return true;
        }
        lastBackAt = now;
        if (hooks && hooks.toast) hooks.toast('Нажми «Назад» ещё раз для выхода', '', 'save');
        return true;
    }

    function startFocusTimer(cfg) {
        if (!isTauri() || !cfg) return Promise.resolve(null);
        var curLang = (root && root.NDI18n && typeof root.NDI18n.isEn === 'function' && root.NDI18n.isEn()) ? 'en' : 'ru';
        return invoke('start_focus_timer', {
            config: {
                label: trunc(cfg.label || (curLang === 'en' ? 'Focus Siege' : 'Фокус-осада'), 48),
                target: trunc(cfg.target || (curLang === 'en' ? 'Vice Stronghold' : 'Оплот Порока'), 48),
                durationSecs: Math.max(60, Math.min(7200, Math.round(Number(cfg.durationSecs) || 1500))),
                startedAtMs: Math.round(Number(cfg.startedAtMs) || Date.now()),
                lang: curLang
            }
        }).catch(function() { return null; });
    }

    function stopFocusTimer() {
        if (!isTauri()) return Promise.resolve(null);
        return invoke('stop_focus_timer').catch(function() { return null; });
    }

    function startVoiceInput() {
        if (!isTauri()) return Promise.resolve('');
        if (!isAndroid()) {
            var SR = root && (root.SpeechRecognition || root.webkitSpeechRecognition);
            if (!SR) return Promise.resolve('');
            return new Promise(function(resolve) {
                var done = false;
                var finish = function(val) {
                    if (done) return;
                    done = true;
                    resolve(String(val || '').trim());
                };
                try {
                    var rec = new SR();
                    rec.lang = 'ru-RU';
                    rec.interimResults = false;
                    rec.maxAlternatives = 1;
                    rec.addEventListener('result', function(ev) {
                        var txt = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
                        finish(txt);
                    });
                    rec.addEventListener('error', function() { finish(''); });
                    rec.addEventListener('end', function() { finish(''); });
                    rec.start();
                } catch (e) {
                    finish('');
                }
            });
        }
        return invoke('start_voice_input').then(function(res) {
            if (typeof res === 'string') return res.trim();
            if (res && typeof res.text === 'string') return res.text.trim();
            return '';
        }).catch(function() { return ''; });
    }

    function openExternalUrl(url) {
        var clean = safeHttpsUrl(url);
        if (!clean) return Promise.resolve(false);
        if (isTauri()) {
            return invoke('open_external_url', { url: clean }).then(function() { return true; }, function() { return false; });
        }
        try {
            if (root && typeof root.open === 'function') {
                root.open(clean, '_blank', 'noopener,noreferrer');
                return Promise.resolve(true);
            }
        } catch (e) {}
        return Promise.resolve(false);
    }

    function compareSemver(a, b) {
        var pa = String(a || '').replace(/^v/i, '').split('.').map(function(x) { return parseInt(x, 10) || 0; });
        var pb = String(b || '').replace(/^v/i, '').split('.').map(function(x) { return parseInt(x, 10) || 0; });
        for (var i = 0; i < 3; i++) {
            var d = (pa[i] || 0) - (pb[i] || 0);
            if (d !== 0) return d;
        }
        return 0;
    }

    function renderUpdateStatus(res) {
        if (!res || typeof document === 'undefined') return;
        var el = document.getElementById('nativeApkUpdateStatus');
        if (!el) return;
        el.textContent = '';
        if (res.hasUpdate) {
            if (typeof document.createElement === 'function' && typeof el.appendChild === 'function') {
                var span = document.createElement('span');
                span.textContent = '✨ Доступна v' + res.latest + ' (установлена v' + res.current + ') ';
                el.appendChild(span);
                var safeUrl = safeHttpsUrl(res.url);
                if (safeUrl) {
                    var link = document.createElement('a');
                    link.href = safeUrl;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    link.className = 'native-upd-link';
                    link.textContent = '⬇ Скачать APK';
                    if (typeof link.addEventListener === 'function') {
                        link.addEventListener('click', function(ev) {
                            if (isAndroid()) {
                                if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
                                openExternalUrl(safeUrl);
                            }
                        });
                    }
                    el.appendChild(link);
                }
            } else {
                el.textContent = '✨ Доступна v' + res.latest + ' (установлена v' + res.current + ')';
            }
        } else if (res.error) {
            el.textContent = '⚠ Android APK v' + res.current + ' (не удалось проверить обновления' + (res.status ? ', HTTP ' + res.status : '') + ')';
        } else {
            el.textContent = '✓ Android APK v' + res.current + ' (актуально)';
        }
    }

    function checkAppUpdate(force) {
        if (!isAndroid()) return Promise.resolve(null);
        var cacheKey = 'nd_apk_upd_v1';
        var now = Date.now();
        var fetchFn = (root && typeof root.fetch === 'function') ? root.fetch : (typeof fetch === 'function' ? fetch : null);
        return invoke('get_native_info').then(function(info) {
            if (info && typeof info.platform === 'string' && info.platform) {
                var prevPlat = nativePlatform;
                nativePlatform = info.platform;
                if (nativePlatform !== 'android') {
                    if (prevPlat !== nativePlatform) renderReminderSection();
                    return null;
                }
            }
            var liveCur = (info && typeof info.version === 'string' && info.version) ? info.version : null;
            var cur = liveCur || '3.57.0';
            if (!force) {
                try {
                    var c = JSON.parse(root.localStorage && root.localStorage.getItem(cacheKey) || 'null');
                    var age = c ? (now - (Number(c.checkedAt) || 0)) : -1;
                    if (c && !c.error && isFinite(age) && age >= 0 && age < 86400000) {
                        var safeCachedUrl = safeHttpsUrl(c.url);
                        if (!liveCur || !c.current || c.current === liveCur) {
                            var cachedOut = Object.assign({}, c, {
                                current: c.current || cur,
                                url: safeCachedUrl
                            });
                            renderUpdateStatus(cachedOut);
                            return cachedOut;
                        }
                        var updatedCache = {
                            current: liveCur,
                            latest: c.latest || liveCur,
                            hasUpdate: compareSemver(c.latest || liveCur, liveCur) > 0,
                            url: safeCachedUrl,
                            checkedAt: c.checkedAt
                        };
                        try { if (root.localStorage) root.localStorage.setItem(cacheKey, JSON.stringify(updatedCache)); } catch (e2) {}
                        if (!fetchFn) {
                            renderUpdateStatus(updatedCache);
                            return updatedCache;
                        }
                    }
                } catch (e) {}
            }
            if (!fetchFn) return null;
            var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
            var updTimer = ctrl ? setTimeout(function() { try { ctrl.abort(); } catch (e3) {} }, 8000) : null;
            var clearUpdT = function() { if (updTimer) { clearTimeout(updTimer); updTimer = null; } };
            return fetchFn('https://api.github.com/repos/serwaksus/neurodeck/releases/latest', {
                headers: { Accept: 'application/vnd.github+json' },
                signal: ctrl ? ctrl.signal : undefined
            }).then(function(r) {
                if (!r || !r.ok) {
                    clearUpdT();
                    var fallbackRes = {
                        current: cur,
                        latest: cur,
                        hasUpdate: false,
                        error: true,
                        status: Number(r && r.status) || 0,
                        url: '',
                        checkedAt: now
                    };
                    renderUpdateStatus(fallbackRes);
                    return fallbackRes;
                }
                return r.json().then(function(rel) {
                    clearUpdT();
                    var latest = String((rel && rel.tag_name) || cur).replace(/^v/i, '');
                    var safeRelUrl = safeHttpsUrl(rel && rel.html_url) || 'https://github.com/serwaksus/neurodeck/releases';
                    var res = {
                        current: cur,
                        latest: latest,
                        hasUpdate: compareSemver(latest, cur) > 0,
                        url: safeRelUrl,
                        checkedAt: now
                    };
                    try { if (root.localStorage) root.localStorage.setItem(cacheKey, JSON.stringify(res)); } catch (e) {}
                    renderUpdateStatus(res);
                    return res;
                }, function() {
                    clearUpdT();
                    return null;
                });
            }, function() {
                clearUpdT();
                return null;
            });
        }).catch(function() { return null; });
    }

    function consumeLaunchShortcut() {
        if (!isAndroid()) return Promise.resolve('');
        return invoke('consume_launch_shortcut').then(function(res) {
            var act = typeof res === 'string' ? res.trim() : (res && typeof res.action === 'string' ? res.action.trim() : '');
            if (act && hooks && typeof hooks.onShortcut === 'function') {
                try { hooks.onShortcut(act); } catch (e) {}
            }
            return act;
        }).catch(function() { return ''; });
    }

    function getNotificationStatus() {
        if (!isAndroid()) return Promise.resolve({ granted: true, apiLevel: 0 });
        return invoke('get_notification_status').then(function(res) {
            var granted = !(res && res.granted === false);
            var apiLevel = Number(res && res.apiLevel) || 0;
            if (typeof document !== 'undefined') {
                var hint = document.getElementById('nativeNotifPermHint');
                if (hint) {
                    var cfg = getReminderConfig();
                    hint.hidden = !(cfg.enabled && !granted);
                }
            }
            return { granted: granted, apiLevel: apiLevel };
        }).catch(function() { return { granted: true, apiLevel: 0 }; });
    }

    function renderReminderSection() {
        if (typeof document === 'undefined') return;
        var sec = document.getElementById('nativeRemSection');
        if (!sec) return;
        var show = isAndroid();
        sec.hidden = !show;
        sec.style.display = show ? '' : 'none';
        if (!show) return;
        var cfg = getReminderConfig();
        var enEl = document.getElementById('nativeRemEnabled');
        var timeEl = document.getElementById('nativeRemTime');
        if (enEl) enEl.checked = cfg.enabled;
        if (timeEl) timeEl.value = String(cfg.hour).padStart(2, '0') + ':' + String(cfg.min).padStart(2, '0');
        checkAppUpdate(false);
        getNotificationStatus();
    }

    function resumeSync() {
        if (!isAndroid()) return Promise.resolve('');
        if (resumeInFlight) return resumeInFlight;
        var p = consumeWidgetActions().then(function() {
            syncWidgetNow();
            syncReminders();
            getNotificationStatus();
            return consumeLaunchShortcut();
        });
        resumeInFlight = p.then(function(v) { resumeInFlight = null; return v; }, function() { resumeInFlight = null; });
        return resumeInFlight;
    }

    function init(userHooks) {
        hooks = userHooks || null;
        if (!isTauri()) return;
        detectPlatform();
        renderReminderSection();
        if (!isAndroid()) return;
        resumeSync();
        if (listenersBound) return;
        listenersBound = true;
        if (typeof root.addEventListener === 'function') {
            root.addEventListener('nd-android-back', function() { handleBack(); });
            root.addEventListener('nd-android-shortcut', function() { consumeLaunchShortcut(); });
            root.addEventListener('focus', resumeSync);
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', function() {
                if (!document.hidden) resumeSync();
            });
        }
    }

    var _tgHomeStatus = '', _tg8Bound = false, TG_HOME_KEY = 'nd_tg_home_v1', _tgCtx = null;
    var tgBridge = {
        bind: function(getter) { _tgCtx = typeof getter === 'function' ? getter : null; },
        atLeast: function(ver) {
            try { var tg = root && root.Telegram && root.Telegram.WebApp; return Boolean(tg && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(ver)); } catch (e) { return false; }
        },
        canFullscreen: function() {
            var tg = root && root.Telegram && root.Telegram.WebApp;
            return Boolean(tgBridge.atLeast('8.0') && tg && typeof tg.requestFullscreen === 'function');
        },
        isFullscreen: function() {
            var tg = root && root.Telegram && root.Telegram.WebApp;
            return Boolean(tg && tg.isFullscreen);
        },
        syncSafeArea: function() {
            try {
                var tg = root && root.Telegram && root.Telegram.WebApp;
                var fs = Boolean(tg && tg.isFullscreen);
                if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('tg-fullscreen', fs);
                var top = 0, bot = 0;
                if (fs && tg) {
                    top = ((tg.safeAreaInset && tg.safeAreaInset.top) || 0) + ((tg.contentSafeAreaInset && tg.contentSafeAreaInset.top) || 0);
                    bot = ((tg.safeAreaInset && tg.safeAreaInset.bottom) || 0) + ((tg.contentSafeAreaInset && tg.contentSafeAreaInset.bottom) || 0);
                }
                if (typeof document !== 'undefined' && document.documentElement) {
                    document.documentElement.style.setProperty('--tg-safe-top', Math.max(0, Math.round(top)) + 'px');
                    document.documentElement.style.setProperty('--tg-safe-bottom', Math.max(0, Math.round(bot)) + 'px');
                }
            } catch (e) {}
        },
        toggleFullscreen: function() {
            try {
                var tg = root && root.Telegram && root.Telegram.WebApp;
                if (!tgBridge.canFullscreen()) return false;
                if (tg.isFullscreen && typeof tg.exitFullscreen === 'function') tg.exitFullscreen();
                else tg.requestFullscreen();
                return true;
            } catch (e) { return false; }
        },
        canAddHome: function() {
            try {
                var tg = root && root.Telegram && root.Telegram.WebApp;
                if (!tgBridge.atLeast('8.0') || !tg || typeof tg.addToHomeScreen !== 'function') return false;
                if (_tgHomeStatus === 'added' || _tgHomeStatus === 'unsupported') return false;
                var st = root && root.localStorage ? root.localStorage.getItem(TG_HOME_KEY) : null;
                if (st === 'added' || st === 'dismissed') return false;
                var c = _tgCtx ? _tgCtx() : null;
                var maxS = ((c && c.FORGED) || []).reduce(function(m, card) { return Math.max(m, (card && card.streak) || 0); }, 0);
                return maxS >= 7 || ((c && c.HERO && c.HERO.consecutivePerfectDays) || 0) >= 7;
            } catch (e) { return false; }
        },
        addHome: function() {
            try {
                var tg = root && root.Telegram && root.Telegram.WebApp;
                if (!tgBridge.canAddHome()) return false;
                tg.addToHomeScreen();
                return true;
            } catch (e) { return false; }
        },
        dismissHome: function() {
            try { if (root && root.localStorage) root.localStorage.setItem(TG_HOME_KEY, 'dismissed'); } catch (e) {}
            var c = _tgCtx ? _tgCtx() : null;
            if (c && typeof c.renderDashboard === 'function') c.renderDashboard();
        },
        initTelegram8: function(tg) {
            if (!tg || !tgBridge.atLeast('8.0') || _tg8Bound) return;
            _tg8Bound = true;
            var c = _tgCtx ? _tgCtx() : null;
            try {
                if (tg.SettingsButton && typeof tg.SettingsButton.show === 'function') {
                    tg.SettingsButton.show();
                    if (typeof tg.SettingsButton.onClick === 'function') {
                        tg.SettingsButton.onClick(function() {
                            var cx = _tgCtx ? _tgCtx() : c;
                            if (cx && typeof cx.openSyncModal === 'function') {
                                cx.openSyncModal();
                                if (root.NDAI && typeof root.NDAI.syncSettingsUI === 'function') root.NDAI.syncSettingsUI();
                                if (root.NDVpsSync && typeof root.NDVpsSync.renderSection === 'function') { root.NDVpsSync.renderSection(); if (typeof root.NDVpsSync.fetchSyncInfo === 'function') root.NDVpsSync.fetchSyncInfo(); }
                                renderReminderSection();
                            }
                        });
                    }
                }
                if (typeof tg.checkHomeScreenStatus === 'function') {
                    tg.checkHomeScreenStatus(function(status) {
                        _tgHomeStatus = String(status || '');
                        if (_tgHomeStatus === 'added') { try { if (root && root.localStorage) root.localStorage.setItem(TG_HOME_KEY, 'added'); } catch (e) {} }
                        var cx = _tgCtx ? _tgCtx() : c;
                        if (cx && typeof cx.renderDashboard === 'function') cx.renderDashboard();
                    });
                }
                if (typeof tg.onEvent === 'function') {
                    var onLayout = function() {
                        tgBridge.syncSafeArea();
                        if (typeof root.renderCampaign3 === 'function') root.renderCampaign3();
                        if (root.NDC3BattleUI && typeof root.NDC3BattleUI.syncFullscreen === 'function') root.NDC3BattleUI.syncFullscreen();
                    };
                    tg.onEvent('fullscreenChanged', onLayout);
                    tg.onEvent('safeAreaChanged', onLayout);
                    tg.onEvent('contentSafeAreaChanged', onLayout);
                    tg.onEvent('homeScreenAdded', function() {
                        _tgHomeStatus = 'added';
                        try { if (root && root.localStorage) root.localStorage.setItem(TG_HOME_KEY, 'added'); } catch (e) {}
                        var cx = _tgCtx ? _tgCtx() : c;
                        if (cx && typeof cx.showToast === 'function') cx.showToast('📲 На главном экране', 'NeuroDeck добавлен на главный экран.', 'success');
                        if (cx && typeof cx.renderDashboard === 'function') cx.renderDashboard();
                    });
                }
                tgBridge.syncSafeArea();
            } catch (e) {}
        },
        applyTelegramTheme: function() { try { if (typeof document !== 'undefined' && document.body) document.body.classList.remove('tg-light'); } catch (e) {} }
    };

    return {
        isTauri: isTauri,
        isAndroid: isAndroid,
        invoke: invoke,
        buildWidgetPayload: buildWidgetPayload,
        syncWidget: syncWidget,
        syncWidgetNow: syncWidgetNow,
        onC3Ready: onC3Ready,
        consumeWidgetActions: consumeWidgetActions,
        getReminderConfig: getReminderConfig,
        saveReminderConfig: saveReminderConfig,
        syncReminders: syncReminders,
        haptic: haptic,
        startFocusTimer: startFocusTimer,
        stopFocusTimer: stopFocusTimer,
        startVoiceInput: startVoiceInput,
        openExternalUrl: openExternalUrl,
        consumeLaunchShortcut: consumeLaunchShortcut,
        getNotificationStatus: getNotificationStatus,
        checkAppUpdate: checkAppUpdate,
        compareSemver: compareSemver,
        handleBack: handleBack,
        renderReminderSection: renderReminderSection,
        tg: tgBridge,
        init: init
    };
});
