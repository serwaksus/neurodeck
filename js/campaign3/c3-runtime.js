// Кампания 3.0, Ф1 — клей между чистой моделью и игрой: флаг, состояние, хуки дел/срывов/смены суток, действия UI.
// Фабрика create(env) — чтобы тестировать в Node без браузера; в браузере создаётся глобал NDC3.
// При выключенном флаге всё — no-op, состояние не создаётся и в сейв не попадает.
(function(root, factory) {
    var D = (typeof module === 'object' && module.exports) ? require('./c3-data.js') : root.NeuroDeckC3Data;
    var M = (typeof module === 'object' && module.exports) ? require('./c3-model.js') : root.NeuroDeckC3Model;
    var api = factory(D, M);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root && D && M) root.NDC3 = api.create(api.browserEnv(root));
})(typeof globalThis !== 'undefined' ? globalThis : this, function(D, M) {
    'use strict';

    var FLAG_KEY = 'nd_c3';
    var MAX_CATCHUP_DAYS = 28;
    var BACKUP_KEY = 'nd_c3_backup_v6';
    var LASTWK_KEY = 'nd_c3_lastwk';
    var TXT = { // тексты «Королевства» для app.js, не нужные до загрузки модулей (ранние — в c3-loader.js)
        h1: '💰 Золото идёт в казну Королевства: за дела и задания — до 10 в день',
        h2: '🗺 Каждое дело даёт ход герою своей сферы — трать ходы на карте',
        h3: '💰 Золото — в казну Королевства. 🗺 Дела дают ходы героям.',
        ntf: 'Каждое дело — ход героя в Королевстве.',
        ret2: 'Потом: задачи и карта Королевства.'
    };
    var HERO_ICON = { body: '⚔', mind: '📖', spirit: '🕯', ties: '🤝' };
    function plural(n, one, few, many) { var a = Math.abs(n) % 100, b = a % 10; return (a > 10 && a < 20) ? many : b === 1 ? one : (b >= 2 && b <= 4) ? few : many; }

    function browserEnv(w) {
        return {
            getFlag: function() { return true; },
            dayKey: function() { return w.getMSKDayKey(); },
            takeStash: function() { var r = w.__ndC3Raw; w.__ndC3Raw = undefined; return r; },
            takeEarly: function() { var r = w.__ndC3Early; w.__ndC3Early = null; return r; }, // срывы вчерашних суток, посчитанные до загрузки модулей
            legacySource: function() { // что осталось от твердынь 2.0 — для «Наследия» (читается один раз при создании карты)
                try {
                    var cap = 0; (typeof strongholds !== 'undefined' && strongholds ? strongholds : []).forEach(function(x) { if (x && x.captured) cap++; });
                    return { stats: typeof STATS !== 'undefined' ? STATS : {}, captured: cap, units: (typeof army !== 'undefined' && army && army.units) ? army.units : {},
                        bosses: (typeof HERO !== 'undefined' && HERO.bosses && HERO.bosses.defeated) ? HERO.bosses.defeated.length : 0,
                        seasonNum: (typeof season !== 'undefined' && season) ? season.num : 1, throne: typeof throne !== 'undefined' ? throne : 0, ascension: (typeof HERO !== 'undefined' && HERO.ascension) || 0 };
                } catch (e) { return {}; }
            },
            sphereRanks: function(sphere) { // ранги лучших карточек сферы (до 3, от сильной) — сила тактик перед боем
                var D2 = w.NeuroDeckC3Data, out = [];
                try { (typeof FORGED !== 'undefined' ? FORGED : []).forEach(function(c) { if (c && D2.SPHERE_OF_STAT[c.stat] === sphere && D2.RANKS.indexOf(c.rank) >= 0) out.push(c.rank); }); } catch (e) {}
                return out.sort(function(a, b) { return D2.RANKS.indexOf(b) - D2.RANKS.indexOf(a); }).slice(0, 3);
            },
            cardsBySphere: function() { // начатые карточки по сферам [Тело, Разум, Дух, Связи]
                var out = [0, 0, 0, 0], idx = { body: 0, mind: 1, spirit: 2, ties: 3 };
                try { (typeof FORGED !== 'undefined' ? FORGED : []).forEach(function(c) { var sp = c && c.firstCompletedAt ? w.NeuroDeckC3Data.SPHERE_OF_STAT[c.stat] : null; if (sp) out[idx[sp]]++; }); } catch (e) {}
                return out;
            },
            forgedCards: function() { // 3.10: список карточек привычек для Присяги ветеранского полка
                try {
                    return (typeof FORGED !== 'undefined' && Array.isArray(FORGED) ? FORGED : []).map(function(c) {
                        return { id: c.id, name: c.name, stat: c.stat, rank: c.rank };
                    });
                } catch (e) { return []; }
            },
            sanitize: function(raw) { return w.STATE_GUARDS ? w.STATE_GUARDS.sanitizeC3(raw) : null; },
            canBootSave: function() {
                try {
                    if (w.localStorage.getItem('neurodeck_full_save')) return true;
                    if (typeof FORGED !== 'undefined' && FORGED && FORGED.length > 0) return true;
                    return false;
                } catch (e) { return false; }
            },
            save: function() { if (typeof w.saveGameState === 'function') w.saveGameState(); },
            render: function() { if (typeof w.renderCampaign3 === 'function') w.renderCampaign3(); },
            toast: function(t, b, k) { if (typeof w.showToast === 'function') w.showToast(t, b, k || 'save'); },
            // ----- «Королевство» (3.5 Э1) -----
            backup: function(raw) { // копия состояния v6 перед чистым стартом — один раз (§9 Д2)
                try { if (w.localStorage.getItem(BACKUP_KEY) === null) w.localStorage.setItem(BACKUP_KEY, JSON.stringify(raw)); } catch (e) {}
            },
            saveLastWk: function(wk) { try { w.localStorage.setItem(LASTWK_KEY, JSON.stringify(wk)); } catch (e) {} },
            loadLastWk: function() { try { var s = w.localStorage.getItem(LASTWK_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
            clearLastWk: function() { try { w.localStorage.removeItem(LASTWK_KEY); } catch (e) {} },
            quest: function(counter, n) { try { if (typeof dqProgress === 'function') dqProgress(counter, n); } catch (e) {} }, // задания дня: найм, стройка и штурм считаются из кампании
            signal: function(text) { if (typeof w.ndC3Signal === 'function') w.ndC3Signal(text); }, // строка «дело → ход» — UI дописывает её к отклику дела
            weekly: function() { try { if (typeof scheduleModal === 'function' && typeof w.showWeeklyReport === 'function') scheduleModal(w.showWeeklyReport, 2000); } catch (e) {} },
            // Поверенные Тьмы: поток 2.0 (HERO.bosses, bossProgressTick) без изменений; здесь только чтение и «принять вызов» без проверки провинции 2.0
            bossInfo: function() {
                try {
                    ensureBossesState();
                    var B = HERO.bosses, next = null, today = w.getMSKDayKey();
                    BOSSES.forEach(function(b) { if (B.defeated.indexOf(b.num) < 0 && (!next || b.num < next.num)) next = b; });
                    var act = B.activeNum !== null ? bossOf(B.activeNum) : null;
                    function view(b) {
                        if (!b) return null;
                        var kd = (D.BOSS_TROPHY_EFFECTS && D.BOSS_TROPHY_EFFECTS[b.num]) ? D.BOSS_TROPHY_EFFECTS[b.num].label : '';
                        var escB = bossEscalation(b.num), stToday = (typeof bossTodayStats === 'function') ? bossTodayStats() : null;
                        return {
                            num: b.num, name: b.name, icon: b.icon, lore: b.lore, relic: b.artifact ? b.artifact.name : '', kDesc: kd,
                            phases: b.phases.map(function(ph) { return bossPhaseLabel(ph, escB); }),
                            phaseProg: (typeof bossPhaseProgress === 'function') ? b.phases.map(function(ph) { return bossPhaseProgress(ph, stToday, escB); }) : []
                        };
                    }
                    return { active: view(act), next: view(next), phase: act ? B.phase : 0, canToday: B.attemptDay !== today, accepted: !!act && B.attemptDay === today,
                        defeated: B.defeated.map(function(n) { var b = bossOf(n); return b ? b.name : '№' + n; }), total: BOSSES.length };
                } catch (e) { return null; }
            },
            bossStart: function(num) {
                try {
                    ensureBossesState();
                    var b = bossOf(num); if (!b) return null;
                    if (HERO.bosses.activeNum !== num) { HERO.bosses.activeNum = num; HERO.bosses.phase = 0; } // новый босс — фазы с нуля; тот же — продолжает
                    HERO.bosses.attemptDay = w.getMSKDayKey();
                    return { name: b.name, label: bossPhaseLabel(b.phases[HERO.bosses.phase], bossEscalation(num)) };
                } catch (e) { return null; }
            },
            bossTick: function() { try { if (typeof bossProgressTick === 'function') bossProgressTick(); } catch (e) {} },
            relicSource: function() {
                try {
                    return {
                        equipped: (typeof INVENTORY !== 'undefined' && INVENTORY && INVENTORY.equipped) ? INVENTORY.equipped : null,
                        bosses: (typeof HERO !== 'undefined' && HERO && HERO.bosses) ? HERO.bosses : null,
                        totem: (typeof HERO !== 'undefined' && HERO && HERO.totem) ? HERO.totem.id : null
                    };
                } catch (e) { return {}; }
            },
            refreshRelicUI: function() { try { if (typeof w.updateTotalBonuses === 'function') w.updateTotalBonuses(); } catch (e) {} }
        };
    }

    function dayDiffAdd(day, n) { var d = new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000); return d.toISOString().slice(0, 10); }
    function isMonday(day) { return new Date(Date.parse(day + 'T00:00:00Z')).getUTCDay() === 1; }
    function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

    function create(env) {
        var flag = null, state = null;
        var migrated = false;                 // в сейве лежала кампания старой версии (v6): карта начата заново
        var stashedPending = false;           // сейв подхвачен из __ndC3Raw, но догонка суток/early ещё не выполнена
        var unsavedFresh = false;             // чистая карта создана до boot() — boot() обязан её сохранить
        var replayedEarly = false;            // ранние действия из __ndC3Early применены — boot() обязан сохранить
        var needEventsOnCatalog = false;      // смена недели прошла до загрузки c3-events.v1.json — засеять события в boot()
        var hydrating = false;                // защита от рекурсии hydrate ↔ dayEnd / хуки
        var tick = { asked: 0, added: 0 };    // золото текущего дела: запрошено / зачислено под потолком дня — для строки сигнала
        var lastWk = null;                    // 3.5 Э2: события последнего большого хода (итоги планов пороков в понедельничной сводке)
        function enabled() { if (flag === null) flag = !!env.getFlag(); return flag; }
        function syncRelics(andRender) {
            if (typeof M.calcRelicBonuses !== 'function' || typeof M.setRelics !== 'function') return null;
            var src = (typeof env.relicSource === 'function') ? (env.relicSource() || {}) : {};
            var rb = M.setRelics(M.calcRelicBonuses(src.equipped, src.bosses, src.totem));
            if (andRender && enabled() && state) env.render();
            return rb;
        }
        function loadFromStash() {
            if (!state && env.takeStash) {
                var raw = env.takeStash();
                if (raw && api.load(raw)) stashedPending = true;
            }
        }
        // Аудит 2026-12-07 (P0): существующая кампания из __ndC3Raw обязана загружаться ДО обработки любого действия игрока,
        // а не только в boot() — иначе ранний клик по делу создавал новую карту недели 0 поверх недели 12.
        function hydrate(fromBoot) {
            if (hydrating) return state;
            hydrating = true;
            try {
                var hadState = !!state;
                loadFromStash();
                if (!enabled()) return null;
                syncRelics(false); // Ф3: пассивные бонусы реликвий и трофеев активны до догонки суток и действий игрока
                var early = env.takeEarly ? env.takeEarly() : null; // checkDailyReset и ранние действия до загрузки модулей
                var fresh = !state; // кампании v7 в сейве нет: карта начинается сегодня (первый запуск или чистый старт Э1)
                if (!state) {
                    var lg = (typeof env.legacySource === 'function') ? M.legacyFromV14(env.legacySource()) : null;
                    if (lg && !(lg.g || lg.a || lg.hall.some(Boolean) || lg.sk.some(Boolean) || lg.l.some(function(v) { return v > 1; }))) lg = null; // нечего переносить
                    state = M.newState(env.dayKey(), lg);
                    if (migrated || lg) state.nw = 1; // один раз показать карточку «Новая кампания» (игрок пришёл из 2.0 или из кампании v6)
                    migrated = false;
                    if (!fromBoot) unsavedFresh = true;
                }
                if (early && !fresh) {
                    early.forEach(function(e) {
                        if (e[0] === 'onSilentMisses' || e[0] === 'onTaskOverdue') api[e[0]](e[1]); // срывы вчера — не на свежую карту
                    });
                }
                if (state && (fromBoot || stashedPending || (early && !fresh))) {
                    stashedPending = false;
                    var dr = api.dayEnd(env.dayKey());
                    if (dr && dr.weekly && (!D.EVENTS || !D.EVENTS.length)) needEventsOnCatalog = true;
                }
                if (early) {
                    early.forEach(function(e) {
                        if (e[0] === 'onGold' || (e[0] === 'onSpend' && !fresh) || e[0] === 'onDeed' || e[0] === 'onHonestSkip' || e[0] === 'onUndoSkip' || e[0] === 'onCardRankUp' || e[0] === 'onCardMiss') {
                            if (typeof api[e[0]] === 'function') { api[e[0]](e[1]); replayedEarly = true; }
                        }
                    });
                }
                if (fromBoot) {
                    if (needEventsOnCatalog && state && !state.done && !state.ev && D.EVENTS && D.EVENTS.length) {
                        M.spawnEvents(state);
                        needEventsOnCatalog = false;
                        env.save();
                    }
                    if (replayedEarly || (((fresh && !hadState) || unsavedFresh) && (!env.canBootSave || env.canBootSave()))) {
                        unsavedFresh = false;
                        replayedEarly = false;
                        env.save();
                    }
                }
                if (!lastWk && env.loadLastWk && state) {
                    var lw = env.loadLastWk();
                    if (lw && lw.wk === state.wk && lw.mp === state.mp) lastWk = lw;
                }
                return state;
            } finally {
                hydrating = false;
            }
        }
        function ensure() {
            if (!enabled()) return null;
            if (hydrating) return state;
            if (!state || stashedPending) return hydrate(false);
            return state;
        }
        function addPend(target, by) {
            if (Array.isArray(by)) { for (var i = 0; i < 4; i++) target[i] += Math.max(0, Math.floor(by[i]) || 0); }
            else target[1] += Math.max(0, Math.floor(by) || 0); // число без сферы — Разум
        }
        var api = {
            enabled: enabled,
            getState: function() { loadFromStash(); return state; },
            ensure: ensure,
            serialize: function() { loadFromStash(); return state || undefined; }, // нет состояния → ключа в сейве нет (флаг никогда не включали)
            load: function(raw) {
                var s = env.sanitize(raw);
                if (s) { state = M.ensurePlans(s); migrated = false; stashedPending = false; return true; } // 3.5 Э2: сейв без планов (Э1) получает их той же функцией — без сброса
                if (raw && typeof raw === 'object' && typeof raw.v === 'number' && raw.v < 7) { // 3.5 Э1: чистый старт — состояние v6 не переносится
                    if (env.backup) env.backup(raw);
                    state = null; migrated = true; stashedPending = false; // новую карту (с бонусами наследия 2.0) создаст ensure()
                }
                return false;
            },
            reset: function() {
                state = null; migrated = false; stashedPending = false; unsavedFresh = false; replayedEarly = false; needEventsOnCatalog = false;
                tick = { asked: 0, added: 0 }; lastWk = null;
                if (env.takeStash) env.takeStash();
                if (env.takeEarly) env.takeEarly();
                if (env.clearLastWk) env.clearLastWk();
                syncRelics(false);
            },
            syncRelics: syncRelics,
            relicBonuses: function() { return syncRelics(false) || (M.getRelics ? M.getRelics() : null); },
            // ленивая загрузка: модули подгружены после старта игры — подхватить отложенный сейв (storage.js кладёт его в window.__ndC3Raw) и закрыть сутки
            boot: function() {
                hydrate(true);
                env.render();
                if (env.refreshRelicUI) env.refreshRelicUI();
            },

            // ----- хуки из app.js (все под enabled()) -----
            onDeed: function(deed) { // deed: {kind:'habit', stat, rank, cardId?} | {kind:'task', sphere?}
                if (!ensure()) return null;
                var sphere = deed.kind === 'habit' ? (D.SPHERE_OF_STAT[deed.stat] || null) : (D.SPHERES.indexOf(deed.sphere) >= 0 ? deed.sphere : 'mind');
                var r = M.applyDeed(state, { kind: deed.kind, sphere: sphere, rank: deed.rank, cardId: deed.cardId });
                tick = { asked: 0, added: 0 };
                var sig = api.signalText(r);
                if (sig && env.signal) env.signal(sig); // одна строка на дело: UI дописывает её к отклику «✅ Выполнено», вторым тостом не идёт
                if (r && r.mirrorBonus && typeof window !== 'undefined' && window.NDAI && typeof window.NDAI.triggerSpirit === 'function') {
                    window.NDAI.triggerSpirit('mirror_broken', { kind: r.mirrorBonus.kind, sphere: sphere, weekday: r.mirrorBonus.wdName || '' });
                }
                env.render();
                return r;
            },
            // срывы суток копятся по сферам (массив [Тело, Разум, Дух, Связи] или сфера/стат + число)
            onHonestSkip: function(stat) { if (!ensure()) return; var i = D.SPHERES.indexOf(D.SPHERE_OF_STAT[stat]); if (i >= 0) state.pend.h[i]++; },
            onCardMiss: function(cardId) { if (!ensure() || typeof M.onOathCardMiss !== 'function') return null; var r = M.onOathCardMiss(state, cardId); if (r) { env.save(); env.render(); } return r; },
            onCardDelete: function(cardId) { if (!ensure()) return; if (state.po && state.po.cid === cardId) { M.clearRegimentOath(state); env.save(); env.render(); } },
            forgedCards: function() { return (env && typeof env.forgedCards === 'function') ? env.forgedCards() : []; },
            cardWarBadge: function(cardId, stat) { // 3.11: живой военный бейдж прямо на карточке в «Колоде» (null на старте)
                if (!state) return null;
                var po = M.regimentOath ? M.regimentOath(state) : null;
                if (po && po.cid === cardId) {
                    var u = D.UNITS[po.tier];
                    return po.miss > 0
                        ? { cls: 'is-bad', text: '💔 Присяга: ' + (u ? u.name : po.tier) + ' (−20 духа)', tip: 'Выполни дело, чтобы вернуть верность полка' }
                        : { cls: 'is-good', text: '⚔ Присяга: ' + (u ? u.name : po.tier), tip: '+10% силы, −50% жалования, +1 XP/день' };
                }
                var sp = D.SPHERE_OF_STAT[stat], h = sp ? D.SPHERES.indexOf(sp) : -1;
                if (h >= 0) {
                    if (M.isHeroCaptive && M.isHeroCaptive(state, h)) {
                        var ciB = M.captiveInfo(state);
                        var toNm = D.HERO_NAME[D.SPHERES[ciB ? ciB.to : 0]];
                        return { cls: 'is-bad', text: '⛓ В плену → ОД: ' + toNm, tip: 'Карточка засчитывается как обычно; на время плена её ОД получает ' + toNm };
                    }
                    var w = M.heroWound ? M.heroWound(state, h) : null;
                    if (w) return { cls: 'is-heal', text: '💚 Лечит: ' + w.name + ' (' + w.need + ')', tip: 'Закрой ' + w.need + ' дела сферы, чтобы исцелить героя «' + D.HERO_NAME[sp] + '»' };
                    if (state.amb && !state.amb.brk && state.amb.f === h) {
                        return { cls: 'is-good', text: '🪞 Слом проклятия (−2 тени, +35💰)', tip: 'Твой слабый день недели! Закрой дело сферы и устрой контрзасаду Пороку' };
                    }
                    if (state.dom && !state.dom.ok && state.dom.f === h) {
                        return { cls: 'is-heal', text: '🛡 Удержи строй (Домино)', tip: 'Закрой дело сегодня, чтобы вчерашний срыв не пошёл цепочкой (−1 тень, +15💰)' };
                    }
                    var kc = M.bloodContract ? M.bloodContract(state) : null;
                    if (kc && kc.f === h) return { cls: 'is-bad', text: '🩸 Контракт ' + kc.done + '/' + (D.C.BLOOD_CONTRACT_DAYS || 3), tip: 'Чистый день без срывов приближает удар −25% по оплоту' };
                }
                return null;
            },
            warChronicleHtml: function(forgedCards) { // 3.12: Военная Летопись в «Дневнике» (0px на чистом старте до первых действий в Королевстве)
                if (!state) return '';
                var lairs = 5 - M.lairsLeft(state);
                var started = (state.mp || 1) > 1 || (state.wk || 0) > 0 || (state.log && state.log.length > 0) || lairs > 0 || (state.nemk || 0) > 0 || (state.deedsToday || 0) > 0 || (state.hof && state.hof.length > 0);
                if (!started) return '';
                var escH = function(v) { return String(v).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
                var totalArmy = 0, totalVice = 0, specs = [], scars = [];
                for (var i = 0; i < 4; i++) {
                    totalArmy += M.armyPower(state, i);
                    if (!state.fac[i].dead) totalVice += M.facPower(state, i);
                    var sp = M.heroSpec ? M.heroSpec(state, i) : null;
                    if (sp && D.HERO_SPECS && D.HERO_SPECS[D.SPHERES[i]] && D.HERO_SPECS[D.SPHERES[i]][sp]) {
                        var sm = D.HERO_SPECS[D.SPHERES[i]][sp];
                        specs.push(sm.icon + ' ' + escH(D.HERO_NAME[D.SPHERES[i]] + ': ' + sm.name));
                    }
                    var sc = M.heroScar ? M.heroScar(state, i) : null;
                    if (sc && D.HERO_SCARS && D.HERO_SCARS[sc]) {
                        scars.push(D.HERO_SCARS[sc].icon + ' ' + escH(D.HERO_SCARS[sc].name));
                    }
                }
                var bio = M.biomeMeta ? M.biomeMeta(state) : null;
                var se = M.currentSeason ? M.currentSeason(state) : null;
                var topCards = Array.isArray(forgedCards)
                    ? forgedCards.slice().filter(function(c) { return c && (c.totalCompletions || 0) > 0; }).sort(function(a, b) { return (b.totalCompletions || 0) - (a.totalCompletions || 0); }).slice(0, 3)
                    : [];
                var metaLine = 'Карта ' + (state.mp || 1) + (bio ? (' · ' + bio.icon + ' ' + escH(bio.name)) : '') + (se ? (' · ' + se.icon + ' ' + escH(se.name)) : '');
                var extra = '';
                if (specs.length) extra += '<div class="c3-chron-line"><b>Путь полководцев:</b> ' + specs.join(' · ') + '</div>';
                if (scars.length) extra += '<div class="c3-chron-line"><b>Боевые шрамы:</b> ' + scars.join(' · ') + '</div>';
                if (state.mww > 0 && D.WD_NAMES) {
                    var wonDays = D.WD_NAMES.filter(function(_, wi) { return !!(state.mww & (1 << wi)); });
                    if (wonDays.length) extra += '<div class="c3-chron-line"><b>Отвоёванные дни (Зеркало):</b> ' + wonDays.join(', ') + '</div>';
                }
                var gp = M.ghostPace ? M.ghostPace(state) : null;
                if (gp) {
                    var paceTxt = gp.diff > 0 ? ('опережаешь на +' + gp.diff) : (gp.diff < 0 ? ('отстаёшь на ' + Math.abs(gp.diff)) : 'идёте вровень');
                    extra += '<div class="c3-chron-line"><b>👤 Призрак Карты ' + gp.mp + ':</b> ' + paceTxt + (state.ghw > 0 ? (' · побед в дуэлях: ' + state.ghw) : '') + '</div>';
                }
                if (topCards.length) {
                    extra += '<div class="c3-chron-line"><b>Опора войны:</b> ' + topCards.map(function(c) { return '«' + escH(c.name) + '» (' + c.totalCompletions + ')'; }).join(' · ') + '</div>';
                }
                var aiChron = (typeof window !== 'undefined' && window.NDAI && typeof window.NDAI.chronicleHtml === 'function') ? window.NDAI.chronicleHtml() : '';
                return '<div class="st-panel c3-chron-panel">' +
                    '<div class="st-panel-title">⚔ Военная Летопись Королевства</div>' +
                    '<div class="c3-chron-sub">' + metaLine + '</div>' +
                    '<div class="c3-chron-grid">' +
                        '<div class="c3-chron-tile"><span>Логова</span><b>' + lairs + '/5</b></div>' +
                        '<div class="c3-chron-tile"><span>Неделя</span><b>' + Math.min((state.wk || 0) + 1, D.C.SEASON_WEEKS) + '/' + D.C.SEASON_WEEKS + '</b></div>' +
                        '<div class="c3-chron-tile"><span>4 Армии vs Пороки</span><b>' + totalArmy + ' / ' + totalVice + '</b></div>' +
                        '<div class="c3-chron-tile"><span>Немезиды ☠</span><b>' + (state.nemk || 0) + '</b></div>' +
                    '</div>' + extra + aiChron + '</div>';
            },
            onUndoSkip: function(stat) { if (!ensure()) return; var i = D.SPHERES.indexOf(D.SPHERE_OF_STAT[stat]); if (i >= 0) state.pend.h[i] = Math.max(0, state.pend.h[i] - 1); },
            onSilentMisses: function(by) { if (ensure()) addPend(state.pend.s, by); },
            onTaskOverdue: function(by) { if (ensure()) addPend(state.pend.o, by); },
            // «Королевство» (3.5 Э1): единая казна — золото дел и квестов (потолок дня в модели) и списания штрафов
            onGold: function(n) {
                if (!ensure()) return 0;
                var add = M.addDeedGold(state, n);
                tick.asked += Math.max(0, Math.floor(Number(n)) || 0); tick.added += add;
                env.render(); return add;
            },
            onSpend: function(n) { if (!ensure()) return 0; var take = M.spendGold(state, n); env.render(); return take; },
            // строка сигнала «дело → ход» по результату M.applyDeed (r) — текст для тоста
            signalText: function(r) {
                if (!r || !state) return '';
                var cap = D.C.AP_CAP_DAY;
                if (r.gained > 0) {
                    var sp = D.SPHERES[r.hero], origSp = (typeof r.redirectedFrom === 'number') ? D.SPHERES[r.redirectedFrom] : sp, k = D.RES_KEY[origSp];
                    var pref = (typeof r.redirectedFrom === 'number') ? ('⛓ ' + D.HERO_NAME[origSp] + ' в плену → ' + HERO_ICON[sp] + ' ' + D.HERO_NAME[sp]) : (HERO_ICON[sp] + ' ' + D.HERO_NAME[sp]);
                    return pref + ': +' + r.gained + ' ' + plural(r.gained, 'ход', 'хода', 'ходов') + ' (' + state.apDay[r.hero] + '/' + cap + ' сегодня) · +1 ' + D.RES_ICON[k] + ' ' + D.RES_NAME[k] + (r.comeback ? ' · возвращение: ходы ×2' : '') + (r.orderDone ? ' · 📜 приказ!' : '') + (r.promiseDone ? ' · 🤝 обещание!' : '') + (r.woundHealed ? ' · 💚 рана исцелена!' : '') + (r.oathBonus ? ' · ⚔ присяга полка!' : '') + (r.mirrorBonus ? (r.mirrorBonus.kind === 'ambush' ? ' · 🪞 Слом Проклятия!' : ' · 🛡 Домино сорвано!') : '');
                }
                if (r.reason !== 'cap') return '';
                if (typeof r.hero === 'number') return D.HERO_NAME[D.SPHERES[r.hero]] + ': ходы дня собраны (' + cap + '/' + cap + ') · дело растит ранг и серию';
                return 'Задачи: ходы дня собраны (' + D.C.TASK_CAP_DAY + '/' + D.C.TASK_CAP_DAY + ') · дело идёт в прогресс';
            },
            comeback: function() {
                if (!state) return null;
                return { active: state.idle >= D.C.COMEBACK_IDLE && state.deedsToday === 0, idle: state.idle || 0, towns: M.townsOwned(state) };
            },
            goldNote: function(clear) { // хвост сигнала: потолок дня срезал золото этого дела
                var s = tick.asked > tick.added ? ' · в казну +' + tick.added + ' из ' + tick.asked + ' 💰 (предел дня ' + D.C.DEED_GOLD_CAP_DAY + ')' : '';
                if (clear) tick = { asked: 0, added: 0 };
                return s;
            },
            bossInfo: function() { return (enabled() && env.bossInfo) ? env.bossInfo() : null; },
            bossDefeatedCount: function() { // 3.7 Т14: число побеждённых Поверенных Тьмы для полковых знамён
                try {
                    var bi = api.bossInfo();
                    if (bi && Array.isArray(bi.defeated)) return bi.defeated.length;
                    var rs = env.relicSource ? env.relicSource() : null;
                    if (rs && rs.bosses && Array.isArray(rs.bosses.defeated)) return rs.bosses.defeated.length;
                } catch (e) {}
                return 0;
            },
            weekPlans: function() { return lastWk ? lastWk.events : null; }, // 3.5 Э2: события последнего понедельника (массив для обратной совместимости)
            weekSummary: function() { return lastWk ? (lastWk.summary || null) : null; }, // 3.5 Э2: точный итог по каждой из 4 фракций (переживает перезагрузку)
            moves: function() { // ходы героев: получено сегодня по сферам и не потрачено всего
                if (!state) return { day: [0, 0, 0, 0], left: 0 };
                return { day: state.apDay.slice(), left: state.ap[0] + state.ap[1] + state.ap[2] + state.ap[3] };
            },
            // вставки для app.js через словарь загрузчика (ndT → ndKt): плитка панели «Сегодня», строка экрана возвращения
            txt: function(k) {
                if (TXT[k]) return TXT[k];
                if (!state) return '';
                var left = api.moves().left;
                if (k === 'tile') return '<div class="dash-stat" title="Непотраченные ходы героев Королевства"><svg class="icn" aria-hidden="true"><use href="#i-strongholds"/></svg><span>Королевство</span><b>' + left + '</b><em>' + plural(left, 'ход', 'хода', 'ходов') + '</em></div>';
                if (k === 'ret') return '💰 Казна: ' + state.res.g + ' · 🗺 Логова: ' + (5 - M.lairsLeft(state)) + '/5';
                return '';
            },
            // ранг-ап карточки — действие пользователя, модули к этому моменту загружены: буфер __ndC3Early не нужен, сейв делает сам completeCard
            onCardRankUp: function(stat) {
                if (!ensure()) return null;
                var r = M.weakenLairOnRankUp(state, D.SPHERE_OF_STAT[stat] || null);
                if (r && r.ok) env.render();
                return r;
            },
            onCombo: function(comboId) { // Ф6: Гримуар связей ↔ Королевство (0 ОД)
                if (!ensure() || typeof M.applyCombo !== 'function') return null;
                var r = M.applyCombo(state, comboId);
                if (r && r.ok) { env.save(); env.render(); }
                return r;
            },
            onGoalComplete: function(stat, goalType) { // Ф6: Цели ↔ Королевство (0 ОД)
                if (!ensure() || typeof M.applyGoalComplete !== 'function') return null;
                var sp = D.SPHERE_OF_STAT[stat] || 'mind';
                var r = M.applyGoalComplete(state, sp, goalType);
                if (r && r.ok) { env.save(); env.render(); }
                return r;
            },
            isProtectedDay: function(dayKey) { // Ф9: объявленный отдых или лазарет защищают Клятву на крови
                loadFromStash();
                if (!state) return false;
                return M.isRestDay(state, dayKey) || !!(state.lz && state.lz.on);
            },
            onBloodOathComplete: function(stat) { // Ф9: Клятва на крови ↔ Королевство (0 ОД)
                if (!ensure() || typeof M.applyBloodOathComplete !== 'function') return null;
                var sp = D.SPHERE_OF_STAT[stat] || 'body';
                var r = M.applyBloodOathComplete(state, sp);
                if (r && r.ok) { env.save(); env.render(); }
                return r;
            },
            onDailyQuest: function(resAmt) { // Ф9: Задания дня ↔ дефицитный ресурс Королевства (0 ОД)
                if (!ensure() || typeof M.applyDailyQuestReward !== 'function') return null;
                var r = M.applyDailyQuestReward(state, resAmt);
                if (r && r.ok) { env.save(); env.render(); }
                return r;
            },
            onPomodoro: function(stat) { // Ф13: Помодоро 25 мин ↔ ресурс и опыт героя сферы (0 ОД)
                if (!ensure() || typeof M.applyPomodoro !== 'function') return null;
                var sp = D.SPHERE_OF_STAT[stat] || 'mind';
                var r = M.applyPomodoro(state, sp);
                if (r && r.ok) { env.save(); env.render(); }
                return r;
            },

            // Закрывает сутки (и пропущенные дни без открытия приложения) до todayKey. Вызывается из checkDailyReset.
            dayEnd: function(todayKey) {
                if (!ensure()) return { days: 0 };
                var gap = daysBetween(state.day, todayKey), closed = 0;
                if (gap <= 0) return { days: 0 };
                if (gap > MAX_CATCHUP_DAYS) state.day = dayDiffAdd(todayKey, -MAX_CATCHUP_DAYS);
                var weekly = null, events = [];
                while (state.day < todayKey) {
                    var next = dayDiffAdd(state.day, 1), input;
                    if (closed === 0) input = { silent: state.pend.s, honest: state.pend.h, overdue: state.pend.o };
                    else input = { silent: env.cardsBySphere().map(function(n) { return Math.min(3, n); }), honest: [0, 0, 0, 0], overdue: [0, 0, 0, 0] }; // день без открытия приложения — молчание
                    state.pend = { s: [0, 0, 0, 0], h: [0, 0, 0, 0], o: [0, 0, 0, 0] };
                    M.dayEnd(state, next, input);
                    if (isMonday(next)) { weekly = M.weekEnd(state); events = events.concat(weekly.events); }
                    closed++;
                }
                // большой ход фракций: тост на самое важное (падение города, затем занятие узла), остальное — в журнале панели
                if (weekly) {
                    lastWk = { wk: state.wk, mp: state.mp, events: weekly.events, summary: weekly.summary || null };
                    if (env.saveLastWk) env.saveLastWk(lastWk);
                    if (typeof window !== 'undefined' && window.NDAI && typeof window.NDAI.triggerSpirit === 'function') {
                        window.NDAI.triggerSpirit('week_end', { wk: state.wk + 1, mp: state.mp, lairsLeft: M.lairsLeft(state) });
                    }
                }
                var pick = events.filter(function(e) { return e.kind === 'fall'; })[0] || events.filter(function(e) { return e.kind === 'siege'; })[0] || events.filter(function(e) { return e.kind === 'take'; })[0] || events.filter(function(e) { return e.kind === 'retreat' || e.kind === 'broken'; })[0];
                if (pick) env.toast(pick.kind === 'fall' ? '🏚 Город пал' : (pick.kind === 'retreat' ? '🛡 Пороки отступают' : (pick.kind === 'broken' ? '🛡 План порока сорван' : '🌑 Ход фракций')), pick.text, pick.kind === 'retreat' || pick.kind === 'broken' ? 'save' : 'blood');
                if (weekly && events.length && env.weekly) env.weekly(); // дайджест недели — только когда пороки ходили
                env.render();
                return { days: closed, weekly: weekly, events: events };
            },

            // ----- действия игрока (UI) -----
            act: {
                travel: function(h, node) { if (!ensure()) return null; var r = M.travel(state, h, node); env.save(); env.render(); return r; },
                offer: function(h) { if (!ensure()) return []; return M.offerTactics(state, h, env.sphereRanks(D.SPHERES[h])); },
                engage: function(h, node, tactic) {
                    if (!ensure()) return null;
                    var r = M.engage(state, h, node, tactic);
                    if (r.ok && env.quest) env.quest('assault', 1);
                    env.save(); env.render();
                    return r;
                },
                engageManual: function(h, node, tactic, manualOut) {
                    if (!ensure()) return null;
                    var r = M.engageManual(state, h, node, tactic, manualOut);
                    if (r && r.ok && env.quest) env.quest('assault', 1);
                    env.save(); env.render();
                    return r;
                },
                heroStance: function(h, stance) {
                    if (!ensure()) return null;
                    var r = M.setHeroStance(state, h, stance);
                    if (r && r.ok) {
                        var st = D.HERO_STANCES[stance];
                        env.save(); env.render();
                        env.toast(st.icon + ' Стойка «' + st.name + '»', st.plus, 'save');
                    }
                    return r;
                },
                siegeStart: function(h, node, engine) {
                    if (!ensure()) return null;
                    var r = M.startSiege(state, h, node, engine);
                    if (r && r.ok) {
                        var eq = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[r.engine || 'ram']) || { icon: '💥', name: 'Таран' };
                        env.save(); env.render();
                        env.toast('⛺ Осада начата', '«' + D.NODES[node].name + '»: ' + eq.icon + ' ' + eq.name + ' готов завтра, гарнизон тает', 'save');
                    }
                    return r;
                },
                scout: function(node) {
                    if (!ensure()) return null;
                    var r = M.scoutNode(state, node);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast('👁 Разведка выполнена', '«' + D.NODES[node].name + '»: рельеф и полки врага видны до пн', 'save');
                    }
                    return r;
                },
                openTrade: function(routeId) {
                    if (!ensure()) return null;
                    var r = M.openTradeRoute(state, routeId);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast('💰 Торговый путь открыт', '+' + D.C.TRADE_GOLD_DAY + ' 💰/д, пока дорога между городами твоя', 'save');
                    }
                    return r;
                },
                hireMerc: function(h) {
                    if (!ensure()) return null;
                    var r = M.hireMerc(state, h);
                    if (r && r.ok) {
                        if (env.quest) env.quest('hire', r.count);
                        env.save(); env.render();
                        env.toast('⛺ Наёмники в строю', '+' + r.count + ' ' + D.UNITS[r.tier].name + ' (−' + r.cost + ' 💰)', 'save');
                    }
                    return r;
                },
                engageDefense: function(h, f, manualOut) {
                    if (!ensure()) return null;
                    var r = M.engageDefense(state, h, f, manualOut);
                    if (r && r.ok) {
                        if (env.quest) env.quest('assault', 1);
                        env.save(); env.render();
                        if (r.win) env.toast('🛡 Авангард перехвачен!', '«' + D.FACTIONS[f].name + '»: план сорван, −' + r.removed + ' теней, +' + r.gold + ' 💰', 'save');
                    }
                    return r;
                },
                siegeCancel: function(node) {
                    if (!ensure()) return null;
                    var r = M.cancelSiege(state, node);
                    if (r && r.ok) { env.save(); env.render(); }
                    return r;
                },
                sealCitadel: function(h) {
                    if (!ensure() || !M.sealCitadelApproach) return null;
                    var r = M.sealCitadelApproach(state, h);
                    if (r && r.ok) { env.save(); env.render(); env.toast('⛓ Блокада ' + r.sealed + '/3', 'Цитадель −' + r.drop + ' гарн. (осталось ' + r.gar + ')' + (r.sealed >= 3 ? ' · ⚠ Ф1 +12%' : ''), 'save'); }
                    return r;
                },
                citadelBlast: function(h) {
                    if (!ensure() || !M.citadelBlast) return null;
                    var r = M.citadelBlast(state, h);
                    if (r && r.ok) { env.save(); env.render(); env.toast('💣 Подрыв стен', 'Цитадель −' + r.drop + ' гарн., пролом · ⚠ Ф2 +10%', 'save'); }
                    return r;
                },
                edict: function(regIdx, edictId) {
                    if (!ensure()) return null;
                    var r = M.setEdict(state, regIdx, edictId);
                    if (r && r.ok) {
                        var ed = edictId ? D.EDICTS[edictId] : null;
                        env.save(); env.render();
                        env.toast(ed ? (ed.icon + ' Указ «' + ed.name + '»') : '📜 Указ снят', ed ? (ed.plus + ' · ' + ed.minus) : 'Провинция вернулась к базовому режиму', 'save');
                    }
                    return r;
                },
                sabotage: function(f) {
                    if (!ensure()) return null;
                    var r = M.diploSabotage(state, f);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast('🕵 Саботаж выполнен', '«' + D.FACTIONS[f].name + '»: натиск −20% до пн' + (r.drop > 0 ? ', оплот −' + r.drop : ''), 'save');
                    }
                    return r;
                },
                provoke: function(f) {
                    if (!ensure()) return null;
                    var r = M.diploProvoke(state, f);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast('📯 Вызов брошен', '«' + D.FACTIONS[f].name + '»: отвлечена и встала в Натиск', 'save');
                    }
                    return r;
                },
                upgrade: function(kind) {
                    if (!ensure()) return null;
                    var r = M.buyUpgrade(state, kind);
                    if (r && r.ok) {
                        var meta = D.ARMY_UPGRADES[kind];
                        env.save(); env.render();
                        env.toast('⚒ ' + meta.name + ' → ' + r.tierName, meta.desc, 'save');
                    }
                    return r;
                },
                drill: function(h) {
                    if (!ensure()) return null;
                    var r = M.drillArmy(state, h);
                    if (r && r.ok) {
                        env.save(); env.render();
                        var pTxt = r.promotions && r.promotions.length ? (' · ' + r.promotions.map(function(p) { return p.unitName + ' ' + p.stars; }).join(', ')) : '';
                        env.toast('🎖 Муштра завершена', '+' + r.xp + ' XP всем полкам' + pTxt, 'save');
                    }
                    return r;
                },
                payReforge: function() {
                    if (!ensure() || typeof M.payReforge !== 'function') return null;
                    var r = M.payReforge(state);
                    if (r && r.ok) { env.save(); env.render(); }
                    return r;
                },
                hire: function(h, tier, n) { if (!ensure()) return null; var r = M.hire(state, h, tier, n); if (r.ok && env.quest) env.quest('hire', n); env.save(); env.render(); return r; },
                hireAll: function(h) { if (!ensure()) return null; var r = M.hireAll(state, h); if (r.ok && env.quest) env.quest('hire', r.total); env.save(); env.render(); return r; },
                order: function(idx) {
                    if (!ensure()) return null;
                    var r = M.chooseOrder(state, idx); env.save(); env.render();
                    if (r.ok) env.toast('📜 Приказ дня принят', 'В зачёт идут дела, сделанные после выбора', 'save');
                    return r;
                },
                event: function(h, choice) {
                    if (!ensure()) return null;
                    var r = M.resolveEvent(state, h, choice); env.save(); env.render();
                    if (r.ok) env.toast(r.promise ? '🤝 Обещание дано' : '✨ Событие завершено', state.log.length ? state.log[state.log.length - 1].t : '', 'save');
                    return r;
                },
                hall: function(h) { if (!ensure()) return null; var r = M.buyHall(state, h); if (r.ok && env.quest) env.quest('build', 1); env.save(); env.render(); return r; },
                hallAt: function(t) { if (!ensure()) return null; var r = M.buyHallAt(state, t); if (r.ok && env.quest) env.quest('build', 1); env.save(); env.render(); return r; },
                townHall: function(t) { if (!ensure()) return null; var r = M.buildTownHall(state, t); if (r.ok && env.quest) env.quest('build', 1); env.save(); env.render(); return r; },
                dwelling: function(h, tier) { if (!ensure()) return null; var r = M.buildDwelling(state, h, tier); if (r.ok && env.quest) env.quest('build', 1); env.save(); env.render(); return r; },
                dwellingAt: function(t, tier) { if (!ensure()) return null; var r = M.buildDwellingAt(state, t, tier); if (r.ok && env.quest) env.quest('build', 1); env.save(); env.render(); return r; },
                intro: function() { if (!ensure()) return null; delete state.nw; env.save(); env.render(); return { ok: true }; }, // карточка «Новая кампания» закрыта
                // «Поверенный Тьмы»: вызов. Активный босс продолжается без ключа (раз в сутки, как в 2.0); новый — тратит ключ bk и открывает
                // следующего непобеждённого по возрастанию номера. Испытание ведёт прежний bossProgressTick.
                boss: function() {
                    if (!ensure() || !env.bossInfo) return null;
                    var bi = env.bossInfo();
                    if (!bi) return { ok: false, reason: 'nodata' };
                    if (!bi.canToday) return { ok: false, reason: 'day' };
                    var num, key = false;
                    if (bi.active) num = bi.active.num;
                    else {
                        if (!bi.next) return { ok: false, reason: 'none' };
                        if (!((state.bk || 0) > 0)) return { ok: false, reason: 'nokey' };
                        num = bi.next.num; key = true;
                    }
                    var st = env.bossStart(num);
                    if (!st) return { ok: false, reason: 'nodata' };
                    if (key) M.bossKeyUse(state);
                    env.save(); env.render();
                    env.toast('⚔ Вызов принят', '«' + st.name + '»: ' + st.label, 'crit');
                    if (env.bossTick) env.bossTick(); // условия фазы могли быть выполнены ещё до вызова
                    env.render();
                    return { ok: true, num: num, key: key };
                },
                lazaret: function(on) { if (!ensure()) return null; var r = on ? M.lazaretStart(state) : M.lazaretEnd(state); env.save(); env.render(); return r; },
                declareRest: function(dayKey) { if (!ensure()) return null; var r = M.declareRest(state, dayKey); env.save(); env.render(); return r; }, // объявленный отдых на будущий день
                cancelRest: function(dayKey) { if (!ensure()) return null; var r = M.cancelRest(state, dayKey); env.save(); env.render(); return r; },
                endTurn: function() {
                    if (!ensure()) return null;
                    var r = M.endTurn(state); env.save(); env.render();
                    if (r.ok) env.toast('📋 Итог дня', 'ОД: ' + r.apLeft + (r.taken ? ', взято: ' + r.taken : '') + (r.shadows > 0 ? ', срывов: ' + r.shadows : ', срывов нет') + '. Смена суток в 00:00 МСК — дела и действия до неё доступны', 'save');
                    return r;
                },
                truce: function(f, on) { if (!ensure()) return null; var r = on ? M.declareTruce(state, f) : M.revokeTruce(state, f); env.save(); env.render(); return r; },
                obelisk: function(h, claim) {
                    if (!ensure()) return null;
                    var r = claim ? M.obeliskClaim(state, h) : M.obeliskActivate(state, h);
                    env.save(); env.render();
                    if (r.ok && claim) env.toast('🗿 Обелиск отвечает', state.log.length ? state.log[state.log.length - 1].t : '');
                    return r;
                },
                newMap: function(pactId) {
                    if (!ensure() || !M.seasonOver(state)) return null;
                    var fCards = (env && typeof env.forgedCards === 'function') ? env.forgedCards() : [];
                    var topC = fCards.slice().sort(function(a, b) { return (b.totalCompletions || 0) - (a.totalCompletions || 0); })[0];
                    state = M.newMap(state, pactId, topC ? topC.name : ''); env.save(); env.render();
                    env.toast('🗺 Карта ' + state.mp, state.cyc > 0 ? 'Пороки сильнее на ' + Math.round(D.C.CYC_K * 100 * state.cyc) + '%: перенесено наследие прошлой карты' : 'Новый сезон: перенесено наследие прошлой карты');
                    return { ok: true };
                },
                pact: function(pactId) {
                    if (!ensure() || typeof M.choosePact !== 'function') return null;
                    var r = M.choosePact(state, pactId);
                    if (r && r.ok) {
                        var p = D.PACTS[pactId];
                        env.save(); env.render();
                        env.toast(p.icon + ' Пакт «' + p.name + '»', p.plus + ' · ' + p.minus, 'save');
                    }
                    return r;
                },
                gather: function(from, to) { if (!ensure()) return null; var r = M.transferAll(state, from, to); env.save(); env.render(); return r; },
                // 3.5 Э2, ответ на план порока: «Укрепить узел» — +20 обороны до понедельника за 3 ресурса сферы региона, без ОД
                fortify: function(node) {
                    if (!ensure()) return null;
                    var r = M.fortifyNode(state, node); env.save(); env.render();
                    if (r.ok) env.toast('🛡 Узел укреплён', '«' + D.NODES[node].name + '»: оборона ' + r.def + ' до понедельника', 'save');
                    return r;
                },
                // 3.9: Обоз (пополнение припасов), Гарнизоны городов (−50% жалования), Полевые припасы (строго 0 ОД)
                resupply: function(h) {
                    if (!ensure() || typeof M.resupplyHero !== 'function') return null;
                    var r = M.resupplyHero(state, h);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🍞 Обоз пополнен', 'Припасы ' + r.supply + '/' + D.C.SUPPLY_MAX + ' (−' + r.cost + ' 💰)', 'save'); }
                    return r;
                },
                garrison: function(h, ti, dir, tier, qty) {
                    if (!ensure() || typeof M.transferGarrison !== 'function') return null;
                    var r = M.transferGarrison(state, h, ti, dir, tier, qty);
                    if (r && r.ok) { env.save(); env.render(); }
                    return r;
                },
                craftSupply: function(h, spId) {
                    if (!ensure() || typeof M.craftSupply !== 'function') return null;
                    var r = M.craftSupply(state, h, spId);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🎒 Припас получен', r.sp.icon + ' ' + r.sp.name, 'save'); }
                    return r;
                },
                // 3.10: Ранения, Ветки полководца, Присяга полка, Пристрелочный залп Помодоро и Кровавые контракты (строго 0 ОД)
                healWound: function(h) {
                    if (!ensure() || typeof M.healWound !== 'function') return null;
                    var r = M.healWound(state, h);
                    if (r && r.ok) { env.save(); env.render(); env.toast('💚 Ранение исцелено', 'Лекарь города (−' + r.cost + ' 💰)', 'save'); }
                    return r;
                },
                chooseSpec: function(h, branch) {
                    if (!ensure() || typeof M.chooseSpec !== 'function') return null;
                    var r = M.chooseSpec(state, h, branch);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🎓 Путь выбран', r.spec.icon + ' ' + r.spec.name, 'save'); }
                    return r;
                },
                swearOath: function(h, tier, cid, cname) {
                    if (!ensure() || typeof M.swearRegimentOath !== 'function') return null;
                    var r = M.swearRegimentOath(state, h, tier, cid, cname);
                    if (r && r.ok) { env.save(); env.render(); env.toast('⚔ Присяга полка', D.UNITS[tier].name + ' ↔ «' + r.oath.cname + '»', 'save'); }
                    return r;
                },
                clearOath: function() {
                    if (!ensure() || typeof M.clearRegimentOath !== 'function') return null;
                    var r = M.clearRegimentOath(state);
                    if (r && r.ok) { env.save(); env.render(); }
                    return r;
                },
                pomoBarrage: function(nodeId) {
                    if (!ensure() || typeof M.usePomodoroBarrage !== 'function') return null;
                    var r = M.usePomodoroBarrage(state, nodeId);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🎯 Пристрелочный залп', '«' + D.NODES[nodeId].name + '»: гарнизон −' + r.drop, 'crit'); }
                    return r;
                },
                bloodContract: function(f) {
                    if (!ensure() || typeof M.signBloodContract !== 'function') return null;
                    var r = M.signBloodContract(state, f);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🩸 Кровавый контракт', '3 дня без срывов против «' + D.FACTIONS[f].name + '»', 'crit'); }
                    return r;
                },
                // 3.13: Живая Фокус-осада в реальном времени и Дуэль Чести с Призраком Прошлого Себя (0 ОД)
                startFocusSiege: function(h, nodeId, cardInfo, durSecs) {
                    if (!ensure() || typeof M.startFocusSiege !== 'function') return null;
                    var r = M.startFocusSiege(state, h, nodeId, cardInfo, Date.now(), durSecs);
                    if (r && r.ok) { env.save(); env.render(); env.toast('🔥 Фокус-осада началась', '«' + D.NODES[nodeId].name + '»: выдержи ' + Math.round(r.siege.dur / 60) + ' мин до прорыва!', 'save'); }
                    return r;
                },
                tickFocusSiege: function(nowMs) {
                    if (!ensure() || typeof M.tickFocusSiege !== 'function') return { active: false };
                    var r = M.tickFocusSiege(state, nowMs);
                    if (r && (r.done || r.milestone > 0)) {
                        env.save(); env.render();
                        if (r.done) {
                            env.toast('⚡ Боевой прорыв Фокус-осады!', '«' + D.NODES[r.node].name + '»: гарнизон −' + r.drop + ', стены пробиты, +15 духа в штурме!', 'crit');
                            if (typeof window !== 'undefined' && window.NDAI && typeof window.NDAI.triggerSpirit === 'function') {
                                window.NDAI.triggerSpirit('focus_breakthrough', { node: D.NODES[r.node].name, drop: r.drop });
                            }
                        }
                        else if (r.milestone === 1) env.toast('👁 Этап 1/3 пройден', 'Разведка узла выполнена — продолжай фокус!', 'save');
                        else if (r.milestone === 2) env.toast('💥 Этап 2/3 пройден', 'Таран проломил стены! До прорыва осталось чуть-чуть!', 'save');
                    }
                    return r;
                },
                abortFocusSiege: function() {
                    if (!ensure() || typeof M.abortFocusSiege !== 'function') return null;
                    var r = M.abortFocusSiege(state);
                    if (r && r.ok) { env.save(); env.render(); env.toast('💢 Бегство с осады', 'Полк дрогнул: +' + r.shadow + ' тени «' + D.FACTIONS[r.faction].name + '»', 'blood'); }
                    return r;
                },
                abortFocusSiegeIfCard: function(cardId) {
                    if (!ensure() || !state.fs || !cardId || state.fs.cid !== cardId) return null;
                    return api.act.abortFocusSiege();
                },
                resolveGhostDuel: function(h, manualOut) {
                    if (!ensure() || typeof M.resolveGhostDuel !== 'function') return null;
                    var r = M.resolveGhostDuel(state, h, manualOut);
                    if (r && r.ok) {
                        env.save(); env.render();
                        if (r.win) env.toast('👑 Призрак повержен!', 'Ты превзошёл самого себя: +' + r.loot.g + ' 💰 и +3 XP полкам!', 'crit');
                    }
                    return r;
                },
                interceptCaptive: function(h) {
                    if (!ensure() || !M.interceptCaptive) return null;
                    var r = M.interceptCaptive(state, h);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast(r.win ? '⚔ Мудрец освобождён!' : '💢 Перехват отбит', r.win ? (D.HERO_NAME[D.SPHERES[h]] + ' разбил конвой (потери ' + Math.round(r.attritionPct * 100) + '%) — Мудрец в Академии') : ('Эскорт выстоял (' + r.atk + ' vs ' + r.def + ', потери ' + Math.round(r.attritionPct * 100) + '%) — можно повторить, обменять через Посла или дождаться побега'), r.win ? 'save' : 'blood');
                    }
                    return r;
                },
                exchangeCaptive: function() {
                    if (!ensure() || !M.exchangeCaptive) return null;
                    var r = M.exchangeCaptive(state);
                    if (r && r.ok) {
                        env.save(); env.render();
                        env.toast('🤝 Обмен состоялся', 'Мудрец вернулся в Академию (−' + r.costIn + ' 🤝, −' + r.costGold + ' 💰, дипломатия Рассеянности на неделю занята)', 'save');
                    }
                    return r;
                }
            }
        };
        return api;
    }

    return { create: create, browserEnv: browserEnv, FLAG_KEY: FLAG_KEY, BACKUP_KEY: BACKUP_KEY };
});
