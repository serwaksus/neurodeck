// NeuroDeck AI Oracle (Королевство 3.14 «Разум Твердыни»): клиент NVIDIA NIM через изолированный прокси владельца.
// 4 роли: (1) Военный Советник в Штабе, (2) Живой ИИ-Полководец/Немезида в бою, (3) Кузня привычек (перековка в 1 клик), (4) Живой Дух и Летописец.
// Инварианты: 0 ОД, 0 байт в сейве (конфиг и кэш строго в localStorage устройства), 100% офлайн-фолбек, 0 px в чистом UI без настройки.
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var CFG_KEY = 'nd_ai_cfg_v1';
    var CACHE_KEY = 'nd_ai_cache_v1';
    var DEFAULT_PROXY_URL = 'https://mail.finance-uchet.ru/nd-ai';
    var ROLES = ['advisor', 'commander', 'forge', 'spirit'];
    var LEGAL_ORDERS = {
        1: ['e_volley', 'e_flank', 'e_charge', 'e_phalanx'],
        2: ['e_rally', 'e_crush', 'e_pinch', 'e_brace'],
        3: ['e_frenzy', 'e_iron']
    };
    var QUICK_CHIPS = [
        'Нет времени днём',
        'Забываю начать',
        'Слишком высокий порог',
        'Срываюсь вечером от усталости',
        'Перекуй карточку сразу!'
    ];

    var advisorBusy = false;
    var lastAdvisorErr = '';
    var forgeEl = null;
    var forgeState = null;
    var hooks = {
        getCards: null,
        getHero: null,
        getDayKey: null,
        applyReforge: null,
        spiritSay: null,
        toast: null,
        rerender: null,
        startFocus: null
    };

    function esc(t) {
        if (root && typeof root.esc === 'function') return root.esc(String(t));
        return String(t == null ? '' : t).replace(/[&<>"]/g, function(c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    function storageGet(k) {
        try { return root && root.localStorage ? root.localStorage.getItem(k) : null; } catch (e) { return null; }
    }
    function storageSet(k, v) {
        try { if (root && root.localStorage) root.localStorage.setItem(k, v); } catch (e) {}
    }
    function storageDel(k) {
        try { if (root && root.localStorage) root.localStorage.removeItem(k); } catch (e) {}
    }

    function normalizeUrl(raw) {
        var s = String(raw || '').trim().replace(/\/+$/, '');
        if (!s) return '';
        if (/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) return s;
        if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s]*)?$/i.test(s)) return s;
        return '';
    }

    function parseSetupInput(rawUrl, rawPin) {
        var u = String(rawUrl || '').trim();
        var p = String(rawPin || '').trim();
        if (u.indexOf('|') > 0 && !p) {
            var parts = u.split('|');
            u = parts[0].trim();
            p = parts.slice(1).join('|').trim();
        }
        return { url: normalizeUrl(u), pin: p };
    }

    function defaultConfig() {
        return {
            url: '',
            pin: '',
            enabled: true,
            roles: { advisor: true, commander: true, forge: true, spirit: true }
        };
    }

    function getConfig() {
        var def = defaultConfig();
        var raw = storageGet(CFG_KEY);
        if (!raw) return def;
        try {
            var o = JSON.parse(raw);
            if (!o || typeof o !== 'object') return def;
            def.url = normalizeUrl(o.url);
            def.pin = typeof o.pin === 'string' ? o.pin.trim().slice(0, 128) : '';
            def.enabled = o.enabled !== false;
            if (o.roles && typeof o.roles === 'object') {
                ROLES.forEach(function(r) {
                    if (typeof o.roles[r] === 'boolean') def.roles[r] = o.roles[r];
                });
            }
        } catch (e) {}
        return def;
    }

    function setConfig(patch) {
        var cur = getConfig();
        if (patch && typeof patch === 'object') {
            if (typeof patch.url === 'string') cur.url = normalizeUrl(patch.url);
            if (typeof patch.pin === 'string') cur.pin = patch.pin.trim().slice(0, 128);
            if (typeof patch.enabled === 'boolean') cur.enabled = patch.enabled;
            if (patch.roles && typeof patch.roles === 'object') {
                ROLES.forEach(function(r) {
                    if (typeof patch.roles[r] === 'boolean') cur.roles[r] = patch.roles[r];
                });
            }
        }
        storageSet(CFG_KEY, JSON.stringify(cur));
        return cur;
    }

    function clearConfig() {
        storageDel(CFG_KEY);
        storageDel(CACHE_KEY);
        lastAdvisorErr = '';
        advisorBusy = false;
    }

    function getCache() {
        var raw = storageGet(CACHE_KEY);
        var def = { advisor: null, chronicle: [], weekOrder: null, lastAuth: '' };
        if (!raw) return def;
        try {
            var o = JSON.parse(raw);
            if (o && typeof o === 'object') {
                def.advisor = o.advisor && typeof o.advisor === 'object' ? o.advisor : null;
                def.chronicle = Array.isArray(o.chronicle) ? o.chronicle.slice(-6) : [];
                def.weekOrder = o.weekOrder && typeof o.weekOrder === 'object' ? o.weekOrder : null;
                def.lastAuth = typeof o.lastAuth === 'string' ? o.lastAuth : '';
            }
        } catch (e) {}
        return def;
    }

    function saveCache(c) {
        storageSet(CACHE_KEY, JSON.stringify(c));
    }

    function getTgInitData() {
        try {
            return (root && root.Telegram && root.Telegram.WebApp && typeof root.Telegram.WebApp.initData === 'string')
                ? root.Telegram.WebApp.initData : '';
        } catch (e) { return ''; }
    }

    function isNativeRuntime() {
        try {
            if (!root || !root.location) return false;
            if (root.navigator && root.navigator.webdriver) return false;
            return root.location.origin === 'https://serwaksus.github.io' || Boolean(getTgInitData());
        } catch (e) { return false; }
    }

    function effectiveUrl(cfg) {
        var c = cfg || getConfig();
        if (c.url) return c.url;
        return isNativeRuntime() ? DEFAULT_PROXY_URL : '';
    }

    function isConfigured() {
        var cfg = getConfig();
        if (!cfg.enabled) return false;
        if (cfg.url) return Boolean(cfg.pin || getTgInitData() || cfg.url === DEFAULT_PROXY_URL);
        return isNativeRuntime();
    }

    function isEnabled(role) {
        if (!isConfigured()) return false;
        var cfg = getConfig();
        return !role || cfg.roles[role] !== false;
    }

    function postOracle(role, payload, opts) {
        var o = opts || {};
        var cfg = o.config || getConfig();
        var url = effectiveUrl(cfg);
        if (!url) return Promise.reject(new Error('not_configured'));
        var tgInit = getTgInitData();
        var isNative = (url === DEFAULT_PROXY_URL);
        if (!cfg.pin && !tgInit && !isNative) return Promise.reject(new Error('no_auth'));
        var fetchFn = o.fetch || (root && root.fetch);
        if (typeof fetchFn !== 'function') return Promise.reject(new Error('no_fetch'));

        var headers = { 'Content-Type': 'application/json' };
        if (cfg.pin) headers['X-ND-AI-Pin'] = cfg.pin;
        if (tgInit) headers['X-TG-Init-Data'] = tgInit;

        var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
        var timer = null;
        if (ctrl && o.timeoutMs) {
            timer = setTimeout(function() { try { ctrl.abort(); } catch (e) {} }, o.timeoutMs);
        }

        return fetchFn(url + '/v1/oracle', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({ role: role, payload: payload || {} }),
            signal: ctrl ? ctrl.signal : undefined
        }).then(function(res) {
            if (timer) clearTimeout(timer);
            return res.json().catch(function() { return {}; }).then(function(json) {
                if (!res.ok) {
                    var err = new Error((json && json.error) || ('http_' + res.status));
                    err.status = res.status;
                    throw err;
                }
                return json;
            });
        }, function(err) {
            if (timer) clearTimeout(timer);
            throw err;
        });
    }

    function ping(overrideCfg) {
        return postOracle('ping', {}, { config: overrideCfg, timeoutMs: 8000 }).then(function(res) {
            var cache = getCache();
            cache.lastAuth = res.auth || 'ok';
            saveCache(cache);
            return res;
        });
    }

    // --- Сбор безопасного снимка кампании и карточек ---
    function readCards() {
        if (hooks.getCards) return hooks.getCards() || [];
        return (root && Array.isArray(root.CARDS)) ? root.CARDS : [];
    }
    function readHero() {
        if (hooks.getHero) return hooks.getHero();
        return (root && root.HERO) ? root.HERO : null;
    }
    function readDayKey() {
        if (hooks.getDayKey) return hooks.getDayKey();
        if (root && typeof root.getMSKDayKey === 'function') return root.getMSKDayKey();
        return new Date().toISOString().slice(0, 10);
    }

    function summarizeMirror(s, M, D) {
        if (!s || !M || typeof M.activeMirror !== 'function') return [];
        var am = M.activeMirror(s) || {};
        var sph = (D && D.SPHERES) || ['body', 'mind', 'spirit', 'ties'];
        var sphNames = (D && D.SPHERE_NAME) || { body: 'Тело', mind: 'Ум', spirit: 'Дух', ties: 'Связи' };
        var wdn = (D && D.WD_NAMES) || ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
        var out = [];
        if (am.amb && !am.amb.brk) {
            out.push({ kind: 'ambush', sphere: sphNames[sph[am.amb.f]] || '', weekday: wdn[am.amb.wd] || '' });
        }
        if (am.dom && !am.dom.brk) {
            out.push({ kind: 'domino', sphere: sphNames[sph[am.dom.f]] || '', weekday: '' });
        }
        return out;
    }

    function buildAdvisorSnapshot() {
        var s = (root && root.NDC3 && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
        var M = root && root.NeuroDeckC3Model;
        var D = root && root.NeuroDeckC3Data;
        var cards = readCards();
        var today = readDayKey();
        var hero = readHero();

        var cardList = cards.slice(0, 12).map(function(c) {
            return {
                name: String(c.name || '').slice(0, 40),
                stat: c.stat,
                rank: c.rank,
                streak: c.streak || 0,
                done: c.lastCompletedDate === today
            };
        });
        var snap = {
            day: today,
            heroLvl: hero ? (hero.level || 1) : 1,
            cardsDone: cardList.filter(function(c) { return c.done; }).length,
            cardsTotal: cardList.length,
            cards: cardList
        };
        if (s && D) {
            var bio = (M && typeof M.biomeMeta === 'function') ? M.biomeMeta(s) : null;
            var gp = (M && typeof M.ghostPace === 'function') ? M.ghostPace(s) : null;
            var facs = Array.isArray(s.fac) ? s.fac : [];
            var shadows = facs.map(function(fc) {
                if (M && typeof M.facShadow === 'function') return Math.round(M.facShadow(fc) * 10) / 10;
                return Array.isArray(fc && fc.sh) ? Math.round(fc.sh.reduce(function(a, b) { return a + b; }, 0) * 10) / 10 : 0;
            });
            var nems = Object.keys(s.nem || {}).map(function(nid) {
                var nm = s.nem[nid];
                var fn = (nm && D.FACTIONS && D.FACTIONS[nm.f]) ? D.FACTIONS[nm.f].name : 'Порок';
                return fn + ' (ур.' + ((nm && nm.lvl) || 1) + ')';
            }).slice(0, 4);
            snap.kingdom = {
                map: s.mp || 1,
                wk: (s.wk || 0) + 1,
                dayIdx: s.day || '',
                biome: bio ? bio.name : '',
                gold: s.res ? s.res.g : 0,
                debt: s.deb || 0,
                apLeft: Array.isArray(s.ap) ? s.ap.slice(0, 4) : [0, 0, 0, 0],
                shadow: shadows,
                wounds: (s.wn || []).filter(function(w) { return w && (w.d > 0 || w.need > 0); }).length,
                nemeses: nems,
                mirror: summarizeMirror(s, M, D),
                ghostDelta: gp ? gp.diff : null
            };
        }
        return snap;
    }

    function advisorSignature(snap) {
        var k = snap.kingdom || {};
        return [snap.day, snap.cardsDone, snap.cardsTotal, k.map || 0, k.wk || 0, k.gold || 0, (k.apLeft || []).join(',')].join('|');
    }

    function getCachedAdvisor() {
        var cache = getCache();
        if (!cache.advisor || !cache.advisor.data) return null;
        var today = readDayKey();
        if (cache.advisor.day !== today) return null;
        return cache.advisor;
    }

    function requestAdvisor(force) {
        if (!isEnabled('advisor') || advisorBusy) return Promise.resolve(getCachedAdvisor());
        var snap = buildAdvisorSnapshot();
        var sig = advisorSignature(snap);
        var cached = getCachedAdvisor();
        if (!force && cached && cached.sig === sig) return Promise.resolve(cached);

        advisorBusy = true;
        lastAdvisorErr = '';
        if (hooks.rerender) hooks.rerender();

        return postOracle('advisor', snap, { timeoutMs: 15000 }).then(function(res) {
            advisorBusy = false;
            var entry = {
                day: snap.day,
                sig: sig,
                ts: Date.now(),
                model: res.model || '',
                data: res.data
            };
            var cache = getCache();
            cache.advisor = entry;
            if (res.data && res.data.weekOrder && snap.kingdom) {
                cache.weekOrder = { wk: snap.kingdom.wk, map: snap.kingdom.map, text: res.data.weekOrder };
            }
            saveCache(cache);
            if (hooks.rerender) hooks.rerender();
            return entry;
        }).catch(function(err) {
            advisorBusy = false;
            lastAdvisorErr = err && err.message ? err.message : 'offline';
            if (hooks.rerender) hooks.rerender();
            return null;
        });
    }

    function matchFocusCard(focusCardName) {
        if (!focusCardName) return null;
        var needle = String(focusCardName).toLowerCase().trim();
        if (!needle) return null;
        var cards = readCards();
        for (var i = 0; i < cards.length; i++) {
            var nm = String(cards[i].name || '').toLowerCase();
            if (nm === needle || nm.indexOf(needle) >= 0 || needle.indexOf(nm) >= 0) return cards[i];
        }
        return null;
    }

    function advisorCardHtml() {
        if (!isEnabled('advisor')) return '';
        var entry = getCachedAdvisor();
        var headRight = '<button type="button" class="ndai-mini-btn" data-ndai="advisor-refresh"' + (advisorBusy ? ' disabled' : '') + '>' +
            (advisorBusy ? '⏳ …' : '🔄 Совет') + '</button>';
        if (!entry) {
            var sub = advisorBusy
                ? 'Советник анализирует твой фронт и колоду…'
                : (lastAdvisorErr ? ('Связь с советником недоступна (' + esc(lastAdvisorErr) + ') — нажми «Совет» позже.') : 'Нажми «Совет», чтобы получить тактический разбор дня от NVIDIA.');
            return '<div class="ndai-advisor"><div class="ndai-head"><b>🧠 Совет Стратега</b>' + headRight + '</div><div class="ndai-muted">' + sub + '</div></div>';
        }
        var d = entry.data || {};
        var fc = matchFocusCard(d.focusCardName);
        var focusBtn = fc ? ('<button type="button" class="ndai-action-btn" data-ndai="advisor-focus" data-cid="' + esc(fc.id) + '">🔥 Фокус-осада: ' + esc(fc.name) + '</button>') : '';
        var wkLine = d.weekOrder ? ('<div class="ndai-week">⚜ Девиз недели: <i>«' + esc(d.weekOrder) + '»</i></div>') : '';
        var mdl = entry.model ? ('<span class="ndai-mdl">' + esc(entry.model.split('/').pop()) + '</span>') : '';
        return '<div class="ndai-advisor">' +
            '<div class="ndai-head"><b>🧠 Совет Стратега ' + mdl + '</b>' + headRight + '</div>' +
            '<div class="ndai-verdict">' + esc(d.verdict || '') + '</div>' +
            '<div class="ndai-row"><b>Дело дня:</b> ' + esc(d.habitAction || '') + '</div>' +
            '<div class="ndai-row"><b>Ход на карте:</b> ' + esc(d.mapMove || '') + '</div>' +
            wkLine +
            focusBtn +
        '</div>';
    }

    // --- Роль 2: Живой ИИ-Полководец и Разум Немезиды в бою Total War ---
    function sanitizeLegalOrders(raw) {
        var out = {};
        if (!raw || typeof raw !== 'object') return out;
        [1, 2, 3].forEach(function(ph) {
            var pick = String(raw[ph] || raw[String(ph)] || '').trim();
            if (LEGAL_ORDERS[ph].indexOf(pick) >= 0) out[ph] = pick;
        });
        return out;
    }

    function buildCommanderSnapshot(bt) {
        var s = (root && root.NDC3 && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
        var M = root && root.NeuroDeckC3Model;
        var cards = readCards();
        var today = readDayKey();
        var weakCards = cards.filter(function(c) { return (c.streak || 0) === 0 || c.lastCompletedDate !== today; })
            .slice(0, 4).map(function(c) { return c.name; });
        var flP = [0, 0, 0], flE = [0, 0, 0];
        (bt.pRegs || []).forEach(function(r) { if (r.hp > 0 && !r.routed) flP[r.flank] += r.hp; });
        (bt.eRegs || []).forEach(function(r) { if (r.hp > 0 && !r.routed) flE[r.flank] += r.hp; });
        return {
            enemyProfile: bt.enemyProfile || '',
            nemesis: bt.nemesis ? { name: bt.nemesis.name, lvl: bt.nemesis.lvl, exposed: Boolean(bt.nemesisExposed) } : null,
            isCitadel: Boolean(bt.isCitadel),
            playerWalls: Boolean(bt.playerWalls),
            terrains: bt.terrains || [],
            playerFlanksHp: flP,
            enemyFlanksHp: flE,
            playerRoles: (bt.pRegs || []).map(function(r) { return r.role; }).slice(0, 6),
            enemyRoles: (bt.eRegs || []).map(function(r) { return r.role; }).slice(0, 6),
            inDebt: bt.inDebt || 0,
            starving: Boolean(bt.starving),
            wound: bt.wound ? bt.wound.name : '',
            weakCards: weakCards,
            mirror: summarizeMirror(s, M, root && root.NeuroDeckC3Data)
        };
    }

    function requestCommanderPlan(bt, onReady) {
        if (!bt || bt.mode === 'ghost' || !isEnabled('commander')) return Promise.resolve(null);
        var snap = buildCommanderSnapshot(bt);
        return postOracle('commander', snap, { timeoutMs: 7000 }).then(function(res) {
            if (!res || !res.data) return null;
            var orders = sanitizeLegalOrders(res.data.orders);
            var plan = {
                taunt: res.data.taunt || '',
                orders: orders,
                reason: res.data.reason || '',
                model: res.model || ''
            };
            bt.aiPlan = plan;
            if (Object.keys(orders).length) bt.aiOrders = orders;
            if (typeof onReady === 'function') onReady(plan);
            return plan;
        }).catch(function() { return null; });
    }

    // --- Роль 3: Кузня Привычек с ИИ («Разбор срыва → Перековка в 1 клик») ---
    function ensureForgeModal() {
        if (forgeEl || !root || !root.document) return forgeEl;
        forgeEl = root.document.createElement('div');
        forgeEl.id = 'ndAiForgeModal';
        forgeEl.className = 'ndai-modal';
        forgeEl.setAttribute('role', 'dialog');
        forgeEl.setAttribute('aria-modal', 'true');
        forgeEl.setAttribute('aria-label', 'Кузня привычек с ИИ');
        forgeEl.addEventListener('click', onForgeClick);
        forgeEl.addEventListener('submit', onForgeSubmit);
        root.document.body.appendChild(forgeEl);
        return forgeEl;
    }

    function closeForgeModal() {
        forgeState = null;
        if (forgeEl) { forgeEl.classList.remove('is-open'); forgeEl.innerHTML = ''; }
    }

    function cardMirrorContext(card) {
        var s = (root && root.NDC3 && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
        var M = root && root.NeuroDeckC3Model;
        var D = root && root.NeuroDeckC3Data;
        if (!s || !M || !D || !card) return null;
        var sp = D.SPHERE_OF_STAT && D.SPHERE_OF_STAT[card.stat];
        var si = D.SPHERES ? D.SPHERES.indexOf(sp) : -1;
        if (si < 0) return null;
        var wk = M.weakestWeekdayOf ? M.weakestWeekdayOf(s, si) : null;
        return wk ? { sphere: D.SPHERE_NAME[sp], weakestDay: D.WD_NAMES[wk.wd], slips: wk.val } : null;
    }

    function sendForgeTurn(userText) {
        if (!forgeState || forgeState.busy) return;
        if (userText) {
            forgeState.history.push({ role: 'user', text: String(userText).slice(0, 400) });
        }
        forgeState.busy = true;
        forgeState.err = '';
        renderForgeModal();

        var c = forgeState.card;
        var payload = {
            card: {
                name: c.name,
                stat: c.stat,
                rank: c.rank,
                meta: c.meta || '',
                streak: c.streak || 0,
                totalCompletions: c.totalCompletions || 0,
                schedule: c.schedule || 'ежедневно'
            },
            mirror: forgeState.mirror,
            history: forgeState.history.slice(-8)
        };
        postOracle('forge', payload, { timeoutMs: 16000 }).then(function(res) {
            if (!forgeState) return;
            forgeState.busy = false;
            var d = res && res.data;
            if (d) {
                forgeState.history.push({ role: 'assistant', text: d.reply || 'Давай перекуём эту привычку.' });
                if (d.proposal) forgeState.proposal = d.proposal;
            }
            renderForgeModal();
        }).catch(function(err) {
            if (!forgeState) return;
            forgeState.busy = false;
            forgeState.err = err && err.message ? err.message : 'offline';
            renderForgeModal();
        });
    }

    function renderForgeModal() {
        if (!forgeEl || !forgeState) return;
        var c = forgeState.card;
        var msgs = forgeState.history.map(function(m) {
            return '<div class="ndai-msg is-' + m.role + '"><b>' + (m.role === 'assistant' ? '⚒ Мастер Кузни' : 'Ты') + ':</b> ' + esc(m.text) + '</div>';
        }).join('');
        if (forgeState.busy) msgs += '<div class="ndai-msg is-assistant is-wait">⏳ Мастер Кузни обдумывает ответ…</div>';
        if (forgeState.err) msgs += '<div class="ndai-msg is-err">⚠ Нет связи с ИИ (' + esc(forgeState.err) + '). Попробуй ещё раз.</div>';

        var propHtml = '';
        if (forgeState.proposal) {
            var pr = forgeState.proposal;
            propHtml = '<div class="ndai-proposal">' +
                '<div class="ndai-prop-title">⚒ Проект перековки</div>' +
                '<div class="ndai-row"><b>Новое имя:</b> ' + esc(pr.name) + '</div>' +
                '<div class="ndai-row"><b>Формат:</b> ' + pr.duration + ' мин · ' + esc(pr.timeOfDay) + '</div>' +
                (pr.triggerRule ? '<div class="ndai-row"><b>Триггер:</b> ' + esc(pr.triggerRule) + '</div>' : '') +
                (pr.why ? '<div class="ndai-muted">' + esc(pr.why) + '</div>' : '') +
                '<button type="button" class="demo-btn primary ndai-apply-btn" data-ndai="forge-apply">⚒ Применить перековку в 1 клик</button>' +
            '</div>';
        }
        var chips = QUICK_CHIPS.map(function(txt) {
            return '<button type="button" class="ndai-chip" data-ndai="forge-chip" data-txt="' + esc(txt) + '"' + (forgeState.busy ? ' disabled' : '') + '>' + esc(txt) + '</button>';
        }).join('');
        var mirLine = forgeState.mirror
            ? (' · 🪞 Слабый день: ' + esc(forgeState.mirror.weakestDay) + ' (' + forgeState.mirror.slips + ' ср.)') : '';

        forgeEl.innerHTML = '<div class="ndai-dialog" role="document">' +
            '<div class="ndai-dhead">' +
                '<div><div class="ndai-dtitle">🧠 Кузня Привычек (ИИ)</div><div class="ndai-dsub">' + esc(c.name) + ' · ' + esc(c.meta || '') + ' · 🔥' + (c.streak || 0) + mirLine + '</div></div>' +
                '<button type="button" class="c3tw-x" data-ndai="forge-close" aria-label="Закрыть">✕</button>' +
            '</div>' +
            '<div class="ndai-chat">' + msgs + '</div>' +
            propHtml +
            '<div class="ndai-chips">' + chips + '</div>' +
            '<form class="ndai-form" data-ndai="forge-form">' +
                '<input type="text" class="ndai-input" id="ndAiForgeInput" placeholder="Что мешает делать эту привычку?" maxlength="300" autocomplete="off"' + (forgeState.busy ? ' disabled' : '') + ' />' +
                '<button type="submit" class="demo-btn primary ndai-send-btn"' + (forgeState.busy ? ' disabled' : '') + '>→</button>' +
            '</form>' +
        '</div>';
        forgeEl.classList.add('is-open');
        var chat = forgeEl.querySelector('.ndai-chat');
        if (chat) chat.scrollTop = chat.scrollHeight;
    }

    function openForgeModal(cardId) {
        if (!isEnabled('forge')) {
            if (hooks.toast) hooks.toast('🧠 ИИ не подключён', 'Открой Настройки → «ИИ-Советник NVIDIA» и подключи прокси.', 'info');
            return false;
        }
        var cards = readCards();
        var card = null;
        for (var i = 0; i < cards.length; i++) if (String(cards[i].id) === String(cardId)) { card = cards[i]; break; }
        if (!card) return false;
        ensureForgeModal();
        forgeState = {
            card: card,
            mirror: cardMirrorContext(card),
            history: [],
            proposal: null,
            busy: false,
            err: ''
        };
        sendForgeTurn('');
        return true;
    }

    function onForgeClick(ev) {
        if (ev.target === forgeEl) { closeForgeModal(); return; }
        var b = ev.target.closest('[data-ndai]');
        if (!b || b.disabled) return;
        var act = b.dataset.ndai;
        if (act === 'forge-close') { closeForgeModal(); return; }
        if (act === 'forge-chip') { sendForgeTurn(b.dataset.txt || ''); return; }
        if (act === 'forge-apply' && forgeState && forgeState.proposal) {
            var ok = hooks.applyReforge ? hooks.applyReforge(forgeState.card.id, forgeState.proposal) : false;
            if (ok !== false) closeForgeModal();
        }
    }

    function onForgeSubmit(ev) {
        ev.preventDefault();
        if (!forgeEl || !forgeState || forgeState.busy) return;
        var inp = forgeEl.querySelector('#ndAiForgeInput');
        var val = inp ? inp.value.trim() : '';
        if (!val) return;
        inp.value = '';
        sendForgeTurn(val);
    }

    // --- Роль 4: Живой Дух Подземелья и Летописец ---
    function triggerSpirit(eventType, detail, fallbackText) {
        var say = hooks.spiritSay || (root && typeof root.spiritSay === 'function' ? root.spiritSay : null);
        if (!isEnabled('spirit')) {
            if (fallbackText && say) say(fallbackText);
            return Promise.resolve(null);
        }
        var payload = { event: String(eventType || 'milestone'), detail: detail || {} };
        return postOracle('spirit', payload, { timeoutMs: 4000 }).then(function(res) {
            var line = res && res.data && res.data.line;
            if (!line) {
                if (fallbackText && say) say(fallbackText);
                return null;
            }
            if (say) say('«' + line + '»');
            var cache = getCache();
            cache.chronicle = (cache.chronicle || []).concat([{
                ts: Date.now(),
                day: readDayKey(),
                event: String(eventType || ''),
                line: line
            }]).slice(-6);
            saveCache(cache);
            return line;
        }).catch(function() {
            if (fallbackText && say) say(fallbackText);
            return null;
        });
    }

    function chronicleHtml() {
        var cache = getCache();
        var list = cache.chronicle || [];
        var wk = cache.weekOrder && cache.weekOrder.text
            ? '<div class="c3-chron-sub">⚜ Девиз недели (ИИ): <i>«' + esc(cache.weekOrder.text) + '»</i></div>' : '';
        if (!list.length && !wk) return '';
        var items = list.slice().reverse().map(function(item) {
            return '<li><span class="ndai-ch-day">' + esc(item.day || '') + '</span> «' + esc(item.line || '') + '»</li>';
        }).join('');
        return '<div class="ndai-chron-box">' +
            '<div class="c3-chron-sub"><b>🧠 Записи ИИ-Летописца</b></div>' +
            wk +
            (items ? '<ul class="ndai-chron-list">' + items + '</ul>' : '') +
        '</div>';
    }

    // --- Настройки подключения в #syncModal ---
    function syncSettingsUI() {
        if (!root || !root.document) return;
        var doc = root.document;
        var cfg = getConfig();
        var urlEl = doc.getElementById('ndAiUrl');
        var pinEl = doc.getElementById('ndAiPin');
        var stEl = doc.getElementById('ndAiStatus');
        var disBtn = doc.getElementById('ndAiToggleBtn');
        if (urlEl) urlEl.value = cfg.url || '';
        if (pinEl) pinEl.value = cfg.pin || '';
        ROLES.forEach(function(r) {
            var cb = doc.getElementById('ndAiRole_' + r);
            if (cb) cb.checked = cfg.roles[r] !== false;
        });
        if (disBtn) disBtn.textContent = cfg.enabled ? '⏸ Выключить ИИ' : '▶ Включить ИИ';
        if (stEl) {
            if (!cfg.enabled) {
                stEl.textContent = 'Отключён пользователем (офлайн-режим)';
                stEl.className = 'ndai-status';
            } else if (isConfigured()) {
                var tgBadge = getTgInitData() ? ' · Telegram' : '';
                var modeLbl = cfg.url ? 'Свой прокси' : 'Встроенный ИИ активен';
                stEl.textContent = '✅ ' + modeLbl + tgBadge;
                stEl.className = 'ndai-status is-ok';
            } else {
                stEl.textContent = 'Встроенный ИИ доступен на боевом адресе (или задай свой прокси ниже)';
                stEl.className = 'ndai-status';
            }
        }
    }

    function handleSettingsSaveTest() {
        if (!root || !root.document) return;
        var doc = root.document;
        var urlEl = doc.getElementById('ndAiUrl');
        var pinEl = doc.getElementById('ndAiPin');
        var stEl = doc.getElementById('ndAiStatus');
        var rawUrl = urlEl ? urlEl.value.trim() : '';
        var parsed = parseSetupInput(rawUrl, pinEl ? pinEl.value : '');
        if (rawUrl && !parsed.url) {
            if (stEl) { stEl.textContent = 'Нужен корректный https:// адрес прокси'; stEl.className = 'ndai-status is-err'; }
            return;
        }
        if (urlEl) urlEl.value = parsed.url;
        if (pinEl) pinEl.value = parsed.pin;
        var roles = {};
        ROLES.forEach(function(r) {
            var cb = doc.getElementById('ndAiRole_' + r);
            roles[r] = cb ? Boolean(cb.checked) : true;
        });
        var nextCfg = setConfig({ url: parsed.url, pin: parsed.pin, enabled: true, roles: roles });
        var targetUrl = effectiveUrl(nextCfg) || DEFAULT_PROXY_URL;
        if (stEl) { stEl.textContent = '⏳ Проверка связи с NVIDIA…'; stEl.className = 'ndai-status'; }
        ping(Object.assign({}, nextCfg, { url: targetUrl })).then(function(res) {
            syncSettingsUI();
            if (stEl) {
                var tgInfo = res.tgUserId ? (' · TG ID ' + res.tgUserId) : '';
                var rem = typeof res.remainingDay === 'number' ? (' · лимит ' + res.remainingDay + '/д') : '';
                stEl.textContent = '✅ Связь OK (' + (res.auth || 'ok') + tgInfo + rem + ')';
                stEl.className = 'ndai-status is-ok';
            }
            if (hooks.toast) hooks.toast('🧠 ИИ готов', 'NVIDIA NIM активен · все выбранные роли включены.', 'crit');
            if (hooks.rerender) hooks.rerender();
        }).catch(function(err) {
            if (stEl) {
                var msg = err && err.status === 401 ? 'Ошибка 401: проверь PIN или Telegram ID' : ('Ошибка: ' + (err && err.message ? err.message : 'нет связи'));
                stEl.textContent = '⚠ ' + msg;
                stEl.className = 'ndai-status is-err';
            }
        });
    }

    function handleAction(act, el) {
        if (act === 'ai-save-test') { handleSettingsSaveTest(); return true; }
        if (act === 'ai-disable') {
            var cur = getConfig();
            if (cur.enabled) {
                setConfig({ enabled: false });
                storageDel(CACHE_KEY);
                lastAdvisorErr = '';
                if (hooks.toast) hooks.toast('🧠 ИИ выключен', 'Игра перешла в чистый офлайн-режим.', 'info');
            } else {
                setConfig({ enabled: true });
                if (hooks.toast) hooks.toast('🧠 ИИ включён', 'Встроенный ИИ NVIDIA снова активен.', 'save');
            }
            syncSettingsUI();
            if (hooks.rerender) hooks.rerender();
            return true;
        }
        if (act === 'ai-toggle-role' && el) {
            var role = el.dataset.role;
            if (ROLES.indexOf(role) >= 0) {
                var patch = { roles: {} };
                patch.roles[role] = Boolean(el.checked);
                setConfig(patch);
                if (hooks.rerender) hooks.rerender();
            }
            return true;
        }
        if (act === 'ai-forge-card' && el) {
            openForgeModal(el.dataset.id);
            return true;
        }
        if (act === 'advisor-refresh') {
            requestAdvisor(true);
            return true;
        }
        if (act === 'advisor-focus' && el) {
            if (hooks.startFocus) hooks.startFocus(el.dataset.cid);
            return true;
        }
        return false;
    }

    function init(h) {
        if (h && typeof h === 'object') {
            Object.keys(h).forEach(function(k) { if (k in hooks) hooks[k] = h[k]; });
        }
        if (root && root.document) {
            root.document.addEventListener('keydown', function(ev) {
                if (ev.key === 'Escape' && forgeEl && forgeEl.classList.contains('is-open')) closeForgeModal();
            });
        }
    }

    return {
        init: init,
        getConfig: getConfig,
        setConfig: setConfig,
        clearConfig: clearConfig,
        normalizeUrl: normalizeUrl,
        parseSetupInput: parseSetupInput,
        isConfigured: isConfigured,
        isNativeRuntime: isNativeRuntime,
        DEFAULT_PROXY_URL: DEFAULT_PROXY_URL,
        isEnabled: isEnabled,
        ping: ping,
        postOracle: postOracle,
        buildAdvisorSnapshot: buildAdvisorSnapshot,
        getCachedAdvisor: getCachedAdvisor,
        requestAdvisor: requestAdvisor,
        advisorCardHtml: advisorCardHtml,
        buildCommanderSnapshot: buildCommanderSnapshot,
        requestCommanderPlan: requestCommanderPlan,
        sanitizeLegalOrders: sanitizeLegalOrders,
        openForgeModal: openForgeModal,
        closeForgeModal: closeForgeModal,
        triggerSpirit: triggerSpirit,
        chronicleHtml: chronicleHtml,
        syncSettingsUI: syncSettingsUI,
        handleAction: handleAction,
        LEGAL_ORDERS: LEGAL_ORDERS
    };
});
