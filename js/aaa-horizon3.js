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
        var en = isEn(), skip = en ? 'Skip' : 'Пропустить';
        if (step === 1) return { badge: en ? 'Step 1/3 · First Deed' : 'Шаг 1/3 · Первое дело', text: en ? 'Tap ✓ on a starter card to awaken your hero.' : 'Отметь 1-е дело кнопкой ✓ — печать разбудит героя.', skip: skip };
        if (step === 2) return { badge: en ? 'Step 2/3 · Kingdom' : 'Шаг 2/3 · Королевство', text: en ? 'Open Kingdom — your hero has 1 action move ready.' : 'Открой «Королевство» — у героя появился первый ход.', skip: skip };
        return { badge: en ? 'Step 3/3 · First Move' : 'Шаг 3/3 · Первый ход', text: en ? 'Tap a glowing node on the map to make your first move.' : 'Нажми на доступный узел карты для первого хода.', skip: skip };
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

    // --- Wave AAA-15: Armory Showcase 2.0 (Relic Auras, Hall of 11 Boss Trophies, 4-Hero Warband) ---
    var activeWarbandIdx = 0;
    var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    var WARBAND_META = [
        { k: 'body', ru: 'Воитель', en: 'Champion', ic: '⚔' },
        { k: 'mind', ru: 'Мудрец', en: 'Sage', ic: '📜' },
        { k: 'spirit', ru: 'Подвижник', en: 'Ascetic', ic: '🕯' },
        { k: 'ties', ru: 'Посол', en: 'Envoy', ic: '🤝' }
    ];

    function buildHallOfTrophiesHtml(bossesState) {
        var en = isEn();
        var def = (bossesState && Array.isArray(bossesState.defeated)) ? bossesState.defeated : [];
        var rc = (bossesState && bossesState.rewardChoice && typeof bossesState.rewardChoice === 'object') ? bossesState.rewardChoice : {};
        var cells = '';
        for (var i = 1; i <= 11; i++) {
            var won = def.indexOf(i) >= 0;
            var ch = rc[i] || 'artifact';
            var ic = won ? (ch === 'tribute' ? '💰' : ch === 'insight' ? '🎖' : '🏆') : '🛡';
            var ttl = (en ? 'Warden ' : 'Поверенный ') + ROMAN[i - 1] + (won ? (en ? ' — Defeated' : ' — Повержен') : '');
            cells += '<div class="nd-trophy-cell' + (won ? ' is-won' : '') + '" title="' + ttl + '"><span>' + ic + '</span><b>' + ROMAN[i - 1] + '</b></div>';
        }
        return '<div class="nd-showcase-head"><span>🏆 ' + (en ? 'Hall of Wardens' : 'Зал Поверенных') + '</span><span>' + def.length + '/11</span></div>' +
            '<div class="nd-trophy-grid">' + cells + '</div>';
    }

    function buildWarbandHtml(c3State, selectedIdx) {
        var en = isEn();
        var idx = Math.max(0, Math.min(3, Number(selectedIdx) || 0));
        var tabs = WARBAND_META.map(function(m, i) {
            return '<button type="button" class="nd-wb-tab' + (i === idx ? ' is-active' : '') + '" data-wb-idx="' + i + '">' + m.ic + ' ' + (en ? m.en : m.ru) + '</button>';
        }).join('');
        var detail = en ? 'Enter the Kingdom to inspect live hero stats.' : 'Открой Королевство, чтобы увидеть сводку героя.';
        if (c3State && Array.isArray(c3State.h) && c3State.h[idx]) {
            var h = c3State.h[idx];
            var ap = (Array.isArray(c3State.ap) ? Number(c3State.ap[idx]) : 0) || 0;
            var lvl = Number(h.lv) || 1;
            var trust = (c3State.dm && Array.isArray(c3State.dm.trust)) ? (Number(c3State.dm.trust[idx]) || 0) : 0;
            var stance = (h.st || 'march');
            var wound = Number(h.w) > 0 ? (en ? (' · 🩹 Wounded (' + h.w + ')') : (' · 🩹 Ранен (' + h.w + ')')) : '';
            var cap = (c3State.cap && c3State.cap.h === idx) ? (en ? ' · ⛓ Captive' : ' · ⛓ В плену') : '';
            detail = (en
                ? ('Lv. ' + lvl + ' · AP: ' + ap + ' · Trust: ' + (trust >= 0 ? '+' : '') + trust + ' · Stance: ' + stance + wound + cap)
                : ('Ур. ' + lvl + ' · Ходы (ОД): ' + ap + ' · Доверие: ' + (trust >= 0 ? '+' : '') + trust + ' · Строй: ' + stance + wound + cap));
        }
        return '<div class="nd-showcase-head"><span>⚔ ' + (en ? 'Council of Four' : 'Совет Четырёх') + '</span></div>' +
            '<div class="nd-warband-tabs">' + tabs + '</div>' +
            '<div class="nd-wb-detail">' + detail + '</div>';
    }

    function syncArmoryShowcase() {
        if (typeof document === 'undefined') return;
        var stage = document.getElementById('armStage');
        var eqCount = 0;
        try {
            var stEl = document.getElementById('armStatus');
            var m = stEl && stEl.textContent ? stEl.textContent.match(/(\d+)\s*\/\s*9/) : null;
            if (m) eqCount = parseInt(m[1], 10) || 0;
        } catch (e) {}
        if (stage) stage.dataset.aura = String(eqCount >= 6 ? 3 : eqCount >= 3 ? 2 : eqCount >= 1 ? 1 : 0);

        var heroView = document.getElementById('view-hero');
        if (!heroView) return;
        var host = document.getElementById('ndArmoryShowcase');
        if (!host) {
            host = document.createElement('div');
            host.id = 'ndArmoryShowcase';
            heroView.appendChild(host);
            host.addEventListener('click', function(ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest('[data-wb-idx]') : null;
                if (!btn) return;
                activeWarbandIdx = parseInt(btn.getAttribute('data-wb-idx'), 10) || 0;
                syncArmoryShowcase();
            });
        }
        var bossesState = null;
        try {
            var h = root && root.NDNative && root.NDNative._hero ? root.NDNative._hero : null;
            if (!h && root && root.localStorage) {
                var rawS = root.localStorage.getItem('neurodeck_full_save');
                if (rawS) { var parsedS = JSON.parse(rawS); bossesState = parsedS && parsedS.hero && parsedS.hero.bosses; }
            }
        } catch (e) {}
        var c3State = null;
        try {
            if (root && root.__ndC3Raw === undefined && root.NDC3 && typeof root.NDC3.getState === 'function') c3State = root.NDC3.getState();
        } catch (e) {}
        host.innerHTML = '<div class="nd-showcase-card" id="ndHallOfTrophies">' + buildHallOfTrophiesHtml(bossesState) + '</div>' +
            '<div class="nd-showcase-card" id="ndWarbandInspector">' + buildWarbandHtml(c3State, activeWarbandIdx) + '</div>';
    }

    // --- Wave AAA-15: Zero-Dependency Byte-Mode QR Code v2 (25x25, ECC-L) SVG Generator ---
    function qrMatrix(text) {
        var bytes = [];
        var str = String(text || '').slice(0, 32);
        for (var i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
        // Version 2-L: 34 data codewords, 10 EC codewords (total 44), 25x25
        var bits = [];
        function pushBits(val, len) { for (var b = len - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
        pushBits(0x4, 4); // Byte mode
        pushBits(bytes.length, 8);
        for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
        pushBits(0, 4); // Terminator
        while (bits.length % 8 !== 0) bits.push(0);
        var data = [];
        for (var k = 0; k < bits.length; k += 8) {
            var v = 0;
            for (var j = 0; j < 8; j++) v = (v << 1) | bits[k + j];
            data.push(v);
        }
        var pad = [0xec, 0x11], pi = 0;
        while (data.length < 34) { data.push(pad[pi & 1]); pi++; }
        // GF(256) Reed-Solomon 10 EC bytes (poly 0x11d)
        var exp = new Array(512), log = new Array(256), x = 1;
        for (var e = 0; e < 255; e++) { exp[e] = x; log[x] = e; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0); }
        for (var e2 = 255; e2 < 512; e2++) exp[e2] = exp[e2 - 255];
        function mul(a, b) { return (a && b) ? exp[log[a] + log[b]] : 0; }
        var gen = [1];
        for (var g = 0; g < 10; g++) {
            var nextG = new Array(gen.length + 1).fill(0);
            for (var gi = 0; gi < gen.length; gi++) {
                nextG[gi] ^= gen[gi];
                nextG[gi + 1] ^= mul(gen[gi], exp[g]);
            }
            gen = nextG;
        }
        var rem = data.concat(new Array(10).fill(0));
        for (var ri = 0; ri < 34; ri++) {
            var f = rem[ri];
            if (f) for (var rj = 0; rj < gen.length; rj++) rem[ri + rj] ^= mul(gen[rj], f);
        }
        var codewords = data.concat(rem.slice(34));
        var N = 25;
        var m = Array.from({ length: N }, function() { return new Array(N).fill(0); });
        var fn = Array.from({ length: N }, function() { return new Array(N).fill(false); });
        function setF(r, c, dark) { if (r >= 0 && r < N && c >= 0 && c < N) { m[r][c] = dark ? 1 : 0; fn[r][c] = true; } }
        function finder(r0, c0) {
            for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
                var dark = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                setF(r0 + dr, c0 + dc, dark);
            }
        }
        finder(0, 0); finder(0, N - 7); finder(N - 7, 0);
        // Alignment pattern at (18, 18) for v2
        for (var ar = -2; ar <= 2; ar++) for (var ac = -2; ac <= 2; ac++) {
            setF(18 + ar, 18 + ac, Math.max(Math.abs(ar), Math.abs(ac)) !== 1);
        }
        for (var t = 8; t < N - 8; t++) { setF(6, t, t % 2 === 0); setF(t, 6, t % 2 === 0); }
        setF(N - 8, 8, true); // Dark module
        // Format info for ECC-L (01) + Mask 0 (000) -> 0x77c4 (15 bits)
        var fmt = 0x77c4;
        for (var fi = 0; fi < 15; fi++) {
            var bit = (fmt >>> fi) & 1;
            if (fi < 6) setF(fi, 8, bit);
            else if (fi < 8) setF(fi + 1, 8, bit);
            else setF(N - 15 + fi, 8, bit);
            if (fi < 8) setF(8, N - 1 - fi, bit);
            else if (fi < 9) setF(8, 15 - fi, bit);
            else setF(8, 14 - fi, bit);
        }
        var bitIdx = 0;
        for (var col = N - 1; col > 0; col -= 2) {
            if (col === 6) col--;
            var up = ((N - 1 - col) >> 1) % 2 === 0;
            for (var step = 0; step < N; step++) {
                var row = up ? (N - 1 - step) : step;
                for (var cc = 0; cc < 2; cc++) {
                    var c2 = col - cc;
                    if (fn[row][c2]) continue;
                    var bVal = bitIdx < codewords.length * 8 ? ((codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1) : 0;
                    bitIdx++;
                    if ((row + c2) % 2 === 0) bVal ^= 1; // Mask 0
                    m[row][c2] = bVal;
                }
            }
        }
        return m;
    }

    function qrSvg(text) {
        var mat = qrMatrix(text);
        var N = mat.length, quiet = 2, sz = N + quiet * 2;
        var rects = '';
        for (var r = 0; r < N; r++) {
            for (var c = 0; c < N; c++) {
                if (mat[r][c]) rects += '<rect x="' + (c + quiet) + '" y="' + (r + quiet) + '" width="1" height="1"/>';
            }
        }
        return '<svg class="nd-qr-svg" viewBox="0 0 ' + sz + ' ' + sz + '" role="img" aria-label="QR ' + String(text || '').replace(/"/g, '') + '"><rect width="' + sz + '" height="' + sz + '" fill="#fff"/><g fill="#000">' + rects + '</g></svg>';
    }

    function parsePairHash(hashStr) {
        var m = /#pair=([A-Za-z0-9]{3})-?([A-Za-z0-9]{3})\b/.exec(String(hashStr || ''));
        return m ? (m[1] + '-' + m[2]).toUpperCase() : '';
    }

    function showSyncConflict(info) {
        if (typeof document === 'undefined') return false;
        var host = document.getElementById('vpsSyncStatus');
        if (!host || !host.parentNode) return false;
        var old = document.getElementById('ndSyncConflictBox');
        if (old) old.remove();
        var en = isEn();
        var locT = info && info.localUpdatedAt ? new Date(info.localUpdatedAt).toLocaleTimeString() : '—';
        var srvT = info && info.serverUpdatedAt ? new Date(info.serverUpdatedAt).toLocaleTimeString() : '—';
        var box = document.createElement('div');
        box.id = 'ndSyncConflictBox';
        box.className = 'nd-sync-conflict';
        box.setAttribute('role', 'alert');
        box.innerHTML = '<div><b>' + (en ? '⚠ Cloud Sync Conflict (409)' : '⚠ Конфликт синхронизации (409)') + '</b><br>' +
            (en ? ('Local: ' + locT + ' · Cloud: ' + srvT) : ('Локально: ' + locT + ' · Облако: ' + srvT)) + '</div>' +
            '<div class="nd-sync-conflict-acts">' +
            '<button type="button" class="demo-btn primary" data-sc="merge">' + (en ? 'Smart Merge (3-way)' : 'Слить умно (3-way)') + '</button>' +
            '<button type="button" class="demo-btn" data-sc="cloud">' + (en ? 'Take Cloud Save' : 'Взять из облака') + '</button>' +
            '<button type="button" class="demo-btn" data-sc="local">' + (en ? 'Overwrite Cloud' : 'Перезаписать облако') + '</button></div>';
        box.addEventListener('click', function(ev) {
            var b = ev.target && ev.target.closest ? ev.target.closest('[data-sc]') : null;
            if (!b) return;
            var act = b.getAttribute('data-sc');
            box.remove();
            if (info && typeof info.onResolve === 'function') info.onResolve(act);
            else if (root && typeof root.smartCloudSync === 'function') root.smartCloudSync();
        });
        host.parentNode.insertBefore(box, host.nextSibling);
        announce(en ? 'Cloud sync conflict detected' : 'Обнаружен конфликт облачной синхронизации');
        return true;
    }

    function applyPairHashOnBoot() {
        try {
            if (typeof window === 'undefined' || !window.location) return;
            var code = parsePairHash(window.location.hash);
            if (!code) return;
            var inp = document.getElementById('vpsPairInput');
            if (inp) inp.value = code;
        } catch (e) {}
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyPairHashOnBoot);
        else applyPairHashOnBoot();
    }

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
        getTopDynamicOverlay: getTopDynamicOverlay,
        buildHallOfTrophiesHtml: buildHallOfTrophiesHtml,
        buildWarbandHtml: buildWarbandHtml,
        syncArmoryShowcase: syncArmoryShowcase,
        qrMatrix: qrMatrix,
        qrSvg: qrSvg,
        parsePairHash: parsePairHash,
        showSyncConflict: showSyncConflict
    };
});
