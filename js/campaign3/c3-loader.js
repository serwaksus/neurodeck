// «Королевство» — единственная кампания NeuroDeck (Ф4: код «Твердынь 2.0» удалён, «Летопись» — только просмотр).
// Грузится до app.js: класс nd-kingdom, подписи и ранние тексты для app.js (ndT → ndKt).
(function() {
    'use strict';
    var cur = document.currentScript, ver = '';
    try { ver = (cur && cur.src.split('?')[1]) || ''; } catch (e) {}

    // тексты, нужные до загрузки модулей; остальные ключи отдаёт рантайм (NDC3.txt)
    var T = {
        miss: 'тени порокам. Честная отметка ✕ даёт вдвое меньше теней.',
        beg: 'каждое дело даёт ход герою Королевства.',
        foot: 'Загляни в Королевство — потрать ходы героев.',
        ev1: 'Торговцы из-за гор привезли золото в казну (в счёт предела 10 💰 в день).',
        ev2: 'Ярмарка в городах Королевства. Хороший день для дел.',
        ev4: 'Опыт карточек ×2. Ночь безумия!',
        ev5: 'Старец оставил дары: +1 🛡 и золото в казну.',
        ret: '🗺 Королевство ждёт героев',
        ret2: 'Потом: задачи → ходы героев на карте Королевства.',
        vh_sh: 'Каждое дело даёт ход герою своей сферы. Веди героев по карте, нанимай армию в городах и срывай планы пороков.',
        st_welcome: 'Четыре героя ждут первых ходов.',
        hlp_rank: '✅ За ранг-ап: +1 к пулу атрибута, усиление тактики и −5% логову порока',
        onb: 'Каждое дело даёт <b>ход герою</b> его сферы: Тело, Разум, Дух или Связи.<br><br>На карте Королевства герои берут <b>логова пороков</b>; пороки ходят по понедельникам.<br><br>'
    };
    window.ndKt = function(k) {
        try { if (window.NDI18n && NDI18n.isEn && NDI18n.isEn() && NDI18n.kt) { var en = NDI18n.kt(k); if (en) return en; } } catch (e) {}
        var v = '';
        try { if (window.NDC3 && NDC3.txt) v = NDC3.txt(k) || ''; } catch (e) {}
        return v || T[k] || '';
    };

    // подписи 2.0 → «Королевство» (разметка index.html прежняя — для nd_c3=0)
    function lastText(el, t) {
        if (!el) return;
        for (var n = el.lastChild; n; n = n.previousSibling) if (n.nodeType === 3 && n.nodeValue.trim()) { n.nodeValue = t; return; }
        el.appendChild(document.createTextNode(t));
    }
    function one(sel) { return document.querySelector(sel); }
    function chrome() {
        var d = document, el;
        d.documentElement.classList.add('nd-kingdom');
        [].forEach.call(d.querySelectorAll('.tab[data-view="strongholds"], .bnav-btn[data-view="strongholds"]'), function(b) { lastText(b, 'Королевство'); });
        lastText(one('#view-strongholds .view-title'), ' Королевство');
        if ((el = one('#view-strongholds .view-subtitle'))) el.textContent = 'Четыре героя-сферы · ходы дают только реальные дела · пороки ходят по понедельникам';
        if ((el = one('.progress-control .pc-text'))) el.textContent = 'Логова';
        if ((el = one('#progressVal'))) el.textContent = '0/5';
    } // остальные подписи (вкладка «Герой», напоминания) меняет js/ui/campaign3.js после загрузки
    try { chrome(); } catch (e) {}

    var q = ver ? '?' + ver : '';
    ['css/campaign3.css', 'css/c3-battle.css'].forEach(function(href) {
        var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href + q; document.head.appendChild(link);
    });
    var files = ['c3-data.js', 'c3-model.js', 'c3-battle.js', 'c3-runtime.js', '../social.js', '../i18n.js', '../aaa-horizon2.js', '../aaa-horizon3.js', '../ui/c3-battle-ui.js', '../ui/campaign3.js'], i = 0;
    // 3.5 Э4: каталог приказов и событий (config/c3-events.v1.json) грузим параллельно скриптам — до boot()
    var domReady = document.readyState !== 'loading', loaded = false, booted = false, catReady = false, catData = null, worldReady = false, worldData = null, worldFailed = false, dmReady = false, dmData = null, worldHydrated = false;
    function hydrateWorld() {
        if (worldHydrated || !worldData || !window.NeuroDeckC3Data || !window.NeuroDeckC3Data.setWorld) return worldHydrated;
        worldHydrated = true;
        try {
            var ok = window.NeuroDeckC3Data.setWorld(worldData);
            if (ok === false) { worldHydrated = false; worldFailed = true; }
        } catch (e) { worldHydrated = false; worldFailed = true; }
        return worldHydrated;
    }
    function retryWorldLoad() {
        worldReady = false; worldData = null; worldFailed = false; worldHydrated = false;
        fetchConfigJson('config/c3-world.v1.json', function(d) {
            worldData = d; worldReady = true;
            if (!d) worldFailed = true;
            hydrateWorld(); boot();
        });
        if (!catData) {
            catReady = false;
            fetchConfigJson('config/c3-events.v1.json', function(d) { catData = d; catReady = true; boot(); });
        }
        if (!dmData) {
            dmReady = false;
            fetchConfigJson('config/c3-dm-lore.v1.json', function(d) { dmData = d; dmReady = true; boot(); });
        }
    }
    function boot() {
        hydrateWorld();
        if (booted || !domReady || !loaded || !catReady || !worldReady || !dmReady) return;
        if (worldFailed || (typeof fetch === 'function' && !worldHydrated)) {
            console.warn('[c3] не загрузился config/c3-world.v1.json');
            showLoadError('config/c3-world.v1.json', -1, retryWorldLoad);
            return;
        }
        booted = true;
        try {
            if (catData && window.NeuroDeckC3Data && window.NeuroDeckC3Data.setCatalog) {
                var catOk = window.NeuroDeckC3Data.setCatalog(catData);
                if (catOk === false) console.warn('[c3] некорректный config/c3-events.v1.json');
            }
        } catch (e) {}
        try { if (dmData && window.NDAI && window.NDAI.setDmLore) window.NDAI.setDmLore(dmData); } catch (e) {}
        try { if (window.NDC3 && NDC3.boot) NDC3.boot(); } catch (e) { console.warn('[c3] boot', e); }
    }
    function fetchConfigJson(url, onDone) {
        var settled = false;
        var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
        var finish = function(d) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            onDone(d);
        };
        var timer = setTimeout(function() {
            if (ctrl) { try { ctrl.abort(); } catch (e) {} }
            finish(null);
        }, 8000);
        try {
            var opts = { credentials: 'same-origin' };
            if (ctrl) opts.signal = ctrl.signal;
            fetch(url, opts)
                .then(function(r) { return r && r.ok ? r.json() : null; })
                .then(function(d) { finish(d); })
                .catch(function() { finish(null); });
        } catch (e) { finish(null); }
    }
    if (typeof fetch === 'function') {
        fetchConfigJson('config/c3-world.v1.json', function(d) { worldData = d; worldReady = true; if (!d) worldFailed = true; hydrateWorld(); boot(); });
        fetchConfigJson('config/c3-events.v1.json', function(d) { catData = d; catReady = true; boot(); });
        fetchConfigJson('config/c3-dm-lore.v1.json', function(d) { dmData = d; dmReady = true; boot(); });
    } else { catReady = true; worldReady = true; dmReady = true; }
    if (!domReady) document.addEventListener('DOMContentLoaded', function() { domReady = true; boot(); });
    function showLoadError(failedFile, failedIdx, onRetry) {
        var host = document.getElementById('c3Root') || document.getElementById('view-strongholds');
        if (!host) return;
        host.hidden = false;
        var prev = document.getElementById('c3LoadErrBox');
        if (prev) prev.remove();
        var box = document.createElement('div');
        box.id = 'c3LoadErrBox';
        box.className = 'empty-state';
        box.setAttribute('role', 'alert');
        var msg = document.createElement('div');
        msg.textContent = 'Не удалось загрузить модуль Королевства (' + failedFile + '). Проверь сеть и нажми «Повторить».';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'demo-btn primary';
        btn.textContent = '↻ Повторить загрузку';
        btn.addEventListener('click', function() {
            box.remove();
            if (typeof onRetry === 'function') onRetry();
            else loadOne(failedIdx, 0);
        });
        box.appendChild(msg);
        box.appendChild(btn);
        host.appendChild(box);
    }
    function loadOne(idx, attempt) {
        hydrateWorld();
        if (idx >= files.length) { loaded = true; boot(); return; }
        i = idx;
        var fname = files[idx];
        var s = document.createElement('script');
        s.src = 'js/campaign3/' + fname + q;
        s.onload = function() { loadOne(idx + 1, 0); };
        s.onerror = function() {
            s.remove();
            if (attempt < 2) {
                setTimeout(function() { loadOne(idx, attempt + 1); }, attempt === 0 ? 400 : 1200);
            } else {
                console.warn('[c3] не загрузился ' + fname);
                showLoadError(fname, idx);
            }
        };
        document.head.appendChild(s);
    }
    loadOne(0, 0);
})();
