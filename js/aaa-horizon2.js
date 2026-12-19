// NeuroDeck AAA Horizon II (Waves AAA-6..AAA-10):
// - Dark Steel Foley Audio Bridge (without mutating app.js sfx* contracts)
// - Card v4 Tactile ADSR Seal Stamp, Deed -> Hero Soul-Spark Arc & 1-Tap Card Focus Siege
// - Boss Guard 3-Flank Showdown profiles & 3-Way Boss Spoils handler
// - Endgame Modular Vows («Осколки Короны», Map 2+, 0 bytes in C3 save)
// - Journal 2.0 Behavioral Telemetry & Privacy-Safe Heraldic Season Seal SVG Export
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDHorizon2 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var BOSS_DUEL_KEY = 'nd_boss_duels_v1';
    var CROWN_VOW_KEY = 'nd_crown_shards_v1';
    var SPH_OF_STAT = { str: 'body', end: 'body', agi: 'body', int: 'mind', wil: 'spirit', cha: 'ties' };
    var SPHERES = ['body', 'mind', 'spirit', 'ties'];

    var BOSS_GUARDS = {
        1:  { num: 1,  title: 'Чумные Стада Гнилоуха',   powBase: 55,  army: { t1: 12, t2: 6, t3: 2 }, terrains: ['swamp', 'plain', 'swamp'] },
        2:  { num: 2,  title: 'Болотные Тени Мглы',      powBase: 70,  army: { t1: 10, t2: 8, t3: 3 }, terrains: ['swamp', 'swamp', 'woods'] },
        3:  { num: 3,  title: 'Пепельная Стража Кузня',  powBase: 85,  army: { t2: 8, t3: 4, t4: 2 },  terrains: ['plain', 'walls', 'hill'] },
        4:  { num: 4,  title: 'Соляная Дружина Барона',  powBase: 100, army: { t2: 10, t3: 5, t4: 2 }, terrains: ['hill', 'walls', 'plain'] },
        5:  { num: 5,  title: 'Прядильщики Медных Копей', powBase: 115, army: { t2: 9, t3: 6, t4: 3 }, terrains: ['woods', 'hill', 'woods'] },
        6:  { num: 6,  title: 'Косари Житниц',           powBase: 130, army: { t2: 10, t3: 6, t4: 4 }, terrains: ['plain', 'hill', 'plain'] },
        7:  { num: 7,  title: 'Рогатая Орда Без Пастуха', powBase: 150, army: { t3: 8, t4: 5, t5: 2 }, terrains: ['plain', 'plain', 'hill'] },
        8:  { num: 8,  title: 'Авангард Прилива',        powBase: 170, army: { t3: 8, t4: 6, t5: 3 }, terrains: ['swamp', 'plain', 'woods'] },
        9:  { num: 9,  title: 'Звонари Полых Башен',     powBase: 195, army: { t3: 9, t4: 6, t5: 4 }, terrains: ['hill', 'walls', 'hill'] },
        10: { num: 10, title: 'Ледяная Фаланга Кенти',   powBase: 220, army: { t4: 8, t5: 5, t6: 2 },  terrains: ['hill', 'walls', 'woods'] },
        11: { num: 11, title: 'Гвардия Царя-Облупленного', powBase: 260, army: { t4: 9, t5: 6, t6: 3 }, terrains: ['hill', 'walls', 'hill'] }
    };

    var CROWN_VOWS = [
        { id: 'fog',      shards: 1, icon: '🌫', nameRu: 'Пелена Забвения', nameEn: 'Shroud of Oblivion', descRu: 'Сужает тактический обзор и усложняет разведку', descEn: 'Narrows tactical sightline and scouting' },
        { id: 'tithe',    shards: 1, icon: '🔥', nameRu: 'Подать Пепла',    nameEn: 'Ashen Tithe',        descRu: '−25% стартовой казны Карты 2+ (необратимо)',   descEn: '−25% starting Map 2+ treasury (irrevocable)' },
        { id: 'deadline', shards: 2, icon: '⏳', nameRu: 'Суровый Срок',    nameEn: 'Strict Crown',       descRu: 'Победа в срок сжимается с 12 до 10 недель',     descEn: 'Tightens Crown deadline from 12 to 10 weeks' }
    ];

    var audioBound = false;
    var deckBound = false;
    var gridObserver = null;
    var viewObserver = null;
    var busBound = false;
    var _memBossDuels = Object.create(null);
    var _completeTimers = Object.create(null);
    var _stampTimers = Object.create(null);
    var _chargeTimer = null;

    function ls() {
        try { return (root && root.localStorage) || (typeof localStorage !== 'undefined' ? localStorage : null); }
        catch (e) { return null; }
    }

    function getHeroObj(heroArg) {
        if (heroArg && typeof heroArg === 'object') return heroArg;
        if (root && root.HERO && typeof root.HERO === 'object') return root.HERO;
        if (typeof HERO !== 'undefined' && HERO && typeof HERO === 'object') return HERO;
        return null;
    }

    function getForgedList(forgedArg) {
        if (Array.isArray(forgedArg)) return forgedArg;
        if (root && root.NDC3 && typeof root.NDC3.forgedCards === 'function') {
            var list = root.NDC3.forgedCards();
            if (Array.isArray(list)) return list;
        }
        if (root && Array.isArray(root.FORGED)) return root.FORGED;
        if (typeof FORGED !== 'undefined' && Array.isArray(FORGED)) return FORGED;
        return [];
    }

    function safeInt(x) { return Math.max(0, Math.floor(Number(x) || 0)); }

    function normBossNum(bossNum) {
        var n = Number(bossNum);
        return (Number.isInteger(n) && n >= 1 && n <= 11) ? n : 0;
    }

    function readJson(key, fallback) {
        try {
            var box = ls();
            var raw = box ? box.getItem(key) : null;
            if (!raw) return fallback;
            var obj = JSON.parse(raw);
            return (obj && typeof obj === 'object') ? obj : fallback;
        } catch (e) { return fallback; }
    }

    function writeJson(key, obj) {
        try {
            var box = ls();
            if (!box) return false;
            box.setItem(key, JSON.stringify(obj));
            return true;
        } catch (e) { return false; }
    }

    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function isEn() {
        try { return Boolean(root && root.NDI18n && typeof root.NDI18n.isEn === 'function' && root.NDI18n.isEn()); }
        catch (e) { return false; }
    }

    function motionOk() {
        try {
            if (root && typeof root.ndMotionOk === 'function') return Boolean(root.ndMotionOk());
            var P = root && (root.NeuroDeckPerf || root.NDPerf);
            if (P && typeof P.isEco === 'function' && P.isEco()) return false;
            if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
            return true;
        } catch (e) { return false; }
    }

    // 1. Wave AAA-6: Dark Steel Foley Audio Bridge
    function bindAudioBridge() {
        if (audioBound || !root) return false;
        var map = {
            sfxForge: 'anvil',
            sfxRankUp: 'seal',
            sfxEquip: 'coin',
            sfxGoalComplete: 'parchment',
            sfxLevelUp: 'horn',
            sfxBossDefeated: 'horn'
        };
        var wrappedCount = 0;
        Object.keys(map).forEach(function(fnName) {
            var orig = root[fnName];
            if (typeof orig !== 'function') return;
            if (orig.__ndH2Wrapped) { wrappedCount++; return; }
            var foleyKind = map[fnName];
            var wrapped = function() {
                var r = orig.apply(this, arguments);
                try {
                    if (root.NDAudio && typeof root.NDAudio.foley === 'function') root.NDAudio.foley(foleyKind);
                } catch (e) {}
                return r;
            };
            wrapped.__ndH2Wrapped = true;
            root[fnName] = wrapped;
            wrappedCount++;
        });
        if (wrappedCount > 0) audioBound = true;
        return wrappedCount > 0;
    }

    // 2. Wave AAA-7: Card v4 ADSR Seal Stamp, Soul-Spark Arc & 1-Tap Card Focus Siege
    function launchSoulSpark(x0, y0, sphere) {
        if (!motionOk() || !root || !root.document || !root.document.body) return false;
        var doc = root.document;
        var safeSph = SPHERES.indexOf(sphere) >= 0 ? sphere : 'body';
        var target = doc.querySelector('#c3Moves [data-sphere="' + safeSph + '"]') ||
                     doc.querySelector('.bnav-btn[data-view="strongholds"]') ||
                     doc.querySelector('.tab[data-view="strongholds"]');
        if (!target || typeof target.getBoundingClientRect !== 'function') return false;
        var tr = target.getBoundingClientRect();
        if (tr.width === 0 && tr.height === 0) return false;
        var x1 = tr.left + tr.width / 2;
        var y1 = tr.top + tr.height / 2;
        var spark = doc.createElement('span');
        spark.className = 'nd-soul-spark';
        spark.setAttribute('data-sphere', safeSph);
        spark.setAttribute('aria-hidden', 'true');
        spark.style.left = Math.round(x0) + 'px';
        spark.style.top = Math.round(y0) + 'px';
        spark.style.setProperty('--dx', Math.round(x1 - x0) + 'px');
        spark.style.setProperty('--dy', Math.round(y1 - y0) + 'px');
        doc.body.appendChild(spark);
        setTimeout(function() {
            if (target && target.classList) {
                target.classList.add('is-charged');
                if (_chargeTimer) clearTimeout(_chargeTimer);
                _chargeTimer = setTimeout(function() { _chargeTimer = null; target.classList.remove('is-charged'); }, 420);
            }
            spark.remove();
        }, 400);
        return true;
    }

    function decorateDeckCards() {
        var doc = root && root.document;
        if (!doc) return;
        var grid = doc.getElementById('cardGrid');
        if (!grid) return;
        var c3 = (root.NDC3 && root.__ndC3Raw === undefined && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
        var M = root.NeuroDeckC3Model;
        var canFocus = Boolean(c3 && !c3.done && !(M && M.focusSiege && M.focusSiege(c3)));
        var cards = grid.querySelectorAll('.card');
        for (var i = 0; i < cards.length; i++) {
            var cardEl = cards[i];
            var done = cardEl.classList.contains('done-today') || cardEl.classList.contains('card-offday');
            var tools = cardEl.querySelector('.card-corner-actions');
            var existing = cardEl.querySelector('[data-h2="card-focus-siege"]');
            if (!tools || done || !canFocus) {
                if (existing) existing.remove();
                continue;
            }
            if (existing) continue;
            var completeBtn = cardEl.querySelector('[data-action="complete-card"]');
            var cid = completeBtn ? completeBtn.getAttribute('data-id') : null;
            if (!cid) continue;
            var btn = doc.createElement('button');
            btn.type = 'button';
            btn.className = 'card-btn card-focus-siege-btn';
            btn.setAttribute('data-h2', 'card-focus-siege');
            btn.setAttribute('data-id', cid);
            btn.setAttribute('aria-label', isEn() ? 'Focus Siege (25 min)' : 'Живая Фокус-осада (25 мин)');
            btn.title = isEn() ? 'Launch 25-min Focus Siege on Kingdom enemy walls' : 'Живая Фокус-осада (25 мин → пролом стен врага)';
            btn.textContent = '🎯';
            tools.appendChild(btn);
        }
    }

    function startCardFocusSiege(cardId) {
        if (!root || !root.NDC3 || !root.NeuroDeckC3Data || !root.NeuroDeckC3Model) return { ok: false, reason: 'no_c3' };
        var s = root.NDC3.getState();
        var D = root.NeuroDeckC3Data, M = root.NeuroDeckC3Model;
        if (!s || s.done || (M.focusSiege && M.focusSiege(s))) return { ok: false, reason: 'busy' };
        var cards = getForgedList();
        var card = cards.filter(function(c) { return c && Number(c.id) === Number(cardId); })[0];
        if (!card) return { ok: false, reason: 'card' };
        var sp = SPH_OF_STAT[card.stat] || 'body';
        var hIdx = Math.max(0, SPHERES.indexOf(sp));
        if (M.isHeroCaptive && M.isHeroCaptive(s, hIdx)) {
            hIdx = -1;
            for (var i = 0; i < 4; i++) if (!M.isHeroCaptive(s, i)) { hIdx = i; break; }
            if (hIdx < 0) return { ok: false, reason: 'captive' };
        }
        var visHostile = D.NODES.filter(function(nd) {
            return (s.seen.charAt(nd.id) === '1' || s.heroes.some(function(hr) { return hr.node === nd.id || M.ADJ[hr.node].indexOf(nd.id) >= 0; })) &&
                M.isHostile(s, nd.id);
        });
        var target = visHostile.filter(function(nd) { return nd.sphere === sp; })[0] || visHostile[0];
        if (!target) return { ok: false, reason: 'no_target' };
        var res = root.NDC3.act && root.NDC3.act.startFocusSiege ? root.NDC3.act.startFocusSiege(hIdx, target.id, card) : null;
        if (res && res.ok) {
            if (typeof root.NDC3.openFocusSiege === 'function') root.NDC3.openFocusSiege(true, 'hearth');
            else if (root.NDAudio && typeof root.NDAudio.setScene === 'function') root.NDAudio.setScene('hearth');
            decorateDeckCards();
        }
        return res || { ok: false };
    }

    function bindDeckTactile() {
        var doc = root && root.document;
        if (!doc) return;
        if (!deckBound) {
            deckBound = true;
            doc.addEventListener('click', function(ev) {
                var h2Btn = ev.target && ev.target.closest ? ev.target.closest('[data-h2]') : null;
                if (h2Btn) {
                    var act = h2Btn.getAttribute('data-h2');
                    if (act === 'card-focus-siege') {
                        ev.stopPropagation();
                        var res = startCardFocusSiege(h2Btn.getAttribute('data-id'));
                        if (!res || !res.ok) {
                            if (typeof root.showToast === 'function') root.showToast('🎯 Фокус-осада', 'Нет доступной вражеской цели или осада уже идёт', 'save');
                        }
                        return;
                    }
                    if (act === 'export-seal') {
                        downloadSeasonSeal();
                        return;
                    }
                }

                var fsBtn = ev.target && ev.target.closest ? ev.target.closest('[data-c3^="fs-"]') : null;
                if (fsBtn) {
                    setTimeout(decorateDeckCards, 60);
                    return;
                }

                var compBtn = ev.target && ev.target.closest ? ev.target.closest('[data-action="complete-card"]') : null;
                if (!compBtn) return;
                var cardEl = compBtn.closest('.card');
                if (cardEl && cardEl.classList.contains('done-today')) return;
                var sphere = (cardEl && cardEl.dataset && cardEl.dataset.sphere) || 'body';
                var rect = compBtn.getBoundingClientRect ? compBtn.getBoundingClientRect() : null;
                var cx = rect ? rect.left + rect.width / 2 : 195;
                var cy = rect ? rect.top + rect.height / 2 : 300;
                var cid = compBtn.getAttribute('data-id');
                if (cid == null) return;

                if (_completeTimers[cid]) clearTimeout(_completeTimers[cid]);
                _completeTimers[cid] = setTimeout(function() {
                    delete _completeTimers[cid];
                    decorateDeckCards();
                    if (!motionOk()) return;
                    var btns = doc.querySelectorAll('#cardGrid .card.done-today [data-action="complete-card"]');
                    var doneBtn = null;
                    for (var i = 0; i < btns.length; i++) {
                        if (btns[i].getAttribute('data-id') === cid) { doneBtn = btns[i]; break; }
                    }
                    if (!doneBtn) return;
                    var doneCardEl = doneBtn.closest('.card');
                    var seal = doneCardEl && doneCardEl.querySelector('.card-seal');
                    if (seal) {
                        seal.classList.add('is-stamped');
                        if (_stampTimers[cid]) clearTimeout(_stampTimers[cid]);
                        _stampTimers[cid] = setTimeout(function() {
                            delete _stampTimers[cid];
                            seal.classList.remove('is-stamped');
                        }, 520);
                    }
                    launchSoulSpark(cx, cy, sphere);
                }, 30);
            }, true);
        }

        var grid = doc.getElementById('cardGrid');
        if (grid && typeof MutationObserver === 'function' && !gridObserver) {
            var decTimer = null;
            gridObserver = new MutationObserver(function() {
                if (decTimer) clearTimeout(decTimer);
                decTimer = setTimeout(function() { decTimer = null; decorateDeckCards(); }, 45);
            });
            gridObserver.observe(grid, { childList: true });
            decorateDeckCards();
        }

        if (doc.body && typeof MutationObserver === 'function' && !viewObserver) {
            viewObserver = new MutationObserver(function() {
                if (doc.body.dataset && doc.body.dataset.view === 'deck') decorateDeckCards();
                if (doc.body.dataset && doc.body.dataset.view === 'inv') syncArmoryCrownBadge();
            });
            viewObserver.observe(doc.body, { attributes: true, attributeFilter: ['data-view'] });
        }

        var bus = (root && root.NDDBus) || (typeof NDDBus !== 'undefined' ? NDDBus : null);
        if (!busBound && bus && typeof bus.on === 'function') {
            busBound = true;
            bus.on('nd:state-applied', function() {
                decorateDeckCards();
                syncArmoryCrownBadge();
            });
        }
    }

    // 3. Wave AAA-8: Boss Guard Showdown & 3-Way Boss Spoils
    function getBossGuardSeal(bossNum, c3State) {
        var num = Math.max(1, Math.min(11, Number(bossNum) || 1));
        var g = BOSS_GUARDS[num] || BOSS_GUARDS[1];
        var cyc = (c3State && c3State.cyc) ? c3State.cyc : 0;
        var pow = Math.round(g.powBase * (1 + 0.15 * cyc));
        return {
            mp: (c3State && c3State.mp) || 1,
            pow: pow,
            army: Object.assign({}, g.army),
            pillar: g.title,
            terrains: g.terrains.slice(),
            external: true,
            bossNum: num
        };
    }

    function canBossDuel(bossNum) {
        var n = normBossNum(bossNum);
        if (!n) return false;
        var key = String(n);
        if (_memBossDuels[key]) return false;
        var map = readJson(BOSS_DUEL_KEY, {});
        return !Object.prototype.hasOwnProperty.call(map, key);
    }

    function recordBossDuelWin(bossNum, c3State) {
        var n = normBossNum(bossNum);
        if (!n) return { ok: false, reason: 'invalid_boss', firstWin: false, gold: 0 };
        if (!c3State || !c3State.res || c3State.done) {
            return { ok: false, reason: (c3State && c3State.done) ? 'season_done' : 'no_c3', firstWin: false, gold: 0 };
        }
        var key = String(n);
        var map = readJson(BOSS_DUEL_KEY, {});
        var firstWin = !_memBossDuels[key] && !Object.prototype.hasOwnProperty.call(map, key);
        if (!firstWin) return { ok: true, firstWin: false, gold: 0 };
        var ts = Date.now();
        map[key] = ts;
        if (!writeJson(BOSS_DUEL_KEY, map)) {
            _memBossDuels[key] = ts;
            return { ok: false, reason: 'storage_error', firstWin: false, gold: 0 };
        }
        _memBossDuels[key] = ts;
        var gold = 20;
        c3State.res.g = (Number(c3State.res.g) || 0) + gold;
        return { ok: true, firstWin: true, gold: gold };
    }

    function grantBossSpoil(choice, bossNum, opts) {
        var c3 = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
        if (choice === 'tribute') {
            if (!c3 || !c3.res || c3.done) {
                return { ok: false, reason: (c3 && c3.done) ? 'season_done' : 'no_c3', choice: 'tribute', gold: 0, res: 0, grantedGold: 0, grantedRes: 0, grantedXp: 0 };
            }
            c3.res.g = (Number(c3.res.g) || 0) + 60;
            c3.res.st = (Number(c3.res.st) || 0) + 2;
            c3.res.kn = (Number(c3.res.kn) || 0) + 2;
            c3.res.wl = (Number(c3.res.wl) || 0) + 2;
            c3.res['in'] = (Number(c3.res['in']) || 0) + 2;
            if (root.NDC3 && typeof root.NDC3.save === 'function') root.NDC3.save();
            return { ok: true, choice: 'tribute', gold: 60, res: 2, grantedGold: 60, grantedRes: 2, grantedXp: 0 };
        }
        if (choice === 'insight') {
            var grantedXp = 0, grantedGold = 0;
            if (!(opts && opts.skipXp)) {
                var h = getHeroObj();
                if (h) {
                    h.xp = (Number(h.xp) || 0) + 150;
                    h.totalXp = (Number(h.totalXp) || 0) + 150;
                    grantedXp = 150;
                    if (root && typeof root.recordXpEvent === 'function') root.recordXpEvent(150);
                    if (root && typeof root.checkHeroLevelUp === 'function') root.checkHeroLevelUp();
                    if (root && typeof root.updateHeroUI === 'function') root.updateHeroUI();
                }
            }
            if (c3 && c3.res && !c3.done) {
                c3.res.g = (Number(c3.res.g) || 0) + 30;
                grantedGold = 30;
                if (root.NDC3 && typeof root.NDC3.save === 'function') root.NDC3.save();
            }
            var okInsight = Boolean((opts && opts.skipXp) || grantedXp > 0 || grantedGold > 0);
            return { ok: okInsight, choice: 'insight', xp: grantedXp, gold: grantedGold, grantedXp: grantedXp, grantedGold: grantedGold, grantedRes: 0 };
        }
        return { ok: false, reason: 'unknown', grantedGold: 0, grantedRes: 0, grantedXp: 0 };
    }

    // 4. Wave AAA-10: Endgame Modular Vows («Осколки Короны», Map 2+)
    function readVowState() {
        var st = readJson(CROWN_VOW_KEY, null);
        if (!st || typeof st !== 'object') return { activeByMp: {}, wonShards: 0, wonMaps: {} };
        if (!st.activeByMp || typeof st.activeByMp !== 'object') st.activeByMp = {};
        if (!st.wonMaps || typeof st.wonMaps !== 'object') st.wonMaps = {};
        st.wonShards = Math.max(0, Math.floor(Number(st.wonShards) || 0));
        return st;
    }

    function getActiveVows(mp) {
        var st = readVowState();
        var list = st.activeByMp[String(mp || 1)];
        return Array.isArray(list) ? list.slice() : [];
    }

    function totalCrownShards() { return readVowState().wonShards; }

    function toggleVow(mp, vowId, c3State) {
        var mNum = Number(mp) || 1;
        if (mNum < 2 || !c3State || c3State.done || (c3State.wk || 0) > 0) return { ok: false, reason: 'locked' };
        var vow = CROWN_VOWS.filter(function(v) { return v.id === vowId; })[0];
        if (!vow) return { ok: false, reason: 'invalid' };
        var st = readVowState();
        var k = String(mNum);
        var arr = Array.isArray(st.activeByMp[k]) ? st.activeByMp[k].slice() : [];
        var idx = arr.indexOf(vowId);
        var titheTax = 0;
        if (idx >= 0) {
            if (vowId === 'tithe') return { ok: false, reason: 'irrevocable' };
            arr.splice(idx, 1);
        } else {
            if (vowId === 'tithe') {
                var curG = (c3State.res && Number(c3State.res.g)) || 0;
                if (curG < 10) return { ok: false, reason: 'low_gold' };
                titheTax = Math.min(curG, Math.max(10, Math.floor(curG * 0.25)));
            }
            arr.push(vowId);
        }
        st.activeByMp[k] = arr;
        if (!writeJson(CROWN_VOW_KEY, st)) return { ok: false, reason: 'storage_error' };
        if (titheTax > 0 && c3State.res) {
            c3State.res.g = Math.max(0, (Number(c3State.res.g) || 0) - titheTax);
        }
        syncArmoryCrownBadge();
        return { ok: true, active: arr, added: idx < 0, tax: titheTax };
    }

    function onMapVictory(c3State) {
        if (!c3State || !c3State.done || c3State.imfail) return { earned: 0 };
        var mNum = Number(c3State.mp) || 1;
        if (mNum < 2) return { earned: 0 };
        var st = readVowState();
        var k = String(mNum);
        if (Object.prototype.hasOwnProperty.call(st.wonMaps, k)) return { earned: 0, already: true };
        var active = Array.isArray(st.activeByMp[k]) ? st.activeByMp[k] : [];
        var wk = (c3State.victory && c3State.victory.wk) ? c3State.victory.wk : ((c3State.wk || 0) + 1);
        var earned = 0;
        active.forEach(function(vid) {
            var v = CROWN_VOWS.filter(function(x) { return x.id === vid; })[0];
            if (!v) return;
            if (vid === 'deadline' && wk > 10) return;
            earned += v.shards;
        });
        st.wonMaps[k] = earned;
        st.wonShards += earned;
        if (!writeJson(CROWN_VOW_KEY, st)) return { earned: 0, reason: 'storage_error' };
        syncArmoryCrownBadge();
        return { earned: earned, total: st.wonShards };
    }

    function vowsPanelHtml(c3State) {
        if (!c3State || (c3State.mp || 1) < 2) return '';
        var en = isEn();
        var active = getActiveVows(c3State.mp);
        var locked = Boolean(c3State.done || (c3State.wk || 0) > 0);
        if (locked && !active.length) return '';
        var btns = CROWN_VOWS.map(function(v) {
            var on = active.indexOf(v.id) >= 0;
            var dis = locked || (on && v.id === 'tithe');
            return '<button type="button" class="c3-vow-btn' + (on ? ' is-on' : '') + '" data-c3="crown-vow" data-vow="' + v.id + '"' + (dis ? ' disabled' : '') + '>' +
                '<span>' + v.icon + ' <b>' + escHtml(en ? v.nameEn : v.nameRu) + '</b> <span class="c3-vow-sh">❖' + v.shards + '</span></span>' +
                '<span class="c3-stsub">' + escHtml(en ? v.descEn : v.descRu) + '</span></button>';
        }).join('');
        var shTotal = totalCrownShards();
        var hdr = en
            ? ('❖ Crown Shards Vows (Map ' + c3State.mp + ' · Total ❖' + shTotal + ')')
            : ('❖ Обеты Осколков Короны (Карта ' + c3State.mp + ' · Всего ❖' + shTotal + ')');
        return '<div class="c3-twbox c3-vows-box" role="region" aria-label="' + escHtml(hdr) + '">' +
            '<div class="c3-twbox-h"><span>' + escHtml(hdr) + '</span><span class="c3-bmuted">' + (locked ? (en ? 'locked' : 'зафиксированы') : (en ? 'Week 1 opt-in' : 'нед. 1 · по желанию')) + '</span></div>' +
            '<div class="c3-vows-grid">' + btns + '</div></div>';
    }

    function syncArmoryCrownBadge() {
        var doc = root && root.document;
        if (!doc) return;
        var sh = totalCrownShards();
        var el = doc.getElementById('armIdentity');
        if (!el || sh <= 0) return;
        var tag = '❖ ' + sh;
        var txt = el.textContent || '';
        if (txt.indexOf('❖') >= 0) el.textContent = txt.replace(/❖\s*\d+/, tag);
        else el.textContent = (txt ? txt + ' · ' : '') + tag;
    }

    // 5. Wave AAA-10: Journal 2.0 Behavioral Telemetry & Privacy-Safe Heraldic Season Seal SVG
    function computeTelemetry60d(hero, c3State, forged) {
        var h = getHeroObj(hero);
        var hist = (h && h.cardHistory && typeof h.cardHistory === 'object') ? h.cardHistory : {};
        var keys = Object.keys(hist).filter(function(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }).sort().slice(-60);
        var full = 0, sparkSet = Object.create(null);
        keys.forEach(function(dk) {
            var row = hist[dk];
            if (!row || typeof row !== 'object') return;
            Object.keys(row).forEach(function(cid) {
                var v = row[cid];
                if (v === 'spark') sparkSet[dk + '|' + cid] = true;
                else if (v === true || v === 1 || v === 'done') full++;
            });
        });
        var cards = Array.isArray(forged) ? forged : getForgedList();
        var refKey = (root && typeof root.getMSKDayKey === 'function') ? root.getMSKDayKey() : (keys.length ? keys[keys.length - 1] : '');
        var minMs = refKey && /^\d{4}-\d{2}-\d{2}$/.test(refKey) ? (Date.parse(refKey + 'T00:00:00Z') - 60 * 86400000) : 0;
        cards.forEach(function(c) {
            if (!c || typeof c !== 'object') return;
            var cid = String(c.id == null ? '' : c.id);
            var dates = [];
            if (c.spk && typeof c.spk === 'object') {
                if (c.spk.d) dates.push(c.spk.d);
                if (c.spk.n === 2 && c.spk.p) dates.push(c.spk.p);
            }
            if (Array.isArray(c.guardDays)) {
                c.guardDays.forEach(function(gd) { dates.push(gd); });
            }
            dates.forEach(function(sd) {
                if (typeof sd !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(sd)) return;
                if (minMs && Date.parse(sd + 'T00:00:00Z') < minMs) return;
                sparkSet[sd + '|' + cid] = true;
            });
        });
        var sparks = Object.keys(sparkSet).length;
        var restDays = (c3State && Array.isArray(c3State.rest)) ? c3State.rest.length : 0;
        return { days: keys.length, full: full, sparks: sparks, restDays: restDays, shards: totalCrownShards() };
    }

    function journalEnhancementHtml(c3State, forged, hero) {
        var tel = computeTelemetry60d(getHeroObj(hero), c3State, getForgedList(forged));
        var en = isEn();
        return '<div class="nd-seal-panel">' +
            '<div class="nd-seal-meta">' +
              '<span>⚔ ' + (en ? 'Full deeds (60d)' : 'Полных дел (60д)') + ': <b>' + safeInt(tel.full) + '</b></span>' +
              '<span>⚡ ' + (en ? 'Sparks' : 'Искр') + ': <b>' + safeInt(tel.sparks) + '</b></span>' +
              '<span>🏕 ' + (en ? 'Rest' : 'Отдых') + ': <b>' + safeInt(tel.restDays) + '</b></span>' +
              '<span>❖ ' + (en ? 'Crown Shards' : 'Осколки') + ': <b>' + safeInt(tel.shards) + '</b></span>' +
            '</div>' +
            '<button type="button" class="demo-btn nd-seal-btn" data-h2="export-seal">📜 ' +
              (en ? 'Export Heraldic Season Seal (SVG)' : 'Скачать Геральдическую Печать (SVG)') +
            '</button></div>';
    }

    function buildSeasonSealSvg(c3State, forged, hero) {
        var s = c3State || (root && root.NDC3 && root.NDC3.getState ? root.NDC3.getState() : null) || {};
        var h = getHeroObj(hero) || { level: 1, totalXp: 0, bosses: { defeated: [] } };
        var cards = getForgedList(forged);
        var tel = computeTelemetry60d(h, s, cards);
        var lairs = safeInt((s.own && typeof s.own === 'string') ? [7, 15, 23, 31, 32].filter(function(i) { return s.own.charAt(i) === '1'; }).length : 0);
        var bosses = safeInt((h.bosses && Array.isArray(h.bosses.defeated)) ? h.bosses.defeated.length : 0);
        var mp = safeInt(s.mp || 1) || 1;
        var wk = safeInt(s.victory ? s.victory.wk : ((Number(s.wk) || 0) + 1)) || 1;
        var lvl = safeInt(h.level || 1) || 1;
        var totalCards = safeInt(cards.length);
        var shards = safeInt(tel.shards);
        var full = safeInt(tel.full);
        var sparks = safeInt(tel.sparks);
        // Zero personal habit or task titles are ever included in the exported SVG!
        return '<?xml version="1.0" encoding="UTF-8"?>' +
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630">' +
            '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#131622"/><stop offset="100%" stop-color="#090a0f"/></linearGradient>' +
            '<linearGradient id="gilt" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f4c896"/><stop offset="100%" stop-color="#a8793e"/></linearGradient></defs>' +
            '<rect width="1200" height="630" fill="url(#bg)"/>' +
            '<rect x="28" y="28" width="1144" height="574" rx="18" fill="none" stroke="url(#gilt)" stroke-width="3"/>' +
            '<rect x="42" y="42" width="1116" height="546" rx="12" fill="none" stroke="#2c334a" stroke-width="1"/>' +
            '<text x="600" y="122" text-anchor="middle" fill="#f4c896" font-family="Cinzel, Georgia, serif" font-size="44" letter-spacing="8">NEURODECK</text>' +
            '<text x="600" y="164" text-anchor="middle" fill="#9ca8c4" font-family="Georgia, serif" font-size="22" letter-spacing="3">HERALDIC SEASON SEAL · MAP ' + escHtml(mp) + ' · WEEK ' + escHtml(wk) + '</text>' +
            '<line x1="240" y1="198" x2="960" y2="198" stroke="#39415c" stroke-width="1.5"/>' +
            '<g font-family="Georgia, serif" text-anchor="middle">' +
              '<text x="240" y="290" fill="#9ca8c4" font-size="18">WARDEN LEVEL</text><text x="240" y="346" fill="#f4c896" font-size="46" font-weight="bold">LVL ' + escHtml(lvl) + '</text>' +
              '<text x="480" y="290" fill="#9ca8c4" font-size="18">VICE LAIRS</text><text x="480" y="346" fill="#f4c896" font-size="46" font-weight="bold">' + escHtml(lairs) + ' / 5</text>' +
              '<text x="720" y="290" fill="#9ca8c4" font-size="18">BOSSES SLAIN</text><text x="720" y="346" fill="#f4c896" font-size="46" font-weight="bold">' + escHtml(bosses) + ' / 11</text>' +
              '<text x="960" y="290" fill="#9ca8c4" font-size="18">CROWN SHARDS</text><text x="960" y="346" fill="#f4c896" font-size="46" font-weight="bold">❖ ' + escHtml(shards) + '</text>' +
            '</g>' +
            '<line x1="240" y1="414" x2="960" y2="414" stroke="#39415c" stroke-width="1.5"/>' +
            '<text x="600" y="476" text-anchor="middle" fill="#dce3f4" font-family="Georgia, serif" font-size="24">60-Day Deeds: ' + escHtml(full) + ' · Sparks: ' + escHtml(sparks) + ' · Active Vows: ' + escHtml(totalCards) + '</text>' +
            '<text x="600" y="544" text-anchor="middle" fill="#6f7a96" font-family="Georgia, serif" font-size="16">Only real deeds grant moves · Dark Steel Edition</text>' +
            '</svg>';
    }

    function downloadSeasonSeal() {
        var doc = root && root.document;
        if (!doc || typeof Blob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
        var c3 = (root.NDC3 && root.__ndC3Raw === undefined && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
        var svg = buildSeasonSealSvg(c3, getForgedList(), getHeroObj() || {});
        var blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = doc.createElement('a');
        var dk = (typeof root.getMSKDayKey === 'function') ? root.getMSKDayKey() : 'season';
        a.href = url;
        a.download = 'neurodeck-seal-' + dk + '.svg';
        doc.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function() { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
        if (typeof root.showToast === 'function') root.showToast('📜 Печать Сезона', 'SVG-карточка сохранена (без личных названий привычек)', 'save');
        return true;
    }

    function init() {
        bindAudioBridge();
        bindDeckTactile();
        syncArmoryCrownBadge();
    }

    function _resetForTests() {
        _memBossDuels = Object.create(null);
        try {
            var box = ls();
            if (box && typeof box.removeItem === 'function') {
                box.removeItem(BOSS_DUEL_KEY);
                box.removeItem(CROWN_VOW_KEY);
            }
        } catch (e) {}
    }

    if (root && root.document) {
        if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init);
        else init();
    }

    return {
        BOSS_GUARDS: BOSS_GUARDS,
        CROWN_VOWS: CROWN_VOWS,
        bindAudioBridge: bindAudioBridge,
        launchSoulSpark: launchSoulSpark,
        decorateDeckCards: decorateDeckCards,
        startCardFocusSiege: startCardFocusSiege,
        getBossGuardSeal: getBossGuardSeal,
        canBossDuel: canBossDuel,
        recordBossDuelWin: recordBossDuelWin,
        grantBossSpoil: grantBossSpoil,
        getActiveVows: getActiveVows,
        toggleVow: toggleVow,
        onMapVictory: onMapVictory,
        totalCrownShards: totalCrownShards,
        vowsPanelHtml: vowsPanelHtml,
        syncArmoryCrownBadge: syncArmoryCrownBadge,
        computeTelemetry60d: computeTelemetry60d,
        journalEnhancementHtml: journalEnhancementHtml,
        buildSeasonSealSvg: buildSeasonSealSvg,
        downloadSeasonSeal: downloadSeasonSeal,
        _resetForTests: _resetForTests
    };
});
