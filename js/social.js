// NeuroDeck Shared Front («Общий фронт») & Sealed Aid («Подмога») — Wave AAA-5 (docs/design/SOCIAL.md)
// Strictly opt-in (DEFAULT OFF), 0 bytes in C3 save, 0 PvP/chat/leaderboard, 0 AP granted (C4).
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDSocial = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var STORAGE_KEY = 'neurodeck_social';
    var FRONT_URL = 'config/social-front.v1.json';
    var MAX_CODE_LEN = 512;
    var AID_COST_G = 15;
    var MAX_REDEEM_WEEK = 3;
    var AID_EXPIRY_DAYS = 7;

    var STOPWORDS = [
        'admin', 'administrator', 'moderator', 'mod', 'system', 'root', 'support',
        'neurodeck', 'bot', 'null', 'undefined', 'fuck', 'shit', 'bitch', 'cunt',
        'бля', 'хуй', 'хуе', 'пизд', 'еба', 'ёба', 'сука', 'мраз'
    ];

    var AID_RECIPES = {
        mercs: {
            id: 'mercs', costG: AID_COST_G, unit: 't2', count: 2,
            nameRu: 'Отряд застрельщиков (+2 t2)',
            nameEn: 'Skirmisher Squad (+2 t2)'
        },
        aegis: {
            id: 'aegis', costG: AID_COST_G, fe: 2, re: 2,
            nameRu: 'Обоз укрепления (+2 ⛏ +2 ✨)',
            nameEn: 'Fortification Supply (+2 ⛏ +2 ✨)'
        },
        ration: {
            id: 'ration', costG: AID_COST_G, gold: 25,
            nameRu: 'Полковая казна (+25 💰)',
            nameEn: 'Regimental Chest (+25 💰)'
        }
    };

    var frontCache = null;
    var frontLoading = false;
    var settingsBound = false;

    function defaultState() {
        return {
            enabled: false,
            callsign: '',
            issuedDay: '',
            issuedCode: '',
            mintedNonces: [],
            redeemedWeek: '',
            redeemedIds: [],
            redeemedRecipes: [],
            claimedTiers: {}
        };
    }

    function readState() {
        var base = defaultState();
        try {
            var ls = root && root.localStorage;
            var raw = ls ? ls.getItem(STORAGE_KEY) : null;
            if (!raw) return base;
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return base;
            base.enabled = Boolean(parsed.enabled);
            if (typeof parsed.callsign === 'string') base.callsign = parsed.callsign.slice(0, 16);
            if (typeof parsed.issuedDay === 'string') base.issuedDay = parsed.issuedDay.slice(0, 10);
            if (typeof parsed.issuedCode === 'string') base.issuedCode = parsed.issuedCode.slice(0, MAX_CODE_LEN);
            if (Array.isArray(parsed.mintedNonces)) base.mintedNonces = parsed.mintedNonces.slice(-32).map(String);
            if (typeof parsed.redeemedWeek === 'string') base.redeemedWeek = parsed.redeemedWeek.slice(0, 24);
            if (Array.isArray(parsed.redeemedIds)) base.redeemedIds = parsed.redeemedIds.slice(0, 16).map(String);
            if (Array.isArray(parsed.redeemedRecipes)) base.redeemedRecipes = parsed.redeemedRecipes.slice(0, 16).map(String);
            if (parsed.claimedTiers && typeof parsed.claimedTiers === 'object' && !Array.isArray(parsed.claimedTiers)) {
                base.claimedTiers = parsed.claimedTiers;
            }
        } catch (e) {}
        return base;
    }

    function writeState(st) {
        try {
            var ls = root && root.localStorage;
            if (ls) ls.setItem(STORAGE_KEY, JSON.stringify(st));
        } catch (e) {}
    }

    function fnv1a4(str) {
        var h = 2166136261 >>> 0;
        var s = String(str || '');
        for (var i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return (h & 0xffff).toString(16).padStart(4, '0');
    }

    function toB64Url(str) {
        var bytes = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function(_, p) {
            return String.fromCharCode(parseInt(p, 16));
        });
        var b64 = (typeof btoa === 'function')
            ? btoa(bytes)
            : Buffer.from(bytes, 'binary').toString('base64');
        return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function fromB64Url(b64) {
        var s = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        var bin = (typeof atob === 'function')
            ? atob(s)
            : Buffer.from(s, 'base64').toString('binary');
        var pct = '';
        for (var i = 0; i < bin.length; i++) {
            pct += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
        }
        return decodeURIComponent(pct);
    }

    function safeText(s, maxLen) {
        return String(s || '').replace(/[<>\r\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen || 140);
    }

    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function isEn() {
        try { return Boolean(root && root.NDI18n && typeof root.NDI18n.isEn === 'function' && root.NDI18n.isEn()); }
        catch (e) { return false; }
    }

    function validateCallsign(raw) {
        var v = String(raw || '').replace(/\s+/g, ' ').trim();
        if (v.length < 3 || v.length > 16) return { ok: false, reason: 'length' };
        if (!/^[A-Za-zА-Яа-яЁё0-9 -]{3,16}$/.test(v)) return { ok: false, reason: 'chars' };
        if (!/[A-Za-zА-Яа-яЁё0-9].*[A-Za-zА-Яа-яЁё0-9]/.test(v)) return { ok: false, reason: 'alnum' };
        var low = v.toLowerCase();
        for (var i = 0; i < STOPWORDS.length; i++) {
            if (low.indexOf(STOPWORDS[i]) >= 0) return { ok: false, reason: 'stopword' };
        }
        return { ok: true, value: v };
    }

    function computeArtifactChecksum(doc) {
        if (!doc || typeof doc !== 'object') return '';
        var g = doc.goal || {};
        var tiers = Array.isArray(doc.tiers) ? doc.tiers.map(function(t) {
            return String(t && t.id || '') + ':' + Number(t && t.at || 0) + ':' + Number(t && t.rewardG || 0);
        }) : [];
        var chron = Array.isArray(doc.chronicle) ? doc.chronicle.map(function(c) {
            return String(c && c.id || '');
        }) : [];
        var canon = [
            Number(doc.schema || 0),
            String(doc.week || ''),
            String(doc.expires || ''),
            String(doc.titleRu || ''),
            String(doc.titleEn || ''),
            String(g.metric || ''),
            Number(g.target || 0),
            Number(g.current || 0),
            Number(g.participants || 0),
            tiers,
            chron
        ];
        return fnv1a4('NDF1|' + JSON.stringify(canon));
    }

    function validateArtifact(doc, nowMs) {
        if (!doc || typeof doc !== 'object' || doc.schema !== 1) return null;
        if (typeof doc.week !== 'string' || !/^\d{4}-W\d{2}$/.test(doc.week)) return null;
        if (typeof doc.expires !== 'string') return null;
        var expMs = Date.parse(doc.expires);
        if (!isFinite(expMs)) return null;
        if (typeof nowMs === 'number' && isFinite(nowMs) && expMs < nowMs) return null;
        if (!doc.goal || typeof doc.goal !== 'object') return null;
        var target = Math.floor(Number(doc.goal.target) || 0);
        var current = Math.floor(Number(doc.goal.current) || 0);
        var participants = Math.floor(Number(doc.goal.participants) || 0);
        if (target <= 0 || current < 0 || participants < 0) return null;
        if (!Array.isArray(doc.tiers) || doc.tiers.length < 1 || doc.tiers.length > 5) return null;
        if (!Array.isArray(doc.chronicle) || doc.chronicle.length < 1 || doc.chronicle.length > 6) return null;
        if (typeof doc.checksum !== 'string' || doc.checksum.toLowerCase() !== computeArtifactChecksum(doc)) return null;

        var tiers = [];
        for (var i = 0; i < doc.tiers.length; i++) {
            var t = doc.tiers[i];
            if (!t || typeof t !== 'object' || !t.id) return null;
            var at = Math.floor(Number(t.at) || 0);
            var rewardG = Math.max(5, Math.min(50, Math.floor(Number(t.rewardG) || 0)));
            if (at <= 0 || rewardG < 5) return null;
            tiers.push({
                id: safeText(t.id, 16),
                at: at,
                rewardG: rewardG,
                labelRu: safeText(t.labelRu, 64),
                labelEn: safeText(t.labelEn, 64)
            });
        }
        var chronicle = [];
        for (var j = 0; j < doc.chronicle.length; j++) {
            var c = doc.chronicle[j];
            if (!c || typeof c !== 'object' || !c.id) return null;
            if (/[<>]/.test(String(c.ru || '')) || /[<>]/.test(String(c.en || ''))) return null;
            chronicle.push({
                id: safeText(c.id, 24),
                ru: safeText(c.ru, 140),
                en: safeText(c.en, 140)
            });
        }
        return {
            schema: 1,
            week: doc.week,
            expires: doc.expires,
            titleRu: safeText(doc.titleRu, 64),
            titleEn: safeText(doc.titleEn, 64),
            goal: {
                metric: safeText(doc.goal.metric, 32),
                target: target,
                current: current,
                participants: participants
            },
            tiers: tiers,
            chronicle: chronicle,
            checksum: doc.checksum.toLowerCase()
        };
    }

    function countLairs(c3State) {
        if (!c3State || typeof c3State.own !== 'string') return 0;
        var idx = [7, 15, 23, 31, 32], cnt = 0;
        for (var i = 0; i < idx.length; i++) {
            if (c3State.own.charAt(idx[i]) === '1') cnt++;
        }
        return Math.max(0, Math.min(5, cnt));
    }

    function buildContribution(c3State, weekKey) {
        var st = readState();
        var lairs = countLairs(c3State);
        var apSum = 0;
        if (c3State && Array.isArray(c3State.apDay)) {
            for (var i = 0; i < c3State.apDay.length; i++) apSum += Math.max(0, Number(c3State.apDay[i]) || 0);
        }
        var deeds = Math.max(0, Math.min(42, Math.floor((Number(c3State && c3State.deedsToday) || 0) + apSum)));
        var wk = Math.max(0, Math.min(10, Math.floor(Number(c3State && c3State.wk) || 0)));
        var score = Math.max(0, Math.min(400, lairs * 50 + deeds * 3 + wk * 2));
        return {
            schema: 1,
            week: safeText(weekKey || (frontCache && frontCache.week) || '2026-W51', 16),
            callsign: st.callsign || 'Страж',
            lairs: lairs,
            deeds: deeds,
            score: score
        };
    }

    function localBonus(c3State) {
        var c = buildContribution(c3State);
        return Math.max(0, Math.min(12, c.lairs * 2 + (c.deeds > 0 ? 1 : 0)));
    }

    function dayKeyToEpochDay(dayKey) {
        if (typeof dayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return NaN;
        var ms = Date.parse(dayKey + 'T00:00:00Z');
        return isFinite(ms) ? Math.floor(ms / 86400000) : NaN;
    }

    function aidChecksum(rawJson) {
        return fnv1a4('NDS1|' + rawJson);
    }

    function issueAid(c3State, recipeId, dayKey, rngFn) {
        if (!c3State || c3State.done) return { ok: false, reason: 'done' };
        var rec = AID_RECIPES[recipeId];
        if (!rec) return { ok: false, reason: 'recipe' };
        var dKey = (typeof dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dayKey))
            ? dayKey
            : (typeof c3State.day === 'string' ? c3State.day : '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dKey)) return { ok: false, reason: 'day' };

        var st = readState();
        if (st.issuedDay === dKey) return { ok: false, reason: 'daily_cap' };
        if (!c3State.res || (Number(c3State.res.g) || 0) < rec.costG) return { ok: false, reason: 'gold' };

        var r = typeof rngFn === 'function' ? rngFn : Math.random;
        var nonceNum = Math.floor((r() * 0x7fffffff) >>> 0);
        var nonce = (nonceNum.toString(36) + 'nd5a9z').slice(0, 6).toLowerCase();
        var pkt = {
            v: 1,
            r: rec.id,
            c: st.callsign || 'Страж',
            d: dKey,
            n: nonce
        };
        var raw = JSON.stringify(pkt);
        var code = 'NDS1.' + toB64Url(raw) + '.' + aidChecksum(raw);

        c3State.res.g -= rec.costG;
        st.issuedDay = dKey;
        st.issuedCode = code;
        st.mintedNonces.push(nonce);
        if (st.mintedNonces.length > 32) st.mintedNonces = st.mintedNonces.slice(-32);
        writeState(st);
        return { ok: true, code: code, recipe: rec, packet: pkt };
    }

    function decodeAid(code) {
        if (typeof code !== 'string' || code.length > MAX_CODE_LEN) return null;
        var parts = code.trim().split('.');
        if (parts.length !== 3 || parts[0] !== 'NDS1' || !/^[A-Za-z0-9_-]+$/.test(parts[1]) || !/^[0-9a-f]{4}$/i.test(parts[2])) {
            return null;
        }
        try {
            var raw = fromB64Url(parts[1]);
            if (aidChecksum(raw) !== parts[2].toLowerCase()) return null;
            var obj = JSON.parse(raw);
            if (!obj || typeof obj !== 'object' || obj.v !== 1) return null;
            if (!AID_RECIPES[obj.r]) return null;
            if (typeof obj.d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.d)) return null;
            if (typeof obj.n !== 'string' || !/^[a-z0-9]{4,12}$/i.test(obj.n)) return null;
            return {
                v: 1,
                r: obj.r,
                c: safeText(obj.c || 'Страж', 16) || 'Страж',
                d: obj.d,
                n: obj.n.toLowerCase()
            };
        } catch (e) {
            return null;
        }
    }

    function redeemAid(c3State, code, heroIdx, currentDayKey, weekKey) {
        if (!c3State || c3State.done) return { ok: false, reason: 'done' };
        var pkt = decodeAid(code);
        if (!pkt) return { ok: false, reason: 'invalid' };

        var st = readState();
        if (st.mintedNonces.indexOf(pkt.n) >= 0) return { ok: false, reason: 'self' };

        var curDay = (typeof currentDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDayKey))
            ? currentDayKey
            : (typeof c3State.day === 'string' ? c3State.day : pkt.d);
        var d0 = dayKeyToEpochDay(pkt.d);
        var d1 = dayKeyToEpochDay(curDay);
        if (!isFinite(d0) || !isFinite(d1) || (d1 - d0) < -1 || (d1 - d0) > AID_EXPIRY_DAYS) {
            return { ok: false, reason: 'expired' };
        }

        var wkKey = safeText(weekKey || ((c3State.mp || 1) + ':w' + (c3State.wk || 0)), 24);
        if (st.redeemedWeek !== wkKey) {
            st.redeemedWeek = wkKey;
            st.redeemedIds = [];
            st.redeemedRecipes = [];
        }
        if (st.redeemedIds.indexOf(pkt.n) >= 0) return { ok: false, reason: 'duplicate' };
        if (st.redeemedIds.length >= MAX_REDEEM_WEEK) return { ok: false, reason: 'weekly_cap' };
        if (st.redeemedRecipes.indexOf(pkt.r) >= 0) return { ok: false, reason: 'recipe_cap' };

        var rec = AID_RECIPES[pkt.r];
        if (rec.id === 'mercs') {
            var h = Math.max(0, Math.min(3, Number(heroIdx) || 0));
            if (!c3State.heroes || !c3State.heroes[h]) return { ok: false, reason: 'hero' };
            if (!c3State.heroes[h].army) c3State.heroes[h].army = {};
            c3State.heroes[h].army[rec.unit] = Math.min(999, (Number(c3State.heroes[h].army[rec.unit]) || 0) + rec.count);
        } else if (rec.id === 'aegis') {
            if (!c3State.res) c3State.res = { g: 0, fe: 0, cr: 0, re: 0, in: 0 };
            c3State.res.fe = (Number(c3State.res.fe) || 0) + rec.fe;
            c3State.res.re = (Number(c3State.res.re) || 0) + rec.re;
        } else if (rec.id === 'ration') {
            if (!c3State.res) c3State.res = { g: 0 };
            c3State.res.g = (Number(c3State.res.g) || 0) + rec.gold;
        }

        st.redeemedIds.push(pkt.n);
        st.redeemedRecipes.push(pkt.r);
        writeState(st);
        return { ok: true, packet: pkt, recipe: rec };
    }

    function claimFrontTier(c3State, tierId) {
        var st = readState();
        if (!st.enabled || !frontCache || !c3State || c3State.done) return { ok: false, reason: 'locked' };
        var tier = null;
        for (var i = 0; i < frontCache.tiers.length; i++) {
            if (frontCache.tiers[i].id === tierId) { tier = frontCache.tiers[i]; break; }
        }
        if (!tier) return { ok: false, reason: 'tier' };
        var effCur = frontCache.goal.current + localBonus(c3State);
        if (effCur < tier.at) return { ok: false, reason: 'progress' };
        var claimKey = frontCache.week + ':' + tier.id;
        if (st.claimedTiers[claimKey]) return { ok: false, reason: 'claimed' };
        if (!c3State.res) c3State.res = { g: 0 };
        c3State.res.g = (Number(c3State.res.g) || 0) + tier.rewardG;
        st.claimedTiers[claimKey] = 1;
        writeState(st);
        return { ok: true, rewardG: tier.rewardG, tier: tier };
    }

    function isEnabled() { return readState().enabled; }
    function getCallsign() { return readState().callsign; }
    function getFront() { return frontCache; }
    function setFrontForTests(doc, nowMs) {
        frontCache = validateArtifact(doc, nowMs);
        return frontCache;
    }

    function loadFrontArtifact(force) {
        if (!force && !isEnabled()) return Promise.resolve(null);
        if (frontCache && !force) return Promise.resolve(frontCache);
        if (frontLoading) return Promise.resolve(frontCache);
        if (typeof fetch !== 'function') return Promise.resolve(null);
        frontLoading = true;
        return fetch(FRONT_URL, { credentials: 'same-origin' })
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(doc) {
                frontLoading = false;
                frontCache = validateArtifact(doc, Date.now());
                if (frontCache && root && typeof root.renderCampaign3 === 'function') {
                    try { root.renderCampaign3(); } catch (e) {}
                }
                return frontCache;
            })
            .catch(function() {
                frontLoading = false;
                return null;
            });
    }

    function setEnabled(on) {
        var st = readState();
        st.enabled = Boolean(on);
        writeState(st);
        syncSettingsDom();
        if (st.enabled) {
            loadFrontArtifact(false);
        }
        if (root && typeof root.renderCampaign3 === 'function') {
            try { root.renderCampaign3(); } catch (e) {}
        }
        return st.enabled;
    }

    function setCallsign(raw) {
        var v = validateCallsign(raw);
        if (!v.ok) return v;
        var st = readState();
        st.callsign = v.value;
        writeState(st);
        syncSettingsDom();
        return v;
    }

    function panelHtml(c3State, isOpen) {
        var st = readState();
        if (!st.enabled || !frontCache || !c3State) return '';
        var en = isEn();
        var f = frontCache;
        var contrib = buildContribution(c3State, f.week);
        var bonus = localBonus(c3State);
        var cur = f.goal.current + bonus;
        var pct = Math.max(0, Math.min(100, Math.round((cur / f.goal.target) * 100)));
        var title = en ? f.titleEn : f.titleRu;

        var tierHtml = f.tiers.map(function(t) {
            var claimKey = f.week + ':' + t.id;
            var claimed = Boolean(st.claimedTiers[claimKey]);
            var ready = cur >= t.at && !claimed && !c3State.done;
            var lbl = en ? t.labelEn : t.labelRu;
            if (claimed) return '<span class="c3-soc-tier is-done">✓ ' + escHtml(lbl) + '</span>';
            if (ready) {
                return '<button type="button" class="c3-mini c3-soc-claim" data-c3="soc-claim" data-tier="' + escHtml(t.id) + '">🎁 ' + escHtml(lbl) + '</button>';
            }
            return '<span class="c3-soc-tier">' + t.at + '/' + f.goal.target + ' · ' + escHtml(lbl) + '</span>';
        }).join('');

        var chronHtml = f.chronicle.map(function(item) {
            return '<li>' + escHtml(en ? item.en : item.ru) + '</li>';
        }).join('');

        var aidIssuedToday = st.issuedDay === c3State.day;
        var canPay = Boolean(c3State.res && c3State.res.g >= AID_COST_G && !c3State.done && !aidIssuedToday);
        var aidBtns = Object.keys(AID_RECIPES).map(function(k) {
            var r = AID_RECIPES[k];
            var lbl = en ? r.nameEn : r.nameRu;
            return '<button type="button" class="c3-mini" data-c3="soc-issue" data-recipe="' + k + '"' + (canPay ? '' : ' disabled') + '>📦 ' + escHtml(lbl) + ' (' + AID_COST_G + '💰)</button>';
        }).join('');

        var wkKey = (c3State.mp || 1) + ':w' + (c3State.wk || 0);
        var usedWk = st.redeemedWeek === wkKey ? st.redeemedIds.length : 0;
        var hdr = en ? ('🤝 Shared Front · ' + title + ' (' + pct + '%)') : ('🤝 Общий фронт · ' + title + ' (' + pct + '%)');
        var subLine = en
            ? ('Community progress: <b>' + cur + ' / ' + f.goal.target + '</b> · ' + f.goal.participants + ' wardens · Your contribution: +' + contrib.score + ' pts (no PvP)')
            : ('Общий прогресс: <b>' + cur + ' / ' + f.goal.target + '</b> · ' + f.goal.participants + ' стражей · Твой вклад: +' + contrib.score + ' очк. (без PvP)');
        var chronHdr = en ? 'Front Chronicle' : 'Летопись фронта';
        var aidHdr = en
            ? ('Sealed Aid (0 AP · ' + usedWk + '/' + MAX_REDEEM_WEEK + ' redeemed this week)')
            : ('Подмога (0 ОД · принято ' + usedWk + '/' + MAX_REDEEM_WEEK + ' за неделю)');
        var redeemLbl = en ? '🤝 Redeem Aid Code' : '🤝 Принять код подмоги';

        return '<details class="c3-facs c3-soc" data-k="social"' + (isOpen ? ' open' : '') + '>' +
            '<summary>' + escHtml(hdr) + '</summary>' +
            '<div class="c3-soc-body">' +
              '<div class="c3-dline">' + subLine + '</div>' +
              '<div class="c3-soc-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><span class="c3-soc-fill" style="width:' + pct + '%"></span></div>' +
              '<div class="c3-soc-tiers">' + tierHtml + '</div>' +
              '<div class="c3-soc-sub">' + escHtml(chronHdr) + '</div>' +
              '<ul class="c3-log c3-soc-chron">' + chronHtml + '</ul>' +
              '<div class="c3-soc-sub">' + escHtml(aidHdr) + '</div>' +
              '<div class="c3-acts c3-soc-acts">' + aidBtns +
                '<button type="button" class="c3-mini" data-c3="soc-redeem"' + (c3State.done || usedWk >= MAX_REDEEM_WEEK ? ' disabled' : '') + '>' + escHtml(redeemLbl) + '</button>' +
              '</div>' +
            '</div></details>';
    }

    function syncSettingsDom() {
        var doc = root && root.document;
        if (!doc) return;
        var st = readState();
        var en = isEn();
        var tog = doc.getElementById('socToggleBtn');
        var inp = doc.getElementById('socCallsignInput');
        var note = doc.getElementById('socStatusNote');
        if (tog) {
            tog.setAttribute('aria-pressed', st.enabled ? 'true' : 'false');
            tog.classList.toggle('primary', st.enabled);
            tog.textContent = en
                ? (st.enabled ? '🤝 Shared Front: ON' : '🤝 Shared Front: OFF')
                : (st.enabled ? '🤝 Общий фронт: Вкл' : '🤝 Общий фронт: Выкл');
        }
        if (inp && doc.activeElement !== inp && st.callsign) {
            inp.value = st.callsign;
        }
        if (note) {
            note.textContent = st.enabled
                ? (en
                    ? ('Active · Callsign: ' + (st.callsign || 'Warden') + ' · 0 bytes in save · No PvP')
                    : ('Активен · Позывной: ' + (st.callsign || 'Страж') + ' · 0 байт в сейве · без PvP'))
                : (en
                    ? 'Off by default — zero network calls, zero PvP.'
                    : 'По умолчанию выключено — 0 сетевых запросов, без PvP.');
        }
    }

    function bindSettingsDom() {
        var doc = root && root.document;
        if (!doc || settingsBound) return;
        var sec = doc.getElementById('langSocialSection');
        if (!sec) return;
        settingsBound = true;
        sec.addEventListener('click', function(ev) {
            var btn = ev.target && ev.target.closest ? ev.target.closest('[data-soc]') : null;
            if (!btn) return;
            var act = btn.dataset.soc;
            if (act === 'toggle') {
                var next = !isEnabled();
                setEnabled(next);
                if (root && typeof root.showToast === 'function') {
                    root.showToast(
                        isEn() ? '🤝 Shared Front' : '🤝 Общий фронт',
                        next
                            ? (isEn() ? 'Cooperative Front enabled in Kingdom' : 'Кооп-фронт включён в Королевстве')
                            : (isEn() ? 'Cooperative Front disabled' : 'Кооп-фронт выключен'),
                        'save'
                    );
                }
            } else if (act === 'save-callsign') {
                var inp = doc.getElementById('socCallsignInput');
                var res = setCallsign(inp ? inp.value : '');
                if (root && typeof root.showToast === 'function') {
                    root.showToast(
                        isEn() ? '🛡 Callsign' : '🛡 Позывной',
                        res.ok
                            ? ((isEn() ? 'Saved: ' : 'Сохранён: ') + res.value)
                            : (isEn() ? 'Use 3–16 letters/digits (no reserved words)' : 'Нужно 3–16 букв/цифр без спецсимволов и стоп-слов'),
                        res.ok ? 'save' : 'blood'
                    );
                }
            }
        });
        syncSettingsDom();
        if (isEnabled()) loadFrontArtifact(false);
    }

    function _resetForTests() {
        frontCache = null;
        frontLoading = false;
        try {
            var ls = root && root.localStorage;
            if (ls && typeof ls.removeItem === 'function') ls.removeItem(STORAGE_KEY);
        } catch (e) {}
    }

    if (root && root.document) {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', bindSettingsDom);
        } else {
            bindSettingsDom();
        }
    }

    return {
        STORAGE_KEY: STORAGE_KEY,
        AID_RECIPES: AID_RECIPES,
        AID_COST_G: AID_COST_G,
        MAX_REDEEM_WEEK: MAX_REDEEM_WEEK,
        AID_EXPIRY_DAYS: AID_EXPIRY_DAYS,
        isEnabled: isEnabled,
        setEnabled: setEnabled,
        getCallsign: getCallsign,
        setCallsign: setCallsign,
        validateCallsign: validateCallsign,
        computeArtifactChecksum: computeArtifactChecksum,
        validateArtifact: validateArtifact,
        loadFrontArtifact: loadFrontArtifact,
        getFront: getFront,
        setFrontForTests: setFrontForTests,
        buildContribution: buildContribution,
        claimFrontTier: claimFrontTier,
        issueAid: issueAid,
        decodeAid: decodeAid,
        redeemAid: redeemAid,
        panelHtml: panelHtml,
        syncSettingsDom: syncSettingsDom,
        bindSettingsDom: bindSettingsDom,
        _resetForTests: _resetForTests
    };
});
