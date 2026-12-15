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

    function mergeCardHistory(ha, hb) {
        var out = {};
        var mergeOne = function(src) {
            if (!src || typeof src !== 'object' || Array.isArray(src)) return;
            Object.keys(src).forEach(function(cid) {
                var days = src[cid];
                if (!days || typeof days !== 'object' || Array.isArray(days)) return;
                if (!out[cid]) out[cid] = {};
                Object.keys(days).forEach(function(dk) {
                    var v = days[dk];
                    var prev = out[cid][dk];
                    var pNew = HIST_PRIO[v] || (v ? 4 : 0);
                    var pOld = HIST_PRIO[prev] || (prev ? 4 : 0);
                    if (!prev || pNew >= pOld) out[cid][dk] = v;
                });
            });
        };
        mergeOne(ha);
        mergeOne(hb);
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

        var lTs = Number(local.savedAt) || 0;
        var rTs = Number(remote.savedAt) || 0;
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
        var todayKey = mskDayKey(Math.max(lTs, rTs, Date.now()));

        var mergedCards = [];
        allIds.forEach(function(k) {
            var lc = lMap[k], rc = rMap[k];
            if (!lc) {
                mergedCards.push(clone(rc));
                addedCards++;
                if (rc.lastCompletedAt && mskDayKey(rc.lastCompletedAt) === todayKey) extraRemoteDayDone.push(rc);
                return;
            }
            if (!rc) {
                mergedCards.push(clone(lc));
                addedCards++;
                if (lc.lastCompletedAt && mskDayKey(lc.lastCompletedAt) === todayKey) extraLocalDayDone.push(lc);
                return;
            }
            if (lc.name && rc.name && lc.name !== rc.name) nameConflicts++;
            var baseC = rTs >= lTs ? clone(rc) : clone(lc);
            var lDone = Number(lc.lastCompletedAt) || 0;
            var rDone = Number(rc.lastCompletedAt) || 0;
            if (lDone !== rDone) mergedCompletions++;
            if (lDone > rDone && mskDayKey(lDone) === todayKey && mskDayKey(rDone) !== todayKey) extraLocalDayDone.push(lc);
            if (rDone > lDone && mskDayKey(rDone) === todayKey && mskDayKey(lDone) !== todayKey) extraRemoteDayDone.push(rc);

            baseC.lastCompletedAt = Math.max(lDone, rDone) || null;
            baseC.xp = Math.max(Number(lc.xp) || 0, Number(rc.xp) || 0);
            baseC.totalCompletions = Math.max(Number(lc.totalCompletions) || 0, Number(rc.totalCompletions) || 0);
            baseC.daysActive = Math.max(Number(lc.daysActive) || 0, Number(rc.daysActive) || 0);
            baseC.bestStreak = Math.max(Number(lc.bestStreak) || 0, Number(rc.bestStreak) || 0);
            if (lDone > rDone) baseC.streak = Math.max(Number(lc.streak) || 0, Number(rc.streak) || 0);
            else if (rDone > lDone) baseC.streak = Math.max(Number(rc.streak) || 0, Number(lc.streak) || 0);
            else baseC.streak = Math.max(Number(lc.streak) || 0, Number(rc.streak) || 0);
            baseC.rank = rankIdx(lc.rank) >= rankIdx(rc.rank) ? lc.rank : rc.rank;
            if (!baseC.firstCompletedAt) baseC.firstCompletedAt = lc.firstCompletedAt || rc.firstCompletedAt || null;
            else if (lc.firstCompletedAt && rc.firstCompletedAt) baseC.firstCompletedAt = Math.min(lc.firstCompletedAt, rc.firstCompletedAt);
            if (!baseC.cue) baseC.cue = lc.cue || rc.cue || '';
            if (!baseC.spark) baseC.spark = lc.spark || rc.spark || '';
            mergedCards.push(baseC);
        });

        if (!opts.force && nameConflicts > 0) {
            return { ok: false, reason: 'card_name_conflict' };
        }

        merged.forged = mergedCards;
        merged.forgedIdCounter = Math.max(
            Number(local.forgedIdCounter) || 100,
            Number(remote.forgedIdCounter) || 100,
            mergedCards.reduce(function(m, c) { return Math.max(m, Number(c.id) || 0); }, 0) + 1
        );

        // 2. Merge tasks by id (prefer done > active/ghost)
        var tPrio = { active: 1, ghost: 2, chest_open: 3, done: 4 };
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
                if (Array.isArray(dst.steps) && Array.isArray(g.steps)) {
                    for (var si = 0; si < Math.min(dst.steps.length, g.steps.length); si++) {
                        if (g.steps[si] && g.steps[si].done && dst.steps[si] && !dst.steps[si].done) {
                            dst.steps[si].done = true;
                            mergedGoals++;
                        }
                    }
                }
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
        mh.dayStreak = Math.max(Number(lh.dayStreak) || 0, Number(rh.dayStreak) || 0);
        mh.bestStreak = Math.max(Number(lh.bestStreak) || 0, Number(rh.bestStreak) || 0);
        mh.totalDone = Math.max(Number(lh.totalDone) || 0, Number(rh.totalDone) || 0);
        mh.cardHistory = mergeCardHistory(lh.cardHistory, rh.cardHistory);
        if (Array.isArray(lh.combosFound) || Array.isArray(rh.combosFound)) {
            var cSet = {};
            (lh.combosFound || []).concat(rh.combosFound || []).forEach(function(id) { if (id) cSet[id] = true; });
            mh.combosFound = Object.keys(cSet);
        }
        if (lh.dayFlags && rh.dayFlags && lh.dayFlags.day === rh.dayFlags.day) {
            mh.dayFlags = {
                day: lh.dayFlags.day,
                chests: Math.max(Number(lh.dayFlags.chests) || 0, Number(rh.dayFlags.chests) || 0),
                reroll: Boolean(lh.dayFlags.reroll || rh.dayFlags.reroll),
                goal: Boolean(lh.dayFlags.goal || rh.dayFlags.goal)
            };
        }
        if (lh.sparkWeek && rh.sparkWeek && lh.sparkWeek.wk === rh.sparkWeek.wk) {
            var sw = { wk: lh.sparkWeek.wk, byCard: {} };
            var lbc = lh.sparkWeek.byCard || {}, rbc = rh.sparkWeek.byCard || {};
            Object.keys(lbc).concat(Object.keys(rbc)).forEach(function(cid) {
                sw.byCard[cid] = Math.max(Number(lbc[cid]) || 0, Number(rbc[cid]) || 0);
            });
            mh.sparkWeek = sw;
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

        // 6. Merge inventory backpack union (by artifact id)
        if (local.inventory && remote.inventory && merged.inventory) {
            var bpSeen = Object.create(null);
            var bpOut = [];
            (merged.inventory.backpack || []).concat(older.inventory.backpack || []).forEach(function(it) {
                if (!it || !it.id) return;
                var key = it.uid || it.id;
                if (bpSeen[key] || bpSeen[it.id]) return;
                bpSeen[key] = true;
                bpSeen[it.id] = true;
                bpOut.push(clone(it));
            });
            merged.inventory.backpack = bpOut;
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
            if (merged.c3 && Array.isArray(merged.c3.ap) && extraCardsForC3.length > 0 && merged.c3.day === todayKey) {
                var statToSphere = { str: 0, agi: 0, end: 0, int: 1, wil: 2, cha: 3 };
                extraCardsForC3.forEach(function(card) {
                    var hi = statToSphere[card.stat];
                    if (hi >= 0 && hi < 4) {
                        merged.c3.ap[hi] = Math.min(6, (Number(merged.c3.ap[hi]) || 0) + 1);
                    }
                });
            }
        } else if (local.c3 || remote.c3) {
            merged.c3 = clone(local.c3 || remote.c3);
            c3Side = local.c3 ? 'local' : 'remote';
        }

        merged.savedAt = Math.max(lTs, rTs, Date.now());
        merged.gen = Math.max(Number(local.gen) || 0, Number(remote.gen) || 0) + 1;

        var totalChanges = addedCards + mergedCompletions + mergedTasks + mergedGoals;
        return {
            ok: true,
            merged: merged,
            summary: {
                addedCards: addedCards,
                mergedCompletions: mergedCompletions,
                mergedTasks: mergedTasks,
                mergedGoals: mergedGoals,
                totalChanges: totalChanges,
                c3Side: c3Side
            }
        };
    }

    return {
        mergeSaves: mergeSaves,
        mergeCardHistory: mergeCardHistory
    };
});
