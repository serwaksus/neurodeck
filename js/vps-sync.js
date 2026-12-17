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

    var cache = { meta: '', chunks: Object.create(null), updatedAt: 0, encrypted: false, bytes: 0 };
    var staged = Object.create(null);
    var keyCache = Object.create(null);
    var lastPairCode = '';
    var lastPairExp = 0;

    function hasWebCrypto() {
        return Boolean(root && root.crypto && root.crypto.subtle && typeof root.crypto.getRandomValues === 'function' && typeof TextEncoder === 'function' && typeof TextDecoder === 'function');
    }
    function hexToBytes(hex) {
        var out = new Uint8Array(hex.length / 2);
        for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        return out;
    }
    function bytesToB64(bytes) {
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return (root && typeof root.btoa === 'function' ? root.btoa : btoa)(bin);
    }
    function b64ToBytes(b64) {
        var bin = (root && typeof root.atob === 'function' ? root.atob : atob)(b64);
        var out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    function deriveKey(tok) {
        if (keyCache[tok]) return keyCache[tok];
        var enc = new TextEncoder();
        var subtle = root.crypto.subtle;
        keyCache[tok] = subtle.importKey('raw', hexToBytes(tok), 'HKDF', false, ['deriveKey'])
            .then(function(baseKey) {
                return subtle.deriveKey(
                    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('neurodeck-sync-e2ee-v1'), info: enc.encode('aes-gcm-256') },
                    baseKey,
                    { name: 'AES-GCM', length: 256 },
                    false,
                    ['encrypt', 'decrypt']
                );
            })
            .catch(function(err) {
                delete keyCache[tok];
                throw err;
            });
        return keyCache[tok];
    }
    function encryptPayload(tok, metaStr, parsedMeta, arr) {
        if (!hasWebCrypto()) return Promise.resolve({ meta: metaStr, chunks: arr, encrypted: false });
        var iv = root.crypto.getRandomValues(new Uint8Array(12));
        var plain = new TextEncoder().encode(JSON.stringify({ m: metaStr, c: arr }));
        return deriveKey(tok).then(function(key) {
            return root.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plain);
        }).then(function(ctBuf) {
            var cipherStr = 'e2ee_v1:' + bytesToB64(iv) + ':' + bytesToB64(new Uint8Array(ctBuf));
            var envMeta = JSON.stringify({
                e2ee: 1,
                n: 1,
                t: Number(parsedMeta && parsedMeta.t) || Date.now(),
                id: String((parsedMeta && parsedMeta.id) || ''),
                p: 'nd_e_'
            });
            return { meta: envMeta, chunks: [cipherStr], encrypted: true };
        });
    }
    function decryptPayload(tok, metaStr, chunksArr) {
        if (!metaStr || !Array.isArray(chunksArr) || !chunksArr.length) {
            return Promise.resolve({ meta: metaStr || '', chunks: chunksArr || [], encrypted: false });
        }
        var parsed = null;
        try { parsed = JSON.parse(metaStr); } catch (e) {}
        var first = String(chunksArr[0] || '');
        if (!parsed || parsed.e2ee !== 1 || first.indexOf('e2ee_v1:') !== 0) {
            return Promise.resolve({ meta: metaStr, chunks: chunksArr, encrypted: false });
        }
        if (!hasWebCrypto()) return Promise.reject(new Error('e2ee_crypto_unavailable'));
        var parts = first.split(':');
        if (parts.length !== 3) return Promise.reject(new Error('e2ee_bad_format'));
        var iv = b64ToBytes(parts[1]);
        var ct = b64ToBytes(parts[2]);
        return deriveKey(tok).then(function(key) {
            return root.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
        }).then(function(plainBuf) {
            var decoded = JSON.parse(new TextDecoder().decode(new Uint8Array(plainBuf)));
            return { meta: String(decoded.m || ''), chunks: Array.isArray(decoded.c) ? decoded.c : [], encrypted: true };
        });
    }
    function isEncrypted() { return hasWebCrypto(); }

    function lsGet(k) {
        try { return root && root.localStorage ? root.localStorage.getItem(k) : null; } catch (e) { return null; }
    }
    function lsSet(k, v) {
        try { if (root && root.localStorage) root.localStorage.setItem(k, v); } catch (e) {}
    }
    function lsDel(k) {
        try { if (root && root.localStorage) root.localStorage.removeItem(k); } catch (e) {}
    }
    function isSafeSyncUrl(u) {
        if (typeof u !== 'string') return false;
        var s = u.trim();
        return /^https:\/\/[^/\s]+/i.test(s) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(?:\/|$)/i.test(s);
    }
    function getBaseUrl() {
        var raw = lsGet(URL_KEY);
        var u = isSafeSyncUrl(raw) ? raw.trim() : '';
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
        cache = { meta: '', chunks: Object.create(null), updatedAt: 0, encrypted: false, bytes: 0 };
        staged = Object.create(null);
        keyCache = Object.create(null);
        return true;
    }
    function unlink() {
        lsDel(TOKEN_KEY);
        cache = { meta: '', chunks: Object.create(null), updatedAt: 0, encrypted: false, bytes: 0 };
        staged = Object.create(null);
        keyCache = Object.create(null);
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
    var FETCH_TIMEOUT_MS = 12000;
    function doFetch(path, opts) {
        var fn = (root && typeof root.fetch === 'function') ? root.fetch : (typeof fetch === 'function' ? fetch : null);
        if (!fn) return Promise.reject(new Error('fetch_unavailable'));
        var reqOpts = Object.assign({}, opts || {});
        var controller = (!reqOpts.signal && typeof AbortController === 'function') ? new AbortController() : null;
        var timer = null;
        if (controller) {
            reqOpts.signal = controller.signal;
            timer = setTimeout(function() { controller.abort(); }, Number(reqOpts.timeoutMs) || FETCH_TIMEOUT_MS);
        }
        delete reqOpts.timeoutMs;
        var clear = function() { if (timer) { clearTimeout(timer); timer = null; } };
        return Promise.resolve().then(function() { return fn(getBaseUrl() + path, reqOpts); }).then(function(res) {
            return res.json().catch(function(je) {
                if (controller && controller.signal && controller.signal.aborted) {
                    var bErr = new Error('sync_timeout');
                    bErr.status = 408;
                    throw bErr;
                }
                if (je && je.name === 'AbortError') {
                    var aErr = new Error('sync_timeout');
                    aErr.status = 408;
                    throw aErr;
                }
                return {};
            }).then(function(data) {
                clear();
                if (!res.ok) {
                    var err = new Error((data && data.error) || ('http_' + res.status));
                    err.status = res.status;
                    throw err;
                }
                return data;
            }, function(err) {
                clear();
                throw err;
            });
        }, function(err) {
            clear();
            if (err && err.name === 'AbortError') {
                var tErr = new Error('sync_timeout');
                tErr.status = 408;
                throw tErr;
            }
            throw err;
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
                var reqTokG = tok;
                doFetch('/v1/sync', { method: 'GET', headers: { 'X-ND-Sync-Token': reqTokG } })
                    .then(function(data) {
                        if (getToken() !== reqTokG) throw new Error('token_changed');
                        cache.updatedAt = Number(data && data.updatedAt) || 0;
                        var rawMeta = typeof (data && data.meta) === 'string' ? data.meta : '';
                        var rawChunks = Array.isArray(data && data.chunks) ? data.chunks : [];
                        var srvBytes = Number(data && data.bytes);
                        if (Number.isFinite(srvBytes) && srvBytes >= 0) {
                            cache.bytes = srvBytes;
                        } else if (!rawMeta && !rawChunks.length) {
                            cache.bytes = 0;
                        } else {
                            var bLen = rawMeta.length;
                            for (var bi = 0; bi < rawChunks.length; bi++) bLen += String(rawChunks[bi] || '').length;
                            cache.bytes = bLen;
                        }
                        return decryptPayload(reqTokG, data && data.meta, data && data.chunks);
                    })
                    .then(function(plain) {
                        if (getToken() !== reqTokG) throw new Error('token_changed');
                        cache.encrypted = Boolean(plain && plain.encrypted);
                        hydrateChunks(plain && plain.meta, plain && plain.chunks);
                        renderSection();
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
            var n = Number(parsed && parsed.n);
            if (!Number.isInteger(n) || n < 1 || n > 200) { if (cb) cb(new Error('bad_chunk_count'), false); return; }
            var prefix = (parsed && typeof parsed.p === 'string' && parsed.p) ? parsed.p : 'nd_';
            var arr = [];
            for (var i = 0; i < n; i++) {
                var ck = prefix + i;
                var piece = Object.prototype.hasOwnProperty.call(staged, ck) ? staged[ck] : cache.chunks[ck];
                if (typeof piece !== 'string') { if (cb) cb(new Error('missing_chunk_' + i), false); return; }
                arr.push(piece);
            }
            var reqTokP = tok;
            encryptPayload(reqTokP, metaStr, parsed, arr).then(function(wire) {
                if (getToken() !== reqTokP) throw new Error('token_changed');
                return doFetch('/v1/sync', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'X-ND-Sync-Token': reqTokP },
                    body: JSON.stringify({ meta: wire.meta, chunks: wire.chunks })
                }).then(function(data) {
                    if (getToken() !== reqTokP) throw new Error('token_changed');
                    cache.updatedAt = Number(data && data.updatedAt) || Date.now();
                    cache.encrypted = Boolean(wire.encrypted);
                    var wireBytes = Number(data && data.bytes) || 0;
                    if (!(wireBytes > 0)) {
                        wireBytes = String(wire.meta || '').length;
                        for (var wi = 0; wi < wire.chunks.length; wi++) wireBytes += String(wire.chunks[wi] || '').length;
                    }
                    cache.bytes = wireBytes;
                    hydrateChunks(metaStr, arr);
                    for (var si = 0; si < arr.length; si++) {
                        var sk = prefix + si;
                        if (staged[sk] === arr[si]) delete staged[sk];
                    }
                    renderSection();
                    if (cb) cb(null, true);
                });
            }).catch(function(err) { if (cb) cb(err, false); });
        },
        removeItem: function(key, cb) {
            var tok = getToken();
            if (!tok) { if (cb) cb(null, true); return; }
            if (key === META_KEY) {
                var reqTokD = tok;
                doFetch('/v1/sync', { method: 'DELETE', headers: { 'X-ND-Sync-Token': reqTokD } })
                    .then(function() {
                        if (getToken() !== reqTokD) { if (cb) cb(new Error('token_changed'), false); return; }
                        cache = { meta: '', chunks: Object.create(null), updatedAt: 0, encrypted: false, bytes: 0 };
                        staged = Object.create(null);
                        renderSection();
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
                var newTok = data && typeof data.syncToken === 'string' ? data.syncToken.trim() : '';
                if (!TOKEN_RE.test(newTok) || !data || !data.code) throw new Error('bad_pair_response');
                if (newTok !== getToken() && !setToken(newTok)) throw new Error('bad_pair_response');
                lastPairCode = formatCode(data.code);
                lastPairExp = Date.now() + (Number(data.expiresIn) || 600) * 1000;
                renderSection();
                return { code: lastPairCode, syncToken: newTok, expiresIn: Number(data.expiresIn) || 600 };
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
            if (!data || !data.syncToken || !setToken(data.syncToken)) throw new Error('bad_claim_response');
            lsDel('nd_cloud_base');
            renderSection();
            return { syncToken: data.syncToken };
        });
    }

    function fetchSyncInfo() {
        var tok = getToken();
        if (!tok) return Promise.resolve(null);
        return doFetch('/v1/sync/info', { method: 'GET', headers: { 'X-ND-Sync-Token': tok }, timeoutMs: 8000 })
            .then(function(info) {
                if (getToken() !== tok) return null;
                if (info && (info.exists || info.hasSave)) {
                    if (Number(info.updatedAt) > cache.updatedAt) cache.updatedAt = Number(info.updatedAt);
                    if (typeof info.encrypted === 'boolean') cache.encrypted = info.encrypted;
                    var b = Number(info.bytes || info.sizeBytes) || 0;
                    if (b > 0) cache.bytes = b;
                    renderSection();
                } else if (info && info.exists === false) {
                    cache.updatedAt = 0;
                    cache.bytes = 0;
                    renderSection();
                }
                return info;
            })
            .catch(function() { return null; });
    }

    function renderSection() {
        if (typeof document === 'undefined') return;
        var st = document.getElementById('vpsSyncStatus');
        var box = document.getElementById('vpsPairCodeBox');
        var unlinkBtn = document.getElementById('vpsUnlinkBtn');
        if (!st) return;
        if (isLinked()) {
            var sizeTag = cache.bytes > 0 ? (' · ' + (cache.bytes >= 1024 ? ((cache.bytes / 1024).toFixed(1) + ' КБ') : (cache.bytes + ' Б'))) : '';
            var suffix = cache.updatedAt ? (' · синк ' + new Date(cache.updatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })) : '';
            var encTag = (cache.encrypted || hasWebCrypto()) ? ' · 🔒 E2EE' : '';
            st.textContent = '✓ Подключён общий сейв (Android ↔ Telegram)' + encTag + sizeTag + suffix;
        } else {
            st.textContent = 'Не подключён — получи код в Telegram и введи его на Android (или наоборот).';
        }
        if (box) {
            if (lastPairCode && Date.now() < lastPairExp) {
                box.hidden = false;
                box.style.display = 'flex';
                var codeEl = document.getElementById('vpsPairCodeVal');
                if (codeEl) codeEl.textContent = lastPairCode;
            } else {
                box.hidden = true;
                box.style.display = 'none';
            }
        }
        if (unlinkBtn) {
            unlinkBtn.hidden = !isLinked();
            unlinkBtn.style.display = isLinked() ? '' : 'none';
        }
    }

    return {
        isLinked: isLinked,
        isEncrypted: isEncrypted,
        getToken: getToken,
        setToken: setToken,
        unlink: unlink,
        getBaseUrl: getBaseUrl,
        getCloudStorage: getCloudStorage,
        createPairCode: createPairCode,
        claimPairCode: claimPairCode,
        formatCode: formatCode,
        fetchSyncInfo: fetchSyncInfo,
        renderSection: renderSection,
        getLastPairCode: function() { return lastPairCode; }
    };
});
