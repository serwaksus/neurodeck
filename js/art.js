// NeuroDeck Art Loader (Геймплей 3.5 §3): единая точка доступа к WebP-арту assets/art/<id>.webp.
// Контракт: art(id) возвращает относительный URL с кэш-хешем ('assets/art/<id>.webp?h=<hash>'), если id есть в manifest.json,
// иначе '' — интерфейс безопасно рисует запасной вид (медальоны, SVG-иконки, силуэты, эмодзи).
// Картинки НЕ входят в SW-прекэш и грузятся лениво; manifest.json запрашивается сеть-первой с тихим фолбэком офлайн.
(function (root, factory) {
    'use strict';
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root && typeof root === 'object') {
        root.art = api;
        root.ndArt = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
    'use strict';
    var MANIFEST_URL = 'assets/art/manifest.json';
    var BG_VARS = [
        ['--art-bg-deck', 'bg-deck'],
        ['--art-bg-hero', 'bg-hero'],
        ['--art-bg-map', 'bg-map'],
        ['--art-bg-diary', 'bg-diary'],
        ['--art-c3-map', 'c3-map'],
        ['--art-atlas', 'key-land']
    ];
    var items = null;
    var isLoaded = false;
    var listeners = [];
    var hasOwn = Object.prototype.hasOwnProperty;

    function escAttr(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    function isSafeFile(f) {
        return typeof f === 'string' && /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(f) && f.indexOf('..') === -1;
    }

    function escCssUrl(u) {
        return String(u).replace(/["\\()'\r\n]/g, function (c) {
            return '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0');
        });
    }

    function art(id) {
        if (!id || !items || !hasOwn.call(items, id)) return '';
        var it = items[id];
        if (!it || !isSafeFile(it.file)) return '';
        var h = (it.hash && /^[a-zA-Z0-9_-]+$/.test(String(it.hash))) ? '?h=' + it.hash : '';
        return 'assets/art/' + it.file + h;
    }

    art.abs = function (id) {
        var rel = art(id);
        if (!rel) return '';
        try {
            if (typeof document !== 'undefined' && document.baseURI && typeof URL === 'function') {
                return new URL(rel, document.baseURI).href;
            }
        } catch (e) {}
        return rel;
    };

    art.has = function (id) { return Boolean(id && items && hasOwn.call(items, id) && items[id] && isSafeFile(items[id].file)); };
    art.meta = function (id) { return (id && items && hasOwn.call(items, id) && items[id]) || null; };
    art.loaded = function () { return isLoaded; };

    art.bgUrl = function (id) {
        var u = art.abs(id);
        return u ? 'url("' + escCssUrl(u) + '")' : 'none';
    };

    art.img = function (id, cls, alt, lazy) {
        var u = art(id);
        if (!u) return '';
        var c = cls ? 'nd-art-img ' + cls : 'nd-art-img';
        var a = alt ? ' alt="' + escAttr(alt) + '"' : ' alt="" aria-hidden="true"';
        return '<img class="' + escAttr(c) + '" src="' + escAttr(u) + '"' + a + (lazy ? ' loading="lazy"' : '') + ' decoding="async">';
    };

    art.ready = function (fn) {
        if (typeof fn !== 'function') return;
        if (isLoaded) { try { fn(art); } catch (e) {} return; }
        listeners.push(fn);
    };

    function applyDomVars() {
        if (typeof document === 'undefined' || !document.documentElement) return;
        var de = document.documentElement;
        if (!isLoaded) {
            de.classList.remove('has-art');
            BG_VARS.forEach(function (pair) { de.style.removeProperty(pair[0]); });
            return;
        }
        BG_VARS.forEach(function (pair) {
            var u = art.abs(pair[1]);
            if (u) de.style.setProperty(pair[0], 'url("' + escCssUrl(u) + '")');
            else de.style.removeProperty(pair[0]);
        });
        de.classList.add('has-art');
    }

    function refreshUi() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        var view = (document.body && document.body.dataset && document.body.dataset.view) || 'deck';
        try {
            var av = document.getElementById('heroAvatar'), mini = document.querySelector('.hero-avatar-mini');
            if (((av && !av.querySelector('.hero-evo-img')) || (mini && !mini.querySelector('.hero-evo-mini'))) && typeof window.updateHeroAvatarSprites === 'function') {
                window.updateHeroAvatarSprites();
            }
        } catch (e) {}
        try {
            var c3r = document.getElementById('c3Root');
            if (c3r && c3r.querySelector('.c3') && !c3r.querySelector('img.nd-art-img') && typeof window.renderCampaign3 === 'function') {
                window.renderCampaign3();
            }
        } catch (e) {}
        if (view === 'hero') {
            try { if (typeof window.renderStats === 'function') window.renderStats(); } catch (e) {}
            try { if (typeof window.renderTotemCard === 'function') window.renderTotemCard(); } catch (e) {}
        } else if (view === 'inv') {
            try { if (typeof window.renderBackpack === 'function') window.renderBackpack(); } catch (e) {}
            try { if (typeof window.renderSlots === 'function') window.renderSlots(); } catch (e) {}
        }
        try {
            var g = document.getElementById('cardGrid');
            var bar = document.getElementById('dashboardBar');
            if (bar && bar.querySelector('.today-quest') && !bar.querySelector('.today-portrait') &&
                typeof window.renderDashboard === 'function') window.renderDashboard();
            if (g && g.querySelector('.empty-state') && !g.querySelector('.empty-scene-img') && typeof window.renderCards === 'function') window.renderCards();
        } catch (e) {}
    }

    function scheduleRefresh() {
        if (typeof document === 'undefined') return;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { setTimeout(refreshUi, 0); }, { once: true });
        } else {
            setTimeout(refreshUi, 0);
        }
    }

    art.setManifest = function (data) {
        if (!data || typeof data !== 'object') {
            items = null;
            isLoaded = false;
            applyDomVars();
            return false;
        }
        var map = (data.items && typeof data.items === 'object') ? data.items : data;
        var keys = Object.keys(map);
        if (!keys.length) {
            items = null;
            isLoaded = false;
            applyDomVars();
            return false;
        }
        items = map;
        isLoaded = true;
        applyDomVars();
        var pending = listeners.slice();
        listeners.length = 0;
        pending.forEach(function (fn) { try { fn(art); } catch (e) {} });
        scheduleRefresh();
        return true;
    };

    // Браузерный автозапуск: асинхронно забираем manifest.json без блокировки первого кадра
    if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof fetch === 'function') {
        try {
            fetch(MANIFEST_URL, { credentials: 'same-origin' })
                .then(function (res) { return res && res.ok ? res.json() : null; })
                .then(function (data) { if (data) art.setManifest(data); })
                .catch(function () {});
        } catch (e) {}
    }

    return art;
});
