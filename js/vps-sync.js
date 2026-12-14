// NeuroDeck Shared Progress Sync (3.23): drop-in CloudStorage adapter over VPS /v1/sync (Android <-> Telegram <-> Web).
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDVpsSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var TOKEN_KEY = 'nd_vps_sync_token';
    var URL_KEY = 'nd_vps_sync_url';
    var DEFAULT_URL = 'https://mail.finance-uchet.ru/nd-ai';
    var META_KEY = 'nd_meta';
    var TOKEN_RE = /^[a-f0-9]{64}$/;

    var cache = { meta: '', chunks: Object.create(null), updatedAt: 0 };
    var staged = Object.create(null);
    var lastPairCode = '';
    var lastPairExp = 0;

    function lsGet(k) {
        try { return root && root.localStorage ? root.localStorage.getItem(k) : null; } catch (e) { return null; }
    }
    function lsSet(k, v) {
        try { if (root && root.localStorage) root.localStorage.setItem(k, v); } catch (e) {}
    }
    function lsDel(k) {
        try { if (root && root.localStorage) root.localStorage.removeItem(k); } catch (e) {}
    }
    function getBaseUrl() {
        var u = lsGet(URL_KEY);
        if (!u) {
            try {
                var aiCfg = JSON.parse(lsGet('nd_ai_cfg_v1') || 'null');
                if (aiCfg && typeof aiCfg.url === 'string' && /^https:\/\//.test(aiCfg.url)) u = aiCfg.url;
            } catch (e) {}
        }
        return String(u || DEFAULT_URL).replace(/\/+$/, '');
    }
    function getToken() {
        var t = String(lsGet(TOKEN_KEY) || '').trim();
        return TOKEN_RE.test(t) ? t : '';
    }
    function isLinked() { return Boolean(getToken()); }
    function setToken(tok) {
        var t = String(tok || '').trim();
        if (!TOKEN_RE.test(t)) return false;
        lsSet(TOKEN_KEY, t);
        cache = { meta: '', chunks: Object.create(null), updatedAt: 0 };
        staged = Object.create(null);
        return true;
    }
    function unlink() {
        lsDel(TOKEN_KEY);
        cache = { meta: '', chunks: Object.create(null), updatedAt: 0 };
        staged = Object.create(null);
        lastPairCode = '';
        lastPairExp = 0;
        renderSection();
    }
    function authHeaders(extra) {
        var h = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
        var tok = getToken();
        if (tok) h['X-ND-Sync-Token'] = tok;
        try {
            var initData = root && root.Telegram && root.Telegram.WebApp && root.Telegram.WebApp.initData;
            if (typeof initData === 'string' && initData) h['X-TG-Init-Data'] = initData;
        } catch (e) {}
        try {
            var aiCfg = JSON.parse(lsGet('nd_ai_cfg_v1') || 'null');
            if (aiCfg && typeof aiCfg.pin === 'string' && aiCfg.pin) h['X-ND-AI-Pin'] = aiCfg.pin;
        } catch (e) {}
        return h;
    }
    function doFetch(path, opts) {
        var fn = (root && typeof root.fetch === 'function') ? root.fetch : (typeof fetch === 'function' ? fetch : null);
        if (!fn) return Promise.reject(new Error('fetch_unavailable'));
        return fn(getBaseUrl() + path, opts).then(function(res) {
            return res.json().catch(function() { return {}; }).then(function(data) {
                if (!res.ok) {
                    var err = new Error((data && data.error) || ('http_' + res.status));
                    err.status = res.status;
                    throw err;
                }
                return data;
            });
        });
    }
    function hydrateChunks(metaStr, chunksArr) {
        cache.meta = typeof metaStr === 'string' ? metaStr : '';
        cache.chunks = Object.create(null);
        if (!cache.meta || !Array.isArray(chunksArr)) return;
        var prefix = 'nd_';
        try {
            var parsed = JSON.parse(cache.meta);
            if (parsed && typeof parsed.p === 'string' && parsed.p) prefix = parsed.p;
        } catch (e) {}
        for (var i = 0; i < chunksArr.length; i++) {
            cache.chunks[prefix + i] = String(chunksArr[i]);
        }
    }

    var adapter = {
        getItem: function(key, cb) {
            var tok = getToken();
            if (!tok) { if (cb) cb(new Error('not_linked'), null); return; }
            if (key === META_KEY) {
                doFetch('/v1/sync', { method: 'GET', headers: { 'X-ND-Sync-Token': tok } })
                    .then(function(data) {
                        cache.updatedAt = Number(data && data.updatedAt) || 0;
                        hydrateChunks(data && data.meta, data && data.chunks);
                        if (cb) cb(null, cache.meta || '');
                    })
                    .catch(function(err) { if (cb) cb(err, null); });
                return;
            }
            var val = Object.prototype.hasOwnProperty.call(cache.chunks, key) ? cache.chunks[key] : '';
            if (cb) cb(null, val);
        },
        setItem: function(key, val, cb) {
            var tok = getToken();
            if (!tok) { if (cb) cb(new Error('not_linked'), false); return; }
            if (key !== META_KEY) {
                staged[key] = String(val);
                if (cb) cb(null, true);
                return;
            }
            var metaStr = String(val || '');
            var parsed;
            try { parsed = JSON.parse(metaStr); } catch (e) { if (cb) cb(new Error('bad_meta'), false); return; }
            var n = Number(parsed && parsed.n) || 0;
            var prefix = (parsed && typeof parsed.p === 'string' && parsed.p) ? parsed.p : 'nd_';
            var arr = [];
            for (var i = 0; i < n; i++) {
                var ck = prefix + i;
                var piece = Object.prototype.hasOwnProperty.call(staged, ck) ? staged[ck] : cache.chunks[ck];
                if (typeof piece !== 'string') { if (cb) cb(new Error('missing_chunk_' + i), false); return; }
                arr.push(piece);
            }
            doFetch('/v1/sync', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'X-ND-Sync-Token': tok },
                body: JSON.stringify({ meta: metaStr, chunks: arr })
            }).then(function(data) {
                cache.updatedAt = Number(data && data.updatedAt) || Date.now();
                hydrateChunks(metaStr, arr);
                staged = Object.create(null);
                renderSection();
                if (cb) cb(null, true);
            }).catch(function(err) { if (cb) cb(err, false); });
        },
        removeItem: function(key, cb) {
            var tok = getToken();
            if (!tok) { if (cb) cb(null, true); return; }
            if (key === META_KEY) {
                doFetch('/v1/sync', { method: 'DELETE', headers: { 'X-ND-Sync-Token': tok } })
                    .then(function() {
                        cache = { meta: '', chunks: Object.create(null), updatedAt: 0 };
                        staged = Object.create(null);
                        if (cb) cb(null, true);
                    })
                    .catch(function(err) { if (cb) cb(err, false); });
                return;
            }
            delete staged[key];
            delete cache.chunks[key];
            if (cb) cb(null, true);
        },
        getKeys: function(cb) {
            var keys = Object.keys(cache.chunks);
            if (cache.meta) keys.unshift(META_KEY);
            if (cb) cb(null, keys);
        }
    };

    function getCloudStorage() { return isLinked() ? adapter : null; }

    function formatCode(c) {
        var s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return s.length === 6 ? (s.slice(0, 3) + '-' + s.slice(3)) : s;
    }

    function createPairCode() {
        return doFetch('/v1/sync/pair', { method: 'POST', headers: authHeaders(), body: '{}' })
            .then(function(data) {
                if (!data || !data.syncToken || !data.code) throw new Error('bad_pair_response');
                setToken(data.syncToken);
                lastPairCode = formatCode(data.code);
                lastPairExp = Date.now() + (Number(data.expiresIn) || 600) * 1000;
                renderSection();
                return { code: lastPairCode, syncToken: data.syncToken, expiresIn: Number(data.expiresIn) || 600 };
            });
    }

    function claimPairCode(rawCode) {
        var clean = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (clean.length !== 6) return Promise.reject(new Error('invalid_code_length'));
        return doFetch('/v1/sync/claim', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: clean })
        }).then(function(data) {
            if (!data || !data.syncToken) throw new Error('bad_claim_response');
            setToken(data.syncToken);
            lsDel('nd_cloud_base');
            renderSection();
            return { syncToken: data.syncToken };
        });
    }

    function renderSection() {
        if (typeof document === 'undefined') return;
        var st = document.getElementById('vpsSyncStatus');
        var box = document.getElementById('vpsPairCodeBox');
        var unlinkBtn = document.getElementById('vpsUnlinkBtn');
        if (!st) return;
        if (isLinked()) {
            var suffix = cache.updatedAt ? (' · синк ' + new Date(cache.updatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })) : '';
            st.textContent = '✓ Подключён общий сейв (Android ↔ Telegram)' + suffix;
        } else {
            st.textContent = 'Не подключён — получи код в Telegram и введи его на Android (или наоборот).';
        }
        if (box) {
            if (lastPairCode && Date.now() < lastPairExp) {
                box.style.display = 'flex';
                var codeEl = document.getElementById('vpsPairCodeVal');
                if (codeEl) codeEl.textContent = lastPairCode;
            } else {
                box.style.display = 'none';
            }
        }
        if (unlinkBtn) unlinkBtn.style.display = isLinked() ? '' : 'none';
    }

    return {
        isLinked: isLinked,
        getToken: getToken,
        setToken: setToken,
        unlink: unlink,
        getBaseUrl: getBaseUrl,
        getCloudStorage: getCloudStorage,
        createPairCode: createPairCode,
        claimPairCode: claimPairCode,
        formatCode: formatCode,
        renderSection: renderSection,
        getLastPairCode: function() { return lastPairCode; }
    };
});
