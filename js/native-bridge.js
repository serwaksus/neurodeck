// NeuroDeck Native Bridge (3.23): Tauri 2.0 Android bridge (widget sync, 1-tap completions, reminders, haptics, Back button).
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDNative = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var REM_KEY = 'nd_native_rem_v1';
    var STAT_ICONS = { str: '⚔', end: '🛡', agi: '⚡', int: '🧠', wil: '🧘', cha: '💬' };
    var syncTimer = null;
    var lastBackAt = 0;
    var hooks = null;

    function isTauri() {
        try {
            return Boolean(root && root.__TAURI_INTERNALS__ && typeof root.__TAURI_INTERNALS__.invoke === 'function');
        } catch (e) { return false; }
    }

    function invoke(cmd, args) {
        if (!isTauri()) return Promise.resolve(null);
        try {
            return Promise.resolve(root.__TAURI_INTERNALS__.invoke(cmd, args || {}));
        } catch (e) {
            return Promise.resolve(null);
        }
    }

    function trunc(s, max) {
        var str = String(s || '').replace(/[\r\n\t]+/g, ' ').trim();
        return str.length > max ? (str.slice(0, max - 1) + '…') : str;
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

    function buildWidgetPayload(cards, hero, c3State, dayKey, getDayKeyFn, sched) {
        var list = Array.isArray(cards) ? cards : [];
        var planned = [];
        var doneCount = 0;
        var hist = (hero && hero.cardHistory) || null;
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || c.trad) continue;
            if (sched && typeof sched.isPlannedToday === 'function' && !sched.isPlannedToday(c, dayKey, hist)) continue;
            var isDone = Boolean(c.lastCompletedAt && typeof getDayKeyFn === 'function' && getDayKeyFn(c.lastCompletedAt) === dayKey);
            if (isDone) doneCount++;
            planned.push({
                id: Number(c.id) || 0,
                name: trunc(c.name, 34),
                icon: STAT_ICONS[c.stat] || '⚔',
                done: isDone
            });
        }
        planned.sort(function(a, b) { return (a.done === b.done) ? 0 : (a.done ? 1 : -1); });
        var kingdom = '';
        if (c3State && typeof c3State === 'object') {
            var wk = Math.min((Number(c3State.wk) || 0) + 1, 12);
            var lairs = countCapturedLairs(c3State);
            kingdom = 'Нед. ' + wk + '/12 · Логова ' + lairs + '/5';
        }
        return {
            day: String(dayKey || ''),
            streak: Number(hero && hero.dayStreak) || 0,
            done: doneCount,
            total: planned.length,
            kingdom: kingdom,
            items: planned.slice(0, 3)
        };
    }

    function syncWidgetNow() {
        if (!isTauri() || !hooks) return Promise.resolve(null);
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
        if (!isTauri()) return;
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = setTimeout(function() {
            syncTimer = null;
            syncWidgetNow();
            syncReminders();
        }, 300);
    }

    function onC3Ready() {
        if (!isTauri() || !hooks) return;
        syncWidgetNow();
        syncReminders();
    }

    function consumeWidgetActions() {
        if (!isTauri() || !hooks || typeof hooks.completeCard !== 'function') return Promise.resolve(0);
        var today = hooks.getDayKey ? hooks.getDayKey() : '';
        return invoke('consume_widget_actions').then(function(actions) {
            if (!Array.isArray(actions) || actions.length === 0) return 0;
            var applied = 0;
            var cards = hooks.getCards ? hooks.getCards() : [];
            actions.forEach(function(act) {
                if (!act || (act.day && today && act.day !== today)) return;
                var id = Number(act.id);
                var card = cards.find(function(c) { return c && c.id === id; });
                if (!card) return;
                var already = card.lastCompletedAt && hooks.getDayKey && hooks.getDayKey(card.lastCompletedAt) === today;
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

    function getReminderConfig() {
        var def = { enabled: true, hour: 21, min: 0 };
        try {
            var raw = root && root.localStorage ? root.localStorage.getItem(REM_KEY) : null;
            if (!raw) return def;
            var p = JSON.parse(raw);
            return {
                enabled: p.enabled !== false,
                hour: Math.max(0, Math.min(23, parseInt(p.hour, 10) || 0)),
                min: Math.max(0, Math.min(59, parseInt(p.min, 10) || 0))
            };
        } catch (e) { return def; }
    }

    function saveReminderConfig(cfg) {
        var clean = {
            enabled: Boolean(cfg && cfg.enabled),
            hour: Math.max(0, Math.min(23, parseInt(cfg && cfg.hour, 10) || 0)),
            min: Math.max(0, Math.min(59, parseInt(cfg && cfg.min, 10) || 0))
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
        ) : { done: 0, total: 0, kingdom: '' };
        var left = Math.max(0, payload.total - payload.done);
        var title = left > 0 ? ('⚔ NeuroDeck · Осталось дел: ' + left) : '⚔ NeuroDeck · Королевство ждёт';
        var body = payload.kingdom ? (payload.kingdom + ' · Отметь привычки дня') : 'Отметь привычки дня, чтобы усилить Королевство';
        return invoke('schedule_reminders', {
            config: { enabled: cfg.enabled, hour: cfg.hour, min: cfg.min, title: title, body: body }
        }).catch(function() { return null; });
    }

    function haptic(kind) {
        if (!isTauri()) return false;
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
            var cancelBtn = confirmEl.querySelector('[data-action="confirm-cancel"], .modal-close');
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
        var openModal = document.querySelector('.modal-overlay.show');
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

    function renderReminderSection() {
        if (typeof document === 'undefined') return;
        var sec = document.getElementById('nativeRemSection');
        if (!sec) return;
        sec.style.display = isTauri() ? '' : 'none';
        if (!isTauri()) return;
        var cfg = getReminderConfig();
        var enEl = document.getElementById('nativeRemEnabled');
        var timeEl = document.getElementById('nativeRemTime');
        if (enEl) enEl.checked = cfg.enabled;
        if (timeEl) timeEl.value = String(cfg.hour).padStart(2, '0') + ':' + String(cfg.min).padStart(2, '0');
    }

    function resumeSync() {
        consumeWidgetActions().then(function() {
            syncWidgetNow();
            syncReminders();
        });
    }

    function init(userHooks) {
        hooks = userHooks || null;
        if (!isTauri()) return;
        renderReminderSection();
        resumeSync();
        if (typeof root.addEventListener === 'function') {
            root.addEventListener('nd-android-back', function() { handleBack(); });
            root.addEventListener('focus', resumeSync);
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', function() {
                if (!document.hidden) resumeSync();
            });
        }
    }

    return {
        isTauri: isTauri,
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
        handleBack: handleBack,
        renderReminderSection: renderReminderSection,
        init: init
    };
});
