// Кампания 3.0, Ф6 — чистая модель: 4 героя-сферы и 4 ИИ-фракции пороков на карте из 33 узлов (без DOM, Date.now и Math.random).
// Время и случайность приходят снаружи: dayKey и сидированный mulberry32 — модель детерминирована (гейт C7).
// ИНВАРИАНТ C4: очки движения (state.ap[]) растут ТОЛЬКО в applyDeed. Любая другая функция ap лишь тратит или обнуляет.
(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./c3-data.js'));
    else root.NeuroDeckC3Model = factory(root.NeuroDeckC3Data);
})(typeof globalThis !== 'undefined' ? globalThis : this, function(D) {
    'use strict';

    var C = D.C, NODES = D.NODES, LAIR = D.LAIR, N = NODES.length, SPHERES = D.SPHERES, FAC = D.FACTIONS, LAIR_CH = '6';
    var ADJ = NODES.map(function() { return []; });
    D.EDGES.forEach(function(e) { ADJ[e[0]].push(e[1]); ADJ[e[1]].push(e[0]); });
    ADJ.forEach(function(a) { a.sort(function(x, y) { return x - y; }); });

    // ---------- детерминизм ----------
    function mulberry32(seed) {
        var a = seed >>> 0;
        return function() {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function hashStr(s) { // FNV-1a 32
        var h = 0x811c9dc5;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return h >>> 0;
    }
    function stateHash(state) { return hashStr(JSON.stringify(state)).toString(16); }

    // ---------- состояние ----------
    function strSet(str, i, ch) { return str.slice(0, i) + ch + str.slice(i + 1); }
    function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
    // Владельцы узлов (символы строки own): '0' нейтрал, '1' игрок, '2'..'5' фракция по индексу (код = 2 + f), '6' цитадель
    function facCode(f) { return String(2 + f); }
    function facOf(ch) { var n = ch.charCodeAt(0) - 50; return (n >= 0 && n <= 3) ? n : -1; }
    // Наследие 2.0 → стартовые бонусы c3. src: {stats:{str:{value}…}, captured, units:{t1..t7}, bosses, seasonNum, throne, ascension}; всё необязательно
    function num(v) { v = Number(v); return isFinite(v) && v > 0 ? v : 0; }
    function legacyFromV14(src) {
        var L = D.LEGACY; src = src || {};
        var stats = src.stats || {}, units = src.units || {};
        var gold = Math.min(L.GOLD_MAX, L.GOLD_SEASON * Math.max(0, Math.floor(num(src.seasonNum)) - 1) + L.GOLD_THRONE * Math.floor(num(src.throne)) + L.GOLD_ASC * Math.floor(num(src.ascension)));
        var halls = Math.min(L.HALL_MAX, Math.floor(num(src.captured) / L.CAPTURED_PER_HALL)), hall = [0, 1, 2, 3].map(function(i) { return i < halls ? 1 : 0; });
        var skills = Math.min(4, Math.ceil(Math.floor(num(src.bosses)) / L.BOSSES_PER_SKILL)), sk = [0, 1, 2, 3].map(function(i) { return i < skills ? 1 : 0; });
        var power = 0; Object.keys(D.LEGACY_POWER).forEach(function(k) { power += Math.floor(num(units[k])) * D.LEGACY_POWER[k]; });
        var army = Math.floor(Math.min(L.ARMY_POWER_MAX, Math.floor(power * L.ARMY_SHARE)) / 2 / 4); // t1 каждому герою
        var groups = [['str', 'end', 'agi'], ['int'], ['wil'], ['cha']];
        var lvl = groups.map(function(g) {
            var sum = 0; g.forEach(function(k) { sum += num(stats[k] && stats[k].value); });
            var v = sum / g.length;
            return Math.min(L.LVL_MAX, 1 + Math.floor(Math.max(0, v - L.STAT_BASE) / L.STAT_PER_LVL));
        });
        return { g: gold, hall: hall, sk: sk, a: army, l: lvl };
    }
    function newState(dayKey, legacy, opts) {
        opts = opts || {};
        var cyc = (opts.cyc > 0) ? Math.floor(opts.cyc) : 0;
        var mp = (opts.mp > 1) ? Math.floor(opts.mp) : 1;
        var own = '', gar = [];
        NODES.forEach(function(n) {
            var ch = '0';
            if (n.type === 'town') ch = '1'; else if (n.id === LAIR) ch = LAIR_CH;
            else if (n.type === 'bastion') ch = facCode(SPHERES.indexOf(n.sphere));
            own += ch; gar.push(n.gar);
        });
        var s = {
            v: 7, gd: 0, bk: 0, day: String(dayKey), wk: 0, idle: 0, bc: 0, stk: zeros(4), dc: zeros(4), ob: zeros(4), obb: zeros(4), cyc: cyc, mp: mp, tasksToday: 0, deedsToday: 0,
            ap: zeros(4), apDay: zeros(4), apWeek: zeros(4),
            pend: { s: zeros(4), h: zeros(4), o: zeros(4) }, // срывы закрываемых суток ПО СФЕРАМ из хуков Ф0 — ждут dayEnd
            res: { g: C.START_GOLD, st: 0, kn: 0, wl: 0, in: 0 },
            heroes: SPHERES.map(function(sp, i) { return { node: D.TOWNS[i], lvl: 1, xp: 0, sk: 0, army: { t1: C.START_ARMY.t1, t3: C.START_ARMY.t3, t5: C.START_ARMY.t5 } }; }),
            own: own, seen: '0'.repeat(N), gar: gar,
            towns: SPHERES.map(function() { return { pool: { t1: C.START_POOL.t1, t3: C.START_POOL.t3, t5: C.START_POOL.t5 }, dw: { t3: 0, t5: 0 }, hall: 0, gar: C.TOWN_GAR }; }),
            fac: FAC.map(function() { return { sh: zeros(7), dead: 0, truce: 0, lost: [] }; }), // lost — узлы, взятые игроком на текущей неделе (контратака ИИ, чистится в weekEnd)
            sg: zeros(4), lz: { on: 0, left: C.LAZARET_DAYS },
            log: [], done: false
        };
        if (mp >= 2 && typeof opts.pact === 'string' && D.PACTS && D.PACTS[opts.pact]) s.pact = opts.pact; // Ф7: сезонный пакт Карты 2+
        if (mp >= 2 && typeof opts.bio === 'string' && D.BIOMES && D.BIOMES[opts.bio]) { // 3.12: уникальный Биом Карт 2–4+
            s.bio = opts.bio;
            if (s.bio === 'iron_bastion') {
                for (var bgi = 0; bgi < N; bgi++) if (s.gar[bgi] > 0) s.gar[bgi] = Math.round(s.gar[bgi] * 1.15);
            } else if (s.bio === 'shattered') {
                spawnOrRankNemesis(s, 0, FAC[0].bastion);
                spawnOrRankNemesis(s, 2, FAC[2].bastion);
            }
        }
        if (legacy && typeof legacy === 'object') { // Ф5: наследие 2.0 / перенос с прошлой карты — один раз при создании карты
            s.lg = { g: legacy.g | 0, hall: legacy.hall.slice(0, 4), sk: legacy.sk.slice(0, 4), a: legacy.a | 0, l: legacy.l.slice(0, 4) };
            if (Array.isArray(legacy.th)) s.lg.th = legacy.th.slice(0, 4);
            if (legacy.ug && typeof legacy.ug === 'object') {
                var ugCopy = {}, hasUg = false;
                (D.ARMY_UPGRADE_KEYS || []).forEach(function(uk) { if (legacy.ug[uk] > 0) { ugCopy[uk] = 1; hasUg = true; } });
                if (hasUg) { s.lg.ug = ugCopy; s.ug = Object.assign({}, ugCopy); }
            }
            s.res.g += s.lg.g;
            s.heroes.forEach(function(h, i) { h.lvl = s.lg.l[i]; h.sk = s.lg.sk[i]; h.army.t1 += s.lg.a; s.towns[i].hall = s.lg.hall[i]; if (s.lg.th && s.lg.th[i]) s.towns[i].th = s.lg.th[i]; });
        }
        markSeen(s);
        for (var f = 0; f < 4; f++) s.fac[f].pl = choosePlan(s, f); // 3.5 Э2: планы пороков объявлены с первого дня карты (уже с cyc/mp/pact)
        return s;
    }
    function pushLog(s, text) {
        s.log.push({ d: s.day, t: String(text).slice(0, 90) });
        while (s.log.length > C.LOG_MAX) s.log.shift();
    }
    function markSeen(s) {
        var seen = s.seen;
        function see(i) { if (seen.charAt(i) !== '1') seen = strSet(seen, i, '1'); }
        function seeAround(i) { see(i); ADJ[i].forEach(see); }
        s.heroes.forEach(function(h) { seeAround(h.node); });
        for (var i = 0; i < N; i++) if (s.own.charAt(i) === '1') seeAround(i);
        s.seen = seen;
    }

    // ---------- Ф3: реликвии и трофеи боссов (транзиентный пассив, 0 ОД, 0 байт в сейве c3) ----------
    var RELIC_KEYS = ['atk', 'attr', 'def', 'income', 'hire', 'build', 'shadow', 'loot', 'tactic'];
    function emptyRelics() {
        return { atk: 0, attr: 0, def: 0, income: 0, hire: 0, build: 0, shadow: 0, loot: 0, tactic: 0, siegeBonus: 0, upkeepCut: 0, moraleBonus: 0, sets: [], eqCount: 0, bossCount: 0, activeCount: 0 };
    }
    var _rb = emptyRelics();
    function calcRelicBonuses(equipped, bosses, totemId) {
        var out = emptyRelics(), caps = D.RELIC_CAPS || {}, rels = D.RELIC_EFFECTS || {}, bmap = D.BOSS_TROPHY_EFFECTS || {}, tmap = D.TOTEM_EFFECTS || {};
        var seenRel = Object.create(null);
        var addEff = function(eff) {
            if (!eff) return;
            for (var i = 0; i < RELIC_KEYS.length; i++) {
                var k = RELIC_KEYS[i];
                if (typeof eff[k] === 'number' && eff[k] > 0) out[k] += eff[k];
            }
        };
        if (equipped && typeof equipped === 'object') {
            var list = Array.isArray(equipped) ? equipped : Object.keys(equipped).map(function(slot) { return equipped[slot]; });
            for (var ri = 0; ri < list.length; ri++) {
                var item = list[ri], id = typeof item === 'string' ? item : (item && typeof item.id === 'string' ? item.id : null);
                if (!id || seenRel[id] || !Object.prototype.hasOwnProperty.call(rels, id)) continue;
                seenRel[id] = true; out.eqCount++;
                addEff(rels[id]);
            }
            // 3.12: 3 комплекта (сета) экипировки (все требуемые слоты заполнены предметами ранга B+, в потолках RELIC_CAPS, 0 ОД)
            if (!Array.isArray(equipped) && D.RELIC_SETS) {
                (D.RELIC_SET_KEYS || []).forEach(function(sid) {
                    var set = D.RELIC_SETS[sid];
                    if (!set || !Array.isArray(set.slots)) return;
                    var ok = set.slots.every(function(sl) { var it = equipped[sl]; return !!(it && typeof it === 'object' && it.rank !== 'C'); });
                    if (!ok) return;
                    out.sets.push(sid);
                    var ef = set.effect || {};
                    addEff(ef);
                    if (ef.siegeBonus > 0) out.siegeBonus = Math.min(0.15, out.siegeBonus + ef.siegeBonus);
                    if (ef.upkeepCut > 0) out.upkeepCut = Math.min(0.15, out.upkeepCut + ef.upkeepCut);
                    if (ef.moraleBonus > 0) out.moraleBonus = Math.min(6, out.moraleBonus + ef.moraleBonus);
                });
            }
        }
        if (bosses && typeof bosses === 'object' && Array.isArray(bosses.defeated)) {
            var rc = (bosses.rewardChoice && typeof bosses.rewardChoice === 'object') ? bosses.rewardChoice : {};
            var pend = typeof bosses.pendingReward === 'number' ? bosses.pendingReward : null;
            var seenB = Object.create(null);
            for (var bi = 0; bi < bosses.defeated.length; bi++) {
                var num = Math.round(Number(bosses.defeated[bi]));
                if (!num || seenB[num] || num === pend || !Object.prototype.hasOwnProperty.call(bmap, num)) continue;
                if ((rc[num] || 'artifact') !== 'artifact') continue;
                seenB[num] = true; out.bossCount++;
                addEff(bmap[num]);
            }
        }
        out.totemCount = 0;
        if (typeof totemId === 'string' && Object.prototype.hasOwnProperty.call(tmap, totemId)) {
            var te = tmap[totemId], hasK = false;
            for (var ti = 0; ti < RELIC_KEYS.length; ti++) if (typeof te[RELIC_KEYS[ti]] === 'number' && te[RELIC_KEYS[ti]] > 0) hasK = true;
            if (hasK) { out.totemCount = 1; addEff(te); }
        }
        for (var ci = 0; ci < RELIC_KEYS.length; ci++) {
            var ck = RELIC_KEYS[ci], cap = typeof caps[ck] === 'number' ? caps[ck] : 0;
            out[ck] = Math.round(Math.max(0, Math.min(cap, out[ck])) * 10000) / 10000;
        }
        out.activeCount = out.eqCount + out.bossCount + out.totemCount;
        return out;
    }
    function setRelics(rb) {
        if (!rb || typeof rb !== 'object') { _rb = emptyRelics(); return _rb; }
        var caps = D.RELIC_CAPS || {}, clean = emptyRelics();
        for (var i = 0; i < RELIC_KEYS.length; i++) {
            var k = RELIC_KEYS[i], v = Number(rb[k]), cap = typeof caps[k] === 'number' ? caps[k] : 0;
            clean[k] = Number.isFinite(v) ? Math.round(Math.max(0, Math.min(cap, v)) * 10000) / 10000 : 0;
        }
        clean.siegeBonus = Number.isFinite(Number(rb.siegeBonus)) ? Math.max(0, Math.min(0.15, Number(rb.siegeBonus))) : 0;
        clean.upkeepCut = Number.isFinite(Number(rb.upkeepCut)) ? Math.max(0, Math.min(0.15, Number(rb.upkeepCut))) : 0;
        clean.moraleBonus = Number.isFinite(Number(rb.moraleBonus)) ? Math.max(0, Math.min(6, Math.round(Number(rb.moraleBonus)))) : 0;
        clean.sets = Array.isArray(rb.sets) ? rb.sets.filter(function(id) { return !!(D.RELIC_SETS && D.RELIC_SETS[id]); }) : [];
        clean.eqCount = Math.max(0, Math.floor(Number(rb.eqCount) || 0));
        clean.bossCount = Math.max(0, Math.floor(Number(rb.bossCount) || 0));
        clean.activeCount = clean.eqCount + clean.bossCount;
        _rb = clean;
        return _rb;
    }
    function getRelics() { return Object.assign({}, _rb); }

    // ---------- Ф7/Ф12/3.12: Сезонные Пакты, черты 4 оплотов и Биомы Карт 2–4 ----------
    function activePact(s) { return (s && (s.mp || 1) >= 2 && typeof s.pact === 'string' && D.PACTS && D.PACTS[s.pact]) ? s.pact : null; }
    function activeBiome(s) { return (s && (s.mp || 1) >= 2 && typeof s.bio === 'string' && D.BIOMES && D.BIOMES[s.bio]) ? s.bio : null; }
    function biomeMeta(s) { var id = activeBiome(s); return id ? D.BIOMES[id] : null; }
    function payReforge(s) { // 3.12: Кузница Реликвий — перековка 3→1 за 30 💰 + 3 ⚒ (строго 0 ОД)
        if (!s || s.done) return { ok: false, reason: 'done' };
        var g = C.REFORGE_GOLD || 30, st = C.REFORGE_STEEL || 3;
        if (s.res.g < g) return { ok: false, reason: 'gold', gold: g, steel: st };
        if (s.res.st < st) return { ok: false, reason: 'steel', gold: g, steel: st };
        s.res.g -= g; s.res.st -= st;
        pushLog(s, '⚒ Кузница реликвий: перековка 3→1 (−' + g + ' 💰, −' + st + ' ⚒)');
        return { ok: true, gold: g, steel: st };
    }
    function bastionTraitActive(s, f) { return !!(s && (s.mp || 1) >= 2 && f >= 0 && f < 4 && s.fac && s.fac[f] && !s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)); }
    function pactPowerMult(s) { return activePact(s) === 'frost' ? C.PACT_FROST_MULT : 1; }
    function nodeCost(s, id, h) {
        var n = NODES[id];
        if (!n) return 1;
        var w = (typeof h === 'number' && h >= 0 && h < 4) ? heroWound(s, h) : null;
        var lame = !!(w && w.id === 'lame');
        if (!lame && (activePact(s) === 'frost' || currentSeason(s).id === 'winter') && n.type === 'swamp') return 1; // Холодный фронт или Зима замораживают топи до 1 ОД (если нет Хромоты)
        var base = n.cost;
        if (id === 5 && bastionTraitActive(s, 0)) base += 1; // Ф12 «Вязкие топи» (Оплот Лени на Карте 2+)
        return base;
    }
    function planFxDef(s) { return Math.round((C.NODE_DEF + C.PLAN_FX_DEF) * cycMult(s) - C.NODE_DEF); } // на Карте 1 = 20, на Картах 2–4 сохраняет порог 1 тени
    function choosePact(s, pactId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if ((s.mp || 1) < 2) return { ok: false, reason: 'map' };
        if (s.pact) return { ok: false, reason: 'chosen' };
        if ((s.wk || 0) > 0) return { ok: false, reason: 'late' };
        if (typeof pactId !== 'string' || !D.PACTS || !D.PACTS[pactId]) return { ok: false, reason: 'arg' };
        s.pact = pactId;
        var p = D.PACTS[pactId];
        pushLog(s, 'Пакт карты ' + s.mp + ': «' + p.name + '» (' + p.plus + '; ' + p.minus + ')');
        return { ok: true, pact: pactId };
    }

    // ---------- города, залы и силы ----------
    function townOwned(s, t) { return s.own.charAt(D.TOWNS[t]) === '1'; }
    function townsOwned(s) { var n = 0; for (var t = 0; t < 4; t++) if (townOwned(s, t)) n++; return n; }
    function townHall(s, t) { return (s.towns[t] && Number(s.towns[t].th)) || 0; }
    function townIncome(s, t) {
        var lv = townHall(s, t), base = lv > 0 ? D.TOWN_HALL[lv - 1].gold : C.GOLD_TOWN_DAY;
        if (activePact(s) === 'tithe') base = Math.max(1, base - C.PACT_TITHE_GOLD);
        var ed = regionEdict(s, t);
        if (ed === 'tax') base += C.EDICT_TAX_GOLD;
        else if (ed === 'levy') base = Math.max(1, base - C.EDICT_LEVY_GOLD);
        else if (ed === 'guard') base = Math.max(1, base - C.EDICT_GUARD_GOLD);
        return _rb.income > 0 ? Math.round(base * (1 + _rb.income)) : base;
    }
    function hall(s, sphere) { var t = SPHERES.indexOf(sphere); return townOwned(s, t) ? s.towns[t].hall : 0; } // потерянный город не даёт эффекта зала
    function facSum(s, f) { var t = 0; s.fac[f].sh.forEach(function(v) { t += v; }); return t; }
    function shadowSum(s) { var t = 0; for (var f = 0; f < 4; f++) t += facSum(s, f); return t; }
    function shadowK(s) { var k = 1 - C.HALL_SHADOW * hall(s, 'spirit'); return C.SHADOW_K * (_rb.shadow > 0 ? Math.max(0.55, k - _rb.shadow) : k); }
    function facMult(s, f) { return Math.min(C.SHADOW_CAP, 1 + shadowK(s) * facSum(s, f)); }
    function lairMult(s) { return Math.min(C.SHADOW_CAP, 1 + shadowK(s) * shadowSum(s) / C.LAIR_DIV); }
    function shadowMult(s) { return lairMult(s); } // совместимость: множитель цитадели
    function playerShare(s) { var n = 0; for (var i = 0; i < N; i++) if (s.own.charAt(i) === '1') n++; return n / N; }
    function rubber(s) { return playerShare(s) < C.RUBBER_SHARE ? C.RUBBER_MULT : 1; }
    function cycMult(s) { return 1 + C.CYC_K * (s.cyc || 0); } // сложность следующих карт
    function streakWeak(s, f) { return s.stk[f] >= C.WEAKEN_STREAK ? 1 - C.WEAKEN_STREAK_PCT : 1; } // серия дел сферы ≥7 дней держит натиск фракции ниже, обрыв — возвращает силу
    function powerAt(s, f, T, truceBroken, stk) {
        var edMult = regionEdict(s, f) === 'guard' ? C.EDICT_GUARD_FAC : 1;
        var spyExtra = (heroSpec(s, 3) === 'b') ? (0.05 * (s.heroes[3].sk || 0)) : 0; // 3.10 Тайный советник: Саботаж сильнее на −5%/ур.
        var sabMult = (s && s.dp && s.dp[f] === 'sabotage') ? Math.max(0.55, C.DIPLO_SAB_MULT - spyExtra) : 1;
        var crsMult = activeCrisis(s) === 'shadow_tide' ? 1.15 : 1; // 3.10 Кризис «Восстание теней»
        return Math.round(C.FAC_BASE * Math.min(C.SHADOW_CAP, 1 + shadowK(s) * T) * (stk === undefined ? streakWeak(s, f) : (stk >= C.WEAKEN_STREAK ? 1 - C.WEAKEN_STREAK_PCT : 1)) * rubber(s) * cycMult(s) * pactPowerMult(s) * edMult * sabMult * crsMult * ((f === 2 && bastionTraitActive(s, 2)) ? C.TRAIT_GLOOM_MULT : 1) * (truceBroken ? C.TRUCE_BREAK_MULT : 1));
    } // сила натиска при T тенях сферы (3.5 Э2 + 3.6 Т4 + 3.10)
    function facPower(s, f, truceBroken) { return powerAt(s, f, facSum(s, f), truceBroken); }
    function armyPower(s, h) {
        var hero = s.heroes[h], p = 0;
        var po = regimentOath(s);
        D.UNIT_KEYS.forEach(function(k) {
            var cnt = hero.army[k] || 0;
            if (cnt > 0) {
                var oathMult = (po && po.h === h && po.tier === k && po.miss === 0) ? 1.10 : 1; // 3.10 Присяга полка: +10% силы при верности карточке
                p += cnt * D.UNITS[k].power * (1 + unitVet(s, h, k).atk) * oathMult; // 3.6 Т7: опыт ветеранства тира
            }
        });
        var wpnMult = 1 + C.UPG_WPN_ATK * upgradeLvl(s, 'wpn'); // 3.6 Т6 «Оружие»: +6% силы армий за уровень
        var traitMult = hasTrait(s, h, 'unbroken') ? 1.05 : 1; // 3.7 Т10 «Несломленный»: +5% силы армии героя
        var specMult = (h === 0 && heroSpec(s, 0) === 'a' && hero.sk > 0) ? (1 + 0.06 * hero.sk) : 1; // 3.10 Штурмовик: +6%/ур. силы
        var wnd = heroWound(s, h);
        var woundMult = (wnd && wnd.id === 'concuss') ? 0.90 : 1; // 3.10 Ранение «Контузия»: −10% силы
        var raw = p * (1 + C.HALL_ATK * hall(s, 'body')) * (1 + C.LVL_ATK * (hero.lvl - 1)) * wpnMult * traitMult * specMult * woundMult;
        return Math.round(_rb.atk > 0 ? raw * (1 + _rb.atk) : raw);
    }
    function townGar(s, t) { // собственный гарнизон города (ленивое поле towns[t].gar; старые сейвы без него — константа)
        var g = s.towns[t] && Number(s.towns[t].gar);
        return (isFinite(g) && g > 0) ? Math.round(g) : C.TOWN_GAR;
    }
    function heroDefPower(s, h) { // герой в защите города: сила армий с уровнем, но без наступательного зала Кузни
        var hero = s.heroes[h], p = 0;
        D.UNIT_KEYS.forEach(function(k) { p += (hero.army[k] || 0) * D.UNITS[k].power; });
        return Math.round(p * (1 + C.LVL_ATK * (hero.lvl - 1)));
    }
    function nodeDefense(s, id, atDay) { // atDay — оборона на другой день (прогноз плана: «освобождение» к понедельнику истекает)
        var o = s.own.charAt(id);
        if (o === '1') {
            var wd = s.wd ? C.ORD_WATCH_DEF : 0; // 3.5 Э4 «Дозор»: +10 обороны всем своим узлам до понедельника
            var regIdx = NODES[id].sphere ? SPHERES.indexOf(NODES[id].sphere) : -1;
            var edDef = (regIdx >= 0 && regionEdict(s, regIdx) === 'guard') ? C.EDICT_GUARD_DEF : 0; // 3.6 Т4 «Осадное положение»
            var campMult = 1, guardDef = 0;
            for (var ch = 0; ch < 4; ch++) {
                if (s.heroes[ch].node === id) {
                    if (heroStance(s, ch) === 'camp') campMult = 1 + C.STANCE_CAMP_DEF;
                    if (hasTrait(s, ch, 'guardian')) guardDef = Math.max(guardDef, 15); // 3.7 Т10 «Страж рубежа»
                }
            }
            var crsDef = activeCrisis(s) === 'famine_year' ? 20 : 0; // 3.10 Кризис «Голодный год»: +20 обороны своих узлов
            if (NODES[id].type !== 'town') {
                var nd = Math.round((C.NODE_DEF + C.HALL_DEF * hall(s, 'spirit') + (fxOn(s, id) ? planFxDef(s) : 0) + wd + edDef + guardDef + crsDef) * campMult); // 3.5 Э2 + Ф7 + 3.6 Т3/Т4 + 3.7 Т10 + 3.10
                return _rb.def > 0 ? Math.round(nd * (1 + _rb.def)) : nd;
            }
            var t = SPHERES.indexOf(NODES[id].sphere), def = C.TOWN_DEF + C.TOWN_HALL_DEF * townHall(s, t) + C.HALL_DEF * hall(s, 'spirit') + townGar(s, t) + Math.round(townGarrisonPower(s, t) * (C.GARRISON_DEF_MULT || 0.6)) + wd + edDef + guardDef + crsDef;
            for (var hh = 0; hh < 4; hh++) if (s.heroes[hh].node === id) def += heroDefPower(s, hh); // герой в городе складывается с гарнизоном, а не заменяет его
            if (campMult > 1) def = Math.round(def * campMult);
            if (freedLeft(s, t, atDay) > 0) def = Math.round(def * C.FREE_DEF); // «освобождение»: первые FREE_DAYS дней оборона −30%
            return _rb.def > 0 ? Math.round(def * (1 + _rb.def)) : def;
        }
        if (id === LAIR) return Math.round(s.gar[id] * lairMult(s) * cycMult(s) * pactPowerMult(s));
        var f = facOf(o);
        if (f >= 0 && id === FAC[f].bastion) return Math.round(s.gar[id] * facMult(s, f) * cycMult(s) * pactPowerMult(s));
        return s.gar[id];
    }
    function isHostile(s, id) {
        var o = s.own.charAt(id);
        return o !== '1' && (s.gar[id] > 0 || o !== '0');
    }
    function nodeSphere(id) { return NODES[id].sphere; }

    // ---------- дела → очки движения (единственный источник ОД) ----------
    function rankBonus(rank) {
        var r = String(rank || '');
        if (r === 'SS' || r === 'SSS') return 2;
        if (r.charAt(0) === 'A' || r === 'S') return 1;
        return 0;
    }
    function deedAp(deed) {
        if (deed.kind === 'task') return 2;
        return 1 + rankBonus(deed.rank);
    }
    // deed: {kind:'habit'|'task', sphere:'body'|'mind'|'spirit'|'ties', rank}; задача без валидной сферы идёт в «Разум»
    function applyDeed(s, deed) {
        if (!deed || (deed.kind !== 'habit' && deed.kind !== 'task')) return { gained: 0, reason: 'kind' };
        var sphere = deed.sphere;
        if (SPHERES.indexOf(sphere) < 0) { if (deed.kind === 'task') sphere = 'mind'; else return { gained: 0, reason: 'sphere' }; }
        var h = SPHERES.indexOf(sphere);
        if (deed.kind === 'task') {
            if (s.tasksToday >= C.TASK_CAP_DAY) return { gained: 0, reason: 'cap' };
            s.tasksToday++;
        }
        var amount = deedAp(deed);
        var comeback = s.idle >= C.COMEBACK_IDLE && s.deedsToday === 0;
        if (comeback) amount *= 2;
        amount = Math.min(amount, C.AP_CAP_DAY - s.apDay[h]);
        if (amount <= 0) return { gained: 0, reason: 'cap', hero: h };
        s.ap[h] += amount; s.apDay[h] += amount; s.apWeek[h] += amount; s.deedsToday++; s.dc[h]++;
        s.res[D.RES_KEY[sphere]] += 1;
        addXp(s, h, amount);
        var ordDone = onOrderDeed(s, h), promDone = onPromiseDeed(s, h); // 3.5 Э4: приказ дня и ждущее обещание
        var woundHealed = onWoundDeed(s, h); // 3.10: 2 реальных дела сферы исцеляют ранение досрочно
        var oathBonus = (deed.cardId && onOathCardDone(s, deed.cardId)) || null; // 3.10: присяга ветеранского полка к карточке
        var mirrorBonus = onMirrorDeed(s, h); // 3.13: Зеркало Порока — контрзасада в слабый день / срыв Охоты на домино (0 ОД)
        return { gained: amount, hero: h, sphere: sphere, comeback: comeback, orderDone: ordDone, promiseDone: promDone, woundHealed: woundHealed, oathBonus: oathBonus, mirrorBonus: mirrorBonus };
    }
    // ---------- единая казна («Королевство», 3.5 Э1) ----------
    // Золото из дел и квестов идёт в казну кампании, но не больше DEED_GOLD_CAP_DAY в сутки (gd — зачислено сегодня, обнуляется в dayEnd).
    // Основной доход — города, шахты и добыча; ОД эта функция не трогает (инвариант C4).
    function deedGoldLeft(s) { return Math.max(0, C.DEED_GOLD_CAP_DAY - (s.gd || 0)); }
    function addDeedGold(s, n) {
        n = Math.floor(Number(n));
        if (!(n > 0)) return 0;
        var add = Math.min(n, deedGoldLeft(s));
        if (add <= 0) return 0;
        s.res.g += add; s.gd = (s.gd || 0) + add;
        return add;
    }
    function spendGold(s, n) { // штраф за пропуск, призрак задачи, проваленная цель, переролл события: из казны, не ниже 0
        n = Math.floor(Number(n));
        if (!(n > 0)) return 0;
        var take = Math.min(s.res.g, n);
        s.res.g -= take;
        return take;
    }
    // Ключи вызова Поверенных Тьмы: взятый оплот фракции или Цитадель дают ключ (до 5 за карту), начало вызова нового босса тратит один.
    function bossKeyUse(s) {
        if (!((s.bk || 0) > 0)) return { ok: false, reason: 'nokey' };
        s.bk--;
        return { ok: true, left: s.bk };
    }
    function addXp(s, h, n) {
        var hero = s.heroes[h];
        hero.xp += n;
        while (hero.xp >= C.XP_PER_LVL * hero.lvl) { hero.xp -= C.XP_PER_LVL * hero.lvl; hero.lvl++; }
    }

    // ---------- карта и движение ----------
    var HOSTILE_DETOUR = 30; // обход врага выгоднее боя: вражеский узел «стоит» как 30 лишних ОД (если он не цель)
    function shortestPath(from, to, s, h) { // Дейкстра по стоимости входа; детерминированный тай-брейк по id; со state — обходит врагов
        var dist = NODES.map(function() { return Infinity; }), prev = NODES.map(function() { return -1; }), done = {};
        dist[from] = 0;
        for (;;) {
            var u = -1, best = Infinity;
            for (var i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
            if (u < 0 || u === to) break;
            done[u] = true;
            ADJ[u].forEach(function(v) {
                var nd = dist[u] + nodeCost(s, v, h) + ((s && v !== to && isHostile(s, v)) ? HOSTILE_DETOUR : 0);
                if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
            });
        }
        if (dist[to] === Infinity) return null;
        var path = [], cur = to, real = 0;
        while (cur !== from) { path.unshift(cur); real += nodeCost(s, cur, h); cur = prev[cur]; }
        return { path: path, cost: real };
    }
    function route(s, h, to) { // шаги героя h до первого враждебного узла или узла с событием (3.5 Э4)
        var sp = shortestPath(s.heroes[h].node, to, s, h);
        if (!sp) return null;
        var steps = [], cost = 0, battleNode = null, eventNode = null;
        for (var i = 0; i < sp.path.length; i++) {
            var id = sp.path[i];
            if (isHostile(s, id)) { battleNode = id; break; }
            steps.push(id); cost += nodeCost(s, id, h);
            if (eventAt(s, id)) { eventNode = id; break; }
        }
        return { steps: steps, cost: cost, battleNode: battleNode, eventNode: eventNode, total: sp.cost };
    }
    function travel(s, h, to) { // идёт, пока хватает ОД героя и путь свободен; останавливается на узле события (или в стойке «Лагерь»)
        if (heroStance(s, h) === 'camp') return { moved: [], stopped: 'camp', battleNode: null, eventNode: null };
        var r = route(s, h, to);
        if (!r) return { moved: [], stopped: 'noroute', battleNode: null, eventNode: null };
        var moved = [], hero = s.heroes[h];
        for (var i = 0; i < r.steps.length; i++) {
            var id = r.steps[i], c = nodeCost(s, id, h);
            if (s.ap[h] < c) { markSeen(s); refreshCounters(s, moved); if (moved.length) onHeroMoved(s, h); return { moved: moved, stopped: 'ap', battleNode: null, eventNode: null }; }
            s.ap[h] -= c; hero.node = id; moved.push(id);
        }
        markSeen(s);
        refreshCounters(s, moved);
        if (moved.length) onHeroMoved(s, h);
        var st = r.battleNode !== null ? 'hostile' : (r.eventNode !== null ? 'event' : 'arrived');
        return { moved: moved, stopped: st, battleNode: r.battleNode, eventNode: r.eventNode };
    }
    function refreshCounters(s, moved) { // герой ушёл с узла: фракция с потерями этой недели может переключить контратаку на освободившийся узел
        if (!moved || !moved.length) return;
        for (var cf = 0; cf < 4; cf++) if (!s.fac[cf].dead && s.fac[cf].lost && s.fac[cf].lost.length) planCounter(s, cf);
    }

    // ---------- бой ----------
    // ---------- тактики ----------
    function tacticPower(rank) { var i = D.RANKS.indexOf(String(rank)); if (i < 0) i = 0; return C.TACTIC_MIN + (C.TACTIC_MAX - C.TACTIC_MIN) * i / (D.RANKS.length - 1); }
    function skillBonus(s, h, kind) { var k = D.SKILL[SPHERES[h]].kind; return (k && k === kind) ? Math.round(C.SKILL_STEP * s.heroes[h].sk * 1000) / 1000 : 0; }
    // 3 карты на выбор: вид — детерминированно по (день, номер боя, герой), сила — от рангов лучших карточек СФЕРЫ героя (ranks — до 3 строк, от лучшей)
    function offerTactics(s, h, ranks) {
        ranks = Array.isArray(ranks) ? ranks.slice(0, 3) : [];
        var rnd = mulberry32(hashStr(s.day + '|' + s.bc + '|' + h)), first = Math.floor(rnd() * 3), out = [];
        for (var i = 0; i < 3; i++) {
            var kind = D.TACTIC_KEYS[(first + i) % 3];
            var base = ranks[i] !== undefined ? tacticPower(ranks[i]) : C.TACTIC_MIN;
            out.push({ kind: kind, p: Math.round((base + skillBonus(s, h, kind)) * 1000) / 1000, rank: ranks[i] !== undefined ? String(ranks[i]) : null });
        }
        return out;
    }
    function cleanTactic(t) { // клиентская тактика не доверяется: вид из каталога, сила в пределах
        if (!t || D.TACTICS[t.kind] === undefined) return null;
        var p = Number(t.p); if (!isFinite(p) || p <= 0) return null;
        return { kind: t.kind, p: Math.min(C.TACTIC_MAX + C.SKILL_STEP * C.SKILL_MAX, p) };
    }
    // 3.5 Э3 + 3.6 Т4: стойка враждебного узла — чистая функция; после дипломатического Вызова (provoke) — предсказуемый Натиск.
    function nodeStance(s, id) {
        var keys = D.STANCE_KEYS, pf = facOf(s.own.charAt(id));
        if (pf >= 0 && s.dp && s.dp[pf] === 'provoke') return 'onslaught';
        var r = mulberry32(hashStr((s.mp || 1) + '|' + (s.wk || 0) + '|' + id + '|st'))();
        if (pf >= 0 && FAC[pf] && FAC[pf].stance) {
            var sig = FAC[pf].stance, rest = keys.filter(function(k) { return k !== sig; });
            if (r < C.STANCE_SIG_WEIGHT) return sig;
            return r < C.STANCE_SIG_WEIGHT + (1 - C.STANCE_SIG_WEIGHT) / 2 ? rest[0] : rest[1];
        }
        return keys[Math.min(keys.length - 1, Math.floor(r * keys.length))];
    }
    function battleParams(s, h, id, tactic) {
        var t = cleanTactic(tactic), baseAtk = armyPower(s, h), baseDef = nodeDefense(s, id);
        var stance = nodeStance(s, id), S = D.STANCES[stance], duel = activePact(s) === 'duel';
        var countered = !!(t && S && t.kind === S.counter);
        var effP = t ? Math.round((t.p * (countered ? C.COUNTER_MULT : 1) + _rb.tactic) * 1000) / 1000 : 0;
        var sAtk = duel ? C.PACT_DUEL_ATK : C.STANCE_ATK;
        var sDef = duel ? C.PACT_DUEL_DEF : C.STANCE_DEF;
        var sAttr = duel ? C.PACT_DUEL_ATTR : C.STANCE_ATTR;
        var isLairNode = (id === LAIR || (NODES[id] && NODES[id].type === 'bastion'));
        var scarAtk = (isLairNode && heroScar(s, h) === 'bane') ? 1.10 : 1; // 3.10 Шрам Оплота
        var inqAtk = (isLairNode && h === 2 && heroSpec(s, 2) === 'a' && s.heroes[2].sk > 0) ? (1 + 0.08 * s.heroes[2].sk) : 1; // 3.10 Инквизитор
        var atk = Math.round(baseAtk * scarAtk * inqAtk * (!countered && stance === 'ambush' ? sAtk : 1) * (t && t.kind === 'rush' ? (1 + effP) : 1) * (heroSupply(s, h) === 0 ? (C.STARVE_P1_MULT || 0.92) : 1));
        var nemWeak = nemesisExposed(s, id) ? 0.80 : 1; // 3.10: серия 3+ дней сферы вскрывает уязвимость Немезиды (−20%)
        var def = baseDef > 0 ? Math.max(1, Math.round(baseDef * nemWeak * (!countered && stance === 'wall' ? sDef : 1) * (t && t.kind === 'cunning' ? Math.max(0.1, 1 - effP) : 1))) : 0;
        var attrMult = (!countered && stance === 'onslaught' ? sAttr : 1) * (t && t.kind === 'formation' ? Math.max(0.1, 1 - 1.5 * effP) : 1) * (raidActive(s) ? C.ORD_RAID_MULT : 1);
        var armLvl = upgradeLvl(s, 'arm'); // 3.6 Т6 «Щиты и латы»: −8% потерь за уровень
        if (armLvl > 0) attrMult = Math.max(0.1, attrMult * (1 - C.UPG_ARM_ATTR * armLvl));
        if (hasTrait(s, h, 'frugal')) attrMult = Math.max(0.1, attrMult * 0.90); // 3.7 Т10 «Бережливый»: −10% потерь в бою
        if (h === 0 && heroSpec(s, 0) === 'b' && s.heroes[0].sk > 0) attrMult = Math.max(0.1, attrMult * (1 - 0.04 * s.heroes[0].sk)); // 3.10 Маршал: −4%/ур. потерь
        if (heroScar(s, h) === 'fearless') attrMult = Math.min(3, attrMult * 1.08); // 3.10 Шрам Бесстрашного: +8% риск потерь
        if (_rb.attr > 0) attrMult = Math.max(0.1, attrMult * (1 - _rb.attr));
        return { atk: atk, def: def, baseAtk: baseAtk, baseDef: baseDef, attrMult: attrMult, tactic: t, effP: effP, stance: stance, countered: countered, pact: activePact(s), relicAtk: _rb.atk, relicAttr: _rb.attr, relicTactic: t ? _rb.tactic : 0, upgWpn: upgradeLvl(s, 'wpn'), upgArm: armLvl };
    }
    // Боевая формула (инлайн из удалённого stronghold-model.js в Ф4): победа при ratio > 1; потери с учётом attritionMult.
    function assaultOutcome(armyPowerVal, defensePowerVal, opts) {
        opts = opts || {};
        var atk = Number(armyPowerVal); if (!isFinite(atk) || atk < 0) atk = 0;
        var def = Number(defensePowerVal); if (!isFinite(def) || def < 0) def = 0;
        var ratio = def > 0 ? atk / def : Infinity;
        var win = ratio > 1;
        var attritionPct;
        if (win) {
            attritionPct = Math.max(0.10, Math.min(0.36, 0.36 / ratio)); // 3.8 Хардкор: автобой жёстче (10–36%), поощряет ручной бой
            var agi = Number(opts.agi); if (!isFinite(agi) || agi < 0) agi = 0;
            attritionPct *= 1 - Math.min(0.50, 0.01 * agi);
            if (opts.banner === true) attritionPct *= 0.8;
        } else {
            var rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
            attritionPct = (22 + rand() * 24) / 100; // 3.8 Хардкор: разгром стоит 22–46% армии
        }
        var am = Number(opts.attritionMult);
        if (isFinite(am) && am > 0 && am !== 1) attritionPct = Math.max(0.01, Math.min(3, attritionPct * am));
        return { win: win, ratio: ratio, attritionPct: attritionPct };
    }
    function forecast(s, h, id, tactic) {
        var adjacent = ADJ[s.heroes[h].node].indexOf(id) >= 0, b = battleParams(s, h, id, tactic);
        var out = assaultOutcome(b.atk, b.def, { rand: function() { return 0.5; }, attritionMult: b.attrMult }); // прогноз: средний исход
        return { adjacent: adjacent, hostile: isHostile(s, id), atk: b.atk, def: b.def, baseAtk: b.baseAtk, baseDef: b.baseDef, ratio: out.ratio, win: out.win, attritionPct: out.attritionPct, ap: nodeCost(s, id, h), stance: b.stance, countered: b.countered, effP: b.effP };
    }
    function applyLoss(army, pct, opts) { // 3.8 Хардкор: реальная смертность полков t2–t7 (включая одиночных элит!); анти-софтлок оставляет 1 t1 лишь если пала вся армия
        opts = opts || {};
        var regLoss = opts.regLoss || null, wiped = opts.wipedTiers || null;
        var soloThr = C.SOLO_DEATH_PCT || 0.25;
        var lost = {}, totalLeft = 0;
        D.UNIT_KEYS.forEach(function(k) {
            var n = army[k] || 0;
            if (n <= 0) { lost[k] = 0; return; }
            var tp = (regLoss && typeof regLoss[k] === 'number') ? regLoss[k] : pct;
            var d;
            if (k === 't1') {
                d = Math.min(n, Math.ceil(n * tp));
            } else if (n === 1) {
                d = ((wiped && wiped[k]) || tp >= soloThr) ? 1 : 0; // одиночный t2..t7 больше не бессмертен!
            } else {
                d = Math.min(n, Math.ceil(n * tp));
                if (d === n && !(wiped && wiped[k]) && tp < 0.45) d = n - 1;
            }
            army[k] = n - d;
            lost[k] = d;
            totalLeft += army[k];
        });
        if (totalLeft <= 0 && !opts.noMinOne) {
            army.t1 = 1;
            if (lost.t1 > 0) lost.t1--;
        }
        return lost;
    }
    function defeatFaction(s, f) { // оплот взят: фракция разбита до конца карты, её узлы становятся нейтральными
        s.fac[f].dead = 1; s.fac[f].truce = 0; delete s.fac[f].pl;
        var code = facCode(f);
        for (var i = 0; i < N; i++) if (s.own.charAt(i) === code) { s.own = strSet(s.own, i, '0'); s.gar[i] = 0; }
        clearNemesisForFac(s, f);
    }
    // Победа (решение владельца «пали все логова»): 4 оплота фракций + Цитадель; одна Цитадель карту не завершает
    function lairsLeft(s) {
        var n = s.own.charAt(LAIR) !== '1' ? 1 : 0;
        for (var f = 0; f < 4; f++) if (s.own.charAt(FAC[f].bastion) !== '1') n++;
        return n;
    }
    function allLairsFallen(s) { return lairsLeft(s) === 0; }
    // Ранг-ап карточки сферы (§3 «как ослабить»): −WEAKEN_GAR_PCT гарнизона оплота её фракции; оплот пал — бьём по Цитадели; не ниже WEAKEN_GAR_FLOOR от исходного
    function weakenLairOnRankUp(s, sphere) {
        var f = SPHERES.indexOf(sphere);
        if (f < 0) return { ok: false, reason: 'sphere' };
        var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
        if (id < 0) return { ok: false, reason: 'fallen' };
        var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR), now = Math.max(floor, Math.round(was * (1 - C.WEAKEN_GAR_PCT)));
        if (now >= was) return { ok: false, reason: 'floor', node: id };
        s.gar[id] = now;
        pushLog(s, 'Ранг карточки «' + D.SPHERE_NAME[SPHERES[f]] + '» растёт: гарнизон «' + NODES[id].name + '» −' + (was - now) + ' (осталось ' + now + ')');
        return { ok: true, node: id, was: was, now: now };
    }
    // Ф6: Гримуар связей ↔ Королевство (0 ОД, 0 обхода капа золота)
    function applyCombo(s, comboId) {
        if (!s || s.done) return { ok: false, reason: 'state' };
        if (comboId === 'axis') {
            var best = -1, bestV = 0;
            for (var f = 0; f < 4; f++) {
                if (s.fac[f].dead) continue;
                var sum = facSum(s, f);
                if (sum > bestV) { bestV = sum; best = f; }
            }
            if (best < 0) return { ok: true, kind: 'axis', fac: -1, removed: 0 };
            var left = 1, arr = s.fac[best].sh;
            for (var i = arr.length - 1; i >= 0 && left > 0; i--) {
                var take = Math.min(arr[i], left);
                arr[i] = Math.round((arr[i] - take) * 100) / 100;
                left = Math.round((left - take) * 100) / 100;
            }
            var rem = Math.round((1 - left) * 100) / 100;
            if (rem > 0) pushLog(s, '☯ Ось покоя: снята ' + rem + ' тень у «' + FAC[best].name + '»');
            return { ok: true, kind: 'axis', fac: best, removed: rem };
        }
        if (comboId === 'blades') { s.res.st += 2; pushLog(s, '🗡 Танец клинков: +2 ⚒ Сталь'); return { ok: true, kind: 'blades', res: { st: 2 } }; }
        if (comboId === 'triumvirate') { s.res.st += 3; pushLog(s, '⚔ Триумвират силы: +3 ⚒ Сталь'); return { ok: true, kind: 'triumvirate', res: { st: 3 } }; }
        if (comboId === 'dawn') { s.res.wl += 1; s.res.st += 1; pushLog(s, '🌅 Страж рассвета: +1 🕯 Воля и +1 ⚒ Сталь'); return { ok: true, kind: 'dawn', res: { wl: 1, st: 1 } }; }
        return { ok: false, reason: 'unknown' };
    }
    // Ф6: Закрытие Цели ↔ Королевство (ресурс сферы + ослабление логова, 0 ОД)
    function applyGoalComplete(s, sphere, goalType) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'mind';
        var f = SPHERES.indexOf(sp);
        var cfg = (D.GOAL_C3_REWARD && D.GOAL_C3_REWARD[goalType]) || { pct: 0.05, res: 2 };
        var rk = D.RES_KEY[sp];
        s.res[rk] = (s.res[rk] || 0) + cfg.res;
        var drop = 0, node = -1;
        if (!s.done) {
            var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
            if (id >= 0) {
                var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR);
                var now = Math.max(floor, Math.round(was * (1 - cfg.pct)));
                if (now < was) { s.gar[id] = now; drop = was - now; node = id; }
            }
        }
        pushLog(s, '🏆 Цель достигнута («' + D.SPHERE_NAME[sp] + '»): +' + cfg.res + ' ' + D.RES_ICON[rk] + (drop > 0 ? ' · гарнизон «' + NODES[node].name + '» −' + drop : ''));
        return { ok: true, sphere: sp, res: cfg.res, resKey: rk, resIcon: D.RES_ICON[rk], drop: drop, node: node };
    }
    // Ф9: Клятва на крови выполнена ↔ Королевство (снятие теней фракции +3 ресурса + −10% логова, строго 0 ОД)
    function applyBloodOathComplete(s, sphere) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'body';
        var f = SPHERES.indexOf(sp), rk = D.RES_KEY[sp], resAdd = 3;
        s.res[rk] = (s.res[rk] || 0) + resAdd;
        var cleared = (!s.fac[f].dead) ? reduceShadow(s, f, 999) : 0;
        var drop = 0, node = -1;
        if (!s.done) {
            var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
            if (id >= 0) {
                var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR);
                var now = Math.max(floor, Math.round(was * 0.9));
                if (now < was) { s.gar[id] = now; drop = was - now; node = id; }
            }
        }
        pushLog(s, '🩸 Клятва на крови («' + D.SPHERE_NAME[sp] + '»): +' + resAdd + ' ' + D.RES_ICON[rk] + (cleared > 0 ? ' · снято теней ' + cleared : '') + (drop > 0 ? ' · «' + NODES[node].name + '» −' + drop : ''));
        return { ok: true, sphere: sp, res: resAdd, resKey: rk, resIcon: D.RES_ICON[rk], cleared: cleared, drop: drop, node: node };
    }
    // Ф9: Задание дня ↔ Королевство (+1..2 самого дефицитного ресурса сферы, строго 0 ОД, не обходит кап золота)
    function applyDailyQuestReward(s, resAmt) {
        if (!s) return { ok: false, reason: 'state' };
        var amt = Math.max(1, Math.min(3, Math.floor(Number(resAmt) || 1)));
        var bestK = 'st', bestV = Infinity;
        ['st', 'kn', 'wl', 'in'].forEach(function(k) {
            var v = s.res[k] || 0;
            if (v < bestV) { bestV = v; bestK = k; }
        });
        s.res[bestK] = (s.res[bestK] || 0) + amt;
        return { ok: true, res: amt, resKey: bestK, resIcon: D.RES_ICON[bestK], resName: D.RES_NAME[bestK] };
    }
    // Ф13 + 3.10: Помодоро (25 мин фокуса) ↔ Королевство (+1 ресурс сферы + 2 опыта герою + 1 Пристрелочный залп, строго 0 ОД)
    function applyPomodoro(s, sphere) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'mind';
        var h = SPHERES.indexOf(sp), rk = D.RES_KEY[sp];
        s.res[rk] = (s.res[rk] || 0) + 1;
        addXp(s, h, 2);
        var maxPb = C.POMO_BARRAGE_MAX || 2, hadPb = s.pb || 0, gotBarrage = hadPb < maxPb;
        if (gotBarrage) s.pb = hadPb + 1;
        pushLog(s, '🍅 Фокус («' + D.SPHERE_NAME[sp] + '»): +1 ' + D.RES_ICON[rk] + ', +2 опыта герою' + (gotBarrage ? ', 🎯 +1 пристрелочный залп' : ''));
        return { ok: true, sphere: sp, hero: h, res: 1, resKey: rk, resIcon: D.RES_ICON[rk], xp: 2, barrage: gotBarrage, barrages: s.pb || 0 };
    }
    function commitBattle(s, h, id, b, out, meta) { // общая фиксация боя (авторасчёт и ручной Total War бой Т1)
        meta = meta || {};
        var hero = s.heroes[h], prevOwner = s.own.charAt(id), pf = facOf(prevOwner), hadRaid = raidActive(s);
        if (hadRaid && s.ord) s.ord.f = 1; // «Вылазка»: первый бой дня потрачен
        s.bc++;
        var losses = applyLoss(hero.army, out.attritionPct, { regLoss: meta.regLoss, wipedTiers: meta.wipedTiers });
        // 3.8 Хардкор + 3.10 Капеллан: выбитые до 0 тиры теряют опыт ветеранства (и присягу); тяжёлое поражение (≥25% потерь) подрывает закалку (−2 XP, у Капеллана −1)
        var xpDrop = (h === 2 && heroSpec(s, 2) === 'b') ? 1 : 2;
        D.UNIT_KEYS.forEach(function(k) {
            if ((hero.army[k] || 0) <= 0) {
                setUnitXp(s, h, k, 0);
                if (s.po && s.po.h === h && s.po.tier === k) delete s.po;
            }
            else if (!out.win && out.attritionPct >= 0.25 && unitXp(s, h, k) > 0) setUnitXp(s, h, k, Math.max(0, unitXp(s, h, k) - xpDrop));
        });
        var n = NODES[id], lootOut = { g: 0, r: 0, rKey: null }, effects = [];
        var nemBefore = nemesisAt(s, id);
        if (s.fsb === id) delete s.fsb; // 3.13: одноразовый «Прорыв Фокус-осады» на узле расходуется в бою
        if (out.win) {
            var sgBefore = siegeAt(s, id);
            var hadSiegeEngine = !!(sgBefore && sgBefore.ram);
            clearSiegeAt(s, id);
            if (pf >= 0 && id !== FAC[pf].bastion) (s.fac[pf].lost = s.fac[pf].lost || []).push(id); // фракция ответит контратакой на этой неделе
            s.own = strSet(s.own, id, '1'); s.gar[id] = 0; hero.node = id;
            onHeroMoved(s, h);
            if (pf >= 0 && id !== FAC[pf].bastion) planCounter(s, pf); // 3.5 Э2, правило 3: видимая причина смены плана — с записью в журнал
            var loot = D.LOOT[n.type] || {}, lm = D.SKILL[SPHERES[h]].kind === null ? 1 + C.DIPLO_LOOT * hero.sk : 1;
            var crsGoldMult = activeCrisis(s) === 'black_winter' ? 1.50 : 1; // 3.10 Чёрная зима: +50% золота за победы
            var gold = Math.round((loot.g || 0) * (_rb.loot > 0 ? lm + _rb.loot : lm) * crsGoldMult);
            if (nemBefore) {
                gold += nemBefore.gold;
                delete s.nem[String(id)];
                if (!Object.keys(s.nem).length) delete s.nem;
                s.nemk = Math.min(999, (s.nemk || 0) + 1);
                effects.push('☠ Немезида повержена: награда +' + nemBefore.gold + ' 💰');
            }
            if (meta.manual && out.ratio < 0.90) {
                var newScar = awardScar(s, h);
                if (newScar) effects.push(newScar.icon + ' Боевой шрам «' + newScar.name + '»: ' + newScar.desc);
            }
            if (activePact(s) === 'duel' && b.countered) {
                gold += C.PACT_DUEL_GOLD;
                effects.push('⚔ Клятва реванша: +' + C.PACT_DUEL_GOLD + ' 💰 за ответ ×2');
            }
            // 3.7 Т10: командирские черты за боевые подвиги (0 ОД)
            if (hadSiegeEngine && bumpTraitStat(s, h, 'sg') >= 2 && awardTrait(s, h, 'siege_master')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.siege_master.name + '»: ' + D.HERO_TRAITS.siege_master.desc);
            }
            if (meta.manual && out.attritionPct <= 0.08 && awardTrait(s, h, 'frugal')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.frugal.name + '»: ' + D.HERO_TRAITS.frugal.desc);
            }
            if (meta.manual && (meta.flankCount || 0) > 0 && bumpTraitStat(s, h, 'fl') >= 2 && awardTrait(s, h, 'flanker')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.flanker.name + '»: ' + D.HERO_TRAITS.flanker.desc);
            }
            s.res.g += gold; lootOut.g = gold;
            if (n.type === 'cache' && s.stk[h] >= C.SHRINE_STREAK && hero.sk < C.SKILL_MAX) { // святилище: серия дел сферы героя → навык
                hero.sk++;
                var skTxt = D.HERO_NAME[SPHERES[h]] + ' постиг «' + D.SKILL[SPHERES[h]].name + '» ' + hero.sk + '/' + C.SKILL_MAX;
                pushLog(s, skTxt); effects.push('🎓 ' + skTxt);
            }
            if (loot.r && n.sphere) { var rk = D.RES_KEY[n.sphere]; s.res[rk] += loot.r; lootOut.r = loot.r; lootOut.rKey = rk; }
            addXp(s, h, meta.manual ? 4 : 3);
            if (n.type === 'town') { // освобождение: осада снята, первые FREE_DAYS дней оборона города −30%
                var lt = SPHERES.indexOf(n.sphere);
                s.sg[lt] = 0;
                if (!Array.isArray(s.lib)) s.lib = [0, 0, 0, 0];
                s.lib[lt] = s.day;
                effects.push('🏰 Город освобождён (оборона −30% ещё ' + C.FREE_DAYS + ' дн.)');
            }
            if (id === LAIR || (pf >= 0 && id === FAC[pf].bastion)) {
                s.bk = Math.min(C.BOSS_KEYS_MAX, (s.bk || 0) + 1); // логово пало — ключ вызова Поверенного Тьмы
                effects.push('🗝 Получен ключ вызова Поверенного Тьмы');
            }
            if (id === LAIR) {
                if (allLairsFallen(s)) { s.done = true; pushLog(s, 'Победа! «' + n.name + '» пала — все логова взяты, карта пройдена'); effects.push('🏆 Все логова пали — карта пройдена!'); }
                else { pushLog(s, '«' + n.name + '» пала; осталось логов: ' + lairsLeft(s) + '. Победа — когда падут все пять'); effects.push('🏴 Цитадель пала · осталось логов: ' + lairsLeft(s)); }
            }
            else if (pf >= 0 && id === FAC[pf].bastion) {
                defeatFaction(s, pf);
                pushLog(s, D.HERO_NAME[SPHERES[h]] + ' разбил «' + FAC[pf].name + '»: оплот взят' + (gold ? ' (+' + gold + ' 💰)' : '') + ' · осталось логов: ' + lairsLeft(s));
                effects.push('🏴 Оплот «' + FAC[pf].name + '» пал — фракция разбита');
                if (allLairsFallen(s)) { s.done = true; pushLog(s, 'Победа! Оплот «' + FAC[pf].name + '» — последнее логово, карта пройдена'); effects.push('🏆 Все логова пали — карта пройдена!'); }
            }
            else pushLog(s, D.HERO_NAME[SPHERES[h]] + (n.type === 'town' ? ' освободил город: ' : ' взял: ') + n.name + (n.type === 'town' ? ' (оборона −30% ещё ' + C.FREE_DAYS + ' дн.)' : '') + (gold ? ' (+' + gold + ' 💰)' : ''));
            markSeen(s);
        } else {
            if (!meta.retreated && out.attritionPct >= 0.25) {
                var infW = inflictWound(s, h); // 3.10: разгром ≥25% наносит 3-дн. ранение (лечится 2 делами сферы!)
                if (infW) effects.push(infW.icon + ' Ранение «' + infW.name + '» (' + infW.desc + ') — вылечат ' + C.WOUND_DEEDS + ' дела сферы');
            }
            if (!meta.retreated && pf >= 0 && id !== LAIR) {
                if (nemBefore && nemBefore.mut === 'reaver' && s.res.g > 0) {
                    var stolen = Math.min(s.res.g, C.NEMESIS_REAVER_GOLD || 20);
                    s.res.g -= stolen;
                    effects.push('💰 Грабитель казны унёс −' + stolen + ' 💰!');
                }
                var nemRes = spawnOrRankNemesis(s, pf, id);
                if (nemRes) effects.push('☠ ' + (nemRes.ranked ? 'Немезида возвысилась (ур. ' + nemRes.lvl + ')' : 'Появился Капитан-Немезида') + ' на «' + n.name + '»');
            }
            pushLog(s, D.HERO_NAME[SPHERES[h]] + (meta.retreated ? ': отход от «' + n.name + '»' : ': штурм «' + n.name + '» отбит') + ' (потери ' + Math.round(out.attritionPct * 100) + '%)');
        }
        // 3.6 Т7 + 3.8 Хардкор: опыт ветеранства (ручной бой +2/+3 при победе, +1 при организованном отходе или лёгком поражении <25%; разгром ≥25% срезает закалку выше)
        var xpGain = meta.manual
            ? (out.win ? (meta.grade === 'heroic' ? C.VET_XP_HEROIC : C.VET_XP_MANUAL_WIN) : (meta.retreated || out.attritionPct < 0.25 ? C.VET_XP_LOSS : 0))
            : (out.win && out.ratio <= 2.2 ? C.VET_XP_AUTO : 0);
        var promos = xpGain > 0 ? grantUnitXp(s, h, xpGain) : [];
        promos.forEach(function(pr) {
            effects.push('⭐ ' + pr.unitName + ' → ' + pr.rankName + ' ' + pr.stars + ' (+' + Math.round(pr.atk * 100) + '% силы, +' + pr.morale + ' духа)');
        });
        return {
            ok: true, win: out.win, ratio: out.ratio, attritionPct: out.attritionPct,
            node: id, hero: h, faction: pf, manual: !!meta.manual, grade: meta.grade || null, retreated: !!meta.retreated, savedPct: meta.savedPct || 0,
            stance: b.stance, countered: b.countered, tactic: b.tactic, effP: b.effP, raidUsed: hadRaid, pact: b.pact,
            relicAtk: b.relicAtk, relicAttr: b.relicAttr, relicTactic: b.relicTactic,
            baseAtk: b.baseAtk, atk: b.atk, baseDef: b.baseDef, def: b.def,
            losses: losses, loot: lootOut, effects: effects, promotions: promos
        };
    }
    function engage(s, h, id, tactic) { // бой героя h с соседним враждебным узлом (авторасчёт); {ok, win?, reason?}
        if (s.done) return { ok: false, reason: 'done' };
        var hero = s.heroes[h];
        if (ADJ[hero.node].indexOf(id) < 0) return { ok: false, reason: 'far' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        var cost = nodeCost(s, id, h);
        if (s.ap[h] < cost) return { ok: false, reason: 'ap' };
        s.ap[h] -= cost;
        var b = battleParams(s, h, id, tactic);
        var out = assaultOutcome(b.atk, b.def, { rand: mulberry32(hashStr(s.day + '|' + s.bc)), attritionMult: b.attrMult });
        return commitBattle(s, h, id, b, out, { manual: false });
    }
    function engageManual(s, h, id, tactic, manualOut) { // 3.6 Т1: фиксация фазового боя Total War (строго те же проверки ОД и единый commitBattle)
        if (s.done) return { ok: false, reason: 'done' };
        var hero = s.heroes[h];
        if (ADJ[hero.node].indexOf(id) < 0) return { ok: false, reason: 'far' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        var cost = nodeCost(s, id, h);
        if (s.ap[h] < cost) return { ok: false, reason: 'ap' };
        if (!manualOut || typeof manualOut !== 'object') return { ok: false, reason: 'arg' };
        s.ap[h] -= cost;
        var b = battleParams(s, h, id, tactic);
        var pct = Number(manualOut.attritionPct);
        if (!isFinite(pct)) pct = manualOut.win ? 0.14 : 0.30;
        pct = Math.max(0.04, Math.min(0.55, pct));
        var out = { win: !!manualOut.win, ratio: isFinite(Number(manualOut.ratio)) ? Number(manualOut.ratio) : (b.def > 0 ? b.atk / b.def : Infinity), attritionPct: pct };
        if (manualOut.usedSupply) consumeSupply(s, h, manualOut.usedSupply);
        var resM = commitBattle(s, h, id, b, out, { manual: true, grade: manualOut.grade || null, retreated: !!manualOut.retreated, savedPct: manualOut.savedPct || 0, flankCount: manualOut.flankCount || 0, regLoss: manualOut.regLoss || null, wipedTiers: manualOut.wipedTiers || null });
        if (resM.ok && resM.win && isNodeSupplied(s, s.heroes[h].node)) setHeroSupply(s, h, C.SUPPLY_MAX);
        return resM;
    }

    // ---------- города: найм, жилища, залы, передача армий ----------
    function townAt(s, h) { // индекс города (= сферы), в котором стоит герой h, иначе -1
        var t = D.TOWNS.indexOf(s.heroes[h].node);
        return (t >= 0 && townOwned(s, t)) ? t : -1; // в захваченном фракцией городе ни нанять, ни построить
    }
    function resNeed(unit, n, townIdx) { // ресурсы за n существ: свой, соседний (+1) и противоположный (+2) по кольцу
        var own = D.RES_KEY[SPHERES[townIdx]], nb = D.RES_KEY[SPHERES[(townIdx + 1) % 4]], opp = D.RES_KEY[SPHERES[(townIdx + 2) % 4]], out = {};
        if (unit.own) out[own] = n * unit.own;
        if (unit.nb) out[nb] = (out[nb] || 0) + n * unit.nb;
        if (unit.opp) out[opp] = (out[opp] || 0) + n * unit.opp;
        return out;
    }
    function canPay(s, gold, need) {
        if (s.res.g < gold) return 'gold';
        for (var k in need) if (need[k] > 0 && s.res[k] < need[k]) return k;
        return null;
    }
    function pay(s, gold, need) { s.res.g -= gold; for (var k in need) s.res[k] -= need[k]; }
    function hireDiscount(s, townIdx) {
        var edDisc = (townIdx >= 0 && regionEdict(s, townIdx) === 'levy') ? C.EDICT_LEVY_DISC : 0;
        var seasDisc = currentSeason(s).id === 'autumn' ? 0.10 : 0; // 3.7/3.8 Осень: найм дешевле на 10%
        var crsAdd = activeCrisis(s) === 'famine_year' ? 0.20 : 0; // 3.10 Голодный год: найм +20%
        var d = 1 - C.HALL_DISC * hall(s, 'ties') - edDisc - seasDisc + crsAdd + (bastionTraitActive(s, 3) ? C.TRAIT_ESTRANGE_HIRE : 0);
        return Math.max(0.55, _rb.hire > 0 ? d - _rb.hire : d);
    }
    function hireGold(s, tier, n, townIdx) { return Math.ceil(n * D.UNITS[tier].cost * hireDiscount(s, townIdx)); }
    function hire(s, h, tier, n) {
        n = Math.floor(Number(n));
        var u = D.UNITS[tier];
        if (!u || !(n >= 1)) return { ok: false, reason: 'arg' };
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away' };
        var town = s.towns[t];
        if (tier !== 't1' && !town.dw[tier]) return { ok: false, reason: 'nodwelling' };
        if (n > (town.pool[tier] || 0)) return { ok: false, reason: 'pool' };
        var gold = hireGold(s, tier, n, t), need = resNeed(u, n, t), lack = canPay(s, gold, need);
        if (lack) return { ok: false, reason: lack === 'gold' ? 'gold' : 'res', res: lack };
        pay(s, gold, need);
        var prevN = s.heroes[h].army[tier] || 0;
        town.pool[tier] = (town.pool[tier] || 0) - n; s.heroes[h].army[tier] = prevN + n;
        blendUnitXp(s, h, tier, prevN, n, 0); // 3.6 Т7: свежие новобранцы честно усредняют опыт стека
        return { ok: true, cost: gold };
    }
    function hireAll(s, h) { // 3.5 Э4/Э6: «Нанять всех» — одним действием нанимает максимум доступных t7 → ... → t1
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away', total: 0, hired: {} };
        var town = s.towns[t], hired = {}, total = 0, cost = 0;
        D.UNIT_KEYS.slice().reverse().forEach(function(tier) {
            if (tier !== 't1' && !town.dw[tier]) return;
            var pool = town.pool[tier] || 0;
            if (pool <= 0) return;
            var u = D.UNITS[tier], own = D.RES_KEY[SPHERES[t]], nb = D.RES_KEY[SPHERES[(t + 1) % 4]], opp = D.RES_KEY[SPHERES[(t + 2) % 4]];
            var maxN = pool;
            if (u.own > 0) maxN = Math.min(maxN, Math.floor(s.res[own] / u.own));
            if (u.nb > 0) maxN = Math.min(maxN, Math.floor(s.res[nb] / u.nb));
            if (u.opp > 0) maxN = Math.min(maxN, Math.floor(s.res[opp] / u.opp));
            var unitG = Math.max(1, u.cost * hireDiscount(s, t));
            maxN = Math.min(maxN, Math.floor(s.res.g / unitG));
            while (maxN > 0 && hireGold(s, tier, maxN, t) > s.res.g) maxN--;
            if (maxN > 0) {
                var r = hire(s, h, tier, maxN);
                if (r.ok) { hired[tier] = maxN; total += maxN; cost += r.cost; }
            }
        });
        return total > 0 ? { ok: true, hired: hired, total: total, cost: cost } : { ok: false, reason: 'none', hired: hired, total: 0, cost: 0 };
    }
    function townBuiltToday(s, t) { return !!(s.towns[t] && s.towns[t].bd === s.day); }
    function townHallCost(s, t) {
        var lv = townHall(s, t);
        if (lv >= C.TOWN_HALL_MAX) return null;
        var d = D.TOWN_HALL[lv], own = D.RES_KEY[SPHERES[t]], nb = D.RES_KEY[SPHERES[(t + 1) % 4]], need = {};
        if (d.own) need[own] = d.own;
        if (d.nb) need[nb] = d.nb;
        var g = _rb.build > 0 ? Math.max(1, Math.ceil(d.g * (1 - _rb.build))) : d.g;
        return { g: g, need: need, gold: _rb.income > 0 ? Math.round(d.gold * (1 + _rb.income)) : d.gold };
    }
    function dwellingCost(s, t, tier) {
        var d = D.DWELLING[tier], own = D.RES_KEY[SPHERES[t]], nb = D.RES_KEY[SPHERES[(t + 1) % 4]], opp = D.RES_KEY[SPHERES[(t + 2) % 4]], need = {};
        if (d.own) need[own] = d.own;
        if (d.nb) need[nb] = (need[nb] || 0) + d.nb;
        if (d.opp) need[opp] = (need[opp] || 0) + d.opp;
        var g = _rb.build > 0 ? Math.max(1, Math.ceil(d.g * (1 - _rb.build))) : d.g;
        return { g: g, need: need };
    }
    function dwellingPrereq(s, t, tier) { // null — условия выполнены; иначе описание недостающего условия
        var d = D.DWELLING[tier], town = s.towns[t];
        if (!d || !d.req) return null;
        if (d.req.dw && !town.dw[d.req.dw]) return { kind: 'dw', need: d.req.dw };
        if (d.req.th && townHall(s, t) < d.req.th) return { kind: 'th', need: d.req.th };
        if (d.req.hall && town.hall < d.req.hall) return { kind: 'hall', need: d.req.hall };
        return null;
    }
    function buildTownHall(s, t) { // 3.5 Э6: Ратуша (0..3), издалека (Д6), 1 стройка/день на город
        if (s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || !townOwned(s, t)) return { ok: false, reason: 'lost' };
        var lv = townHall(s, t);
        if (lv >= C.TOWN_HALL_MAX) return { ok: false, reason: 'max' };
        if (townBuiltToday(s, t)) return { ok: false, reason: 'day' };
        var c = townHallCost(s, t), lack = canPay(s, c.g, c.need);
        if (lack) return { ok: false, reason: lack === 'gold' ? 'gold' : 'res', res: lack };
        pay(s, c.g, c.need); s.towns[t].th = lv + 1; s.towns[t].bd = s.day;
        return { ok: true, lvl: s.towns[t].th };
    }
    function buildDwellingAt(s, t, tier) { // 3.5 Э6: жилище t2..t7, издалека (Д6), 1 стройка/день на город
        if (s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || !townOwned(s, t)) return { ok: false, reason: 'lost' };
        if (!D.DWELLING[tier]) return { ok: false, reason: 'arg' };
        var town = s.towns[t];
        if (town.dw[tier]) return { ok: false, reason: 'built' };
        if (townBuiltToday(s, t)) return { ok: false, reason: 'day' };
        var pre = dwellingPrereq(s, t, tier);
        if (pre) return { ok: false, reason: 'prereq', need: pre };
        var c = dwellingCost(s, t, tier), lack = canPay(s, c.g, c.need);
        if (lack) return { ok: false, reason: lack === 'gold' ? 'gold' : 'res', res: lack };
        pay(s, c.g, c.need); town.dw[tier] = 1; town.bd = s.day;
        return { ok: true };
    }
    function buildDwelling(s, h, tier) { // совместимость: через стоящего в городе героя
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away' };
        return buildDwellingAt(s, t, tier);
    }
    function hallCost(s, t) { return C.HALL_COST * (s.towns[t].hall + 1); }
    function buyHallAt(s, t) { // 3.5 Э6: зал сферы, издалека (Д6), 1 стройка/день на город
        if (s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || !townOwned(s, t)) return { ok: false, reason: 'lost' };
        var town = s.towns[t];
        if (town.hall >= C.HALL_MAX) return { ok: false, reason: 'max' };
        if (townBuiltToday(s, t)) return { ok: false, reason: 'day' };
        var key = D.RES_KEY[SPHERES[t]], c = hallCost(s, t);
        if (s.res[key] < c) return { ok: false, reason: 'res', res: key };
        s.res[key] -= c; town.hall++; town.bd = s.day;
        return { ok: true, cost: c };
    }
    function buyHall(s, h) { // совместимость: через стоящего в городе героя
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away' };
        return buyHallAt(s, t);
    }
    function townFullyBuilt(s, t) {
        if (!(t >= 0 && t < 4)) return false;
        var town = s.towns[t];
        return townHall(s, t) >= C.TOWN_HALL_MAX && town.hall >= C.HALL_MAX && D.DWELLING_KEYS.every(function(k) { return !!town.dw[k]; });
    }
    function recommendBuild(s, t) { // 3.5 Э6 «Совет»: первая доступная (или ближайшая по условиям) постройка города t
        if (s.done || !townOwned(s, t) || townBuiltToday(s, t)) return null;
        var town = s.towns[t], lv = townHall(s, t), hl = town.hall;
        var seq = [
            { id: 'hall', need: hl < 1, fn: function() { return canPay(s, 0, (function() { var o = {}; o[D.RES_KEY[SPHERES[t]]] = hallCost(s, t); return o; })()) === null; } },
            { id: 't2',   need: !town.dw.t2 },
            { id: 'th',   need: lv < 1 },
            { id: 't3',   need: !town.dw.t3 },
            { id: 't4',   need: !town.dw.t4 },
            { id: 'hall', need: hl < 2 },
            { id: 't5',   need: !town.dw.t5 },
            { id: 'th',   need: lv < 2 },
            { id: 't6',   need: !town.dw.t6 },
            { id: 'hall', need: hl < 3 },
            { id: 'th',   need: lv < 3 },
            { id: 't7',   need: !town.dw.t7 }
        ];
        var nextOpen = null;
        for (var i = 0; i < seq.length; i++) {
            var it = seq[i]; if (!it.need) continue;
            var id = it.id, ok = false, preOk = true;
            if (id === 'hall') { ok = s.res[D.RES_KEY[SPHERES[t]]] >= hallCost(s, t); }
            else if (id === 'th') { var tc = townHallCost(s, t); ok = !!(tc && !canPay(s, tc.g, tc.need)); }
            else { preOk = !dwellingPrereq(s, t, id); var dc = dwellingCost(s, t, id); ok = preOk && !canPay(s, dc.g, dc.need); }
            if (ok) return id;
            if (preOk && !nextOpen) nextOpen = id;
        }
        return nextOpen;
    }
    function transfer(s, from, to, tier, n) { // герои на одном узле передают войска (сбор армии перед штурмом)
        n = Math.floor(Number(n));
        if (from === to || !(n >= 1) || !D.UNITS[tier]) return { ok: false, reason: 'arg' };
        if (s.heroes[from].node !== s.heroes[to].node) return { ok: false, reason: 'apart' };
        var have = s.heroes[from].army[tier] || 0;
        if (n > have) return { ok: false, reason: 'army' };
        var fromXp = unitXp(s, from, tier), toHave = s.heroes[to].army[tier] || 0;
        s.heroes[from].army[tier] = have - n; s.heroes[to].army[tier] = toHave + n;
        blendUnitXp(s, to, tier, toHave, n, fromXp);
        if (have - n <= 0) setUnitXp(s, from, tier, 0);
        return { ok: true };
    }
    function transferAll(s, from, to) {
        if (from === to || s.heroes[from].node !== s.heroes[to].node) return { ok: false, reason: 'apart' };
        D.UNIT_KEYS.forEach(function(k) {
            var n = s.heroes[from].army[k] || 0;
            if (n > 0) {
                var fromXp = unitXp(s, from, k), toHave = s.heroes[to].army[k] || 0;
                s.heroes[from].army[k] = 0; s.heroes[to].army[k] = toHave + n;
                blendUnitXp(s, to, k, toHave, n, fromXp);
                setUnitXp(s, from, k, 0);
            }
        });
        return { ok: true };
    }

    // ---------- конец дня и недели ----------
    // input: {silent, honest, overdue} — массивы по 4 сферам (или числа — тогда всё идёт Разуму): срывы закрываемых суток из хуков Ф0
    function perSphere(v) { if (Array.isArray(v)) return [0, 1, 2, 3].map(function(i) { return Math.max(0, Number(v[i]) || 0); }); var o = zeros(4); o[1] = Math.max(0, Number(v) || 0); return o; }
    function dayEnd(s, nextDay, input) {
        input = input || {};
        var sl = perSphere(input.silent), hn = perSphere(input.honest), ov = perSphere(input.overdue), shadows = zeros(4);
        var rest = isRestDay(s, s.day); // закрываем объявленный отдых: теней нет (молчание, честный пропуск и просрочка)
        var protectedDay = rest || !!s.lz.on; // Ф5: день в отдыхе или лазарете замораживает серию сферы (как Ф2 для привычек)
        for (var f = 0; f < 4; f++) {
            shadows[f] = protectedDay ? 0 : sl[f] + 0.5 * hn[f] + ov[f]; // лазарет и отдых: срывы не копятся
            s.fac[f].sh.push(shadows[f]); while (s.fac[f].sh.length > 7) s.fac[f].sh.shift();
        }
        if (s.lz.on) { s.lz.left = Math.max(0, s.lz.left - 1); if (s.lz.left === 0) s.lz.on = 0; }
        if (s.deedsToday === 0) s.idle++; else s.idle = 0;
        for (var i = 0; i < 4; i++) s.ap[i] = Math.min(C.AP_CARRY, s.ap[i]); // сгорает; перенос ≤ AP_CARRY на героя (ОД не прибавляются)
        var inc = 0; // доход — по городам: Ратуша 0..3 + золото зала Связей; осаждённый (sg>0) платит SIEGE_TOLL
        for (var gt = 0; gt < 4; gt++) if (townOwned(s, gt))
            inc += (townIncome(s, gt) + (SPHERES[gt] === 'ties' ? C.HALL_GOLD * s.towns[gt].hall : 0)) * (s.sg[gt] > 0 ? C.SIEGE_TOLL : 1);
        inc += tickTradeRoutes(s); // 3.7 Т13: доход активных торговых путей (+4 💰/д пока дорога твоя)
        s.res.g += Math.round(inc);
        tickUpkeep(s); // 3.8 Хардкор: ежедневное жалование элите t3–t7 (при пустой казне — долг, упадок духа и дезертирство)
        tickSupply(s); // 3.9: линии снабжения героев (3/3 припасов; в отрыве от своих дорог — голод и зимнее истощение)
        tickWounds(s); // 3.10: суточный счётчик ранений героев
        tickBloodContract(s, shadows, protectedDay); // 3.10: суточная проверка Кровавого контракта
        recordMirrorDayEnd(s, nextDay, shadows, protectedDay); // 3.13: Зеркало Порока — учёт слабого дня недели и засада/домино на завтра (0 ОД)
        var mineYield = C.MINE_DAY + (activePact(s) === 'tithe' ? C.PACT_TITHE_MINE : 0);
        for (var m = 0; m < 4; m++) if (s.own.charAt(D.MINES[m]) === '1') {
            var extraSteel = (m === 0 && activeBiome(s) === 'iron_bastion') ? 1 : 0; // 3.12 Осадный рубеж: +1 ⚒/д со стальной шахты
            s.res[D.RES_KEY[SPHERES[m]]] += mineYield + extraSteel;
        }
        for (var q = 0; q < 4; q++) s.stk[q] = s.apDay[q] > 0 ? Math.min(99, s.stk[q] + 1) : (protectedDay ? s.stk[q] : 0); // Ф5: в отдых/лазарет серия сферы заморожена
        for (var w = 0; w < 4; w++) {
            if (s.stk[w] === C.WEAKEN_STREAK && !s.fac[w].dead) pushLog(s, 'Серия ' + C.WEAKEN_STREAK + ' дней дел «' + D.SPHERE_NAME[SPHERES[w]] + '»: «' + FAC[w].name + '» ослаблена на ' + Math.round(C.WEAKEN_STREAK_PCT * 100) + '%'); // ровно 7 — событие пересечения; повторится только после обрыва и новой серии
            if (s.stk[w] >= C.WEAKEN_STREAK) awardTrait(s, w, 'unbroken'); // 3.7 Т10 «Несломленный»
        }
        s.apDay = zeros(4); s.tasksToday = 0; s.deedsToday = 0; s.dc = zeros(4); s.gd = 0;
        for (var o = 0; o < 4; o++) if (s.ob[o] === 1) { s.ob[o] = 0; s.obb[o] = 0; } // непринятый за сутки челлендж обелиска сгорает; взятая награда (2) остаётся
        s.day = String(nextDay);
        delete s.eot; // «Закончить ход» живёт до смены суток; новый день — новый ход
        delete s.ord; // 3.5 Э4: приказ дня сбрасывается на смене суток
        delete s.evp; // 3.5 Э4: невыполненное обещание события сгорает в полночь без штрафа
        delete s.ud; // 3.6 Т7: дневной лимит муштры армии сбрасывается на смене суток
        for (var bti = 0; bti < 4; bti++) delete s.towns[bti].bd; // 3.5 Э6: 1 стройка в день на город
        var curWeek = DAY_RE.test(String(nextDay)) ? weekKey(String(nextDay)) : String(nextDay); // аудит 2026-12-07: прошедшие дни отдыха текущей недели храним до понедельника, чтобы лимит REST_PER_WEEK (2/нед) не обнулялся каждый день
        if (restArr(s).some(function(k) { return k < curWeek; })) s.rest = restArr(s).filter(function(k) { return k >= curWeek; });
        if (Array.isArray(s.lib)) for (var ft = 0; ft < 4; ft++) { var fd = s.lib[ft]; if (fd && dayDiff(fd, nextDay) >= C.FREE_DAYS) s.lib[ft] = 0; } // «освобождение» истекло
        tickRaidAndSiege(s); // 3.6 Т3: фуражировка в стойке «Налёт» и суточный прогресс осад/тарана
        return { shadows: shadows };
    }

    // ---------- обелиски: реальные челленджи ----------
    function obeliskAt(s, h) { var id = s.heroes[h].node; return NODES[id].type === 'obelisk' ? SPHERES.indexOf(NODES[id].sphere) : -1; } // индекс обелиска (= сфера региона) под героем, иначе -1
    function obeliskLeft(s, k) { return Math.max(0, D.OBELISK.NEED - (s.dc[k] - s.obb[k])); }
    function obeliskActivate(s, h) {
        var k = obeliskAt(s, h);
        if (k < 0) return { ok: false, reason: 'away' };
        if (s.ob[k] === 2) return { ok: false, reason: 'claimed' };
        if (s.ob[k] === 1) return { ok: false, reason: 'active' };
        s.ob[k] = 1; s.obb[k] = s.dc[k];
        pushLog(s, 'Обелиск «' + D.SPHERE_NAME[SPHERES[k]] + '»: сделай ' + D.OBELISK.NEED + ' дела сферы сегодня');
        return { ok: true };
    }
    function revealAround(s, id, radius) { // открывает узлы в радиусе по рёбрам
        var seen = s.seen, frontier = [id], dist = {}; dist[id] = 0;
        while (frontier.length) {
            var u = frontier.shift();
            if (seen.charAt(u) !== '1') seen = strSet(seen, u, '1');
            if (dist[u] >= radius) continue;
            ADJ[u].forEach(function(v) { if (dist[v] === undefined) { dist[v] = dist[u] + 1; frontier.push(v); } });
        }
        s.seen = seen;
    }
    function obeliskClaim(s, h) {
        var k = obeliskAt(s, h);
        if (k < 0) return { ok: false, reason: 'away' };
        if (s.ob[k] !== 1) return { ok: false, reason: s.ob[k] === 2 ? 'claimed' : 'idle' };
        if (obeliskLeft(s, k) > 0) return { ok: false, reason: 'left', left: obeliskLeft(s, k) };
        s.ob[k] = 2; s.res[D.RES_KEY[SPHERES[k]]] += D.OBELISK.RES; addXp(s, h, D.OBELISK.XP);
        revealAround(s, s.heroes[h].node, D.OBELISK.REVEAL);
        pushLog(s, 'Обелиск «' + D.SPHERE_NAME[SPHERES[k]] + '» отвечает: +' + D.OBELISK.RES + ' ' + D.RES_ICON[D.RES_KEY[SPHERES[k]]] + ', карта открыта');
        return { ok: true };
    }

    // ---------- новая карта-сезон ----------
    // Перенос с завершённой карты в формате «наследия» (казна, залы, навыки, армия, уровни); победа повышает сложность следующей карты
    function carryLegacy(s) {
        var power = 0; s.heroes.forEach(function(hh, i) { power += armyPower(s, i); });
        var thArr = s.towns.map(function(t) { return (t.th || 0) >= 2 ? 1 : 0; });
        var lg = {
            g: Math.min(C.CARRY_GOLD_MAX, Math.floor(s.res.g * C.CARRY_GOLD_SHARE)),
            hall: s.towns.map(function(t) { return t.hall >= 2 ? 1 : 0; }),
            sk: s.heroes.map(function(hh) { return hh.sk >= 1 ? 1 : 0; }),
            a: Math.floor(Math.min(D.LEGACY.ARMY_POWER_MAX, Math.floor(power * D.LEGACY.ARMY_SHARE)) / 2 / 4),
            l: s.heroes.map(function(hh) { return Math.min(D.LEGACY.LVL_MAX, hh.lvl); })
        };
        if (thArr.some(function(v) { return v > 0; })) lg.th = thArr; // 3.5 Э6: Ратуша ≥ 2 → 1 на новую карту
        if (s.ug && typeof s.ug === 'object') { // 3.6 Т6: снаряжение ≥ 2 переносится на ур. 1
            var ugCarry = {}, anyUg = false;
            (D.ARMY_UPGRADE_KEYS || []).forEach(function(uk) { if ((s.ug[uk] || 0) >= 2) { ugCarry[uk] = 1; anyUg = true; } });
            if (anyUg) lg.ug = ugCarry;
        }
        return lg;
    }
    function newMap(s, pactId, pillarName) {
        var nextCyc = s.done ? (s.cyc || 0) + 1 : (s.cyc || 0), nextMp = (s.mp || 1) + 1;
        var opts = { cyc: nextCyc, mp: nextMp };
        if (typeof pactId === 'string' && D.PACTS && D.PACTS[pactId]) opts.pact = pactId;
        if (nextMp >= 2 && Array.isArray(D.BIOME_KEYS) && D.BIOME_KEYS.length) {
            opts.bio = D.BIOME_KEYS[(nextMp - 2) % D.BIOME_KEYS.length]; // 3.12: Карта 2 Ледяной рубеж, Карта 3 Расколотые королевства, Карта 4 Осадный рубеж
        }
        var n = newState(s.day, carryLegacy(s), opts);
        n.bk = s.bk || 0; n.gd = s.gd || 0; // ключи вызова переносятся; дневной потолок золота из дел новой картой не сбрасывается
        if (s.nemk > 0) n.nemk = s.nemk; // 3.12: счётчик поверженных Немезид переходит в Летопись
        // 3.13: перенос памяти Зеркала Порока (слабые дни недели) и Призрака Прошлого Себя на Карты 2+
        if (Array.isArray(s.mw)) n.mw = s.mw.map(function(row) { return row.slice(); });
        if (s.mww > 0) n.mww = s.mww;
        if (s.ghw > 0) n.ghw = s.ghw;
        var candGh = (s.done || (s.wk || 0) >= 4) ? buildGhostSnapshot(s, pillarName) : null;
        var prevGh = (s.gh && typeof s.gh === 'object') ? Object.assign({}, s.gh, { beaten: 0 }) : null;
        if (candGh && (!prevGh || s.done || candGh.pow > prevGh.pow)) n.gh = candGh;
        else if (prevGh) n.gh = prevGh;
        var hof = Array.isArray(s.hof) ? s.hof.slice(-8) : []; // Ф15: Зал Славы пройденных карт (≤ 8 записей)
        if (s.done) {
            var rec = { mp: s.mp || 1, wk: (s.wk || 0) + 1, cyc: s.cyc || 0, d: s.day };
            var ap = activePact(s);
            if (ap) rec.p = ap;
            var title = bestHeroTitle(s);
            if (title) rec.ti = title; // 3.7 Т10: титул лучшего полководца в Зале Славы
            hof.push(rec);
            if (hof.length > 8) hof = hof.slice(-8);
        }
        if (hof.length) n.hof = hof;
        var pTxt = n.pact ? ' · пакт «' + D.PACTS[n.pact].name + '»' : '';
        var bMeta = biomeMeta(n), bTxt = bMeta ? (' · ' + bMeta.icon + ' ' + bMeta.name) : '';
        pushLog(n, 'Карта ' + n.mp + (n.cyc > (s.cyc || 0) ? ': пороки сильнее на ' + Math.round(C.CYC_K * 100 * n.cyc) + '%' : ': новый сезон') + bTxt + pTxt);
        return n;
    }
    function seasonOver(s) { return s.done || s.wk >= C.SEASON_WEEKS; }

    // ---------- лазарет и перемирие ----------
    function lazaretStart(s) {
        if (s.lz.on) return { ok: false, reason: 'on' };
        if (s.lz.left <= 0) return { ok: false, reason: 'none' };
        s.lz.on = 1; pushLog(s, 'Лазарет: тени не копятся, фракции затаились (' + s.lz.left + ' дн.)');
        return { ok: true };
    }
    function lazaretEnd(s) { if (!s.lz.on) return { ok: false, reason: 'off' }; s.lz.on = 0; return { ok: true }; }
    // Перемирие на неделю — обет «ни одного срыва в сфере фракции»: соблюдён — фракция пропускает ход и отступает, нарушен — бьёт на 50% сильнее
    function declareTruce(s, f) {
        if (!(f >= 0 && f < 4)) return { ok: false, reason: 'arg' };
        if (s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (s.lz.on) return { ok: false, reason: 'lazaret' };
        for (var i = 0; i < 4; i++) if (s.fac[i].truce) return { ok: false, reason: i === f ? 'already' : 'one' };
        s.fac[f].truce = 1; pushLog(s, 'Обет перемирия с «' + FAC[f].name + '»: неделя без срывов в сфере «' + D.SPHERE_NAME[FAC[f].sphere] + '»');
        return { ok: true };
    }
    function revokeTruce(s, f) { if (!s.fac[f].truce) return { ok: false, reason: 'none' }; s.fac[f].truce = 0; return { ok: true }; }

    // ---------- объявленный отдых (решение владельца: отдых 1–2 дня в неделю объявляется ЗАРАНЕЕ) ----------
    var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
    function msOfDay(day) { return Date.parse(day + 'T00:00:00Z'); }
    function dayAdd(day, n) { return new Date(msOfDay(day) + n * 86400000).toISOString().slice(0, 10); }
    function dayDiff(a, b) { return Math.round((msOfDay(b) - msOfDay(a)) / 86400000); }
    function weekKey(day) { return dayAdd(day, -((new Date(msOfDay(day)).getUTCDay() + 6) % 7)); } // понедельник недели дня
    function restArr(s) { return Array.isArray(s.rest) ? s.rest : []; } // поле необязательное: старые сейвы без него — пустой список
    function isRestDay(s, dayKey) { return restArr(s).indexOf(String(dayKey)) >= 0; }
    function restInWeek(s, dayKey) { var wk = weekKey(String(dayKey)); return restArr(s).filter(function(k) { return weekKey(k) === wk; }).length; }
    function restLeft(s, dayKey) { return Math.max(0, C.REST_PER_WEEK - restInWeek(s, dayKey)); }
    function declareRest(s, dayKey) {
        var day = String(dayKey || '');
        if (!DAY_RE.test(day) || !DAY_RE.test(s.day)) return { ok: false, reason: 'arg' };
        var diff = dayDiff(s.day, day);
        if (diff <= 0) return { ok: false, reason: 'past' };
        if (diff > C.REST_AHEAD) return { ok: false, reason: 'far' };
        if (isRestDay(s, day)) return { ok: false, reason: 'dup' };
        if (restLeft(s, day) <= 0) return { ok: false, reason: 'cap' };
        if (!Array.isArray(s.rest)) s.rest = [];
        s.rest.push(day); s.rest.sort();
        while (s.rest.length > C.REST_MAX) s.rest.shift(); // при мусорном переполнении выпадают старые (уже прошедшие) дни
        pushLog(s, '🌙 Отдых ' + day + ' объявлен: день пройдёт без теней');
        return { ok: true };
    }
    function cancelRest(s, dayKey) { // отмена — только пока день ещё будущий
        var day = String(dayKey || ''), i = restArr(s).indexOf(day);
        if (i < 0) return { ok: false, reason: 'none' };
        if (dayDiff(s.day, day) <= 0) return { ok: false, reason: 'past' };
        s.rest.splice(i, 1);
        pushLog(s, '🌙 Отдых ' + day + ' отменён');
        return { ok: true };
    }

    // ---------- «Закончить ход» (план §1) ----------
    // Игрок явно завершает действия на сегодня — сводка-подтверждение, а НЕ досрочное закрытие суток:
    // их по-прежнему закрывает dayEnd на смене дня (иначе сломается привязка ко дню и гейты C4/C7).
    // Поле eot ленивое: ключ дня, сбрасывается в dayEnd; turnEnded — «Ход завершён ✓» до смены суток.
    function turnEnded(s) { return s.eot === s.day; }
    function endTurn(s) {
        if (s.done) return { ok: false, reason: 'done' };
        var f, apLeft = 0, pendSh = 0;
        for (f = 0; f < 4; f++) apLeft += s.ap[f];
        var rest = isRestDay(s, s.day); // прогноз теней зеркалит dayEnd: лазарет и объявленный отдых срывов не копят
        if (!s.lz.on && !rest) for (f = 0; f < 4; f++) pendSh += s.pend.s[f] + 0.5 * s.pend.h[f] + s.pend.o[f];
        var taken = 0; // захвачено сегодня — по журналу этого дня (взят узел/город, оплот, логово)
        s.log.forEach(function(l) { if (l.d === s.day && /взял: |освободил город|оплот взят|пала/.test(l.t)) taken++; });
        s.eot = s.day;
        return { ok: true, apLeft: apLeft, deeds: s.deedsToday, taken: taken, shadows: Math.round(pendSh * 10) / 10 };
    }

    // ---------- «освобождение» города (план: первые 7 дней после отбивания оборона −30%) ----------
    // lib[t] — день освобождения города t (ленивое необязательное поле, как rest; 0 — штраф прошёл или город не освобождали)
    function freedLeft(s, t, atDay) {
        var d = Array.isArray(s.lib) ? s.lib[t] : 0, day = atDay || s.day;
        return (typeof d === 'string' && DAY_RE.test(d) && DAY_RE.test(day)) ? Math.max(0, C.FREE_DAYS - dayDiff(d, day)) : 0;
    }

    // ---------- ход фракций (большой ход недели) ----------
    function factionNodes(s, f) { var out = [], code = facCode(f); for (var i = 0; i < N; i++) if (s.own.charAt(i) === code) out.push(i); return out; }
    function fogAround(s, id, keep) { // «Рассеянность» наводит туман вокруг взятого узла (кроме видимого героями/своими)
        var seen = s.seen;
        [id].concat(ADJ[id]).forEach(function(i) { if (!keep(i) && seen.charAt(i) === '1') seen = strSet(seen, i, '0'); });
        s.seen = seen;
    }
    function playerSees(s, i) {
        if (s.own.charAt(i) === '1') return true;
        for (var h = 0; h < 4; h++) if (s.heroes[h].node === i || ADJ[s.heroes[h].node].indexOf(i) >= 0) return true;
        return false;
    }
    // Приоритеты ИИ по плану §3: (1) ответить на угрозу — контратака на узел, взятый игроком на этой неделе;
    // (2) атака слабейшего соседнего узла игрока при сила/оборона > FAC_RATIO (отбитый натиск тратит ход);
    // (3) занять нейтральный; (4) укрепиться — рост гарнизона: при герое рядом с владениями усиливается
    // ближайший к угрозе узел («усиление ближайшего оплота»), иначе оплот фракции.
    // Каждое действие — событие недели (строка в журнале). Сид = день + фракция: равные кандидаты
    // развязываются сидированным mulberry32 (детерминизм C7).
    // Особенности фракций (план §3): Лень тянется к шахтам Стали, Рассеянность бьёт по самой запущенной сфере
    // и наводит туман (fogAround), Уныние первым делом осаждает Монастырь.
    function factionTargets(s, f) { // соседние с владениями фракции нейтральные узлы и узлы игрока (узел с героем недосягаем)
        var code = facCode(f), out = [], seenC = {}, occ = {};
        s.heroes.forEach(function(h) { occ[h.node] = true; });
        factionNodes(s, f).forEach(function(o) {
            ADJ[o].forEach(function(c) {
                if (seenC[c] || occ[c] || s.own.charAt(c) === code || c === LAIR) return;
                seenC[c] = true;
                var oc = s.own.charAt(c);
                if (oc !== '0' && oc !== '1') return; // чужие фракции и цитадель не трогаем
                out.push(c);
            });
        });
        return out;
    }
    function weakestOf(s, list, rnd) { // слабейший по обороне; равные — по сиду (день + фракция)
        var best = null, bestDef = Infinity, tie = [];
        list.forEach(function(id) {
            var d = nodeDefense(s, id);
            if (d < bestDef) { bestDef = d; best = id; tie = [id]; }
            else if (d === bestDef) tie.push(id);
        });
        return tie.length > 1 ? tie[Math.floor(rnd() * tie.length)] : best;
    }
    function facCap(f, id) { return 2 * (id === FAC[f].bastion ? NODES[id].gar : NODES[id].type === 'town' ? C.FAC_TOWN_GAR : C.FAC_NODE_GAR); } // потолок гарнизона узла фракции
    function fortify(s, f, id, ev, why) { // укрепиться: рост гарнизона до двойного исходного; false — потолок достигнут
        var cap = facCap(f, id);
        if (s.gar[id] >= cap) return false;
        s.gar[id] = Math.min(cap, s.gar[id] + C.FAC_FORT_GROW);
        ev.push({ f: f, kind: 'fortify', node: id, text: '«' + FAC[f].name + '» ' + why + ': гарнизон «' + NODES[id].name + '» ' + s.gar[id] });
        return true;
    }
    function facAttack(s, f, id, power, ev, counter) { // натиск фракции на узел: отбит при сила/оборона ≤ FAC_RATIO; города — осадой
        var n = NODES[id], isTown = n.type === 'town', t = isTown ? SPHERES.indexOf(n.sphere) : -1;
        var def = nodeDefense(s, id);
        if (def > 0 && power / def <= C.FAC_RATIO) {
            if (isTown) s.sg[t] = 0;
            ev.push({ f: f, kind: 'repelled', node: id, text: 'Натиск «' + FAC[f].name + '» на «' + n.name + '» отбит (' + power + ' vs ' + def + ')' });
            return;
        }
        if (isTown) {
            s.sg[t]++;
            if (s.sg[t] >= C.SIEGE_WEEKS && townsOwned(s) > 1) {
                s.sg[t] = 0; s.own = strSet(s.own, id, facCode(f)); s.gar[id] = C.FAC_TOWN_GAR;
                if (Array.isArray(s.tg) && s.tg[t]) { s.tg[t] = null; if (s.tg.every(function(x) { return !x; })) delete s.tg; }
                ev.push({ f: f, kind: 'fall', node: id, text: '«' + FAC[f].name + '» взяла город «' + n.name + '»! Освободи его' });
            } else ev.push({ f: f, kind: 'siege', node: id, text: 'Осада «' + n.name + '»: «' + FAC[f].name + '» (' + s.sg[t] + '/' + C.SIEGE_WEEKS + ', доход и прирост −' + Math.round((1 - C.SIEGE_TOLL) * 100) + '%)' + (townsOwned(s) <= 1 ? ' — последний город не падёт' : '') });
            return;
        }
        var wasMine = s.own.charAt(id) === '1';
        s.own = strSet(s.own, id, facCode(f)); s.gar[id] = C.FAC_NODE_GAR;
        if (wasMine && !hasNemesisForFac(s, f)) spawnOrRankNemesis(s, f, id); // 3.10: при захвате твоего узла поднимается Капитан-Немезида
        if (FAC[f].id === 'distract') fogAround(s, id, function(i) { return playerSees(s, i); });
        ev.push({ f: f, kind: 'take', node: id, text: '«' + FAC[f].name + '» ' + (counter ? 'возвращает «' + n.name + '» (ответ на угрозу)' : 'заняла «' + n.name + '»') });
    }
    function neglectedSphere(apWk) { var k = 0; for (var i = 1; i < 4; i++) if (apWk[i] < apWk[k]) k = i; return k; } // меньше всех дел за неделю
    function threatPoint(s, f) { // узел фракции, ближайший к герою, стоящему рядом с её владениями (на узле фракции герой не оказывается: вход — бой)
        var code = facCode(f), owned = factionNodes(s, f), best = -1, bestCost = Infinity;
        s.heroes.forEach(function(h) {
            if (s.own.charAt(h.node) === code) return;
            if (!ADJ[h.node].some(function(c) { return s.own.charAt(c) === code; })) return;
            owned.forEach(function(o) {
                var sp = shortestPath(h.node, o);
                if (!sp) return;
                var cost = (ADJ[h.node].indexOf(o) >= 0 ? 0 : 10) + sp.cost + (o === FAC[f].bastion ? -0.5 : 0); // прямой сосед героя под ударом важнее тылового узла; при равенстве — оплот
                if (cost < bestCost) { bestCost = cost; best = o; }
            });
        });
        return best;
    }
    function facPick(s, f, mine, rnd, apWk) { // особый интерес фракции среди узлов игрока (план §3), иначе — слабейший
        var pick = null;
        if (FAC[f].id === 'gloom' && mine.indexOf(D.TOWNS[2]) >= 0) pick = D.TOWNS[2]; // Уныние осаждает Монастырь
        else if (FAC[f].id === 'distract') {
            var negl = mine.filter(function(id) { return NODES[id].sphere === SPHERES[neglectedSphere(apWk)]; });
            if (negl.length > 0) pick = weakestOf(s, negl, rnd); // Рассеянность бьёт по самой запущенной сфере
        } else if (FAC[f].id === 'sloth') {
            var steel = mine.filter(function(id) { return NODES[id].type === 'mine' && NODES[id].sphere === 'body'; });
            if (steel.length > 0) pick = weakestOf(s, steel, rnd); // Лень тянется к шахтам Стали
        }
        return pick || weakestOf(s, mine, rnd);
    }
    function factionTurn(s, f, ev, apWk, summary) { // 3.5 Э2: исполняет план, объявленный в начале недели (fac[f].pl) — необъявленных натисков нет
        var F = FAC[f], fs = s.fac[f], sum = facSum(s, f), truce = fs.truce === 1, kept = truce && sum === 0, pl = planOf(s, f, apWk), n0 = ev.length;
        fs.truce = 0;
        if (kept) {
            awardTrait(s, f, 'oathkeeper'); // 3.7 Т10 «Хранитель обета»
            retreat(s, f, ev, 'Перемирие соблюдено: «' + F.name + '» отступает');
            if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: 'kept', node: -1 };
            return;
        }
        if (sum < C.FAC_MIN_SHADOW) {
            if (sum === 0) retreat(s, f, ev, '«' + F.name + '» теряет силу и отступает');
            if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: sum === 0 ? 'calm' : 'idle', node: -1 };
            return;
        }
        var power = facPower(s, f, truce); // truce здесь = обет нарушен
        if (pl[0] === PL_ATK || pl[0] === PL_TAKE) {
            var why = planBlock(s, f, pl[1]);
            if (!why) { facAttack(s, f, pl[1], power, ev, (fs.lost || []).indexOf(pl[1]) >= 0); if (summary && ev.length > n0) summary[f] = ev[ev.length - 1]; return; }
            var tmp = []; fortifyFallback(s, f, tmp); // цель стала недопустима — «план сорван», фракция укрепляется (одна строка журнала)
            ev.push({ f: f, kind: 'broken', node: pl[1], why: why, text: 'План «' + F.name + '» на «' + NODES[pl[1]].name + '» сорван: ' + PLAN_WHY[why] + (tmp.length ? ', укрепляется' : '') });
            if (summary) summary[f] = ev[ev.length - 1];
            return;
        }
        if (pl[0] === PL_FORT && !(s.own.charAt(pl[1]) === facCode(f) && fortify(s, f, pl[1], ev, pl[1] === F.bastion ? 'укрепляется' : 'отвечает на угрозу'))) fortify(s, f, F.bastion, ev, 'укрепляется');
        if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: 'hold', node: -1 };
        // PL_HOLD: целей нет, гарнизоны на пределе — хода нет
    }
    function fortifyFallback(s, f, ev) { var point = threatPoint(s, f); if (!(point >= 0 && fortify(s, f, point, ev, 'отвечает на угрозу'))) fortify(s, f, FAC[f].bastion, ev, 'укрепляется'); }
    function retreatNode(s, f) { // куда отступит фракция: самый далёкий от оплота её узел (кроме оплота); -1 — отступать некуда
        var b = FAC[f].bastion, far = -1, best = -1;
        factionNodes(s, f).forEach(function(i) { if (i === b) return; var sp = shortestPath(b, i); if (sp && sp.cost > best) { best = sp.cost; far = i; } });
        return far;
    }
    function retreat(s, f, ev, text) { // самый далёкий от оплота узел фракции (кроме оплота) становится нейтральным
        var far = retreatNode(s, f);
        if (far < 0) return;
        s.own = strSet(s.own, far, '0'); s.gar[far] = 0;
        ev.push({ f: f, kind: 'retreat', node: far, text: text + ' («' + NODES[far].name + '» свободна)' });
    }
    // ---------- 3.5 Э2: планы пороков — цель объявлена в начале недели, сила растёт по дням ----------
    // fac[f].pl = [вид, узел]: 0 натиск на узел игрока (город — осада), 1 занять нейтральный, 2 укрепиться, 3 хода нет (целей нет, гарнизоны на пределе).
    // Отступление — не вид плана, а исход: 0 теней за неделю или соблюдённый обет. Сид развязок — понедельник недели + фракция.
    var PL_ATK = 0, PL_TAKE = 1, PL_FORT = 2, PL_HOLD = 3;
    var PLAN_WHY = { hero: 'на узле герой', far: 'цель отрезана', owner: 'узел уже не свободен', gone: 'цели нет' };
    function planRnd(s, f, salt) { return mulberry32(hashStr(weekKey(s.day) + '|' + FAC[f].id + (salt || ''))); }
    function isPlan(p) { return Array.isArray(p) && p.length === 2 && p[0] >= 0 && p[0] <= 3 && (p[0] === PL_HOLD ? p[1] === -1 : p[1] >= 0 && p[1] < N); }
    function choosePlan(s, f, apWk) { // приоритеты прежнего factionTurn (контратака — правило 3, planCounter): натиск на узел игрока с особым интересом фракции → нейтральный → укрепиться
        var F = FAC[f], rnd = planRnd(s, f), cand = factionTargets(s, f);
        var mine = cand.filter(function(id) { return s.own.charAt(id) === '1'; });
        if (mine.length > 0) return [PL_ATK, facPick(s, f, mine, rnd, apWk || s.apWeek)];
        if (cand.length > 0) {
            var steel = F.id === 'sloth' ? cand.filter(function(id) { return NODES[id].type === 'mine' && NODES[id].sphere === 'body'; }) : []; // Лень прежде всего берёт шахту Стали
            return [PL_TAKE, weakestOf(s, steel.length > 0 ? steel : cand, rnd)];
        }
        var point = threatPoint(s, f);
        if (point >= 0 && s.gar[point] < facCap(f, point)) return [PL_FORT, point];
        return s.gar[F.bastion] < facCap(f, F.bastion) ? [PL_FORT, F.bastion] : [PL_HOLD, -1];
    }
    function planOf(s, f, apWk) { var fs = s.fac[f]; if (!isPlan(fs.pl)) fs.pl = choosePlan(s, f, apWk); return fs.pl; } // ленивое поле: сейв без плана получает его той же функцией
    function planWeek(s, apWk) { for (var f = 0; f < 4; f++) { if (s.fac[f].dead) delete s.fac[f].pl; else s.fac[f].pl = choosePlan(s, f, apWk); } return s; } // объявить планы на неделю по нынешней карте
    function ensurePlans(s) { for (var f = 0; f < 4; f++) { if (s.fac[f].dead) delete s.fac[f].pl; else planOf(s, f); } return s; }
    function planBlock(s, f, id) { // почему натиск по плану не состоится: '' — цель допустима (соседствует с владениями фракции, без героя, владелец — игрок или никто)
        if (!(id >= 0 && id < N) || id === LAIR) return 'gone';
        var o = s.own.charAt(id);
        if (o !== '0' && o !== '1') return 'owner';
        for (var h = 0; h < 4; h++) if (s.heroes[h].node === id) return 'hero';
        var code = facCode(f);
        return ADJ[id].some(function(c) { return s.own.charAt(c) === code; }) ? '' : 'far';
    }
    function planFrom(s, f, id) { var code = facCode(f), out = -1; if (id >= 0) ADJ[id].forEach(function(c) { if (out < 0 && s.own.charAt(c) === code) out = c; }); return out; } // узел фракции, с которого идёт натиск (стрелка на карте)
    function planCounter(s, f) { // правило 3: игрок взял узел фракции — план меняется на контратаку по слабейшему из взятых на этой неделе (без героя)
        var fs = s.fac[f]; if (fs.dead) return;
        var code = facCode(f);
        var lost = (fs.lost || []).filter(function(id) { return planBlock(s, f, id) === ''; });
        if (lost.length) {
            var id = weakestOf(s, lost, planRnd(s, f, '|c'));
            if (fs.pl && fs.pl[0] === PL_ATK && fs.pl[1] === id) return;
            fs.pl = [PL_ATK, id];
            pushLog(s, '«' + FAC[f].name + '» меняет план: контратака на «' + NODES[id].name + '»');
            return;
        }
        // цель плана «укрепиться» потеряна (игрок захватил узел) — переводим план на оплот, чтобы UI не показывал укрепление чужого узла
        if (fs.pl && fs.pl[0] === PL_FORT && s.own.charAt(fs.pl[1]) !== code) {
            var np = s.gar[FAC[f].bastion] < facCap(f, FAC[f].bastion) ? [PL_FORT, FAC[f].bastion] : [PL_HOLD, -1];
            if (fs.pl[0] !== np[0] || fs.pl[1] !== np[1]) {
                fs.pl = np;
                pushLog(s, '«' + FAC[f].name + '» меняет план: ' + (np[0] === PL_FORT ? 'укрепляет «' + NODES[np[1]].name + '»' : 'целей нет'));
            }
        }
    }
    function weekShadows(s, f) { // тени сферы с понедельника: закрытые дни этой недели + срывы текущих суток (их, как и dayEnd, не копят отдых и лазарет)
        var n = Math.max(0, Math.min(7, dayDiff(weekKey(s.day), s.day))), sh = s.fac[f].sh, t = 0;
        for (var i = Math.max(0, sh.length - n); i < sh.length; i++) t += sh[i];
        if (!s.lz.on && !isRestDay(s, s.day)) t += s.pend.s[f] + 0.5 * s.pend.h[f] + s.pend.o[f];
        return Math.round(t * 10) / 10;
    }
    function planThreshold(s, f, def, truce, stk) { // порог: наибольшее целое T, при котором натиск отбит (сила/оборона ≤ FAC_RATIO); 0 тенями фракция не ходит. Infinity — не пройдёт и на потолке силы
        var tMax = Math.ceil((C.SHADOW_CAP - 1) / shadowK(s) - 1e-9), T;
        if (!(def > 0)) return 0;
        for (T = 1; T <= tMax; T++) if (powerAt(s, f, T, truce, stk) / def > C.FAC_RATIO) return T - 1;
        return Infinity;
    }
    function daysToMonday(s) { return 7 - Math.max(0, Math.min(6, dayDiff(weekKey(s.day), s.day))); }
    // Прогноз плана для интерфейса и симулятора: вид, узел, оборона, порог, тени недели, сила сейчас, исход.
    // out: lazaret | retreat (0 теней или соблюдённый обет) | idle (меньше FAC_MIN_SHADOW) | fortify | hold | broken (why) | pass | repel
    // Фракции ходят по очереди (0…3): прогноз проигрывает исходы раньше ходящих на копии владений — занятая ими цель, доля карты
    // («резиновая лента»), залы павшего города и вторая неделя осады учитываются. Оборона — на понедельник (штраф «освобождения»
    // к нему может истечь); серия дел — сегодняшняя, а в воскресенье — какой станет после закрытия суток.
    function planForecasts(s) {
        var out = [], own = s.own, sgAdd = {};
        for (var f = 0; f < 4; f++) {
            var o = forecastOne(own === s.own ? s : Object.assign({}, s, { own: own }), f, sgAdd);
            out.push(o);
            if (!o || o.out !== 'pass') continue;
            if (NODES[o.node].type === 'town' && s.own.charAt(o.node) === '1' && !o.falls) sgAdd[o.node] = (sgAdd[o.node] || 0) + 1;
            else own = strSet(own, o.node, facCode(f));
        }
        return out;
    }
    function planForecast(s, f) { return planForecasts(s)[f]; }
    function forecastOne(v, f, sgAdd) { // v — состояние с владениями после ходов раньше ходящих фракций (поверхностная копия, не меняется)
        var fs = v.fac[f]; if (!fs || fs.dead) return null;
        var pl = planOf(v, f), id = pl[1], T = weekShadows(v, f), truce = fs.truce === 1, mon = dayAdd(weekKey(v.day), 7);
        var stk = daysToMonday(v) === 1 ? (v.apDay[f] > 0 ? Math.min(99, v.stk[f] + 1) : 0) : v.stk[f];
        var o = { f: f, kind: pl[0], node: id, T: T, truce: truce ? 1 : 0, def: id >= 0 ? nodeDefense(v, id, mon) : 0, thr: 0, power: powerAt(v, f, T, truce && T > 0, stk), out: '', why: '', from: -1, back: retreatNode(v, f),
            counter: (fs.lost || []).indexOf(id) >= 0 ? 1 : 0, fx: 0, fxThr: 0, fxOut: '' };
        var atk = pl[0] === PL_ATK || pl[0] === PL_TAKE;
        if (atk) { o.why = planBlock(v, f, id); o.from = planFrom(v, f, id); o.thr = planThreshold(v, f, o.def, truce, stk); }
        if (v.lz.on && v.lz.left > daysToMonday(v)) o.out = 'lazaret'; // лазарет ещё будет идти в понедельник — фракции не ходят
        else if (T === 0) o.out = 'retreat';
        else if (T < C.FAC_MIN_SHADOW) o.out = 'idle';
        else if (pl[0] === PL_FORT) o.out = 'fortify';
        else if (pl[0] === PL_HOLD) o.out = 'hold';
        else if (o.why) o.out = 'broken';
        else o.out = (o.def > 0 && o.power / o.def <= C.FAC_RATIO) ? 'repel' : 'pass';
        if (atk && v.own.charAt(id) === '1' && NODES[id].type !== 'town') { // ответ «Укрепить узел»: 1 — доступен, 2 — уже укреплён на этой неделе
            o.fx = fxOn(v, id) ? 2 : 1;
            var d2 = o.fx === 1 ? nodeDefense(Object.assign({}, v, { fx: (Array.isArray(v.fx) ? v.fx : []).concat([id]) }), id, mon) : o.def;
            o.fxThr = planThreshold(v, f, d2, truce, stk);
            o.fxOut = o.power / d2 <= C.FAC_RATIO ? 'repel' : 'pass';
        }
        if (atk && NODES[id] && NODES[id].type === 'town' && v.own.charAt(id) === '1') { var tt = SPHERES.indexOf(NODES[id].sphere); o.siege = v.sg[tt] + 1 + (sgAdd[id] || 0); o.falls = o.out === 'pass' && o.siege >= C.SIEGE_WEEKS && townsOwned(v) > 1 ? 1 : 0; }
        return o;
    }
    function fxOn(s, id) { return Array.isArray(s.fx) && s.fx.indexOf(id) >= 0; }
    function fortifyNode(s, id) { // ответ «Укрепить узел»: свой узел (не город), +PLAN_FX_DEF обороны до понедельника за PLAN_FX_COST ресурса сферы региона; раз на узел в неделю, без ОД
        if (s.done) return { ok: false, reason: 'done' };
        if (!(id >= 0 && id < N) || id === LAIR || s.own.charAt(id) !== '1' || NODES[id].type === 'town') return { ok: false, reason: 'node' };
        if (fxOn(s, id)) return { ok: false, reason: 'already' };
        var fx = Array.isArray(s.fx) ? s.fx : [], k = D.RES_KEY[NODES[id].sphere];
        if (fx.length >= C.PLAN_FX_MAX) return { ok: false, reason: 'max' };
        if (s.res[k] < C.PLAN_FX_COST) return { ok: false, reason: 'res' };
        s.res[k] -= C.PLAN_FX_COST; s.fx = fx.concat([id]);
        return { ok: true, def: nodeDefense(s, id) };
    }
    function weekEnd(s) {
        var ev = [];
        var seasonGrow = currentSeason(s).id === 'spring' ? 1.08 : 1; // 3.7 Т12 Весна: прирост рекрутов +8%
        // 3.13 Призрак Прошлого Себя: снимок темпа взятых логов за закрытую неделю
        if (!Array.isArray(s.lw)) s.lw = [];
        if (s.lw.length < C.SEASON_WEEKS) s.lw.push(5 - lairsLeft(s));
        s.wk++;
        var grow = (1 + C.HALL_GROW * hall(s, 'mind')) * seasonGrow;
        var apWk = s.apWeek.slice(0); // дела недели по сферам — до обнуления: Рассеянность бьёт по самой запущенной сфере
        for (var t = 0; t < 4; t++) {
            if (!townOwned(s, t)) continue; // город в руках фракции не растит армию
            var edGrow = regionEdict(s, t) === 'levy' ? C.EDICT_LEVY_GROW : (regionEdict(s, t) === 'tax' ? C.EDICT_TAX_GROW : 1);
            var fgr = (C.GROW_FLOOR + (1 - C.GROW_FLOOR) * Math.min(1, s.apWeek[t] / C.GROW_AP_FULL)) * (s.sg[t] > 0 ? C.SIEGE_TOLL : 1) * edGrow; // прирост города — от дел его сферы + указ провинции; осада — SIEGE_TOLL
            D.UNIT_KEYS.forEach(function(k) {
                if (k !== 't1' && !s.towns[t].dw[k]) return;
                if (k === 't7' && s.wk % 2 !== 0) return; // 3.5 Э6: T7 растёт раз в 2 недели (чётные недели)
                var base = C.POOL_GROW[k], add = base === 1 ? (fgr * grow >= 0.5 ? 1 : 0) : Math.floor(base * fgr * grow);
                if (add > 0) s.towns[t].pool[k] = Math.min(C.POOL_CAP[k], (s.towns[t].pool[k] || 0) + add);
            });
        }
        s.apWeek = zeros(4);
        if (s.wk % C.SEASON_WEEKS === 0) { s.lz.left = C.LAZARET_DAYS; } // новый сезон — новый запас лазарета
        var summary = [null, null, null, null];
        if (s.done) return { events: ev, summary: summary };
        if (!s.lz.on) {
            for (var f = 0; f < 4; f++) { if (s.fac[f].dead) summary[f] = { f: f, kind: 'dead' }; else factionTurn(s, f, ev, apWk, summary); }
            if (bastionTraitActive(s, 1)) { // Ф12 «Завеса тумана» (Оплот Рассеянности на Карте 2+): гасит самый дальний видимый нейтральный узел Разума
                var fogId = -1;
                for (var mi = 14; mi >= 9; mi--) {
                    if (s.own.charAt(mi) === '0' && s.seen.charAt(mi) === '1' && !playerSees(s, mi)) { fogId = mi; break; }
                }
                if (fogId >= 0) s.seen = strSet(s.seen, fogId, '0');
            }
        } else for (var f2 = 0; f2 < 4; f2++) { s.fac[f2].truce = 0; summary[f2] = { f: f2, kind: s.fac[f2].dead ? 'dead' : 'lazaret' }; }
        for (var tt = 0; tt < 4; tt++) { // осада снимается, если рядом с городом нет узлов фракции
            if (!ADJ[D.TOWNS[tt]].some(function(a) { return facOf(s.own.charAt(a)) >= 0; })) s.sg[tt] = 0;
        }
        for (var f3 = 0; f3 < 4; f3++) s.fac[f3].lost = []; // контратака отвечает только на узлы, взятые игроком на текущей неделе
        delete s.fx; // «Укрепить узел» действует до понедельника
        delete s.wd; // 3.5 Э4 «Дозор»: +10 обороны до понедельника
        delete s.dp; // 3.6 Т4: дипломатические операции действуют до понедельника
        delete s.sc; // 3.7 Т11: разведка узлов действует до понедельника
        tickCrisis(s); // 3.10: 1 Кризис середины кампании (нед. 6, 2 недели) — строго до planWeek ради честности прогноза C15
        planWeek(s, apWk); // 3.5 Э2: планы новой недели — сразу после ходов
        spawnEvents(s); // 3.5 Э4: до 1 события на регион (≤ 4 на карте) до следующего понедельника
        spawnMercs(s); // 3.7 Т13: полевой лагерь наёмников на 1 свободном узле карты
        ev.forEach(function(e) { pushLog(s, e.text); });
        return { events: ev, summary: summary };
    }

    // ---------- 3.5 Э4: приказ дня и события узлов ----------
    var SCOPED_ORD = ['march', 'drill', 'supply', 'purge'];
    var GLOBAL_ORD = ['convoy', 'watch', 'raid', 'muster'];
    function parseOrder(code) {
        var p = String(code || '').split(':'), kind = p[0], sp = p.length > 1 ? parseInt(p[1], 10) : -1;
        return { kind: kind, sp: (sp >= 0 && sp < 4) ? sp : -1 };
    }
    function pop4(m) { return ((m & 1) ? 1 : 0) + ((m & 2) ? 1 : 0) + ((m & 4) ? 1 : 0) + ((m & 8) ? 1 : 0); }
    function raidActive(s) { return !!(s.ord && s.ord.d === s.day && s.ord.k === 'raid' && s.ord.n >= 2 && !s.ord.f); }
    function reduceShadow(s, f, amt) { // уменьшает тени фракции f (окно 7 дней, затем сегодняшние срывы pend) на amt, не ниже 0
        if (!(f >= 0 && f < 4) || !(amt > 0)) return 0;
        var sh = s.fac[f].sh, rem = amt, done = 0;
        for (var i = sh.length - 1; i >= 0 && rem > 0; i--) {
            if (sh[i] > 0) {
                var take = Math.min(sh[i], rem);
                sh[i] = Math.round((sh[i] - take) * 100) / 100;
                rem = Math.round((rem - take) * 100) / 100;
                done = Math.round((done + take) * 100) / 100;
            }
        }
        if (rem > 0 && s.pend) {
            [['o', 1], ['s', 1], ['h', 0.5]].forEach(function(pair) {
                var k = pair[0], w = pair[1];
                if (rem <= 0 || !s.pend[k] || !(s.pend[k][f] > 0)) return;
                var avail = s.pend[k][f] * w, take = Math.min(avail, rem);
                s.pend[k][f] = Math.max(0, Math.round((s.pend[k][f] - take / w) * 100) / 100);
                rem = Math.round((rem - take) * 100) / 100;
                done = Math.round((done + take) * 100) / 100;
            });
        }
        return done;
    }
    function offerOrders(s) { // 3 уникальных приказа дня: (1) слабейшая сфера по apWeek, (2) сильнейшая живая фракция, (3) общий по сиду дня
        if (s.ord && s.ord.d === s.day && Array.isArray(s.ord.o) && s.ord.o.length === 3) return s.ord.o.slice();
        var minSp = 0;
        for (var i = 1; i < 4; i++) if (s.apWeek[i] < s.apWeek[minSp]) minSp = i;
        var fcs = planForecasts(s), topFac = -1, topP = -1;
        for (var f = 0; f < 4; f++) {
            if (s.fac[f].dead || !fcs[f]) continue;
            var sc = fcs[f].power + fcs[f].T * 10;
            if (sc > topP) { topP = sc; topFac = f; }
        }
        if (topFac < 0) { // все фракции разбиты — вторая сфера по минимуму apWeek
            topFac = (minSp + 1) % 4;
            for (var j = 0; j < 4; j++) if (j !== minSp && s.apWeek[j] < s.apWeek[topFac]) topFac = j;
        }
        var r1 = mulberry32(hashStr((s.mp || 1) + '|' + s.day + '|o1'))();
        var r2 = mulberry32(hashStr((s.mp || 1) + '|' + s.day + '|o2'))();
        var r3 = mulberry32(hashStr((s.mp || 1) + '|' + s.day + '|o3'))();
        var k1 = SCOPED_ORD[Math.min(3, Math.floor(r1 * 4))];
        var c1 = k1 + ':' + minSp;
        var pool2 = SCOPED_ORD.filter(function(k) { return (k + ':' + topFac) !== c1; });
        var k2 = pool2[Math.min(pool2.length - 1, Math.floor(r2 * pool2.length))];
        var c2 = k2 + ':' + topFac;
        var c3 = GLOBAL_ORD[Math.min(3, Math.floor(r3 * 4))];
        return [c1, c2, c3];
    }
    function chooseOrder(s, idx) {
        if (s.done) return { ok: false, reason: 'done' };
        if (s.ord && s.ord.d === s.day && s.ord.k) return { ok: false, reason: 'chosen' };
        var o = offerOrders(s), i = Math.floor(Number(idx));
        if (!(i >= 0 && i < o.length)) return { ok: false, reason: 'arg' };
        s.ord = { d: s.day, o: o, k: o[i], n: 0, f: 0, m: 0 };
        return { ok: true, ord: s.ord };
    }
    function onOrderDeed(s, spIdx) { // только дела ПОСЛЕ выбора приказа (s.ord.d === s.day && s.ord.k)
        if (!s.ord || s.ord.d !== s.day || !s.ord.k || s.ord.f) return false;
        var o = s.ord, p = parseOrder(o.k);
        o.m = (o.m || 0) | (1 << spIdx);
        var sc = pop4(o.m);
        if (p.kind === 'march') {
            if (spIdx !== p.sp) return false;
            o.n = 1; o.f = 1;
            if (s.apDay[p.sp] < C.AP_CAP_DAY && s.ap[p.sp] < C.AP_CAP_DAY) { s.ap[p.sp]++; s.apDay[p.sp]++; s.apWeek[p.sp]++; }
            return true;
        }
        if (p.kind === 'drill') {
            if (spIdx !== p.sp || o.n >= 3) return false;
            o.n++; addXp(s, p.sp, 1);
            if (o.n >= 3) o.f = 1;
            return true;
        }
        if (p.kind === 'supply') {
            if (spIdx !== p.sp || o.n >= 3) return false;
            o.n++; s.res[D.RES_KEY[SPHERES[p.sp]]] += 1;
            if (o.n >= 3) o.f = 1;
            return true;
        }
        if (p.kind === 'purge') {
            if (spIdx !== p.sp) return false;
            o.n++;
            if (o.n >= 2) { o.f = 1; reduceShadow(s, p.sp, 1); return true; }
            return false;
        }
        if (p.kind === 'convoy') {
            o.n++;
            if (o.n >= 3 && sc >= 2) {
                o.f = 1;
                for (var i = 0; i < 4; i++) if (o.m & (1 << i)) s.res[D.RES_KEY[SPHERES[i]]] += 1;
                return true;
            }
            return false;
        }
        if (p.kind === 'watch') {
            o.n = sc;
            if (sc >= 3) { o.f = 1; s.wd = 1; return true; }
            return false;
        }
        if (p.kind === 'raid') {
            if (o.n >= 2) return false;
            o.n++;
            return o.n === 2;
        }
        if (p.kind === 'muster') {
            o.n++;
            if (o.n >= 4) {
                o.f = 1;
                for (var t = 0; t < 4; t++) if (townOwned(s, t)) s.towns[t].pool.t1 = Math.min(C.POOL_CAP.t1, s.towns[t].pool.t1 + 1);
                return true;
            }
            return false;
        }
        return false;
    }

    function eventAt(s, nodeId) {
        if (!Array.isArray(s.ev) || !D.EVENTS.length) return null;
        for (var i = 0; i < s.ev.length; i++) {
            var p = s.ev[i];
            if (p && p[0] === nodeId && D.EVENTS[p[1]]) return { pos: i, node: nodeId, idx: p[1], ev: D.EVENTS[p[1]] };
        }
        return null;
    }
    function spawnEvents(s) { // каждый понедельник: до 1 события на регион (≤ 4 на карте) на незанятом невраждебном узле, без повторов пока пул не исчерпан
        var total = D.EVENTS.length;
        if (!total) { delete s.ev; return []; }
        var occ = {}; s.heroes.forEach(function(h) { occ[h.node] = true; });
        var used = Number(s.evu) || 0, fullMask = (1 << total) - 1, out = [];
        for (var k = 0; k < 4; k++) {
            var cands = [];
            [1, 2, 4, 5].forEach(function(j) {
                var id = k * 8 + j;
                if (!occ[id] && !isHostile(s, id)) cands.push(id);
            });
            if (!cands.length) continue;
            var rnd = mulberry32(hashStr((s.mp || 1) + '|' + s.wk + '|' + k + '|ev'));
            var nodeId = cands[Math.floor(rnd() * cands.length)];
            if ((used & fullMask) === fullMask) used = 0;
            var avail = [];
            for (var eIdx = 0; eIdx < total; eIdx++) if (((used >>> eIdx) & 1) === 0) avail.push(eIdx);
            var pick = avail[Math.floor(rnd() * avail.length)];
            used |= (1 << pick);
            out.push([nodeId, pick]);
        }
        if (out.length) s.ev = out; else delete s.ev;
        s.evu = used;
        return out;
    }
    function applyEventEff(s, h, nodeId, eff) { // ни один исход не даёт ОД (инвариант C4 / П4.2)
        if (!eff || typeof eff !== 'object') return;
        var n = NODES[nodeId], sp = n && n.sphere ? n.sphere : SPHERES[h], spIdx = SPHERES.indexOf(sp);
        if (eff.g > 0) s.res.g += eff.g;
        if (eff.r > 0) s.res[D.RES_KEY[sp]] += eff.r;
        if (eff.u && typeof eff.u === 'object') {
            D.UNIT_KEYS.forEach(function(k) { if (eff.u[k] > 0) s.heroes[h].army[k] = (s.heroes[h].army[k] || 0) + eff.u[k]; });
        }
        if (eff.xp > 0) addXp(s, h, eff.xp);
        if (eff.sh > 0 && spIdx >= 0) reduceShadow(s, spIdx, eff.sh);
        if (eff.def > 0 && nodeId !== LAIR && NODES[nodeId].type !== 'town' && !isHostile(s, nodeId)) {
            if (s.own.charAt(nodeId) === '0') s.own = strSet(s.own, nodeId, '1');
            if (!fxOn(s, nodeId)) s.fx = (Array.isArray(s.fx) ? s.fx : []).concat([nodeId]);
        }
        if (eff.rev > 0) revealAround(s, nodeId, eff.rev);
    }
    function resolveEvent(s, h, choice) {
        if (s.done) return { ok: false, reason: 'done' };
        var hero = s.heroes[h], found = eventAt(s, hero.node);
        if (!found) return { ok: false, reason: 'none' };
        var opt = choice === 'a' ? found.ev.a : (choice === 'b' ? found.ev.b : null);
        if (!opt) return { ok: false, reason: 'arg' };
        var n = NODES[hero.node], sp = n.sphere || SPHERES[h], spIdx = SPHERES.indexOf(sp), rk = D.RES_KEY[sp];
        var cost = opt.cost || {};
        if (cost.ap > 0 && s.ap[h] < cost.ap) return { ok: false, reason: 'ap' };
        if (cost.g > 0 && s.res.g < cost.g) return { ok: false, reason: 'gold' };
        if (cost.r > 0 && s.res[rk] < cost.r) return { ok: false, reason: 'res' };
        if (cost.ap > 0) s.ap[h] -= cost.ap;
        if (cost.g > 0) s.res.g -= cost.g;
        if (cost.r > 0) s.res[rk] -= cost.r;
        s.ev.splice(found.pos, 1);
        if (!s.ev.length) delete s.ev;
        if (opt.promise) {
            s.evp = { s: spIdx, n: hero.node, id: found.idx };
            pushLog(s, 'Обещание «' + found.ev.title + '»: сделай дело сферы «' + D.SPHERE_NAME[sp] + '» сегодня');
            return { ok: true, promise: true, ev: found.ev, choice: choice, node: hero.node, sphere: sp };
        }
        applyEventEff(s, h, hero.node, opt.eff);
        pushLog(s, 'Событие «' + found.ev.title + '»: ' + opt.label);
        return { ok: true, promise: false, ev: found.ev, choice: choice, node: hero.node, eff: opt.eff, sphere: sp };
    }
    function onPromiseDeed(s, spIdx) {
        if (!s.evp || s.evp.s !== spIdx) return false;
        var ev = D.EVENTS[s.evp.id];
        if (!ev || !ev.b || !ev.b.eff) { delete s.evp; return false; }
        applyEventEff(s, spIdx, s.evp.n, ev.b.eff);
        pushLog(s, 'Обещание выполнено: «' + ev.title + '» — награда получена');
        delete s.evp;
        return true;
    }

    function mondayRitual(s, summary) { // Ф8 «Понедельничный ритуал»: опора недели + позитивное эхо + ≤ 1 риск + 1-клик фокус (0 ОД)
        if (!s) return null;
        var bestSp = -1, bestStk = 0, bestAp = -1;
        for (var i = 0; i < 4; i++) {
            var st = s.stk[i] || 0, apw = s.apWeek[i] || 0;
            if (st > bestStk || (st > 0 && st === bestStk && apw > bestAp)) { bestStk = st; bestAp = apw; bestSp = i; }
        }
        var lead = bestSp >= 0 ? { idx: bestSp, sphere: SPHERES[bestSp], name: D.SPHERE_NAME[SPHERES[bestSp]], streak: bestStk } : null;

        // Позитивное эхо (Narrative Causality)
        var echoOk = '';
        if (Array.isArray(summary)) {
            var posOrder = ['kept', 'retreat', 'repelled', 'broken'];
            for (var pi = 0; pi < posOrder.length && !echoOk; pi++) {
                var want = posOrder[pi];
                for (var fi = 0; fi < 4 && !echoOk; fi++) {
                    var x = summary[fi];
                    if (!x || x.kind !== want) continue;
                    var Fp = FAC[fi], spN = D.SPHERE_NAME[Fp.sphere];
                    if (want === 'kept') echoOk = 'Обет соблюдён: «' + Fp.name + '» отступила без боя';
                    else if (want === 'retreat') echoOk = 'Сфера «' + spN + '» удержана без теней — «' + Fp.name + '» отступила';
                    else if (want === 'repelled') echoOk = 'Оборона выдержала натиск «' + Fp.name + '» на «' + NODES[x.node].name + '»';
                    else if (want === 'broken') echoOk = 'План «' + Fp.name + '» сорван — рубеж остался за тобой';
                }
            }
        }
        if (!echoOk) {
            if (lead) echoOk = 'Опора недели — «' + lead.name + '» (серия ' + lead.streak + ' дн.)' + (lead.streak >= C.WEAKEN_STREAK && !s.fac[lead.idx].dead ? ': «' + FAC[lead.idx].name + '» ослаблена на ' + Math.round(C.WEAKEN_STREAK_PCT * 100) + '%' : ' — герой готов вести поход');
            else echoOk = 'Города целы (' + townsOwned(s) + '/4) — новая неделя открывает чистый ход';
        }

        // Ровно 0 или 1 фокус-угроза (§3 п.7: не более 1 негативного акцента; учитывает и уязвимый рубеж на утро понедельника при T=0, thr=0)
        var fcs = planForecasts(s), ranked = [];
        for (var f = 0; f < 4; f++) {
            var fc = fcs[f];
            if (!fc || fc.why) continue;
            var mine = fc.kind === PL_ATK && fc.node >= 0 && s.own.charAt(fc.node) === '1';
            var fragile = mine && fc.thr <= fc.T; // в понедельник (T=0) при thr=0 узел пробьёт даже 1 тень
            var sc = (fc.falls ? 1000 : 0) + (fc.siege ? 400 : 0) + (fc.out === 'pass' ? 200 : 0) + (fragile ? 120 : 0) + (mine ? 50 : 0) + fc.T * 10;
            if (fc.out === 'pass' || fragile || (mine && fc.T >= 1)) ranked.push({ fc: fc, sc: sc });
        }
        ranked.sort(function(a, b) { return b.sc - a.sc || a.fc.f - b.fc.f; });

        var echoRisk = null, topFc = ranked.length ? ranked[0].fc : null;
        if (topFc) {
            var Fr = FAC[topFc.f], nn = NODES[topFc.node].name;
            if (topFc.falls) echoRisk = 'Главный риск: «' + Fr.name + '» возьмёт город «' + nn + '» — укрепи рубеж или закрой дела «' + D.SPHERE_NAME[Fr.sphere] + '»';
            else if (topFc.siege) echoRisk = 'Главный риск: «' + Fr.name + '» осадит город «' + nn + '»';
            else if (topFc.out === 'pass') echoRisk = 'Главный риск: «' + Fr.name + '» пробьёт «' + nn + '» (тени ' + topFc.T + ' > ' + topFc.thr + ')';
            else if (topFc.T === 0 && topFc.thr === 0) echoRisk = 'Фокус недели: «' + Fr.name + '» нацелена на «' + nn + '» — без укрепления узел пробьёт 1 тень';
            else echoRisk = 'Фокус недели: «' + Fr.name + '» целится в «' + nn + '» (тени ' + topFc.T + '/' + topFc.thr + ')';
        } else if (Array.isArray(summary)) {
            var negOrder = ['fall', 'siege', 'take'];
            for (var ni = 0; ni < negOrder.length && !echoRisk; ni++) {
                var nw = negOrder[ni];
                for (var nfi = 0; nfi < 4 && !echoRisk; nfi++) {
                    var nx = summary[nfi];
                    if (!nx || nx.kind !== nw) continue;
                    var Fn = FAC[nfi];
                    echoRisk = 'На прошлой неделе «' + Fn.name + '» ' + (nw === 'fall' ? 'взяла город' : (nw === 'siege' ? 'осадила город' : 'заняла')) + ' «' + NODES[nx.node].name + '»';
                }
            }
        }

        // 1-клик тактическое действие недели (строго 0 ОД): укрепить узел → обет перемирия → на карту
        var action = { kind: 'map' };
        if (!s.done) {
            for (var ri = 0; ri < ranked.length; ri++) {
                var rf = ranked[ri].fc;
                if (rf.fx === 1 && (rf.out === 'pass' || rf.thr <= rf.T + 1)) {
                    var rk = D.RES_KEY[NODES[rf.node].sphere];
                    if (s.res[rk] >= C.PLAN_FX_COST) {
                        action = { kind: 'fortify', node: rf.node, nodeName: NODES[rf.node].name, f: rf.f, facName: FAC[rf.f].name, cost: C.PLAN_FX_COST, resKey: rk, resIcon: D.RES_ICON[rk], defGain: planFxDef(s) };
                        break;
                    }
                }
            }
            if (action.kind === 'map' && !s.lz.on && !s.fac.some(function(x) { return x.truce; })) {
                var tf = topFc ? topFc.f : -1;
                if (tf < 0) {
                    for (var lf = 0; lf < 4; lf++) if (fcs[lf] && fcs[lf].kind === PL_ATK && !s.fac[lf].dead) { tf = lf; break; }
                }
                if (tf >= 0) {
                    var Ft = FAC[tf];
                    action = { kind: 'truce', f: tf, facName: Ft.name, sphere: Ft.sphere, sphereName: D.SPHERE_NAME[Ft.sphere] };
                }
            }
        }
        return { lead: lead, echoOk: echoOk, echoRisk: echoRisk, action: action };
    }

    // ---------- 3.6 Total War (Т3–Т4): стойки армий на карте, осады, указы провинций, дипломатия (строго 0 ОД без дел) ----------
    function heroStance(s, h) {
        if (!s || !Array.isArray(s.st) || !(h >= 0 && h < 4)) return 'normal';
        var v = s.st[h];
        return (D.HERO_STANCES && D.HERO_STANCES[v]) ? v : 'normal';
    }
    function adjEnemyFac(s, nodeId) { // соседний узел живой фракции порока (индекс узла, иначе -1)
        if (!(nodeId >= 0 && nodeId < N)) return -1;
        for (var i = 0; i < ADJ[nodeId].length; i++) {
            var nb = ADJ[nodeId][i], pf = facOf(s.own.charAt(nb));
            if (pf >= 0 && !s.fac[pf].dead) return nb;
        }
        return -1;
    }
    function setHeroStance(s, h, stance) { // 0 ОД: переключение стойки героя на карте
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(h >= 0 && h < 4) || !D.HERO_STANCES || !D.HERO_STANCES[stance]) return { ok: false, reason: 'arg' };
        var node = s.heroes[h].node;
        if (stance === 'ambush' && NODES[node].type === 'town') return { ok: false, reason: 'town' };
        if (stance === 'raid' && adjEnemyFac(s, node) < 0) return { ok: false, reason: 'nofoe' };
        var arr = Array.isArray(s.st) ? s.st.slice(0, 4) : ['normal', 'normal', 'normal', 'normal'];
        while (arr.length < 4) arr.push('normal');
        arr[h] = stance;
        if (arr.every(function(v) { return v === 'normal'; })) delete s.st;
        else s.st = arr;
        pushLog(s, D.HERO_NAME[SPHERES[h]] + ': стойка «' + D.HERO_STANCES[stance].name + '»');
        return { ok: true, stance: stance };
    }
    function isFortifiedTarget(id) {
        if (!(id >= 0 && id < N)) return false;
        var t = NODES[id].type;
        return t === 'bastion' || t === 'town' || t === 'lair';
    }
    function siegeAt(s, id) {
        if (!s || !s.bs || typeof s.bs !== 'object') return null;
        var e = s.bs[String(id)];
        return (e && typeof e === 'object') ? e : null;
    }
    function clearSiegeAt(s, id) {
        if (!s || !s.bs) return;
        delete s.bs[String(id)];
        if (!Object.keys(s.bs).length) delete s.bs;
    }
    function clearHeroSieges(s, h) {
        if (!s || !s.bs) return;
        Object.keys(s.bs).forEach(function(k) {
            var sg = s.bs[k], nid = parseInt(k, 10);
            if (!sg || sg.h === h || ADJ[s.heroes[sg.h].node].indexOf(nid) < 0) delete s.bs[k];
        });
        if (!Object.keys(s.bs).length) delete s.bs;
    }
    function onHeroMoved(s, h) {
        clearHeroSieges(s, h);
        var st = heroStance(s, h), node = s.heroes[h].node;
        if ((st === 'raid' && adjEnemyFac(s, node) < 0) || (st === 'ambush' && NODES[node].type === 'town')) {
            if (Array.isArray(s.st)) {
                s.st[h] = 'normal';
                if (s.st.every(function(v) { return v === 'normal'; })) delete s.st;
            }
        }
        if (isNodeSupplied(s, node)) setHeroSupply(s, h, C.SUPPLY_MAX);
    }
    function canSiege(s, h, id) {
        if (!s || s.done || !(h >= 0 && h < 4)) return false;
        if (!isFortifiedTarget(id) || !isHostile(s, id)) return false;
        if (ADJ[s.heroes[h].node].indexOf(id) < 0) return false;
        return !siegeAt(s, id);
    }
    function startSiege(s, h, id, engine) { // 1 ОД: взять укреплённый узел в осаду (изматывает гарнизон −8%/д и строит осадный проект за 1 день)
        if (!canSiege(s, h, id)) return { ok: false, reason: siegeAt(s, id) ? 'already' : 'target' };
        if (s.ap[h] < C.SIEGE_AP_COST) return { ok: false, reason: 'ap' };
        var eq = (typeof engine === 'string' && D.SIEGE_ENGINES && D.SIEGE_ENGINES[engine]) ? engine : 'ram';
        s.ap[h] -= C.SIEGE_AP_COST;
        clearHeroSieges(s, h);
        if (!s.bs) s.bs = {};
        var instantRam = activeBiome(s) === 'iron_bastion' ? 1 : 0; // 3.12 Осадный рубеж: машины готовы сразу
        var sgObj = { h: h, d: 0, ram: instantRam };
        if (eq !== 'ram') sgObj.eq = eq;
        s.bs[String(id)] = sgObj;
        var eqMeta = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[eq]) || { name: 'Таран' };
        pushLog(s, '⛺ ' + D.HERO_NAME[SPHERES[h]] + ' осадил «' + NODES[id].name + '» (' + eqMeta.name + (instantRam ? ' готов сразу!' : ' готов завтра') + ')');
        return { ok: true, node: id, engine: eq, siege: s.bs[String(id)] };
    }
    function cancelSiege(s, id) {
        if (!siegeAt(s, id)) return { ok: false, reason: 'none' };
        clearSiegeAt(s, id);
        return { ok: true };
    }
    function tickRaidAndSiege(s) { // вызывается в dayEnd: 0 ОД, 0 обхода капа золота дел
        if (!s || s.done) return;
        // Налёт (raid): макс. 1 раз на живую фракцию за день → +4 💰 и −5% гарнизона соседнего узла фракции
        var raidedFac = {};
        for (var h = 0; h < 4; h++) {
            if (heroStance(s, h) !== 'raid') continue;
            var nb = adjEnemyFac(s, s.heroes[h].node);
            if (nb < 0) {
                if (Array.isArray(s.st)) { s.st[h] = 'normal'; if (s.st.every(function(v) { return v === 'normal'; })) delete s.st; }
                continue;
            }
            var pf = facOf(s.own.charAt(nb));
            if (pf < 0 || raidedFac[pf]) continue;
            raidedFac[pf] = true;
            s.res.g += C.STANCE_RAID_GOLD;
            var baseG = nb === FAC[pf].bastion ? NODES[nb].gar : (NODES[nb].type === 'town' ? C.FAC_TOWN_GAR : C.FAC_NODE_GAR);
            var fl = Math.round(baseG * C.WEAKEN_GAR_FLOOR), was = s.gar[nb];
            var now = Math.max(fl, Math.round(was * (1 - C.STANCE_RAID_WEAK)));
            if (now < was) s.gar[nb] = now;
            pushLog(s, '🔥 Налёт ' + D.HERO_NAME[SPHERES[h]] + ': +' + C.STANCE_RAID_GOLD + ' 💰' + (now < was ? ', гарнизон «' + NODES[nb].name + '» −' + (was - now) : ''));
        }
        // Осады игрока (s.bs): −8% гарнизона/день (Зимой −12%/д; Ледяной рубеж +3%; Сет Осадника +15%) до 50% исходного + готовность осадного проекта на 1-й день
        if (s.bs && typeof s.bs === 'object') {
            var sWeak = (currentSeason(s).id === 'winter' ? 0.12 : C.SIEGE_DAILY_WEAK) + (activeBiome(s) === 'frost_march' ? 0.03 : 0) + (_rb.siegeBonus || 0);
            Object.keys(s.bs).forEach(function(k) {
                var id = parseInt(k, 10), sg = s.bs[k];
                if (!sg || !(sg.h >= 0 && sg.h < 4) || !isHostile(s, id) || ADJ[s.heroes[sg.h].node].indexOf(id) < 0) {
                    delete s.bs[k];
                    return;
                }
                sg.d = Math.min(14, (sg.d || 0) + 1);
                if (sg.d >= C.SIEGE_RAM_DAYS) sg.ram = 1;
                var orig = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
                var engExtra = (sg.h === 1 && heroSpec(s, 1) === 'b' && s.heroes[1].sk > 0) ? (0.04 * s.heroes[1].sk) : 0; // 3.10 Осадный инженер
                var floor = Math.round(orig * C.WEAKEN_GAR_FLOOR), was2 = s.gar[id];
                var now2 = Math.max(floor, Math.round(was2 * (1 - Math.min(0.45, sWeak + engExtra))));
                if (now2 < was2) s.gar[id] = now2;
                var eqMeta = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[sg.eq || 'ram']) || { name: 'Таран' };
                pushLog(s, '⛺ Осада «' + NODES[id].name + '» (день ' + sg.d + '): ' + (sg.ram ? (eqMeta.name + ' готов') : 'измор') + (now2 < was2 ? ', гарнизон −' + (was2 - now2) : ''));
            });
            if (!Object.keys(s.bs).length) delete s.bs;
        }
    }

    // Указы провинций (Т4): открываются при контроле города + шахты или ≥4 узлов региона, 0 ОД
    function regionOwnedCount(s, regIdx) {
        var c = 0, base = regIdx * 8;
        for (var j = 0; j < 8; j++) if (s.own.charAt(base + j) === '1') c++;
        return c;
    }
    function edictUnlocked(s, regIdx) {
        if (!s || !(regIdx >= 0 && regIdx < 4) || !townOwned(s, regIdx)) return false;
        return s.own.charAt(D.MINES[regIdx]) === '1' || regionOwnedCount(s, regIdx) >= 4;
    }
    function regionEdict(s, regIdx) {
        if (!s || !Array.isArray(s.ed) || !(regIdx >= 0 && regIdx < 4)) return null;
        if (!edictUnlocked(s, regIdx)) return null;
        var v = s.ed[regIdx];
        return (D.EDICTS && D.EDICTS[v]) ? v : null;
    }
    function setEdict(s, regIdx, edictId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(regIdx >= 0 && regIdx < 4)) return { ok: false, reason: 'arg' };
        if (!edictUnlocked(s, regIdx)) return { ok: false, reason: 'locked' };
        if (edictId !== null && (!D.EDICTS || !D.EDICTS[edictId])) return { ok: false, reason: 'arg' };
        var arr = Array.isArray(s.ed) ? s.ed.slice(0, 4) : [null, null, null, null];
        while (arr.length < 4) arr.push(null);
        arr[regIdx] = edictId;
        if (arr.every(function(v) { return !v; })) delete s.ed;
        else s.ed = arr;
        pushLog(s, '📜 Провинция «' + D.SPHERE_NAME[SPHERES[regIdx]] + '»: ' + (edictId ? 'указ «' + D.EDICTS[edictId].name + '»' : 'указ снят'));
        return { ok: true, edict: edictId };
    }

    // Дипломатия (Т4): Саботаж и Вызов (раз в неделю на фракцию, 0 ОД, скидка −20%/ур. Дипломатии Посла)
    function diploState(s, f) { return (s && s.dp && s.dp[f]) || null; }
    function diploCost(s, kind) {
        var sk = (s && s.heroes && s.heroes[3]) ? (s.heroes[3].sk || 0) : 0;
        var mult = Math.max(0.4, 1 - C.DIPLO_SKILL_DISC * sk);
        var spyDisc = (heroSpec(s, 3) === 'b' && sk > 0) ? (5 * sk) : 0; // 3.10 Тайный советник: −5 💰/ур.
        if (kind === 'sabotage') return { g: Math.max(5, Math.ceil(C.DIPLO_SAB_GOLD * mult) - spyDisc), 'in': Math.max(1, Math.ceil(C.DIPLO_SAB_IN * mult)) };
        if (kind === 'provoke') return { g: Math.max(5, Math.ceil(C.DIPLO_PROV_GOLD * mult) - spyDisc), 'in': 0 };
        return { g: 0, 'in': 0 };
    }
    function diploSabotage(s, f) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(f >= 0 && f < 4) || s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (diploState(s, f)) return { ok: false, reason: 'used' };
        var c = diploCost(s, 'sabotage');
        if (s.res.g < c.g) return { ok: false, reason: 'gold' };
        if (s.res['in'] < c['in']) return { ok: false, reason: 'res', res: 'in' };
        s.res.g -= c.g; s.res['in'] -= c['in'];
        if (!s.dp) s.dp = {};
        s.dp[f] = 'sabotage';
        var bId = FAC[f].bastion, fl = Math.round(NODES[bId].gar * C.WEAKEN_GAR_FLOOR), was = s.gar[bId];
        var now = Math.max(fl, Math.round(was * (1 - C.DIPLO_SAB_WEAK)));
        if (now < was) s.gar[bId] = now;
        pushLog(s, '🕵 Саботаж «' + FAC[f].name + '»: натиск −20% до пн' + (now < was ? ', оплот −' + (was - now) : ''));
        return { ok: true, drop: was - now };
    }
    function diploProvoke(s, f) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(f >= 0 && f < 4) || s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (diploState(s, f)) return { ok: false, reason: 'used' };
        var c = diploCost(s, 'provoke');
        if (s.res.g < c.g) return { ok: false, reason: 'gold' };
        s.res.g -= c.g;
        if (!s.dp) s.dp = {};
        s.dp[f] = 'provoke';
        // Перенаправляем план фракции: если она шла на город — переключаем на сильнейший небоевой узел игрока рядом, иначе фиксируем предсказуемую стойку Натиск
        var cand = factionTargets(s, f).filter(function(id) { return NODES[id].type !== 'town'; });
        if (cand.length) {
            cand.sort(function(a, b) { return nodeDefense(s, b) - nodeDefense(s, a); });
            var tgt = cand[0];
            s.fac[f].pl = [s.own.charAt(tgt) === '1' ? PL_ATK : PL_TAKE, tgt];
            pushLog(s, '📯 Вызов «' + FAC[f].name + '»: отвлечена на «' + NODES[tgt].name + '», стойка — Натиск');
        } else {
            pushLog(s, '📯 Вызов «' + FAC[f].name + '»: стойка на узлах зафиксирована на Натиск');
        }
        return { ok: true, plan: s.fac[f].pl };
    }

    // ---------- 3.6 Т6: Арсенал войск — улучшения снаряжения за 💰 (0 ОД, скидка Кузни −10%/ур.) ----------
    function upgradeLvl(s, kind) {
        if (!s || !s.ug || typeof s.ug !== 'object') return 0;
        var v = Math.floor(Number(s.ug[kind]) || 0);
        return Math.max(0, Math.min(C.UPG_MAX, v));
    }
    function upgradeCost(s, kind) {
        var meta = D.ARMY_UPGRADES && D.ARMY_UPGRADES[kind];
        if (!meta) return null;
        var lv = upgradeLvl(s, kind);
        if (lv >= C.UPG_MAX) return null;
        var base = meta.costs[lv];
        var disc = 1 - C.UPG_HALL_DISC * hall(s, 'body'); // скидка от уровня Кузни (Тело)
        return Math.max(10, Math.ceil(base * Math.max(0.6, disc)));
    }
    function buyUpgrade(s, kind) { // 0 ОД: покупка улучшения снаряжения армии за 💰 (доступно при наличии хотя бы 1 своего города)
        if (!s || s.done) return { ok: false, reason: 'done' };
        var meta = D.ARMY_UPGRADES && D.ARMY_UPGRADES[kind];
        if (!meta) return { ok: false, reason: 'arg' };
        if (townsOwned(s) <= 0) return { ok: false, reason: 'lost' };
        var lv = upgradeLvl(s, kind);
        if (lv >= C.UPG_MAX) return { ok: false, reason: 'max' };
        var cost = upgradeCost(s, kind);
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        if (!s.ug) s.ug = {};
        s.ug[kind] = lv + 1;
        var tierName = meta.tiers[lv] || ('ур. ' + (lv + 1));
        pushLog(s, '⚒ Арсенал: ' + meta.name + ' → ' + tierName + ' (' + (lv + 1) + '/' + C.UPG_MAX + ', −' + cost + ' 💰)');
        return { ok: true, kind: kind, lvl: lv + 1, cost: cost, tierName: tierName };
    }
    function upgradesSummary(s) {
        var out = {};
        (D.ARMY_UPGRADE_KEYS || []).forEach(function(k) { out[k] = upgradeLvl(s, k); });
        return out;
    }

    // ---------- 3.6 Т7: Ветераны и опыт войск (★ / ★★ / ★★★, усреднение при найме/передаче, Муштра за 💰, 0 ОД) ----------
    function vetByXp(xp) {
        var list = D.UNIT_VET_RANKS || [{ rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 }];
        var cur = list[0];
        for (var i = 1; i < list.length; i++) if (xp >= list[i].xp) cur = list[i];
        return cur;
    }
    function unitXp(s, h, tier) {
        if (!s || !Array.isArray(s.ux) || !(h >= 0 && h < 4) || !s.ux[h]) return 0;
        var v = Math.floor(Number(s.ux[h][tier]) || 0);
        return Math.max(0, Math.min(C.VET_XP_MAX, v));
    }
    function unitVet(s, h, tier) {
        var xp = unitXp(s, h, tier), r = vetByXp(xp);
        return { rank: r.rank, name: r.name, stars: r.stars, xp: xp, atk: r.atk, def: r.def, morale: r.morale };
    }
    function setUnitXp(s, h, tier, xp) {
        if (!s || !(h >= 0 && h < 4) || !D.UNITS[tier]) return;
        var val = Math.max(0, Math.min(C.VET_XP_MAX, Math.round(Number(xp) || 0)));
        if (val <= 0) {
            if (Array.isArray(s.ux) && s.ux[h]) {
                delete s.ux[h][tier];
                if (s.ux.every(function(o) { return !o || !Object.keys(o).length; })) delete s.ux;
            }
            return;
        }
        if (!Array.isArray(s.ux)) s.ux = [{}, {}, {}, {}];
        while (s.ux.length < 4) s.ux.push({});
        if (!s.ux[h] || typeof s.ux[h] !== 'object') s.ux[h] = {};
        s.ux[h][tier] = val;
    }
    function blendUnitXp(s, h, tier, oldCount, addCount, addXp) {
        var tot = oldCount + addCount;
        if (tot <= 0) { setUnitXp(s, h, tier, 0); return; }
        var oldXp = oldCount > 0 ? unitXp(s, h, tier) : 0;
        if (oldXp <= 0 && addXp <= 0) return;
        var blended = Math.round((oldXp * oldCount + addXp * addCount) / tot);
        setUnitXp(s, h, tier, blended);
    }
    function grantUnitXp(s, h, delta) {
        var promos = [], d = Math.floor(Number(delta) || 0);
        if (!s || !(h >= 0 && h < 4) || d <= 0) return promos;
        var army = s.heroes[h].army || {};
        D.UNIT_KEYS.forEach(function(k) {
            if ((army[k] || 0) <= 0) return;
            var prev = unitVet(s, h, k);
            var nextXp = Math.min(C.VET_XP_MAX, prev.xp + d);
            setUnitXp(s, h, k, nextXp);
            var now = unitVet(s, h, k);
            if (now.rank > prev.rank) {
                promos.push({ tier: k, unitName: D.UNITS[k].name, prevRank: prev.rank, rank: now.rank, rankName: now.name, stars: now.stars, atk: now.atk, morale: now.morale });
                pushLog(s, '⭐ ' + D.UNITS[k].name + ' (' + D.HERO_NAME[SPHERES[h]] + ') → ' + now.name + ' ' + now.stars);
            }
        });
        return promos;
    }
    function drillCost(s) {
        var disc = 1 - C.UPG_HALL_DISC * hall(s, 'body');
        return Math.max(15, Math.ceil(C.VET_DRILL_COST * Math.max(0.6, disc)));
    }
    function drilledToday(s, h) {
        return !!(s && Array.isArray(s.ud) && s.ud[h] === s.day);
    }
    function drillArmy(s, h) { // 0 ОД: Муштра армии героя в городе (+2 XP всем тирам за 💰, 1 раз/день на героя)
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (townAt(s, h) < 0) return { ok: false, reason: 'away' };
        if (drilledToday(s, h)) return { ok: false, reason: 'day' };
        var hasUnits = D.UNIT_KEYS.some(function(k) { return (s.heroes[h].army[k] || 0) > 0; });
        if (!hasUnits) return { ok: false, reason: 'army' };
        var cost = drillCost(s);
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        if (!Array.isArray(s.ud)) s.ud = [0, 0, 0, 0];
        s.ud[h] = s.day;
        var promos = grantUnitXp(s, h, C.VET_DRILL_XP);
        pushLog(s, '🎖 Муштра ' + D.HERO_NAME[SPHERES[h]] + ': +' + C.VET_DRILL_XP + ' XP всем полкам (−' + cost + ' 💰)');
        return { ok: true, cost: cost, xp: C.VET_DRILL_XP, promotions: promos };
    }

    // ---------- 3.7 Grand Campaign Total War (Т8–Т14): Сезоны, Черты, Разведка, Торговые пути, Наёмники, Подкрепления, Перехват ----------
    // Т12 + 3.12: 4 сезона года (по 3 недели; в биоме «Ледяной рубеж» зима длится 6 нед.: wk 3..8)
    function currentSeason(s) {
        var list = D.SEASONS || [{ id: 'spring', icon: '🌱', name: 'Весна', desc: '' }];
        var wk = (s && typeof s.wk === 'number' && s.wk >= 0) ? Math.floor(s.wk) : 0;
        var wMod = wk % 12;
        if (activeBiome(s) === 'frost_march' && wMod >= 3 && wMod <= 8) return list[2] || list[0];
        return list[Math.floor(wMod / 3)] || list[0];
    }

    // Т10: Командирские черты полководцев (до 3 на героя, 0 ОД)
    function heroTraits(s, h) {
        if (!s || !Array.isArray(s.tr) || !(h >= 0 && h < 4) || !Array.isArray(s.tr[h])) return [];
        return s.tr[h].filter(function(id) { return !!(D.HERO_TRAITS && D.HERO_TRAITS[id]); });
    }
    function hasTrait(s, h, id) {
        return heroTraits(s, h).indexOf(id) >= 0;
    }
    function awardTrait(s, h, id) {
        if (!s || !(h >= 0 && h < 4) || !D.HERO_TRAITS || !D.HERO_TRAITS[id]) return false;
        var cur = heroTraits(s, h);
        if (cur.indexOf(id) >= 0 || cur.length >= C.TRAIT_MAX) return false;
        if (!Array.isArray(s.tr)) s.tr = [[], [], [], []];
        while (s.tr.length < 4) s.tr.push([]);
        if (!Array.isArray(s.tr[h])) s.tr[h] = [];
        s.tr[h].push(id);
        var meta = D.HERO_TRAITS[id];
        pushLog(s, '🎖 ' + D.HERO_NAME[SPHERES[h]] + ' обрёл черту «' + meta.name + '» (' + meta.desc + ')');
        return true;
    }
    function bumpTraitStat(s, h, key) {
        if (!s || !(h >= 0 && h < 4) || (key !== 'sg' && key !== 'fl')) return 0;
        if (!Array.isArray(s.tc)) s.tc = [{}, {}, {}, {}];
        while (s.tc.length < 4) s.tc.push({});
        if (!s.tc[h] || typeof s.tc[h] !== 'object') s.tc[h] = {};
        s.tc[h][key] = Math.min(99, (Number(s.tc[h][key]) || 0) + 1);
        return s.tc[h][key];
    }
    function bestHeroTitle(s) {
        var bestH = -1, bestCnt = 0, bestLvl = -1;
        for (var h = 0; h < 4; h++) {
            var cnt = heroTraits(s, h).length, lvl = (s.heroes[h] && s.heroes[h].lvl) || 1;
            if (cnt > bestCnt || (cnt > 0 && cnt === bestCnt && lvl > bestLvl)) { bestH = h; bestCnt = cnt; bestLvl = lvl; }
        }
        if (bestH < 0) return '';
        var tr = heroTraits(s, bestH), meta = D.HERO_TRAITS[tr[0]];
        return (D.HERO_NAME[SPHERES[bestH]] + ' — ' + meta.name).slice(0, 60);
    }

    // Т11: Разведка вражеского узла (10 💰, 0 ОД, до понедельника)
    function isScouted(s, id) {
        return !!(s && Array.isArray(s.sc) && s.sc.indexOf(id) >= 0);
    }
    function scoutNode(s, id) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(id >= 0 && id < N)) return { ok: false, reason: 'arg' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        if (isScouted(s, id)) return { ok: false, reason: 'already' };
        if (s.res.g < C.SCOUT_COST) return { ok: false, reason: 'gold', cost: C.SCOUT_COST };
        s.res.g -= C.SCOUT_COST;
        if (!Array.isArray(s.sc)) s.sc = [];
        s.sc.push(id);
        s.sc.sort(function(a, b) { return a - b; });
        if (s.seen.charAt(id) !== '1') s.seen = strSet(s.seen, id, '1');
        pushLog(s, '👁 Разведка узла «' + NODES[id].name + '» (−' + C.SCOUT_COST + ' 💰)');
        return { ok: true, node: id, cost: C.SCOUT_COST };
    }

    // Т13: Торговые пути между соседними городами (25 💰, 0 ОД, +4 💰/д пока дорога твоя)
    function tradeRouteById(id) {
        var list = D.TRADE_ROUTES || [];
        for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
        return null;
    }
    function tradeConnected(s, routeId) {
        var rt = tradeRouteById(routeId);
        if (!s || !rt) return false;
        var a = D.TOWNS[rt.a], b = D.TOWNS[rt.b];
        if (s.own.charAt(a) !== '1' || s.own.charAt(b) !== '1') return false;
        var q = [a], vis = {}; vis[a] = true;
        while (q.length) {
            var u = q.shift();
            if (u === b) return true;
            for (var i = 0; i < ADJ[u].length; i++) {
                var v = ADJ[u][i];
                if (!vis[v] && s.own.charAt(v) === '1') { vis[v] = true; q.push(v); }
            }
        }
        return false;
    }
    function tradeRouteOpen(s, routeId) {
        return !!(s && Array.isArray(s.trd) && s.trd.indexOf(routeId) >= 0);
    }
    function openTradeRoute(s, routeId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        var rt = tradeRouteById(routeId);
        if (!rt) return { ok: false, reason: 'arg' };
        if (tradeRouteOpen(s, routeId)) return { ok: false, reason: 'already' };
        if (!tradeConnected(s, routeId)) return { ok: false, reason: 'blocked' };
        if (s.res.g < C.TRADE_OPEN_COST) return { ok: false, reason: 'gold', cost: C.TRADE_OPEN_COST };
        s.res.g -= C.TRADE_OPEN_COST;
        if (!Array.isArray(s.trd)) s.trd = [];
        s.trd.push(routeId);
        pushLog(s, '💰 Открыт «' + rt.name + '» (+' + C.TRADE_GOLD_DAY + ' 💰/д)');
        return { ok: true, id: routeId, cost: C.TRADE_OPEN_COST };
    }
    function tradePerRoute(s) {
        return C.TRADE_GOLD_DAY + (activeBiome(s) === 'shattered' ? 2 : 0) + (heroSpec(s, 3) === 'a' ? (s.heroes[3].sk || 0) : 0);
    }
    function tickTradeRoutes(s) {
        if (!s || !Array.isArray(s.trd) || !s.trd.length) return 0;
        var kept = [], gold = 0, perRoute = tradePerRoute(s);
        s.trd.forEach(function(rid) {
            var rt = tradeRouteById(rid);
            if (!rt) return;
            if (tradeConnected(s, rid)) { kept.push(rid); gold += perRoute; }
            else pushLog(s, '⚠ «' + rt.name + '» перерезан врагом — доход остановлен');
        });
        if (kept.length) s.trd = kept; else delete s.trd;
        return gold;
    }
    function tradeIncome(s) {
        if (!s || !Array.isArray(s.trd)) return 0;
        var sum = 0, perRoute = tradePerRoute(s);
        s.trd.forEach(function(rid) { if (tradeConnected(s, rid)) sum += perRoute; });
        return sum;
    }

    // Т13: Полевой лагерь наёмников (1 раз в неделю на свободном узле, нанять за 💰 на месте, 0 ОД)
    function mercAt(s, nodeId) {
        if (!s || !s.mc || s.mc.n !== nodeId) return null;
        var offer = (D.MERC_POOL || [])[s.mc.i];
        return offer ? { node: s.mc.n, idx: s.mc.i, offer: offer } : null;
    }
    function spawnMercs(s) {
        if (!s || s.done || !Array.isArray(D.MERC_POOL) || !D.MERC_POOL.length) { if (s) delete s.mc; return null; }
        var occ = {}; s.heroes.forEach(function(h) { occ[h.node] = true; });
        var cands = [];
        for (var id = 0; id < N; id++) {
            if (id === LAIR || NODES[id].type === 'town' || occ[id] || isHostile(s, id) || eventAt(s, id)) continue;
            cands.push(id);
        }
        if (!cands.length) { delete s.mc; return null; }
        var rnd = mulberry32(hashStr((s.mp || 1) + '|' + (s.wk || 0) + '|mc'));
        var nid = cands[Math.floor(rnd() * cands.length)];
        var idx = Math.floor(rnd() * D.MERC_POOL.length);
        s.mc = { n: nid, i: idx };
        return mercAt(s, nid);
    }
    function hireMerc(s, h) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (!s.mc) return { ok: false, reason: 'none' };
        var node = s.heroes[h].node;
        var m = mercAt(s, node);
        if (!m) return { ok: false, reason: 'away' };
        var ofr = m.offer;
        var magDisc = (heroSpec(s, 3) === 'a' && s.heroes[3].sk > 0) ? Math.max(0.65, 1 - 0.08 * s.heroes[3].sk) : 1; // 3.10 Магнат: −8%/ур. наёмникам
        var bioDisc = activeBiome(s) === 'shattered' ? 0.80 : 1; // 3.12 Расколотые королевства: наёмники −20%
        var cost = Math.ceil(ofr.gold * magDisc * bioDisc);
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        var prevN = s.heroes[h].army[ofr.tier] || 0;
        s.heroes[h].army[ofr.tier] = prevN + ofr.count;
        blendUnitXp(s, h, ofr.tier, prevN, ofr.count, 0);
        delete s.mc;
        pushLog(s, '⛺ Наёмники на «' + NODES[node].name + '»: +' + ofr.count + ' ' + D.UNITS[ofr.tier].name + ' (−' + cost + ' 💰)');
        return { ok: true, tier: ofr.tier, count: ofr.count, cost: cost, name: ofr.name };
    }

    // Т8 + 3.12: Подкрепления союзных героев с соседних узлов (обычно 1 в Ф2; при Гранд-штурме Цитадели node=32 — до 2: в Ф2 и Ф3!)
    function alliedReinforcements(s, h, targetNode) {
        if (!s || !(h >= 0 && h < 4) || !(targetNode >= 0 && targetNode < N)) return [];
        var maxCount = targetNode === LAIR ? 2 : 1, cands = [];
        for (var o = 0; o < 4; o++) {
            if (o === h) continue;
            var on = s.heroes[o].node;
            if (on !== targetNode && ADJ[on].indexOf(targetNode) < 0) continue;
            var p = armyPower(s, o);
            if (p > 0) cands.push({ hero: o, power: p });
        }
        cands.sort(function(a, b) { return b.power - a.power || a.hero - b.hero; });
        return cands.slice(0, maxCount).map(function(c) {
            var best = c.hero, bestP = c.power;
            var army = s.heroes[best].army || {}, topK = 't1', topPw = -1;
            D.UNIT_KEYS.forEach(function(k) {
                var cnt = army[k] || 0;
                if (cnt > 0) {
                    var pw = cnt * D.UNITS[k].power * (1 + unitVet(s, best, k).atk);
                    if (pw > topPw) { topPw = pw; topK = k; }
                }
            });
            var u = D.UNITS[topK], vt = unitVet(s, best, topK);
            return {
                hero: best,
                name: D.HERO_NAME[SPHERES[best]],
                sphere: SPHERES[best],
                tier: topK,
                role: u.role || 'inf',
                unitName: u.name,
                icon: u.icon,
                power: Math.max(8, Math.round(bestP * 0.35)),
                vet: vt
            };
        });
    }
    function alliedReinforcement(s, h, targetNode) {
        var list = alliedReinforcements(s, h, targetNode);
        return list.length ? list[0] : null;
    }

    // Т14: Боевой настрой дня (сделано хотя бы 1 дело сферы героя сегодня → +5 духа и +5% урона в Фазе 1, 0 ОД)
    function heroMotivated(s, h) {
        if (!s || !(h >= 0 && h < 4)) return false;
        return !!((s.dc && s.dc[h] > 0) || (s.apDay && s.apDay[h] > 0));
    }

    // Т9 + 3.9: Перехват авангарда / Оборона стен по плану недели (1 ОД; при победе −2 тени, +25 💰, срыв плана, черта «Страж рубежа»)
    function isWallDefenseTarget(s, nodeId) {
        if (!s || !(nodeId >= 0 && nodeId < N) || s.own.charAt(nodeId) !== '1') return false;
        var nt = NODES[nodeId] && NODES[nodeId].type;
        return nt === 'town' || nt === 'bastion' || nt === 'camp' || fxOn(s, nodeId);
    }
    function canDefendPlan(s, h, f) {
        if (!s || s.done || !(h >= 0 && h < 4) || !(f >= 0 && f < 4)) return false;
        if (s.fac[f].dead || s.fac[f].truce || s.lz.on) return false;
        var pl = planOf(s, f);
        if (!pl || (pl[0] !== PL_ATK && pl[0] !== PL_TAKE) || !(pl[1] >= 0 && pl[1] < N)) return false;
        if (weekShadows(s, f) <= 0 && facSum(s, f) <= 0) return false;
        var hn = s.heroes[h].node, tgt = pl[1], from = planFrom(s, f, tgt);
        if (hn === tgt || ADJ[hn].indexOf(tgt) >= 0) return true;
        if (from >= 0 && ADJ[hn].indexOf(from) >= 0) return true;
        // 3.9 Оборона стен: если враг идёт на свой город с гарнизоном s.tg[ti], герой этой сферы может командовать обороной стен за 1 ОД
        var ti = D.TOWNS.indexOf(tgt);
        if (ti >= 0 && ti === h && s.own.charAt(tgt) === '1' && townGarrisonPower(s, ti) > 0) return true;
        return false;
    }
    function defendTargetOf(s, h) {
        if (!s || !(h >= 0 && h < 4)) return null;
        for (var f = 0; f < 4; f++) {
            if (canDefendPlan(s, h, f)) {
                var pl = planOf(s, f);
                return { f: f, node: pl[1], wallDefense: isWallDefenseTarget(s, pl[1]), power: Math.max(12, Math.round(facPower(s, f) * 0.85)) };
            }
        }
        return null;
    }
    function defendHeroFor(s, f) {
        if (!s || !(f >= 0 && f < 4)) return -1;
        var fallback = -1;
        for (var h = 0; h < 4; h++) {
            if (!canDefendPlan(s, h, f)) continue;
            if (s.ap[h] >= C.DEFEND_AP_COST) return h;
            if (fallback < 0) fallback = h;
        }
        return fallback;
    }
    function engageDefense(s, h, f, manualOut) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!canDefendPlan(s, h, f)) return { ok: false, reason: 'target' };
        if (s.ap[h] < C.DEFEND_AP_COST) return { ok: false, reason: 'ap' };
        s.ap[h] -= C.DEFEND_AP_COST;
        var pl = planOf(s, f), tgt = pl[1], vPower = Math.max(12, Math.round(facPower(s, f) * 0.85));
        var isWall = isWallDefenseTarget(s, tgt), ti = D.TOWNS.indexOf(tgt);
        var hn = s.heroes[h].node, from = planFrom(s, f, tgt);
        var heroPresent = (hn === tgt || ADJ[hn].indexOf(tgt) >= 0 || (from >= 0 && ADJ[hn].indexOf(from) >= 0));
        var hasGar = (ti >= 0 && s.own.charAt(tgt) === '1' && townGarrisonPower(s, ti) > 0);
        if (manualOut && manualOut.usedSupply) consumeSupply(s, h, manualOut.usedSupply);
        var win, pct;
        if (manualOut && typeof manualOut === 'object') {
            win = !!manualOut.win;
            pct = Number(manualOut.attritionPct);
            if (!isFinite(pct)) pct = win ? 0.10 : 0.24;
            pct = Math.max(0.03, Math.min(0.50, pct));
        } else {
            var defBonus = isWall ? 1.30 : (heroStance(s, h) === 'camp' ? 1.25 : 1.15);
            var am = hasTrait(s, h, 'frugal') ? 0.90 : 1;
            var pPow = (heroPresent ? armyPower(s, h) : 0) + (hasGar ? townGarrisonPower(s, ti) : 0);
            var out = assaultOutcome(Math.round(pPow * defBonus), vPower, { rand: mulberry32(hashStr(s.day + '|' + s.bc + '|def')), attritionMult: am });
            win = out.win; pct = out.attritionPct;
        }
        s.bc++;
        var losses = heroPresent ? applyLoss(s.heroes[h].army, pct, manualOut && manualOut.regLoss ? { regLoss: manualOut.regLoss, wipedTiers: manualOut.wipedTiers } : null) : {};
        if (hasGar && Array.isArray(s.tg) && s.tg[ti]) {
            var gLoss = applyLoss(s.tg[ti], pct * (heroPresent ? 0.75 : 1), { noMinOne: true });
            var gLeft = 0;
            D.UNIT_KEYS.forEach(function(k) { if (s.tg[ti][k] <= 0) delete s.tg[ti][k]; else gLeft += s.tg[ti][k]; });
            if (gLeft <= 0) { s.tg[ti] = null; if (s.tg.every(function(x) { return !x; })) delete s.tg; }
            Object.keys(gLoss).forEach(function(k) { losses[k] = (losses[k] || 0) + gLoss[k]; });
        }
        var removed = 0, gold = 0, promos = [], traitAdded = false, effects = [];
        var label = isWall ? '🏰 Оборона стен «' + NODES[tgt].name + '»' : '🛡 Перехват авангарда «' + FAC[f].name + '»';
        if (win) {
            removed = reduceShadow(s, f, C.DEFEND_SHADOW_DROP);
            gold = C.DEFEND_GOLD + (activeCrisis(s) === 'shadow_tide' ? 20 : 0); // 3.10 Восстание теней: +20 💰 за перехват/оборону
            s.res.g += gold;
            s.fac[f].pl = [PL_HOLD, -1];
            addXp(s, h, 3);
            traitAdded = awardTrait(s, h, 'guardian');
            if (traitAdded) effects.push('🎖 Черта «' + D.HERO_TRAITS.guardian.name + '»: ' + D.HERO_TRAITS.guardian.desc);
            if (removed > 0) effects.push('🛡 Снято теней у «' + FAC[f].name + '»: −' + removed);
            effects.push('💰 Захвачен обоз авангарда: +' + gold + ' 💰');
            if (heroPresent) promos = grantUnitXp(s, h, manualOut ? C.VET_XP_MANUAL_WIN : C.VET_XP_AUTO);
            pushLog(s, label + ' — победа! План «' + FAC[f].name + '» сорван, −' + removed + ' теней, +' + gold + ' 💰');
        } else {
            if (manualOut && heroPresent && pct < 0.25) promos = grantUnitXp(s, h, C.VET_XP_LOSS);
            pushLog(s, label + ' у «' + NODES[tgt].name + '» прорвана (потери ' + Math.round(pct * 100) + '%)');
        }
        return { ok: true, win: win, wallDefense: isWall, hero: h, faction: f, node: tgt, removed: removed, gold: gold, losses: losses, attritionPct: pct, promotions: promos, traitAdded: traitAdded, effects: effects };
    }

    // ---------- 3.8 Хардкор: ежедневное жалование армии (Upkeep) и риск дезертирства ----------
    function heroUpkeep(s, h) {
        if (!s || !(h >= 0 && h < 4) || !C.UNIT_UPKEEP) return 0;
        var army = s.heroes[h].army || {}, sum = 0, po = regimentOath(s);
        D.UNIT_KEYS.forEach(function(k) {
            var u = (army[k] || 0) * (C.UNIT_UPKEEP[k] || 0);
            if (po && po.h === h && po.tier === k && po.miss === 0) u *= 0.5; // 3.10 Присяга полка: −50% жалования при верности
            sum += u;
        });
        if (h === 0 && heroSpec(s, 0) === 'b' && s.heroes[0].sk > 0) sum *= Math.max(0.65, 1 - 0.10 * s.heroes[0].sk); // 3.10 Маршал: −10%/ур. жалования
        if (activeCrisis(s) === 'black_winter') sum *= 1.50; // 3.10 Чёрная зима: +50% жалования элите в поле
        return sum;
    }
    function garrisonUpkeep(s, ti) { // 3.9: войска в гарнизоне города обходятся вдвое дешевле (−50% жалования)
        if (!s || !(ti >= 0 && ti < 4) || !C.UNIT_UPKEEP || !Array.isArray(s.tg) || !s.tg[ti]) return 0;
        var gar = s.tg[ti], sum = 0;
        D.UNIT_KEYS.forEach(function(k) { sum += (gar[k] || 0) * (C.UNIT_UPKEEP[k] || 0); });
        return sum * (C.GARRISON_UPKEEP_MULT || 0.5);
    }
    function armyUpkeep(s) {
        if (!s || !C.UNIT_UPKEEP) return 0;
        var sum = 0;
        for (var h = 0; h < 4; h++) sum += heroUpkeep(s, h) + garrisonUpkeep(s, h);
        var disc = Math.max(0.70, 1 - 0.10 * hall(s, 'ties')) * (1 - (_rb.upkeepCut || 0)); // Ярмарка −30% + 3.12 Сет Стража −15%
        return Math.floor(sum * disc);
    }
    function tickUpkeep(s) {
        if (!s || s.done) return { paid: 0, debt: 0, deserted: null };
        var upk = armyUpkeep(s);
        if (upk <= 0) { delete s.deb; return { paid: 0, debt: 0, deserted: null }; }
        if (s.res.g >= upk) {
            s.res.g -= upk;
            delete s.deb;
            return { paid: upk, debt: 0, deserted: null };
        }
        var paid = s.res.g;
        s.res.g = 0;
        s.deb = Math.min(7, (s.deb || 0) + 1);
        var deserted = null;
        if (s.deb >= (C.UPKEEP_DESERT_DAYS || 2)) {
            var elite = ['t7', 't6', 't5', 't4', 't3'];
            for (var ei = 0; ei < elite.length && !deserted; ei++) {
                var tk = elite[ei], bestH = -1, bestCnt = 0;
                for (var h = 0; h < 4; h++) {
                    var cnt = (s.heroes[h].army && s.heroes[h].army[tk]) || 0;
                    if (cnt > bestCnt) { bestCnt = cnt; bestH = h; }
                }
                if (bestH >= 0) {
                    s.heroes[bestH].army[tk]--;
                    if (s.heroes[bestH].army[tk] <= 0) setUnitXp(s, bestH, tk, 0);
                    deserted = { hero: bestH, tier: tk };
                    pushLog(s, '💸 Казна пуста (' + s.deb + ' дн.): дезертировал ' + D.UNITS[tk].name + ' (' + D.HERO_NAME[SPHERES[bestH]] + ')');
                }
            }
        }
        if (!deserted) pushLog(s, '💸 Не хватило на жалование армии (' + upk + ' 💰/д): боевой дух −15!');
        return { paid: paid, debt: s.deb, deserted: deserted };
    }

    // ---------- 3.9: Линии снабжения и Обоз (s.sup, ленивое), Гарнизоны городов (s.tg), Полевые припасы (s.ws) ----------
    function isNodeSupplied(s, nodeId) { // 3.9: узел на линии снабжения, если до своего города есть чистый путь (без врагов и топей)
        if (!s || !(nodeId >= 0 && nodeId < N)) return false;
        function passable(id) {
            var ch = s.own.charAt(id);
            if (ch === '1') return true;
            return ch === '0' && s.gar[id] === 0 && NODES[id] && NODES[id].type !== 'swamp';
        }
        if (!passable(nodeId)) return false;
        if (D.TOWNS.indexOf(nodeId) >= 0 && s.own.charAt(nodeId) === '1') return true;
        var seen = {}, q = [nodeId];
        seen[nodeId] = 1;
        while (q.length) {
            var cur = q.shift();
            if (D.TOWNS.indexOf(cur) >= 0 && s.own.charAt(cur) === '1') return true;
            var adj = ADJ[cur] || [];
            for (var i = 0; i < adj.length; i++) {
                var nx = adj[i];
                if (!seen[nx] && passable(nx)) { seen[nx] = 1; q.push(nx); }
            }
        }
        return false;
    }
    function heroSupply(s, h) {
        var max = C.SUPPLY_MAX || 3;
        if (!s || !(h >= 0 && h < 4) || !Array.isArray(s.sup)) return max;
        return typeof s.sup[h] === 'number' ? Math.max(0, Math.min(max, s.sup[h])) : max;
    }
    function setHeroSupply(s, h, val) {
        var max = C.SUPPLY_MAX || 3;
        val = Math.max(0, Math.min(max, Math.floor(val)));
        if (!Array.isArray(s.sup)) {
            if (val >= max) return;
            s.sup = [max, max, max, max];
        }
        s.sup[h] = val;
        if (s.sup.every(function(v) { return v >= max; })) delete s.sup;
    }
    function tickSupply(s) {
        if (!s || s.done) return;
        var max = C.SUPPLY_MAX || 3, winter = currentSeason(s).id === 'winter';
        for (var h = 0; h < 4; h++) {
            var node = s.heroes[h].node;
            if (isNodeSupplied(s, node)) {
                setHeroSupply(s, h, max);
                continue;
            }
            if (armyPower(s, h) <= 0) continue;
            var cur = heroSupply(s, h), st = heroStance(s, h);
            if (st === 'camp') {
                setHeroSupply(s, h, Math.max(1, cur - 1));
                continue;
            }
            if (cur > 0) {
                var nv = cur - 1;
                setHeroSupply(s, h, nv);
                if (nv === 0) pushLog(s, '🍞 ' + D.HERO_NAME[SPHERES[h]] + ' отрезан от дорог: голод в походе (−10 духа, −8% силы)!');
            } else if (winter) {
                var army = s.heroes[h].army, total = 0;
                D.UNIT_KEYS.forEach(function(k) { total += (army[k] || 0); });
                if (total > 1) {
                    for (var ki = 0; ki < D.UNIT_KEYS.length; ki++) {
                        var tk = D.UNIT_KEYS[ki];
                        if ((army[tk] || 0) > (tk === 't1' && total === (army.t1 || 0) ? 1 : 0)) {
                            army[tk]--;
                            pushLog(s, '❄ Зима и голод: «' + D.HERO_NAME[SPHERES[h]] + '» потерял 1 ' + D.UNITS[tk].name);
                            break;
                        }
                    }
                }
            }
        }
    }
    function resupplyHero(s, h) { // экстренное пополнение обоза в лагере или рядом со своей дорогой (15 💰, 0 ОД)
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        var max = C.SUPPLY_MAX || 3;
        if (heroSupply(s, h) >= max) return { ok: false, reason: 'full' };
        var node = s.heroes[h].node;
        var nearSup = isNodeSupplied(s, node) || (ADJ[node] || []).some(function(a) { return isNodeSupplied(s, a); });
        if (heroStance(s, h) !== 'camp' && !nearSup) return { ok: false, reason: 'camp' };
        var cost = C.SUPPLY_RESUPPLY_GOLD || 15;
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        setHeroSupply(s, h, max);
        pushLog(s, '🍞 Обоз «' + D.HERO_NAME[SPHERES[h]] + '» пополнен (' + max + '/' + max + ' припасов, −' + cost + ' 💰)');
        return { ok: true, cost: cost, supply: max };
    }

    function townGarrison(s, ti) {
        if (!s || !(ti >= 0 && ti < 4) || !Array.isArray(s.tg) || !s.tg[ti]) return {};
        return s.tg[ti];
    }
    function townGarrisonPower(s, ti) {
        var g = townGarrison(s, ti), p = 0;
        D.UNIT_KEYS.forEach(function(k) { p += (g[k] || 0) * D.UNITS[k].power; });
        return p;
    }
    function transferGarrison(s, h, ti, dir, tier, qty) { // dir: 'toTown' | 'toHero', строго 0 ОД
        if (!s || s.done || !(h >= 0 && h < 4) || !(ti >= 0 && ti < 4)) return { ok: false, reason: 'arg' };
        if (s.heroes[h].node !== D.TOWNS[ti] || !townOwned(s, ti)) return { ok: false, reason: 'town' };
        if (!D.UNITS[tier]) return { ok: false, reason: 'tier' };
        qty = Math.max(1, Math.floor(Number(qty) || 1));
        var army = s.heroes[h].army;
        if (dir === 'toTown') {
            var have = army[tier] || 0;
            if (have <= 0) return { ok: false, reason: 'empty' };
            var tot = 0; D.UNIT_KEYS.forEach(function(k) { tot += (army[k] || 0); });
            var maxMove = Math.min(have, Math.max(0, tot - 1));
            if (maxMove <= 0) return { ok: false, reason: 'last' };
            var mv = Math.min(qty, maxMove);
            army[tier] = have - mv;
            if (!Array.isArray(s.tg)) s.tg = [null, null, null, null];
            if (!s.tg[ti]) s.tg[ti] = {};
            s.tg[ti][tier] = (s.tg[ti][tier] || 0) + mv;
            return { ok: true, moved: mv };
        }
        if (dir === 'toHero') {
            if (!Array.isArray(s.tg) || !s.tg[ti] || !(s.tg[ti][tier] > 0)) return { ok: false, reason: 'empty' };
            var mv2 = Math.min(qty, s.tg[ti][tier]);
            s.tg[ti][tier] -= mv2;
            if (s.tg[ti][tier] <= 0) delete s.tg[ti][tier];
            var gLeft = 0; D.UNIT_KEYS.forEach(function(k) { gLeft += (s.tg[ti][k] || 0); });
            if (gLeft <= 0) { s.tg[ti] = null; if (s.tg.every(function(x) { return !x; })) delete s.tg; }
            army[tier] = (army[tier] || 0) + mv2;
            return { ok: true, moved: mv2 };
        }
        return { ok: false, reason: 'dir' };
    }

    function heroSupplies(s, h) {
        if (!s || !(h >= 0 && h < 4) || !Array.isArray(s.ws) || !Array.isArray(s.ws[h])) return [];
        return s.ws[h];
    }
    function canCraftSupply(s, h, spId) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        var sp = D.WAR_SUPPLIES && D.WAR_SUPPLIES[spId];
        if (!sp) return { ok: false, reason: 'id' };
        if (!isNodeSupplied(s, s.heroes[h].node)) return { ok: false, reason: 'supply' };
        if (heroSupplies(s, h).length >= (C.SUPPLY_CARRY_MAX || 2)) return { ok: false, reason: 'full' };
        if (s.res.g < sp.gold) return { ok: false, reason: 'gold' };
        if ((s.res[sp.res] || 0) < sp.rCost) return { ok: false, reason: 'res' };
        return { ok: true, sp: sp };
    }
    function craftSupply(s, h, spId) { // 3.9: крафт полевого припаса за ресурсы сферы (0 ОД)
        var chk = canCraftSupply(s, h, spId);
        if (!chk.ok) return chk;
        var sp = chk.sp;
        s.res.g -= sp.gold;
        s.res[sp.res] -= sp.rCost;
        if (!Array.isArray(s.ws)) s.ws = [[], [], [], []];
        s.ws[h].push(spId);
        pushLog(s, '🎒 ' + D.HERO_NAME[SPHERES[h]] + ' получил припас «' + sp.name + '» (−' + sp.gold + ' 💰, −' + sp.rCost + ' ' + D.RES_ICON[sp.res] + ')');
        return { ok: true, sp: sp, list: s.ws[h].slice() };
    }
    function consumeSupply(s, h, spId) {
        if (!s || !(h >= 0 && h < 4) || !Array.isArray(s.ws) || !Array.isArray(s.ws[h])) return false;
        var idx = s.ws[h].indexOf(spId);
        if (idx < 0) return false;
        s.ws[h].splice(idx, 1);
        if (s.ws.every(function(a) { return !a || !a.length; })) delete s.ws;
        return true;
    }

    // ---------- 3.10: Ранения/Шрамы/Ветки, Немезиды/Кризисы, Присяга полка, Помодоро-залп и Кровавые контракты (строго 0 ОД) ----------
    function heroWound(s, h) {
        if (!s || !(h >= 0 && h < 4) || !Array.isArray(s.wn) || !s.wn[h]) return null;
        var meta = D.HERO_WOUNDS && D.HERO_WOUNDS[s.wn[h].id];
        return meta ? Object.assign({}, meta, s.wn[h]) : null;
    }
    function inflictWound(s, h) {
        if (!s || !(h >= 0 && h < 4) || !D.HERO_WOUND_KEYS) return null;
        var rnd = mulberry32(hashStr(s.day + '|' + s.bc + '|' + h + '|wn'));
        var wid = D.HERO_WOUND_KEYS[Math.floor(rnd() * D.HERO_WOUND_KEYS.length)];
        if (!Array.isArray(s.wn)) s.wn = [null, null, null, null];
        s.wn[h] = { id: wid, d: C.WOUND_DAYS || 3, need: C.WOUND_DEEDS || 2 };
        var meta = D.HERO_WOUNDS[wid];
        pushLog(s, meta.icon + ' ' + D.HERO_NAME[SPHERES[h]] + ' получил ранение «' + meta.name + '» (' + meta.desc + ')');
        return meta;
    }
    function onWoundDeed(s, h) {
        if (!s || !Array.isArray(s.wn) || !s.wn[h]) return null;
        s.wn[h].need = Math.max(0, (s.wn[h].need || 1) - 1);
        if (s.wn[h].need <= 0) {
            var meta = D.HERO_WOUNDS[s.wn[h].id];
            s.wn[h] = null;
            if (s.wn.every(function(x) { return !x; })) delete s.wn;
            pushLog(s, '💚 Реальные дела исцелили ранение «' + (meta ? meta.name : '') + '» у ' + D.HERO_NAME[SPHERES[h]] + '!');
            return meta;
        }
        return null;
    }
    function tickWounds(s) {
        if (!s || !Array.isArray(s.wn)) return;
        for (var h = 0; h < 4; h++) {
            if (!s.wn[h]) continue;
            s.wn[h].d = Math.max(0, (s.wn[h].d || 1) - 1);
            if (s.wn[h].d <= 0) s.wn[h] = null;
        }
        if (s.wn.every(function(x) { return !x; })) delete s.wn;
    }
    function healWound(s, h) { // 0 ОД: лекарь в своём городе за 40 💰
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (!heroWound(s, h)) return { ok: false, reason: 'none' };
        if (townAt(s, h) < 0) return { ok: false, reason: 'town' };
        var cost = C.WOUND_HEAL_GOLD || 40;
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        s.wn[h] = null;
        if (s.wn.every(function(x) { return !x; })) delete s.wn;
        pushLog(s, '💚 Лекарь в городе исцелил ранение «' + D.HERO_NAME[SPHERES[h]] + '» (−' + cost + ' 💰)');
        return { ok: true, cost: cost };
    }
    function heroScar(s, h) { return (s && Array.isArray(s.sc2) && s.sc2[h] && D.HERO_SCARS && D.HERO_SCARS[s.sc2[h]]) ? s.sc2[h] : null; }
    function awardScar(s, h) {
        if (!s || !(h >= 0 && h < 4) || heroScar(s, h)) return null;
        var sid = (h === 0 || h === 2) ? 'bane' : 'fearless';
        if (!Array.isArray(s.sc2)) s.sc2 = [null, null, null, null];
        s.sc2[h] = sid;
        var meta = D.HERO_SCARS[sid];
        pushLog(s, meta.icon + ' ' + D.HERO_NAME[SPHERES[h]] + ' обрёл «' + meta.name + '» (' + meta.desc + ')');
        return meta;
    }
    function heroSpec(s, h) { return (s && Array.isArray(s.sp) && (s.sp[h] === 'a' || s.sp[h] === 'b')) ? s.sp[h] : null; }
    function chooseSpec(s, h, branch) { // 0 ОД: выбор 1 из 2 веток при sk >= 1
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (branch !== 'a' && branch !== 'b') return { ok: false, reason: 'branch' };
        if (!(s.heroes[h].sk >= 1)) return { ok: false, reason: 'skill' };
        if (heroSpec(s, h)) return { ok: false, reason: 'chosen' };
        if (!Array.isArray(s.sp)) s.sp = [null, null, null, null];
        s.sp[h] = branch;
        var meta = D.HERO_SPECS && D.HERO_SPECS[SPHERES[h]] && D.HERO_SPECS[SPHERES[h]][branch];
        pushLog(s, '🎓 ' + D.HERO_NAME[SPHERES[h]] + ' выбрал путь «' + (meta ? meta.name : branch) + '» (' + (meta ? meta.desc : '') + ')');
        return { ok: true, spec: meta };
    }

    // Немезиды (Капитаны Пороков) и Кризис середины кампании
    function nemesisAt(s, nodeId) {
        if (!s || !s.nem || !s.nem[String(nodeId)]) return null;
        var n = s.nem[String(nodeId)], mut = D.NEMESIS_MUTATORS && D.NEMESIS_MUTATORS[n.mut];
        return mut ? Object.assign({ node: nodeId, name: (D.NEMESIS_NAMES && D.NEMESIS_NAMES[n.f]) || 'Капитан Порока', mutMeta: mut }, n) : null;
    }
    function nemesisExposed(s, nodeId) {
        var nem = nemesisAt(s, nodeId);
        return !!(nem && s.stk[nem.f] >= (C.NEMESIS_STREAK_EXPOSE || 3));
    }
    function hasNemesisForFac(s, f) {
        if (!s || !s.nem) return false;
        return Object.keys(s.nem).some(function(k) { return s.nem[k] && s.nem[k].f === f; });
    }
    function clearNemesisForFac(s, f) {
        if (!s || !s.nem) return;
        Object.keys(s.nem).forEach(function(k) { if (s.nem[k] && s.nem[k].f === f) delete s.nem[k]; });
        if (!Object.keys(s.nem).length) delete s.nem;
    }
    function spawnOrRankNemesis(s, f, nodeId) {
        if (!s || !(f >= 0 && f < 4) || !(nodeId >= 0 && nodeId < N) || nodeId === LAIR) return null;
        if (!s.nem) s.nem = {};
        var key = String(nodeId);
        if (s.nem[key]) {
            var cur = s.nem[key];
            if (cur.lvl < 3) {
                cur.lvl++;
                cur.gold = Math.min(150, cur.gold + 25);
                s.gar[nodeId] = Math.min(Math.round((NODES[nodeId].gar || C.FAC_NODE_GAR) * 2), (s.gar[nodeId] || C.FAC_NODE_GAR) + 15);
            }
            pushLog(s, '☠ Немезида возвысилась на «' + NODES[nodeId].name + '» (ур. ' + cur.lvl + ', награда ' + cur.gold + ' 💰)');
            return { ranked: true, lvl: cur.lvl, gold: cur.gold };
        }
        if (Object.keys(s.nem).length >= 4) return null;
        var rnd = mulberry32(hashStr((s.mp || 1) + '|' + s.day + '|' + nodeId + '|' + s.bc + '|nem'));
        var mut = D.NEMESIS_MUT_KEYS[Math.floor(rnd() * D.NEMESIS_MUT_KEYS.length)];
        s.nem[key] = { f: f, mut: mut, lvl: 1, gold: 35 };
        pushLog(s, '☠ ' + D.NEMESIS_NAMES[f] + ' занял «' + NODES[nodeId].name + '» (' + D.NEMESIS_MUTATORS[mut].name + ', награда 35 💰)');
        return { ranked: false, lvl: 1, mut: mut, gold: 35 };
    }
    function activeCrisis(s) { return (s && s.crs && s.crs.left > 0 && D.CRISES && D.CRISES[s.crs.id]) ? s.crs.id : null; }
    function tickCrisis(s) {
        if (!s || s.done) return;
        if (s.crs) {
            s.crs.left--;
            if (s.crs.left <= 0) {
                var old = D.CRISES && D.CRISES[s.crs.id];
                delete s.crs;
                pushLog(s, '🌅 Кризис «' + (old ? old.name : '') + '» миновал!');
            }
            return;
        }
        if (!s.crsd && s.wk === (C.CRISIS_WEEK || 6) && D.CRISIS_KEYS && D.CRISIS_KEYS.length) {
            var rnd = mulberry32(hashStr((s.mp || 1) + '|' + s.wk + '|' + s.day + '|crs'));
            var cid = D.CRISIS_KEYS[Math.floor(rnd() * D.CRISIS_KEYS.length)];
            s.crs = { id: cid, left: 2 };
            s.crsd = 1;
            var meta = D.CRISES[cid];
            pushLog(s, meta.icon + ' Кризис карты — «' + meta.name + '» (2 нед.): ' + meta.desc);
        }
    }

    // Присяга ветеранского полка к реальной карточке (0 ОД)
    function regimentOath(s) { return (s && s.po && s.po.cid > 0) ? s.po : null; }
    function swearRegimentOath(s, h, tier, cardId, cardName) {
        if (!s || s.done || !(h >= 0 && h < 4) || !D.UNITS[tier]) return { ok: false, reason: 'arg' };
        var cid = Math.floor(Number(cardId));
        if (!(cid > 0)) return { ok: false, reason: 'card' };
        if (!((s.heroes[h].army[tier] || 0) > 0)) return { ok: false, reason: 'empty' };
        if (unitVet(s, h, tier).rank < 1) return { ok: false, reason: 'vet' };
        s.po = { h: h, tier: tier, cid: cid, cname: String(cardName || 'Дело').slice(0, 42), miss: 0 };
        pushLog(s, '⚔ Присяга полка: ' + D.UNITS[tier].name + ' (' + D.HERO_NAME[SPHERES[h]] + ') присягнул делу «' + s.po.cname + '» (+10% силы, −50% жалования)');
        return { ok: true, oath: s.po };
    }
    function clearRegimentOath(s) {
        if (!s || !s.po) return { ok: false, reason: 'none' };
        delete s.po;
        return { ok: true };
    }
    function onOathCardDone(s, cardId) {
        var po = regimentOath(s);
        if (!po || po.cid !== cardId) return null;
        po.miss = 0;
        var xpAdded = 0;
        if (po.okDay !== s.day && (s.heroes[po.h].army[po.tier] || 0) > 0) {
            po.okDay = s.day;
            setUnitXp(s, po.h, po.tier, unitXp(s, po.h, po.tier) + 1);
            xpAdded = 1;
        }
        return { tier: po.tier, name: D.UNITS[po.tier].name, xpAdded: xpAdded };
    }
    function onOathCardMiss(s, cardId) {
        var po = regimentOath(s);
        if (!po || po.cid !== cardId) return null;
        po.miss = Math.min(3, (po.miss || 0) + 1);
        var uName = D.UNITS[po.tier].name, deserted = false;
        if (po.miss >= 2) {
            var curXp = unitXp(s, po.h, po.tier);
            setUnitXp(s, po.h, po.tier, Math.max(0, curXp - 4));
            var cnt = s.heroes[po.h].army[po.tier] || 0;
            if (cnt > 1 || (cnt === 1 && po.tier !== 't1' && po.tier !== 't2')) {
                s.heroes[po.h].army[po.tier] = cnt - 1;
                deserted = true;
                if (s.heroes[po.h].army[po.tier] <= 0) { setUnitXp(s, po.h, po.tier, 0); delete s.po; }
            }
            pushLog(s, '💔 Нарушена присяга «' + po.cname + '»: полк ' + uName + ' потерял опыт' + (deserted ? ' и −1 боец дезертировал!' : '!'));
        } else {
            pushLog(s, '⚠ Срыв дела «' + po.cname + '»: присяжный полк ' + uName + ' пал духом (−20 морали до выполнения дела)');
        }
        return { miss: po.miss, deserted: deserted };
    }

    // Штабной Помодоро («Пристрелочный залп», 0 ОД) и Кровавые контракты (1/нед, 0 ОД)
    function pomodoroBarrages(s) { return (s && s.pb > 0) ? s.pb : 0; }
    function usePomodoroBarrage(s, nodeId) {
        if (!s || s.done || !(nodeId >= 0 && nodeId < N)) return { ok: false, reason: 'arg' };
        if (!(s.pb > 0)) return { ok: false, reason: 'empty' };
        if (!isHostile(s, nodeId)) return { ok: false, reason: 'peace' };
        var sg = siegeAt(s, nodeId);
        s.pb--;
        if (s.pb <= 0) delete s.pb;
        var orig = NODES[nodeId].type === 'town' ? C.FAC_TOWN_GAR : NODES[nodeId].gar;
        var floor = Math.round(orig * C.WEAKEN_GAR_FLOOR), was = s.gar[nodeId];
        if (sg) {
            sg.d = Math.min(14, (sg.d || 0) + 1);
            if (sg.d >= C.SIEGE_RAM_DAYS) sg.ram = 1;
            var nowS = Math.max(floor, Math.round(was * (1 - C.SIEGE_DAILY_WEAK)));
            s.gar[nodeId] = nowS;
            pushLog(s, '🎯 Пристрелочный залп по осаде «' + NODES[nodeId].name + '»: +1 день осады (проект готов), гарнизон −' + (was - nowS));
            return { ok: true, mode: 'siege', drop: was - nowS, ram: !!sg.ram };
        }
        var nowN = Math.max(floor, Math.round(was * (1 - (C.POMO_BARRAGE_PCT || 0.10))));
        s.gar[nodeId] = nowN;
        pushLog(s, '🎯 Пристрелочный залп по «' + NODES[nodeId].name + '»: гарнизон −' + (was - nowN) + ' (осталось ' + nowN + ')');
        return { ok: true, mode: 'barrage', drop: was - nowN, now: nowN };
    }
    function bloodContract(s) { return (s && s.kcon && !s.kcon.fin) ? s.kcon : null; }
    function signBloodContract(s, f) {
        if (!s || s.done || !(f >= 0 && f < 4)) return { ok: false, reason: 'arg' };
        if (s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (s.kcon && s.kcon.wk === s.wk) return { ok: false, reason: 'used' };
        s.kcon = { f: f, done: 0, wk: s.wk };
        pushLog(s, '🩸 Кровавый контракт против «' + FAC[f].name + '»: ' + (C.BLOOD_CONTRACT_DAYS || 3) + ' дня без срывов сферы → оплот −25% и +' + (C.BLOOD_CONTRACT_GOLD || 45) + ' 💰');
        return { ok: true, contract: s.kcon };
    }
    function tickBloodContract(s, shadows, protectedDay) {
        if (!s || s.done || !s.kcon || s.kcon.fin) return;
        var kc = s.kcon, f = kc.f;
        if (s.fac[f].dead) { kc.fin = 1; return; }
        if (protectedDay) return;
        if ((shadows[f] || 0) > 0) {
            kc.fin = 1;
            var penSh = C.BLOOD_CONTRACT_PEN_SHADOW || 2, penG = C.BLOOD_CONTRACT_PEN_GOLD || 30;
            s.fac[f].sh[s.fac[f].sh.length - 1] += penSh;
            var lostG = spendGold(s, penG);
            pushLog(s, '💔 Кровавый контракт против «' + FAC[f].name + '» сорван: +' + penSh + ' тени, −' + lostG + ' 💰!');
            return;
        }
        if (s.apDay[f] > 0) {
            kc.done++;
            if (kc.done >= (C.BLOOD_CONTRACT_DAYS || 3)) {
                kc.fin = 1;
                var bId = FAC[f].bastion, fl = Math.round(NODES[bId].gar * C.WEAKEN_GAR_FLOOR), was = s.gar[bId];
                var now = Math.max(fl, Math.round(was * (1 - (C.BLOOD_CONTRACT_DROP || 0.25))));
                s.gar[bId] = now;
                var sg = siegeAt(s, bId); if (sg) sg.ram = 1;
                var rewardG = C.BLOOD_CONTRACT_GOLD || 45;
                s.res.g += rewardG;
                pushLog(s, '🩸 Кровавый контракт выполнен! Оплот «' + FAC[f].name + '» −' + (was - now) + ' и +' + rewardG + ' 💰!');
            }
        }
    }

    // ---------- 3.13 Пиллар 1: «Зеркало Порока» — враг учится на твоих реальных слабых днях и домино-срывах (строго 0 ОД) ----------
    function weekdayOf(dayKey) {
        if (!DAY_RE.test(String(dayKey || ''))) return 0;
        return new Date(Date.parse(String(dayKey) + 'T00:00:00Z')).getUTCDay();
    }
    function weakestWeekdayOf(s, f) {
        if (!s || !Array.isArray(s.mw) || !Array.isArray(s.mw[f])) return null;
        var minV = C.MIRROR_WEAK_MIN || 2, bestWd = -1, bestV = 0;
        for (var wd = 0; wd < 7; wd++) {
            var v = Number(s.mw[f][wd]) || 0;
            if (v >= minV && v > bestV) { bestV = v; bestWd = wd; }
        }
        return bestWd >= 0 ? { wd: bestWd, val: bestV } : null;
    }
    function activeMirror(s) {
        if (!s) return { amb: null, dom: null, mww: 0 };
        return { amb: s.amb || null, dom: s.dom || null, mww: s.mww || 0 };
    }
    function recordMirrorDayEnd(s, nextDay, shadows, protectedDay) {
        if (!s || s.done) return;
        var wdn = D.WD_NAMES || ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
        // 1. Разбор вчерашней Засады Порока / Охоты на домино (если игрок снова сорвался — наказание)
        if (!protectedDay) {
            if (s.amb && !s.amb.brk && (shadows[s.amb.f] || 0) > 0 && !s.fac[s.amb.f].dead) {
                var extraA = Math.round(shadows[s.amb.f] * ((C.MIRROR_AMBUSH_PEN || 1.5) - 1) * 10) / 10;
                if (extraA > 0) {
                    s.fac[s.amb.f].sh[s.fac[s.amb.f].sh.length - 1] += extraA;
                    pushLog(s, '🪞 Засада «' + FAC[s.amb.f].name + '» сработала в слабый день (' + wdn[s.amb.wd] + '): +' + extraA + ' тени!');
                }
            } else if (s.dom && !s.dom.ok && (shadows[s.dom.f] || 0) > 0 && !s.fac[s.dom.f].dead) {
                s.fac[s.dom.f].sh[s.fac[s.dom.f].sh.length - 1] += 0.5;
                pushLog(s, '🩸 Домино-срыв на «' + FAC[s.dom.f].name + '»: +0.5 тени!');
            }
            // 2. Учёт реальных срывов по дням недели в ленивую матрицу s.mw[4][7]
            var curWd = weekdayOf(s.day), anySlip = false;
            for (var f = 0; f < 4; f++) if ((shadows[f] || 0) > 0) anySlip = true;
            if (anySlip) {
                if (!Array.isArray(s.mw) || s.mw.length !== 4) s.mw = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
                for (var fi = 0; fi < 4; fi++) {
                    if ((shadows[fi] || 0) > 0) s.mw[fi][curWd] = Math.min(99, Math.round((s.mw[fi][curWd] + shadows[fi]) * 10) / 10);
                }
            }
        }
        delete s.amb; delete s.dom;
        // 3. Планируем Засаду Порока на завтра (если завтра — слабый день недели живой фракции) или Охоту на домино
        var nextWd = weekdayOf(nextDay), bestF = -1, bestVal = 0;
        for (var cf = 0; cf < 4; cf++) {
            if (s.fac[cf].dead) continue;
            var wkInfo = weakestWeekdayOf(s, cf);
            if (wkInfo && wkInfo.wd === nextWd && wkInfo.val > bestVal) { bestVal = wkInfo.val; bestF = cf; }
        }
        if (bestF >= 0) {
            s.amb = { f: bestF, wd: nextWd, brk: 0 };
            pushLog(s, '🪞 Засада «' + FAC[bestF].name + '» (' + wdn[nextWd] + ' — твой слабый день): закрой дело сферы ради контрзасады!');
        } else if (!protectedDay) {
            var slipF = -1;
            for (var sf = 0; sf < 4; sf++) if ((shadows[sf] || 0) >= 1) { slipF = sf; break; }
            if (slipF >= 0) {
                for (var step = 1; step <= 4; step++) {
                    var cand = (slipF + step) % 4;
                    if (!s.fac[cand].dead) { s.dom = { f: cand, ok: 0 }; break; }
                }
            }
        }
    }
    function onMirrorDeed(s, h) {
        if (!s || s.done || !(h >= 0 && h < 4)) return null;
        var wdn = D.WD_NAMES || ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
        if (s.amb && !s.amb.brk && s.amb.f === h) {
            s.amb.brk = 1;
            var shCut = reduceShadow(s, h, C.MIRROR_AMBUSH_SHADOW || 2);
            var gAdd = C.MIRROR_AMBUSH_GOLD || 35, xpAdd = C.MIRROR_AMBUSH_XP || 2;
            s.res.g += gAdd;
            grantUnitXp(s, h, xpAdd);
            s.mww = (s.mww || 0) | (1 << s.amb.wd);
            pushLog(s, '🪞 Слом Проклятия (' + wdn[s.amb.wd] + ')! Контрзасада по «' + FAC[h].name + '»: −' + (shCut || C.MIRROR_AMBUSH_SHADOW) + ' тени, +' + gAdd + ' 💰, +' + xpAdd + ' XP!');
            return { kind: 'ambush', wd: s.amb.wd, gold: gAdd, shadow: shCut };
        }
        if (s.dom && !s.dom.ok && s.dom.f === h) {
            s.dom.ok = 1;
            var dCut = reduceShadow(s, h, C.MIRROR_DOMINO_SHADOW || 1);
            var dGold = C.MIRROR_DOMINO_GOLD || 15;
            s.res.g += dGold;
            pushLog(s, '🛡 Охота на домино сорвана («' + FAC[h].name + '»): −' + (dCut || 1) + ' тень, +' + dGold + ' 💰!');
            return { kind: 'domino', gold: dGold, shadow: dCut };
        }
        return null;
    }

    // ---------- 3.13 Пиллар 2: «Живая Осада в реальном времени» (Focus Siege, 25 мин → прорыв узла, бегство → тень, 0 ОД) ----------
    function focusSiege(s) { return (s && s.fs && typeof s.fs === 'object') ? s.fs : null; }
    function startFocusSiege(s, h, nodeId, cardInfo, nowMs, durSecs) {
        if (!s || s.done || !(h >= 0 && h < 4) || !(nodeId >= 0 && nodeId < N)) return { ok: false, reason: 'arg' };
        if (!isHostile(s, nodeId)) return { ok: false, reason: 'peace' };
        if (s.fs) return { ok: false, reason: 'active' };
        var dur = Math.max(60, Math.min(7200, Math.round(Number(durSecs) || C.FOCUS_SIEGE_SECS || 1500)));
        var now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
        s.fs = {
            n: nodeId, h: h,
            cid: (cardInfo && cardInfo.id > 0) ? Math.floor(cardInfo.id) : 0,
            cname: String((cardInfo && cardInfo.name) || NODES[nodeId].name).slice(0, 28),
            end: Math.round(now + dur * 1000), dur: dur, brk: 0
        };
        pushLog(s, '🔥 Живая Фокус-осада «' + NODES[nodeId].name + '» (' + Math.round(dur / 60) + ' мин)!');
        return { ok: true, siege: s.fs };
    }
    function tickFocusSiege(s, nowMs) {
        var fs = focusSiege(s);
        if (!fs) return { active: false };
        if (!isHostile(s, fs.n) || s.done) { delete s.fs; return { active: false }; }
        var now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
        var leftMs = Math.max(0, fs.end - now);
        var pct = Math.max(0, Math.min(1, 1 - leftMs / (fs.dur * 1000)));
        var milestone = 0;
        if (pct >= 0.20 && fs.brk < 1) {
            fs.brk = 1; milestone = 1;
            if (!Array.isArray(s.sc)) s.sc = [];
            if (s.sc.indexOf(fs.n) < 0) { s.sc.push(fs.n); s.sc.sort(function(a, b) { return a - b; }); }
            if (s.seen.charAt(fs.n) !== '1') s.seen = strSet(s.seen, fs.n, '1');
        }
        if (pct >= 0.60 && fs.brk < 2) {
            fs.brk = 2; milestone = 2;
            var orig2 = NODES[fs.n].type === 'town' ? C.FAC_TOWN_GAR : NODES[fs.n].gar;
            var fl2 = Math.round(orig2 * C.WEAKEN_GAR_FLOOR);
            s.gar[fs.n] = Math.max(fl2, Math.round(s.gar[fs.n] * 0.92));
        }
        if (leftMs <= 0) {
            var comp = completeFocusSiege(s);
            return Object.assign({ active: false, done: true, pct: 1, leftSecs: 0, milestone: 3 }, comp);
        }
        return { active: true, done: false, pct: pct, leftSecs: Math.ceil(leftMs / 1000), brk: fs.brk, milestone: milestone, siege: fs };
    }
    function completeFocusSiege(s) {
        var fs = focusSiege(s);
        if (!fs) return { ok: false, reason: 'none' };
        var id = fs.n, h = fs.h;
        delete s.fs;
        var orig = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
        var fl = Math.round(orig * C.WEAKEN_GAR_FLOOR), was = s.gar[id];
        var remDrop = fs.brk >= 2 ? 0.13 : (C.FOCUS_SIEGE_DROP || 0.20);
        var nowG = Math.max(fl, Math.round(was * (1 - remDrop)));
        if (isHostile(s, id)) {
            s.gar[id] = nowG;
            s.fsb = id; // «Боевой прорыв»: следующий бой Total War на узле стартует с +15 духа и проломленными стенами!
        }
        var rk = D.RES_KEY[SPHERES[h]];
        s.res[rk] = (s.res[rk] || 0) + 1;
        addXp(s, h, 2);
        var pbMax = C.POMO_BARRAGE_MAX || 2;
        if ((s.pb || 0) < pbMax) s.pb = (s.pb || 0) + 1;
        pushLog(s, '⚡ Прорыв Фокус-осады на «' + NODES[id].name + '»: гарнизон −' + Math.max(0, was - nowG) + ', стены пробиты, +15 духа в штурме!');
        return { ok: true, node: id, hero: h, drop: Math.max(0, was - nowG), resKey: rk, breach: true };
    }
    function abortFocusSiege(s) {
        var fs = focusSiege(s);
        if (!fs) return { ok: false, reason: 'none' };
        var id = fs.n, h = fs.h, pf = facOf(s.own.charAt(id));
        var tgtF = (pf >= 0 && !s.fac[pf].dead) ? pf : h;
        delete s.fs;
        var pen = C.FOCUS_SIEGE_ABORT_SH || 0.5;
        if (!s.fac[tgtF].dead) s.fac[tgtF].sh[s.fac[tgtF].sh.length - 1] += pen;
        pushLog(s, '💢 Бегство с Фокус-осады «' + NODES[id].name + '»: полк дрогнул, +' + pen + ' тени «' + FAC[tgtF].name + '»!');
        return { ok: true, node: id, faction: tgtF, shadow: pen };
    }

    // ---------- 3.13 Пиллар 3: «Призрак Прошлого Себя» (Mirror Rival с Карты 2+: гонка темпа + 3-фланговая Дуэль Чести, 0 ОД) ----------
    function buildGhostSnapshot(s, pillarName) {
        var bestH = 0, bestP = -1;
        for (var i = 0; i < 4; i++) { var p = armyPower(s, i); if (p > bestP) { bestP = p; bestH = i; } }
        var rawArmy = (s.heroes[bestH] && s.heroes[bestH].army) || {};
        var tiers = D.UNIT_KEYS.filter(function(k) { return (rawArmy[k] || 0) > 0; })
            .sort(function(a, b) { return (rawArmy[b] * D.UNITS[b].power) - (rawArmy[a] * D.UNITS[a].power); })
            .slice(0, 4);
        var army = {};
        tiers.forEach(function(k) { army[k] = rawArmy[k]; });
        if (!Object.keys(army).length) army.t1 = 10;
        var lw = Array.isArray(s.lw) ? s.lw.slice(0, C.SEASON_WEEKS) : [];
        if (s.done && (!lw.length || lw[lw.length - 1] < 5)) lw.push(5);
        return {
            mp: s.mp || 1, wk: Math.max(1, Math.min(C.SEASON_WEEKS, (s.wk || 0) + 1)),
            h: bestH, army: army, pow: Math.max(60, Math.round(bestP)),
            lw: lw, pillar: String(pillarName || '').slice(0, 24), beaten: 0
        };
    }
    function ghostPace(s) {
        if (!s || !s.gh || (s.mp || 1) < 2) return null;
        var cur = 5 - lairsLeft(s), lw = Array.isArray(s.gh.lw) ? s.gh.lw : [];
        var idx = Math.min(Math.max(0, s.wk || 0), Math.max(0, lw.length - 1));
        var gVal = lw.length ? lw[idx] : Math.min(5, Math.floor(((s.wk || 0) + 1) * 5 / Math.max(1, s.gh.wk || 12)));
        return { cur: cur, ghost: gVal, diff: cur - gVal, mp: s.gh.mp, wk: s.gh.wk, pow: s.gh.pow, h: s.gh.h, pillar: s.gh.pillar || '', beaten: !!s.gh.beaten };
    }
    function resolveGhostDuel(s, h, manualOut) { // Дуэль Чести с Призраком (0 ОД, 0 гибели полков, престиж +40 💰 +3 XP при победе)
        if (!s || s.done || !s.gh || s.gh.beaten || !(h >= 0 && h < 4)) return { ok: false, reason: 'none' };
        var win = !!(manualOut && manualOut.win);
        if (win) {
            s.gh.beaten = 1;
            s.ghw = Math.min(999, (s.ghw || 0) + 1);
            var gRew = C.GHOST_DUEL_GOLD || 40, xpRew = C.GHOST_DUEL_XP || 3;
            s.res.g += gRew;
            grantUnitXp(s, h, xpRew);
            pushLog(s, '👑 Призрак Прошлого Себя (Карта ' + s.gh.mp + ') повержен! +' + gRew + ' 💰, +' + xpRew + ' XP полкам!');
            return { ok: true, win: true, loot: { g: gRew }, effects: ['👑 Титул «Превзошёл Себя» · +' + xpRew + ' XP полкам'] };
        }
        pushLog(s, '👤 Призрак Прошлого Себя выстоял — вернись в Дуэль Чести, когда армия окрепнет!');
        return { ok: true, win: false, loot: { g: 0 }, effects: [] };
    }

    return {
        mulberry32: mulberry32, hashStr: hashStr, stateHash: stateHash,
        newState: newState, legacyFromV14: legacyFromV14, carryLegacy: carryLegacy, newMap: newMap, seasonOver: seasonOver, lairsLeft: lairsLeft, allLairsFallen: allLairsFallen, cycMult: cycMult,
        activePact: activePact, activeBiome: activeBiome, biomeMeta: biomeMeta, payReforge: payReforge, bastionTraitActive: bastionTraitActive, choosePact: choosePact, nodeCost: nodeCost, planFxDef: planFxDef,
        obeliskAt: obeliskAt, obeliskLeft: obeliskLeft, obeliskActivate: obeliskActivate, obeliskClaim: obeliskClaim, pushLog: pushLog, markSeen: markSeen,
        hall: hall, townHall: townHall, townIncome: townIncome, townOwned: townOwned, townsOwned: townsOwned, townBuiltToday: townBuiltToday, townFullyBuilt: townFullyBuilt, recommendBuild: recommendBuild,
        calcRelicBonuses: calcRelicBonuses, setRelics: setRelics, getRelics: getRelics, assaultOutcome: assaultOutcome,
        facSum: facSum, facMult: facMult, lairMult: lairMult, facPower: facPower, playerShare: playerShare, facOf: facOf, facCode: facCode, streakWeak: streakWeak, weakenLairOnRankUp: weakenLairOnRankUp, applyCombo: applyCombo, applyGoalComplete: applyGoalComplete, applyBloodOathComplete: applyBloodOathComplete, applyDailyQuestReward: applyDailyQuestReward, applyPomodoro: applyPomodoro,
        shadowSum: shadowSum, shadowMult: shadowMult, armyPower: armyPower, nodeDefense: nodeDefense, isHostile: isHostile, nodeSphere: nodeSphere, townGar: townGar, freedLeft: freedLeft,
        rankBonus: rankBonus, deedAp: deedAp, applyDeed: applyDeed, addDeedGold: addDeedGold, deedGoldLeft: deedGoldLeft, spendGold: spendGold, bossKeyUse: bossKeyUse,
        shortestPath: shortestPath, route: route, travel: travel,
        tacticPower: tacticPower, skillBonus: skillBonus, offerTactics: offerTactics, nodeStance: nodeStance, battleParams: battleParams, forecast: forecast, engage: engage, engageManual: engageManual,
        heroStance: heroStance, setHeroStance: setHeroStance, adjEnemyFac: adjEnemyFac,
        canSiege: canSiege, siegeAt: siegeAt, startSiege: startSiege, cancelSiege: cancelSiege,
        edictUnlocked: edictUnlocked, regionEdict: regionEdict, setEdict: setEdict,
        diploState: diploState, diploCost: diploCost, diploSabotage: diploSabotage, diploProvoke: diploProvoke,
        upgradeLvl: upgradeLvl, upgradeCost: upgradeCost, buyUpgrade: buyUpgrade, upgradesSummary: upgradesSummary,
        unitXp: unitXp, unitVet: unitVet, grantUnitXp: grantUnitXp, drillCost: drillCost, drilledToday: drilledToday, drillArmy: drillArmy,
        currentSeason: currentSeason, heroTraits: heroTraits, hasTrait: hasTrait, awardTrait: awardTrait, bestHeroTitle: bestHeroTitle,
        isScouted: isScouted, scoutNode: scoutNode,
        tradeConnected: tradeConnected, tradeRouteOpen: tradeRouteOpen, openTradeRoute: openTradeRoute, tradeIncome: tradeIncome,
        mercAt: mercAt, spawnMercs: spawnMercs, hireMerc: hireMerc,
        alliedReinforcement: alliedReinforcement, alliedReinforcements: alliedReinforcements, heroMotivated: heroMotivated,
        canDefendPlan: canDefendPlan, defendTargetOf: defendTargetOf, defendHeroFor: defendHeroFor, isWallDefenseTarget: isWallDefenseTarget, engageDefense: engageDefense,
        heroUpkeep: heroUpkeep, garrisonUpkeep: garrisonUpkeep, armyUpkeep: armyUpkeep,
        isNodeSupplied: isNodeSupplied, heroSupply: heroSupply, setHeroSupply: setHeroSupply, resupplyHero: resupplyHero,
        townGarrison: townGarrison, townGarrisonPower: townGarrisonPower, transferGarrison: transferGarrison,
        heroSupplies: heroSupplies, canCraftSupply: canCraftSupply, craftSupply: craftSupply, consumeSupply: consumeSupply,
        heroWound: heroWound, inflictWound: inflictWound, healWound: healWound, heroScar: heroScar, awardScar: awardScar, heroSpec: heroSpec, chooseSpec: chooseSpec,
        nemesisAt: nemesisAt, nemesisExposed: nemesisExposed, spawnOrRankNemesis: spawnOrRankNemesis, activeCrisis: activeCrisis,
        regimentOath: regimentOath, swearRegimentOath: swearRegimentOath, clearRegimentOath: clearRegimentOath, onOathCardDone: onOathCardDone, onOathCardMiss: onOathCardMiss,
        pomodoroBarrages: pomodoroBarrages, usePomodoroBarrage: usePomodoroBarrage, bloodContract: bloodContract, signBloodContract: signBloodContract,
        weekdayOf: weekdayOf, weakestWeekdayOf: weakestWeekdayOf, activeMirror: activeMirror,
        focusSiege: focusSiege, startFocusSiege: startFocusSiege, tickFocusSiege: tickFocusSiege, completeFocusSiege: completeFocusSiege, abortFocusSiege: abortFocusSiege,
        buildGhostSnapshot: buildGhostSnapshot, ghostPace: ghostPace, resolveGhostDuel: resolveGhostDuel,
        townAt: townAt, hire: hire, hireAll: hireAll, hireGold: hireGold, resNeed: resNeed, townHallCost: townHallCost, buildTownHall: buildTownHall, dwellingCost: dwellingCost, dwellingPrereq: dwellingPrereq, buildDwelling: buildDwelling, buildDwellingAt: buildDwellingAt, hallCost: hallCost, buyHall: buyHall, buyHallAt: buyHallAt,
        transfer: transfer, transferAll: transferAll,
        dayEnd: dayEnd, weekEnd: weekEnd, lazaretStart: lazaretStart, lazaretEnd: lazaretEnd, declareTruce: declareTruce, revokeTruce: revokeTruce,
        declareRest: declareRest, cancelRest: cancelRest, isRestDay: isRestDay, restLeft: restLeft, weekKey: weekKey,
        endTurn: endTurn, turnEnded: turnEnded,
        choosePlan: choosePlan, planWeek: planWeek, ensurePlans: ensurePlans, planBlock: planBlock, planForecast: planForecast, planForecasts: planForecasts, planThreshold: planThreshold, powerAt: powerAt, weekShadows: weekShadows, fortifyNode: fortifyNode, retreatNode: retreatNode, mondayRitual: mondayRitual,
        offerOrders: offerOrders, chooseOrder: chooseOrder, parseOrder: parseOrder, raidActive: raidActive,
        eventAt: eventAt, spawnEvents: spawnEvents, resolveEvent: resolveEvent,
        PLAN: { ATK: PL_ATK, TAKE: PL_TAKE, FORT: PL_FORT, HOLD: PL_HOLD },
        ADJ: ADJ
    };
});
