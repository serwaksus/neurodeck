// NeuroDeck Semantic 3-Way Save Merge (3.24): lossless merge of complementary offline progress across Android <-> Telegram <-> Web.
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDMerge = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var RANKS = ['C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS'];
    var HIST_PRIO = { miss: 1, skip: 2, spark: 3, done: 4 };
    var MAX_AUTO_AGE_DIFF_MS = 24 * 60 * 60 * 1000;

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function rankIdx(r) {
        var i = RANKS.indexOf(String(r || 'C'));
        return i >= 0 ? i : 0;
    }

    function mskDayKey(ts) {
        if (!ts) return '';
        var d = new Date(Number(ts) + 3 * 3600 * 1000);
        if (isNaN(d.getTime())) return '';
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }

    function c3ProgressScore(c3) {
        if (!c3 || typeof c3 !== 'object') return 0;
        var lairs = 0;
        if (typeof c3.own === 'string') {
            [7, 15, 23, 31, 32].forEach(function(idx) { if (c3.own.charAt(idx) === '1') lairs++; });
        }
        var hXp = Array.isArray(c3.heroes) ? c3.heroes.reduce(function(s, h) { return s + (Number(h && h.xp) || 0); }, 0) : 0;
        return (Number(c3.mp) || 1) * 10000 + (Number(c3.wk) || 0) * 500 + lairs * 200 + (Number(c3.bc) || 0) * 15 + hXp;
    }

    function isLikelyReset(a, b) {
        var al = Number(a && a.hero && a.hero.level) || 1;
        var ax = Number(a && a.hero && a.hero.xp) || 0;
        var bl = Number(b && b.hero && b.hero.level) || 1;
        var bx = Number(b && b.hero && b.hero.xp) || 0;
        if ((al === 1 && ax === 0 && bl >= 3) || (bl === 1 && bx === 0 && al >= 3)) return true;
        var amp = Number(a && a.c3 && a.c3.mp) || 1;
        var bmp = Number(b && b.c3 && b.c3.mp) || 1;
        if (Math.abs(amp - bmp) > 1) return true;
        return false;
    }

    var UNSAFE_KEYS = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };
    var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

    function isSafeKey(k) {
        return typeof k === 'string' && k.length > 0 && !UNSAFE_KEYS[k];
    }

    function validDayKey(v) {
        return typeof v === 'string' && DAY_RE.test(v) ? v : '';
    }

    function isHistDoneVal(v) {
        return v === true || v === 1 || v === 'done';
    }

    function isHistDoneOrSparkVal(v) {
        return isHistDoneVal(v) || v === 'spark';
    }

    function mergeCardHistory(ha, hb) {
        var out = {};
        var mergeOne = function(src) {
            if (!src || typeof src !== 'object' || Array.isArray(src)) return;
            Object.keys(src).forEach(function(outerKey) {
                if (!isSafeKey(outerKey)) return;
                var inner = src[outerKey];
                if (!inner || typeof inner !== 'object' || Array.isArray(inner)) return;
                if (!out[outerKey]) out[outerKey] = {};
                Object.keys(inner).forEach(function(innerKey) {
                    if (!isSafeKey(innerKey)) return;
                    var v = inner[innerKey];
                    var prev = out[outerKey][innerKey];
                    var pNew = HIST_PRIO[v] || (v === true || v === 1 ? 4 : 0);
                    var pOld = HIST_PRIO[prev] || (prev === true || prev === 1 ? 4 : 0);
                    if (prev === undefined || pNew >= pOld) out[outerKey][innerKey] = v;
                });
            });
        };
        mergeOne(ha);
        mergeOne(hb);
        return out;
    }

    function mergeDmSync(da, db) {
        if (!da && !db) return null;
        if (!da) return clone(db);
        if (!db) return clone(da);
        var am = Number(da.map) || 1, bm = Number(db.map) || 1;
        if (am !== bm) return clone(am > bm ? da : db);
        var out = clone(da);
        out.map = am;
        out.act = Math.max(Number(da.act) || 1, Number(db.act) || 1);
        out.sageFate = da.sageFate || db.sageFate || '';
        out.stance = { iron: 0, guile: 0, vow: 0 };
        ['iron', 'guile', 'vow'].forEach(function(k) {
            out.stance[k] = Math.max(Number(da.stance && da.stance[k]) || 0, Number(db.stance && db.stance[k]) || 0);
        });
        out.trust = [0, 1, 2, 3].map(function(i) {
            var ta = Number(da.trust && da.trust[i]) || 0;
            var tb = Number(db.trust && db.trust[i]) || 0;
            return Math.abs(tb) > Math.abs(ta) ? tb : ta;
        });
        out.seen = {};
        [da.seen, db.seen].forEach(function(src) {
            if (!src || typeof src !== 'object') return;
            Object.keys(src).forEach(function(k) { if (isSafeKey(k) && src[k]) out.seen[k] = String(src[k]).slice(0, 32); });
        });
        out.wkSeen = {};
        [da.wkSeen, db.wkSeen].forEach(function(src) {
            if (!src || typeof src !== 'object') return;
            Object.keys(src).forEach(function(k) { if (isSafeKey(k) && src[k]) out.wkSeen[k] = String(src[k]).slice(0, 32); });
        });
        var factSeen = Object.create(null);
        var facts = [];
        (Array.isArray(da.facts) ? da.facts : []).concat(Array.isArray(db.facts) ? db.facts : []).forEach(function(f) {
            if (!f || typeof f.text !== 'string' || !f.text) return;
            var fk = String(f.tag || '') + '|' + f.text;
            if (factSeen[fk]) return;
            factSeen[fk] = true;
            facts.push(clone(f));
        });
        out.facts = facts.slice(-8);
        return out;
    }

    function mergeSaves(local, remote, opts) {
        opts = opts || {};
        if (!local || !remote || typeof local !== 'object' || typeof remote !== 'object') {
            return { ok: false, reason: 'invalid' };
        }
        var lCards = Array.isArray(local.forged) ? local.forged : [];
        var rCards = Array.isArray(remote.forged) ? remote.forged : [];
        if (!lCards.length || !rCards.length) {
            return { ok: false, reason: 'empty' };
        }
        if (isLikelyReset(local, remote)) {
            return { ok: false, reason: 'diverged_reset' };
        }

        var lTs = Number(local.savedAt || local.t) || 0;
        var rTs = Number(remote.savedAt || remote.t) || 0;
        var ageDiff = Math.abs(lTs - rTs);
        if (!opts.force && ageDiff > MAX_AUTO_AGE_DIFF_MS) {
            return { ok: false, reason: 'stale_age' };
        }

        var newer = rTs >= lTs ? remote : local;
        var older = rTs >= lTs ? local : remote;
        var merged = clone(newer);

        // 1. Merge forged habit cards by id
        var lMap = Object.create(null);
        var rMap = Object.create(null);
        lCards.forEach(function(c) { if (c && c.id != null) lMap[String(c.id)] = c; });
        rCards.forEach(function(c) { if (c && c.id != null) rMap[String(c.id)] = c; });

        var allIds = Object.keys(lMap);
        Object.keys(rMap).forEach(function(k) { if (!lMap[k]) allIds.push(k); });

        var nameConflicts = 0;
        var addedCards = 0;
        var mergedCompletions = 0;
        var extraLocalDayDone = [];
        var extraRemoteDayDone = [];
        var maxSaveTs = Math.max(lTs, rTs);
        var todayKey = mskDayKey(maxSaveTs || Date.now());
        var lHistAll = (local.hero && local.hero.cardHistory && typeof local.hero.cardHistory === 'object') ? local.hero.cardHistory : null;
        var rHistAll = (remote.hero && remote.hero.cardHistory && typeof remote.hero.cardHistory === 'object') ? remote.hero.cardHistory : null;
        var lHistToday = (lHistAll && lHistAll[todayKey] && typeof lHistAll[todayKey] === 'object') ? lHistAll[todayKey] : null;
        var rHistToday = (rHistAll && rHistAll[todayKey] && typeof rHistAll[todayKey] === 'object') ? rHistAll[todayKey] : null;

        var mergedCards = [];
        var afterFromNewer = Object.create(null);
        allIds.forEach(function(k) {
            var lc = lMap[k], rc = rMap[k];
            if (!lc) {
                var rClone = clone(rc);
                if (rTs >= lTs && rClone.afterCardId != null) afterFromNewer[String(rClone.id)] = true;
                mergedCards.push(rClone);
                addedCards++;
                var rOnlyDone = (rc.lastCompletedAt && mskDayKey(rc.lastCompletedAt) === todayKey) || (rHistToday && Object.prototype.hasOwnProperty.call(rHistToday, k) && isHistDoneVal(rHistToday[k]));
                if (!rc.trad && rOnlyDone) extraRemoteDayDone.push(rc);
                return;
            }
            if (!rc) {
                var lClone = clone(lc);
                if (lTs > rTs && lClone.afterCardId != null) afterFromNewer[String(lClone.id)] = true;
                mergedCards.push(lClone);
                addedCards++;
                var lOnlyDone = (lc.lastCompletedAt && mskDayKey(lc.lastCompletedAt) === todayKey) || (lHistToday && Object.prototype.hasOwnProperty.call(lHistToday, k) && isHistDoneVal(lHistToday[k]));
                if (!lc.trad && lOnlyDone) extraLocalDayDone.push(lc);
                return;
            }
            if (lc.name && rc.name && lc.name !== rc.name) nameConflicts++;
            var baseC = rTs >= lTs ? clone(rc) : clone(lc);
            var lDone = Number(lc.lastCompletedAt) || 0;
            var rDone = Number(rc.lastCompletedAt) || 0;
            if (lDone !== rDone) mergedCompletions++;
            var isTradAny = Boolean(lc.trad || rc.trad);
            var lDoneToday = Boolean((lDone && mskDayKey(lDone) === todayKey) || (lHistToday && Object.prototype.hasOwnProperty.call(lHistToday, k) && isHistDoneVal(lHistToday[k])));
            var rDoneToday = Boolean((rDone && mskDayKey(rDone) === todayKey) || (rHistToday && Object.prototype.hasOwnProperty.call(rHistToday, k) && isHistDoneVal(rHistToday[k])));
            if (!isTradAny && lDoneToday && !rDoneToday) extraLocalDayDone.push(lc);
            if (!isTradAny && rDoneToday && !lDoneToday) extraRemoteDayDone.push(rc);

            baseC.lastCompletedAt = Math.max(lDone, rDone) || null;
            baseC.xp = Math.max(Number(lc.xp) || 0, Number(rc.xp) || 0);
            baseC.totalCompletions = Math.max(Number(lc.totalCompletions) || 0, Number(rc.totalCompletions) || 0);
            baseC.daysActive = Math.max(Number(lc.daysActive) || 0, Number(rc.daysActive) || 0);
            baseC.bestStreak = Math.max(Number(lc.bestStreak) || 0, Number(rc.bestStreak) || 0);
            baseC.streak = Math.max(Number(lc.streak) || 0, Number(rc.streak) || 0);
            var lPres = Math.max(0, Math.floor(Number(lc.prestige) || 0));
            var rPres = Math.max(0, Math.floor(Number(rc.prestige) || 0));
            var lRank = rankIdx(lc.rank), rRank = rankIdx(rc.rank);
            if (lPres > rPres) {
                baseC.prestige = lPres;
                baseC.rank = lc.rank || 'C';
                if (typeof lc.mastery === 'number') baseC.mastery = lc.mastery;
                if (typeof lc.masteryThreshold === 'number') baseC.masteryThreshold = lc.masteryThreshold;
            } else if (rPres > lPres) {
                baseC.prestige = rPres;
                baseC.rank = rc.rank || 'C';
                if (typeof rc.mastery === 'number') baseC.mastery = rc.mastery;
                if (typeof rc.masteryThreshold === 'number') baseC.masteryThreshold = rc.masteryThreshold;
            } else {
                if (lPres > 0) baseC.prestige = lPres;
                if (lRank > rRank) {
                    baseC.rank = lc.rank;
                    if (typeof lc.mastery === 'number') baseC.mastery = lc.mastery;
                    if (typeof lc.masteryThreshold === 'number') baseC.masteryThreshold = lc.masteryThreshold;
                } else if (rRank > lRank) {
                    baseC.rank = rc.rank;
                    if (typeof rc.mastery === 'number') baseC.mastery = rc.mastery;
                    if (typeof rc.masteryThreshold === 'number') baseC.masteryThreshold = rc.masteryThreshold;
                } else {
                    baseC.rank = lc.rank || rc.rank || 'C';
                    if (typeof lc.mastery === 'number' || typeof rc.mastery === 'number') {
                        baseC.mastery = Math.max(Number(lc.mastery) || 0, Number(rc.mastery) || 0);
                    }
                }
            }
            if (!baseC.firstCompletedAt) baseC.firstCompletedAt = lc.firstCompletedAt || rc.firstCompletedAt || null;
            else if (lc.firstCompletedAt && rc.firstCompletedAt) baseC.firstCompletedAt = Math.min(lc.firstCompletedAt, rc.firstCompletedAt);
            if (!baseC.cue && (lc.cue || rc.cue)) baseC.cue = lc.cue || rc.cue;
            if (!baseC.spark && (lc.spark || rc.spark)) baseC.spark = lc.spark || rc.spark;
            if (!baseC.evolutionPath) baseC.evolutionPath = lc.evolutionPath || rc.evolutionPath || null;
            if (!baseC.trad && (lc.trad || rc.trad)) baseC.trad = clone(lc.trad || rc.trad);
            if (baseC.trad && baseC.afterCardId != null) delete baseC.afterCardId;
            // Merge real card.spk ({ w, n, d, p }) — preserve both distinct spark days in same week & migrate older-week dates to guardDays
            var extraGuardFromSpk = [];
            if (lc.spk || rc.spk) {
                var ls = lc.spk, rs = rc.spk;
                var lw = validDayKey(ls && ls.w);
                var rw = validDayKey(rs && rs.w);
                var collectSpkDays = function(sp) {
                    var out = [];
                    if (!sp) return out;
                    if (typeof sp.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.d)) out.push(sp.d);
                    if (sp.n === 2 && typeof sp.p === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.p) && out.indexOf(sp.p) < 0) out.push(sp.p);
                    return out;
                };
                if (!ls) baseC.spk = clone(rs);
                else if (!rs) baseC.spk = clone(ls);
                else if (lw > rw) {
                    baseC.spk = clone(ls);
                    extraGuardFromSpk = collectSpkDays(rs);
                } else if (rw > lw) {
                    baseC.spk = clone(rs);
                    extraGuardFromSpk = collectSpkDays(ls);
                } else {
                    var daysSet = Object.create(null);
                    collectSpkDays(ls).concat(collectSpkDays(rs)).forEach(function(d) { daysSet[d] = true; });
                    var sDays = Object.keys(daysSet).sort();
                    if (sDays.length >= 2) {
                        baseC.spk = { w: lw, n: 2, d: sDays[sDays.length - 1], p: sDays[sDays.length - 2] };
                    } else if (sDays.length === 1) {
                        baseC.spk = { w: lw, n: Math.max(1, Math.min(2, Math.max(Number(ls.n) || 0, Number(rs.n) || 0))), d: sDays[0] };
                    } else {
                        baseC.spk = (Number(ls.n) || 0) >= (Number(rs.n) || 0) ? clone(ls) : clone(rs);
                    }
                }
            }
            // Merge guardDays union (plus any older-week spark dates)
            if (Array.isArray(lc.guardDays) || Array.isArray(rc.guardDays) || extraGuardFromSpk.length) {
                var gdSet = Object.create(null);
                (Array.isArray(lc.guardDays) ? lc.guardDays : [])
                    .concat(Array.isArray(rc.guardDays) ? rc.guardDays : [])
                    .concat(extraGuardFromSpk)
                    .forEach(function(d) {
                        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) gdSet[d] = true;
                    });
                var gdList = Object.keys(gdSet).sort().slice(-21);
                if (gdList.length) baseC.guardDays = gdList;
            }
            // Merge weekly schedule wkKey / wkDays (pick newer week, or union when same week)
            var lWk = validDayKey(lc.wkKey);
            var rWk = validDayKey(rc.wkKey);
            if (lWk || rWk) {
                if (lWk && rWk && lWk === rWk) {
                    var wdSet = Object.create(null);
                    (Array.isArray(lc.wkDays) ? lc.wkDays : []).concat(Array.isArray(rc.wkDays) ? rc.wkDays : []).forEach(function(w) {
                        var n = Math.round(Number(w));
                        if (n >= 1 && n <= 7) wdSet[n] = true;
                    });
                    baseC.wkKey = lWk;
                    baseC.wkDays = Object.keys(wdSet).map(Number).sort(function(a, b) { return a - b; });
                } else if (lWk > rWk) {
                    baseC.wkKey = lWk;
                    if (Array.isArray(lc.wkDays)) baseC.wkDays = lc.wkDays.slice();
                } else if (rWk > lWk) {
                    baseC.wkKey = rWk;
                    if (Array.isArray(rc.wkDays)) baseC.wkDays = rc.wkDays.slice();
                }
            }
            // Don't keep lastFailDay if card was completed or sparked on that same day on either device (including via cardHistory)
            var failDay = baseC.lastFailDay;
            var spkOnFail = Boolean(failDay && baseC.spk && (baseC.spk.d === failDay || (baseC.spk.n === 2 && baseC.spk.p === failDay)));
            var histOnFail = Boolean(failDay && (
                (lHistAll && lHistAll[failDay] && Object.prototype.hasOwnProperty.call(lHistAll[failDay], k) && isHistDoneOrSparkVal(lHistAll[failDay][k])) ||
                (rHistAll && rHistAll[failDay] && Object.prototype.hasOwnProperty.call(rHistAll[failDay], k) && isHistDoneOrSparkVal(rHistAll[failDay][k]))
            ));
            if (failDay && (spkOnFail || histOnFail || (baseC.lastCompletedAt && mskDayKey(baseC.lastCompletedAt) === failDay))) {
                baseC.lastFailDay = null;
            }
            // Preserve explicit habit chain link (afterCardId) from newer, falling back to older
            var otherC = rTs >= lTs ? lc : rc;
            if (baseC.afterCardId != null) {
                afterFromNewer[String(baseC.id)] = true;
            } else if (otherC && otherC.afterCardId != null) {
                var aId = Math.round(Number(otherC.afterCardId));
                if (Number.isFinite(aId) && aId > 0 && aId !== baseC.id) baseC.afterCardId = aId;
            }
            mergedCards.push(baseC);
        });

        if (!opts.force && nameConflicts > 0) {
            return { ok: false, reason: 'card_name_conflict' };
        }

        // Drop dangling/tradition afterCardId links, then break any cross-device cycles
        var mergedCardById = Object.create(null);
        mergedCards.forEach(function(c) { if (c && c.id != null) mergedCardById[String(c.id)] = c; });
        mergedCards.forEach(function(c) {
            if (!c || c.afterCardId == null) return;
            var targetC = mergedCardById[String(c.afterCardId)];
            if (c.trad || !targetC || targetC.trad || Number(c.afterCardId) === Number(c.id)) {
                delete c.afterCardId;
            }
        });
        mergedCards.forEach(function(startCard) {
            var guard = 0;
            while (startCard && startCard.afterCardId != null && guard++ < mergedCards.length + 2) {
                var pathIds = [];
                var posById = Object.create(null);
                var cur = startCard;
                var hitIdx = -1;
                while (cur && cur.afterCardId != null) {
                    var cidStr = String(cur.id);
                    if (posById[cidStr] !== undefined) { hitIdx = posById[cidStr]; break; }
                    posById[cidStr] = pathIds.length;
                    pathIds.push(cidStr);
                    cur = mergedCardById[String(cur.afterCardId)];
                }
                if (hitIdx < 0) break;
                var cycleIds = pathIds.slice(hitIdx);
                // Prefer breaking a link that originated from the older device; tie-break by highest card id
                var victim = cycleIds.find(function(id) { return !afterFromNewer[id]; });
                if (!victim) {
                    victim = cycleIds.reduce(function(best, id) { return Number(id) > Number(best) ? id : best; }, cycleIds[0]);
                }
                if (mergedCardById[victim]) delete mergedCardById[victim].afterCardId;
                else break;
            }
        });

        merged.forged = mergedCards;
        merged.forgedIdCounter = Math.max(
            Number(local.forgedIdCounter) || 100,
            Number(remote.forgedIdCounter) || 100,
            mergedCards.reduce(function(m, c) { return Math.max(m, Number(c.id) || 0); }, 0) + 1
        );

        // 2. Merge tasks by id (strict lifecycle order: active -> ghost -> done -> chest_open)
        var tPrio = { active: 1, ghost: 2, done: 3, chest_open: 4 };
        var tMap = Object.create(null);
        var mergedTasks = 0;
        var addTask = function(t, isSecond) {
            if (!t || t.id == null) return;
            var k = String(t.id);
            if (!tMap[k]) {
                tMap[k] = clone(t);
                if (isSecond) mergedTasks++;
            } else {
                var prev = tMap[k];
                if ((tPrio[t.status] || 0) > (tPrio[prev.status] || 0)) {
                    tMap[k] = clone(t);
                    mergedTasks++;
                } else if (t.doneAt && (!prev.doneAt || t.doneAt > prev.doneAt)) {
                    prev.doneAt = t.doneAt;
                }
            }
        };
        (Array.isArray(newer.tasks) ? newer.tasks : []).forEach(function(t) { addTask(t, false); });
        (Array.isArray(older.tasks) ? older.tasks : []).forEach(function(t) { addTask(t, true); });
        merged.tasks = Object.keys(tMap).map(function(k) { return tMap[k]; });
        merged.taskIdCounter = Math.max(
            Number(local.taskIdCounter) || 1,
            Number(remote.taskIdCounter) || 1,
            merged.tasks.reduce(function(m, t) { return Math.max(m, Number(t.id) || 0); }, 0) + 1
        );

        // 3. Merge goals by id (union step completions)
        var gMap = Object.create(null);
        var mergedGoals = 0;
        (Array.isArray(newer.goals) ? newer.goals : []).forEach(function(g) {
            if (g && g.id != null) gMap[String(g.id)] = clone(g);
        });
        (Array.isArray(older.goals) ? older.goals : []).forEach(function(g) {
            if (!g || g.id == null) return;
            var k = String(g.id);
            if (!gMap[k]) {
                gMap[k] = clone(g);
                mergedGoals++;
            } else {
                var dst = gMap[k];
                if (g.done && !dst.done) { dst.done = true; dst.doneAt = g.doneAt || dst.doneAt; mergedGoals++; }
                if (g.completed && !dst.completed) {
                    dst.completed = true;
                    dst.failed = false;
                    if (Number(dst.totalSteps) > 0) dst.currentStep = dst.totalSteps;
                    if (Array.isArray(dst.steps)) dst.steps.forEach(function(st) { if (st) st.done = true; });
                    mergedGoals++;
                } else if (g.failed && !dst.completed && !dst.failed) {
                    dst.failed = true;
                    mergedGoals++;
                }
                if (Array.isArray(dst.steps) && Array.isArray(g.steps)) {
                    for (var si = 0; si < Math.min(dst.steps.length, g.steps.length); si++) {
                        if (g.steps[si] && g.steps[si].done && dst.steps[si] && !dst.steps[si].done) {
                            dst.steps[si].done = true;
                            mergedGoals++;
                        }
                    }
                    var stepDoneCnt = dst.steps.filter(function(st) { return st && st.done; }).length;
                    if (stepDoneCnt > (Number(dst.currentStep) || 0)) dst.currentStep = stepDoneCnt;
                } else if (Number(g.currentStep) > (Number(dst.currentStep) || 0)) {
                    dst.currentStep = Number(g.currentStep);
                    mergedGoals++;
                }
                if (Number(g.lastStepAt) > (Number(dst.lastStepAt) || 0)) dst.lastStepAt = Number(g.lastStepAt);
            }
        });
        merged.goals = Object.keys(gMap).map(function(k) { return gMap[k]; });
        merged.goalIdCounter = Math.max(
            Number(local.goalIdCounter) || 1,
            Number(remote.goalIdCounter) || 1,
            merged.goals.reduce(function(m, g) { return Math.max(m, Number(g.id) || 0); }, 0) + 1
        );

        // 4. Merge HERO monotonically
        var lh = local.hero || {};
        var rh = remote.hero || {};
        var mh = merged.hero || (merged.hero = {});
        if ((Number(lh.level) || 1) > (Number(rh.level) || 1)) {
            mh.level = lh.level; mh.xp = lh.xp; mh.xpToNext = lh.xpToNext || mh.xpToNext;
        } else if ((Number(rh.level) || 1) > (Number(lh.level) || 1)) {
            mh.level = rh.level; mh.xp = rh.xp; mh.xpToNext = rh.xpToNext || mh.xpToNext;
        } else {
            mh.xp = Math.max(Number(lh.xp) || 0, Number(rh.xp) || 0);
        }
        mh.gold = Math.max(Number(lh.gold) || 0, Number(rh.gold) || 0);
        mh.totalXp = Math.max(Number(lh.totalXp) || 0, Number(rh.totalXp) || 0);
        mh.dayStreak = Math.max(Number(lh.dayStreak) || 0, Number(rh.dayStreak) || 0);
        mh.bestStreak = Math.max(Number(lh.bestStreak) || 0, Number(rh.bestStreak) || 0);
        mh.totalDone = Math.max(Number(lh.totalDone) || 0, Number(rh.totalDone) || 0);
        mh.consecutivePerfectDays = Math.max(Number(lh.consecutivePerfectDays) || 0, Number(rh.consecutivePerfectDays) || 0);
        mh.streakShields = Math.max(Number(lh.streakShields) || 0, Number(rh.streakShields) || 0);
        mh.pityCounter = Math.max(Number(lh.pityCounter) || 0, Number(rh.pityCounter) || 0);
        var lAct = validDayKey(lh.lastActiveDay);
        var rAct = validDayKey(rh.lastActiveDay);
        if (lAct || rAct) mh.lastActiveDay = lAct >= rAct ? lAct : rAct;
        var lWr = validDayKey(lh.lastWeeklyReport);
        var rWr = validDayKey(rh.lastWeeklyReport);
        if (lWr || rWr) mh.lastWeeklyReport = lWr >= rWr ? lWr : rWr;
        if (lAct && rAct && lAct === rAct) {
            mh.dailyCompletions = Math.max(Number(lh.dailyCompletions) || 0, Number(rh.dailyCompletions) || 0);
            if (lh.comboDayXp || rh.comboDayXp) {
                mh.comboDayXp = Math.max(Number(lh.comboDayXp) || 0, Number(rh.comboDayXp) || 0) || null;
            }
            if (lh.dayStatCounts || rh.dayStatCounts) {
                var dsc = {};
                var ldc = lh.dayStatCounts || {}, rdc = rh.dayStatCounts || {};
                Object.keys(ldc).concat(Object.keys(rdc)).forEach(function(sk) {
                    if (!isSafeKey(sk)) return;
                    var mv = Math.max(Number(ldc[sk]) || 0, Number(rdc[sk]) || 0);
                    if (mv > 0) dsc[sk] = mv;
                });
                mh.dayStatCounts = dsc;
            }
        } else if (lAct > rAct) {
            mh.dailyCompletions = Number(lh.dailyCompletions) || 0;
            if (lh.comboDayXp !== undefined) mh.comboDayXp = lh.comboDayXp;
            if (lh.dayStatCounts && typeof lh.dayStatCounts === 'object') mh.dayStatCounts = clone(lh.dayStatCounts);
        } else if (rAct > lAct) {
            mh.dailyCompletions = Number(rh.dailyCompletions) || 0;
            if (rh.comboDayXp !== undefined) mh.comboDayXp = rh.comboDayXp;
            if (rh.dayStatCounts && typeof rh.dayStatCounts === 'object') mh.dayStatCounts = clone(rh.dayStatCounts);
        }
        if (lh.dailyUniqueStats || rh.dailyUniqueStats) {
            var dus = {};
            var sameActDay = !lAct || !rAct || lAct === rAct;
            var mergeDusSrc = function(src, includeFlat) {
                if (!src || typeof src !== 'object' || Array.isArray(src)) return;
                Object.keys(src).forEach(function(k) {
                    if (!isSafeKey(k)) return;
                    var v = src[k];
                    if (v && typeof v === 'object' && !Array.isArray(v)) {
                        if (!dus[k] || typeof dus[k] !== 'object') dus[k] = {};
                        Object.keys(v).forEach(function(sk) {
                            if (!isSafeKey(sk)) return;
                            var sv = v[sk];
                            if (typeof sv === 'boolean') { if (sv) dus[k][sk] = true; }
                            else if (typeof sv === 'number' && Number.isFinite(sv)) dus[k][sk] = Math.max(Number(dus[k][sk]) || 0, sv);
                        });
                    } else if (includeFlat) {
                        if (typeof v === 'boolean') { if (v) dus[k] = true; }
                        else if (typeof v === 'number' && Number.isFinite(v)) dus[k] = Math.max(Number(dus[k]) || 0, v);
                    }
                });
            };
            mergeDusSrc(lh.dailyUniqueStats, sameActDay || lAct >= rAct);
            mergeDusSrc(rh.dailyUniqueStats, sameActDay || rAct >= lAct);
            mh.dailyUniqueStats = dus;
        }
        if (lh.streakMilestones || rh.streakMilestones) {
            var sm = {};
            [lh.streakMilestones, rh.streakMilestones].forEach(function(src) {
                if (!src || typeof src !== 'object' || Array.isArray(src)) return;
                Object.keys(src).forEach(function(k) { if (isSafeKey(k) && src[k]) sm[k] = src[k]; });
            });
            mh.streakMilestones = sm;
        }
        if (lh.combosToday || rh.combosToday) {
            var ct = {};
            [lh.combosToday, rh.combosToday].forEach(function(src) {
                if (!src || typeof src !== 'object' || Array.isArray(src)) return;
                Object.keys(src).forEach(function(k) {
                    if (!isSafeKey(k) || typeof src[k] !== 'string') return;
                    if (!ct[k] || src[k] > ct[k]) ct[k] = src[k];
                });
            });
            mh.combosToday = ct;
        }
        if (lh.tower || rh.tower) {
            var lf = Number(lh.tower && lh.tower.floor) || 0;
            var rf = Number(rh.tower && rh.tower.floor) || 0;
            mh.tower = clone(lf >= rf ? (lh.tower || rh.tower) : rh.tower);
        }
        if (lh.bosses && rh.bosses && mh.bosses) {
            var defSet = Object.create(null);
            (lh.bosses.defeated || []).concat(rh.bosses.defeated || []).forEach(function(n) { if (Number.isInteger(n)) defSet[n] = true; });
            mh.bosses.defeated = Object.keys(defSet).map(Number).sort(function(a, b) { return a - b; });
            var introSet = Object.create(null);
            (lh.bosses.introSeen || []).concat(rh.bosses.introSeen || []).forEach(function(n) { if (Number.isInteger(n)) introSet[n] = true; });
            mh.bosses.introSeen = Object.keys(introSet).map(Number).sort(function(a, b) { return a - b; });
            var rcOut = Object.assign({}, (older.hero && older.hero.bosses && older.hero.bosses.rewardChoice) || {}, (newer.hero && newer.hero.bosses && newer.hero.bosses.rewardChoice) || {});
            mh.bosses.rewardChoice = {};
            Object.keys(rcOut).forEach(function(k) {
                if (/^\d+$/.test(k) && ['artifact', 'crown', 'ruin'].indexOf(rcOut[k]) !== -1) mh.bosses.rewardChoice[k] = rcOut[k];
            });
            var lCd = validDayKey(lh.bosses.closedDay);
            var rCd = validDayKey(rh.bosses.closedDay);
            if (lCd && rCd && lCd === rCd) {
                mh.bosses.closedDay = lCd;
                mh.bosses.closedCount = Math.max(Number(lh.bosses.closedCount) || 0, Number(rh.bosses.closedCount) || 0);
            } else if (lCd > rCd) {
                mh.bosses.closedDay = lCd;
                mh.bosses.closedCount = Number(lh.bosses.closedCount) || 0;
            } else if (rCd > lCd) {
                mh.bosses.closedDay = rCd;
                mh.bosses.closedCount = Number(rh.bosses.closedCount) || 0;
            }
            if (lh.bosses.activeNum && lh.bosses.activeNum === rh.bosses.activeNum) {
                mh.bosses.phase = Math.max(Number(lh.bosses.phase) || 0, Number(rh.bosses.phase) || 0);
            }
            if (mh.bosses.activeNum != null && mh.bosses.defeated.indexOf(mh.bosses.activeNum) !== -1) {
                mh.bosses.activeNum = null;
                mh.bosses.phase = 0;
            }
            if (mh.bosses.activeNum == null) {
                var otherBoss = (newer === remote ? lh.bosses : rh.bosses);
                if (otherBoss && Number.isInteger(otherBoss.activeNum) && mh.bosses.defeated.indexOf(otherBoss.activeNum) === -1) {
                    mh.bosses.activeNum = otherBoss.activeNum;
                    mh.bosses.phase = Math.max(0, Number(otherBoss.phase) || 0);
                }
            }
            var candPend = [mh.bosses.pendingReward, lh.bosses.pendingReward, rh.bosses.pendingReward].find(function(n) {
                return Number.isInteger(n) && mh.bosses.defeated.indexOf(n) !== -1 && !mh.bosses.rewardChoice[String(n)];
            });
            mh.bosses.pendingReward = candPend !== undefined ? candPend : null;
        } else if (lh.bosses || rh.bosses) {
            mh.bosses = clone(lh.bosses || rh.bosses);
        }
        mh.cardHistory = mergeCardHistory(lh.cardHistory, rh.cardHistory);
        if (Array.isArray(lh.combosFound) || Array.isArray(rh.combosFound)) {
            var cSet = Object.create(null);
            (lh.combosFound || []).concat(rh.combosFound || []).forEach(function(id) { if (isSafeKey(id)) cSet[id] = true; });
            mh.combosFound = Object.keys(cSet);
        }
        if (lh.dayFlags || rh.dayFlags) {
            var ldf = lh.dayFlags, rdf = rh.dayFlags;
            var ldfDay = validDayKey(ldf && ldf.day);
            var rdfDay = validDayKey(rdf && rdf.day);
            if (ldfDay && rdfDay && ldfDay === rdfDay) {
                mh.dayFlags = {
                    day: ldfDay,
                    chests: Math.max(Number(ldf.chests) || 0, Number(rdf.chests) || 0),
                    reroll: Boolean(ldf.reroll || rdf.reroll),
                    goal: Boolean(ldf.goal || rdf.goal)
                };
            } else if (ldfDay > rdfDay) {
                mh.dayFlags = clone(ldf);
            } else if (rdfDay > ldfDay) {
                mh.dayFlags = clone(rdf);
            }
        }
        if (lh.sparkWeek || rh.sparkWeek) {
            var lsw = lh.sparkWeek, rsw = rh.sparkWeek;
            var lswWk = validDayKey(lsw && lsw.wk);
            var rswWk = validDayKey(rsw && rsw.wk);
            if (lswWk && rswWk && lswWk === rswWk) {
                var sw = { wk: lswWk, byCard: {} };
                var lbc = lsw.byCard || {}, rbc = rsw.byCard || {};
                Object.keys(lbc).concat(Object.keys(rbc)).forEach(function(cid) {
                    if (!isSafeKey(cid)) return;
                    sw.byCard[cid] = Math.max(Number(lbc[cid]) || 0, Number(rbc[cid]) || 0);
                });
                mh.sparkWeek = sw;
            } else if (lswWk > rswWk) {
                mh.sparkWeek = clone(lsw);
            } else if (rswWk > lswWk) {
                mh.sparkWeek = clone(rsw);
            }
        }
        if (lh.pomodoro || rh.pomodoro) {
            var lp = lh.pomodoro && typeof lh.pomodoro === 'object' ? lh.pomodoro : {};
            var rp = rh.pomodoro && typeof rh.pomodoro === 'object' ? rh.pomodoro : {};
            var pDone = {};
            [lp.done, rp.done].forEach(function(src) {
                if (!src || typeof src !== 'object' || Array.isArray(src)) return;
                Object.keys(src).forEach(function(dk) {
                    if (!isSafeKey(dk) || typeof src[dk] !== 'string') return;
                    if (!todayKey || src[dk] === todayKey) pDone[dk] = src[dk];
                });
            });
            var pAct = {};
            var nowPomo = maxSaveTs || Date.now();
            [lp.active, rp.active].forEach(function(src) {
                if (!src || typeof src !== 'object' || Array.isArray(src)) return;
                Object.keys(src).forEach(function(cid) {
                    if (!isSafeKey(cid)) return;
                    if (todayKey && pDone[cid + '_' + todayKey] === todayKey) return;
                    var endTs = Number(src[cid]);
                    if (Number.isFinite(endTs) && endTs > nowPomo) {
                        pAct[cid] = Math.max(Number(pAct[cid]) || 0, Math.round(endTs));
                    }
                });
            });
            mh.pomodoro = { active: pAct, done: pDone };
        }

        // 5. Merge STATS monotonically
        if (local.stats && remote.stats) {
            merged.stats = clone(newer.stats);
            ['str', 'end', 'int', 'cha', 'wil', 'agi'].forEach(function(sk) {
                var ls = local.stats[sk], rs = remote.stats[sk];
                if (!ls || !rs) return;
                var lv = Number(ls.value) || 3, rv = Number(rs.value) || 3;
                if (lv > rv) merged.stats[sk] = clone(ls);
                else if (rv > lv) merged.stats[sk] = clone(rs);
                else {
                    merged.stats[sk].attributePoints = Math.max(Number(ls.attributePoints) || 0, Number(rs.attributePoints) || 0);
                }
            });
        }

        // 6. Merge inventory: preserve newly equipped items from older device + union backpack without equipped duplicates
        if (local.inventory && remote.inventory && merged.inventory) {
            var eqSeen = Object.create(null);
            var eqObj = merged.inventory.equipped;
            if (eqObj && typeof eqObj === 'object') {
                Object.keys(eqObj).forEach(function(sl) {
                    var eqIt = eqObj[sl];
                    if (eqIt && eqIt.id) {
                        eqSeen[eqIt.id] = true;
                        if (eqIt.uid) eqSeen[eqIt.uid] = true;
                    }
                });
            }
            var newerBpIds = Object.create(null);
            (merged.inventory.backpack || []).forEach(function(it) {
                if (it && it.id) newerBpIds[it.id] = true;
            });
            var olderEqExtras = [];
            var oldEq = older.inventory && older.inventory.equipped;
            if (oldEq && typeof oldEq === 'object') {
                Object.keys(oldEq).forEach(function(sl) {
                    if (!isSafeKey(sl)) return;
                    var oIt = oldEq[sl];
                    if (!oIt || !oIt.id) return;
                    if (eqSeen[oIt.id] || (oIt.uid && eqSeen[oIt.uid])) return;
                    // If newer has empty slot and didn't intentionally unequip it into backpack, equip it; otherwise preserve in backpack
                    if (eqObj && !eqObj[sl] && !newerBpIds[oIt.id]) {
                        eqObj[sl] = clone(oIt);
                        eqSeen[oIt.id] = true;
                        if (oIt.uid) eqSeen[oIt.uid] = true;
                    } else {
                        olderEqExtras.push(oIt);
                    }
                });
            }
            var bpSeen = Object.create(null);
            var bpOut = [];
            (merged.inventory.backpack || []).concat(older.inventory.backpack || []).concat(olderEqExtras).forEach(function(it) {
                if (!it || !it.id) return;
                var key = it.uid || it.id;
                if (eqSeen[it.id] || eqSeen[key] || bpSeen[key] || bpSeen[it.id]) return;
                bpSeen[key] = true;
                bpSeen[it.id] = true;
                bpOut.push(clone(it));
            });
            merged.inventory.backpack = bpOut;
            if (Array.isArray(older.inventory && older.inventory.loadouts)) {
                if (!Array.isArray(merged.inventory.loadouts)) merged.inventory.loadouts = [null, null];
                for (var li = 0; li < 2; li++) {
                    if (!merged.inventory.loadouts[li] && older.inventory.loadouts[li]) {
                        merged.inventory.loadouts[li] = clone(older.inventory.loadouts[li]);
                    }
                }
            }
        }

        // 7. Pick higher-progress C3 state + credit extra same-day habit completions from the non-picked side
        var lScore = c3ProgressScore(local.c3);
        var rScore = c3ProgressScore(remote.c3);
        var c3Side = 'newer';
        var extraCardsForC3 = [];
        if (local.c3 && remote.c3) {
            if (lScore > rScore || (lScore === rScore && lTs > rTs)) {
                merged.c3 = clone(local.c3);
                c3Side = 'local';
                extraCardsForC3 = extraRemoteDayDone;
            } else {
                merged.c3 = clone(remote.c3);
                c3Side = 'remote';
                extraCardsForC3 = extraLocalDayDone;
            }
            var c3Day = (merged.c3 && typeof merged.c3.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(merged.c3.day)) ? merged.c3.day : '';
            var c3DayDiffMs = (c3Day && todayKey) ? Math.abs(Date.parse(todayKey + 'T12:00:00Z') - Date.parse(c3Day + 'T12:00:00Z')) : Infinity;
            if (c3Day && c3Day !== todayKey && c3DayDiffMs <= 86400000) {
                // Midnight-boundary race: picked C3 state is from yesterday while the non-picked device completed extra cards on that same c3Day
                var pickedSrc = c3Side === 'local' ? local : remote;
                var otherSrc = c3Side === 'local' ? remote : local;
                var pickedHistDay = (pickedSrc.hero && pickedSrc.hero.cardHistory && pickedSrc.hero.cardHistory[c3Day]) || {};
                var otherHistDay = (otherSrc.hero && otherSrc.hero.cardHistory && otherSrc.hero.cardHistory[c3Day]) || {};
                var pickedCardMap = Object.create(null);
                (Array.isArray(pickedSrc.forged) ? pickedSrc.forged : []).forEach(function(c) { if (c && c.id != null) pickedCardMap[String(c.id)] = c; });
                extraCardsForC3 = [];
                (Array.isArray(otherSrc.forged) ? otherSrc.forged : []).forEach(function(oc) {
                    if (!oc || oc.id == null || oc.trad) return;
                    var cid = String(oc.id);
                    var pc = pickedCardMap[cid];
                    if (pc && pc.trad) return;
                    var otherDoneOnC3Day = (oc.lastCompletedAt && mskDayKey(oc.lastCompletedAt) === c3Day) || (Object.prototype.hasOwnProperty.call(otherHistDay, cid) && isHistDoneVal(otherHistDay[cid]));
                    var pickedDoneOnC3Day = (pc && pc.lastCompletedAt && mskDayKey(pc.lastCompletedAt) === c3Day) || (Object.prototype.hasOwnProperty.call(pickedHistDay, cid) && isHistDoneVal(pickedHistDay[cid]));
                    if (otherDoneOnC3Day && !pickedDoneOnC3Day) extraCardsForC3.push(oc);
                });
            }
            if (merged.c3 && !merged.c3.done && Array.isArray(merged.c3.ap) && extraCardsForC3.length > 0 && c3Day && c3DayDiffMs <= 86400000) {
                var statToSphere = { str: 0, agi: 0, end: 0, int: 1, wil: 2, cha: 3 };
                extraCardsForC3.forEach(function(card) {
                    if (!card || card.trad) return;
                    var hi = statToSphere[card.stat];
                    if (hi >= 0 && hi < 4) {
                        var apTarget = (merged.c3.cap && merged.c3.cap.h === hi && typeof merged.c3.cap.to === 'number' && merged.c3.cap.to >= 0 && merged.c3.cap.to < 4)
                            ? merged.c3.cap.to : hi;
                        var dayCapOk = !Array.isArray(merged.c3.apDay) || (Number(merged.c3.apDay[apTarget]) || 0) < 6;
                        if (dayCapOk) {
                            merged.c3.ap[apTarget] = Math.min(20, (Number(merged.c3.ap[apTarget]) || 0) + 1);
                            if (Array.isArray(merged.c3.apDay)) {
                                merged.c3.apDay[apTarget] = Math.min(6, (Number(merged.c3.apDay[apTarget]) || 0) + 1);
                            }
                            if (Array.isArray(merged.c3.apWeek)) {
                                merged.c3.apWeek[apTarget] = (Number(merged.c3.apWeek[apTarget]) || 0) + 1;
                            }
                        }
                        if (Array.isArray(merged.c3.dc)) {
                            merged.c3.dc[hi] = (Number(merged.c3.dc[hi]) || 0) + 1;
                        }
                        merged.c3.deedsToday = (Number(merged.c3.deedsToday) || 0) + 1;
                    }
                });
            }
        } else if (local.c3 || remote.c3) {
            merged.c3 = clone(local.c3 || remote.c3);
            c3Side = local.c3 ? 'local' : 'remote';
        }

        // 8. Merge DM 3.0 campaign memory (prevents split-brain scene replays across devices)
        var mergedDm = mergeDmSync(newer.dm, older.dm);
        if (mergedDm) merged.dm = mergedDm;

        // 9. Merge same-day dailyQuests (union done + max progress across devices)
        var mergedQuests = 0;
        var ndq = newer.dailyQuests && typeof newer.dailyQuests === 'object' ? newer.dailyQuests : null;
        var odq = older.dailyQuests && typeof older.dailyQuests === 'object' ? older.dailyQuests : null;
        if (ndq && odq) {
            var nDay = validDayKey(ndq.day);
            var oDay = validDayKey(odq.day);
            if (oDay > nDay) {
                merged.dailyQuests = clone(odq);
                mergedQuests++;
            } else if (nDay && nDay === oDay) {
                var dqOut = clone(ndq);
                if (!dqOut.done || typeof dqOut.done !== 'object') dqOut.done = {};
                if (!dqOut.progress || typeof dqOut.progress !== 'object') dqOut.progress = {};
                if (odq.done && typeof odq.done === 'object') {
                    Object.keys(odq.done).forEach(function(qk) {
                        if (isSafeKey(qk) && odq.done[qk] === true && !dqOut.done[qk]) {
                            dqOut.done[qk] = true;
                            mergedQuests++;
                        }
                    });
                }
                if (odq.progress && typeof odq.progress === 'object') {
                    Object.keys(odq.progress).forEach(function(pk) {
                        if (!isSafeKey(pk)) return;
                        var ov = Number(odq.progress[pk]) || 0;
                        var nv = Number(dqOut.progress[pk]) || 0;
                        if (ov > nv) dqOut.progress[pk] = ov;
                    });
                }
                if (Array.isArray(odq.quests) && odq.quests.length && (!Array.isArray(dqOut.quests) || !dqOut.quests.length)) {
                    dqOut.quests = clone(odq.quests);
                }
                merged.dailyQuests = dqOut;
            }
        } else if (!ndq && odq) {
            merged.dailyQuests = clone(odq);
        }

        // 10. Merge xpHistory by YYYY-MM-DD (keep max XP per day, sorted, 366d cap)
        if (Array.isArray(local.xpHistory) || Array.isArray(remote.xpHistory)) {
            var xpByDay = Object.create(null);
            (Array.isArray(local.xpHistory) ? local.xpHistory : [])
                .concat(Array.isArray(remote.xpHistory) ? remote.xpHistory : [])
                .forEach(function(e) {
                    if (!e || typeof e !== 'object' || typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return;
                    var v = Math.round(Number(e.xp) || 0);
                    if (v < 0) v = 0;
                    if (xpByDay[e.date] === undefined || v > xpByDay[e.date]) xpByDay[e.date] = v;
                });
            merged.xpHistory = Object.keys(xpByDay).sort().slice(-366).map(function(d) {
                return { date: d, xp: xpByDay[d] };
            });
        }

        // 11. Merge bloodOath cleanly (same week+cardId -> max streak / later day; clear if card removed or crowned Tradition)
        var lbo = local.bloodOath && typeof local.bloodOath === 'object' ? local.bloodOath : null;
        var rbo = remote.bloodOath && typeof remote.bloodOath === 'object' ? remote.bloodOath : null;
        if (lbo && rbo && lbo.assignedMonday && lbo.assignedMonday === rbo.assignedMonday && Number(lbo.cardId) === Number(rbo.cardId)) {
            if (lbo.status === 'active' && rbo.status === 'active') {
                var mbo = clone(rTs >= lTs ? rbo : lbo);
                mbo.streak = Math.max(Number(lbo.streak) || 0, Number(rbo.streak) || 0);
                var ld = validDayKey(lbo.lastCompletedDay);
                var rd = validDayKey(rbo.lastCompletedDay);
                if (ld || rd) mbo.lastCompletedDay = ld >= rd ? ld : rd;
                merged.bloodOath = mbo;
            } else if (lbo.status === 'completed' || rbo.status === 'completed') {
                merged.bloodOath = clone(lbo.status === 'completed' ? lbo : rbo);
            } else if ((lbo.status === 'active' && rbo.status === 'failed') || (rbo.status === 'active' && lbo.status === 'failed')) {
                var actBo = lbo.status === 'active' ? lbo : rbo;
                var failBo = lbo.status === 'failed' ? lbo : rbo;
                var actDay = validDayKey(actBo.lastCompletedDay);
                var failDay = validDayKey(failBo.lastCompletedDay);
                if ((actDay && (!failDay || actDay > failDay)) || (Number(actBo.streak) || 0) > (Number(failBo.streak) || 0)) {
                    merged.bloodOath = clone(actBo);
                }
            }
        }
        if (merged.bloodOath && typeof merged.bloodOath === 'object' && merged.bloodOath.cardId != null) {
            var boCard = mergedCardById[String(merged.bloodOath.cardId)];
            if (!boCard || boCard.trad) merged.bloodOath = null;
        }

        merged.savedAt = Math.max(lTs, rTs, Date.now());
        merged.gen = Math.max(Number(local.gen) || 0, Number(remote.gen) || 0) + 1;

        var totalChanges = addedCards + mergedCompletions + mergedTasks + mergedGoals + mergedQuests;
        return {
            ok: true,
            merged: merged,
            summary: {
                addedCards: addedCards,
                mergedCompletions: mergedCompletions,
                mergedTasks: mergedTasks,
                mergedGoals: mergedGoals,
                mergedQuests: mergedQuests,
                totalChanges: totalChanges,
                c3Side: c3Side
            }
        };
    }

    return {
        mergeSaves: mergeSaves,
        mergeCardHistory: mergeCardHistory,
        mergeDmSync: mergeDmSync
    };
});
