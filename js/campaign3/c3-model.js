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
    function hashStr(s) {
        var h = 0x811c9dc5;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return h >>> 0;
    }
    function stateHash(state) { return hashStr(JSON.stringify(state)).toString(16); }

    // ---------- состояние ----------
    function strSet(str, i, ch) { return str.slice(0, i) + ch + str.slice(i + 1); }
    function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
    function facCode(f) { return String(2 + f); }
    function facOf(ch) { var n = ch.charCodeAt(0) - 50; return (n >= 0 && n <= 3) ? n : -1; }
    function num(v) { v = Number(v); return isFinite(v) && v > 0 ? v : 0; }
    function legacyFromV14(src) {
        var L = D.LEGACY; src = src || {};
        var stats = src.stats || {}, units = src.units || {};
        var gold = Math.min(L.GOLD_MAX, L.GOLD_SEASON * Math.max(0, Math.floor(num(src.seasonNum)) - 1) + L.GOLD_THRONE * Math.floor(num(src.throne)) + L.GOLD_ASC * Math.floor(num(src.ascension)));
        var halls = Math.min(L.HALL_MAX, Math.floor(num(src.captured) / L.CAPTURED_PER_HALL)), hall = [0, 1, 2, 3].map(function(i) { return i < halls ? 1 : 0; });
        var skills = Math.min(4, Math.ceil(Math.floor(num(src.bosses)) / L.BOSSES_PER_SKILL)), sk = [0, 1, 2, 3].map(function(i) { return i < skills ? 1 : 0; });
        var power = 0; Object.keys(D.LEGACY_POWER).forEach(function(k) { power += Math.floor(num(units[k])) * D.LEGACY_POWER[k]; });
        var army = Math.floor(Math.min(L.ARMY_POWER_MAX, Math.floor(power * L.ARMY_SHARE)) / 2 / 4);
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
            pend: { s: zeros(4), h: zeros(4), o: zeros(4) },
            res: { g: C.START_GOLD, st: 0, kn: 0, wl: 0, in: 0 },
            heroes: SPHERES.map(function(sp, i) { return { node: D.TOWNS[i], lvl: 1, xp: 0, sk: 0, army: { t1: C.START_ARMY.t1, t3: C.START_ARMY.t3, t5: C.START_ARMY.t5 } }; }),
            own: own, seen: '0'.repeat(N), gar: gar,
            towns: SPHERES.map(function() { return { pool: { t1: C.START_POOL.t1, t3: C.START_POOL.t3, t5: C.START_POOL.t5 }, dw: { t3: 0, t5: 0 }, hall: 0, gar: C.TOWN_GAR }; }),
            fac: FAC.map(function() { return { sh: zeros(7), dead: 0, truce: 0, lost: [] }; }),
            sg: zeros(4), lz: { on: 0, left: C.LAZARET_DAYS },
            log: [], done: false
        };
        if (mp >= 2 && typeof opts.pact === 'string' && D.PACTS && D.PACTS[opts.pact]) s.pact = opts.pact;
        if (mp >= 2 && typeof opts.bio === 'string' && D.BIOMES && D.BIOMES[opts.bio]) {
            s.bio = opts.bio;
            if (s.bio === 'frost_march') {
                [12, 28].forEach(function(fid) { if (s.gar[fid] > 0) s.gar[fid] = Math.round(s.gar[fid] * 1.30); });
            } else if (s.bio === 'iron_bastion') {
                for (var bgi = 0; bgi < N; bgi++) if (s.gar[bgi] > 0) s.gar[bgi] = Math.round(s.gar[bgi] * (NODES[bgi].type === 'mine' ? 0.80 : 1.15));
            } else if (s.bio === 'shattered') {
                spawnOrRankNemesis(s, 0, FAC[0].bastion);
                spawnOrRankNemesis(s, 2, FAC[2].bastion);
            }
        }
        if (legacy && typeof legacy === 'object') {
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
        for (var f = 0; f < 4; f++) s.fac[f].pl = choosePlan(s, f);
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

    var RELIC_KEYS = ['atk', 'attr', 'def', 'income', 'hire', 'build', 'shadow', 'loot', 'tactic'];
    function emptyRelics() {
        return { atk: 0, attr: 0, def: 0, income: 0, hire: 0, build: 0, shadow: 0, loot: 0, tactic: 0, siegeBonus: 0, upkeepCut: 0, moraleBonus: 0, sets: [], eqCount: 0, bossCount: 0, totemCount: 0, activeCount: 0, living: {}, wStats: { atk: 0, def: 0, spwr: 0, lead: 0 } };
    }
    var _rb = emptyRelics();
    function calcWandererStats(wStats) {
        if (!wStats || typeof wStats !== 'object') return { atk: 0, def: 0, spwr: 0, lead: 0 };
        var gv = function(v) { return (v && typeof v === 'object') ? Number(v.value) : Number(v); };
        var cl = function(v) { return Math.max(0, Math.min(3, Math.floor((gv(v) || 0) / 10))); };
        return {
            atk: cl(wStats.str),
            def: cl(wStats.end),
            spwr: cl(Math.max(gv(wStats.int) || 0, gv(wStats.wil) || 0)),
            lead: cl(Math.max(gv(wStats.cha) || 0, gv(wStats.agi) || 0))
        };
    }
    function calcRelicBonuses(equipped, bosses, totemId, wStats) {
        var out = emptyRelics(), caps = D.RELIC_CAPS || {}, rels = D.RELIC_EFFECTS || {}, bmap = D.BOSS_TROPHY_EFFECTS || {}, tmap = D.TOTEM_EFFECTS || {};
        out.wStats = calcWandererStats(wStats);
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
                if (D.LIVING_RELIC_RULES && D.LIVING_RELIC_RULES[id]) out.living[id] = 1;
                addEff(rels[id]);
            }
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
        clean.totemCount = Math.max(0, Math.min(1, Math.floor(Number(rb.totemCount) || 0)));
        clean.activeCount = clean.eqCount + clean.bossCount + clean.totemCount;
        if (rb.living && typeof rb.living === 'object') {
            Object.keys(rb.living).forEach(function(id) {
                if (rb.living[id] && D.LIVING_RELIC_RULES && D.LIVING_RELIC_RULES[id]) clean.living[id] = 1;
            });
        }
        if (rb.wStats && typeof rb.wStats === 'object') {
            ['atk', 'def', 'spwr', 'lead'].forEach(function(k) {
                clean.wStats[k] = Math.max(0, Math.min(3, Math.floor(Number(rb.wStats[k]) || 0)));
            });
        }
        _rb = clean;
        return _rb;
    }
    function getRelics() { return Object.assign({}, _rb); }

    function activePact(s) { return (s && (s.mp || 1) >= 2 && typeof s.pact === 'string' && D.PACTS && D.PACTS[s.pact]) ? s.pact : null; }
    function activeBiome(s) { return (s && (s.mp || 1) >= 2 && typeof s.bio === 'string' && D.BIOMES && D.BIOMES[s.bio]) ? s.bio : null; }
    function biomeMeta(s) { var id = activeBiome(s); return id ? D.BIOMES[id] : null; }
    function payReforge(s) {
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
    function hasOneShotStepDiscount(s, h) {
        return !!(s && typeof h === 'number' && h >= 0 && h < 4 && (hasPerk(s, h, 'log') || (_rb.living && _rb.living.bootsWanderer)));
    }
    function nodeStepMeta(s, id, h, hpdUsed) {
        var n = NODES[id];
        if (!n) return { cost: 1, usedDiscount: false };
        var w = (typeof h === 'number' && h >= 0 && h < 4) ? heroWound(s, h) : null;
        var lame = !!(w && w.id === 'lame');
        if (!lame && (activePact(s) === 'frost' || currentSeason(s).id === 'winter') && n.type === 'swamp') return { cost: 1, usedDiscount: false };
        var base = n.cost;
        if (id === 13 && s && s.ob && s.ob[1] === 2) base = 1;
        if (!lame && borderPactBonus(s, h, id) && BORDER_NODES[s.bp.p].indexOf(id) >= 0) return { cost: 1, usedDiscount: false };
        if (id === 5 && bastionTraitActive(s, 0)) base += 1;
        if (!lame && typeof h === 'number' && hasHaste(s, h) && base > 1) return { cost: 1, usedDiscount: false };
        var spent = typeof hpdUsed === 'boolean' ? hpdUsed : Boolean(s && ((s.hpd || 0) & (1 << h)));
        if (!lame && typeof h === 'number' && h >= 0 && h < 4 && base > 1 && !spent && hasOneShotStepDiscount(s, h)) {
            return { cost: Math.max(1, base - 1), usedDiscount: true };
        }
        return { cost: base, usedDiscount: false };
    }
    function nodeCost(s, id, h, hpdUsed) {
        return nodeStepMeta(s, id, h, hpdUsed).cost;
    }
    function planFxDef(s) { return Math.round((C.NODE_DEF + C.PLAN_FX_DEF) * cycMult(s) - C.NODE_DEF); }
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
    function hall(s, sphere) { var t = SPHERES.indexOf(sphere); return townOwned(s, t) ? s.towns[t].hall : 0; }
    function facSum(s, f) { var t = 0; s.fac[f].sh.forEach(function(v) { t += v; }); return t; }
    function shadowSum(s) { var t = 0; for (var f = 0; f < 4; f++) t += facSum(s, f); return t; }
    function shadowK(s) { var k = 1 - C.HALL_SHADOW * hall(s, 'spirit'); return C.SHADOW_K * (_rb.shadow > 0 ? Math.max(0.55, k - _rb.shadow) : k); }
    function facMult(s, f) { return Math.min(C.SHADOW_CAP, 1 + shadowK(s) * facSum(s, f)); }
    function lairMult(s) { return Math.min(C.SHADOW_CAP, 1 + shadowK(s) * shadowSum(s) / C.LAIR_DIV); }
    function shadowMult(s) { return lairMult(s); }
    function playerShare(s) { var n = 0; for (var i = 0; i < N; i++) if (s.own.charAt(i) === '1') n++; return n / N; }
    function rubber(s) { return (s && s.im) ? 1 : (playerShare(s) < C.RUBBER_SHARE ? C.RUBBER_MULT : 1); }
    function cycMult(s) { return 1 + C.CYC_K * (s.cyc || 0); }
    function streakWeak(s, f) { return s.stk[f] >= C.WEAKEN_STREAK ? 1 - C.WEAKEN_STREAK_PCT : 1; }
    function powerAt(s, f, T, truceBroken, stk) {
        var edMult = regionEdict(s, f) === 'guard' ? C.EDICT_GUARD_FAC : 1;
        var spyExtra = (heroSpec(s, 3) === 'b') ? (0.05 * (s.heroes[3].sk || 0)) : 0;
        var sabMult = hasDiplo(s, f, 'sabotage') ? Math.max(0.55, C.DIPLO_SAB_MULT - spyExtra) : 1;
        var crsMult = activeCrisis(s) === 'shadow_tide' ? 1.15 : 1;
        var spShrine = (f === 2 && s.own.charAt(22) === '1') ? 0.90 : 1;
        var envMult = envoyCurseActive(s) ? 1.05 : 1;
        var estPers = ((s.mp || 1) >= 2 && f === 3 && Array.isArray(s.trd) && s.trd.length > 0) ? 1.10 : 1;
        return Math.round(C.FAC_BASE * Math.min(C.SHADOW_CAP, 1 + shadowK(s) * T) * (stk === undefined ? streakWeak(s, f) : (stk >= C.WEAKEN_STREAK ? 1 - C.WEAKEN_STREAK_PCT : 1)) * rubber(s) * cycMult(s) * pactPowerMult(s) * edMult * sabMult * crsMult * spShrine * envMult * estPers * ((f === 2 && bastionTraitActive(s, 2)) ? C.TRAIT_GLOOM_MULT : 1) * (truceBroken ? C.TRUCE_BREAK_MULT : 1));
    }
    function facPower(s, f, truceBroken) { return powerAt(s, f, facSum(s, f), truceBroken); }
    function armyPower(s, h) {
        var hero = s.heroes[h], p = 0;
        var po = regimentOath(s);
        D.UNIT_KEYS.forEach(function(k) {
            var cnt = hero.army[k] || 0;
            if (cnt > 0) {
                var oathMult = (po && po.h === h && po.tier === k && po.miss === 0) ? 1.10 : 1;
                p += cnt * D.UNITS[k].power * (1 + unitVet(s, h, k).atk) * oathMult;
            }
        });
        var wpnMult = 1 + C.UPG_WPN_ATK * upgradeLvl(s, 'wpn');
        var traitMult = hasTrait(s, h, 'unbroken') ? 1.05 : 1;
        var specMult = (h === 0 && heroSpec(s, 0) === 'a' && hero.sk > 0) ? (1 + 0.06 * hero.sk) : 1;
        var wnd = heroWound(s, h);
        var woundMult = (wnd && wnd.id === 'concuss') ? 0.90 : 1;
        var raw = p * (1 + C.HALL_ATK * hall(s, 'body')) * (1 + C.LVL_ATK * (hero.lvl - 1)) * wpnMult * traitMult * specMult * woundMult;
        return Math.round(_rb.atk > 0 ? raw * (1 + _rb.atk) : raw);
    }
    function townGar(s, t) {
        var g = s.towns[t] && Number(s.towns[t].gar);
        return (isFinite(g) && g > 0) ? Math.round(g) : C.TOWN_GAR;
    }
    function heroDefPower(s, h) {
        var hero = s.heroes[h], p = 0;
        D.UNIT_KEYS.forEach(function(k) { p += (hero.army[k] || 0) * D.UNITS[k].power; });
        return Math.round(p * (1 + C.LVL_ATK * (hero.lvl - 1)));
    }
    function nodeDefense(s, id, atDay) {
        var o = s.own.charAt(id);
        if (o === '1') {
            var wd = s.wd ? C.ORD_WATCH_DEF : 0;
            var regIdx = NODES[id].sphere ? SPHERES.indexOf(NODES[id].sphere) : -1;
            var edDef = (regIdx >= 0 && regionEdict(s, regIdx) === 'guard') ? C.EDICT_GUARD_DEF : 0;
            if (regIdx >= 0 && s.rd && s.rd[regIdx] === 4) edDef += frontier(s, regIdx).watch;
            var campMult = 1, guardDef = 0;
            for (var ch = 0; ch < 4; ch++) {
                if (s.heroes[ch].node === id && !isHeroCaptive(s, ch)) {
                    if (heroStance(s, ch) === 'camp') campMult = 1 + C.STANCE_CAMP_DEF;
                    if (hasTrait(s, ch, 'guardian')) guardDef = Math.max(guardDef, 15);
                    if (hasPerk(s, ch, 'vgr')) guardDef += 10;
                    if (hasAwakenedRelic(s, ch, 'aeg')) guardDef += 15;
                }
            }
            var crsDef = activeCrisis(s) === 'famine_year' ? 20 : 0;
            var spCampDef = (regIdx === 2 && s.own.charAt(20) === '1') ? 15 : 0;
            var brgDefPen = (regIdx === 0 && s.brg && s.brg.id === 'sloth') ? -15 : 0;
            if (NODES[id].type !== 'town') {
                var nd = Math.max(5, Math.round((C.NODE_DEF + C.HALL_DEF * hall(s, 'spirit') + (fxOn(s, id) ? planFxDef(s) : 0) + wd + edDef + guardDef + crsDef + spCampDef + brgDefPen) * campMult));
                return _rb.def > 0 ? Math.round(nd * (1 + _rb.def)) : nd;
            }
            var t = SPHERES.indexOf(NODES[id].sphere), def = Math.max(10, C.TOWN_DEF + C.TOWN_HALL_DEF * townHall(s, t) + C.HALL_DEF * hall(s, 'spirit') + townGar(s, t) + Math.round(townGarrisonPower(s, t) * (C.GARRISON_DEF_MULT || 0.6)) + townTraditionDef(s, t) + wd + edDef + guardDef + crsDef + spCampDef + brgDefPen);
            for (var hh = 0; hh < 4; hh++) if (s.heroes[hh].node === id && !isHeroCaptive(s, hh)) def += heroDefPower(s, hh);
            if (campMult > 1) def = Math.round(def * campMult);
            if (freedLeft(s, t, atDay) > 0) def = Math.round(def * C.FREE_DEF);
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
    // Колода и фактическое начисление читают одну цену. Только applyDeed меняет баланс.
    function previewDeed(s, deed) {
        if (!deed || (deed.kind !== 'habit' && deed.kind !== 'task')) return { gained: 0, reason: 'kind' };
        var sphere = deed.sphere;
        if (SPHERES.indexOf(sphere) < 0) { if (deed.kind === 'task') sphere = 'mind'; else return { gained: 0, reason: 'sphere' }; }
        var origH = SPHERES.indexOf(sphere), capRedir = isHeroCaptive(s, origH);
        var h = capRedir ? captiveInfo(s).to : origH;
        if (deed.kind === 'task') {
            if (s.tasksToday >= C.TASK_CAP_DAY) return { gained: 0, reason: 'cap' };
        }
        var amount = deedAp(deed);
        var comeback = s.idle >= C.COMEBACK_IDLE && s.deedsToday === 0;
        if (comeback) amount *= 2;
        amount = Math.max(0, Math.min(amount, C.AP_CAP_DAY - s.apDay[h]));
        return { gained: amount, hero: h, origHero: origH, sphere: sphere, comeback: comeback };
    }
    function applyDeed(s, deed) {
        var preview = previewDeed(s, deed);
        if (preview.reason) return preview;
        var h = preview.hero, origH = preview.origHero, sphere = preview.sphere, capRedir = h !== origH;
        var amount = preview.gained, comeback = preview.comeback;
        if (deed.kind === 'task') s.tasksToday++;
        s.dc[origH]++;
        creditCampaign(s, origH);
        if (amount <= 0) {
            var manaGainC = onDeedHarmonyMana(s);
            var ordC = onOrderDeed(s, origH), promC = onPromiseDeed(s, origH);
            var wndC = onWoundDeed(s, origH);
            var oathC = (deed.cardId && onOathCardDone(s, deed.cardId)) || null;
            var mirC = onMirrorDeed(s, origH);
            var ultC = onUltimatumDeed(s, origH);
            var bpC = onBorderPactDeed(s, origH);
            var trznC = onTriznaDeed(s, origH, deed.cardId);
            return { gained: 0, reason: 'cap', hero: h, origHero: origH, manaGained: manaGainC, orderDone: ordC, promiseDone: promC, woundHealed: wndC, oathBonus: oathC, mirrorBonus: mirC, ultimatumDone: ultC, borderPactOn: bpC, triznaDone: trznC };
        }
        s.ap[h] += amount; s.apDay[h] += amount; s.apWeek[h] += amount; s.deedsToday++;
        var manaGain = onDeedHarmonyMana(s);
        s.res[D.RES_KEY[sphere]] += 1;
        addXp(s, h, amount);
        var ordDone = onOrderDeed(s, origH), promDone = onPromiseDeed(s, origH);
        var woundHealed = onWoundDeed(s, origH);
        var oathBonus = (deed.cardId && onOathCardDone(s, deed.cardId)) || null;
        var mirrorBonus = onMirrorDeed(s, origH);
        var ultDone = onUltimatumDeed(s, origH);
        var bpDone = onBorderPactDeed(s, origH);
        var trznDone = onTriznaDeed(s, origH, deed.cardId);
        var resObj = { gained: amount, hero: h, sphere: sphere, comeback: comeback, manaGained: manaGain, orderDone: ordDone, promiseDone: promDone, woundHealed: woundHealed, oathBonus: oathBonus, mirrorBonus: mirrorBonus, ultimatumDone: ultDone, borderPactOn: bpDone, triznaDone: trznDone };
        if (capRedir) resObj.redirectedFrom = origH;
        return resObj;
    }
    function deedGoldLeft(s) { return Math.max(0, C.DEED_GOLD_CAP_DAY - (s.gd || 0)); }
    function addDeedGold(s, n) {
        n = Math.floor(Number(n));
        if (!(n > 0)) return 0;
        var add = Math.min(n, deedGoldLeft(s));
        if (add <= 0) return 0;
        s.res.g += add; s.gd = (s.gd || 0) + add;
        return add;
    }
    function spendGold(s, n) {
        n = Math.floor(Number(n));
        if (!(n > 0)) return 0;
        var take = Math.min(s.res.g, n);
        s.res.g -= take;
        return take;
    }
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
    var HOSTILE_DETOUR = 30;
    // Один поход. Бонус действует только для выбранного героя и цели.
    // Дело засчитывается после выбора, один раз в день на всю карту.
    var RAID_GOLD = 20;
    function expedition(s) {
        var p = s && s.op;
        if (!p || s.done || !isHostile(s, p.n)) return null;
        return { h: p.h, n: p.n, kind: p.k, ready: !!p.a, known: s.seen.charAt(p.n) === '1' };
    }
    function planExpedition(s, h, n, kind) {
        if (!s || s.done || !Number.isInteger(h) || h < 0 || h >= 4 || isHeroCaptive(s, h) ||
            !Number.isInteger(n) || n < 0 || n >= N || s.seen.charAt(n) !== '1' ||
            !isHostile(s, n) || expedition(s) || (kind !== 'breach' && kind !== 'raid')) return { ok: false };
        s.op = { h: h, n: n, k: kind };
        return { ok: true };
    }
    function cancelExpedition(s) {
        if (!s || !s.op) return { ok: false };
        delete s.op;
        return { ok: true };
    }
    function creditCampaign(s, h) {
        creditFrontier(s, h);
        if (!s.op || s.opd || s.op.h !== h || s.op.a || !expedition(s)) return;
        s.op.a = 1;
        s.opd = 1;
        pushLog(s, 'Поход готов · ' + D.HERO_NAME[SPHERES[h]] + ' → ' + NODES[s.op.n].name);
    }
    function expeditionBonus(s, h, id) {
        return s.op && s.op.a && s.op.n === id && s.op.h === h && !s.done && isHostile(s, id) ? s.op.k : '';
    }

    // 3.20. Два разных дня с делом родной сферы под контролем шахты.
    // 0..2 — дни, 3 — тракт, 4 — дозор. Потеря шахты замораживает проект.
    var CH1_CAMPS = [4, 12, 20, 28];
    var WATCH_BONUS = 25;
    function frontier(s, h) {
        if (!s || !Number.isInteger(h) || h < 0 || h >= 4) return null;
        var town = D.TOWNS[h], mine = D.MINES[h], camp = CH1_CAMPS[h];
        var rank = s.rd && s.rd[h] || 0, held = s.own.charAt(mine) === '1';
        return {
            h: h, town: town, mine: mine, camp: camp, held: held, home: townOwned(s, h),
            campHeld: s.own.charAt(camp) === '1', days: Math.min(2, rank),
            today: !!((s.rdm || 0) & (1 << h)), ready: held && rank === 2 && !s.done,
            built: rank === 3 ? 'road' : rank === 4 ? 'watch' : '',
            watch: held && rank === 4 ? WATCH_BONUS : 0
        };
    }
    function creditFrontier(s, h) {
        if (s.done || !s.dc || !s.dc[h] || ((s.rdm || 0) & (1 << h)) ||
            (s.rd && s.rd[h] >= 2) || s.own.charAt(D.MINES[h]) !== '1') return;
        if (!s.rd) s.rd = zeros(4);
        s.rd[h]++;
        s.rdm = (s.rdm || 0) | (1 << h);
        if (s.rd[h] === 2) pushLog(s, 'Рубеж · ' + D.SPHERE_NAME[SPHERES[h]] + ' · выбери тракт или дозор на карте');
    }
    // Обе альтернативы считаем без строительства. planOf может заполнить
    // недостающий план фракции, поэтому и прогноз получает копию фракций.
    function frontierPreview(s, h) {
        var q = frontier(s, h);
        if (!q || !q.ready) return null;
        var dest = q.campHeld ? q.camp : q.mine;
        var before = Object.assign({}, s, { fac: s.fac.map(function(f) { return Object.assign({}, f); }) });
        var now = planForecasts(before);
        var alt = Object.assign({}, before, { rd: s.rd.slice() });
        alt.rd[h] = 4;
        var watch = planForecasts(alt), saves = [];
        now.forEach(function(a, i) {
            var b = watch[i];
            if (a && b && a.out === 'pass' && b.out === 'repel' && b.node === a.node &&
                s.own.charAt(a.node) === '1' && NODES[a.node].sphere === SPHERES[h]) saves.push(a.node);
        });
        var path = q.home && shortestPath(q.town, dest, s, h);
        return { dest: dest, current: path ? path.cost : 0, after: q.home ? nodeCost(s, dest, h) : 0, saves: saves };
    }
    function buildFrontier(s, h, kind) {
        var q = frontier(s, h);
        if (!q || !q.ready || (kind !== 'road' && kind !== 'watch')) return { ok: false };
        s.rd[h] = kind === 'road' ? 3 : 4;
        s.rdm &= ~(1 << h);
        if (!s.rdm) delete s.rdm;
        pushLog(s, D.SPHERE_NAME[SPHERES[h]] + ' · ' + (kind === 'road' ? 'проложен королевский тракт' : 'выставлен дозор'));
        return { ok: true, kind: kind };
    }
    // Дополнительные рёбра только для движения игрока. Снабжение, разведка,
    // смежность для штурма и планы фракций по-прежнему используют базовый граф.
    function royalRoads(s) {
        var roads = [], gates = [];
        if (!s || !s.rd) return roads;
        for (var h = 0; h < 4; h++) {
            if (s.rd[h] !== 3) continue;
            var q = frontier(s, h);
            if (!q.home || !q.held) continue;
            roads.push([q.town, q.mine]);
            if (q.campHeld) roads.push([q.town, q.camp]);
            if (s.dc && s.dc[h] > 0) {
                gates.forEach(function(t) { roads.push([t, q.town]); });
                gates.push(q.town);
            }
        }
        return roads;
    }

    function shortestPath(from, to, s, h) {
        var roads = Number.isInteger(h) && h >= 0 && h < 4 ? royalRoads(s) : [];
        var trackOneShot = Boolean(s && Number.isInteger(h) && h >= 0 && h < 4 && !((s.hpd || 0) & (1 << h)) && hasOneShotStepDiscount(s, h));
        if (trackOneShot) {
            var states = N * 2, dist2 = new Array(states), prev2 = new Array(states), done2 = new Array(states);
            for (var si = 0; si < states; si++) { dist2[si] = Infinity; prev2[si] = -1; done2[si] = false; }
            dist2[from * 2] = 0;
            for (;;) {
                var u2 = -1, best2 = Infinity;
                for (var idx2 = 0; idx2 < states; idx2++) if (!done2[idx2] && dist2[idx2] < best2) { best2 = dist2[idx2]; u2 = idx2; }
                if (u2 < 0) break;
                var uNode = u2 >> 1, uUsed = (u2 & 1) === 1;
                if (uNode === to) break;
                done2[u2] = true;
                var next2 = ADJ[uNode];
                if (roads.length) {
                    next2 = next2.slice();
                    roads.forEach(function(r) {
                        if (r[0] === uNode) next2.push(r[1]);
                        if (r[1] === uNode) next2.push(r[0]);
                    });
                }
                for (var ni = 0; ni < next2.length; ni++) {
                    var v2 = next2[ni];
                    if (v2 === LAIR && v2 !== to && isHostile(s, v2)) continue;
                    var det2 = (v2 !== to && isHostile(s, v2)) ? HOSTILE_DETOUR : 0;
                    var sm2 = nodeStepMeta(s, v2, h, uUsed);
                    var nUsed = (uUsed || sm2.usedDiscount) ? 1 : 0;
                    var vState = v2 * 2 + nUsed;
                    var nd2 = dist2[u2] + sm2.cost + det2;
                    if (nd2 < dist2[vState]) { dist2[vState] = nd2; prev2[vState] = u2; }
                }
            }
            var end0 = to * 2, end1 = to * 2 + 1;
            var cur2 = dist2[end0] <= dist2[end1] ? end0 : end1;
            if (dist2[cur2] === Infinity) return null;
            var path2 = [];
            while (cur2 !== from * 2 && cur2 >= 0) { path2.unshift(cur2 >> 1); cur2 = prev2[cur2]; }
            var real2 = 0, usedSim = false;
            for (var pi2 = 0; pi2 < path2.length; pi2++) {
                var smSim = nodeStepMeta(s, path2[pi2], h, usedSim);
                real2 += smSim.cost;
                if (smSim.usedDiscount) usedSim = true;
            }
            return { path: path2, cost: real2 };
        }
        var dist = NODES.map(function() { return Infinity; }), prev = NODES.map(function() { return -1; }), done = {};
        dist[from] = 0;
        for (;;) {
            var u = -1, best = Infinity;
            for (var i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
            if (u < 0 || u === to) break;
            done[u] = true;
            var next = ADJ[u];
            if (roads.length) {
                next = next.slice();
                roads.forEach(function(r) {
                    if (r[0] === u) next.push(r[1]);
                    if (r[1] === u) next.push(r[0]);
                });
            }
            next.forEach(function(v) {
                // У вражеской Цитадели сила конечного босса. Через неё нельзя
                // срезать путь к соседней области, даже если на обходе два гарнизона.
                if (s && Number.isInteger(h) && v === LAIR && v !== to && isHostile(s, v)) return;
                var nd = dist[u] + nodeCost(s, v, h) + ((s && v !== to && isHostile(s, v)) ? HOSTILE_DETOUR : 0);
                if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
            });
        }
        if (dist[to] === Infinity) return null;
        var path = [], cur = to, real = 0;
        while (cur !== from) { path.unshift(cur); real += nodeCost(s, cur, h); cur = prev[cur]; }
        return { path: path, cost: real };
    }
    function route(s, h, to) {
        var sp = shortestPath(s.heroes[h].node, to, s, h);
        if (!sp) return null;
        var steps = [], stepCosts = [], cost = 0, battleNode = null, battleCost = 0, eventNode = null;
        var hpdUsed = Boolean(s && ((s.hpd || 0) & (1 << h)));
        for (var i = 0; i < sp.path.length; i++) {
            var id = sp.path[i];
            var sm = nodeStepMeta(s, id, h, hpdUsed);
            if (isHostile(s, id)) { battleNode = id; battleCost = sm.cost; break; }
            steps.push(id); stepCosts.push(sm.cost); cost += sm.cost;
            if (sm.usedDiscount) hpdUsed = true;
            if (eventAt(s, id)) { eventNode = id; break; }
        }
        return { steps: steps, stepCosts: stepCosts, cost: cost, battleNode: battleNode, battleCost: battleCost, eventNode: eventNode, total: sp.cost };
    }
    function travel(s, h, to) {
        if (!s || s.done) return { moved: [], stopped: 'done', battleNode: null, eventNode: null };
        if (isHeroCaptive(s, h)) return { moved: [], stopped: 'captive', battleNode: null, eventNode: null };
        if (heroStance(s, h) === 'camp') return { moved: [], stopped: 'camp', battleNode: null, eventNode: null };
        var r = route(s, h, to);
        if (!r) return { moved: [], stopped: 'noroute', battleNode: null, eventNode: null };
        var moved = [], hero = s.heroes[h];
        for (var i = 0; i < r.steps.length; i++) {
            var id = r.steps[i], sm = nodeStepMeta(s, id, h), c = sm.cost;
            if (s.ap[h] < c) { markSeen(s); refreshCounters(s, moved); if (moved.length) onHeroMoved(s, h); return { moved: moved, stopped: 'ap', battleNode: null, eventNode: null }; }
            if (sm.usedDiscount) s.hpd = (s.hpd || 0) | (1 << h);
            s.ap[h] -= c; hero.node = id; moved.push(id);
            // Ушедшая фракция оставляет мирный город, шахту или заставу.
            // Занятие требует обычного шага, но не даёт боевой добычи и XP.
            var type = NODES[id].type;
            if (s.own.charAt(id) === '0' && !s.gar[id] && (type === 'town' || type === 'mine' || type === 'camp')) {
                s.own = strSet(s.own, id, '1');
                var region = SPHERES.indexOf(NODES[id].sphere);
                if (type === 'town') s.sg[region] = 0;
                if (type === 'mine') {
                    creditFrontier(s, region);
                    if (!s.ch1) s.ch1 = { sp: region, st: 1 };
                    if (!s.rec) s.rec = {};
                    if (!s.rec.m1) s.rec.m1 = (s.wk || 0) + 1;
                }
                pushLog(s, NODES[id].name + ' · занято без боя');
                checkChapter1(s, 'battle');
            }
        }
        markSeen(s);
        refreshCounters(s, moved);
        if (moved.length) onHeroMoved(s, h);
        var st = r.battleNode !== null ? 'hostile' : (r.eventNode !== null ? 'event' : 'arrived');
        return { moved: moved, stopped: st, battleNode: r.battleNode, eventNode: r.eventNode };
    }
    function travelPreview(s, h, to) {
        if (isHeroCaptive(s, h)) return null;
        var r = route(s, h, to);
        if (!r) return null;
        var ap = (s.ap && s.ap[h]) || 0, camp = heroStance(s, h) === 'camp', cs = [], cc = 0;
        for (var i = 0; i < r.steps.length; i++) {
            var id = r.steps[i], c = r.stepCosts[i];
            if (cc + c > ap) break;
            cs.push(id); cc += c;
        }
        var fId = r.steps.length ? r.steps[0] : null;
        return {
            steps: r.steps, stepCosts: r.stepCosts, battleCost: r.battleCost, cost: r.cost, total: r.total, battleNode: r.battleNode, eventNode: r.eventNode,
            firstId: fId, firstCost: fId !== null ? r.stepCosts[0] : 0,
            clickSteps: cs, clickCost: cc, clickDest: cs.length ? cs[cs.length - 1] : null,
            routeDest: r.steps.length ? r.steps[r.steps.length - 1] : null,
            canMove: cs.length > 0 && !camp, partial: cs.length > 0 && cs.length < r.steps.length, camp: camp
        };
    }
    function reachableNodes(s, h, visible) {
        var costs = {};
        if (!s || s.done || !s.heroes[h] || !s.ap[h] || isHeroCaptive(s, h) || heroStance(s, h) === 'camp') return costs;
        var known = visible || function(i) { return s.seen.charAt(i) === '1'; };
        NODES.forEach(function(n) {
            if (n.id === s.heroes[h].node || !known(n.id) || isHostile(s, n.id)) return;
            var r = travelPreview(s, h, n.id);
            if (r && r.canMove && r.clickDest === n.id && r.clickSteps.every(known)) costs[n.id] = r.clickCost;
        });
        return costs;
    }
    function refreshCounters(s, moved) {
        if (!moved || !moved.length) return;
        for (var cf = 0; cf < 4; cf++) if (!s.fac[cf].dead && s.fac[cf].lost && s.fac[cf].lost.length) planCounter(s, cf);
    }

    // ---------- бой ----------
    // ---------- тактики ----------
    function tacticPower(rank) { var i = D.RANKS.indexOf(String(rank)); if (i < 0) i = 0; return C.TACTIC_MIN + (C.TACTIC_MAX - C.TACTIC_MIN) * i / (D.RANKS.length - 1); }
    function skillBonus(s, h, kind) { var k = D.SKILL[SPHERES[h]].kind; return (k && k === kind) ? Math.round(C.SKILL_STEP * s.heroes[h].sk * 1000) / 1000 : 0; }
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
    function cleanTactic(t) {
        if (!t || D.TACTICS[t.kind] === undefined) return null;
        var p = Number(t.p); if (!isFinite(p) || p <= 0) return null;
        return { kind: t.kind, p: Math.min(C.TACTIC_MAX + C.SKILL_STEP * C.SKILL_MAX, p) };
    }
    function nodeStance(s, id) {
        var keys = D.STANCE_KEYS, pf = facOf(s.own.charAt(id));
        if (pf >= 0 && hasDiplo(s, pf, 'provoke')) return 'onslaught';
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
        var cap = C.TACTIC_COUNTER_CAP || 0.45;
        var effP = t ? Math.min(cap, Math.round((t.p * (countered ? C.COUNTER_MULT : 1) + _rb.tactic) * 1000) / 1000) : 0;
        var sAtk = duel ? C.PACT_DUEL_ATK : C.STANCE_ATK;
        var sDef = duel ? C.PACT_DUEL_DEF : C.STANCE_DEF;
        var sAttr = duel ? C.PACT_DUEL_ATTR : C.STANCE_ATTR;
        var isLairNode = (id === LAIR || (NODES[id] && NODES[id].type === 'bastion'));
        var scarAtk = (isLairNode && heroScar(s, h) === 'bane') ? 1.10 : 1;
        var inqAtk = (isLairNode && h === 2 && heroSpec(s, 2) === 'a' && s.heroes[2].sk > 0) ? (1 + 0.08 * s.heroes[2].sk) : 1;
        var trAtk = (h === 0 && heroTrust(s, 0) >= 2) ? 1.05 : 1;
        var docAtk = activeDoctrine(s) === 'iron' ? 1.08 : 1;
        var ugIdx = (NODES[id] && NODES[id].type === 'town') ? SPHERES.indexOf(NODES[id].sphere) : -1;
        var ugAtk = (ugIdx >= 0 && ((s.ugt || 0) & (1 << ugIdx))) ? 1.15 : 1;
        var bpAtk = borderPactBonus(s, h, id) ? 1.12 : 1;
        var starveM = heroSupply(s, h) === 0 ? (hasAwakenedRelic(s, h, 'seal') ? 1 : ((h === 2 && heroTrust(s, 2) >= 2) ? 0.96 : (C.STARVE_P1_MULT || 0.92))) : 1;
        var hs321 = heroStats(s, h);
        var statAtk = 1 + Math.min(0.16, hs321.bonusAtk * 0.02);
        var relF = heroFieldRelics(s, h);
        var fAtk = 1 + (hasFieldRelic(s, h, 'std') ? 0.06 : 0) + (relF.sets.indexOf('assault') >= 0 ? 0.08 : 0) +
            (isLairNode && hasFieldRelic(s, h, 'axe') ? 0.10 : 0) + (isLairNode && relF.sets.indexOf('siege') >= 0 ? 0.12 : 0) +
            (isLairNode && hasPerk(s, h, 'sgm') ? 0.12 : 0) + ((isLairNode || !!nemesisAt(s, id)) && hasFieldRelic(s, h, 'fang') ? 0.12 : 0);
        var rawAtk = baseAtk * scarAtk * inqAtk * trAtk * docAtk * ugAtk * bpAtk * statAtk * fAtk * (!countered && stance === 'ambush' ? sAtk : 1) * (t && t.kind === 'rush' ? (1 + effP) : 1) * starveM;
        var atk = Math.round(rawAtk);
        var nemWeak = nemesisExposed(s, id) ? 0.80 : 1;
        var distFlank = ((s.mp || 1) >= 2 && facOf(s.own.charAt(id)) === 1 && !isScouted(s, id)) ? 1.08 : 1;
        var distMirror = ((s.mp || 1) >= 2 && facOf(s.own.charAt(id)) === 1 && s.amb && !s.amb.brk && s.amb.f === 1) ? 1.06 : 1;
        var rawDef = baseDef > 0 ? Math.max(1, baseDef * (expeditionBonus(s, h, id) === 'breach' ? 0.85 : 1) * nemWeak * distFlank * distMirror * (!countered && stance === 'wall' ? sDef : 1) / (t && t.kind === 'cunning' ? (1 + effP) : 1)) : 0;
        var def = baseDef > 0 ? Math.max(1, Math.round(rawDef)) : 0;
        var rushRisk = (t && t.kind === 'rush') ? (C.RUSH_ATTR_MULT || 1.15) : 1;
        var trAttr = (h === 0 && heroTrust(s, 0) <= -2) ? 1.08 : 1;
        var attrMult = (!countered && stance === 'onslaught' ? sAttr : 1) * rushRisk * trAttr * (t && t.kind === 'formation' ? Math.max(0.1, 1 - 1.5 * effP) : 1) * (raidActive(s) ? C.ORD_RAID_MULT : 1);
        var armLvl = upgradeLvl(s, 'arm');
        if (armLvl > 0) attrMult = Math.max(0.1, attrMult * (1 - C.UPG_ARM_ATTR * armLvl));
        if (hasTrait(s, h, 'frugal')) attrMult = Math.max(0.1, attrMult * 0.90);
        if (h === 0 && heroSpec(s, 0) === 'b' && s.heroes[0].sk > 0) attrMult = Math.max(0.1, attrMult * (1 - 0.04 * s.heroes[0].sk));
        if (heroScar(s, h) === 'fearless') attrMult = Math.min(3, attrMult * 1.08);
        if (_rb.attr > 0) attrMult = Math.max(0.1, attrMult * (1 - _rb.attr));
        if (hs321.bonusDef > 0) attrMult = Math.max(0.1, attrMult * (1 - Math.min(0.16, hs321.bonusDef * 0.02)));
        if (hasPerk(s, h, 'vgr')) attrMult = Math.max(0.1, attrMult * 0.88);
        if (hasFieldRelic(s, h, 'aeg')) attrMult = Math.max(0.1, attrMult * 0.92);
        if (relF.sets.indexOf('bastion') >= 0) attrMult = Math.max(0.1, attrMult * 0.90);
        if (isLairNode && relF.sets.indexOf('siege') >= 0) attrMult = Math.max(0.1, attrMult * 0.90);
        var soloThr = (t && t.kind === 'formation') ? (C.FORM_SOLO_THR || 0.38) : (C.SOLO_DEATH_PCT || 0.25);
        var lootMult = (t && t.kind === 'formation') ? (C.FORM_LOOT_MULT || 0.80) : 1;
        var cunningCost = (t && t.kind === 'cunning') ? (!isNodeSupplied(s, s.heroes[h].node) && heroSupply(s, h) > 0 ? 'sup' : 'xp') : '';
        return { atk: atk, def: def, rawAtk: Math.round(rawAtk * 100) / 100, rawDef: Math.round(rawDef * 100) / 100, baseAtk: baseAtk, baseDef: baseDef, attrMult: attrMult, soloThr: soloThr, lootMult: lootMult, cunningCost: cunningCost, tactic: t, effP: effP, stance: stance, countered: countered, pact: activePact(s), relicAtk: _rb.atk, relicAttr: _rb.attr, relicTactic: t ? _rb.tactic : 0, upgWpn: upgradeLvl(s, 'wpn'), upgArm: armLvl };
    }
    function battleCompareMeta(b) {
        if (!b) return null;
        var a = Math.max(0, Number(b.atk) || 0), d = Math.max(0, Number(b.def) || 0);
        var ra = isFinite(Number(b.rawAtk)) ? Number(b.rawAtk) : a, rd = isFinite(Number(b.rawDef)) ? Number(b.rawDef) : d;
        var sf = (a === d) && Math.abs(ra - rd) >= 0.05;
        var w = typeof b.win === 'boolean' ? b.win : (d > 0 ? a > d : true);
        var need = d + 1, def = w ? 0 : Math.max(1, need - a), gap = sf ? Math.round((rd - ra) * 10) / 10 : 0;
        return { atkLabel: sf ? ra.toFixed(1) : String(a), defLabel: sf ? rd.toFixed(1) : String(d), showFrac: sf, fracBelow: sf && gap > 0, isTie: !w && a === d, needAtk: need, deficit: def, rawGap: gap, lackPct: (!w && a > 0) ? Math.max(1, Math.ceil(def / a * 100)) : (w ? 0 : 100), win: w };
    }
    function assaultOutcome(armyPowerVal, defensePowerVal, opts) {
        opts = opts || {};
        var atk = Number(armyPowerVal); if (!isFinite(atk) || atk < 0) atk = 0;
        var def = Number(defensePowerVal); if (!isFinite(def) || def < 0) def = 0;
        var ratio = def > 0 ? atk / def : Infinity;
        var win = ratio > 1;
        var attritionPct;
        if (win) {
            attritionPct = Math.max(0.10, Math.min(0.36, 0.36 / ratio));
            var agi = Number(opts.agi); if (!isFinite(agi) || agi < 0) agi = 0;
            attritionPct *= 1 - Math.min(0.50, 0.01 * agi);
            if (opts.banner === true) attritionPct *= 0.8;
        } else {
            var rand = typeof opts.rand === 'function' ? opts.rand : Math.random;
            attritionPct = (22 + rand() * 24) / 100;
        }
        var am = Number(opts.attritionMult);
        if (isFinite(am) && am > 0 && am !== 1) attritionPct = Math.max(0.01, Math.min(3, attritionPct * am));
        return { win: win, ratio: ratio, attritionPct: attritionPct };
    }
    function battleRng(s, h, id) { return mulberry32(hashStr(s.day + '|' + s.bc + '|' + h + '|' + id)); }
    function forecast(s, h, id, tactic) {
        var adjacent = ADJ[s.heroes[h].node].indexOf(id) >= 0, b = battleParams(s, h, id, tactic);
        var out = assaultOutcome(b.atk, b.def, { rand: battleRng(s, h, id), attritionMult: b.attrMult });
        var simArmy = Object.assign({}, s.heroes[h].army);
        var previewLosses = applyLoss(simArmy, out.attritionPct, { soloThr: b.soloThr });
        var eliteAtRisk = D.UNIT_KEYS.filter(function(k) { return k !== 't1' && k !== 't2' && (previewLosses[k] || 0) > 0; });
        var fogMasked = hasVow(s, 'fog') && !isScouted(s, id);
        return { adjacent: adjacent, hostile: isHostile(s, id), atk: b.atk, def: b.def, rawAtk: b.rawAtk, rawDef: b.rawDef, baseAtk: b.baseAtk, baseDef: b.baseDef, ratio: out.ratio, win: out.win, attritionPct: out.attritionPct, ap: nodeCost(s, id, h), stance: b.stance, countered: b.countered, effP: b.effP, soloThr: b.soloThr, lootMult: b.lootMult, cunningCost: b.cunningCost, previewLosses: previewLosses, eliteAtRisk: eliteAtRisk, maskedPreview: heroTrust(s, 1) <= -2 || fogMasked, fogMasked: fogMasked };
    }
    function applyLoss(army, pct, opts) {
        opts = opts || {};
        var regLoss = opts.regLoss || null, wiped = opts.wipedTiers || null;
        var soloThr = typeof opts.soloThr === 'number' ? opts.soloThr : (C.SOLO_DEATH_PCT || 0.25);
        var lost = {}, totalLeft = 0;
        D.UNIT_KEYS.forEach(function(k) {
            var n = army[k] || 0;
            if (n <= 0) { lost[k] = 0; return; }
            var tp = (regLoss && typeof regLoss[k] === 'number') ? regLoss[k] : pct;
            var d;
            if (k === 't1') {
                d = Math.min(n, Math.max(0, Math.ceil(n * tp - 1e-9)));
            } else if (n === 1) {
                d = ((wiped && wiped[k]) || tp >= soloThr) ? 1 : 0;
            } else {
                d = Math.min(n, Math.max(0, Math.ceil(n * tp - 1e-9)));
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
    // Все виды боёв используют один учёт потерь. При нескольких потерях
    // приоритет у Тризны, связанной с карточкой, затем у именного полка.
    function heroLoss(s, h, id, pct, opts, demote) {
        var army = s.heroes[h].army, lost = applyLoss(army, pct, opts);
        var healPct = (opts && opts.healPct > 0) ? opts.healPct : 0;
        var revivedTot = 0;
        if (healPct > 0) {
            D.UNIT_KEYS.forEach(function(uk) {
                var lv = lost[uk] || 0;
                if (lv <= 0) return;
                var rec = Math.min(lv, Math.floor(lv * healPct) || (lv >= 2 ? 1 : 0));
                if (rec > 0) {
                    army[uk] = (army[uk] || 0) + rec;
                    lost[uk] = Math.max(0, lv - rec);
                    revivedTot += rec;
                }
            });
        }
        if (opts && typeof opts === 'object') opts.revivedTot = revivedTot;
        var xpDrop = (h === 2 && heroSpec(s, 2) === 'b') ? 1 : 2;
        D.UNIT_KEYS.forEach(function(k) {
            var nr = namedRegimentOf(s, h, k);
            if (army[k] > 0) {
                if (nr) nr.b = Math.min(999, nr.b + 1);
                if (demote && unitXp(s, h, k)) setUnitXp(s, h, k, unitXp(s, h, k) - xpDrop);
            } else if (lost[k]) {
                var oath = s.po && s.po.h === h && s.po.tier === k;
                if (nr || oath || unitVet(s, h, k).rank >= 1) {
                    var cid = oath ? s.po.cid : (nr && nr.cid);
                    recordFallenRegiment(s, h, k, id, Object.assign({ name: D.UNITS[k].name }, nr, { cid: cid }));
                }
                setUnitXp(s, h, k, 0);
                if (oath) delete s.po;
            }
        });
        return lost;
    }
    // После отступления оккупанта побеждённый оплот снова наш. Иначе узел
    // остаётся пустым, его нельзя атаковать, а условие пяти логов недостижимо.
    function releaseNode(s, id) {
        var n = NODES[id], home = SPHERES.indexOf(n.sphere);
        var freed = n.type === 'bastion' && home >= 0 && s.fac[home].dead;
        s.own = strSet(s.own, id, freed ? '1' : '0');
        s.gar[id] = 0;
        clearSiegeAt(s, id);
        if (s.op && s.op.n === id) delete s.op;
    }
    function recoverBastions(s) {
        if (s.done || s.imfail) return;
        FAC.forEach(function(f, i) {
            if (s.fac[i].dead && s.own.charAt(f.bastion) === '0' && !s.gar[f.bastion]) releaseNode(s, f.bastion);
        });
        if (s.fac.every(function(f) { return f.dead; }) && allLairsFallen(s)) recordVictory(s);
    }
    function defeatFaction(s, f) {
        s.fac[f].dead = 1; s.fac[f].truce = 0; delete s.fac[f].pl;
        var code = facCode(f);
        for (var i = 0; i < N; i++) if (s.own.charAt(i) === code) releaseNode(s, i);
        clearNemesisForFac(s, f);
        if (s.bcv && s.bcv.f === f) delete s.bcv;
        var ci = captiveInfo(s);
        if (ci && ci.f === f) {
            if (ci.h === CAP_HERO) setSageFate(s, 'i');
            releaseCaptive(s, '🔓 Оплот «' + FAC[f].name + '» пал — ' + D.HERO_NAME[SPHERES[ci.h]] + ' освобождён из плена!');
        }
    }
    function lairsLeft(s) {
        var n = s.own.charAt(LAIR) !== '1' ? 1 : 0;
        for (var f = 0; f < 4; f++) if (s.own.charAt(FAC[f].bastion) !== '1') n++;
        return n;
    }
    function allLairsFallen(s) { return lairsLeft(s) === 0; }
    // Зал Славы откроется при смене карты. Дата и неделя победы уже известны
    // при падении последнего логова и не зависят от следующего входа.
    function recordVictory(s) {
        s.done = true;
        s.victory = { wk: (s.wk || 0) + 1, d: s.day };
    }
    // Подготовка Цитадели допускает 35%. Более высокий порог другого действия не восстанавливает гарнизон.
    function weakenedGar(was, floor, factor) { return Math.min(was, Math.max(floor, Math.round(was * factor))); }
    function weakenLairOnRankUp(s, sphere) {
        var f = SPHERES.indexOf(sphere);
        if (f < 0) return { ok: false, reason: 'sphere' };
        var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
        if (id < 0) return { ok: false, reason: 'fallen' };
        var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR), now = weakenedGar(was, floor, 1 - C.WEAKEN_GAR_PCT);
        if (now >= was) return { ok: false, reason: 'floor', node: id };
        s.gar[id] = now;
        pushLog(s, 'Ранг карточки «' + D.SPHERE_NAME[SPHERES[f]] + '» растёт: гарнизон «' + NODES[id].name + '» −' + (was - now) + ' (осталось ' + now + ')');
        return { ok: true, node: id, was: was, now: now };
    }
    function applyCombo(s, comboId) {
        if (!s || s.done) return { ok: false, reason: 'state' };
        if (comboId === 'axis') {
            var best = -1, bestV = 0;
            for (var f = 0; f < 4; f++) {
                if (s.fac[f].dead) continue;
                var sum = facSum(s, f);
                if (sum > bestV) { bestV = sum; best = f; }
            }
            var mgA = grantMana(s, 1);
            if (best < 0) return { ok: true, kind: 'axis', fac: -1, removed: 0, mana: mgA };
            var left = 1, arr = s.fac[best].sh;
            for (var i = arr.length - 1; i >= 0 && left > 0; i--) {
                var take = Math.min(arr[i], left);
                arr[i] = Math.round((arr[i] - take) * 100) / 100;
                left = Math.round((left - take) * 100) / 100;
            }
            var rem = Math.round((1 - left) * 100) / 100;
            if (rem > 0 || mgA > 0) pushLog(s, '☯ Ось покоя: ' + (rem > 0 ? 'снята ' + rem + ' тень у «' + FAC[best].name + '»' : 'баланс сфер') + (mgA > 0 ? ' · +' + mgA + ' ✨' : ''));
            return { ok: true, kind: 'axis', fac: best, removed: rem, mana: mgA };
        }
        if (comboId === 'blades') { var mgB = grantMana(s, 1); s.res.st += 2; pushLog(s, '🗡 Танец клинков: +2 ⚒ Сталь' + (mgB > 0 ? ' · +' + mgB + ' ✨' : '')); return { ok: true, kind: 'blades', res: { st: 2 }, mana: mgB }; }
        if (comboId === 'triumvirate') { var mgT = grantMana(s, 1); s.res.st += 3; pushLog(s, '⚔ Триумвират силы: +3 ⚒ Сталь' + (mgT > 0 ? ' · +' + mgT + ' ✨' : '')); return { ok: true, kind: 'triumvirate', res: { st: 3 }, mana: mgT }; }
        if (comboId === 'dawn') { var mgD = grantMana(s, 1); s.res.wl += 1; s.res.st += 1; pushLog(s, '🌅 Страж рассвета: +1 🕯 Воля и +1 ⚒ Сталь' + (mgD > 0 ? ' · +' + mgD + ' ✨' : '')); return { ok: true, kind: 'dawn', res: { wl: 1, st: 1 }, mana: mgD }; }
        return { ok: false, reason: 'unknown' };
    }
    function applyGoalComplete(s, sphere, goalType) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'mind';
        var f = SPHERES.indexOf(sp);
        var cfg = (D.GOAL_C3_REWARD && D.GOAL_C3_REWARD[goalType]) || { pct: 0.05, res: 2 };
        var rk = D.RES_KEY[sp];
        s.res[rk] = (s.res[rk] || 0) + cfg.res;
        var mgG = grantMana(s, goalType === 'long' ? 2 : 1);
        var drop = 0, node = -1;
        if (!s.done) {
            var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
            if (id >= 0) {
                var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR);
                var now = weakenedGar(was, floor, 1 - cfg.pct);
                if (now < was) { s.gar[id] = now; drop = was - now; node = id; }
            }
        }
        pushLog(s, '🏆 Цель достигнута («' + D.SPHERE_NAME[sp] + '»): +' + cfg.res + ' ' + D.RES_ICON[rk] + (mgG > 0 ? ' · +' + mgG + ' ✨' : '') + (drop > 0 ? ' · гарнизон «' + NODES[node].name + '» −' + drop : ''));
        return { ok: true, sphere: sp, res: cfg.res, resKey: rk, resIcon: D.RES_ICON[rk], mana: mgG, drop: drop, node: node };
    }
    function applyBloodOathComplete(s, sphere) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'body';
        var f = SPHERES.indexOf(sp), rk = D.RES_KEY[sp], resAdd = 3;
        s.res[rk] = (s.res[rk] || 0) + resAdd;
        var mgO = grantMana(s, 2);
        var cleared = (!s.fac[f].dead) ? reduceShadow(s, f, 999) : 0;
        var drop = 0, node = -1;
        if (!s.done) {
            var id = (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) ? FAC[f].bastion : (s.own.charAt(LAIR) !== '1' ? LAIR : -1);
            if (id >= 0) {
                var was = s.gar[id], floor = Math.round(NODES[id].gar * C.WEAKEN_GAR_FLOOR);
                var now = weakenedGar(was, floor, 0.9);
                if (now < was) { s.gar[id] = now; drop = was - now; node = id; }
            }
        }
        pushLog(s, '🩸 Клятва на крови («' + D.SPHERE_NAME[sp] + '»): +' + resAdd + ' ' + D.RES_ICON[rk] + (mgO > 0 ? ' · +' + mgO + ' ✨' : '') + (cleared > 0 ? ' · снято теней ' + cleared : '') + (drop > 0 ? ' · «' + NODES[node].name + '» −' + drop : ''));
        return { ok: true, sphere: sp, res: resAdd, resKey: rk, resIcon: D.RES_ICON[rk], mana: mgO, cleared: cleared, drop: drop, node: node };
    }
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
    function applyPomodoro(s, sphere) {
        if (!s) return { ok: false, reason: 'state' };
        var sp = SPHERES.indexOf(sphere) >= 0 ? sphere : 'mind';
        var h = SPHERES.indexOf(sp), rk = D.RES_KEY[sp];
        s.res[rk] = (s.res[rk] || 0) + 1;
        addXp(s, h, 2);
        var maxPb = C.POMO_BARRAGE_MAX || 2, hadPb = s.pb || 0, gotBarrage = hadPb < maxPb;
        if (gotBarrage) s.pb = hadPb + 1;
        var mgP = grantMana(s, 1);
        pushLog(s, '🍅 Фокус («' + D.SPHERE_NAME[sp] + '»): +1 ' + D.RES_ICON[rk] + ', +2 опыта герою' + (mgP > 0 ? ', +' + mgP + ' ✨' : '') + (gotBarrage ? ', 🎯 +1 пристрелочный залп' : ''));
        return { ok: true, sphere: sp, hero: h, res: 1, resKey: rk, resIcon: D.RES_ICON[rk], xp: 2, mana: mgP, barrage: gotBarrage, barrages: s.pb || 0 };
    }
    function countBattle(s) {
        s.bc++;
        if (s.brg && s.brg.id === 'gloom' && --s.brg.left <= 0) delete s.brg;
    }
    function commitBattle(s, h, id, b, out, meta) {
        meta = meta || {};
        var hero = s.heroes[h], prevOwner = s.own.charAt(id), pf = facOf(prevOwner), hadRaid = raidActive(s);
        var expBonus = expeditionBonus(s, h, id);
        if (s.op && s.op.n === id && (expBonus || out.win)) delete s.op;
        if (hadRaid && s.ord) s.ord.f = 1;
        countBattle(s);
        if (s.brk === id) delete s.brk;
        var lsOrder = meta.lastStand || null;
        var effAttr = out.attritionPct;
        var regLossMod = meta.regLoss ? Object.assign({}, meta.regLoss) : null;
        var wipedMod = meta.wipedTiers ? Object.assign({}, meta.wipedTiers) : null;
        if (lsOrder === 'ls_shields') {
            regLossMod = regLossMod || {}; wipedMod = wipedMod || {};
            ['t1', 't2'].forEach(function(k) {
                var curR = typeof regLossMod[k] === 'number' ? regLossMod[k] : effAttr;
                regLossMod[k] = Math.max(curR, 0.50);
            });
            ['t4', 't5', 't6', 't7'].forEach(function(k) { regLossMod[k] = 0; wipedMod[k] = false; });
            if (s.po && s.po.h === h) { regLossMod[s.po.tier] = 0; wipedMod[s.po.tier] = false; }
        } else if (lsOrder === 'ls_breach' && !out.win) {
            effAttr = Math.min(0.65, (Math.round(effAttr * 1000) + 100) / 1000);
            if (regLossMod) Object.keys(regLossMod).forEach(function(k) {
                regLossMod[k] = Math.min(1, (Math.round(regLossMod[k] * 1000) + 100) / 1000);
            });
        }
        var healPct = out.win ? ((hasPerk(s, h, 'med') ? 0.25 : 0) + (hasFieldRelic(s, h, 'seal') ? 0.10 : 0)) : 0;
        var lossOpts = { regLoss: regLossMod, wipedTiers: wipedMod, soloThr: b.soloThr, healPct: healPct };
        var losses = heroLoss(s, h, id, effAttr, lossOpts, !out.win && effAttr >= 0.25);
        var n = NODES[id], lootOut = { g: 0, r: 0, rKey: null }, effects = [], captiveTriggered = false;
        if (expBonus === 'breach') effects.push('Поход · разведаны подступы, защита врага −15%');
        var nemBefore = nemesisAt(s, id);
        if (s.fsb === id) delete s.fsb;
        if (out.win) {
            var sgBefore = siegeAt(s, id);
            var hadSiegeEngine = !!(sgBefore && sgBefore.ram);
            clearSiegeAt(s, id);
            if (pf >= 0 && id !== FAC[pf].bastion) {
                s.fac[pf].lost = s.fac[pf].lost || [];
                if (s.fac[pf].lost.indexOf(id) < 0) s.fac[pf].lost.push(id);
            }
            s.own = strSet(s.own, id, '1'); s.gar[id] = 0; hero.node = id;
            if (n.type === 'mine') creditFrontier(s, SPHERES.indexOf(n.sphere));
            onHeroMoved(s, h);
            if (pf >= 0 && id !== FAC[pf].bastion) planCounter(s, pf);
            var loot = D.LOOT[n.type] || {}, lm = D.SKILL[SPHERES[h]].kind === null ? 1 + C.DIPLO_LOOT * hero.sk : 1;
            var crsGoldMult = activeCrisis(s) === 'black_winter' ? 1.50 : 1;
            var tacLoot = (!meta.manual && typeof b.lootMult === 'number') ? b.lootMult : 1;
            var gold = Math.round((loot.g || 0) * (_rb.loot > 0 ? lm + _rb.loot : lm) * crsGoldMult * tacLoot);
            if (id === 4) {
                grantUnitXp(s, h, 2);
                var supList = heroSupplies(s, h);
                if (supList.length < (C.SUPPLY_CARRY_MAX || 2) && supList.indexOf('bolts') < 0) {
                    if (!Array.isArray(s.ws)) s.ws = [[], [], [], []];
                    s.ws[h].push('bolts');
                }
                effects.push('⚔ Застава Тела: бесплатная муштра (+2 XP) и 🎯 Стрелы');
            }
            if (id === 14) {
                if (!Array.isArray(s.sc)) s.sc = [];
                if (s.sc.indexOf(15) < 0) { s.sc.push(15); s.sc.sort(function(a, b) { return a - b; }); }
                if (s.seen.charAt(15) !== '1') s.seen = strSet(s.seen, 15, '1');
                effects.push('👁 Святилище Разума: Оплот Рассеянности разведан бесплатно');
            }
            if (id === 28) { s.res['in'] += 1; effects.push('💰 Торговая застава: +1 🤝 Влияние и скидка −15 💰 на пути Связей'); }
            if (activeBiome(s) === 'frost_march' && (id === 12 || id === 28) && n.sphere) {
                var frk = D.RES_KEY[n.sphere]; s.res[frk] += 6;
                effects.push('❄ Ледяной форт пал: добыча ×3 (+6 ' + D.RES_ICON[frk] + ')');
            }
            if (nemBefore) {
                gold += nemBefore.gold;
                delete s.nem[String(id)];
                if (!Object.keys(s.nem).length) delete s.nem;
                s.nemk = Math.min(999, (s.nemk || 0) + 1);
                effects.push('☠ Немезида повержена: награда +' + nemBefore.gold + ' 💰');
            }
            if ((s.mp || 1) >= 2 && pf === 3 && (id === FAC[3].bastion || !!nemBefore)) {
                gold *= 2;
                effects.push('🗡 Купец разлада: двойной выкуп за разгром (' + gold + ' 💰)!');
            }
            if (meta.manual && out.ratio < 0.90) {
                var newScar = awardScar(s, h);
                if (newScar) effects.push(newScar.icon + ' Боевой шрам «' + newScar.name + '»: ' + newScar.desc);
            }
            if (activePact(s) === 'duel' && b.countered) {
                gold += C.PACT_DUEL_GOLD;
                effects.push('⚔ Клятва реванша: +' + C.PACT_DUEL_GOLD + ' 💰 за ответ ×2');
            }
            if (hadSiegeEngine && bumpTraitStat(s, h, 'sg') >= 2 && awardTrait(s, h, 'siege_master')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.siege_master.name + '»: ' + D.HERO_TRAITS.siege_master.desc);
            }
            if (meta.manual && out.attritionPct <= 0.08 && awardTrait(s, h, 'frugal')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.frugal.name + '»: ' + D.HERO_TRAITS.frugal.desc);
            }
            if (meta.manual && (meta.flankCount || 0) > 0 && bumpTraitStat(s, h, 'fl') >= 2 && awardTrait(s, h, 'flanker')) {
                effects.push('🎖 Черта «' + D.HERO_TRAITS.flanker.name + '»: ' + D.HERO_TRAITS.flanker.desc);
            }
            if (expBonus === 'raid') {
                gold += RAID_GOLD;
                effects.push('Поход · трофеи +' + RAID_GOLD + ' золота');
            }
            if ((id === LAIR || (pf >= 0 && id === FAC[pf].bastion) || !!nemBefore) && hasAwakenedRelic(s, h, 'fang')) {
                gold += 15;
                effects.push('🐺 Клык Немезиды ✦: +15 💰 за победу');
            }
            if (gold > 0 && hasAwakenedRelic(s, h, 'bell')) {
                gold = Math.round(gold * 1.10);
            }
            if (lossOpts.revivedTot > 0) effects.push('💚 Полевые лекари вернули в строй: +' + lossOpts.revivedTot);
            if (id === LAIR || (pf >= 0 && id === FAC[pf].bastion) || !!nemBefore || n.type === 'cache') {
                var dropRel = grantFieldRelic(s, s.day + '|' + s.bc + '|' + id + '|' + h);
                if (dropRel) effects.push(dropRel.icon + ' Трофей в обоз: «' + dropRel.name + '»');
            }
            if (n.type === 'cache' && n.sphere) {
                var scIdx = SPHERES.indexOf(n.sphere);
                if (scIdx >= 0 && scIdx < 3 && !((s.scr || 0) & (1 << scIdx))) {
                    s.scr = (s.scr || 0) | (1 << scIdx);
                    effects.push('📜 Найден свиток высшей магии сферы «' + D.SPHERE_NAME[n.sphere] + '»');
                }
            }
            s.res.g += gold; lootOut.g = gold;
            if (n.type === 'cache' && s.stk[h] >= C.SHRINE_STREAK && hero.sk < C.SKILL_MAX) {
                hero.sk++;
                var skTxt = D.HERO_NAME[SPHERES[h]] + ' постиг «' + D.SKILL[SPHERES[h]].name + '» ' + hero.sk + '/' + C.SKILL_MAX;
                pushLog(s, skTxt); effects.push('🎓 ' + skTxt);
            }
            if (loot.r && n.sphere) { var rk = D.RES_KEY[n.sphere]; s.res[rk] += loot.r; lootOut.r = loot.r; lootOut.rKey = rk; }
            addXp(s, h, meta.manual ? 4 : 3);
            if (n.type === 'town') {
                var lt = SPHERES.indexOf(n.sphere);
                s.sg[lt] = 0;
                if (s.ugt && (s.ugt & (1 << lt))) { s.ugt &= ~(1 << lt); if (!s.ugt) delete s.ugt; }
                if (!Array.isArray(s.lib)) s.lib = [0, 0, 0, 0];
                s.lib[lt] = s.day;
                effects.push('🏰 Город освобождён (оборона −30% ещё ' + C.FREE_DAYS + ' дн.)');
            }
            if (id === LAIR || (pf >= 0 && id === FAC[pf].bastion)) {
                s.bk = Math.min(C.BOSS_KEYS_MAX, (s.bk || 0) + 1);
                effects.push('🗝 Получен ключ вызова Поверенного Тьмы');
            }
            if (id === LAIR) {
                delete s.bcv;
                if (allLairsFallen(s)) { recordVictory(s); pushLog(s, 'Победа! «' + n.name + '» пала — все логова взяты, карта пройдена'); effects.push('🏆 Все логова пали — карта пройдена!'); }
                else { pushLog(s, '«' + n.name + '» пала; осталось логов: ' + lairsLeft(s) + '. Победа — когда падут все пять'); effects.push('🏴 Цитадель пала · осталось логов: ' + lairsLeft(s)); }
            }
            else if (pf >= 0 && id === FAC[pf].bastion) {
                defeatFaction(s, pf);
                pushLog(s, D.HERO_NAME[SPHERES[h]] + ' разбил «' + FAC[pf].name + '»: оплот взят' + (gold ? ' (+' + gold + ' 💰)' : '') + ' · осталось логов: ' + lairsLeft(s));
                effects.push('🏴 Оплот «' + FAC[pf].name + '» пал — фракция разбита');
                if (allLairsFallen(s)) { recordVictory(s); pushLog(s, 'Победа! Оплот «' + FAC[pf].name + '» — последнее логово, карта пройдена'); effects.push('🏆 Все логова пали — карта пройдена!'); }
            }
            else pushLog(s, D.HERO_NAME[SPHERES[h]] + (n.type === 'town' ? ' освободил город: ' : ' взял: ') + n.name + (n.type === 'town' ? ' (оборона −30% ещё ' + C.FREE_DAYS + ' дн.)' : '') + (gold ? ' (+' + gold + ' 💰)' : ''));
            if (n.type === 'mine' && !s.ch1) {
                var mSp = SPHERES.indexOf(n.sphere);
                if (mSp >= 0) { s.ch1 = { sp: mSp, st: 1 }; effects.push('📜 Открыта Глава 1: выбери путь Рубежа (Удержать или Прорыв)'); }
            }
            if (n.type === 'mine' && !(s.rec && s.rec.m1)) { if (!s.rec) s.rec = {}; s.rec.m1 = (s.wk || 0) + 1; }
            if (n.type === 'bastion' && !(s.rec && s.rec.b1)) { if (!s.rec) s.rec = {}; s.rec.b1 = (s.wk || 0) + 1; }
            checkChapter1(s, 'battle', effects);
            markSeen(s);
        } else {
            if (lsOrder === 'ls_shields') effects.push('🛡 Последний приказ: элита t4–t7 и Присяга вынесены без потерь ценой ополчения');
            if (lsOrder === 'ls_breach') {
                var origB = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
                var flB = Math.round(origB * C.WEAKEN_GAR_FLOOR), wasB = s.gar[id];
                var nowB = weakenedGar(wasB, flB, 0.82);
                if (nowB < wasB) s.gar[id] = nowB;
                s.brk = id;
                effects.push('💥 Брешь ценой крови: «' + n.name + '» −' + (wasB - nowB) + ' гарн. и способность командира сорвана на след. штурме');
            }
            if (lsOrder === 'ls_banner') {
                adjustHeroTrust(s, { 0: -1 });
                effects.push('🔥 Сожжено знамя: Немезида не возвысилась, обоз спасён (−1 доверия Воителя)');
            }
            var canonSageCap = (!meta.retreated && (s.mp || 1) === 1 && h === CAP_HERO && id === CAP_NODE);
            var genHeroCap = (!meta.retreated && (s.mp || 1) >= 2 && lsOrder !== 'ls_banner' && !canonSageCap && (effAttr >= 0.35 || !!nemBefore) && pf >= 0);
            if ((canonSageCap || genHeroCap) && !s.cap && !s.capd && !s.done) {
                if (canonSageCap) {
                    startSageCaptivity(s);
                    effects.push('⛓ Мудрец попал в плен! Конвой ведёт его к Оплоту Рассеянности (3 дн.) · ОД Разума получает Воитель');
                } else {
                    startHeroCaptivity(s, h, id, pf);
                    effects.push('⛓ ' + D.HERO_NAME[SPHERES[h]] + ' попал в плен! Конвой идёт к Оплоту (3 дн.) · ОД получает ' + D.HERO_NAME[SPHERES[s.cap.to]]);
                }
                captiveTriggered = true;
            }
            if (!captiveTriggered && !meta.retreated && lsOrder !== 'ls_shields' && (effAttr >= 0.25 || lsOrder === 'ls_breach')) {
                var infW = inflictWound(s, h);
                if (infW) effects.push(infW.icon + ' Ранение «' + infW.name + '» (' + infW.desc + ') — вылечат ' + C.WOUND_DEEDS + ' дела сферы');
            }
            if (!meta.retreated && lsOrder !== 'ls_banner' && pf >= 0 && id !== LAIR) {
                if (nemBefore && nemBefore.mut === 'reaver' && s.res.g > 0) {
                    var stolen = Math.min(s.res.g, C.NEMESIS_REAVER_GOLD || 20);
                    s.res.g -= stolen;
                    effects.push('💰 Грабитель казны унёс −' + stolen + ' 💰!');
                }
                var nemRes = spawnOrRankNemesis(s, pf, id);
                if (nemRes) effects.push('☠ ' + (nemRes.ranked ? 'Немезида возвысилась (ур. ' + nemRes.lvl + ')' : 'Появился Капитан-Немезида') + ' на «' + n.name + '»');
            }
            if (!captiveTriggered) pushLog(s, D.HERO_NAME[SPHERES[h]] + (meta.retreated ? ': отход от «' + n.name + '»' : ': штурм «' + n.name + '» отбит') + ' (потери ' + Math.round(effAttr * 100) + '%)');
        }
        var xpGain = meta.manual
            ? (out.win ? ((meta.grade === 'heroic' ? C.VET_XP_HEROIC : C.VET_XP_MANUAL_WIN) + (activeDoctrine(s) === 'iron' ? 1 : 0)) : (meta.retreated || out.attritionPct < 0.25 ? C.VET_XP_LOSS : 0))
            : (out.win && out.ratio <= 2.2 && !meta.noAutoXp ? C.VET_XP_AUTO : 0);
        var promos = xpGain > 0 ? grantUnitXp(s, h, xpGain) : [];
        promos.forEach(function(pr) {
            effects.push('⭐ ' + pr.unitName + ' → ' + pr.rankName + ' ' + pr.stars + ' (+' + Math.round(pr.atk * 100) + '% силы, +' + pr.morale + ' духа)');
        });
        return {
            ok: true, win: out.win, ratio: out.ratio, attritionPct: effAttr,
            node: id, hero: h, faction: pf, manual: !!meta.manual, grade: meta.grade || null, retreated: !!meta.retreated, savedPct: meta.savedPct || 0,
            stance: b.stance, countered: b.countered, tactic: b.tactic, effP: b.effP, raidUsed: hadRaid, pact: b.pact,
            relicAtk: b.relicAtk, relicAttr: b.relicAttr, relicTactic: b.relicTactic,
            baseAtk: b.baseAtk, atk: b.atk, rawAtk: b.rawAtk, baseDef: b.baseDef, def: b.def, rawDef: b.rawDef,
            losses: losses, loot: lootOut, effects: effects, promotions: promos, captiveStarted: captiveTriggered
        };
    }
    function engage(s, h, id, tactic) {
        if (s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var hero = s.heroes[h];
        if (ADJ[hero.node].indexOf(id) < 0) return { ok: false, reason: 'far' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        var sm = nodeStepMeta(s, id, h), cost = sm.cost;
        if (s.ap[h] < cost) return { ok: false, reason: 'ap' };
        if (sm.usedDiscount) s.hpd = (s.hpd || 0) | (1 << h);
        s.ap[h] -= cost;
        var b = battleParams(s, h, id, tactic);
        var out = assaultOutcome(b.atk, b.def, { rand: battleRng(s, h, id), attritionMult: b.attrMult });
        var noAutoXp = false;
        if (b.cunningCost === 'sup') setHeroSupply(s, h, heroSupply(s, h) - 1);
        else if (b.cunningCost === 'xp') noAutoXp = true;
        var resA = commitBattle(s, h, id, b, out, { manual: false, noAutoXp: noAutoXp });
        if (resA.ok && resA.win && isNodeSupplied(s, s.heroes[h].node)) setHeroSupply(s, h, C.SUPPLY_MAX);
        return resA;
    }
    function engageManual(s, h, id, tactic, manualOut) {
        if (s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var hero = s.heroes[h];
        if (ADJ[hero.node].indexOf(id) < 0) return { ok: false, reason: 'far' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        var sm = nodeStepMeta(s, id, h), cost = sm.cost;
        if (s.ap[h] < cost) return { ok: false, reason: 'ap' };
        if (!manualOut || typeof manualOut !== 'object') return { ok: false, reason: 'arg' };
        if (sm.usedDiscount) s.hpd = (s.hpd || 0) | (1 << h);
        s.ap[h] -= cost;
        var b = battleParams(s, h, id, tactic);
        var pct = Number(manualOut.attritionPct);
        if (!isFinite(pct)) pct = manualOut.win ? 0.14 : 0.30;
        pct = Math.max(0.04, Math.min(0.55, pct));
        var out = { win: !!manualOut.win, ratio: isFinite(Number(manualOut.ratio)) ? Number(manualOut.ratio) : (b.def > 0 ? b.atk / b.def : Infinity), attritionPct: pct };
        if (manualOut.usedSupply) consumeSupply(s, h, manualOut.usedSupply);
        settleBattleMana(s, manualOut);
        var resM = commitBattle(s, h, id, b, out, { manual: true, grade: manualOut.grade || null, retreated: !!manualOut.retreated, savedPct: manualOut.savedPct || 0, flankCount: manualOut.flankCount || 0, regLoss: manualOut.regLoss || null, wipedTiers: manualOut.wipedTiers || null, lastStand: manualOut.lastStand || null });
        if (resM.ok && resM.win && isNodeSupplied(s, s.heroes[h].node)) setHeroSupply(s, h, C.SUPPLY_MAX);
        return resM;
    }

    function townAt(s, h) {
        var t = D.TOWNS.indexOf(s.heroes[h].node);
        return (t >= 0 && townOwned(s, t)) ? t : -1;
    }
    function resNeed(unit, n, townIdx) {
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
        var seasDisc = currentSeason(s).id === 'autumn' ? 0.10 : 0;
        var crsAdd = activeCrisis(s) === 'famine_year' ? 0.20 : 0;
        var d = 1 - C.HALL_DISC * hall(s, 'ties') - edDisc - seasDisc + crsAdd + (bastionTraitActive(s, 3) ? C.TRAIT_ESTRANGE_HIRE : 0);
        return Math.max(0.55, _rb.hire > 0 ? d - _rb.hire : d);
    }
    function hireGold(s, tier, n, townIdx) { return Math.ceil(n * D.UNITS[tier].cost * hireDiscount(s, townIdx)); }
    function hire(s, h, tier, n) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
        blendUnitXp(s, h, tier, prevN, n, 0);
        return { ok: true, cost: gold };
    }
    function hireAll(s, h) {
        if (!s || s.done) return { ok: false, reason: 'done', total: 0, hired: {} };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive', total: 0, hired: {} };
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
    function dwellingPrereq(s, t, tier) {
        var d = D.DWELLING[tier], town = s.towns[t];
        if (!d || !d.req) return null;
        if (d.req.dw && !town.dw[d.req.dw]) return { kind: 'dw', need: d.req.dw };
        if (d.req.th && townHall(s, t) < d.req.th) return { kind: 'th', need: d.req.th };
        if (d.req.hall && town.hall < d.req.hall) return { kind: 'hall', need: d.req.hall };
        return null;
    }
    function buildTownHall(s, t) {
        if (s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || !townOwned(s, t)) return { ok: false, reason: 'lost' };
        var lv = townHall(s, t);
        if (lv >= C.TOWN_HALL_MAX) return { ok: false, reason: 'max' };
        if (townBuiltToday(s, t)) return { ok: false, reason: 'day' };
        var c = townHallCost(s, t), lack = canPay(s, c.g, c.need);
        if (lack) return { ok: false, reason: lack === 'gold' ? 'gold' : 'res', res: lack };
        pay(s, c.g, c.need); s.towns[t].th = lv + 1; s.towns[t].bd = s.day;
        checkChapter1(s, 'build');
        return { ok: true, lvl: s.towns[t].th };
    }
    function buildDwellingAt(s, t, tier) {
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
        checkChapter1(s, 'build');
        return { ok: true };
    }
    function buildDwelling(s, h, tier) {
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away' };
        return buildDwellingAt(s, t, tier);
    }
    function hallCost(s, t) { return C.HALL_COST * (s.towns[t].hall + 1); }
    function buyHallAt(s, t) {
        if (s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || !townOwned(s, t)) return { ok: false, reason: 'lost' };
        var town = s.towns[t];
        if (town.hall >= C.HALL_MAX) return { ok: false, reason: 'max' };
        if (townBuiltToday(s, t)) return { ok: false, reason: 'day' };
        var key = D.RES_KEY[SPHERES[t]], c = hallCost(s, t);
        if (s.res[key] < c) return { ok: false, reason: 'res', res: key };
        s.res[key] -= c; town.hall++; town.bd = s.day;
        checkChapter1(s, 'build');
        return { ok: true, cost: c };
    }
    function buyHall(s, h) {
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var t = townAt(s, h);
        if (t < 0) return { ok: false, reason: 'away' };
        return buyHallAt(s, t);
    }
    function townFullyBuilt(s, t) {
        if (!(t >= 0 && t < 4)) return false;
        var town = s.towns[t];
        return townHall(s, t) >= C.TOWN_HALL_MAX && town.hall >= C.HALL_MAX && D.DWELLING_KEYS.every(function(k) { return !!town.dw[k]; });
    }
    function recommendBuild(s, t) {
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
    function clearEmptyTierMeta(s, h, tier, dropOath) {
        setUnitXp(s, h, tier, 0);
        if (dropOath && s.po && s.po.h === h && s.po.tier === tier) delete s.po;
        if (Array.isArray(s.nr)) {
            var nr = namedRegimentOf(s, h, tier);
            if (nr) {
                s.nr = s.nr.filter(function(r) { return r !== nr; });
                if (!s.nr.length) delete s.nr;
            }
        }
    }
    function migrateTierMeta(s, from, to, tier) {
        if (s.po && s.po.h === from && s.po.tier === tier) s.po.h = to;
        if (Array.isArray(s.nr)) {
            var nr = namedRegimentOf(s, from, tier);
            if (nr) {
                if (!namedRegimentOf(s, to, tier)) nr.h = to;
                else {
                    s.nr = s.nr.filter(function(r) { return r !== nr; });
                    if (!s.nr.length) delete s.nr;
                }
            }
        }
    }
    function transfer(s, from, to, tier, n) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(from >= 0 && from < 4) || !(to >= 0 && to < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, from) || isHeroCaptive(s, to)) return { ok: false, reason: 'captive' };
        n = Math.floor(Number(n));
        if (from === to || !(n >= 1) || !D.UNITS[tier]) return { ok: false, reason: 'arg' };
        if (s.heroes[from].node !== s.heroes[to].node) return { ok: false, reason: 'apart' };
        var have = s.heroes[from].army[tier] || 0;
        if (n > have) return { ok: false, reason: 'army' };
        var fromXp = unitXp(s, from, tier), toHave = s.heroes[to].army[tier] || 0;
        s.heroes[from].army[tier] = have - n; s.heroes[to].army[tier] = toHave + n;
        blendUnitXp(s, to, tier, toHave, n, fromXp);
        if (have - n <= 0) {
            setUnitXp(s, from, tier, 0);
            migrateTierMeta(s, from, to, tier);
        }
        return { ok: true };
    }
    function transferAll(s, from, to) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(from >= 0 && from < 4) || !(to >= 0 && to < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, from) || isHeroCaptive(s, to)) return { ok: false, reason: 'captive' };
        if (from === to || s.heroes[from].node !== s.heroes[to].node) return { ok: false, reason: 'apart' };
        D.UNIT_KEYS.forEach(function(k) {
            var n = s.heroes[from].army[k] || 0;
            if (n > 0) {
                var fromXp = unitXp(s, from, k), toHave = s.heroes[to].army[k] || 0;
                s.heroes[from].army[k] = 0; s.heroes[to].army[k] = toHave + n;
                blendUnitXp(s, to, k, toHave, n, fromXp);
                setUnitXp(s, from, k, 0);
                migrateTierMeta(s, from, to, k);
            }
        });
        return { ok: true };
    }

    // ---------- конец дня и недели ----------
    function perSphere(v) { if (Array.isArray(v)) return [0, 1, 2, 3].map(function(i) { return Math.max(0, Number(v[i]) || 0); }); var o = zeros(4); o[1] = Math.max(0, Number(v) || 0); return o; }
    function dayEnd(s, nextDay, input) {
        if (!s) return { shadows: zeros(4) };
        if (s.done) { s.day = String(nextDay); return { shadows: zeros(4) }; }
        input = input || {};
        var sl = perSphere(input.silent), hn = perSphere(input.honest), ov = perSphere(input.overdue), shadows = zeros(4);
        var prevDay = s.day;
        var rest = isRestDay(s, prevDay);
        var lzActive = !!(s.lz && s.lz.on);
        var protectedDay = rest || lzActive;
        var vowSilMult = activeDoctrine(s) === 'vow' ? 1.25 : 1;
        for (var f = 0; f < 4; f++) {
            shadows[f] = protectedDay ? 0 : Math.round((sl[f] * vowSilMult + 0.5 * hn[f] + ov[f]) * 100) / 100;
            s.fac[f].sh.push(shadows[f]); while (s.fac[f].sh.length > 7) s.fac[f].sh.shift();
        }
        if (lzActive) {
            s.lz.ld = prevDay;
            if (!rest) {
                s.lz.left = Math.max(0, s.lz.left - 1);
                if (s.lz.left === 0) s.lz.on = 0;
            }
        } else if (s.lz && s.lz.ld) {
            delete s.lz.ld;
        }
        if (s.deedsToday === 0) s.idle++; else s.idle = 0;
        for (var i = 0; i < 4; i++) s.ap[i] = Math.min(C.AP_CARRY + (hasAwakenedRelic(s, i, 'horn') ? 1 : 0), s.ap[i]);
        var inc = 0;
        for (var gt = 0; gt < 4; gt++) if (townOwned(s, gt))
            inc += (townIncome(s, gt) + (SPHERES[gt] === 'ties' ? C.HALL_GOLD * s.towns[gt].hall : 0)) * (s.sg[gt] > 0 ? C.SIEGE_TOLL : 1);
        inc += tickTradeRoutes(s);
        s.res.g += Math.round(inc);
        tickUpkeep(s);
        tickSupply(s);
        tickWounds(s);
        tickBloodContract(s, shadows, protectedDay);
        recordMirrorDayEnd(s, nextDay, shadows, protectedDay);
        var mineYield = C.MINE_DAY + (activePact(s) === 'tithe' ? C.PACT_TITHE_MINE : 0);
        for (var m = 0; m < 4; m++) if (s.own.charAt(D.MINES[m]) === '1') {
            var extraSteel = (m === 0 && activeBiome(s) === 'iron_bastion') ? 1 : 0;
            s.res[D.RES_KEY[SPHERES[m]]] += mineYield + extraSteel;
        }
        for (var q = 0; q < 4; q++) s.stk[q] = heroMotivated(s, q) ? Math.min(99, s.stk[q] + 1) : (protectedDay ? s.stk[q] : 0);
        if (activeDoctrine(s) === 'vow') {
            for (var vq = 0; vq < 4; vq++) if (s.stk[vq] >= 3 && !s.fac[vq].dead && facSum(s, vq) > 0) reduceShadow(s, vq, 0.5);
        }
        for (var w = 0; w < 4; w++) {
            if (s.stk[w] === C.WEAKEN_STREAK && !s.fac[w].dead) pushLog(s, 'Серия ' + C.WEAKEN_STREAK + ' дней дел «' + D.SPHERE_NAME[SPHERES[w]] + '»: «' + FAC[w].name + '» ослаблена на ' + Math.round(C.WEAKEN_STREAK_PCT * 100) + '%');
            if (s.stk[w] >= C.WEAKEN_STREAK) awardTrait(s, w, 'unbroken');
        }
        if (s.bp && !s.bp.on) s.bp.a = s.bp.b = 0;
        s.apDay = zeros(4); s.tasksToday = 0; s.deedsToday = 0; s.dc = zeros(4); s.gd = 0;
        for (var o = 0; o < 4; o++) if (s.ob[o] === 1) { s.ob[o] = 0; s.obb[o] = 0; }
        s.day = String(nextDay);
        delete s.eot;
        delete s.ord;
        delete s.evp;
        delete s.ud;
        delete s.mpd;
        delete s.hst;
        delete s.rly;
        delete s.opd;
        delete s.rdm;
        delete s.hpd;
        for (var bti = 0; bti < 4; bti++) delete s.towns[bti].bd;
        var curWeek = DAY_RE.test(String(nextDay)) ? weekKey(String(nextDay)) : String(nextDay);
        if (restArr(s).some(function(k) { return k < curWeek; })) s.rest = restArr(s).filter(function(k) { return k >= curWeek; });
        if (Array.isArray(s.lib)) for (var ft = 0; ft < 4; ft++) { var fd = s.lib[ft]; if (fd && dayDiff(fd, nextDay) >= C.FREE_DAYS) s.lib[ft] = 0; }
        tickRaidAndSiege(s);
        tickCaptivity(s, protectedDay);
        tickUltimatum(s, protectedDay);
        tickBargain(s, protectedDay);
        tickBlackConvoy(s);
        tickTrizna(s);
        if ((s.mp || 1) >= 2 && shadows[0] > 0 && !s.fac[0].dead && isHostile(s, FAC[0].bastion)) {
            var b0 = FAC[0].bastion, cap0 = NODES[b0].gar * 2;
            s.gar[b0] = Math.min(cap0, (s.gar[b0] || 0) + 6);
        }
        return { shadows: shadows };
    }

    function obeliskAt(s, h) { var id = s.heroes[h].node; return NODES[id].type === 'obelisk' ? SPHERES.indexOf(NODES[id].sphere) : -1; }
    function obeliskLeft(s, k) { return Math.max(0, D.OBELISK.NEED - (s.dc[k] - s.obb[k])); }
    function obeliskActivate(s, h) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var k = obeliskAt(s, h);
        if (k < 0) return { ok: false, reason: 'away' };
        if (s.ob[k] === 2) return { ok: false, reason: 'claimed' };
        if (s.ob[k] === 1) return { ok: false, reason: 'active' };
        s.ob[k] = 1; s.obb[k] = s.dc[k];
        pushLog(s, 'Обелиск «' + D.SPHERE_NAME[SPHERES[k]] + '»: сделай ' + D.OBELISK.NEED + ' дела сферы сегодня');
        return { ok: true };
    }
    function revealAround(s, id, radius) {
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
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var k = obeliskAt(s, h);
        if (k < 0) return { ok: false, reason: 'away' };
        if (s.ob[k] !== 1) return { ok: false, reason: s.ob[k] === 2 ? 'claimed' : 'idle' };
        if (obeliskLeft(s, k) > 0) return { ok: false, reason: 'left', left: obeliskLeft(s, k) };
        s.ob[k] = 2; s.res[D.RES_KEY[SPHERES[k]]] += D.OBELISK.RES; addXp(s, h, D.OBELISK.XP);
        revealAround(s, s.heroes[h].node, D.OBELISK.REVEAL);
        pushLog(s, 'Обелиск «' + D.SPHERE_NAME[SPHERES[k]] + '» отвечает: +' + D.OBELISK.RES + ' ' + D.RES_ICON[D.RES_KEY[SPHERES[k]]] + ', карта открыта');
        checkChapter1(s, 'obelisk');
        return { ok: true };
    }

    // ---------- новая карта-сезон ----------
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
        if (thArr.some(function(v) { return v > 0; })) lg.th = thArr;
        if (s.ug && typeof s.ug === 'object') {
            var ugCarry = {}, anyUg = false;
            (D.ARMY_UPGRADE_KEYS || []).forEach(function(uk) { if ((s.ug[uk] || 0) >= 2) { ugCarry[uk] = 1; anyUg = true; } });
            if (anyUg) lg.ug = ugCarry;
        }
        return lg;
    }
    function newMap(s, pactId, pillarName) {
        var won = !!(s.done && !s.imfail);
        var nextCyc = won ? (s.cyc || 0) + 1 : (s.cyc || 0), nextMp = (s.mp || 1) + 1;
        var opts = { cyc: nextCyc, mp: nextMp };
        if (typeof pactId === 'string' && D.PACTS && D.PACTS[pactId]) opts.pact = pactId;
        if (nextMp >= 2 && Array.isArray(D.BIOME_KEYS) && D.BIOME_KEYS.length) {
            opts.bio = D.BIOME_KEYS[(nextMp - 2) % D.BIOME_KEYS.length];
        }
        var n = newState(s.day, carryLegacy(s), opts);
        n.bk = s.bk || 0; n.gd = s.gd || 0;
        var curWkRest = DAY_RE.test(String(s.day)) ? weekKey(String(s.day)) : String(s.day);
        var keepRest = restArr(s).filter(function(k) { return k >= curWkRest; });
        if (keepRest.length) n.rest = keepRest;
        if (s.nemk > 0) n.nemk = s.nemk;
        if (Array.isArray(s.dtr) && s.dtr.length === 4) {
            var dtrCarry = s.dtr.map(function(v) { return v > 0 ? v - 1 : (v < 0 ? v + 1 : 0); });
            if (dtrCarry.some(Boolean)) n.dtr = dtrCarry;
        }
        if (Array.isArray(s.mw)) n.mw = s.mw.map(function(row) { return row.slice(); });
        if (s.mww > 0) n.mww = s.mww;
        if (s.ghw > 0) n.ghw = s.ghw;
        if (Array.isArray(s.tdn) && s.tdn.some(Boolean)) n.tdn = s.tdn.slice(0, 4);
        var candGh = (won || (s.wk || 0) >= 4) ? buildGhostSnapshot(s, pillarName) : null;
        var prevGh = (s.gh && typeof s.gh === 'object') ? Object.assign({}, s.gh, { beaten: 0 }) : null;
        if (candGh && (!prevGh || won || candGh.pow > prevGh.pow)) n.gh = candGh;
        else if (prevGh) n.gh = prevGh;
        var hof = Array.isArray(s.hof) ? s.hof.slice(-8) : [];
        if (won) {
            var result = s.victory || { wk: (s.wk || 0) + 1, d: s.day };
            var rec = { mp: s.mp || 1, wk: result.wk, cyc: s.cyc || 0, d: result.d };
            if (rec.wk <= seasonWeeks(s)) rec.ct = 1;
            var ap = activePact(s);
            if (ap) rec.p = ap;
            var title = bestHeroTitle(s);
            if (title) rec.ti = title;
            if (s.im) rec.im = 1;
            hof.push(rec);
            if (hof.length > 8) hof = hof.slice(-8);
        }
        if (hof.length) n.hof = hof;
        var pTxt = n.pact ? ' · пакт «' + D.PACTS[n.pact].name + '»' : '';
        var bMeta = biomeMeta(n), bTxt = bMeta ? (' · ' + bMeta.icon + ' ' + bMeta.name) : '';
        pushLog(n, 'Карта ' + n.mp + (n.cyc > (s.cyc || 0) ? ': пороки сильнее на ' + Math.round(C.CYC_K * 100 * n.cyc) + '%' : ': новый сезон') + bTxt + pTxt);
        return n;
    }
    function activeVows(s) {
        try {
            var h2 = (typeof globalThis !== 'undefined' && globalThis.NDHorizon2) || (typeof window !== 'undefined' && window.NDHorizon2);
            if (h2 && typeof h2.getActiveVows === 'function') return h2.getActiveVows((s && s.mp) || 1) || [];
        } catch (e) {}
        return [];
    }
    function hasVow(s, id) { return !!(s && (s.mp || 1) >= 2 && activeVows(s).indexOf(id) >= 0); }
    function seasonWeeks(s) { return hasVow(s, 'deadline') ? 10 : C.SEASON_WEEKS; }
    function seasonOver(s) { return s.done || s.wk >= seasonWeeks(s); }

    // ---------- лазарет и перемирие ----------
    function lazaretStart(s) {
        if (s.lz.on) return { ok: false, reason: 'on' };
        if (s.lz.left <= 0) return { ok: false, reason: 'none' };
        s.lz.on = 1; pushLog(s, 'Лазарет: тени не копятся, фракции затаились (' + s.lz.left + ' дн.)');
        return { ok: true };
    }
    function lazaretEnd(s) { if (!s.lz.on) return { ok: false, reason: 'off' }; s.lz.on = 0; return { ok: true }; }
    function declareTruce(s, f) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(f >= 0 && f < 4)) return { ok: false, reason: 'arg' };
        if (s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (s.lz.on) return { ok: false, reason: 'lazaret' };
        for (var i = 0; i < 4; i++) if (s.fac[i].truce) return { ok: false, reason: i === f ? 'already' : 'one' };
        s.fac[f].truce = 1; pushLog(s, 'Обет перемирия с «' + FAC[f].name + '»: неделя без срывов в сфере «' + D.SPHERE_NAME[FAC[f].sphere] + '»');
        return { ok: true };
    }
    function revokeTruce(s, f) { if (!s || s.done) return { ok: false, reason: 'done' }; if (!(f >= 0 && f < 4)) return { ok: false, reason: 'arg' }; if (!s.fac[f].truce) return { ok: false, reason: 'none' }; s.fac[f].truce = 0; return { ok: true }; }

    var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
    function msOfDay(day) { return Date.parse(day + 'T00:00:00Z'); }
    function dayAdd(day, n) { return new Date(msOfDay(day) + n * 86400000).toISOString().slice(0, 10); }
    function dayDiff(a, b) { return Math.round((msOfDay(b) - msOfDay(a)) / 86400000); }
    function weekKey(day) { return dayAdd(day, -((new Date(msOfDay(day)).getUTCDay() + 6) % 7)); }
    function restArr(s) { return Array.isArray(s.rest) ? s.rest : []; }
    function isRestDay(s, dayKey) { return restArr(s).indexOf(String(dayKey)) >= 0; }
    function restInWeek(s, dayKey) { var wk = weekKey(String(dayKey)); return restArr(s).filter(function(k) { return weekKey(k) === wk; }).length; }
    function restLeft(s, dayKey) { var d = dayKey || (s && s.day); return d ? Math.max(0, C.REST_PER_WEEK - restInWeek(s, d)) : 0; }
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
        while (s.rest.length > C.REST_MAX) s.rest.shift();
        pushLog(s, '🌙 Отдых ' + day + ' объявлен: день пройдёт без теней');
        return { ok: true };
    }
    function cancelRest(s, dayKey) {
        var day = String(dayKey || ''), i = restArr(s).indexOf(day);
        if (i < 0) return { ok: false, reason: 'none' };
        if (dayDiff(s.day, day) <= 0) return { ok: false, reason: 'past' };
        s.rest.splice(i, 1);
        pushLog(s, '🌙 Отдых ' + day + ' отменён');
        return { ok: true };
    }

    function turnEnded(s) { return s.eot === s.day; }
    function endTurn(s) {
        if (s.done) return { ok: false, reason: 'done' };
        var f, apLeft = 0, pendSh = 0;
        for (f = 0; f < 4; f++) apLeft += s.ap[f];
        var rest = isRestDay(s, s.day);
        var vowSilMult = activeDoctrine(s) === 'vow' ? 1.25 : 1;
        if (!s.lz.on && !rest) for (f = 0; f < 4; f++) pendSh += s.pend.s[f] * vowSilMult + 0.5 * s.pend.h[f] + s.pend.o[f];
        var taken = 0;
        s.log.forEach(function(l) { if (l.d === s.day && /взял: |освободил город|оплот взят|пала/.test(l.t)) taken++; });
        s.eot = s.day;
        return { ok: true, apLeft: apLeft, deeds: s.deedsToday, taken: taken, shadows: Math.round(pendSh * 10) / 10 };
    }

    function freedLeft(s, t, atDay) {
        var d = Array.isArray(s.lib) ? s.lib[t] : 0, day = atDay || s.day;
        return (typeof d === 'string' && DAY_RE.test(d) && DAY_RE.test(day)) ? Math.max(0, C.FREE_DAYS - dayDiff(d, day)) : 0;
    }

    function factionNodes(s, f) { var out = [], code = facCode(f); for (var i = 0; i < N; i++) if (s.own.charAt(i) === code) out.push(i); return out; }
    function fogAround(s, id, keep) {
        var seen = s.seen;
        [id].concat(ADJ[id]).forEach(function(i) { if (!keep(i) && seen.charAt(i) === '1') seen = strSet(seen, i, '0'); });
        s.seen = seen;
    }
    function playerSees(s, i) {
        if (s.own.charAt(i) === '1') return true;
        for (var h = 0; h < 4; h++) if (s.heroes[h].node === i || ADJ[s.heroes[h].node].indexOf(i) >= 0) return true;
        return false;
    }
    function factionTargets(s, f) {
        var code = facCode(f), out = [], seenC = {}, occ = {};
        s.heroes.forEach(function(h, hi) { if (!isHeroCaptive(s, hi)) occ[h.node] = true; });
        factionNodes(s, f).forEach(function(o) {
            ADJ[o].forEach(function(c) {
                if (seenC[c] || occ[c] || s.own.charAt(c) === code || c === LAIR) return;
                seenC[c] = true;
                var oc = s.own.charAt(c);
                if (oc !== '0' && oc !== '1') return;
                out.push(c);
            });
        });
        return out;
    }
    function weakestOf(s, list, rnd) {
        var best = null, bestDef = Infinity, tie = [];
        list.forEach(function(id) {
            var d = nodeDefense(s, id);
            if (d < bestDef) { bestDef = d; best = id; tie = [id]; }
            else if (d === bestDef) tie.push(id);
        });
        return tie.length > 1 ? tie[Math.floor(rnd() * tie.length)] : best;
    }
    function facCap(f, id) { return 2 * (id === FAC[f].bastion ? NODES[id].gar : NODES[id].type === 'town' ? C.FAC_TOWN_GAR : C.FAC_NODE_GAR); }
    function fortify(s, f, id, ev, why) {
        var cap = facCap(f, id);
        if (s.gar[id] >= cap) return false;
        s.gar[id] = Math.min(cap, s.gar[id] + C.FAC_FORT_GROW);
        ev.push({ f: f, kind: 'fortify', node: id, text: '«' + FAC[f].name + '» ' + why + ': гарнизон «' + NODES[id].name + '» ' + s.gar[id] });
        return true;
    }
    function facAttack(s, f, id, power, ev, counter) {
        var n = NODES[id], isTown = n.type === 'town', t = isTown ? SPHERES.indexOf(n.sphere) : -1;
        var def = nodeDefense(s, id);
        if (def > 0 && power / def <= C.FAC_RATIO) {
            if (isTown) s.sg[t] = 0;
            ev.push({ f: f, kind: 'repelled', node: id, text: 'Натиск «' + FAC[f].name + '» на «' + n.name + '» отбит (' + power + ' vs ' + def + ')' });
            return;
        }
        if (isTown) {
            s.sg[t]++;
            if (s.sg[t] >= C.SIEGE_WEEKS && (townsOwned(s) > 1 || s.im)) {
                var co = (Array.isArray(s.co) && s.co[t]) || 'hold';
                s.sg[t] = 0; s.own = strSet(s.own, id, facCode(f)); s.gar[id] = co === 'burn' ? 85 : C.FAC_TOWN_GAR;
                if (Array.isArray(s.co)) { s.co[t] = null; if (s.co.every(function(x) { return !x; })) delete s.co; }
                if (s.im && townsOwned(s) === 0) {
                    s.done = true; s.imfail = 1;
                    ev.push({ f: f, kind: 'fall', node: id, text: '💀 Железный Обет: пал последний город «' + n.name + '» — поражение карты (карточки и Зал Славы целы)' });
                } else if (co === 'burn') {
                    D.UNIT_KEYS.forEach(function(k) { s.towns[t].pool[k] = 0; });
                    ev.push({ f: f, kind: 'fall', node: id, text: '🔥 Арсенал «' + n.name + '» сожжён: город пал, но гарнизон врага лишь 85!' });
                } else if (co === 'underground') {
                    if (!Array.isArray(s.sc)) s.sc = [];
                    if (s.sc.indexOf(id) < 0) s.sc.push(id);
                    s.ugt = (s.ugt || 0) | (1 << t);
                    ev.push({ f: f, kind: 'fall', node: id, text: '🕯 Подполье «' + n.name + '»: город разведан, +15% силы при освобождении!' });
                } else {
                    ev.push({ f: f, kind: 'fall', node: id, text: '«' + FAC[f].name + '» взяла город «' + n.name + '»! Освободи его' });
                }
                if (Array.isArray(s.tg) && s.tg[t]) { s.tg[t] = null; if (s.tg.every(function(x) { return !x; })) delete s.tg; }
            } else ev.push({ f: f, kind: 'siege', node: id, text: 'Осада «' + n.name + '»: «' + FAC[f].name + '» (' + s.sg[t] + '/' + C.SIEGE_WEEKS + ', доход и прирост −' + Math.round((1 - C.SIEGE_TOLL) * 100) + '%)' + (townsOwned(s) <= 1 && !s.im ? ' — последний город не падёт' : '') });
            return;
        }
        var wasMine = s.own.charAt(id) === '1';
        s.own = strSet(s.own, id, facCode(f)); s.gar[id] = C.FAC_NODE_GAR;
        if (wasMine && !hasNemesisForFac(s, f)) spawnOrRankNemesis(s, f, id);
        if (FAC[f].id === 'distract') fogAround(s, id, function(i) { return playerSees(s, i); });
        ev.push({ f: f, kind: 'take', node: id, text: '«' + FAC[f].name + '» ' + (counter ? 'возвращает «' + n.name + '» (ответ на угрозу)' : 'заняла «' + n.name + '»') });
    }
    function neglectedSphere(apWk) { var k = 0; for (var i = 1; i < 4; i++) if (apWk[i] < apWk[k]) k = i; return k; }
    function threatPoint(s, f) {
        var code = facCode(f), owned = factionNodes(s, f), best = -1, bestCost = Infinity;
        s.heroes.forEach(function(h, hi) {
            if (isHeroCaptive(s, hi)) return;
            if (s.own.charAt(h.node) === code) return;
            if (!ADJ[h.node].some(function(c) { return s.own.charAt(c) === code; })) return;
            owned.forEach(function(o) {
                var sp = shortestPath(h.node, o);
                if (!sp) return;
                var cost = (ADJ[h.node].indexOf(o) >= 0 ? 0 : 10) + sp.cost + (o === FAC[f].bastion ? -0.5 : 0);
                if (cost < bestCost) { bestCost = cost; best = o; }
            });
        });
        return best;
    }
    function facPick(s, f, mine, rnd, apWk) {
        var pick = null;
        if (FAC[f].id === 'gloom' && mine.indexOf(D.TOWNS[2]) >= 0) pick = D.TOWNS[2];
        else if (FAC[f].id === 'distract') {
            var negl = mine.filter(function(id) { return NODES[id].sphere === SPHERES[neglectedSphere(apWk)]; });
            if (negl.length > 0) pick = weakestOf(s, negl, rnd);
        } else if (FAC[f].id === 'sloth') {
            var steel = mine.filter(function(id) { return NODES[id].type === 'mine' && NODES[id].sphere === 'body'; });
            if (steel.length > 0) pick = weakestOf(s, steel, rnd);
        }
        return pick || weakestOf(s, mine, rnd);
    }
    function factionTurn(s, f, ev, apWk, summary) {
        var F = FAC[f], fs = s.fac[f], sum = facSum(s, f), truce = fs.truce === 1, kept = truce && sum === 0, pl = planOf(s, f, apWk), n0 = ev.length;
        fs.truce = 0;
        if (kept) {
            awardTrait(s, f, 'oathkeeper');
            retreat(s, f, ev, 'Перемирие соблюдено: «' + F.name + '» отступает');
            if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: 'kept', node: -1 };
            return;
        }
        if (sum < C.FAC_MIN_SHADOW) {
            if (sum === 0) retreat(s, f, ev, '«' + F.name + '» теряет силу и отступает');
            if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: sum === 0 ? 'calm' : 'idle', node: -1 };
            return;
        }
        if (s.dp && s.dp[f] === 'bargain') {
            ev.push({ f: f, kind: 'broken', node: pl[1], why: 'bargain', text: '🌑 Тихая уступка: «' + F.name + '» остановила натиск без боя' });
            if (summary) summary[f] = ev[ev.length - 1];
            return;
        }
        var power = facPower(s, f, truce);
        if (pl[0] === PL_ATK || pl[0] === PL_TAKE) {
            var why = planBlock(s, f, pl[1]);
            if (!why) { facAttack(s, f, pl[1], power, ev, (fs.lost || []).indexOf(pl[1]) >= 0); if (summary && ev.length > n0) summary[f] = ev[ev.length - 1]; return; }
            var tmp = []; fortifyFallback(s, f, tmp);
            ev.push({ f: f, kind: 'broken', node: pl[1], why: why, text: 'План «' + F.name + '» на «' + NODES[pl[1]].name + '» сорван: ' + PLAN_WHY[why] + (tmp.length ? ', укрепляется' : '') });
            if (summary) summary[f] = ev[ev.length - 1];
            return;
        }
        if (pl[0] === PL_FORT && !(s.own.charAt(pl[1]) === facCode(f) && fortify(s, f, pl[1], ev, pl[1] === F.bastion ? 'укрепляется' : 'отвечает на угрозу'))) fortify(s, f, F.bastion, ev, 'укрепляется');
        if (summary) summary[f] = ev.length > n0 ? ev[ev.length - 1] : { f: f, kind: 'hold', node: -1 };
    }
    function fortifyFallback(s, f, ev) { var point = threatPoint(s, f); if (!(point >= 0 && fortify(s, f, point, ev, 'отвечает на угрозу'))) fortify(s, f, FAC[f].bastion, ev, 'укрепляется'); }
    function retreatNode(s, f) {
        var b = FAC[f].bastion, far = -1, best = -1;
        factionNodes(s, f).forEach(function(i) { if (i === b) return; var sp = shortestPath(b, i); if (sp && sp.cost > best) { best = sp.cost; far = i; } });
        return far;
    }
    function retreat(s, f, ev, text) {
        var far = retreatNode(s, f);
        if (far < 0) return;
        releaseNode(s, far);
        ev.push({ f: f, kind: 'retreat', node: far, text: text + ' («' + NODES[far].name + '» свободна)' });
    }
    var PL_ATK = 0, PL_TAKE = 1, PL_FORT = 2, PL_HOLD = 3;
    var PLAN_WHY = { hero: 'на узле герой', far: 'цель отрезана', owner: 'узел уже не свободен', gone: 'цели нет', bargain: 'тихая уступка (сделка)' };
    function planRnd(s, f, salt) { return mulberry32(hashStr(weekKey(s.day) + '|' + FAC[f].id + (salt || ''))); }
    function isPlan(p) { return Array.isArray(p) && p.length === 2 && p[0] >= 0 && p[0] <= 3 && (p[0] === PL_HOLD ? p[1] === -1 : p[1] >= 0 && p[1] < N); }
    function choosePlan(s, f, apWk) {
        var F = FAC[f], rnd = planRnd(s, f), cand = factionTargets(s, f);
        var mine = cand.filter(function(id) { return s.own.charAt(id) === '1'; });
        if (mine.length > 0) return [PL_ATK, facPick(s, f, mine, rnd, apWk || s.apWeek)];
        if (cand.length > 0) {
            var steel = F.id === 'sloth' ? cand.filter(function(id) { return NODES[id].type === 'mine' && NODES[id].sphere === 'body'; }) : [];
            return [PL_TAKE, weakestOf(s, steel.length > 0 ? steel : cand, rnd)];
        }
        var point = threatPoint(s, f);
        if (point >= 0 && s.gar[point] < facCap(f, point)) return [PL_FORT, point];
        return s.gar[F.bastion] < facCap(f, F.bastion) ? [PL_FORT, F.bastion] : [PL_HOLD, -1];
    }
    function planOf(s, f, apWk) { var fs = s.fac[f]; if (!isPlan(fs.pl)) fs.pl = choosePlan(s, f, apWk); return fs.pl; }
    function planWeek(s, apWk) { for (var f = 0; f < 4; f++) { if (s.fac[f].dead) delete s.fac[f].pl; else s.fac[f].pl = choosePlan(s, f, apWk); } return s; }
    function ensurePlans(s) {
        recoverBastions(s);
        for (var f = 0; f < 4; f++) if (s.fac[f].dead) delete s.fac[f].pl; else planOf(s, f);
        return s;
    }
    function planBlock(s, f, id) {
        if (!(id >= 0 && id < N) || id === LAIR) return 'gone';
        var o = s.own.charAt(id);
        if (o !== '0' && o !== '1') return 'owner';
        for (var h = 0; h < 4; h++) if (!isHeroCaptive(s, h) && s.heroes[h].node === id) return 'hero';
        var code = facCode(f);
        return ADJ[id].some(function(c) { return s.own.charAt(c) === code; }) ? '' : 'far';
    }
    function planFrom(s, f, id) { var code = facCode(f), out = -1; if (id >= 0) ADJ[id].forEach(function(c) { if (out < 0 && s.own.charAt(c) === code) out = c; }); return out; }
    function planCounter(s, f) {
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
        if (fs.pl && fs.pl[0] === PL_FORT && s.own.charAt(fs.pl[1]) !== code) {
            var np = s.gar[FAC[f].bastion] < facCap(f, FAC[f].bastion) ? [PL_FORT, FAC[f].bastion] : [PL_HOLD, -1];
            if (fs.pl[0] !== np[0] || fs.pl[1] !== np[1]) {
                fs.pl = np;
                pushLog(s, '«' + FAC[f].name + '» меняет план: ' + (np[0] === PL_FORT ? 'укрепляет «' + NODES[np[1]].name + '»' : 'целей нет'));
            }
        }
    }
    function weekShadows(s, f) {
        var n = Math.max(0, Math.min(7, dayDiff(weekKey(s.day), s.day))), sh = s.fac[f].sh, t = 0;
        for (var i = Math.max(0, sh.length - n); i < sh.length; i++) t += sh[i];
        if (!s.lz.on && !isRestDay(s, s.day)) t += s.pend.s[f] + 0.5 * s.pend.h[f] + s.pend.o[f];
        return Math.round(t * 10) / 10;
    }
    function planThreshold(s, f, def, truce, stk) {
        var tMax = Math.ceil((C.SHADOW_CAP - 1) / shadowK(s) - 1e-9), T;
        if (!(def > 0)) return 0;
        for (T = 1; T <= tMax; T++) if (powerAt(s, f, T, truce, stk) / def > C.FAC_RATIO) return T - 1;
        return Infinity;
    }
    function daysToMonday(s) { return 7 - Math.max(0, Math.min(6, dayDiff(weekKey(s.day), s.day))); }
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
    function forecastOne(v, f, sgAdd) {
        var fs = v.fac[f]; if (!fs || fs.dead) return null;
        var pl = planOf(v, f), id = pl[1], T = weekShadows(v, f), truce = fs.truce === 1, mon = dayAdd(weekKey(v.day), 7);
        var stk = daysToMonday(v) === 1 ? (heroMotivated(v, f) ? Math.min(99, v.stk[f] + 1) : (isRestDay(v, v.day) || v.lz.on ? v.stk[f] : 0)) : v.stk[f];
        var o = { f: f, kind: pl[0], node: id, T: T, truce: truce ? 1 : 0, def: id >= 0 ? nodeDefense(v, id, mon) : 0, thr: 0, power: powerAt(v, f, T, truce && T > 0, stk), out: '', why: '', from: -1, back: retreatNode(v, f),
            counter: (fs.lost || []).indexOf(id) >= 0 ? 1 : 0, fx: 0, fxThr: 0, fxOut: '' };
        var atk = pl[0] === PL_ATK || pl[0] === PL_TAKE;
        if (atk) { o.why = planBlock(v, f, id); o.from = planFrom(v, f, id); o.thr = planThreshold(v, f, o.def, truce, stk); }
        if (v.lz.on && v.lz.left > daysToMonday(v)) o.out = 'lazaret';
        else if (T === 0) o.out = 'retreat';
        else if (T < C.FAC_MIN_SHADOW) o.out = 'idle';
        else if (v.dp && v.dp[f] === 'bargain') { o.out = 'broken'; o.why = 'bargain'; }
        else if (pl[0] === PL_FORT) o.out = 'fortify';
        else if (pl[0] === PL_HOLD) o.out = 'hold';
        else if (o.why) o.out = 'broken';
        else o.out = (o.def > 0 && o.power / o.def <= C.FAC_RATIO) ? 'repel' : 'pass';
        if (atk && v.own.charAt(id) === '1' && NODES[id].type !== 'town') {
            o.fx = fxOn(v, id) ? 2 : 1;
            var d2 = o.fx === 1 ? nodeDefense(Object.assign({}, v, { fx: (Array.isArray(v.fx) ? v.fx : []).concat([id]) }), id, mon) : o.def;
            o.fxThr = planThreshold(v, f, d2, truce, stk);
            o.fxOut = o.power / d2 <= C.FAC_RATIO ? 'repel' : 'pass';
        }
        if (atk && NODES[id] && NODES[id].type === 'town' && v.own.charAt(id) === '1') { var tt = SPHERES.indexOf(NODES[id].sphere); o.siege = v.sg[tt] + 1 + (sgAdd[id] || 0); o.falls = o.out === 'pass' && o.siege >= C.SIEGE_WEEKS && (townsOwned(v) > 1 || !!v.im) ? 1 : 0; }
        return o;
    }
    function fxOn(s, id) { return Array.isArray(s.fx) && s.fx.indexOf(id) >= 0; }
    function fortifyNode(s, id) {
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
        var seasonGrow = currentSeason(s).id === 'spring' ? 1.08 : 1;
        if (!Array.isArray(s.lw)) s.lw = [];
        if (s.lw.length < C.SEASON_WEEKS) s.lw.push(5 - lairsLeft(s));
        s.wk++;
        var mindHallEff = hall(s, 'mind') * (heroTrust(s, 1) <= -2 ? 0.5 : 1);
        var grow = (1 + C.HALL_GROW * mindHallEff) * seasonGrow;
        var apWk = s.apWeek.slice(0);
        for (var t = 0; t < 4; t++) {
            if (!townOwned(s, t)) continue;
            var edGrow = regionEdict(s, t) === 'levy' ? C.EDICT_LEVY_GROW : (regionEdict(s, t) === 'tax' ? C.EDICT_TAX_GROW : 1);
            var fgr = (C.GROW_FLOOR + (1 - C.GROW_FLOOR) * Math.min(1, s.apWeek[t] / C.GROW_AP_FULL)) * (s.sg[t] > 0 ? C.SIEGE_TOLL : 1) * edGrow;
            D.UNIT_KEYS.forEach(function(k) {
                if (k !== 't1' && !s.towns[t].dw[k]) return;
                if (k === 't7' && s.wk % 2 !== 0) return;
                var base = C.POOL_GROW[k], add = base === 1 ? (fgr * grow >= 0.5 ? 1 : 0) : Math.floor(base * fgr * grow);
                if (add > 0) s.towns[t].pool[k] = Math.min(C.POOL_CAP[k], (s.towns[t].pool[k] || 0) + add);
            });
        }
        s.apWeek = zeros(4);
        if (s.wk % C.SEASON_WEEKS === 0) { s.lz.left = C.LAZARET_DAYS; }
        var summary = [null, null, null, null];
        if (s.done) return { events: ev, summary: summary };
        if (!s.lz.on) {
            for (var f = 0; f < 4; f++) { if (s.done) break; if (s.fac[f].dead) summary[f] = { f: f, kind: 'dead' }; else factionTurn(s, f, ev, apWk, summary); }
            if (!s.done && bastionTraitActive(s, 1)) {
                var fogId = -1;
                for (var mi = 14; mi >= 9; mi--) {
                    if (s.own.charAt(mi) === '0' && s.seen.charAt(mi) === '1' && !playerSees(s, mi)) { fogId = mi; break; }
                }
                if (fogId >= 0) s.seen = strSet(s.seen, fogId, '0');
            }
        } else for (var f2 = 0; f2 < 4; f2++) { s.fac[f2].truce = 0; summary[f2] = { f: f2, kind: s.fac[f2].dead ? 'dead' : 'lazaret' }; }
        for (var tt = 0; tt < 4; tt++) {
            if (!ADJ[D.TOWNS[tt]].some(function(a) { return facOf(s.own.charAt(a)) >= 0; })) s.sg[tt] = 0;
            if (!s.sg[tt] && s.co) s.co[tt] = null;
        }
        if (s.co && !s.co.some(Boolean)) delete s.co;
        for (var f3 = 0; f3 < 4; f3++) s.fac[f3].lost = [];
        delete s.fx;
        delete s.wd;
        delete s.dp;
        delete s.dp2;
        delete s._dp;
        delete s.sc;
        resolveBargainWeekEnd(s);
        delete s.brgd;
        if (s._brgpFresh === s.day) delete s._brgpFresh;
        else delete s.brgp;
        delete s.bp;
        if (!s.done) {
            tickCrisis(s);
            planWeek(s, apWk);
            spawnEvents(s);
            spawnMercs(s);
            spawnBlackConvoy(s);
            checkChapter1(s, 'weekEnd');
        } else delete s.bcv;
        ev.forEach(function(e) { pushLog(s, e.text); });
        return { events: ev, summary: summary };
    }

    var SCOPED_ORD = ['march', 'drill', 'supply', 'purge'];
    var GLOBAL_ORD = ['convoy', 'watch', 'raid', 'muster'];
    function parseOrder(code) {
        var p = String(code || '').split(':'), kind = p[0], sp = p.length > 1 ? parseInt(p[1], 10) : -1;
        return { kind: kind, sp: (sp >= 0 && sp < 4) ? sp : -1 };
    }
    function pop4(m) { return ((m & 1) ? 1 : 0) + ((m & 2) ? 1 : 0) + ((m & 4) ? 1 : 0) + ((m & 8) ? 1 : 0); }
    function raidActive(s) { return !!(s.ord && s.ord.d === s.day && s.ord.k === 'raid' && s.ord.n >= 2 && !s.ord.f); }
    function reduceShadow(s, f, amt) {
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
    function offerOrders(s) {
        if (s.ord && s.ord.d === s.day && Array.isArray(s.ord.o) && s.ord.o.length === 3) return s.ord.o.slice();
        var minSp = 0;
        for (var i = 1; i < 4; i++) if (s.apWeek[i] < s.apWeek[minSp]) minSp = i;
        var fcs = planForecasts(s), topFac = -1, topP = -1;
        for (var f = 0; f < 4; f++) {
            if (s.fac[f].dead || !fcs[f]) continue;
            var sc = fcs[f].power + fcs[f].T * 10;
            if (sc > topP) { topP = sc; topFac = f; }
        }
        if (topFac < 0) {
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
    function onOrderDeed(s, spIdx) {
        if (!s.ord || s.ord.d !== s.day || !s.ord.k || s.ord.f) return false;
        var o = s.ord, p = parseOrder(o.k);
        o.m = (o.m || 0) | (1 << spIdx);
        var sc = pop4(o.m);
        if (p.kind === 'march') {
            if (spIdx !== p.sp) return false;
            o.n = 1; o.f = 1;
            var marchH = isHeroCaptive(s, p.sp) ? captiveInfo(s).to : p.sp;
            if (s.apDay[marchH] < C.AP_CAP_DAY && s.ap[marchH] < C.AP_CAP_DAY) { s.ap[marchH]++; s.apDay[marchH]++; s.apWeek[marchH]++; }
            return true;
        }
        if (p.kind === 'drill') {
            if (spIdx !== p.sp || o.n >= 3) return false;
            o.n++; addXp(s, isHeroCaptive(s, p.sp) ? captiveInfo(s).to : p.sp, 1);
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

    var CHAIN_LS_KEY = 'nd_c3_chains_v1';
    function ensureChainBag(s) {
        if (!s) return { pending: {}, promId: '', promChoice: 'b' };
        if (s._evc && typeof s._evc === 'object') return s._evc;
        var sig = (s.mp || 1) + ':' + (s.cyc || 0);
        var bag = { dayMp: sig, pending: {}, promId: '', promChoice: 'b' };
        try {
            if (typeof localStorage !== 'undefined' && localStorage.getItem) {
                var raw = localStorage.getItem(CHAIN_LS_KEY);
                if (raw) {
                    var parsed = JSON.parse(raw);
                    if (parsed && parsed.dayMp === sig && parsed.pending && typeof parsed.pending === 'object') {
                        bag.pending = parsed.pending;
                        if (typeof parsed.promId === 'string') bag.promId = parsed.promId;
                        if (parsed.promChoice === 'a' || parsed.promChoice === 'b') bag.promChoice = parsed.promChoice;
                    }
                }
            }
        } catch (e) {}
        try { Object.defineProperty(s, '_evc', { value: bag, enumerable: false, writable: true, configurable: true }); } catch (e) { s._evc = bag; }
        return bag;
    }
    function saveChainBag(s) {
        if (!s || !s._evc) return;
        try {
            if (typeof localStorage !== 'undefined' && localStorage.setItem) {
                localStorage.setItem(CHAIN_LS_KEY, JSON.stringify({
                    dayMp: (s.mp || 1) + ':' + (s.cyc || 0),
                    pending: s._evc.pending || {},
                    promId: s._evc.promId || '',
                    promChoice: s._evc.promChoice || 'b'
                }));
            }
        } catch (e) {}
    }
    function resetChains() {
        try {
            if (typeof localStorage !== 'undefined' && localStorage.removeItem) localStorage.removeItem(CHAIN_LS_KEY);
        } catch (e) {}
    }
    function findAnyEventById(id) {
        if (!id) return null;
        if (D.CHAIN_BY_ID && D.CHAIN_BY_ID[id]) return D.CHAIN_BY_ID[id];
        if (Array.isArray(D.CHRONICLE_EVENTS)) {
            for (var i = 0; i < D.CHRONICLE_EVENTS.length; i++) if (D.CHRONICLE_EVENTS[i] && D.CHRONICLE_EVENTS[i].id === id) return D.CHRONICLE_EVENTS[i];
        }
        if (Array.isArray(D.EVENTS)) {
            for (var j = 0; j < D.EVENTS.length; j++) if (D.EVENTS[j] && D.EVENTS[j].id === id) return D.EVENTS[j];
        }
        return null;
    }
    function activeEventFor(s, nodeId, baseIdx) {
        var baseEv = D.EVENTS[baseIdx] || null;
        if (!baseEv) return null;
        var n = NODES[nodeId], sp = (n && n.sphere) || 'body';
        var bag = ensureChainBag(s);
        var q = bag.pending && bag.pending[sp];
        var curWk = Number(s.wk) || 0;
        if (q && q.id && D.CHAIN_BY_ID && D.CHAIN_BY_ID[q.id] && curWk >= (q.readyWk || 1)) {
            return D.CHAIN_BY_ID[q.id];
        }
        if (s._forceBaseEvents || ((s.mp || 1) === 1 && (s.cyc || 0) === 0 && curWk <= 1)) {
            return baseEv;
        }
        var ch = Array.isArray(D.CHRONICLE_EVENTS) ? D.CHRONICLE_EVENTS : [];
        if (!ch.length) return baseEv;
        var mp = s.mp || 1;
        var eligible = ch.filter(function(ce) {
            return ce && (!ce.sphere || ce.sphere === sp) && (!ce.minMap || mp >= ce.minMap);
        });
        if (!eligible.length) return baseEv;
        var pool = [baseEv].concat(eligible);
        var rnd = mulberry32(hashStr(mp + '|' + (s.cyc || 0) + '|' + curWk + '|' + nodeId + '|' + baseIdx + '|cev'));
        return pool[Math.floor(rnd() * pool.length)] || baseEv;
    }
    function maybeQueueNextChain(s, sp, ev, choice) {
        if (!s || !sp || !ev || !ev.id || !D.CHAIN_TRIGGERS) return null;
        var trig = D.CHAIN_TRIGGERS[ev.id];
        var nextId = trig && trig[choice];
        if (!nextId || !D.CHAIN_BY_ID || !D.CHAIN_BY_ID[nextId]) return null;
        var bag = ensureChainBag(s);
        bag.pending[sp] = { id: nextId, readyWk: (Number(s.wk) || 0) + 1 };
        saveChainBag(s);
        return D.CHAIN_BY_ID[nextId];
    }
    function activePromiseEvent(s) {
        if (!s || !s.evp) return null;
        var bag = ensureChainBag(s);
        if (bag.promId) {
            var hit = findAnyEventById(bag.promId);
            if (hit) return hit;
        }
        return D.EVENTS[s.evp.id] || null;
    }
    function getEventChains(s) {
        var bag = ensureChainBag(s);
        return Object.assign({}, bag.pending || {});
    }

    function eventAt(s, nodeId) {
        if (!Array.isArray(s.ev) || !D.EVENTS.length) return null;
        for (var i = 0; i < s.ev.length; i++) {
            var p = s.ev[i];
            if (p && p[0] === nodeId && D.EVENTS[p[1]]) return { pos: i, node: nodeId, idx: p[1], ev: activeEventFor(s, nodeId, p[1]) };
        }
        return null;
    }
    function spawnEvents(s) {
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
    function applyEventEff(s, h, nodeId, eff) {
        if (!eff || typeof eff !== 'object') return;
        var n = NODES[nodeId], sp = n && n.sphere ? n.sphere : SPHERES[h], spIdx = SPHERES.indexOf(sp);
        if (eff.g > 0) s.res.g += eff.g;
        if (eff.r > 0) s.res[D.RES_KEY[sp]] += eff.r;
        if (eff.u && typeof eff.u === 'object') {
            D.UNIT_KEYS.forEach(function(k) {
                if (eff.u[k] > 0) {
                    var prevN = s.heroes[h].army[k] || 0;
                    s.heroes[h].army[k] = prevN + eff.u[k];
                    blendUnitXp(s, h, k, prevN, eff.u[k], 0);
                }
            });
        }
        if (eff.xp > 0) addXp(s, h, eff.xp);
        if (eff.sh > 0 && spIdx >= 0) reduceShadow(s, spIdx, eff.sh);
        if (eff.def > 0 && nodeId !== LAIR && NODES[nodeId].type !== 'town' && !isHostile(s, nodeId)) {
            if (s.own.charAt(nodeId) === '0') s.own = strSet(s.own, nodeId, '1');
            if (!fxOn(s, nodeId) && (Array.isArray(s.fx) ? s.fx.length : 0) < C.PLAN_FX_MAX) s.fx = (Array.isArray(s.fx) ? s.fx : []).concat([nodeId]);
        }
        if (eff.rev > 0) revealAround(s, nodeId, eff.rev);
    }
    function canResolveEvent(s, h, choice) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var hero = s.heroes[h], found = eventAt(s, hero.node);
        if (!found) return { ok: false, reason: 'none' };
        var opt = choice === 'a' ? found.ev.a : (choice === 'b' ? found.ev.b : null);
        if (!opt) return { ok: false, reason: 'arg' };
        var n = NODES[hero.node], sp = n.sphere || SPHERES[h], rk = D.RES_KEY[sp];
        var cost = opt.cost || {};
        if (cost.ap > 0 && s.ap[h] < cost.ap) return { ok: false, reason: 'ap' };
        if (cost.g > 0 && s.res.g < cost.g) return { ok: false, reason: 'gold' };
        if (cost.r > 0 && s.res[rk] < cost.r) return { ok: false, reason: 'res' };
        return { ok: true, ev: found.ev, choice: choice, node: hero.node, sphere: sp, promise: !!opt.promise };
    }
    function resolveEvent(s, h, choice, opts) {
        if (opts && opts.dryRun) return canResolveEvent(s, h, choice);
        if (s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
        var bagR = ensureChainBag(s);
        if (bagR.pending && bagR.pending[sp] && bagR.pending[sp].id === found.ev.id) {
            delete bagR.pending[sp];
            saveChainBag(s);
        }
        if (opt.promise) {
            s.evp = { s: spIdx, n: hero.node, id: found.idx };
            bagR.promId = found.ev.id;
            bagR.promChoice = choice;
            saveChainBag(s);
            pushLog(s, 'Обещание «' + found.ev.title + '»: сделай дело сферы «' + D.SPHERE_NAME[sp] + '» сегодня');
            return { ok: true, promise: true, ev: found.ev, choice: choice, node: hero.node, sphere: sp };
        }
        applyEventEff(s, h, hero.node, opt.eff);
        var nextCh = maybeQueueNextChain(s, sp, found.ev, choice);
        pushLog(s, 'Событие «' + found.ev.title + '»: ' + opt.label + (nextCh ? ' (продолжение на след. неделе)' : ''));
        return { ok: true, promise: false, ev: found.ev, choice: choice, node: hero.node, eff: opt.eff, sphere: sp, chainNext: nextCh ? nextCh.id : null };
    }
    function onPromiseDeed(s, spIdx) {
        if (!s.evp || s.evp.s !== spIdx) return false;
        var ev = activePromiseEvent(s);
        var bagP = ensureChainBag(s);
        var pChoice = bagP.promChoice || 'b';
        bagP.promId = '';
        if (!ev || !ev.b || !ev.b.eff) { saveChainBag(s); delete s.evp; return false; }
        var promH = isHeroCaptive(s, spIdx) ? captiveInfo(s).to : spIdx;
        applyEventEff(s, promH, s.evp.n, ev.b.eff);
        var nextCh = maybeQueueNextChain(s, SPHERES[spIdx], ev, pChoice);
        saveChainBag(s);
        pushLog(s, 'Обещание выполнено: «' + ev.title + '» — награда получена' + (nextCh ? ' (продолжение на след. неделе)' : ''));
        delete s.evp;
        return true;
    }

    function mondayRitual(s, summary) {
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

        var fcs = planForecasts(s), ranked = [];
        for (var f = 0; f < 4; f++) {
            var fc = fcs[f];
            if (!fc || fc.why) continue;
            var mine = fc.kind === PL_ATK && fc.node >= 0 && s.own.charAt(fc.node) === '1';
            var fragile = mine && fc.thr <= fc.T;
            var realSiege = fc.out === 'pass' && !!fc.siege;
            var sc = (fc.falls ? 1000 : 0) + (realSiege ? 400 : 0) + (fc.out === 'pass' ? 200 : 0) + (fragile ? 120 : 0) + (mine ? 50 : 0) + fc.T * 10;
            if (fc.out === 'pass' || fragile || (mine && fc.T >= 1)) ranked.push({ fc: fc, sc: sc });
        }
        ranked.sort(function(a, b) { return b.sc - a.sc || a.fc.f - b.fc.f; });

        var echoRisk = null, topFc = ranked.length ? ranked[0].fc : null;
        if (topFc) {
            var Fr = FAC[topFc.f], nn = NODES[topFc.node].name;
            if (topFc.falls) echoRisk = 'Главный риск: «' + Fr.name + '» возьмёт город «' + nn + '» — укрепи рубеж или закрой дела «' + D.SPHERE_NAME[Fr.sphere] + '»';
            else if (topFc.out === 'pass' && topFc.siege) echoRisk = 'Главный риск: «' + Fr.name + '» осадит город «' + nn + '»';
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

        var action = { kind: 'map' };
        if (!s.done) {
            var fxFullRit = Array.isArray(s.fx) && s.fx.length >= C.PLAN_FX_MAX;
            for (var ri = 0; ri < ranked.length; ri++) {
                var rf = ranked[ri].fc;
                if (!fxFullRit && rf.fx === 1 && (rf.out === 'pass' || rf.thr <= rf.T + 1)) {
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

    function heroStance(s, h) {
        if (!s || !Array.isArray(s.st) || !(h >= 0 && h < 4)) return 'normal';
        var v = s.st[h];
        return (D.HERO_STANCES && D.HERO_STANCES[v]) ? v : 'normal';
    }
    function adjEnemyFac(s, nodeId) {
        if (!(nodeId >= 0 && nodeId < N)) return -1;
        for (var i = 0; i < ADJ[nodeId].length; i++) {
            var nb = ADJ[nodeId][i], pf = facOf(s.own.charAt(nb));
            if (pf >= 0 && !s.fac[pf].dead) return nb;
        }
        return -1;
    }
    function setHeroStance(s, h, stance) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
    function isFortifiedTarget(id, s) {
        if (!(id >= 0 && id < N)) return false;
        var t = NODES[id].type;
        if (t === 'bastion' || t === 'town' || t === 'lair') return true;
        return !!(s && activeBiome(s) === 'iron_bastion' && (id === 4 || id === 12 || id === 20 || id === 28));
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
        if (!s || s.done || !(h >= 0 && h < 4) || isHeroCaptive(s, h)) return false;
        if (!isFortifiedTarget(id, s) || !isHostile(s, id)) return false;
        if (ADJ[s.heroes[h].node].indexOf(id) < 0) return false;
        return !siegeAt(s, id);
    }
    function startSiege(s, h, id, engine) {
        if (!canSiege(s, h, id)) return { ok: false, reason: siegeAt(s, id) ? 'already' : 'target' };
        if (s.ap[h] < C.SIEGE_AP_COST) return { ok: false, reason: 'ap' };
        var eq = (typeof engine === 'string' && D.SIEGE_ENGINES && D.SIEGE_ENGINES[engine]) ? engine : 'ram';
        s.ap[h] -= C.SIEGE_AP_COST;
        clearHeroSieges(s, h);
        if (!s.bs) s.bs = {};
        var instantRam = (activeBiome(s) === 'iron_bastion' || (h === 1 && heroTrust(s, 1) >= 2)) ? 1 : 0;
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
    function tickRaidAndSiege(s) {
        if (!s || s.done) return;
        var raidedFac = {};
        for (var h = 0; h < 4; h++) {
            if (isHeroCaptive(s, h) || heroStance(s, h) !== 'raid') continue;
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
            var now = weakenedGar(was, fl, 1 - C.STANCE_RAID_WEAK);
            if (now < was) s.gar[nb] = now;
            pushLog(s, '🔥 Налёт ' + D.HERO_NAME[SPHERES[h]] + ': +' + C.STANCE_RAID_GOLD + ' 💰' + (now < was ? ', гарнизон «' + NODES[nb].name + '» −' + (was - now) : ''));
        }
        if (s.bs && typeof s.bs === 'object') {
            var sWeak = (currentSeason(s).id === 'winter' ? 0.12 : C.SIEGE_DAILY_WEAK) + (activeBiome(s) === 'frost_march' ? 0.03 : 0) + (_rb.siegeBonus || 0);
            Object.keys(s.bs).forEach(function(k) {
                var id = parseInt(k, 10), sg = s.bs[k];
                if (!sg || !(sg.h >= 0 && sg.h < 4) || isHeroCaptive(s, sg.h) || !isHostile(s, id) || ADJ[s.heroes[sg.h].node].indexOf(id) < 0) {
                    delete s.bs[k];
                    return;
                }
                sg.d = Math.min(14, (sg.d || 0) + 1);
                if (sg.d >= C.SIEGE_RAM_DAYS) sg.ram = 1;
                var orig = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
                var engExtra = (sg.h === 1 && heroSpec(s, 1) === 'b' && s.heroes[1].sk > 0) ? (0.04 * s.heroes[1].sk) : 0;
                var floor = Math.round(orig * C.WEAKEN_GAR_FLOOR), was2 = s.gar[id];
                var now2 = weakenedGar(was2, floor, 1 - Math.min(0.45, sWeak + engExtra));
                if (now2 < was2) s.gar[id] = now2;
                var eqMeta = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[sg.eq || 'ram']) || { name: 'Таран' };
                pushLog(s, '⛺ Осада «' + NODES[id].name + '» (день ' + sg.d + '): ' + (sg.ram ? (eqMeta.name + ' готов') : 'измор') + (now2 < was2 ? ', гарнизон −' + (was2 - now2) : ''));
            });
            if (!Object.keys(s.bs).length) delete s.bs;
        }
    }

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
        if (regIdx === 2 && v === 'guard' && heroTrust(s, 2) <= -2) return null;
        return (D.EDICTS && D.EDICTS[v]) ? v : null;
    }
    function setEdict(s, regIdx, edictId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(regIdx >= 0 && regIdx < 4)) return { ok: false, reason: 'arg' };
        if (!edictUnlocked(s, regIdx)) return { ok: false, reason: 'locked' };
        if (edictId !== null && (!D.EDICTS || !D.EDICTS[edictId])) return { ok: false, reason: 'arg' };
        if (regIdx === 2 && edictId === 'guard' && heroTrust(s, 2) <= -2) return { ok: false, reason: 'rift' };
        var arr = Array.isArray(s.ed) ? s.ed.slice(0, 4) : [null, null, null, null];
        while (arr.length < 4) arr.push(null);
        arr[regIdx] = edictId;
        if (arr.every(function(v) { return !v; })) delete s.ed;
        else s.ed = arr;
        pushLog(s, '📜 Провинция «' + D.SPHERE_NAME[SPHERES[regIdx]] + '»: ' + (edictId ? 'указ «' + D.EDICTS[edictId].name + '»' : 'указ снят'));
        return { ok: true, edict: edictId };
    }

    function diploState(s, f) { return (s && s.dp && s.dp[f]) || null; }
    function hasDiplo(s, f, kind) {
        if (!s) return false;
        if (s.dp && s.dp[f] === kind) return true;
        return !!(s._dp && s._dp[f] && s._dp[f][kind]);
    }
    function markDiplo(s, f, kind) {
        if (!s) return;
        if (!s._dp) {
            try { Object.defineProperty(s, '_dp', { value: {}, enumerable: false, writable: true, configurable: true }); }
            catch (e) { s._dp = {}; }
        }
        if (!s._dp[f]) s._dp[f] = {};
        if (s.dp && s.dp[f]) s._dp[f][s.dp[f]] = 1;
        s._dp[f][kind] = 1;
    }
    function diploCanAct(s, f) {
        var st = diploState(s, f);
        if (!st) return true;
        if (st === 'bargain') return false;
        return !!(heroTrust(s, 3) >= 2 && !s.dp2);
    }
    function diploCost(s, kind) {
        var sk = (s && s.heroes && s.heroes[3]) ? (s.heroes[3].sk || 0) : 0;
        var mult = Math.max(0.4, 1 - C.DIPLO_SKILL_DISC * sk) * (heroTrust(s, 3) >= 2 ? 0.80 : 1) * (activeDoctrine(s) === 'iron' ? 1.50 : 1);
        var spyDisc = (heroSpec(s, 3) === 'b' && sk > 0) ? (5 * sk) : 0;
        if (kind === 'sabotage') return { g: Math.max(5, Math.ceil(C.DIPLO_SAB_GOLD * mult) - spyDisc), 'in': Math.max(1, Math.ceil(C.DIPLO_SAB_IN * mult)) };
        if (kind === 'provoke') return { g: Math.max(5, Math.ceil(C.DIPLO_PROV_GOLD * mult) - spyDisc), 'in': 0 };
        return { g: 0, 'in': 0 };
    }
    function diploSabotage(s, f) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(f >= 0 && f < 4) || s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (!diploCanAct(s, f)) return { ok: false, reason: 'used' };
        var c = diploCost(s, 'sabotage');
        if (s.res.g < c.g) return { ok: false, reason: 'gold' };
        if (s.res['in'] < c['in']) return { ok: false, reason: 'res', res: 'in' };
        s.res.g -= c.g; s.res['in'] -= c['in'];
        var prevD = diploState(s, f);
        if (prevD) s.dp2 = 1;
        if (!s.dp) s.dp = {};
        markDiplo(s, f, 'sabotage');
        s.dp[f] = 'sabotage';
        var bId = FAC[f].bastion, fl = Math.round(NODES[bId].gar * C.WEAKEN_GAR_FLOOR), was = s.gar[bId];
        var sabWeak = C.DIPLO_SAB_WEAK * (activeDoctrine(s) === 'guile' ? 1.25 : 1);
        var now = weakenedGar(was, fl, 1 - sabWeak);
        if (now < was) s.gar[bId] = now;
        pushLog(s, '🕵 Саботаж «' + FAC[f].name + '»: натиск −20% до пн' + (now < was ? ', оплот −' + (was - now) : ''));
        return { ok: true, drop: was - now };
    }
    function diploProvoke(s, f) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(f >= 0 && f < 4) || s.fac[f].dead) return { ok: false, reason: 'dead' };
        if (!diploCanAct(s, f)) return { ok: false, reason: 'used' };
        var c = diploCost(s, 'provoke');
        if (s.res.g < c.g) return { ok: false, reason: 'gold' };
        s.res.g -= c.g;
        var prevD = diploState(s, f);
        if (prevD) s.dp2 = 1;
        if (!s.dp) s.dp = {};
        markDiplo(s, f, 'provoke');
        if (prevD !== 'sabotage') s.dp[f] = 'provoke';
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
        var disc = 1 - C.UPG_HALL_DISC * hall(s, 'body');
        return Math.max(10, Math.ceil(base * Math.max(0.6, disc)));
    }
    function buyUpgrade(s, kind) {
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

    function vetByXp(xp) {
        var list = (D.UNIT_VET_RANKS && D.UNIT_VET_RANKS.length) ? D.UNIT_VET_RANKS : [{ rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 }];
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
    function drillArmy(s, h) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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

    function currentSeason(s) {
        var list = (D.SEASONS && D.SEASONS.length) ? D.SEASONS : [{ id: 'spring', icon: '🌱', name: 'Весна', desc: '' }];
        var wk = (s && typeof s.wk === 'number' && s.wk >= 0) ? Math.floor(s.wk) : 0;
        var wMod = wk % 12;
        if (activeBiome(s) === 'frost_march' && wMod >= 3 && wMod <= 8) return list[2] || list[0];
        return list[Math.floor(wMod / 3)] || list[0];
    }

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

    function isScouted(s, id) {
        if (!s) return false;
        if (s.ugt) { var ut = D.TOWNS.indexOf(id); if (ut >= 0 && (s.ugt & (1 << ut))) return true; }
        return !!(Array.isArray(s.sc) && s.sc.indexOf(id) >= 0);
    }
    function scoutCost(s) { return heroTrust(s, 1) >= 2 ? 5 : C.SCOUT_COST; }
    function scoutNode(s, id) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(id >= 0 && id < N)) return { ok: false, reason: 'arg' };
        if (!isHostile(s, id)) return { ok: false, reason: 'peace' };
        if (isScouted(s, id)) return { ok: false, reason: 'already' };
        var scC = scoutCost(s);
        if (s.res.g < scC) return { ok: false, reason: 'gold', cost: scC };
        s.res.g -= scC;
        if (!Array.isArray(s.sc)) s.sc = [];
        s.sc.push(id);
        s.sc.sort(function(a, b) { return a - b; });
        if (s.seen.charAt(id) !== '1') s.seen = strSet(s.seen, id, '1');
        pushLog(s, '👁 Разведка узла «' + NODES[id].name + '» (−' + scC + ' 💰)');
        return { ok: true, node: id, cost: scC };
    }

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
    function tradeOpenCost(s, routeId) {
        var rt = tradeRouteById(routeId), disc = (s && rt && (rt.a === 3 || rt.b === 3) && s.own.charAt(28) === '1') ? 15 : 0;
        return Math.max(10, C.TRADE_OPEN_COST - disc);
    }
    function openTradeRoute(s, routeId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        var rt = tradeRouteById(routeId);
        if (!rt) return { ok: false, reason: 'arg' };
        if (tradeRouteOpen(s, routeId)) return { ok: false, reason: 'already' };
        if (activeBiome(s) === 'shattered' && s.nem && Object.keys(s.nem).length >= 2) return { ok: false, reason: 'nemesis' };
        if (!tradeConnected(s, routeId)) return { ok: false, reason: 'blocked' };
        var cost = tradeOpenCost(s, routeId);
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        if (!Array.isArray(s.trd)) s.trd = [];
        s.trd.push(routeId);
        pushLog(s, '💰 Открыт «' + rt.name + '» (+' + tradePerRoute(s) + ' 💰/д)');
        return { ok: true, id: routeId, cost: cost };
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
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        if (!s.mc) return { ok: false, reason: 'none' };
        var node = s.heroes[h].node;
        var m = mercAt(s, node);
        if (!m) return { ok: false, reason: 'away' };
        var ofr = m.offer;
        var magDisc = (heroSpec(s, 3) === 'a' && s.heroes[3].sk > 0) ? Math.max(0.65, 1 - 0.08 * s.heroes[3].sk) : 1;
        var bioDisc = activeBiome(s) === 'shattered' ? 0.80 : 1;
        var trMerc = heroTrust(s, 3) <= -2 ? 1.20 : 1;
        var docMerc = activeDoctrine(s) === 'guile' ? 0.85 : 1;
        var cost = Math.ceil(ofr.gold * magDisc * bioDisc * trMerc * docMerc);
        if (s.res.g < cost) return { ok: false, reason: 'gold', cost: cost };
        s.res.g -= cost;
        var prevN = s.heroes[h].army[ofr.tier] || 0;
        s.heroes[h].army[ofr.tier] = prevN + ofr.count;
        blendUnitXp(s, h, ofr.tier, prevN, ofr.count, 0);
        delete s.mc;
        pushLog(s, '⛺ Наёмники на «' + NODES[node].name + '»: +' + ofr.count + ' ' + D.UNITS[ofr.tier].name + ' (−' + cost + ' 💰)');
        return { ok: true, tier: ofr.tier, count: ofr.count, cost: cost, name: ofr.name };
    }

    function alliedReinforcements(s, h, targetNode) {
        if (!s || !(h >= 0 && h < 4) || !(targetNode >= 0 && targetNode < N)) return [];
        var maxCount = targetNode === LAIR ? 2 : 1, cands = [];
        for (var o = 0; o < 4; o++) {
            if (o === h || isHeroCaptive(s, o)) continue;
            if (o === 0 && targetNode !== LAIR && heroTrust(s, 0) <= -2) continue;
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

    function heroMotivated(s, h) {
        if (!s || !(h >= 0 && h < 4)) return false;
        return s.dc && s.dc.some(Boolean) ? s.dc[h] > 0 : !!(s.apDay && s.apDay[h] > 0);
    }

    function isWallDefenseTarget(s, nodeId) {
        if (!s || !(nodeId >= 0 && nodeId < N) || s.own.charAt(nodeId) !== '1') return false;
        var nt = NODES[nodeId] && NODES[nodeId].type;
        return nt === 'town' || nt === 'bastion' || nt === 'camp' || fxOn(s, nodeId);
    }
    function canDefendPlan(s, h, f) {
        if (!s || s.done || !(h >= 0 && h < 4) || !(f >= 0 && f < 4) || isHeroCaptive(s, h)) return false;
        if (s.fac[f].dead || s.fac[f].truce || s.lz.on) return false;
        var pl = planOf(s, f);
        if (!pl || (pl[0] !== PL_ATK && pl[0] !== PL_TAKE) || !(pl[1] >= 0 && pl[1] < N)) return false;
        if (weekShadows(s, f) <= 0 && facSum(s, f) <= 0) return false;
        var hn = s.heroes[h].node, tgt = pl[1], from = planFrom(s, f, tgt);
        if (hn === tgt || ADJ[hn].indexOf(tgt) >= 0) return true;
        if (from >= 0 && ADJ[hn].indexOf(from) >= 0) return true;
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
        settleBattleMana(s, manualOut);
        var win, pct;
        if (manualOut && typeof manualOut === 'object') {
            win = !!manualOut.win;
            pct = Number(manualOut.attritionPct);
            if (!isFinite(pct)) pct = win ? 0.10 : 0.24;
            pct = Math.max(0.03, Math.min(0.50, pct));
        } else {
            var defBonus = isWall ? 1.30 : ((heroPresent && heroStance(s, h) === 'camp') ? 1.25 : 1.15);
            var am = (heroPresent && hasTrait(s, h, 'frugal')) ? 0.90 : 1;
            var pPow = (heroPresent ? armyPower(s, h) : 0) + (hasGar ? townGarrisonPower(s, ti) : 0);
            var out = assaultOutcome(Math.round(pPow * defBonus), vPower, { rand: mulberry32(hashStr(s.day + '|' + s.bc + '|def')), attritionMult: am });
            win = out.win; pct = out.attritionPct;
        }
        countBattle(s);
        var losses = heroPresent ? heroLoss(s, h, tgt, pct, manualOut ? { regLoss: manualOut.regLoss, wipedTiers: manualOut.wipedTiers } : null) : {};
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
            gold = C.DEFEND_GOLD + (activeCrisis(s) === 'shadow_tide' ? 20 : 0);
            s.res.g += gold;
            s.fac[f].pl = [PL_HOLD, -1];
            if (heroPresent) {
                addXp(s, h, 3);
                traitAdded = awardTrait(s, h, 'guardian');
                if (traitAdded) effects.push('🎖 Черта «' + D.HERO_TRAITS.guardian.name + '»: ' + D.HERO_TRAITS.guardian.desc);
            }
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

    function heroUpkeep(s, h) {
        if (!s || !(h >= 0 && h < 4) || !C.UNIT_UPKEEP) return 0;
        var army = s.heroes[h].army || {}, sum = 0, po = regimentOath(s);
        D.UNIT_KEYS.forEach(function(k) {
            var u = (army[k] || 0) * (C.UNIT_UPKEEP[k] || 0);
            if (po && po.h === h && po.tier === k && po.miss === 0) u *= 0.5;
            sum += u;
        });
        if (h === 0 && heroSpec(s, 0) === 'b' && s.heroes[0].sk > 0) sum *= Math.max(0.65, 1 - 0.10 * s.heroes[0].sk);
        if (hasPerk(s, h, 'sup')) sum *= 0.88;
        if (hasFieldRelic(s, h, 'bell')) sum *= 0.90;
        if (activeCrisis(s) === 'black_winter') sum *= 1.50;
        return sum;
    }
    function garrisonUpkeep(s, ti) {
        if (!s || !(ti >= 0 && ti < 4) || !C.UNIT_UPKEEP || !Array.isArray(s.tg) || !s.tg[ti]) return 0;
        var gar = s.tg[ti], sum = 0;
        D.UNIT_KEYS.forEach(function(k) { sum += (gar[k] || 0) * (C.UNIT_UPKEEP[k] || 0); });
        return sum * (C.GARRISON_UPKEEP_MULT || 0.5);
    }
    function armyUpkeep(s) {
        if (!s || !C.UNIT_UPKEEP) return 0;
        var sum = 0;
        for (var h = 0; h < 4; h++) sum += heroUpkeep(s, h) + garrisonUpkeep(s, h);
        var riftMult = (heroTrust(s, 3) <= -2 ? 1.15 : 1) * (s.brgp ? 1.10 : 1);
        var disc = Math.max(0.70, 1 - 0.10 * hall(s, 'ties')) * (1 - (_rb.upkeepCut || 0)) * riftMult;
        return riftMult > 1 ? Math.ceil(sum * disc) : Math.floor(sum * disc);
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
                    if (s.heroes[bestH].army[tk] <= 0) clearEmptyTierMeta(s, bestH, tk, true);
                    deserted = { hero: bestH, tier: tk };
                    pushLog(s, '💸 Казна пуста (' + s.deb + ' дн.): дезертировал ' + D.UNITS[tk].name + ' (' + D.HERO_NAME[SPHERES[bestH]] + ')');
                } else if (Array.isArray(s.tg)) {
                    var bestT = -1, bestGCnt = 0;
                    for (var gt = 0; gt < 4; gt++) {
                        var gcnt = (s.tg[gt] && s.tg[gt][tk]) || 0;
                        if (gcnt > bestGCnt) { bestGCnt = gcnt; bestT = gt; }
                    }
                    if (bestT >= 0) {
                        s.tg[bestT][tk]--;
                        if (s.tg[bestT][tk] <= 0) delete s.tg[bestT][tk];
                        if (!Object.keys(s.tg[bestT]).length) s.tg[bestT] = null;
                        if (s.tg.every(function(x) { return !x; })) delete s.tg;
                        deserted = { town: bestT, tier: tk };
                        pushLog(s, '💸 Казна пуста (' + s.deb + ' дн.): дезертировал ' + D.UNITS[tk].name + ' (гарнизон «' + NODES[D.TOWNS[bestT]].name + '»)');
                    }
                }
            }
        }
        if (!deserted) pushLog(s, '💸 Не хватило на жалование армии (' + upk + ' 💰/д): боевой дух −15!');
        return { paid: paid, debt: s.deb, deserted: deserted };
    }

    function isNodeSupplied(s, nodeId) {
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
            if (isHeroCaptive(s, h)) continue;
            var node = s.heroes[h].node;
            if (isNodeSupplied(s, node)) {
                setHeroSupply(s, h, max);
                continue;
            }
            if (armyPower(s, h) <= 0) continue;
            var cur = heroSupply(s, h), st = heroStance(s, h);
            if (st === 'camp') {
                if (cur > 1) setHeroSupply(s, h, cur - 1);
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
                            if (army[tk] <= 0) clearEmptyTierMeta(s, h, tk, true);
                            pushLog(s, '❄ Зима и голод: «' + D.HERO_NAME[SPHERES[h]] + '» потерял 1 ' + D.UNITS[tk].name);
                            break;
                        }
                    }
                }
            }
        }
    }
    function resupplyHero(s, h) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
    function transferGarrison(s, h, ti, dir, tier, qty) {
        if (!s || s.done || !(h >= 0 && h < 4) || !(ti >= 0 && ti < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        if (s.heroes[h].node !== D.TOWNS[ti] || !townOwned(s, ti)) return { ok: false, reason: 'town' };
        if (!D.UNITS[tier]) return { ok: false, reason: 'tier' };
        qty = Math.max(1, Math.floor(Number(qty) || 1));
        var army = s.heroes[h].army;
        if (dir === 'toTown') {
            var have = army[tier] || 0;
            if (have <= 0) return { ok: false, reason: 'empty' };
            var tot = 0; D.UNIT_KEYS.forEach(function(k) { tot += (army[k] || 0); });
            var isOathTier = !!(s.po && s.po.h === h && s.po.tier === tier);
            var maxMove = Math.min(have, Math.max(0, tot - 1));
            if (isOathTier) maxMove = Math.min(maxMove, Math.max(0, have - 1));
            if (maxMove <= 0) return { ok: false, reason: (isOathTier && tot > 1) ? 'oath' : 'last' };
            var mv = Math.min(qty, maxMove);
            army[tier] = have - mv;
            if (army[tier] <= 0) clearEmptyTierMeta(s, h, tier, false);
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
            var prevHave = army[tier] || 0;
            army[tier] = prevHave + mv2;
            blendUnitXp(s, h, tier, prevHave, mv2, 0);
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
        var supGold = hasPerk(s, h, 'sup') ? Math.round(sp.gold * 0.70) : sp.gold;
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive', sp: sp, goldCost: supGold };
        if (!isNodeSupplied(s, s.heroes[h].node)) return { ok: false, reason: 'supply', sp: sp, goldCost: supGold };
        if (heroSupplies(s, h).length >= (C.SUPPLY_CARRY_MAX || 2)) return { ok: false, reason: 'full', sp: sp, goldCost: supGold };
        if (s.res.g < supGold) return { ok: false, reason: 'gold', sp: sp, goldCost: supGold };
        if ((s.res[sp.res] || 0) < sp.rCost) return { ok: false, reason: 'res', sp: sp, goldCost: supGold };
        return { ok: true, sp: sp, goldCost: supGold };
    }
    function craftSupply(s, h, spId) {
        var chk = canCraftSupply(s, h, spId);
        if (!chk.ok) return chk;
        var sp = chk.sp, gc = chk.goldCost !== undefined ? chk.goldCost : sp.gold;
        s.res.g -= gc;
        s.res[sp.res] -= sp.rCost;
        if (!Array.isArray(s.ws)) s.ws = [[], [], [], []];
        s.ws[h].push(spId);
        pushLog(s, '🎒 ' + D.HERO_NAME[SPHERES[h]] + ' получил припас «' + sp.name + '» (−' + gc + ' 💰, −' + sp.rCost + ' ' + D.RES_ICON[sp.res] + ')');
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
    function healWound(s, h) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
    function chooseSpec(s, h, branch) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (branch !== 'a' && branch !== 'b') return { ok: false, reason: 'branch' };
        if (!(s.heroes[h].sk >= 1 || s.heroes[h].lvl >= 2)) return { ok: false, reason: 'skill' };
        if (heroSpec(s, h)) return { ok: false, reason: 'chosen' };
        if (!Array.isArray(s.sp)) s.sp = [null, null, null, null];
        s.sp[h] = branch;
        var meta = D.HERO_SPECS && D.HERO_SPECS[SPHERES[h]] && D.HERO_SPECS[SPHERES[h]][branch];
        pushLog(s, '🎓 ' + D.HERO_NAME[SPHERES[h]] + ' выбрал путь «' + (meta ? meta.name : branch) + '» (' + (meta ? meta.desc : '') + ')');
        return { ok: true, spec: meta };
    }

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

    function regimentOath(s) { return (s && s.po && s.po.cid > 0) ? s.po : null; }
    function swearRegimentOath(s, h, tier, cardId, cardName) {
        if (!s || s.done || !(h >= 0 && h < 4) || !D.UNITS[tier]) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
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
        if (!po || Number(po.cid) !== Number(cardId)) return null;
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
        if (!po || Number(po.cid) !== Number(cardId)) return null;
        var before = Object.assign({}, po), army = s.heroes[po.h].army, oldXp = unitXp(s, po.h, po.tier), oldCount = army[po.tier];
        var oldNrRef = namedRegimentOf(s, po.h, po.tier);
        var oldNr = oldNrRef ? Object.assign({}, oldNrRef) : null;
        po.miss = Math.min(3, (po.miss || 0) + 1);
        var uName = D.UNITS[po.tier].name, deserted = false;
        if (po.miss >= 2) {
            var curXp = unitXp(s, po.h, po.tier);
            setUnitXp(s, po.h, po.tier, Math.max(0, curXp - 4));
            var cnt = s.heroes[po.h].army[po.tier] || 0;
            if (cnt > 1 || (cnt === 1 && po.tier !== 't1' && po.tier !== 't2')) {
                s.heroes[po.h].army[po.tier] = cnt - 1;
                deserted = true;
                if (s.heroes[po.h].army[po.tier] <= 0) clearEmptyTierMeta(s, po.h, po.tier, true);
            }
            pushLog(s, '💔 Нарушена присяга «' + po.cname + '»: полк ' + uName + ' потерял опыт' + (deserted ? ' и −1 боец дезертировал!' : '!'));
        } else {
            pushLog(s, '⚠ Срыв дела «' + po.cname + '»: присяжный полк ' + uName + ' пал духом (−20 морали до выполнения дела)');
        }
        var log = s.log[s.log.length - 1], count = army[po.tier], xp = unitXp(s, po.h, po.tier), after = s.po;
        // Кнопка отмены живёт только в текущем сеансе. Не откатываем последующий бой или новую Присягу.
        return { miss: po.miss, deserted: deserted, undo: function(current, id) {
            if (s !== current || Number(id) !== Number(before.cid) || s.day !== log.d || s.po !== after || s.log[s.log.length - 1] !== log ||
                army[po.tier] !== count || unitXp(s, po.h, po.tier) !== xp || (after && !after.miss)) return false;
            s.po = before; army[po.tier] = oldCount;
            setUnitXp(s, po.h, po.tier, oldXp);
            if (oldNr && !namedRegimentOf(s, po.h, po.tier)) {
                if (!Array.isArray(s.nr)) s.nr = [];
                s.nr.push(Object.assign({}, oldNr));
            }
            s.log.pop();
            return true;
        } };
    }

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
            var nowS = weakenedGar(was, floor, 1 - C.SIEGE_DAILY_WEAK);
            s.gar[nodeId] = nowS;
            pushLog(s, '🎯 Пристрелочный залп по осаде «' + NODES[nodeId].name + '»: +1 день осады (проект готов), гарнизон −' + (was - nowS));
            return { ok: true, mode: 'siege', drop: was - nowS, ram: !!sg.ram };
        }
        var nowN = weakenedGar(was, floor, 1 - (C.POMO_BARRAGE_PCT || 0.10));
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
            addFacShadow(s, f, penSh);
            var lostG = spendGold(s, penG);
            pushLog(s, '💔 Кровавый контракт против «' + FAC[f].name + '» сорван: +' + penSh + ' тени, −' + lostG + ' 💰!');
            return;
        }
        if (heroMotivated(s, f)) {
            kc.done++;
            if (kc.done >= (C.BLOOD_CONTRACT_DAYS || 3)) {
                kc.fin = 1;
                var bId = FAC[f].bastion, fl = Math.round(NODES[bId].gar * C.WEAKEN_GAR_FLOOR), was = s.gar[bId];
                var now = weakenedGar(was, fl, 1 - (C.BLOOD_CONTRACT_DROP || 0.25));
                s.gar[bId] = now;
                var sg = siegeAt(s, bId); if (sg) sg.ram = 1;
                var rewardG = C.BLOOD_CONTRACT_GOLD || 45;
                s.res.g += rewardG;
                pushLog(s, '🩸 Кровавый контракт выполнен! Оплот «' + FAC[f].name + '» −' + (was - now) + ' и +' + rewardG + ' 💰!');
            }
        }
    }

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
        if (!protectedDay) {
            if (s.amb && !s.amb.brk && (shadows[s.amb.f] || 0) > 0 && !s.fac[s.amb.f].dead) {
                var extraA = Math.round(shadows[s.amb.f] * ((C.MIRROR_AMBUSH_PEN || 1.5) - 1) * 10) / 10;
                if (extraA > 0) {
                    addFacShadow(s, s.amb.f, extraA);
                    pushLog(s, '🪞 Засада «' + FAC[s.amb.f].name + '» сработала в слабый день (' + wdn[s.amb.wd] + '): +' + extraA + ' тени!');
                }
            } else if (s.dom && !s.dom.ok && (shadows[s.dom.f] || 0) > 0 && !s.fac[s.dom.f].dead) {
                addFacShadow(s, s.dom.f, 0.5);
                pushLog(s, '🩸 Домино-срыв на «' + FAC[s.dom.f].name + '»: +0.5 тени!');
            }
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
            for (var sf = 0; sf < 4; sf++) if (!s.fac[sf].dead && (shadows[sf] || 0) >= 1) { slipF = sf; break; }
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
        // В старых осадах с карточкой нет sp. Новые запоминают сферу дела на момент старта.
        if (cardInfo && cardInfo.stat) s.fs.sp = cardInfo.due === false ? -1 : SPHERES.indexOf(D.SPHERE_OF_STAT[cardInfo.stat]);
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
            if (s.fsd !== s.day) {
                var orig2 = NODES[fs.n].type === 'town' ? C.FAC_TOWN_GAR : NODES[fs.n].gar;
                var fl2 = Math.round(orig2 * C.WEAKEN_GAR_FLOOR);
                var before = s.gar[fs.n];
                s.gar[fs.n] = weakenedGar(before, fl2, 0.92);
                fs.hit = before - s.gar[fs.n];
            }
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
        var firstToday = s.fsd !== s.day;
        var orig = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
        var fl = Math.round(orig * C.WEAKEN_GAR_FLOOR), was = s.gar[id];
        var nowG = was;
        var rk = D.RES_KEY[SPHERES[h]];
        if (firstToday) {
            s.fsd = s.day;
            var remDrop = fs.brk >= 2 ? 0.13 : (C.FOCUS_SIEGE_DROP || 0.20);
            nowG = weakenedGar(was, fl, 1 - remDrop);
            if (isHostile(s, id)) {
                s.gar[id] = nowG;
                s.fsb = id;
            }
            s.res[rk] = (s.res[rk] || 0) + 1;
            addXp(s, h, 2);
            var pbMax = C.POMO_BARRAGE_MAX || 2;
            if ((s.pb || 0) < pbMax) s.pb = (s.pb || 0) + 1;
        }
        if (s.brg && s.brg.id === 'distract') { delete s.brg; pushLog(s, '🔥 Долг «Десять огней» погашен Фокус-осадой!'); }
        var freedCap = false, ci = captiveInfo(s);
        if (ci && id === ci.bastion && isHostile(s, id) && fs.cid > 0 && (fs.sp === undefined || fs.sp === ci.h)) {
            var cH = ci.h;
            if (cH === 1) setSageFate(s, 'i');
            releaseCaptive(s, '🔥 Фокус-осада сломала застенки «' + NODES[id].name + '» — ' + D.HERO_NAME[SPHERES[cH]] + ' освобождён без теней!');
            s.gar[id] = weakenedGar(nowG, fl, 0.90);
            freedCap = true;
        }
        var drop = (fs.hit || 0) + Math.max(0, was - s.gar[id]);
        if (firstToday) {
            pushLog(s, '⚡ Прорыв Фокус-осады на «' + NODES[id].name + '»: гарнизон −' + drop + ', стены пробиты, +15 духа в штурме!');
        } else {
            pushLog(s, '🔥 Фокус-сессия завершена (дневная награда осады уже получена сегодня).');
        }
        return { ok: true, node: id, hero: h, drop: drop, resKey: rk, breach: firstToday, capped: !firstToday, freedCaptive: freedCap };
    }
    function addFacShadow(s, f, amt) {
        if (!s || !(f >= 0 && f < 4) || !s.fac || !s.fac[f] || s.fac[f].dead || !(amt > 0)) return;
        var a = s.fac[f].sh;
        if (!Array.isArray(a)) { s.fac[f].sh = [Math.round(amt * 100) / 100]; return; }
        if (a.length) a[a.length - 1] = Math.round(((Number(a[a.length - 1]) || 0) + amt) * 100) / 100;
        else a.push(Math.round(amt * 100) / 100);
    }
    function abortFocusSiege(s) {
        var fs = focusSiege(s);
        if (!fs) return { ok: false, reason: 'none' };
        var id = fs.n, h = fs.h, pf = facOf(s.own.charAt(id));
        if (fs.hit > 0 && isHostile(s, id)) s.gar[id] = (s.gar[id] || 0) + fs.hit;
        var tgtF = (pf >= 0 && !s.fac[pf].dead) ? pf : h;
        if (s.fac[tgtF] && s.fac[tgtF].dead) {
            for (var af = 0; af < 4; af++) if (!s.fac[af].dead) { tgtF = af; break; }
        }
        delete s.fs;
        var pen = C.FOCUS_SIEGE_ABORT_SH || 0.5;
        addFacShadow(s, tgtF, pen);
        pushLog(s, '💢 Бегство с Фокус-осады «' + NODES[id].name + '»: полк дрогнул, +' + pen + ' тени «' + FAC[tgtF].name + '»!');
        return { ok: true, node: id, faction: tgtF, shadow: pen };
    }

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
        if (s.done && !s.imfail && lw.length < C.SEASON_WEEKS && (!lw.length || lw[lw.length - 1] < 5)) lw.push(5);
        var snap = {
            mp: s.mp || 1, wk: Math.max(1, Math.min(C.SEASON_WEEKS, s.victory ? s.victory.wk : (s.wk || 0) + 1)),
            h: bestH, army: army, pow: Math.max(60, Math.round(bestP)),
            lw: lw, pillar: String(pillarName || '').slice(0, 24), beaten: 0
        };
        if (Array.isArray(s.nr)) {
            var gnr = {};
            s.nr.forEach(function(r) { if (r.h === bestH && army[r.tier] > 0 && r.name) gnr[r.tier] = r.name; });
            if (Object.keys(gnr).length) snap.nr = gnr;
        }
        return snap;
    }
    function ghostPace(s) {
        if (!s || !s.gh || (s.mp || 1) < 2) return null;
        var cur = 5 - lairsLeft(s), lw = Array.isArray(s.gh.lw) ? s.gh.lw : [];
        var idx = Math.min(Math.max(0, s.wk || 0), Math.max(0, lw.length - 1));
        var gVal = lw.length ? lw[idx] : Math.min(5, Math.floor(((s.wk || 0) + 1) * 5 / Math.max(1, s.gh.wk || 12)));
        return { cur: cur, ghost: gVal, diff: cur - gVal, mp: s.gh.mp, wk: s.gh.wk, pow: s.gh.pow, h: s.gh.h, pillar: s.gh.pillar || '', beaten: !!s.gh.beaten };
    }
    function resolveGhostDuel(s, h, manualOut, isExternal) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'none' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var win = !!(manualOut && manualOut.win);
        var retreated = !!(manualOut && manualOut.retreated);
        if (isExternal) {
            pushLog(s, '👤 Дуэль Чести по Печати Призрака: ' + (win ? 'победа!' : (retreated ? 'отход (0 потерь)' : 'враг устоял')));
            return { ok: true, win: win, external: true, loot: { g: 0 }, effects: [win ? '👑 Победа в Дуэли по Печати Призрака (0 ОД, 0 потерь)' : (retreated ? '🏳 Отход из Дуэли Чести (0 ОД, 0 потерь)' : '👤 Печать Призрака выстояла')] };
        }
        if (!s.gh || s.gh.beaten) return { ok: false, reason: 'none' };
        if (win) {
            s.gh.beaten = 1;
            s.ghw = Math.min(999, (s.ghw || 0) + 1);
            var gRew = C.GHOST_DUEL_GOLD || 40, xpRew = C.GHOST_DUEL_XP || 3;
            s.res.g += gRew;
            grantUnitXp(s, h, xpRew);
            pushLog(s, '👑 Призрак Прошлого Себя (Карта ' + s.gh.mp + ') повержен! +' + gRew + ' 💰, +' + xpRew + ' XP полкам!');
            return { ok: true, win: true, loot: { g: gRew }, effects: ['👑 Титул «Превзошёл Себя» · +' + xpRew + ' XP полкам'] };
        }
        pushLog(s, retreated ? '🏳 Дуэль Чести прервана (0 ОД, 0 потерь) — Призрак ждёт нового вызова!' : '👤 Призрак Прошлого Себя выстоял — вернись в Дуэль Чести, когда армия окрепнет!');
        return { ok: true, win: false, loot: { g: 0 }, effects: [] };
    }

    var CIT_APP = [7, 15, 23, 31], CIT_FL = 0.35, CIT_SMAX = 3, CIT_SRES = 3, CIT_SDROP = 0.14, CIT_BG = 40, CIT_BST = 4, CIT_BKN = 4, CIT_BDROP = 0.22;
    function citadelReady(s) { return !!(s && !s.done && typeof s.own === 'string' && s.own.charAt(LAIR) !== '1' && lairsLeft(s) === 1); }
    function citadelPrepInfo(s) {
        var m = (s && Number(s.cb)) ? (Number(s.cb) & 31) : 0, sd = 0, sl = [], occ = {}, ha = [];
        for (var i = 0; i < 4; i++) if (m & (1 << i)) { sd++; sl.push(i); }
        if (s && Array.isArray(s.heroes)) for (var hi = 0; hi < 4; hi++) {
            if (isHeroCaptive(s, hi)) continue;
            var nd = s.heroes[hi] && s.heroes[hi].node, sec = CIT_APP.indexOf(nd);
            if (sec >= 0) { occ[sec] = 1; ha.push({ h: hi, sector: sec, node: nd, sealed: !!(m & (1 << sec)) }); }
        }
        var rs = Object.keys(occ).length;
        return { ready: citadelReady(s), mask: m, sealed: sd, sealedMax: CIT_SMAX, sealedList: sl, blasted: !!(m & 16), ringSectors: rs, ringReady: rs >= 2, heroesAt: ha, floor: Math.round(NODES[LAIR].gar * CIT_FL), sealRes: CIT_SRES, blastCost: { g: CIT_BG, st: CIT_BST, kn: CIT_BKN } };
    }
    function citadelDefenseInfo(s) {
        var rawBase = NODES[LAIR].gar, bioMult = activeBiome(s) === 'iron_bastion' ? 1.15 : 1;
        var baseGar = Math.round(rawBase * bioMult), gar = s.gar[LAIR];
        var garDrop = Math.max(0, baseGar - gar), garDropPct = baseGar > 0 ? Math.round(garDrop / baseGar * 100) : 0;
        var pFloor = Math.round(rawBase * C.WEAKEN_GAR_FLOOR), aFloor = Math.round(rawBase * CIT_FL);
        var lm = lairMult(s), cm = cycMult(s), pm = pactPowerMult(s), sh = Math.round(shadowSum(s) * 10) / 10;
        var bLeft = 0; for (var f = 0; f < 4; f++) if (s.own.charAt(FAC[f].bastion) !== '1') bLeft++;
        var sg = siegeAt(s, LAIR), cp = citadelPrepInfo(s), reasons = [];
        if (garDrop > 0) {
            var src = [];
            if (cp.sealed > 0) src.push('блокада ' + cp.sealed + '/' + cp.sealedMax);
            if (cp.blasted) src.push('подрыв стен');
            if (sg) src.push('осада (д.' + sg.d + ')');
            if (4 - bLeft > 0) src.push('ранг-апы/цели (' + (4 - bLeft) + '/4 оплотов)');
            reasons.push('гарнизон −' + garDrop + ' (−' + garDropPct + '%' + (src.length ? ': ' + src.join(', ') : '') + ')');
        } else if (sg) {
            reasons.push('осада идёт (д.' + sg.d + ')');
        }
        if (lm > 1) reasons.push('тени ×' + lm.toFixed(2) + ' (' + sh + ')');
        if (cm > 1) reasons.push('цикл ×' + cm.toFixed(2));
        if (pm > 1) reasons.push('пакт ×' + pm.toFixed(2));
        if (!reasons.length) reasons.push('без ослабления и штрафа теней');
        return {
            baseGar: baseGar, gar: gar, garDrop: garDrop, garDropPct: garDropPct,
            passiveFloor: pFloor, prepFloor: aFloor, lairMult: lm, cycMult: cm, pactMult: pm, shadows: sh,
            currentDef: nodeDefense(s, LAIR), bastionsLeft: bLeft, bastionsFallen: 4 - bLeft,
            rankDropPct: Math.round(C.WEAKEN_GAR_PCT * 100),
            atPassiveFloor: gar <= pFloor, atPrepFloor: gar <= aFloor,
            siegeDays: sg ? sg.d : 0, prep: cp, reasons: reasons
        };
    }
    function dropCitGar(s, pct, floor) {
        var w = s.gar[LAIR], nw = weakenedGar(w, floor, 1 - pct);
        if (nw < w) s.gar[LAIR] = nw;
        return Math.max(0, w - s.gar[LAIR]);
    }
    function sealCitadelApproach(s, h) {
        if (!citadelReady(s)) return { ok: false, reason: 'locked' };
        if (!(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var info = citadelPrepInfo(s), sec = CIT_APP.indexOf(s.heroes[h].node);
        if (info.sealed >= CIT_SMAX) return { ok: false, reason: 'max' };
        if (sec < 0) return { ok: false, reason: 'pos' };
        if (info.mask & (1 << sec)) return { ok: false, reason: 'already' };
        if (!info.ringReady) return { ok: false, reason: 'ring' };
        var rk = D.RES_KEY[SPHERES[sec]];
        if (s.ap[h] < 1) return { ok: false, reason: 'ap' };
        if (s.res[rk] < CIT_SRES) return { ok: false, reason: 'res', res: rk, need: CIT_SRES };
        s.ap[h]--; s.res[rk] -= CIT_SRES; s.cb = info.mask | (1 << sec);
        var drop = dropCitGar(s, CIT_SDROP, info.floor), ns = info.sealed + 1;
        pushLog(s, '⛓ Блокада (' + ns + '/' + CIT_SMAX + '): ' + D.HERO_NAME[SPHERES[h]] + ' −' + drop + ' гарн.');
        return { ok: true, sector: sec, sealed: ns, drop: drop, gar: s.gar[LAIR], res: rk, costRes: CIT_SRES };
    }
    function citadelBlast(s, h) {
        if (!citadelReady(s)) return { ok: false, reason: 'locked' };
        if (!(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        var info = citadelPrepInfo(s);
        if (info.blasted) return { ok: false, reason: 'already' };
        if (!siegeAt(s, LAIR)) return { ok: false, reason: 'nosiege' };
        if (ADJ[s.heroes[h].node].indexOf(LAIR) < 0) return { ok: false, reason: 'pos' };
        if (s.ap[h] < 1) return { ok: false, reason: 'ap' };
        if (s.res.g < CIT_BG) return { ok: false, reason: 'gold', need: CIT_BG };
        if (s.res.st < CIT_BST) return { ok: false, reason: 'res', res: 'st', need: CIT_BST };
        if (s.res.kn < CIT_BKN) return { ok: false, reason: 'res', res: 'kn', need: CIT_BKN };
        s.ap[h]--; s.res.g -= CIT_BG; s.res.st -= CIT_BST; s.res.kn -= CIT_BKN;
        var sup = heroSupply(s, h); if (sup > 0) setHeroSupply(s, h, sup - 1);
        s.cb = info.mask | 16;
        var drop = dropCitGar(s, CIT_BDROP, info.floor);
        pushLog(s, '💣 Подрыв Цитадели: ' + D.HERO_NAME[SPHERES[h]] + ' −' + drop + ' гарн.');
        return { ok: true, drop: drop, gar: s.gar[LAIR], supplyLeft: heroSupply(s, h) };
    }

    var CAP_HERO = 1, CAP_NODE = 10, CAP_ROUTE = [10, 12, 15], CAP_ESCORT = [20, 24, 30], CAP_DAYS = 3;
    var CAP_STAGING = [2, 3, 4, 21, 22], CAP_EX_GOLD = 15, CAP_EX_IN = 2;
    function isHeroCaptive(s, h) { var ci = captiveInfo(s); return !!(ci && ci.h === h); }
    function captiveInfo(s) {
        if (!s || !s.cap) return null;
        var c = s.cap, rt = Array.isArray(c.rt) && c.rt.length ? c.rt : CAP_ROUTE;
        var st = Math.max(0, Math.min(rt.length - 1, c.st || 0));
        var ch = (typeof c.h === 'number' && c.h >= 0 && c.h < 4) ? c.h : CAP_HERO;
        var captor = FAC.findIndex(function(f) { return f.bastion === rt[rt.length - 1]; });
        if (captor < 0) captor = ch;
        var to = (typeof c.to === 'number' && c.to >= 0 && c.to < 4 && c.to !== ch) ? c.to : ((ch + 1) % 4);
        return {
            h: ch, f: captor, bastion: FAC[captor].bastion, node: rt[st], nextNode: st + 1 < rt.length ? rt[st + 1] : null,
            route: rt.slice(), step: st, left: Math.max(1, c.left || 1),
            escort: CAP_ESCORT[st] || CAP_ESCORT[CAP_ESCORT.length - 1], to: to,
            exCost: { g: CAP_EX_GOLD, 'in': CAP_EX_IN }, staging: CAP_STAGING.slice()
        };
    }
    function startSageCaptivity(s) {
        s.cap = { h: CAP_HERO, n: CAP_NODE, rt: CAP_ROUTE.slice(), st: 0, left: CAP_DAYS, to: 0 };
        s.heroes[CAP_HERO].node = CAP_ROUTE[0];
        clearHeroSieges(s, CAP_HERO);
        CAP_ROUTE.forEach(function(nid) { if (s.seen.charAt(nid) !== '1') s.seen = strSet(s.seen, nid, '1'); });
        pushLog(s, '⛓ Мудрец попал в плен у «Библиотеки-копи»! Конвой идёт к Оплоту Рассеянности (' + CAP_DAYS + ' дн.)');
    }
    function releaseCaptive(s, logMsg) {
        var ci = captiveInfo(s);
        if (!ci) return false;
        var h = ci.h;
        delete s.cap; s.capd = 1;
        var safeNode = townOwned(s, h) ? D.TOWNS[h] : -1;
        if (safeNode < 0) {
            for (var ti = 0; ti < 4; ti++) if (townOwned(s, ti)) { safeNode = D.TOWNS[ti]; break; }
        }
        if (safeNode < 0) {
            for (var ni = 0; ni < N; ni++) if (s.own.charAt(ni) === '1') { safeNode = ni; break; }
        }
        s.heroes[h].node = safeNode >= 0 ? safeNode : D.TOWNS[h];
        setHeroSupply(s, h, C.SUPPLY_MAX);
        if (armyPower(s, h) <= 0) s.heroes[h].army.t1 = 1;
        markSeen(s);
        pushLog(s, logMsg);
        return true;
    }
    function canInterceptCaptive(s, h) {
        if (!s || s.done || !s.cap) return { ok: false, reason: 'none' };
        var ci = captiveInfo(s);
        if (!ci || !(h >= 0 && h < 4) || h === ci.h) return { ok: false, reason: 'hero' };
        var hn = s.heroes[h].node;
        var direct = (hn === ci.node || ADJ[hn].indexOf(ci.node) >= 0);
        var canonSage = (ci.h === CAP_HERO && (s.mp || 1) === 1);
        var staging = !direct && (canonSage ? (CAP_STAGING.indexOf(hn) >= 0) : (function() { var sp = shortestPath(hn, ci.node); return !!(sp && sp.path && sp.path.length <= 2); })());
        var apCost = direct ? 1 : 2;
        if (!direct && !staging) return { ok: false, reason: 'pos', apCost: 2, escort: ci.escort, node: ci.node };
        if (s.ap[h] < apCost) return { ok: false, reason: 'ap', apCost: apCost, escort: ci.escort, node: ci.node, direct: direct };
        return { ok: true, apCost: apCost, escort: ci.escort, node: ci.node, direct: direct, power: armyPower(s, h) };
    }
    function captiveRescuer(s) {
        var ci = captiveInfo(s);
        if (!ci) return null;
        var rh = ci.to, ic = canInterceptCaptive(s, rh);
        if (!ic.ok) {
            for (var i = 0; i < 4; i++) {
                if (i === ci.h || i === rh) continue;
                var tr = canInterceptCaptive(s, i);
                if (tr.ok) { rh = i; ic = tr; break; }
            }
        }
        return { h: rh, ic: ic, ci: ci };
    }
    function startHeroCaptivity(s, h, nodeId, f) {
        var bId = (f >= 0 && f < 4 && FAC[f]) ? FAC[f].bastion : FAC[h].bastion;
        var sp = shortestPath(nodeId, bId);
        var rt = [nodeId];
        if (sp && sp.path && sp.path.length) sp.path.slice(0, 1).forEach(function(x) { if (rt.indexOf(x) < 0) rt.push(x); });
        if (rt[rt.length - 1] !== bId) rt.push(bId);
        var toH = (h + 1) % 4;
        s.cap = { h: h, n: rt[0], rt: rt, st: 0, left: CAP_DAYS, to: toH };
        s.heroes[h].node = rt[0];
        clearHeroSieges(s, h);
        rt.forEach(function(nid) { if (s.seen.charAt(nid) !== '1') s.seen = strSet(s.seen, nid, '1'); });
        pushLog(s, '⛓ ' + D.HERO_NAME[SPHERES[h]] + ' попал в плен! Конвой идёт к «' + NODES[bId].name + '» (' + CAP_DAYS + ' дн.)');
    }
    function resolveCaptiveBattle(s, h, manualOut) {
        var chk = canInterceptCaptive(s, h);
        if (!chk.ok) return chk;
        s.ap[h] -= chk.apCost;
        var atk = armyPower(s, h), def = chk.escort;
        countBattle(s);
        var capPct = manualOut ? Number(manualOut.attritionPct) : NaN;
        var out = manualOut ? { win: !!manualOut.win, ratio: def > 0 ? atk / def : Infinity, attritionPct: Math.max(0.04, Math.min(0.55, isFinite(capPct) ? capPct : (manualOut.win ? 0.14 : 0.30))) }
            : assaultOutcome(atk, def, { rand: mulberry32(hashStr(s.day + '|' + s.bc + '|cap')), attritionMult: 1 });
        if (manualOut && manualOut.usedSupply) consumeSupply(s, h, manualOut.usedSupply);
        settleBattleMana(s, manualOut);
        var losses = heroLoss(s, h, chk.node, out.attritionPct, manualOut ? { regLoss: manualOut.regLoss, wipedTiers: manualOut.wipedTiers } : null);
        var capH = captiveInfo(s).h;
        if (out.win) {
            if (capH === 1) setSageFate(s, 'i');
            releaseCaptive(s, '⚔ ' + D.HERO_NAME[SPHERES[h]] + ' перехватил конвой — ' + D.HERO_NAME[SPHERES[capH]] + ' освобождён и вернулся в город');
            return { ok: true, win: true, freed: true, hero: h, apSpent: chk.apCost, atk: atk, def: def, ratio: out.ratio, attritionPct: out.attritionPct, losses: losses };
        }
        pushLog(s, '💢 Перехват конвоя отбит (' + atk + ' vs ' + def + ', потери ' + Math.round(out.attritionPct * 100) + '%)');
        return { ok: true, win: false, freed: false, hero: h, apSpent: chk.apCost, atk: atk, def: def, ratio: out.ratio, attritionPct: out.attritionPct, losses: losses };
    }
    function interceptCaptive(s, h) { return resolveCaptiveBattle(s, h, null); }
    function exchangeCaptive(s) {
        if (!s || s.done || !s.cap) return { ok: false, reason: 'none' };
        var ci = captiveInfo(s), ch = ci.h;
        if (!diploCanAct(s, ci.f)) return { ok: false, reason: 'diplo' };
        if (s.res['in'] < CAP_EX_IN) return { ok: false, reason: 'res', res: 'in', need: CAP_EX_IN };
        if (s.res.g < CAP_EX_GOLD) return { ok: false, reason: 'gold', need: CAP_EX_GOLD };
        s.res['in'] -= CAP_EX_IN; s.res.g -= CAP_EX_GOLD;
        if (diploState(s, ci.f)) s.dp2 = 1;
        else { if (!s.dp) s.dp = {}; s.dp[ci.f] = 'exchange'; }
        if (ch === CAP_HERO) setSageFate(s, 'e');
        var msg = ch === CAP_HERO
            ? ('🤝 Посол выменял Мудреца (−' + CAP_EX_IN + ' 🤝, −' + CAP_EX_GOLD + ' 💰) — герой в Академии')
            : (ch === 3
                ? ('🤝 Дипломатический выкуп освободил Посла (−' + CAP_EX_IN + ' 🤝, −' + CAP_EX_GOLD + ' 💰) — герой в городе')
                : ('🤝 Посол выменял «' + D.HERO_NAME[SPHERES[ch]] + '» (−' + CAP_EX_IN + ' 🤝, −' + CAP_EX_GOLD + ' 💰) — герой в городе'));
        releaseCaptive(s, msg);
        return { ok: true, freed: true, hero: ch, costGold: CAP_EX_GOLD, costIn: CAP_EX_IN };
    }
    function tickCaptivity(s, protectedDay) {
        var ci = captiveInfo(s);
        if (!ci) return null;
        var ch = ci.h;
        s.cap.left = (s.cap.left || 1) - 1;
        if (s.cap.left <= 0) {
            if (ch === CAP_HERO) setSageFate(s, 'x');
            var escMsg = ch === CAP_HERO
                ? '🔓 Срок плена истёк: Мудрец вырвался и вернулся в Академию'
                : ('🔓 Срок плена истёк: ' + D.HERO_NAME[SPHERES[ch]] + ' вырвался и вернулся в город');
            releaseCaptive(s, escMsg);
            if (!protectedDay && !s.fac[ci.f].dead) addFacShadow(s, ci.f, 0.5);
            return { released: true, reason: 'escape' };
        }
        var rt = Array.isArray(s.cap.rt) && s.cap.rt.length ? s.cap.rt : CAP_ROUTE;
        s.cap.st = Math.min(rt.length - 1, (s.cap.st || 0) + 1);
        s.heroes[ch].node = rt[s.cap.st];
        if (s.seen.charAt(rt[s.cap.st]) !== '1') s.seen = strSet(s.seen, rt[s.cap.st], '1');
        pushLog(s, '⛓ Конвой (' + D.HERO_NAME[SPHERES[ch]] + '): «' + NODES[rt[s.cap.st]].name + '» (осталось ' + s.cap.left + ' дн.)');
        return { released: false, node: rt[s.cap.st], left: s.cap.left };
    }

    // --- 3.15 Волна 1: Данжн Мастер 3.0 (Доверие, Раскол/Ультиматум, Доктрина Королевства) ---
    var STANCE_IDX = { iron: 0, guile: 1, vow: 2 };
    function heroTrust(s, h) { return (s && Array.isArray(s.dtr) && h >= 0 && h < 4) ? Math.max(-3, Math.min(3, Math.round(Number(s.dtr[h]) || 0))) : 0; }
    function heroTrustState(s, h) { var v = heroTrust(s, h); return v >= 2 ? 'ally' : (v <= -2 ? 'rift' : 'mid'); }
    function adjustHeroTrust(s, delta) {
        if (!s || !delta || typeof delta !== 'object') return [0, 0, 0, 0];
        var arr = Array.isArray(s.dtr) ? s.dtr.slice(0, 4) : [0, 0, 0, 0];
        while (arr.length < 4) arr.push(0);
        for (var h = 0; h < 4; h++) {
            var d = Number(delta[h] !== undefined ? delta[h] : delta[String(h)]);
            if (d) {
                var prev = arr[h];
                arr[h] = Math.max(-3, Math.min(3, prev + Math.round(d)));
                if (arr[h] <= -2 && prev > -2 && !s.ult) {
                    s.ult = { h: h, left: 3 };
                    pushLog(s, '💢 Раскол: ' + D.HERO_NAME[SPHERES[h]] + ' ставит ультиматум (3 дн. — закрой дело сферы)');
                }
            }
        }
        if (arr.some(Boolean)) s.dtr = arr; else delete s.dtr;
        if (s.ult && heroTrust(s, s.ult.h) > -2) delete s.ult;
        return arr;
    }
    function rulerStance(s) {
        var a = (s && Array.isArray(s.dst)) ? s.dst : [0, 0, 0];
        return { iron: a[0] || 0, guile: a[1] || 0, vow: a[2] || 0 };
    }
    function bumpStance(s, key) {
        if (!s || !(key in STANCE_IDX)) return rulerStance(s);
        var a = Array.isArray(s.dst) ? s.dst.slice(0, 3) : [0, 0, 0];
        a[STANCE_IDX[key]] = Math.min(99, (a[STANCE_IDX[key]] || 0) + 1);
        s.dst = a;
        return rulerStance(s);
    }
    function activeDoctrine(s) { return (s && (s.doc === 'iron' || s.doc === 'guile' || s.doc === 'vow')) ? s.doc : null; }
    function canAdoptDoctrine(s) {
        if (!s || s.done || activeDoctrine(s)) return false;
        var st = rulerStance(s);
        return lairsLeft(s) <= 4 || st.iron >= 2 || st.guile >= 2 || st.vow >= 2;
    }
    function adoptDoctrine(s, docId) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (activeDoctrine(s)) return { ok: false, reason: 'chosen' };
        if (docId !== 'iron' && docId !== 'guile' && docId !== 'vow') return { ok: false, reason: 'arg' };
        if (!canAdoptDoctrine(s)) return { ok: false, reason: 'locked' };
        s.doc = docId;
        var dm = D.DOCTRINES && D.DOCTRINES[docId];
        pushLog(s, '👑 Доктрина Королевства: «' + (dm ? dm.name : docId) + '» (на всю карту)');
        return { ok: true, doc: docId };
    }
    function setSageFate(s, code) { if (s && (code === 'i' || code === 'e' || code === 'x')) s.sf = code; }
    function heroUltimatum(s) { return (s && s.ult && s.ult.left > 0) ? s.ult : null; }
    function onUltimatumDeed(s, h) {
        if (!s || !s.ult || s.ult.h !== h) return false;
        delete s.ult;
        var curTr = heroTrust(s, h), needDelta = Math.max(1, -1 - curTr);
        adjustHeroTrust(s, { [h]: needDelta });
        pushLog(s, '🤝 Ультиматум снят: ' + D.HERO_NAME[SPHERES[h]] + ' вернулся в строй (+' + needDelta + ' доверия)');
        return true;
    }
    function tickUltimatum(s, protectedDay) {
        if (!s || !s.ult || protectedDay) return;
        s.ult.left = (s.ult.left || 1) - 1;
        if (s.ult.left <= 0) {
            var uh = s.ult.h; delete s.ult;
            addFacShadow(s, uh, 0.5);
            pushLog(s, '⚠ Ультиматум «' + D.HERO_NAME[SPHERES[uh]] + '» истёк: +0,5 тени в его регионе');
        }
    }

    // --- 3.16 Волна 2: Сделки с Пороками, Приказ гарнизону, Чёрные обозы и Пограничный Пакт ---
    var BORDER_PAIRS = [[0, 1], [1, 2], [2, 3], [3, 0]];
    var BORDER_NODES = [[4, 12, 5, 13], [14, 22, 13, 21], [20, 28, 21, 29], [30, 6, 29, 5]];
    function availableBargain(s) {
        if (!s || s.done || s.brg || s.brgd || !D.BARGAINS) return null;
        if (!s.fac[0].dead && (s.deb > 0 || (Array.isArray(s.wn) && s.wn.some(Boolean)))) return D.BARGAINS.sloth;
        if (!s.fac[1].dead && ((s.amb && !s.amb.brk) || (s.dom && !s.dom.ok))) return D.BARGAINS.distract;
        var fcs = planForecasts(s);
        if (!s.fac[2].dead && fcs.some(function(fc) { return fc && fc.out === 'pass'; })) return D.BARGAINS.gloom;
        if (!s.fac[3].dead && ((s.res.g < 30 && (s.wk > 0 || s.bc > 0)) || (s.pend && s.pend.h && s.pend.h.some(function(v) { return v > 0; })))) return D.BARGAINS.estrange;
        return null;
    }
    function acceptBargain(s, id) {
        if (!s || s.done || s.brg || s.brgd) return { ok: false, reason: 'busy' };
        var avail = availableBargain(s);
        if (!avail || (id && id !== avail.id)) return { ok: false, reason: 'unavailable' };
        var bid = avail.id; s.brgd = 1;
        if (bid === 'sloth') {
            if (s.deb > 0) delete s.deb; else s.res.g += 40;
            if (Array.isArray(s.wn)) for (var i = 0; i < 4; i++) if (s.wn[i]) { s.wn[i] = null; break; }
            if (Array.isArray(s.wn) && s.wn.every(function(x) { return !x; })) delete s.wn;
            addFacShadow(s, 0, 2.5);
            s.brg = { id: 'sloth', left: 5 };
        } else if (bid === 'distract') {
            var tgt = -1;
            for (var fi = 0; fi < 4; fi++) if (!s.fac[fi].dead && isHostile(s, FAC[fi].bastion)) { tgt = FAC[fi].bastion; break; }
            if (tgt < 0) for (var ni = 0; ni < N; ni++) if (isHostile(s, ni) && s.gar[ni] > 0) { tgt = ni; break; }
            if (tgt >= 0) s.gar[tgt] = weakenedGar(s.gar[tgt], Math.round(NODES[tgt].gar * C.WEAKEN_GAR_FLOOR), 0.82);
            s.brg = { id: 'distract', left: 7 };
        } else if (bid === 'gloom') {
            var fcs2 = planForecasts(s), bestF = -1, bestP = -1;
            for (var gf = 0; gf < 4; gf++) if (fcs2[gf] && fcs2[gf].out === 'pass' && fcs2[gf].power > bestP) { bestP = fcs2[gf].power; bestF = gf; }
            if (bestF >= 0) { if (!s.dp) s.dp = {}; s.dp[bestF] = 'bargain'; }
            var gb = FAC[2].bastion; if (!s.fac[2].dead && s.gar[gb] > 0) s.gar[gb] = Math.round(s.gar[gb] * 1.15);
            s.brg = { id: 'gloom', left: 3 };
        } else if (bid === 'estrange') {
            s.res.g += 80;
            s.brg = { id: 'estrange', left: 5, due: 100 };
        }
        pushLog(s, '😈 Сделка «' + avail.name + '»: ' + avail.offer + ' (цена: ' + avail.price + ')');
        return { ok: true, id: bid, bargain: s.brg };
    }
    function repayBargain(s) {
        if (!s || s.done || !s.brg || s.brg.id !== 'estrange') return { ok: false, reason: 'none' };
        var due = s.brg.due || 100;
        if (s.res.g < due) return { ok: false, reason: 'gold', need: due };
        s.res.g -= due; delete s.brg;
        pushLog(s, '💰 Кровавый заём Отчуждения погашен (−' + due + ' 💰)');
        return { ok: true, paid: due };
    }
    function tickBargain(s, protectedDay) {
        if (!s || !s.brg) return;
        if (s.brg.id === 'gloom' || s.brg.id === 'distract') return;
        s.brg.left--;
        if (s.brg.left > 0) return;
        if (s.brg.id === 'estrange') {
            var due = s.brg.due || 100;
            if (s.res.g >= due) { s.res.g -= due; pushLog(s, '💰 Кровавый заём списан в срок (−' + due + ' 💰)'); }
            else {
                if (!protectedDay) addFacShadow(s, 3, 2);
                s.brgp = 1;
                try { Object.defineProperty(s, '_brgpFresh', { value: s.day, enumerable: false, writable: true, configurable: true }); }
                catch (e) { s._brgpFresh = s.day; }
                pushLog(s, '🩸 Просрочен Кровавый заём: +2 тени Отчуждения и +10% жалования до понедельника!');
            }
        }
        delete s.brg;
    }
    function resolveBargainWeekEnd(s) {
        if (!s || !s.brg) return;
        if (s.brg.id === 'distract') {
            addFacShadow(s, 1, 3);
            pushLog(s, '🔥 «Десять огней» не закрыты Фокус-осадой: +3 тени Рассеянности!');
            delete s.brg;
        }
    }
    function garrisonOrder(s, t) { return (s && Array.isArray(s.co) && t >= 0 && t < 4 && s.co[t]) ? s.co[t] : 'hold'; }
    function setGarrisonOrder(s, t, order) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (!(t >= 0 && t < 4) || s.sg[t] !== 1) return { ok: false, reason: 'nosiege' };
        if (order !== 'hold' && order !== 'burn' && order !== 'underground') return { ok: false, reason: 'arg' };
        var arr = Array.isArray(s.co) ? s.co.slice(0, 4) : [null, null, null, null];
        arr[t] = order === 'hold' ? null : order;
        if (arr.some(Boolean)) s.co = arr; else delete s.co;
        var gm = D.GARRISON_ORDERS && D.GARRISON_ORDERS[order];
        pushLog(s, '🏰 Приказ гарнизону «' + NODES[D.TOWNS[t]].name + '»: ' + (gm ? gm.name : order));
        return { ok: true, order: order };
    }
    function blackConvoyInfo(s) {
        if (!s || !s.bcv || !Array.isArray(s.bcv.rt) || !s.bcv.rt.length) return null;
        var st = Math.max(0, Math.min(s.bcv.rt.length - 1, s.bcv.st || 0));
        return { f: s.bcv.f, node: s.bcv.rt[st], route: s.bcv.rt.slice(), step: st, left: Math.max(1, s.bcv.left || 1) };
    }
    function spawnBlackConvoy(s) {
        if (!s || s.done || (s.mp || 1) < 2 || s.own.charAt(LAIR) === '1') { if (s) delete s.bcv; return null; }
        var alive = [];
        for (var f = 0; f < 4; f++) if (!s.fac[f].dead && s.own.charAt(FAC[f].bastion) === facCode(f)) alive.push(f);
        if (!alive.length) { delete s.bcv; return null; }
        var fPick = alive[(s.wk || 0) % alive.length], bId = FAC[fPick].bastion, campId = fPick * 8 + 4;
        s.bcv = { f: fPick, rt: [campId, bId, LAIR], st: 0, left: 2 };
        pushLog(s, '🏴 Чёрный обоз «' + FAC[fPick].name + '» вышел к Цитадели (2 дн. на перехват)!');
        return blackConvoyInfo(s);
    }
    function tickBlackConvoy(s) {
        if (!s || !s.bcv) return null;
        if (s.done || s.own.charAt(LAIR) === '1' || (s.fac[s.bcv.f] && s.fac[s.bcv.f].dead)) { delete s.bcv; return null; }
        s.bcv.left = (s.bcv.left || 1) - 1;
        if (s.bcv.left <= 0) {
            if (s.own.charAt(LAIR) !== '1') s.gar[LAIR] = (s.gar[LAIR] || 0) + 40;
            pushLog(s, '🏴 Чёрный обоз дошёл до Цитадели: гарнизон +40!');
            delete s.bcv;
            return { arrived: true };
        }
        s.bcv.st = Math.min(s.bcv.rt.length - 1, (s.bcv.st || 0) + 1);
        return { arrived: false, node: s.bcv.rt[s.bcv.st], left: s.bcv.left };
    }
    // Считаем только открытый путь без обязательного боя или события.
    function convoyPlan(s, selected) {
        var bc = blackConvoyInfo(s), best = null;
        if (!bc || s.done) return null;
        s.heroes.forEach(function(hero, h) {
            if (isHeroCaptive(s, h)) return;
            [bc.node].concat(ADJ[bc.node]).forEach(function(n) {
                var cost = 1;
                if (hero.node !== n) {
                    if (s.seen[n] !== '1' || heroStance(s, h) === 'camp') return;
                    var r = route(s, h, n);
                    if (!r || r.battleNode !== null || r.eventNode !== null || r.steps.some(function(i) { return s.seen[i] !== '1'; })) return;
                    cost += r.cost;
                }
                var need = Math.max(0, cost - s.ap[h]);
                if (!best || need < best.need || (need === best.need && (cost < best.cost || (cost === best.cost && h === selected)))) {
                    best = { h: h, node: n, cost: cost, need: need };
                }
            });
        });
        return best;
    }
    function interceptBlackConvoy(s, h) {
        if (!s || s.done || !s.bcv) return { ok: false, reason: 'none' };
        if (!(h >= 0 && h < 4) || isHeroCaptive(s, h)) return { ok: false, reason: 'hero' };
        var bc = blackConvoyInfo(s), hn = s.heroes[h].node;
        if (hn !== bc.node && ADJ[hn].indexOf(bc.node) < 0) return { ok: false, reason: 'pos', node: bc.node };
        if (s.ap[h] < 1) return { ok: false, reason: 'ap' };
        s.ap[h] -= 1;
        var rk = D.RES_KEY[SPHERES[bc.f]];
        s.res.g += 45; s.res[rk] = (s.res[rk] || 0) + 3;
        delete s.bcv;
        pushLog(s, '⚔ Чёрный обоз перехвачен («' + D.HERO_NAME[SPHERES[h]] + '»): +45 💰, +3 ' + D.RES_ICON[rk]);
        return { ok: true, gold: 45, res: 3, resKey: rk };
    }
    function borderPactInfo(s) {
        if (!s || !s.bp || !(s.bp.p >= 0 && s.bp.p < 4)) return null;
        var pair = BORDER_PAIRS[s.bp.p];
        return { pair: s.bp.p, a: pair[0], b: pair[1], doneA: !!s.bp.a, doneB: !!s.bp.b, active: !!s.bp.on };
    }
    function chooseBorderPact(s, pairIdx) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        if (s.bp) return { ok: false, reason: 'chosen' };
        if (!(pairIdx >= 0 && pairIdx < 4)) return { ok: false, reason: 'arg' };
        var pr = BORDER_PAIRS[pairIdx];
        s.bp = { p: pairIdx, a: s.dc[pr[0]] > 0 ? 1 : 0, b: s.dc[pr[1]] > 0 ? 1 : 0, on: 0 };
        if (s.bp.a && s.bp.b) { s.bp.on = 1; adjustHeroTrust(s, { [pr[0]]: 1, [pr[1]]: 1 }); }
        pushLog(s, '🤝 Пограничный Пакт: «' + D.SPHERE_NAME[SPHERES[pr[0]]] + ' + ' + D.SPHERE_NAME[SPHERES[pr[1]]] + '» (0 ОД)');
        return { ok: true, pact: borderPactInfo(s) };
    }
    function onBorderPactDeed(s, h) {
        if (!s || !s.bp || s.bp.on) return false;
        var pr = BORDER_PAIRS[s.bp.p]; if (!pr) return false;
        if (h === pr[0]) s.bp.a = 1;
        if (h === pr[1]) s.bp.b = 1;
        if (s.bp.a && s.bp.b) {
            s.bp.on = 1;
            adjustHeroTrust(s, { [pr[0]]: 1, [pr[1]]: 1 });
            pushLog(s, '⚔ Боевое братство («' + D.SPHERE_NAME[SPHERES[pr[0]]] + ' + ' + D.SPHERE_NAME[SPHERES[pr[1]]] + '»): рубеж за 1 ОД, +12% силы и +1 доверия!');
            return true;
        }
        return false;
    }
    function borderPactBonus(s, h, nodeId) {
        if (!s || !s.bp || !s.bp.on) return false;
        var pr = BORDER_PAIRS[s.bp.p]; if (!pr) return false;
        var sp = NODES[nodeId] && NODES[nodeId].sphere ? SPHERES.indexOf(NODES[nodeId].sphere) : -1;
        return (h === pr[0] || h === pr[1]) && (sp === pr[0] || sp === pr[1]);
    }

    // --- 3.17 Волна 3: Именные полки, Стена Павших, Тризна, Тень Поверенного, Печать Призрака и Железный Обет ---
    function namedRegiments(s, h) {
        if (!s || !Array.isArray(s.nr)) return [];
        return (typeof h === 'number') ? s.nr.filter(function(r) { return r.h === h; }) : s.nr.slice();
    }
    function namedRegimentOf(s, h, tier) {
        if (!s || !Array.isArray(s.nr)) return null;
        for (var i = 0; i < s.nr.length; i++) if (s.nr[i].h === h && s.nr[i].tier === tier) return s.nr[i];
        return null;
    }
    function nameRegiment(s, h, tier, name, motto, cid) {
        if (!s || s.done || !(h >= 0 && h < 4) || D.UNIT_KEYS.indexOf(tier) < 0) return { ok: false, reason: 'arg' };
        if (!((s.heroes[h].army[tier] || 0) > 0) || unitVet(s, h, tier).rank < 1) return { ok: false, reason: 'vet' };
        var clean = String(name || '').replace(/[\r\n<>]/g, '').trim().slice(0, 24);
        if (!clean) return { ok: false, reason: 'name' };
        var mClean = String(motto || (D.NAMED_MOTTOS && D.NAMED_MOTTOS[0]) || 'Не отступим').replace(/[\r\n<>]/g, '').trim().slice(0, 24);
        if (!Array.isArray(s.nr)) s.nr = [];
        var ex = namedRegimentOf(s, h, tier);
        if (ex) { ex.name = clean; ex.motto = mClean; if (cid > 0) ex.cid = Math.floor(cid); return { ok: true, reg: ex }; }
        if (s.nr.length >= 4) return { ok: false, reason: 'max' };
        var reg = { h: h, tier: tier, name: clean, motto: mClean, b: 0 };
        if (cid > 0) reg.cid = Math.floor(cid);
        s.nr.push(reg);
        pushLog(s, '🏅 Полк наречён: «' + clean + '» (' + D.UNITS[tier].name + ') — «' + mClean + '»');
        return { ok: true, reg: reg };
    }
    function recordFallenRegiment(s, h, tier, nodeId, meta) {
        if (!s || !meta) return;
        if (!Array.isArray(s.wf)) s.wf = [];
        var entry = { name: String(meta.name || D.UNITS[tier].name).slice(0, 24), tier: tier, node: nodeId, day: s.day };
        if (meta.cid > 0) entry.cid = meta.cid;
        s.wf.push(entry);
        if (s.wf.length > 6) s.wf = s.wf.slice(-6);
        if (Array.isArray(s.nr)) {
            s.nr = s.nr.filter(function(r) { return !(r.h === h && r.tier === tier); });
            if (!s.nr.length) delete s.nr;
        }
        var priority = function(r) { return r ? (r.cid ? 2 : 0) + (r.motto ? 1 : 0) : -1; };
        if (priority(s.trzn) > priority(meta)) {
            pushLog(s, '🕯 На Стене Павших: «' + entry.name + '» · текущая Тризна продолжается');
            return;
        }
        s.trzn = { h: h, tier: tier, name: entry.name, cid: meta.cid || 0, left: 3 };
        if (meta.motto) { s.trzn.motto = meta.motto; s.trzn.b = (meta.b || 0) + 1; }
        pushLog(s, '🕯 На Стене Павших: полк «' + entry.name + '» пал у «' + NODES[nodeId].name + '» · Тризна 3 дн.');
    }
    function fallenWall(s) { return (s && Array.isArray(s.wf)) ? s.wf.slice() : []; }
    function triznaInfo(s) { return (s && s.trzn && s.trzn.left > 0) ? s.trzn : null; }
    function onTriznaDeed(s, h, cid) {
        if (!s || !s.trzn) return null;
        var tz = s.trzn;
        var match = tz.cid > 0 ? (Number(cid) === Number(tz.cid)) : (h === tz.h);
        if (!match) return null;
        var prevN = s.heroes[tz.h].army[tz.tier] || 0;
        s.heroes[tz.h].army[tz.tier] = prevN + 1;
        blendUnitXp(s, tz.h, tz.tier, prevN, 1, 4);
        if (tz.motto && !namedRegimentOf(s, tz.h, tz.tier)) {
            var revived = nameRegiment(s, tz.h, tz.tier, tz.name, tz.motto, tz.cid);
            if (revived.ok) revived.reg.b = Math.min(999, tz.b || 0);
        }
        var done = { h: tz.h, tier: tz.tier, name: tz.name };
        delete s.trzn;
        pushLog(s, '🕯 Тризна исполнена: знамя «' + done.name + '» поднято вновь (+1 ' + D.UNITS[done.tier].name + ' ★)!');
        return done;
    }
    function tickTrizna(s) {
        if (!s || !s.trzn) return;
        s.trzn.left = (s.trzn.left || 1) - 1;
        if (s.trzn.left <= 0) delete s.trzn;
    }
    function envoyCurseActive(s) {
        if (!s || s.done) return false;
        if (typeof s.ec === 'number' && s.ec === (s.wk || 0)) return false;
        return !!(activeCrisis(s) || (s.nem && Object.keys(s.nem).length >= 2));
    }
    function onBossDefeated(s) {
        if (!s || s.done) return { ok: false, reason: 'done' };
        var hadCurse = envoyCurseActive(s);
        s.ec = s.wk || 0;
        var drop = 0;
        if (s.own.charAt(LAIR) !== '1' && s.gar[LAIR] > 0) {
            var fl = Math.round(NODES[LAIR].gar * C.WEAKEN_GAR_FLOOR), was = s.gar[LAIR];
            s.gar[LAIR] = weakenedGar(was, fl, 0.92);
            drop = was - s.gar[LAIR];
        }
        pushLog(s, '👑 Поверенный Тьмы пал: Тень снята' + (drop > 0 ? (', Цитадель −' + drop + ' гарн.!') : '!'));
        return { ok: true, curseLifted: hadCurse, citadelDrop: drop };
    }
    function vicePersonality(s, f) {
        if (!s || (s.mp || 1) < 2 || !(f >= 0 && f < 4) || !D.VICE_PERSONALITIES) return null;
        return D.VICE_PERSONALITIES[FAC[f].id] || null;
    }
    function toB64Url(str) {
        if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        if (typeof TextEncoder === 'function') {
            var u8 = new TextEncoder().encode(str), bin = '';
            for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        }
        var safe = String(str).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g, function(m) { return m.length > 1 ? m.charAt(0) + '\uFFFD' : '\uFFFD'; });
        var bytes = encodeURIComponent(safe).replace(/%([0-9A-F]{2})/g, function(_, p) { return String.fromCharCode(parseInt(p, 16)); });
        return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function fromB64Url(b64) {
        var norm = String(b64).replace(/-/g, '+').replace(/_/g, '/');
        while (norm.length % 4) norm += '=';
        if (typeof Buffer !== 'undefined') return Buffer.from(norm, 'base64').toString('utf8');
        var bin = atob(norm), pct = '';
        for (var i = 0; i < bin.length; i++) pct += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
        return decodeURIComponent(pct);
    }
    function sealHash(str) { return (hashStr('NDG1|' + str) & 0xffff).toString(16).padStart(4, '0'); }
    var SEAL_MAX = 1536;
    function encodeGhostSeal(s, pillarName) {
        if (!s) return '';
        var snap = buildGhostSnapshot(s, pillarName);
        var pack = { m: snap.mp, p: snap.pow, a: snap.army };
        if (snap.nr) pack.n = snap.nr;
        if (snap.pillar) pack.l = snap.pillar;
        var raw = JSON.stringify(pack);
        return 'NDG1.' + toB64Url(raw) + '.' + sealHash(raw);
    }
    function decodeGhostSeal(code) {
        if (typeof code !== 'string' || code.length > SEAL_MAX) return null;
        var parts = code.trim().split('.');
        if (parts.length !== 3 || parts[0] !== 'NDG1' || !/^[A-Za-z0-9_-]+$/.test(parts[1]) || !/^[0-9a-f]{4}$/i.test(parts[2])) return null;
        try {
            var raw = fromB64Url(parts[1]);
            if (sealHash(raw) !== parts[2].toLowerCase()) return null;
            var obj = JSON.parse(raw);
            if (!obj || typeof obj !== 'object' || !obj.a || typeof obj.a !== 'object') return null;
            var army = {};
            D.UNIT_KEYS.forEach(function(k) { var c = Math.max(0, Math.min(999, Math.floor(Number(obj.a[k]) || 0))); if (c > 0) army[k] = c; });
            if (!Object.keys(army).length) army.t1 = 10;
            var nr = {};
            if (obj.n && typeof obj.n === 'object') D.UNIT_KEYS.forEach(function(k) { var v = String(obj.n[k] || '').replace(/[\r\n<>]/g, '').trim().slice(0, 24); if (v) nr[k] = v; });
            return {
                mp: Math.max(1, Math.min(999, Math.floor(Number(obj.m) || 1))),
                pow: Math.max(30, Math.min(50000, Math.floor(Number(obj.p) || 60))),
                army: army,
                nr: Object.keys(nr).length ? nr : undefined,
                pillar: String(obj.l || '').replace(/[\r\n<>]/g, '').trim().slice(0, 24),
                external: true
            };
        } catch (e) { return null; }
    }
    function townTraditionDef(s, t) {
        return (s && Array.isArray(s.tdn) && t >= 0 && t < 4) ? Math.min(2, Math.max(0, s.tdn[t] || 0)) * 10 : 0;
    }
    function setTraditions(s, arr) {
        if (!s || !Array.isArray(arr)) return;
        var out = [0, 1, 2, 3].map(function(i) { return Math.min(2, Math.max(0, Math.round(Number(arr[i]) || 0))); });
        if (out.some(Boolean)) s.tdn = out; else delete s.tdn;
    }
    function isIronVow(s) { return !!(s && s.im && (s.mp || 1) >= 2); }
    function enableIronVow(s) {
        if (!s || s.done || (s.mp || 1) < 2 || (s.wk || 0) > 0 || s.im) return { ok: false, reason: 'locked' };
        s.im = 1;
        pushLog(s, '☠ Железный Обет принят: без анти-спирали; падение последнего города = поражение карты (карточки и Зал Славы целы)');
        return { ok: true };
    }
    function buildBeaconLines(s) {
        if (!s || s.done) return [];
        var clip = function(str, max) {
            return String(str || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 90);
        };
        var out = [];
        if (s.cap && s.cap.left > 0 && SPHERES[s.cap.h]) {
            var spC = SPHERES[s.cap.h];
            out.push(clip('⛓ ' + D.HERO_NAME[spC] + ' в плену (' + s.cap.left + ' дн.): дело «' + D.SPHERE_NAME[spC] + '» → выкуп или засада', 90));
        }
        var fcs = planForecasts(s).filter(function(fc) { return fc && fc.out === 'pass' && fc.node >= 0 && NODES[fc.node]; });
        if (fcs.length && out.length < 2) {
            fcs.sort(function(a, b) {
                return (b.falls ? 1 : 0) - (a.falls ? 1 : 0) || (b.siege || 0) - (a.siege || 0) || (b.power - b.def) - (a.power - a.def);
            });
            var top = fcs[0];
            out.push(clip('⚔ ' + FAC[top.f].name + ' идёт на ' + NODES[top.node].name + ' (' + top.power + ' против ' + top.def + '). Поставь героя на цель до понедельника', 90));
        }
        if (out.length < 2 && s.brg && D.BARGAINS && D.BARGAINS[s.brg.id]) {
            var due = s.brg.due != null ? s.brg.due : s.brg.debt;
            if (s.brg.id === 'estrange' && (due || 0) > 0) {
                out.push(clip('😈 Сделка «' + D.BARGAINS.estrange.name + '»: долг ' + due + '💰 (' + (s.brg.left || 0) + ' дн.)', 90));
            } else if (s.brg.id === 'gloom' && s.brg.left > 0) {
                out.push(clip('😈 Сделка «' + D.BARGAINS.gloom.name + '»: осталось ' + s.brg.left + ' боёв', 90));
            } else if (s.brg.id === 'distract') {
                out.push(clip('😈 Сделка «' + D.BARGAINS.distract.name + '»: закрой Фокус-осаду до понедельника', 90));
            } else if (s.brg.left > 0) {
                out.push(clip('😈 Сделка «' + D.BARGAINS[s.brg.id].name + '»: осталось ' + s.brg.left + ' дн.', 90));
            }
        }
        var tr = triznaInfo(s);
        if (out.length < 2 && tr) {
            var target = tr.cid > 0 ? 'связанное дело' : 'дело сферы «' + D.SPHERE_NAME[SPHERES[tr.h]] + '»';
            out.push(clip('🕯 Тризна (' + tr.left + ' дн.) · Выполни ' + target + ', чтобы вернуть ветерана', 90));
        }
        return out.slice(0, 2);
    }
    function buildBeaconMeta(s) {
        if (!s || typeof s !== 'object') return null;
        var pow = 0;
        for (var i = 0; i < 4; i++) pow += Math.round(armyPower(s, i) || 0);
        var apLeft = Array.isArray(s.ap) ? s.ap.reduce(function(a, b) { return a + (Number(b) || 0); }, 0) : 0;
        var apToday = Array.isArray(s.apDay) ? s.apDay.reduce(function(a, b) { return a + (Number(b) || 0); }, 0) : 0;
        var dtw = 7;
        if (typeof s.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.day)) {
            var dow = new Date(s.day + 'T12:00:00Z').getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
            dtw = dow === 1 ? 7 : ((8 - dow) % 7 || 7);
        }
        return {
            mp: Math.max(1, Math.min(99, Math.floor(Number(s.mp) || 1))),
            wk: Math.max(1, Math.min(999, Math.floor(Number(s.wk) || 0) + 1)),
            lairs: Math.max(0, Math.min(5, 5 - lairsLeft(s))),
            towns: Math.max(0, Math.min(4, townsOwned(s))),
            g: Math.max(0, Math.min(999999, Math.round(Number(s.res && s.res.g) || 0))),
            pow: Math.max(0, Math.min(999999, Math.round(pow))),
            ap: Math.max(0, Math.min(24, Math.floor(apLeft))),
            apDay: Math.max(0, Math.min(24, Math.floor(apToday))),
            dtw: dtw
        };
    }

    // ---------- 3.19: Гримуар Похода (Мана Дисциплины), Глава 1, Цена тактики, Оборона/Поход, Эстафета, Рекорды ----------
    function traditionCount(s, h) {
        return (s && Array.isArray(s.tdn) && h >= 0 && h < 4) ? Math.max(0, Math.min(2, Math.floor(s.tdn[h]) || 0)) : 0;
    }
    function manaMax(s) {
        return (C.MANA_MAX || 4) + (_rb.living && _rb.living.crownArchon ? 1 : 0);
    }
    function spellPotency(s, h, spellId) {
        var hs = heroStats(s, h);
        var spwrBonus = Math.max(0, (hs.spwr - (hs.base ? hs.base.spwr : 1))) * 0.08;
        var p = 1 + (C.TRAD_SPELL_BONUS || 0.15) * traditionCount(s, h) + spwrBonus;
        if (hasPerk(s, h, 'arc')) p += 0.25;
        if (hasFieldRelic(s, h, 'scep')) p += 0.15;
        var rf = heroFieldRelics(s, h);
        if (rf.sets.indexOf('arcane') >= 0) p += 0.25;
        if (spellId && D.SPELLS && D.SPELLS[spellId]) {
            var sp = D.SPELLS[spellId];
            if ((spellId === 'firewall' || spellId === 'chain') && hasFieldRelic(s, h, 'orb')) p += 0.20;
            if (spellId === 'resurrect' && hasFieldRelic(s, h, 'seal')) p += 0.20;
            var scIdx = sp.school ? SPHERES.indexOf(sp.school) : -1;
            if (scIdx >= 0 && spellResonance(s, scIdx)) p += 0.25;
        }
        return Math.round(p * 100) / 100;
    }
    function mana(s) {
        return (s && s.mpw > 0) ? Math.min(manaMax(s), Math.floor(s.mpw)) : 0;
    }
    function grantMana(s, amt) {
        if (!s || !(amt > 0)) return 0;
        var cap = manaMax(s), cur = mana(s), add = Math.min(Math.floor(amt), cap - cur);
        if (add > 0) s.mpw = cur + add;
        return add;
    }
    function spendMana(s, amt) {
        amt = Math.floor(Number(amt) || 0);
        if (!s || !(amt > 0) || mana(s) < amt) return false;
        var next = mana(s) - amt;
        if (next > 0) s.mpw = next; else delete s.mpw;
        return true;
    }
    function settleBattleMana(s, manualOut) {
        if (!s || !manualOut || typeof manualOut !== 'object') return;
        var spent = Math.max(0, Math.floor(Number(manualOut.spellCost) || 0));
        var gained = Math.max(0, Math.floor(Number(manualOut.manaGain) || 0));
        var net = spent - gained;
        if (net > 0) {
            var take = Math.min(mana(s), net);
            if (take > 0) spendMana(s, take);
        } else if (net < 0) {
            grantMana(s, -net);
        }
    }
    function hasHaste(s, h) {
        return !!(s && h >= 0 && h < 4 && ((s.hst || 0) & (1 << h)));
    }
    function onDeedHarmonyMana(s) {
        if (!s || s.done || s.mpd === s.day) return 0;
        var active = 0;
        for (var i = 0; i < 4; i++) if (s.dc[i] > 0) active++;
        if (active < 2) return 0;
        var mg = grantMana(s, 1);
        s.mpd = s.day;
        if (mg > 0) pushLog(s, '✨ Гармония дня (2+ сферы): +' + mg + ' Мана Дисциплины (' + mana(s) + '/' + manaMax(s) + ')');
        return mg;
    }
    function castMapSpell(s, h, spellId, targetNodeId) {
        if (!s || s.done || !(h >= 0 && h < 4) || isHeroCaptive(s, h)) return { ok: false, reason: 'state' };
        var sp = D.SPELLS && D.SPELLS[spellId];
        if (!sp || sp.scope !== 'map') return { ok: false, reason: 'spell' };
        if (mana(s) < sp.cost) return { ok: false, reason: 'mana' };
        if (spellId === 'haste') {
            if (hasHaste(s, h)) return { ok: false, reason: 'active' };
            spendMana(s, sp.cost);
            s.hst = (s.hst || 0) | (1 << h);
            pushLog(s, '⚡ Попутный ветер: ' + D.HERO_NAME[SPHERES[h]] + ' идёт по топям за 1 ОД и +10% темпа до полуночи');
            return { ok: true, spell: 'haste', hero: h, mana: mana(s) };
        }
        if (spellId === 'vision') {
            var id = Math.floor(Number(targetNodeId));
            if (!(id >= 0 && id < N) || !isHostile(s, id)) return { ok: false, reason: 'target' };
            spendMana(s, sp.cost);
            revealAround(s, id, 1);
            if (!Array.isArray(s.sc)) s.sc = [];
            if (s.sc.indexOf(id) < 0) { s.sc.push(id); s.sc.sort(function(a, b) { return a - b; }); }
            var orig = NODES[id].type === 'town' ? C.FAC_TOWN_GAR : NODES[id].gar;
            var was = s.gar[id], floor = Math.round(orig * C.WEAKEN_GAR_FLOOR);
            var pct = Math.round((C.SPELL_VISION_DROP || 0.05) * spellPotency(s, h, 'vision') * 1000) / 1000;
            var now = weakenedGar(was, floor, 1 - pct);
            if (now < was) s.gar[id] = now;
            var drop = was - now;
            pushLog(s, '👁 Орлиный глаз на «' + NODES[id].name + '»: карта и разведка открыты' + (drop > 0 ? ', гарнизон −' + drop : ''));
            return { ok: true, spell: 'vision', hero: h, node: id, drop: drop, gar: now, mana: mana(s) };
        }
        return { ok: false, reason: 'spell' };
    }

    function chapter1Info(s) {
        if (!s || !s.ch1) return null;
        var sp = s.ch1.sp, spKey = SPHERES[sp] || 'body';
        return {
            sp: sp, sphere: spKey, sphereName: D.SPHERE_NAME[spKey], heroName: D.HERO_NAME[spKey],
            mineId: D.MINES[sp], campId: CH1_CAMPS[sp], st: s.ch1.st, p: s.ch1.p || null,
            inTime: !!s.ch1.w, canPick: s.ch1.st === 1, done: s.ch1.st === 3
        };
    }
    function checkChapter1(s, trigger, effects) {
        if (!s || s.done || !s.ch1 || s.ch1.st !== 2) return false;
        var c = s.ch1, ok = false;
        if (c.p === 'hold') {
            var ownsMine = s.own.charAt(D.MINES[c.sp]) === '1';
            ok = ownsMine && (trigger === 'weekEnd' || (trigger === 'build' && (s.stk[c.sp] || 0) >= 2));
        } else if (c.p === 'push') {
            ok = CH1_CAMPS.some(function(cid) { return s.own.charAt(cid) === '1'; }) || s.ob.some(function(v) { return v === 2; });
        }
        if (!ok) return false;
        c.st = 3;
        if ((s.wk || 0) <= 1) c.w = 1;
        var gAdd = C.CH1_GOLD || 35, xpAdd = C.CH1_XP || 2;
        s.res.g += gAdd;
        var mg = grantMana(s, 1);
        grantUnitXp(s, c.sp, xpAdd);
        var supId = c.p === 'push' ? 'bolts' : 'aegis';
        var gotSup = false;
        if (heroSupplies(s, c.sp).length < (C.SUPPLY_CARRY_MAX || 2)) {
            if (!Array.isArray(s.ws)) s.ws = [[], [], [], []];
            s.ws[c.sp].push(supId);
            gotSup = true;
        }
        var msg = '📜 Глава 1 завершена' + (c.w ? ' (👑 в срок!)' : '') + ': +' + gAdd + ' 💰' + (mg > 0 ? ', +1 ✨' : '') + ', +' + xpAdd + ' XP ★' + (gotSup && D.WAR_SUPPLIES && D.WAR_SUPPLIES[supId] ? ', ' + D.WAR_SUPPLIES[supId].icon + ' ' + D.WAR_SUPPLIES[supId].short : '');
        pushLog(s, msg);
        if (Array.isArray(effects)) effects.push(msg);
        return true;
    }
    function chooseChapter1(s, path) {
        if (!s || s.done || !s.ch1 || s.ch1.st !== 1) return { ok: false, reason: 'state' };
        if (path !== 'hold' && path !== 'push') return { ok: false, reason: 'path' };
        s.ch1.p = path;
        s.ch1.st = 2;
        pushLog(s, '📜 Глава 1: выбран путь «' + (path === 'push' ? 'Прорыв к заставе' : 'Удержать рубеж') + '»');
        checkChapter1(s, 'pick');
        return { ok: true, ch1: chapter1Info(s) };
    }

    function tacticLossReport(s, h, id, tactic) {
        var f = forecast(s, h, id, tactic), army = (s && s.heroes && s.heroes[h] && s.heroes[h].army) || {};
        var po = regimentOath(s), losses = [], vetRisks = [];
        D.UNIT_KEYS.forEach(function(k) {
            var cnt = army[k] || 0, lost = (f.previewLosses && f.previewLosses[k]) || 0;
            if (cnt <= 0 || lost <= 0) return;
            var vet = unitVet(s, h, k), nr = namedRegimentOf(s, h, k);
            var isOath = !!(po && po.h === h && po.tier === k);
            var item = {
                tier: k, icon: D.UNITS[k].icon, name: nr ? nr.name : D.UNITS[k].name,
                lost: lost, left: Math.max(0, cnt - lost), wiped: cnt - lost <= 0,
                vetRank: vet.rank || 0, stars: vet.stars || '', named: !!nr, oath: isOath
            };
            losses.push(item);
            if (item.vetRank >= 1 || item.named || item.oath || k === 't4' || k === 't5' || k === 't6' || k === 't7') vetRisks.push(item);
        });
        return {
            forecast: f, losses: losses, vetRisks: vetRisks,
            vetSafe: vetRisks.length === 0, anyWiped: vetRisks.some(function(x) { return x.wiped; })
        };
    }
    function decisiveFactor(res) {
        if (!res || typeof res !== 'object') return '';
        var stObj = res.stance && D.STANCES && D.STANCES[res.stance];
        var tObj = res.tactic && D.TACTICS && D.TACTICS[res.tactic.kind || res.tactic];
        if (res.retreated) return '🏳 Организованный отход уберёг ядро армии и ветеранов от разгрома.';
        if (res.win) {
            if (res.spellUsed === 'blind') return '🌫 Ослепление погасило сильнейший фланг врага и переломило бой.';
            if (res.spellUsed === 'stoneskin') return '🪨 Каменная кожа удержала уязвимый фланг и сберегла ветеранов.';
            if (res.spellUsed === 'bloodlust') return '🔥 Жажда битвы разогнала ударный фланг и пробила строй врага.';
            if (res.spellUsed === 'firewall') return '☄ Огненная стена выжгла ряды противника до ближнего боя.';
            if (res.spellUsed === 'slow') return '⏳ Замедление сорвало натиск врага и дало преимущество темпа.';
            if (res.spellUsed === 'chain') return '⚡ Цепная молния прошила несколько флангов разом.';
            if (res.spellUsed === 'resurrect') return '✨ Воскрешение подняло павших ветеранов в критический момент.';
            if (res.spellUsed === 'dispel') return '🌀 Рассеивание сняло чары врага и вернуло контроль боя.';
            if ((res.flankCount || 0) >= 2) return '↪ ' + res.flankCount + ' фланговых охвата сломили боевой дух врага.';
            if (res.countered && stObj && tObj) return tObj.icon + ' ' + tObj.name + ' (×2) сняла стойку «' + stObj.name + '» и дала решающее преимущество.';
            if (res.playerWalls) return '🏰 Оборона стен дала +25% защиты и +20% залпа стрелков.';
            if (res.focusBreach) return '⚡ Прорыв Фокус-осады пробил стены и поднял дух (+15).';
            if (res.reinforceArrived) return '📯 Вовремя подоспевшее союзное подкрепление перевесило чашу боя.';
            if (res.hasHaste) return '⚡ Попутный ветер дал темп в Фазе 1 и усилил фланговый удар.';
            if (res.tradCount > 0) return '🏛 Закалка Традиций (+' + (res.tradCount * (C.TRAD_BATTLE_MORALE || 6)) + ' духа) удержала строй.';
            return '⚔ Перевес силы армии (×' + (isFinite(res.ratio) ? Number(res.ratio).toFixed(2) : '∞') + ') решил исход.';
        }
        var cmp = battleCompareMeta(res);
        var defGap = cmp ? cmp.deficit : Math.max(1, (res.def || 0) - (res.atk || 0) + 1);
        if (!res.countered && stObj) {
            if (stObj.counter === 'formation') return '💢 Не хватило +' + defGap + ' силы: 🛡 Строй режет потери, но для прорыва нужен найм, ⚔ Натиск или 🦊 Хитрость.';
            var ct = D.TACTICS && D.TACTICS[stObj.counter];
            if (ct) return '💢 Стойка «' + stObj.name + '» удержала рубеж (не хватило +' + defGap + ' силы) — в следующий раз бей ' + ct.icon + ' ' + ct.name + ' (×2).';
        }
        return '💢 Не хватило +' + defGap + ' силы — усиль полки в городе, подведи союзника или ослабь узел 👁 Орлиным глазом.';
    }
    function topThreatDilemma(s) {
        if (!s || s.done) return null;
        var fcs = planForecasts(s), cands = [];
        for (var f = 0; f < 4; f++) {
            var fc = fcs[f];
            if (!fc || fc.node < 0 || s.own.charAt(fc.node) !== '1') continue;
            if (fc.out !== 'pass' && !(fc.out === 'repel' && fc.thr <= fc.T + 1)) continue;
            var isTown = NODES[fc.node].type === 'town';
            cands.push({ fc: fc, urg: fc.falls ? 3 : (fc.out === 'pass' ? 2 : 1), isTown: isTown });
        }
        if (!cands.length) return null;
        cands.sort(function(a, b) {
            return b.urg - a.urg || (b.isTown ? 1 : 0) - (a.isTown ? 1 : 0) || (b.fc.power - b.fc.def) - (a.fc.power - a.fc.def);
        });
        var top = cands[0], fc0 = top.fc, nd = NODES[fc0.node];
        var rk = D.RES_KEY[nd.sphere || SPHERES[fc0.f]];
        var defense = { fortify: null, intercept: null };
        if (fc0.fx === 1 && !top.isTown) {
            var fxFullD = Array.isArray(s.fx) && s.fx.length >= C.PLAN_FX_MAX;
            defense.fortify = {
                can: !fxFullD && s.res[rk] >= C.PLAN_FX_COST && !s.done,
                full: fxFullD,
                cost: C.PLAN_FX_COST, resKey: rk, resIcon: D.RES_ICON[rk],
                defGain: planFxDef(s), afterOut: fc0.fxOut, afterThr: fc0.fxThr
            };
        }
        var dh = defendHeroFor(s, fc0.f);
        if (dh >= 0) {
            var vPow = Math.max(12, Math.round(facPower(s, fc0.f) * 0.85));
            var isWall = isWallDefenseTarget(s, fc0.node), ti = D.TOWNS.indexOf(fc0.node);
            var hnD = s.heroes[dh].node, fromD = planFrom(s, fc0.f, fc0.node);
            var heroPresentD = (hnD === fc0.node || ADJ[hnD].indexOf(fc0.node) >= 0 || (fromD >= 0 && ADJ[hnD].indexOf(fromD) >= 0));
            var hasGarD = (ti >= 0 && s.own.charAt(fc0.node) === '1' && townGarrisonPower(s, ti) > 0);
            var defBoost = isWall ? 1.30 : (heroStance(s, dh) === 'camp' ? 1.25 : 1.15);
            var pPow = Math.round(((heroPresentD ? armyPower(s, dh) : 0) + (hasGarD ? townGarrisonPower(s, ti) : 0)) * defBoost);
            defense.intercept = {
                hero: dh, heroName: D.HERO_NAME[SPHERES[dh]], apCost: C.DEFEND_AP_COST,
                hasAp: s.ap[dh] >= C.DEFEND_AP_COST, pPower: pPow, vPower: vPow, win: pPow > vPow, wallDefense: isWall
            };
        }
        // Альтернатива похода: сколько силы можно нанять прямо сейчас в городе сферы или ближайшая цель
        var march = { hirePower: 0, hireGold: 0, townIdx: -1, targetNode: -1, targetName: '', distAp: 0 };
        var prefTowns = [fc0.f, 0, 1, 2, 3];
        for (var pi = 0; pi < prefTowns.length; pi++) {
            var tIdx = prefTowns[pi];
            if (!townOwned(s, tIdx)) continue;
            var bestPw = 0, bestG = 0;
            D.UNIT_KEYS.forEach(function(k) {
                if (k !== 't1' && !(s.towns[tIdx].dw && s.towns[tIdx].dw[k])) return;
                var poolN = (s.towns[tIdx].pool && s.towns[tIdx].pool[k]) || 0;
                if (poolN <= 0) return;
                for (var q = poolN; q >= 1; q--) {
                    var gC = hireGold(s, k, q, tIdx), rNeed = resNeed(D.UNITS[k], q, tIdx);
                    if (canPay(s, gC, rNeed) === null) {
                        var pw = q * D.UNITS[k].power;
                        if (pw > bestPw) { bestPw = pw; bestG = gC; }
                        break;
                    }
                }
            });
            if (bestPw > 0) { march.hirePower = bestPw; march.hireGold = bestG; march.townIdx = tIdx; break; }
        }
        var hMarch = fc0.f, bestTgt = -1, bestDist = Infinity;
        if (!isHeroCaptive(s, hMarch)) NODES.forEach(function(cand) {
            if (cand.sphere !== SPHERES[hMarch] || !isHostile(s, cand.id)) return;
            var spM = shortestPath(s.heroes[hMarch].node, cand.id, s, hMarch);
            if (spM && spM.cost < bestDist) { bestDist = spM.cost; bestTgt = cand.id; }
        });
        if (bestTgt >= 0) { march.targetNode = bestTgt; march.targetName = NODES[bestTgt].name; march.distAp = bestDist; }
        return {
            threat: {
                f: fc0.f, facName: FAC[fc0.f].name, node: fc0.node, nodeName: nd.name,
                isTown: top.isTown, power: fc0.power, def: fc0.def, T: fc0.T, thr: fc0.thr,
                out: fc0.out, falls: !!fc0.falls, siege: fc0.siege || 0
            },
            defense: defense,
            march: march
        };
    }

    function relayPlan(s, from, to) {
        var empty = { ok: false, reason: 'arg', units: {}, totalCount: 0, powerMoved: 0, motivated: false, usedToday: false };
        if (!s || s.done || !(from >= 0 && from < 4) || !(to >= 0 && to < 4) || from === to) return empty;
        if (isHeroCaptive(s, from) || isHeroCaptive(s, to)) return Object.assign({}, empty, { reason: 'captive' });
        if (ADJ[s.heroes[from].node].indexOf(s.heroes[to].node) < 0) return Object.assign({}, empty, { reason: 'far' });
        var motivated = heroMotivated(s, from), usedToday = !!((s.rly || 0) & (1 << from));
        if (usedToday) return Object.assign({}, empty, { reason: 'used', motivated: motivated, usedToday: true });
        var army = s.heroes[from].army || {}, po = regimentOath(s), units = {}, totalCount = 0, powerMoved = 0;
        var keepTier = null, totalArmy = 0;
        D.UNIT_KEYS.forEach(function(k) {
            var n = army[k] || 0;
            if (n > 0) { totalArmy += n; if (!keepTier) keepTier = k; }
        });
        if (totalArmy <= 1) return Object.assign({}, empty, { reason: 'army', motivated: motivated, usedToday: usedToday });
        var keptOne = false;
        D.UNIT_KEYS.forEach(function(k) {
            var n = army[k] || 0;
            if (n <= 0) return;
            if (po && po.h === from && po.tier === k) { keptOne = true; return; }
            var take = (!keptOne && k === keepTier) ? (n - 1) : n;
            if (!keptOne && k === keepTier) keptOne = true;
            if (take > 0) {
                units[k] = take;
                totalCount += take;
                powerMoved += Math.round(take * D.UNITS[k].power * (1 + unitVet(s, from, k).atk));
            }
        });
        if (totalCount <= 0) return Object.assign({}, empty, { reason: 'army', motivated: motivated, usedToday: usedToday });
        if (!motivated) return { ok: false, reason: 'deed', units: units, totalCount: totalCount, powerMoved: powerMoved, motivated: false, usedToday: false };
        return { ok: true, reason: '', units: units, totalCount: totalCount, powerMoved: powerMoved, motivated: true, usedToday: false };
    }
    function canRelay(s, from, to) { return relayPlan(s, from, to).ok; }
    function relayTransfer(s, from, to) {
        var p = relayPlan(s, from, to);
        if (!p.ok) return { ok: false, reason: p.reason };
        Object.keys(p.units).forEach(function(k) {
            var mv = p.units[k], fromXp = unitXp(s, from, k), toHave = s.heroes[to].army[k] || 0;
            s.heroes[from].army[k] = Math.max(0, (s.heroes[from].army[k] || 0) - mv);
            s.heroes[to].army[k] = toHave + mv;
            blendUnitXp(s, to, k, toHave, mv, fromXp);
            if (s.heroes[from].army[k] <= 0) {
                setUnitXp(s, from, k, 0);
                migrateTierMeta(s, from, to, k);
            }
        });
        s.rly = (s.rly || 0) | (1 << from);
        pushLog(s, '🐎 Эстафета: ' + D.HERO_NAME[SPHERES[from]] + ' → ' + D.HERO_NAME[SPHERES[to]] + ' (+' + p.powerMoved + ' силы)');
        return { ok: true, moved: p.units, totalCount: p.totalCount, powerMoved: p.powerMoved };
    }
    function personalRecords(s) {
        var hof = (s && Array.isArray(s.hof)) ? s.hof : [];
        var mapsWon = hof.length;
        var bestWk = mapsWon ? hof.reduce(function(m, r) { return r.wk < m ? r.wk : m; }, Infinity) : null;
        var crownWins = hof.filter(function(r) { return !!r.ct; }).length;
        var bestCyc = mapsWon ? hof.reduce(function(m, r) { return (r.cyc || 0) > m ? (r.cyc || 0) : m; }, 0) : 0;
        var curWk = ((s && s.wk) || 0) + 1;
        return {
            mapsWon: mapsWon, bestWk: bestWk, crownWins: crownWins, bestCyc: bestCyc,
            firstMineWk: (s && s.rec && s.rec.m1) || null,
            firstBastionWk: (s && s.rec && s.rec.b1) || null,
            nemeses: (s && s.nemk) || 0, ghostWins: (s && s.ghw) || 0,
            ch1Done: !!(s && s.ch1 && s.ch1.st === 3), ch1InTime: !!(s && s.ch1 && s.ch1.w),
            curWk: curWk, paceVsBest: bestWk !== null ? (bestWk - curWk) : null
        };
    }

    // ---------- 3.21 «Орден и Арсенал»: Статы HoMM3, Перки, Эволюция ульт, Полевые реликвии и Школы магии ----------
    function heroPerks(s, h) {
        return (s && Array.isArray(s.hp) && h >= 0 && h < 4 && Array.isArray(s.hp[h])) ? s.hp[h] : [];
    }
    function hasPerk(s, h, id) {
        return heroPerks(s, h).indexOf(id) >= 0;
    }
    function perkSlots(s, h) {
        var lvl = (s && s.heroes && s.heroes[h] && s.heroes[h].lvl) || 1;
        return (lvl >= 2 ? 1 : 0) + (lvl >= 4 ? 1 : 0) + (lvl >= 6 ? 1 : 0);
    }
    function perkOffer(s, h) {
        if (!s || s.done || !(h >= 0 && h < 4) || !D.HERO_PERK_KEYS) return [];
        var picked = heroPerks(s, h), cap = perkSlots(s, h);
        if (picked.length >= cap) return [];
        var avail = D.HERO_PERK_KEYS.filter(function(k) { return picked.indexOf(k) < 0; });
        if (!avail.length) return [];
        var rnd = mulberry32(hashStr((s.mp || 1) + '|' + h + '|pk|' + picked.length));
        var pool = avail.slice();
        for (var i = pool.length - 1; i > 0; i--) {
            var j = Math.floor(rnd() * (i + 1));
            var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        var insight = !!((s.dc && s.dc[h] > 0) || (s.stk && s.stk[h] >= 3));
        return pool.slice(0, insight ? 3 : 2);
    }
    function pickPerk(s, h, perkId) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        var offer = perkOffer(s, h);
        if (offer.indexOf(perkId) < 0) return { ok: false, reason: 'offer' };
        if (!Array.isArray(s.hp)) s.hp = [[], [], [], []];
        s.hp[h].push(perkId);
        var meta = D.HERO_PERKS && D.HERO_PERKS[perkId];
        pushLog(s, (meta ? meta.icon : '★') + ' ' + D.HERO_NAME[SPHERES[h]] + ' освоил навык «' + (meta ? meta.name : perkId) + '»');
        return { ok: true, perk: meta };
    }
    function heroUltEvo(s, h) {
        return (s && Array.isArray(s.ue) && h >= 0 && h < 4 && (s.ue[h] === 'a' || s.ue[h] === 'b')) ? s.ue[h] : null;
    }
    function chooseUltEvo(s, h, branch) {
        if (!s || s.done || !(h >= 0 && h < 4)) return { ok: false, reason: 'arg' };
        if (branch !== 'a' && branch !== 'b') return { ok: false, reason: 'branch' };
        if (!((s.heroes[h] && s.heroes[h].lvl || 1) >= 4)) return { ok: false, reason: 'level' };
        if (heroUltEvo(s, h)) return { ok: false, reason: 'chosen' };
        if (!Array.isArray(s.ue)) s.ue = [null, null, null, null];
        s.ue[h] = branch;
        var meta = D.HERO_ULT_EVOS && D.HERO_ULT_EVOS[SPHERES[h]] && D.HERO_ULT_EVOS[SPHERES[h]][branch];
        pushLog(s, (meta ? meta.icon : '⚡') + ' ' + D.HERO_NAME[SPHERES[h]] + ' улучшил умение: «' + (meta ? meta.name : branch) + '»');
        return { ok: true, evo: meta };
    }
    function pendingHeroChoices(s, h) {
        if (!s || s.done || !(h >= 0 && h < 4)) return 0;
        var n = 0;
        if (perkOffer(s, h).length > 0) n++;
        if (!heroSpec(s, h) && (s.heroes[h].sk >= 1 || s.heroes[h].lvl >= 2)) n++;
        if (!heroUltEvo(s, h) && s.heroes[h].lvl >= 4) n++;
        return n;
    }
    function isRelicAwakened(s, h) {
        return !!(s && h >= 0 && h < 4 && ((s.dc && s.dc[h] > 0) || (s.stk && s.stk[h] >= 2)));
    }
    function heroFieldRelics(s, h) {
        var pair = (s && Array.isArray(s.eq) && h >= 0 && h < 4 && Array.isArray(s.eq[h])) ? s.eq[h] : [null, null];
        var r0 = pair[0] && D.FIELD_RELICS && D.FIELD_RELICS[pair[0]] ? pair[0] : null;
        var r1 = pair[1] && D.FIELD_RELICS && D.FIELD_RELICS[pair[1]] ? pair[1] : null;
        var sets = [];
        if (r0 && r1 && D.FIELD_RELIC_SETS) {
            (D.FIELD_RELIC_SET_KEYS || []).forEach(function(sid) {
                var st = D.FIELD_RELIC_SETS[sid];
                if (st && st.items && st.items[0] === r0 && st.items[1] === r1) sets.push(sid);
            });
        }
        return { slots: [r0, r1], sets: sets, awakened: isRelicAwakened(s, h) };
    }
    function hasFieldRelic(s, h, id) {
        var rf = heroFieldRelics(s, h);
        return rf.slots[0] === id || rf.slots[1] === id;
    }
    function hasAwakenedRelic(s, h, id) {
        return hasFieldRelic(s, h, id) && isRelicAwakened(s, h);
    }
    function cleanRelicStore(s) {
        if (Array.isArray(s.eq) && s.eq.every(function(p) { return !p || (!p[0] && !p[1]); })) delete s.eq;
        if (Array.isArray(s.bag) && !s.bag.length) delete s.bag;
    }
    function grantFieldRelic(s, seedKey) {
        if (!s || !D.FIELD_RELIC_KEYS || !D.FIELD_RELICS) return null;
        var bag = Array.isArray(s.bag) ? s.bag : [];
        if (bag.length >= 8) return null;
        var owned = Object.create(null);
        bag.forEach(function(id) { owned[id] = 1; });
        if (Array.isArray(s.eq)) s.eq.forEach(function(p) { if (p) { if (p[0]) owned[p[0]] = 1; if (p[1]) owned[p[1]] = 1; } });
        var pool = D.FIELD_RELIC_KEYS.filter(function(id) { return !owned[id]; });
        if (!pool.length) return null;
        var rnd = mulberry32(hashStr('frel|' + (s.mp || 1) + '|' + seedKey));
        var pick = pool[Math.floor(rnd() * pool.length)];
        if (!Array.isArray(s.bag)) s.bag = [];
        s.bag.push(pick);
        return D.FIELD_RELICS[pick];
    }
    function equipFieldRelic(s, h, relicId) {
        if (!s || s.done || !(h >= 0 && h < 4) || isHeroCaptive(s, h)) return { ok: false, reason: 'state' };
        var meta = D.FIELD_RELICS && D.FIELD_RELICS[relicId];
        if (!meta) return { ok: false, reason: 'id' };
        var bag = Array.isArray(s.bag) ? s.bag : [], idx = bag.indexOf(relicId);
        if (idx < 0) return { ok: false, reason: 'bag' };
        if (!Array.isArray(s.eq)) s.eq = [[null, null], [null, null], [null, null], [null, null]];
        var prev = s.eq[h][meta.slot];
        s.bag.splice(idx, 1);
        if (prev) s.bag.push(prev);
        s.eq[h][meta.slot] = relicId;
        cleanRelicStore(s);
        return { ok: true, relic: meta, swapped: prev || null };
    }
    function unequipFieldRelic(s, h, slot) {
        if (!s || s.done || !(h >= 0 && h < 4) || (slot !== 0 && slot !== 1)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, h)) return { ok: false, reason: 'captive' };
        if (!Array.isArray(s.eq) || !s.eq[h] || !s.eq[h][slot]) return { ok: false, reason: 'empty' };
        if (Array.isArray(s.bag) && s.bag.length >= 8) return { ok: false, reason: 'full' };
        var id = s.eq[h][slot];
        s.eq[h][slot] = null;
        if (!Array.isArray(s.bag)) s.bag = [];
        s.bag.push(id);
        cleanRelicStore(s);
        return { ok: true, relicId: id };
    }
    function transferFieldRelic(s, fromH, slot, toH) {
        if (!s || s.done || !(fromH >= 0 && fromH < 4) || !(toH >= 0 && toH < 4) || fromH === toH || (slot !== 0 && slot !== 1)) return { ok: false, reason: 'arg' };
        if (isHeroCaptive(s, fromH) || isHeroCaptive(s, toH)) return { ok: false, reason: 'captive' };
        if (!Array.isArray(s.eq) || !s.eq[fromH] || !s.eq[fromH][slot]) return { ok: false, reason: 'empty' };
        var id = s.eq[fromH][slot], prev = s.eq[toH][slot];
        s.eq[toH][slot] = id;
        s.eq[fromH][slot] = prev || null;
        cleanRelicStore(s);
        return { ok: true, relicId: id, swapped: prev || null };
    }
    function heroStats(s, h) {
        var sp = SPHERES[h] || 'body';
        var base = (D.HERO_BASE_STATS && D.HERO_BASE_STATS[sp]) || { atk: 2, def: 2, spwr: 1, lead: 2 };
        var lvl = (s && s.heroes && s.heroes[h] && s.heroes[h].lvl) || 1;
        var g = { atk: 0, def: 0, spwr: 0, lead: 0 };
        for (var l = 2; l <= lvl; l++) {
            if (sp === 'body') { if (l % 2 === 1) g.atk++; else g.def++; if (l === 3 || l === 6) g.lead++; }
            else if (sp === 'mind') { if (l % 2 === 1) g.spwr++; else g.def++; if (l === 3 || l === 6) g.atk++; }
            else if (sp === 'spirit') { if (l % 2 === 1) g.def++; else g.lead++; if (l === 3 || l === 6) g.spwr++; }
            else { if (l % 2 === 1) g.lead++; else g.spwr++; if (l === 3 || l === 6) g.atk++; }
        }
        var ws = (_rb && _rb.wStats) || { atk: 0, def: 0, spwr: 0, lead: 0 };
        var crown = (_rb && _rb.living && _rb.living.crownArchon) ? 1 : 0;
        var rf = heroFieldRelics(s, h);
        var rel = { atk: 0, def: 0, spwr: 0, lead: 0 };
        if (rf.awakened && rf.slots[0] === 'scep') { rel.spwr++; rel.lead++; }
        if (rf.awakened && rf.slots[1] === 'lens') { rel.atk++; rel.lead++; }
        if (rf.sets.indexOf('assault') >= 0) { rel.atk++; rel.lead++; }
        if (rf.sets.indexOf('arcane') >= 0) { rel.spwr++; }
        var bAtk = ws.atk + crown + rel.atk;
        var bDef = ws.def + crown + rel.def;
        var bSpwr = ws.spwr + crown + rel.spwr;
        var bLead = ws.lead + crown + rel.lead;
        return {
            base: base,
            atk: base.atk + g.atk + bAtk,
            def: base.def + g.def + bDef,
            spwr: base.spwr + g.spwr + bSpwr,
            lead: base.lead + g.lead + bLead,
            bonusAtk: bAtk,
            bonusDef: bDef,
            bonusSpwr: bSpwr,
            bonusLead: bLead
        };
    }
    function spellResonance(s, schoolIdx) {
        return !!(s && schoolIdx >= 0 && schoolIdx < 4 && s.dc && s.dc[schoolIdx] > 0);
    }
    function unlockedBattleSpells(s) {
        var keys = D.BATTLE_SPELL_KEYS || ['stoneskin', 'blind'];
        return keys.filter(function(id) {
            var sp = D.SPELLS && D.SPELLS[id];
            if (!sp || sp.scope !== 'battle') return false;
            if (sp.tier !== 2 || id === 'blind') return true;
            var si = SPHERES.indexOf(sp.school);
            if (si < 0) return true;
            var hallOk = s && townOwned(s, si) && s.towns && s.towns[si] && (s.towns[si].hall || 0) >= 1;
            var lvlOk = s && s.heroes && s.heroes[si] && (s.heroes[si].lvl || 1) >= 2;
            var scrOk = !!(s && ((s.scr || 0) & (1 << si)));
            return !!(hallOk || lvlOk || scrOk);
        });
    }

    function chapterStage(s) {
        if (!s || typeof s !== 'object') return { stage: 1, label: 'Глава I · Становление', advanced: false };
        var cap = 5 - lairsLeft(s);
        var mp = Number(s.mp) || 1;
        var wk = Number(s.wk) || 0;
        if (mp >= 2 || cap >= 4) return { stage: 3, label: 'Глава III · Тотальная война', advanced: true };
        if (wk >= 2 || cap >= 1) return { stage: 2, label: 'Глава II · Эскалация', advanced: true };
        return { stage: 1, label: 'Глава I · Становление', advanced: false };
    }

    function recommendedMove(s) {
        if (!s || s.done) return { kind: 'done', title: 'Кампания завершена', text: 'Открой следующую карту в Зале Славы.', action: 'none' };
        var fs = focusSiege(s);
        if (fs && NODES[fs.n]) {
            return { kind: 'focus_siege', title: 'Продолжи Фокус-осаду', text: '«' + NODES[fs.n].name + '» под осадой — открой лагерь и доведи до прорыва.', action: 'open-focus', hero: fs.h, node: fs.n };
        }
        if (s.cap && s.cap.left > 0 && SPHERES[s.cap.h]) {
            var spC = SPHERES[s.cap.h];
            return { kind: 'captive', title: 'Освободи полководца', text: D.HERO_NAME[spC] + ' в плену (' + s.cap.left + ' дн.) — закрой дело «' + D.SPHERE_NAME[spC] + '» или выкупи.', action: 'select-hero', hero: s.cap.h };
        }
        var fcs = planForecasts(s).filter(function(fc) { return fc && fc.out === 'pass' && fc.node >= 0 && NODES[fc.node]; });
        if (fcs.length) {
            fcs.sort(function(a, b) { return (b.falls ? 1 : 0) - (a.falls ? 1 : 0) || (b.power - b.def) - (a.power - a.def); });
            var top = fcs[0];
            return { kind: 'threat', title: 'Прикрой рубеж до Пн', text: FAC[top.f].name + ' идёт на «' + NODES[top.node].name + '» (' + top.power + ' vs ' + top.def + '). Поставь героя или укрепи.', action: 'select-node', node: top.node };
        }
        var tr = triznaInfo(s);
        if (tr) {
            var trTarget = tr.cid > 0 ? 'связанное дело' : ('дело сферы «' + D.SPHERE_NAME[SPHERES[tr.h]] + '»');
            return { kind: 'trizna', title: 'Тризна ветерана', text: 'Выполни ' + trTarget + ' (' + tr.left + ' дн.), чтобы вернуть полк.', action: 'go-deck' };
        }
        if (citadelReady(s) && NODES[LAIR]) {
            return { kind: 'citadel', title: 'Штурм Цитадели открыт', text: '4/5 логов пали — подведи героев к Цитадели и заверши Карту ' + (s.mp || 1) + '.', action: 'select-node', node: LAIR };
        }
        for (var h = 0; h < 4; h++) {
            if (!s.heroes[h] || (s.ap[h] || 0) < 1 || isHeroCaptive(s, h) || heroStance(s, h) === 'camp') continue;
            var adj = ADJ[s.heroes[h].node] || [];
            for (var ai = 0; ai < adj.length; ai++) {
                var nid = adj[ai];
                if (!isHostile(s, nid)) continue;
                if ((s.ap[h] || 0) < nodeCost(s, nid, h)) continue;
                var fc = forecast(s, h, nid, null);
                if (fc && fc.win) {
                    return { kind: 'attack', title: 'Выгодный удар', text: D.HERO_NAME[SPHERES[h]] + ' (' + s.ap[h] + ' ОД) может взять «' + NODES[nid].name + '».', action: 'select-node', hero: h, node: nid };
                }
            }
        }
        for (var eh = 0; eh < 4; eh++) {
            if (!s.heroes[eh] || (s.ap[eh] || 0) < 1 || isHeroCaptive(s, eh) || heroStance(s, eh) === 'camp') continue;
            var eAdj = ADJ[s.heroes[eh].node] || [];
            for (var ei = 0; ei < eAdj.length; ei++) {
                var enid = eAdj[ei];
                if (s.own.charAt(enid) !== '0' || !NODES[enid] || isHostile(s, enid)) continue;
                var cost = nodeCost(s, enid, eh);
                if ((s.ap[eh] || 0) >= cost) {
                    return { kind: 'expand', title: 'Займи узел на пути', text: D.HERO_NAME[SPHERES[eh]] + ' может занять «' + NODES[enid].name + '» (' + cost + ' ОД).', action: 'select-node', hero: eh, node: enid };
                }
            }
        }
        if (s.res && s.res.g >= 40) {
            for (var th = 0; th < 4; th++) {
                if (isHeroCaptive(s, th)) continue;
                var tw = townAt(s, th);
                if (tw >= 0) {
                    var townObj = s.towns[tw];
                    var canHireAny = D.UNIT_KEYS.some(function(k) {
                        if (k !== 't1' && !(townObj.dw && townObj.dw[k])) return false;
                        if (!((townObj.pool && townObj.pool[k]) > 0)) return false;
                        return canPay(s, hireGold(s, k, 1, tw), resNeed(D.UNITS[k], 1, tw)) === null;
                    });
                    if (canHireAny) {
                        return { kind: 'hire', title: 'Усиль армию', text: 'В казне ' + s.res.g + ' 💰 — зайди в город и найми полки для ' + D.HERO_NAME[SPHERES[th]] + '.', action: 'open-town', hero: th, town: tw };
                    }
                }
            }
        }
        return { kind: 'deck', title: 'Собери ОД в Колоде', text: 'Выполни 1–2 привычки дня или запусти Фокус-осаду, чтобы двинуть армию.', action: 'go-deck' };
    }

    // AAA Wave 4: Unfolding Complexity по Картам 1→4 (ступень раскрытия механик Королевства)
    function unfoldingTier(s) {
        var mp = (s && s.mp) || 1, cyc = (s && s.cyc) || 0, wk = (s && s.wk) || 1;
        var lairsDone = s ? (5 - lairsLeft(s)) : 0;
        var tier = 1;
        if (mp >= 4 || cyc >= 3) tier = 4;
        else if (mp === 3) tier = 3;
        else if (mp === 2 || lairsDone >= 1 || wk >= 3) tier = 2;
        var ladder = [
            { tier: 1, roman: 'I', name: 'Пробуждение Рубежа', when: 'Карта 1 · старт', focus: 'Дела 4 сфер → ОД героев, шахты, Приказ дня и дорожные события' },
            { tier: 2, roman: 'II', name: 'Война Пороков и Ледяной Марш', when: 'Оплот / Карта 2', focus: 'Поверенные Тьмы (🗝), Полевой Гримуар, Торговые тракты, Сезонный Пакт и цепочки событий' },
            { tier: 3, roman: 'III', name: 'Расколотые Королевства', when: 'Карта 3', focus: 'Двойная Немезида, Пограничные Пакты Коалиции, Сделки в Штабе и региональные хроники' },
            { tier: 4, roman: 'IV', name: 'Железный Бастион и Вечный Цикл', when: 'Карта 4+ / Цикл', focus: 'Гранд-штурм Цитадели с 2 подкреплениями, Призрак Прошлого Себя и Железный Обет' }
        ];
        var cur = ladder[tier - 1];
        return {
            tier: tier,
            roman: cur.roman,
            title: 'Ступень ' + cur.roman + ' · ' + cur.name,
            focus: cur.focus,
            next: tier < 4 ? ladder[tier].name + ' (' + ladder[tier].when + ')' : 'Максимальная ступень открыта',
            ladder: ladder
        };
    }

    return {
        mulberry32: mulberry32, hashStr: hashStr, stateHash: stateHash,
        newState: newState, legacyFromV14: legacyFromV14, carryLegacy: carryLegacy, newMap: newMap, seasonOver: seasonOver, seasonWeeks: seasonWeeks, hasVow: hasVow, lairsLeft: lairsLeft, allLairsFallen: allLairsFallen, cycMult: cycMult,
        activePact: activePact, activeBiome: activeBiome, biomeMeta: biomeMeta, payReforge: payReforge, bastionTraitActive: bastionTraitActive, choosePact: choosePact, nodeCost: nodeCost, planFxDef: planFxDef,
        obeliskAt: obeliskAt, obeliskLeft: obeliskLeft, obeliskActivate: obeliskActivate, obeliskClaim: obeliskClaim, pushLog: pushLog, markSeen: markSeen,
        hall: hall, townHall: townHall, townIncome: townIncome, townOwned: townOwned, townsOwned: townsOwned, townBuiltToday: townBuiltToday, townFullyBuilt: townFullyBuilt, recommendBuild: recommendBuild,
        calcRelicBonuses: calcRelicBonuses, setRelics: setRelics, getRelics: getRelics, assaultOutcome: assaultOutcome,
        facSum: facSum, facMult: facMult, lairMult: lairMult, facPower: facPower, playerShare: playerShare, facOf: facOf, facCode: facCode, streakWeak: streakWeak, weakenLairOnRankUp: weakenLairOnRankUp, applyCombo: applyCombo, applyGoalComplete: applyGoalComplete, applyBloodOathComplete: applyBloodOathComplete, applyDailyQuestReward: applyDailyQuestReward, applyPomodoro: applyPomodoro,
        shadowSum: shadowSum, shadowMult: shadowMult, armyPower: armyPower, nodeDefense: nodeDefense, isHostile: isHostile, nodeSphere: nodeSphere, townGar: townGar, freedLeft: freedLeft,
        rankBonus: rankBonus, deedAp: deedAp, previewDeed: previewDeed, applyDeed: applyDeed, addDeedGold: addDeedGold, deedGoldLeft: deedGoldLeft, spendGold: spendGold, bossKeyUse: bossKeyUse,
        expedition: expedition, planExpedition: planExpedition, cancelExpedition: cancelExpedition, RAID_GOLD: RAID_GOLD,
        frontier: frontier, frontierPreview: frontierPreview, buildFrontier: buildFrontier, royalRoads: royalRoads, WATCH_BONUS: WATCH_BONUS,
        shortestPath: shortestPath, route: route, travel: travel, travelPreview: travelPreview, reachableNodes: reachableNodes,
        tacticPower: tacticPower, skillBonus: skillBonus, offerTactics: offerTactics, nodeStance: nodeStance, battleParams: battleParams, battleCompareMeta: battleCompareMeta, forecast: forecast, engage: engage, engageManual: engageManual,
        heroStance: heroStance, setHeroStance: setHeroStance, adjEnemyFac: adjEnemyFac,
        canSiege: canSiege, siegeAt: siegeAt, startSiege: startSiege, cancelSiege: cancelSiege,
        citadelReady: citadelReady, citadelPrepInfo: citadelPrepInfo, citadelDefenseInfo: citadelDefenseInfo, sealCitadelApproach: sealCitadelApproach, citadelBlast: citadelBlast,
        isHeroCaptive: isHeroCaptive, captiveInfo: captiveInfo, canInterceptCaptive: canInterceptCaptive, captiveRescuer: captiveRescuer, interceptCaptive: interceptCaptive, resolveCaptiveBattle: resolveCaptiveBattle, exchangeCaptive: exchangeCaptive,
        availableBargain: availableBargain, acceptBargain: acceptBargain, repayBargain: repayBargain,
        garrisonOrder: garrisonOrder, setGarrisonOrder: setGarrisonOrder,
        convoyPlan: convoyPlan, blackConvoyInfo: blackConvoyInfo, interceptBlackConvoy: interceptBlackConvoy,
        borderPactInfo: borderPactInfo, chooseBorderPact: chooseBorderPact, borderPactBonus: borderPactBonus, BORDER_PAIRS: BORDER_PAIRS,
        namedRegiments: namedRegiments, namedRegimentOf: namedRegimentOf, nameRegiment: nameRegiment, fallenWall: fallenWall, triznaInfo: triznaInfo,
        envoyCurseActive: envoyCurseActive, onBossDefeated: onBossDefeated, vicePersonality: vicePersonality,
        SEAL_MAX: SEAL_MAX, encodeGhostSeal: encodeGhostSeal, decodeGhostSeal: decodeGhostSeal, isIronVow: isIronVow, enableIronVow: enableIronVow,
        townTraditionDef: townTraditionDef, setTraditions: setTraditions, buildBeaconLines: buildBeaconLines, buildBeaconMeta: buildBeaconMeta,
        traditionCount: traditionCount, spellPotency: spellPotency, manaMax: manaMax, mana: mana, grantMana: grantMana, spendMana: spendMana, hasHaste: hasHaste, castMapSpell: castMapSpell,
        heroStats: heroStats, heroPerks: heroPerks, hasPerk: hasPerk, perkSlots: perkSlots, perkOffer: perkOffer, pickPerk: pickPerk,
        heroUltEvo: heroUltEvo, chooseUltEvo: chooseUltEvo, pendingHeroChoices: pendingHeroChoices,
        isRelicAwakened: isRelicAwakened, heroFieldRelics: heroFieldRelics, hasFieldRelic: hasFieldRelic, hasAwakenedRelic: hasAwakenedRelic,
        grantFieldRelic: grantFieldRelic, equipFieldRelic: equipFieldRelic, unequipFieldRelic: unequipFieldRelic, transferFieldRelic: transferFieldRelic,
        spellResonance: spellResonance, unlockedBattleSpells: unlockedBattleSpells,
        chapter1Info: chapter1Info, chooseChapter1: chooseChapter1,
        tacticLossReport: tacticLossReport, decisiveFactor: decisiveFactor, topThreatDilemma: topThreatDilemma,
        relayPlan: relayPlan, canRelay: canRelay, relayTransfer: relayTransfer, personalRecords: personalRecords,
        edictUnlocked: edictUnlocked, regionEdict: regionEdict, setEdict: setEdict,
        diploState: diploState, diploCanAct: diploCanAct, diploCost: diploCost, diploSabotage: diploSabotage, diploProvoke: diploProvoke,
        upgradeLvl: upgradeLvl, upgradeCost: upgradeCost, buyUpgrade: buyUpgrade, upgradesSummary: upgradesSummary,
        unitXp: unitXp, unitVet: unitVet, grantUnitXp: grantUnitXp, drillCost: drillCost, drilledToday: drilledToday, drillArmy: drillArmy,
        currentSeason: currentSeason, heroTraits: heroTraits, hasTrait: hasTrait, awardTrait: awardTrait, bestHeroTitle: bestHeroTitle,
        isScouted: isScouted, scoutCost: scoutCost, scoutNode: scoutNode,
        tradeConnected: tradeConnected, tradeRouteOpen: tradeRouteOpen, tradeOpenCost: tradeOpenCost, openTradeRoute: openTradeRoute, tradePerRoute: tradePerRoute, tradeIncome: tradeIncome,
        heroTrust: heroTrust, heroTrustState: heroTrustState, adjustHeroTrust: adjustHeroTrust, rulerStance: rulerStance, bumpStance: bumpStance,
        activeDoctrine: activeDoctrine, canAdoptDoctrine: canAdoptDoctrine, adoptDoctrine: adoptDoctrine, setSageFate: setSageFate, heroUltimatum: heroUltimatum,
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
        eventAt: eventAt, spawnEvents: spawnEvents, canResolveEvent: canResolveEvent, resolveEvent: resolveEvent, resetChains: resetChains,
        activeEventFor: activeEventFor, activePromiseEvent: activePromiseEvent, getEventChains: getEventChains,
        chapterStage: chapterStage, recommendedMove: recommendedMove, unfoldingTier: unfoldingTier,
        PLAN: { ATK: PL_ATK, TAKE: PL_TAKE, FORT: PL_FORT, HOLD: PL_HOLD },
        ADJ: ADJ
    };
});
