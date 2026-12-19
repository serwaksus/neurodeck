// NeuroDeck AAA Horizon III (Waves AAA-11..AAA-15)
// Strictly 0 bytes in C3 save, 0 AP granted (C4), guarded against __ndC3Raw boot race & perf-eco.
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDHorizon3 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var FTUE_KEY = 'neurodeck_ftue_v1';
    var ftueStep = 0; // 0 = inactive, 1 = complete card, 2 = open kingdom, 3 = first move
    var ftueHooked = false;
    var ftuePoll = null;
    var ftueBaseAp = null;

    function isEn() {
        try { return Boolean(root && root.NDI18n && typeof root.NDI18n.isEn === 'function' && root.NDI18n.isEn()); }
        catch (e) { return false; }
    }

    function lsGet(k) {
        try { return root && root.localStorage ? root.localStorage.getItem(k) : null; } catch (e) { return null; }
    }
    function lsSet(k, v) {
        try { if (root && root.localStorage) root.localStorage.setItem(k, String(v)); } catch (e) {}
    }
    function lsDel(k) {
        try { if (root && root.localStorage) root.localStorage.removeItem(k); } catch (e) {}
    }

    function isFtueDone() {
        var v = lsGet(FTUE_KEY);
        return v === 'done' || v === 'skipped';
    }

    function clearFtuePulse() {
        if (typeof document === 'undefined') return;
        document.querySelectorAll('.nd-ftue-pulse').forEach(function(el) { el.classList.remove('nd-ftue-pulse'); });
    }

    function removeFtueBar() {
        if (typeof document === 'undefined') return;
        var bar = document.getElementById('ndFtueBar');
        if (bar) bar.remove();
        clearFtuePulse();
    }

    function stopFtuePoll() {
        if (ftuePoll) { clearInterval(ftuePoll); ftuePoll = null; }
    }

    function ftueCopy(step) {
        var en = isEn();
        if (step === 1) {
            return {
                badge: en ? 'Step 1/3 · First Deed' : 'Шаг 1/3 · Первое дело',
                text: en ? 'Tap ✓ on any starter card — the wax seal awakens your Kingdom hero.' : 'Отметь 1-е дело кнопкой ✓ — восковая печать разбудит героя Королевства.',
                skip: en ? 'Skip' : 'Пропустить'
            };
        }
        if (step === 2) {
            return {
                badge: en ? 'Step 2/3 · Enter the Kingdom' : 'Шаг 2/3 · В Королевство',
                text: en ? 'Open the Kingdom tab — your hero now has 1 action move ready.' : 'Открой вкладку «Королевство» — у героя появился первый ход.',
                skip: en ? 'Skip' : 'Пропустить'
            };
        }
        return {
            badge: en ? 'Step 3/3 · First Campaign Move' : 'Шаг 3/3 · Первый ход',
            text: en ? 'Tap a glowing node on the map (or "Reachable?") to make your first move.' : 'Нажми на доступный узел карты (или «Куда дойду?»), чтобы сделать первый ход.',
            skip: en ? 'Skip' : 'Пропустить'
        };
    }

    function renderFtue() {
        if (typeof document === 'undefined') return;
        if (!ftueStep) { removeFtueBar(); return; }
        clearFtuePulse();
        var host = document.querySelector('.view.active') || document.querySelector('.content');
        if (!host) return;
        var bar = document.getElementById('ndFtueBar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'ndFtueBar';
            bar.className = 'nd-ftue-bar';
            bar.setAttribute('role', 'region');
            bar.setAttribute('aria-label', isEn() ? 'Guided first move' : 'Быстрый старт');
        }
        var c = ftueCopy(ftueStep);
        bar.innerHTML = '<div><div class="nd-ftue-step">' + c.badge + '</div><div class="nd-ftue-text">' + c.text + '</div></div>' +
            '<button type="button" class="nd-ftue-skip" data-ftue-skip="1">' + c.skip + '</button>';
        var skipBtn = bar.querySelector('[data-ftue-skip]');
        if (skipBtn) skipBtn.addEventListener('click', function() { skipFtue(); });
        if (bar.parentNode !== host) host.insertBefore(bar, host.firstChild);

        var target = null;
        if (ftueStep === 1) {
            target = document.querySelector('#cardGrid .card:not(.completed) [data-action="complete-card"], #cardGrid .card:not(.completed)');
        } else if (ftueStep === 2) {
            target = document.querySelector('.bnav-btn[data-view="strongholds"], .tab[data-view="strongholds"]');
        } else if (ftueStep === 3) {
            target = document.querySelector('#c3Root .c3-node.is-reach, #c3Root [data-c3="reach"], #c3Root .c3-map');
        }
        if (target) target.classList.add('nd-ftue-pulse');
    }

    function totalC3Ap() {
        try {
            if (!root || root.__ndC3Raw !== undefined) return null;
            if (!root.NDC3 || typeof root.NDC3.getState !== 'function') return null;
            var st = root.NDC3.getState();
            if (!st || !Array.isArray(st.ap)) return null;
            return st.ap.reduce(function(a, b) { return a + (Number(b) || 0); }, 0);
        } catch (e) { return null; }
    }

    function finishFtue(skipped) {
        ftueStep = 0;
        ftueBaseAp = null;
        stopFtuePoll();
        removeFtueBar();
        lsSet(FTUE_KEY, skipped ? 'skipped' : 'done');
        if (!skipped && root && typeof root.showToast === 'function') {
            root.showToast(
                isEn() ? '⚔ First March Complete!' : '⚔ Первый поход начат!',
                isEn() ? 'Your deeds now drive the four heroes of the Kingdom.' : 'Теперь твои дела ведут четырёх героев Королевства.',
                'save'
            );
        }
    }

    function advanceFtue(nextStep) {
        if (!ftueStep) return;
        if (nextStep > 3) { finishFtue(false); return; }
        ftueStep = nextStep;
        if (ftueStep === 3) ftueBaseAp = totalC3Ap();
        renderFtue();
    }

    function hookFtueEvents() {
        if (ftueHooked || typeof document === 'undefined') return;
        ftueHooked = true;
        document.addEventListener('click', function(ev) {
            if (!ftueStep || !ev.target || !ev.target.closest) return;
            if (ftueStep === 1 && ev.target.closest('[data-action="complete-card"]')) {
                setTimeout(function() { if (ftueStep === 1) advanceFtue(2); }, 260);
            } else if (ftueStep === 2 && ev.target.closest('[data-view="strongholds"]')) {
                setTimeout(function() { if (ftueStep === 2) advanceFtue(3); }, 260);
            } else if (ftueStep === 3 && ev.target.closest('#c3Root .c3-node, #c3Root [data-c3="move"], #c3Root [data-c3="go"]')) {
                setTimeout(function() {
                    if (ftueStep !== 3) return;
                    var nowAp = totalC3Ap();
                    if (nowAp === null || ftueBaseAp === null || nowAp < ftueBaseAp) finishFtue(false);
                }, 320);
            }
        }, true);
    }

    function startFtue(opts) {
        var force = Boolean(opts && opts.force);
        if (!force && isFtueDone()) return false;
        ftueStep = 1;
        ftueBaseAp = null;
        hookFtueEvents();
        renderFtue();
        stopFtuePoll();
        if (typeof setInterval === 'function') {
            ftuePoll = setInterval(function() {
                if (!ftueStep) { stopFtuePoll(); return; }
                if (ftueStep === 2 && typeof document !== 'undefined') {
                    var sh = document.getElementById('view-strongholds');
                    if (sh && sh.classList.contains('active')) advanceFtue(3);
                } else if (ftueStep === 3) {
                    var cur = totalC3Ap();
                    if (ftueBaseAp === null && cur !== null) ftueBaseAp = cur;
                    else if (cur !== null && ftueBaseAp !== null && cur < ftueBaseAp) finishFtue(false);
                }
            }, 600);
        }
        return true;
    }

    function startFtueFromOnboarding() {
        try {
            if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
        } catch (e) {}
        return startFtue({ force: false });
    }

    function skipFtue() { finishFtue(true); }
    function resetFtue() {
        ftueStep = 0;
        ftueBaseAp = null;
        stopFtuePoll();
        removeFtueBar();
        lsDel(FTUE_KEY);
    }
    function getFtueStep() { return ftueStep; }

    // --- Wave AAA-14: WCAG AA Unified Focus Trap & Live Region Announcer ---
    var a11yBound = false;
    var lastFocusedBeforeModal = null;

    function ensureLiveRegion() {
        if (typeof document === 'undefined' || !document.body) return null;
        var el = document.getElementById('ndA11yLive');
        if (!el) {
            el = document.createElement('div');
            el.id = 'ndA11yLive';
            el.className = 'nd-sr-only';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            el.setAttribute('aria-atomic', 'true');
            document.body.appendChild(el);
        }
        return el;
    }

    function announce(msg) {
        var text = String(msg || '').trim();
        if (!text) return false;
        var el = ensureLiveRegion();
        if (!el) return false;
        el.textContent = '';
        setTimeout(function() { if (el) el.textContent = text; }, 20);
        return true;
    }

    function getTopDynamicOverlay() {
        if (typeof document === 'undefined') return null;
        var sels = ['#c3TwBattle', '#c3Battle', '.ndai-modal.is-open', '.c3-sheet', '#bossRewardModal.show'];
        for (var i = 0; i < sels.length; i++) {
            var found = document.querySelector(sels[i]);
            if (found) return found;
        }
        return null;
    }

    function bindA11y() {
        if (a11yBound || typeof document === 'undefined') return;
        a11yBound = true;
        ensureLiveRegion();
        document.addEventListener('keydown', function(e) {
            if (e.key !== 'Tab') return;
            var ov = getTopDynamicOverlay();
            if (!ov) return;
            var list = [];
            ov.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])').forEach(function(el) {
                if (!el.disabled && el.offsetParent !== null) list.push(el);
            });
            if (!list.length) return;
            var first = list[0], last = list[list.length - 1];
            if (!ov.contains(document.activeElement)) {
                lastFocusedBeforeModal = document.activeElement;
                e.preventDefault();
                first.focus();
            } else if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        });
        document.addEventListener('click', function(ev) {
            if (!ev.target || !ev.target.closest) return;
            if (ev.target.closest('[data-action="complete-card"]')) {
                announce(isEn() ? 'Deed sealed. Hero move granted.' : 'Дело отмечено. Герой получил ход.');
                try {
                    if (root && root.NDSocial && typeof root.NDSocial.isEnabled === 'function' && root.NDSocial.isEnabled() && typeof root.NDSocial.contribute === 'function') {
                        root.NDSocial.contribute(1, 'deed');
                    }
                } catch (e) {}
            } else if (ev.target.closest('[data-view]')) {
                var vw = ev.target.closest('[data-view]').getAttribute('data-view');
                if (vw) announce(isEn() ? ('Switched view: ' + vw) : ('Открыт раздел: ' + vw));
            }
        }, true);
    }
    if (typeof document !== 'undefined') bindA11y();

    return {
        FTUE_KEY: FTUE_KEY,
        isFtueDone: isFtueDone,
        startFtue: startFtue,
        startFtueFromOnboarding: startFtueFromOnboarding,
        advanceFtue: advanceFtue,
        skipFtue: skipFtue,
        resetFtue: resetFtue,
        getFtueStep: getFtueStep,
        renderFtue: renderFtue,
        announce: announce,
        ensureLiveRegion: ensureLiveRegion,
        getTopDynamicOverlay: getTopDynamicOverlay
    };
});
