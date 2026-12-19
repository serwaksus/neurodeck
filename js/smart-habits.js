// NeuroDeck Smart Habits (3.24): Anti-Burnout Spark (2-min minimum), Time-of-Day sorting, Habit Stacking,
// 30-day behavioral pattern matrix for AI Advisor, Day Ritual summary, and offline Russian Voice-to-Task parser.
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDSmart = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var SPARK_WEEK_LIMIT = 2;
    var MSK_OFFSET_MS = 3 * 3600 * 1000;
    var DOW_NAMES = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    var SLOT_LABELS = { morning: 'Утро', day: 'День', evening: 'Вечер', any: 'Любое' };

    function tzOffsetsMs(nowMs, withRollover) {
        var offMs = MSK_OFFSET_MS;
        try {
            var raw = (typeof localStorage !== 'undefined' && localStorage) ? localStorage.getItem('neurodeck_tz_cfg') : null;
            if (raw) {
                var cfg = JSON.parse(raw);
                if (cfg && typeof cfg === 'object') {
                    var rh = withRollover ? Math.max(0, Math.min(5, Math.floor(Number(cfg.rolloverHour) || 0))) : 0;
                    var tzMin = cfg.mode === 'local' ? (-new Date(nowMs).getTimezoneOffset()) : 180;
                    offMs = (tzMin * 60 - rh * 3600) * 1000;
                }
            }
        } catch (e) {}
        return offMs;
    }

    function mskDate(nowMs) {
        var now = Number(nowMs) || Date.now();
        return new Date(now + tzOffsetsMs(now, true));
    }

    function mskClockDate(nowMs) {
        var now = Number(nowMs) || Date.now();
        return new Date(now + tzOffsetsMs(now, false));
    }

    function mskDayKey(nowMs) {
        var d = mskDate(nowMs);
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }

    function mskClockDayKey(nowMs) {
        var d = mskClockDate(nowMs);
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }

    function shiftDayKeyCal(dayKey, delta) {
        var m = DAY_KEY_RE.exec(String(dayKey || ''));
        if (!m) return dayKey;
        var d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (delta || 0)));
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }

    function getTimeSlot(nowMs) {
        var h = mskClockDate(nowMs).getUTCHours();
        if (h >= 5 && h < 12) return 'morning';
        if (h >= 12 && h < 17) return 'day';
        return 'evening';
    }

    function cardTimeSlot(card) {
        var m = String((card && card.meta) || '').toLowerCase();
        if (m.indexOf('утро') >= 0) return 'morning';
        if (m.indexOf('день') >= 0) return 'day';
        if (m.indexOf('вечер') >= 0) return 'evening';
        return 'any';
    }

    function canSpark(hero, cardId, mondayKey) {
        var wk = String(mondayKey || '');
        var sw = hero && hero.sparkWeek && typeof hero.sparkWeek === 'object' ? hero.sparkWeek : null;
        var used = (sw && sw.wk === wk && sw.byCard) ? (Number(sw.byCard[String(cardId)]) || 0) : 0;
        return { ok: used < SPARK_WEEK_LIMIT, used: used, limit: SPARK_WEEK_LIMIT };
    }

    function recordSpark(hero, cardId, mondayKey) {
        if (!hero || typeof hero !== 'object') return 0;
        var wk = String(mondayKey || '');
        if (!hero.sparkWeek || hero.sparkWeek.wk !== wk || !hero.sparkWeek.byCard) {
            hero.sparkWeek = { wk: wk, byCard: {} };
        }
        var k = String(cardId);
        hero.sparkWeek.byCard[k] = (Number(hero.sparkWeek.byCard[k]) || 0) + 1;
        return hero.sparkWeek.byCard[k];
    }

    var DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
    var QTY_NOUN_RE = /^(?:литр|л(?=$|[\s,.:;!?])|кг|гр|грамм|шт|штук|шаг|раз|минут|мин(?=$|[\s,.:;!?])|дн|ден|дня|суток|недел|месяц|тыс|руб|стр|глав|част|этап|сери|подход|км|метр|процент)/i;

    function isCardSparkedOnDay(card, dayKey, hist) {
        if (!card || !dayKey) return false;
        if (card.spk && (card.spk.d === dayKey || (card.spk.n === 2 && card.spk.p === dayKey))) return true;
        if (hist && typeof hist === 'object') {
            var cid = String(card.id);
            if (hist[dayKey] && Object.prototype.hasOwnProperty.call(hist[dayKey], cid) && hist[dayKey][cid] === 'spark') return true;
            if (hist[cid] && Object.prototype.hasOwnProperty.call(hist[cid], dayKey) && hist[cid][dayKey] === 'spark') return true;
        }
        return false;
    }

    function isCardDoneOnDay(card, dayKey, getDayKeyFn, hist) {
        if (!card || !dayKey) return false;
        if (card.lastCompletedAt) {
            var dk = typeof getDayKeyFn === 'function' ? getDayKeyFn(card.lastCompletedAt) : mskDayKey(card.lastCompletedAt);
            if (dk === dayKey) return true;
        }
        if (hist && typeof hist === 'object') {
            var cid = String(card.id);
            var dm = hist[dayKey];
            if (dm && typeof dm === 'object' && Object.prototype.hasOwnProperty.call(dm, cid)) {
                var v = dm[cid];
                if (v === true || v === 1 || v === 'done') return true;
            }
            var cm = hist[cid];
            if (cm && typeof cm === 'object' && Object.prototype.hasOwnProperty.call(cm, dayKey)) {
                var lv = cm[dayKey];
                if (lv === true || lv === 1 || lv === 'done') return true;
            }
        }
        return false;
    }

    function wouldCreateChainCycle(cards, cardId, candidateParentId) {
        var cid = Number(cardId);
        var pid = Number(candidateParentId);
        if (!Number.isFinite(cid) || !Number.isFinite(pid) || pid <= 0) return false;
        if (cid === pid) return true;
        var byId = Object.create(null);
        (Array.isArray(cards) ? cards : []).forEach(function(c) {
            if (c && c.id != null) byId[String(c.id)] = c;
        });
        var cur = pid;
        var steps = 0;
        while (cur && steps < 32) {
            if (cur === cid) return true;
            var node = byId[String(cur)];
            if (!node || node.afterCardId == null) return false;
            cur = Number(node.afterCardId);
            steps++;
        }
        return steps >= 32;
    }

    function sortCardsForNow(cards, slot, dayKey, getDayKeyFn, allCardsRef, hist) {
        var list = Array.isArray(cards) ? cards.slice() : [];
        var curSlot = slot || getTimeSlot();
        var doneIds = Object.create(null);
        (Array.isArray(allCardsRef) ? allCardsRef : list).forEach(function(c) {
            if (c && c.id != null && isCardDoneOnDay(c, dayKey, getDayKeyFn, hist)) {
                doneIds[String(c.id)] = true;
            }
        });
        var score = function(c) {
            if (!c) return 99;
            var done = isCardDoneOnDay(c, dayKey, getDayKeyFn, hist);
            if (done) return 50;
            if (isCardSparkedOnDay(c, dayKey, hist) || (dayKey && c.lastFailDay === dayKey)) return 40;
            if (c.afterCardId != null && doneIds[String(c.afterCardId)]) return 0;
            var cs = cardTimeSlot(c);
            if (cs === curSlot) return 1;
            if (cs === 'any') return 2;
            return 3;
        };
        return list.sort(function(a, b) {
            var sa = score(a), sb = score(b);
            if (sa !== sb) return sa - sb;
            return (Number(a && a.id) || 0) - (Number(b && b.id) || 0);
        });
    }

    function nextStackedCard(cards, completedCard, dayKey, getDayKeyFn, sched, hist) {
        if (!Array.isArray(cards) || !completedCard) return null;
        var slot = cardTimeSlot(completedCard);
        var pending = cards.filter(function(c) {
            if (!c || c.trad || c.id === completedCard.id) return false;
            if (sched && typeof sched.isPlannedToday === 'function' && !sched.isPlannedToday(c, dayKey, hist)) return false;
            var done = isCardDoneOnDay(c, dayKey, getDayKeyFn, hist);
            if (done) return false;
            if (isCardSparkedOnDay(c, dayKey, hist)) return false;
            if (dayKey && c.lastFailDay === dayKey) return false;
            return true;
        });
        if (!pending.length) return null;
        // 1. Explicit user-linked habit chain (afterCardId === completedCard.id)
        var linked = pending.find(function(c) { return c.afterCardId != null && Number(c.afterCardId) === Number(completedCard.id); });
        if (linked) return linked;
        // 2. Prefer another unfinished card in the same time-of-day slot, then any-time
        var sameSlot = pending.find(function(c) { return cardTimeSlot(c) === slot && slot !== 'any'; });
        return sameSlot || pending[0];
    }

    function buildPatternMatrix(cards, hero, nowMs, sched) {
        var now = Number(nowMs) || Date.now();
        var hist = (hero && hero.cardHistory && typeof hero.cardHistory === 'object') ? hero.cardHistory : {};
        var activeCards = (Array.isArray(cards) ? cards : []).filter(function(c) { return c && !c.trad && c.id != null; });
        var tradIds = Object.create(null);
        (Array.isArray(cards) ? cards : []).forEach(function(c) { if (c && c.trad && c.id != null) tradIds[String(c.id)] = true; });
        var cardById = Object.create(null);
        activeCards.forEach(function(c) { cardById[String(c.id)] = c; });

        var cutoff = now - 30 * 86400000;
        var dowDone = [0, 0, 0, 0, 0, 0, 0];
        var dowTotal = [0, 0, 0, 0, 0, 0, 0];
        var slotDone = { morning: 0, day: 0, evening: 0 };
        var slotTotal = { morning: 0, day: 0, evening: 0 };
        var activeDays = Object.create(null);
        var totalDone = 0, totalSpark = 0, totalEntries = 0;

        var recordPoint = function(dk, dow, slot, isDone, isSpark) {
            activeDays[dk] = true;
            totalEntries++;
            dowTotal[dow]++;
            if (isDone) {
                dowDone[dow]++;
                totalDone++;
                if (isSpark) totalSpark++;
            }
            if (slot !== 'any') {
                slotTotal[slot]++;
                if (isDone) slotDone[slot]++;
            }
        };

        var outerKeys = Object.keys(hist);
        var dateKeyedDays = Object.create(null);
        var recordedPoints = Object.create(null);
        var cardHasAnyActivity = Object.create(null);
        var todayDayKey = mskDayKey(now);

        outerKeys.forEach(function(ok) {
            var val = hist[ok];
            if (!val || typeof val !== 'object' || Array.isArray(val)) return;
            var dm = DAY_KEY_RE.exec(ok);
            if (dm) {
                var ts = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
                if (ts >= cutoff - 86400000 && ok <= todayDayKey) {
                    dateKeyedDays[ok] = ts;
                }
                Object.keys(val).forEach(function(cid) {
                    var sv = val[cid];
                    if (sv === true || sv === 1 || sv === 'done' || sv === 'spark') cardHasAnyActivity[cid] = true;
                });
            } else {
                // Legacy / inverted schema: hist[cardId][dayKey]
                if (tradIds[ok]) return;
                Object.keys(val).forEach(function(dk) {
                    var m = DAY_KEY_RE.exec(dk);
                    if (!m) return;
                    var ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
                    if (ts < cutoff - 86400000 || dk > todayDayKey) return;
                    var dow = new Date(ts).getUTCDay();
                    var st = val[dk];
                    var isDone = st === 'done' || st === 'spark' || st === true || st === 1;
                    var isSpark = st === 'spark';
                    recordedPoints[dk + '|' + ok] = true;
                    if (isDone) cardHasAnyActivity[ok] = true;
                    recordPoint(dk, dow, cardTimeSlot(cardById[ok]), isDone, isSpark);
                });
            }
        });

        // Real NeuroDeck schema: hist["YYYY-MM-DD"][cardId] = true (plus card.spk dates)
        activeCards.forEach(function(c) {
            var cid = String(c.id);
            if (c.spk) {
                var spkDates = [c.spk.d];
                if (c.spk.n === 2 && c.spk.p) spkDates.push(c.spk.p);
                spkDates.forEach(function(sd) {
                    var sm = typeof sd === 'string' && DAY_KEY_RE.exec(sd);
                    if (!sm) return;
                    cardHasAnyActivity[cid] = true;
                    var ts = Date.UTC(Number(sm[1]), Number(sm[2]) - 1, Number(sm[3]));
                    if (ts >= cutoff - 86400000 && sd <= todayDayKey) dateKeyedDays[sd] = ts;
                });
            }
        });

        var dayKeys = Object.keys(dateKeyedDays);
        if (dayKeys.length > 0) {
            dayKeys.forEach(function(dk) {
                var ts = dateKeyedDays[dk];
                var dow = new Date(ts).getUTCDay();
                var dayMap = (hist[dk] && typeof hist[dk] === 'object') ? hist[dk] : {};
                if (activeCards.length > 0) {
                    activeCards.forEach(function(c) {
                        var cid = String(c.id);
                        if (recordedPoints[dk + '|' + cid]) return;
                        var rawSt = dayMap[cid];
                        var sparkHit = isCardSparkedOnDay(c, dk, hist);
                        var doneHit = rawSt === true || rawSt === 1 || rawSt === 'done' || rawSt === 'spark' || sparkHit;
                        if (!doneHit) {
                            if (dk === todayDayKey && rawSt !== 'fail' && rawSt !== 'skip' && rawSt !== 'miss' && c.lastFailDay !== dk) return;
                            if (c.firstCompletedAt && mskDayKey(c.firstCompletedAt) > dk) return;
                            // Never penalize a brand-new unstarted card on historical days before it ever had activity
                            if (!c.firstCompletedAt && !c.lastCompletedAt && !(Number(c.totalCompletions) > 0) && !cardHasAnyActivity[cid] && dk < todayDayKey) return;
                        }
                        if (!doneHit && c.schedule && c.schedule.type === 'weekly') {
                            // Weekly habits (e.g. 2x/week) are flexible across the week; only count as missed if weekly target failed on week close
                            if (!sched || typeof sched.isSilentMissOnDay !== 'function' || !sched.isSilentMissOnDay(c, dk, hist)) return;
                        } else if (!doneHit && sched && typeof sched.isPlannedToday === 'function' && !sched.isPlannedToday(c, dk, hist)) {
                            return;
                        }
                        recordedPoints[dk + '|' + cid] = true;
                        recordPoint(dk, dow, cardTimeSlot(c), doneHit, sparkHit || rawSt === 'spark');
                    });
                } else {
                    Object.keys(dayMap).forEach(function(cid) {
                        if (recordedPoints[dk + '|' + cid]) return;
                        var rawSt = dayMap[cid];
                        var isDone = rawSt === true || rawSt === 1 || rawSt === 'done' || rawSt === 'spark';
                        recordedPoints[dk + '|' + cid] = true;
                        recordPoint(dk, dow, 'any', isDone, rawSt === 'spark');
                    });
                }
            });
        }

        var byDow = {};
        var weakestDow = null;
        [1, 2, 3, 4, 5, 6, 0].forEach(function(d) {
            if (dowTotal[d] > 0) {
                var pct = Math.round((dowDone[d] / dowTotal[d]) * 100);
                byDow[DOW_NAMES[d]] = pct;
                if (dowTotal[d] >= 2 && (!weakestDow || pct < weakestDow.pct)) {
                    weakestDow = { dow: DOW_NAMES[d], pct: pct, total: dowTotal[d] };
                }
            }
        });

        var bySlot = {};
        var weakestSlot = null;
        var weakestSlotPct = 101;
        ['morning', 'day', 'evening'].forEach(function(sl) {
            if (slotTotal[sl] > 0) {
                var pct = Math.round((slotDone[sl] / slotTotal[sl]) * 100);
                bySlot[sl] = pct;
                if (slotTotal[sl] >= 2 && pct < weakestSlotPct) {
                    weakestSlotPct = pct;
                    weakestSlot = { slot: sl, label: SLOT_LABELS[sl], pct: pct };
                }
            }
        });

        var sparkRate = totalDone > 0 ? Math.round((totalSpark / totalDone) * 100) : 0;
        var overallPct = totalEntries > 0 ? Math.round((totalDone / totalEntries) * 100) : 0;
        var chainStats = buildChainStats(cards, hero, now, sched);
        var parts = [];
        var daysTracked = Object.keys(activeDays).length;
        if (daysTracked > 0) parts.push('30д: ' + daysTracked + ' дн. (' + overallPct + '%)');
        if (weakestDow) parts.push('слабый день ' + weakestDow.dow + ' (' + weakestDow.pct + '%)');
        if (weakestSlot) parts.push('слабое окно ' + weakestSlot.label.toLowerCase() + ' (' + weakestSlot.pct + '%)');
        if (totalSpark > 0) parts.push('Искр ' + sparkRate + '%');
        if (chainStats.chainsCount > 0 && chainStats.followRate !== null) parts.push('цепочки ' + chainStats.followRate + '%');

        return {
            daysTracked: daysTracked,
            totalEntries: totalEntries,
            overallPct: overallPct,
            byDow: byDow,
            weakestDow: weakestDow,
            bySlot: bySlot,
            weakestSlot: weakestSlot,
            sparkRate: sparkRate,
            chains: chainStats.chainsCount > 0 ? chainStats : null,
            summary: parts.join(' · ').slice(0, 140)
        };
    }

    function buildChainStats(cards, hero, nowMs, sched) {
        var now = Number(nowMs) || Date.now();
        var hist = (hero && hero.cardHistory && typeof hero.cardHistory === 'object') ? hero.cardHistory : {};
        var activeCards = (Array.isArray(cards) ? cards : []).filter(function(c) { return c && !c.trad && c.id != null; });
        var byId = Object.create(null);
        activeCards.forEach(function(c) { byId[String(c.id)] = c; });

        var rawEdges = [];
        activeCards.forEach(function(c) {
            if (c.afterCardId == null) return;
            var parent = byId[String(c.afterCardId)];
            if (!parent || Number(parent.id) === Number(c.id)) return;
            rawEdges.push({ parent: parent, child: c });
        });
        if (!rawEdges.length) {
            return {
                chainsCount: 0,
                rootsCount: 0,
                longestChain: 0,
                parentDoneDays: 0,
                bothDoneDays: 0,
                followRate: null,
                links: [],
                bestLink: null,
                weakestLink: null,
                todayReady: [],
                summary: ''
            };
        }

        // Cycle-safe root & max chain length calculation
        var roots = Object.create(null);
        var longestChain = 0;
        rawEdges.forEach(function(edge) {
            var cur = edge.child;
            var visited = Object.create(null);
            var depth = 0;
            var rootId = null;
            while (cur && depth < 32) {
                var idStr = String(cur.id);
                if (visited[idStr]) { depth = 0; rootId = null; break; }
                visited[idStr] = true;
                depth++;
                if (cur.afterCardId == null || !byId[String(cur.afterCardId)]) {
                    rootId = idStr;
                    break;
                }
                cur = byId[String(cur.afterCardId)];
            }
            if (rootId) {
                roots[rootId] = true;
                if (depth > longestChain) longestChain = depth;
            }
        });

        var cutoff = now - 30 * 86400000;
        var todayKey = mskDayKey(now);
        var daySet = Object.create(null);
        var addDayIfInWindow = function(dk) {
            var m = typeof dk === 'string' && DAY_KEY_RE.exec(dk);
            if (!m) return;
            var ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
            if (ts >= cutoff - 86400000 && dk <= todayKey) daySet[dk] = true;
        };
        Object.keys(hist).forEach(function(ok) {
            var val = hist[ok];
            if (!val || typeof val !== 'object' || Array.isArray(val)) return;
            if (DAY_KEY_RE.test(ok)) {
                addDayIfInWindow(ok);
            } else {
                Object.keys(val).forEach(addDayIfInWindow);
            }
        });
        activeCards.forEach(function(c) {
            if (c.lastCompletedAt) addDayIfInWindow(mskDayKey(c.lastCompletedAt));
            if (c.spk) {
                if (c.spk.d) addDayIfInWindow(c.spk.d);
                if (c.spk.n === 2 && c.spk.p) addDayIfInWindow(c.spk.p);
            }
        });
        var dayKeys = Object.keys(daySet).sort();

        var wasDoneOnDay = function(card, dk) {
            var cid = String(card.id);
            if (card.lastCompletedAt && mskDayKey(card.lastCompletedAt) === dk) return true;
            if (isCardSparkedOnDay(card, dk, hist)) return true;
            var dm = hist[dk];
            if (dm && typeof dm === 'object') {
                var v = dm[cid];
                if (v === true || v === 1 || v === 'done' || v === 'spark') return true;
            }
            var cm = hist[cid];
            if (cm && typeof cm === 'object') {
                var lv = cm[dk];
                if (lv === true || lv === 1 || lv === 'done' || lv === 'spark') return true;
            }
            return false;
        };

        var parentDoneDays = 0;
        var bothDoneDays = 0;
        var links = [];
        var bestLink = null;
        var weakestLink = null;
        var todayReady = [];

        rawEdges.forEach(function(edge) {
            var p = edge.parent, ch = edge.child;
            var pDays = 0, bDays = 0;
            dayKeys.forEach(function(dk) {
                if (wasDoneOnDay(p, dk)) {
                    pDays++;
                    if (wasDoneOnDay(ch, dk)) bDays++;
                }
            });
            parentDoneDays += pDays;
            bothDoneDays += bDays;
            var pct = pDays > 0 ? Math.round((bDays / pDays) * 100) : null;
            var item = {
                parentId: p.id,
                parentName: String(p.name || ''),
                childId: ch.id,
                childName: String(ch.name || ''),
                parentDays: pDays,
                bothDays: bDays,
                pct: pct
            };
            links.push(item);
            if (pDays >= 2) {
                if (!bestLink || pct > bestLink.pct || (pct === bestLink.pct && pDays > bestLink.parentDays)) bestLink = item;
                if (!weakestLink || pct < weakestLink.pct || (pct === weakestLink.pct && pDays > weakestLink.parentDays)) weakestLink = item;
            }
            // Check if ready to chain right now today
            var pDoneToday = wasDoneOnDay(p, todayKey);
            var chDoneToday = wasDoneOnDay(ch, todayKey);
            var chFailToday = Boolean(ch.lastFailDay === todayKey);
            var chPlanned = !sched || typeof sched.isPlannedToday !== 'function' || sched.isPlannedToday(ch, todayKey, hist);
            if (pDoneToday && !chDoneToday && !chFailToday && chPlanned) {
                todayReady.push(ch);
            }
        });

        var followRate = parentDoneDays > 0 ? Math.round((bothDoneDays / parentDoneDays) * 100) : null;
        var summary = 'Цепочек: ' + links.length + (followRate !== null ? (' (доведение ' + followRate + '%)') : '');
        return {
            chainsCount: links.length,
            rootsCount: Object.keys(roots).length,
            longestChain: longestChain,
            parentDoneDays: parentDoneDays,
            bothDoneDays: bothDoneDays,
            followRate: followRate,
            links: links,
            bestLink: bestLink,
            weakestLink: weakestLink,
            todayReady: todayReady,
            summary: summary
        };
    }

    function parseVoiceTask(transcript, nowMs) {
        var raw = String(transcript || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!raw) return null;
        var now = Number(nowMs) || Date.now();
        var lower = raw.toLowerCase();

        // 1. Tier detection
        var tier = 'normal';
        if (/(?:^|[\s,.:;!?])(срочн|горит|дедлайн|обязательно|критичн|важн)/i.test(lower)) tier = 'urgent';
        else if (/(?:^|[\s,.:;!?])(мелоч|быстро|лёгк|легк|простеньк)/i.test(lower)) tier = 'light';

        // 2. Sphere detection (body / mind / spirit / ties)
        var sphere = '';
        if (/(спорт|зал|бег|пробежк|врач|доктор|сон|трениров|аптек|зуб|фитнес|зарядк|здоров)/i.test(lower)) sphere = 'body';
        else if (/(отчёт|отчет|код|книг|учёб|учеб|работ|проект|презентац|таблиц|письм|документ|релиз|тест|экзамен|баг)/i.test(lower)) sphere = 'mind';
        else if (/(медитац|отдых|дневник|тишин|фокус|прогулк|йог|дыхан|осознан)/i.test(lower)) sphere = 'spirit';
        else if (/(звонок|позвон|подарок|встреч|семь|мам|пап|жен|муж|друг|коллег|созвон|родител|поздрав|команд)/i.test(lower)) sphere = 'ties';

        // 3. Deadline extraction in active TZ (MSK or local wall-clock, without rolloverHour shift)
        var tzCfg = getTzCfg();
        var isLocTz = tzCfg.mode === 'local';
        var baseClk = isLocTz ? new Date(now) : mskClockDate(now);
        var baseY = isLocTz ? baseClk.getFullYear() : baseClk.getUTCFullYear();
        var baseMo = isLocTz ? baseClk.getMonth() : baseClk.getUTCMonth();
        var baseD = isLocTz ? baseClk.getDate() : baseClk.getUTCDate();
        var baseDow = isLocTz ? baseClk.getDay() : baseClk.getUTCDay();
        var addDays = null;
        var timeH = 21, timeM = 0;
        var hasExplicitTime = false;
        var matchedTimeFull = '';

        var timeRe = /(?:^|[\s,.:;!?])((?:до|в|к)\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:часов|часа|час|ч(?=$|[\s,.:;!?])))?(?:\s+(утра|дня|вечера|ночи))?)(?=$|[\s,.:;!?])/gi;
        var tm;
        while ((tm = timeRe.exec(lower)) !== null) {
            var hh = parseInt(tm[2], 10);
            var mm = tm[3] ? parseInt(tm[3], 10) : 0;
            var todQual = tm[4] || '';
            var hasClockMark = Boolean(tm[3]) || /(?:часов|часа|час|ч(?=$|[\s,.:;!?]))/i.test(tm[1]) || Boolean(todQual);
            var afterStr = lower.slice(tm.index + tm[0].length).replace(/^[\s,.:;!?]+/, '');
            if (!hasClockMark && QTY_NOUN_RE.test(afterStr)) continue;
            if (!hasClockMark && hh <= 5 && /^\s*в\s+/i.test(tm[1])) continue;
            if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
                if (todQual === 'вечера' && hh >= 1 && hh <= 11) hh += 12;
                else if (todQual === 'дня' && hh >= 1 && hh <= 6) hh += 12;
                else if (todQual === 'ночи' && hh === 12) hh = 0;
                timeH = hh;
                timeM = mm;
                hasExplicitTime = true;
                matchedTimeFull = tm[1];
                break;
            }
        }

        var eodPhrase = false;
        if (!hasExplicitTime) {
            if (/(?:^|[\s,.:;!?])до\s+конца\s+дня(?=$|[\s,.:;!?])/i.test(lower)) {
                timeH = 23; timeM = 0; hasExplicitTime = true; eodPhrase = true;
            } else if (/(?:^|[\s,.:;!?])(?:утром|с\s+утра)(?=$|[\s,.:;!?])/i.test(lower)) {
                timeH = 9; timeM = 0; hasExplicitTime = true;
            } else if (/(?:^|[\s,.:;!?])(?:днём|днем|в\s+обед)(?=$|[\s,.:;!?])/i.test(lower)) {
                timeH = 14; timeM = 0; hasExplicitTime = true;
            } else if (/(?:^|[\s,.:;!?])(?:вечером|к\s+вечеру)(?=$|[\s,.:;!?])/i.test(lower)) {
                timeH = 20; timeM = 0; hasExplicitTime = true;
            }
        }

        if (addDays === null) {
            if (/(?:^|[\s,.:;!?])послезавтра(?=$|[\s,.:;!?])/i.test(lower)) addDays = 2;
            else if (/(?:^|[\s,.:;!?])завтра(?=$|[\s,.:;!?])/i.test(lower)) addDays = 1;
            else if (/(?:^|[\s,.:;!?])сегодня(?=$|[\s,.:;!?])/i.test(lower)) addDays = 0;
            else if (/(?:^|[\s,.:;!?])через\s+недел[юи](?=$|[\s,.:;!?])/i.test(lower)) addDays = 7;
            else if (/(?:^|[\s,.:;!?])(?:на\s+выходных|в\s+выходные)(?=$|[\s,.:;!?])/i.test(lower)) {
                var satDiff = (6 - baseDow + 7) % 7;
                addDays = satDiff === 0 ? 7 : satDiff;
                if (!hasExplicitTime) { timeH = 12; timeM = 0; }
            } else {
                var inDays = /через\s+(\d{1,2})\s*(?:дн|ден|дня|суток)/i.exec(lower);
                if (inDays) {
                    addDays = Math.min(30, Math.max(1, parseInt(inDays[1], 10)));
                } else {
                    var dowMap = [
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+понедельник(?=$|[\s,.:;!?])/i, dow: 1 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+вторник(?=$|[\s,.:;!?])/i, dow: 2 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+среду(?=$|[\s,.:;!?])/i, dow: 3 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+четверг(?=$|[\s,.:;!?])/i, dow: 4 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+пятницу(?=$|[\s,.:;!?])/i, dow: 5 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+субботу(?=$|[\s,.:;!?])/i, dow: 6 },
                        { re: /(?:^|[\s,.:;!?])(?:в|во|до|к)\s+воскресень[ея](?=$|[\s,.:;!?])/i, dow: 0 }
                    ];
                    for (var di = 0; di < dowMap.length; di++) {
                        if (dowMap[di].re.test(lower)) {
                            var diff = (dowMap[di].dow - baseDow + 7) % 7;
                            addDays = diff === 0 ? 7 : diff;
                            break;
                        }
                    }
                }
            }
            if (addDays === null && eodPhrase) addDays = 0;
        }

        var deadlineTs = null;
        if (addDays !== null || hasExplicitTime) {
            var makeWallTs = function(dOff) {
                if (isLocTz) return new Date(baseY, baseMo, baseD + dOff, timeH, timeM, 0, 0).getTime();
                return Date.UTC(baseY, baseMo, baseD + dOff, timeH, timeM, 0, 0) - MSK_OFFSET_MS;
            };
            var dOff = addDays || 0;
            var ts = makeWallTs(dOff);
            if (addDays === null && ts <= now) ts = makeWallTs(dOff + 1);
            deadlineTs = ts;
        }

        // 4. Clean title (strip boilerplate prefixes & matched date/time/urgency tokens only)
        var title = raw
            .replace(/^(?:добавь|создай|запиши|поставь|напомни(?:\s+мне)?)\s+(?:задачу\s+)?/i, '')
            .replace(/^(?:срочно|важно|нужно|надо)\s+/i, '')
            .replace(/(?:^|[\s,.:;!?])до\s+конца\s+дня(?=$|[\s,.:;!?])/gi, ' ')
            .replace(/(?:^|[\s,.:;!?])(?:послезавтра|завтра|сегодня)(?=$|[\s,.:;!?])/gi, ' ')
            .replace(/(?:^|[\s,.:;!?])через\s+недел[юи](?=$|[\s,.:;!?])/gi, ' ')
            .replace(/(?:^|[\s,.:;!?])(?:на\s+выходных|в\s+выходные)(?=$|[\s,.:;!?])/gi, ' ')
            .replace(/(?:^|[\s,.:;!?])(?:утром|с\s+утра|днём|днем|в\s+обед|вечером|к\s+вечеру)(?=$|[\s,.:;!?])/gi, ' ')
            .replace(/через\s+\d{1,2}\s*(?:дн[яей]*|день|суток)/gi, ' ')
            .replace(/(?:^|[\s,.:;!?])(?:в|во|до|к)\s+(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресень[ея])(?=$|[\s,.:;!?])/gi, ' ');
        if (matchedTimeFull) {
            var escRe = matchedTimeFull.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            title = title.replace(new RegExp('(?:^|[\\s,.:;!?])' + escRe + '(?=$|[\\s,.:;!?])', 'i'), ' ');
        }
        title = title
            .replace(/^[\s,.:;—–-]+|[\s,.:;—–-]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (!title) title = raw;
        title = (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, 120);

        return {
            name: title,
            tier: tier,
            sphere: sphere,
            deadline: deadlineTs,
            deadlineDay: deadlineTs ? mskClockDayKey(deadlineTs) : ''
        };
    }

    function buildDayRitual(cards, hero, c3State, dayKey, getDayKeyFn, nowMs, sched) {
        var now = Number(nowMs) || Date.now();
        var slot = getTimeSlot(now);
        var hist = (hero && hero.cardHistory) || {};
        var allNonTrad = (Array.isArray(cards) ? cards : []).filter(function(c) { return c && !c.trad; });
        var active = allNonTrad.filter(function(c) {
            if (sched && typeof sched.isPlannedToday === 'function' && !sched.isPlannedToday(c, dayKey, hist)) return false;
            return true;
        });
        var doneCount = 0, sparkCount = 0;
        var pending = [];
        active.forEach(function(c) {
            var isDone = isCardDoneOnDay(c, dayKey, getDayKeyFn, hist);
            var isSpark = isCardSparkedOnDay(c, dayKey, hist);
            var isFail = Boolean(dayKey && c.lastFailDay === dayKey);
            if (isDone) {
                doneCount++;
                if (isSpark) sparkCount++;
            } else if (isSpark) {
                sparkCount++;
            } else if (!isFail) {
                pending.push(c);
            }
        });
        var sortedPending = sortCardsForNow(pending, slot, dayKey, getDayKeyFn, allNonTrad, hist);
        var doneSet = Object.create(null);
        allNonTrad.forEach(function(c) {
            if (c && c.id != null && isCardDoneOnDay(c, dayKey, getDayKeyFn, hist)) {
                doneSet[String(c.id)] = true;
            }
        });
        var nextChainCard = sortedPending.find(function(c) { return c && c.afterCardId != null && doneSet[String(c.afterCardId)]; }) || null;
        var mode = (slot === 'morning' && doneCount === 0 && sparkCount === 0) ? 'morning' : 'evening';
        var patterns = buildPatternMatrix(cards, hero, now, sched);
        var apTotal = (c3State && Array.isArray(c3State.ap))
            ? c3State.ap.reduce(function(a, b) { return a + (Number(b) || 0); }, 0)
            : 0;
        var headline = mode === 'morning'
            ? ('🌅 Утренний совет · ' + Math.min(3, sortedPending.length) + ' главных дела на сейчас')
            : (pending.length === 0
                ? '🏆 Все привычки дня закрыты!'
                : ('🌙 Итог дня · ' + doneCount + '/' + active.length + (sparkCount ? ' (Искр: ' + sparkCount + ')' : '')));
        return {
            mode: mode,
            slot: slot,
            slotLabel: SLOT_LABELS[slot],
            doneCount: doneCount,
            sparkCount: sparkCount,
            totalPlanned: active.length,
            pendingCount: pending.length,
            topPending: sortedPending.slice(0, 3),
            nextChainCard: nextChainCard,
            apTotal: apTotal,
            streak: Number(hero && hero.dayStreak) || 0,
            patterns: patterns,
            headline: headline
        };
    }

    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pluralRu(n, one, few, many) {
        var a = Math.abs(Math.round(Number(n) || 0));
        var m10 = a % 10, m100 = a % 100;
        if (m10 === 1 && m100 !== 11) return one;
        if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
        return many;
    }

    function buildInsightsHtml(cards, hero, sched, escFn, hasPomo, nowMs) {
        var safeEsc = typeof escFn === 'function' ? escFn : escHtml;
        var list = Array.isArray(cards) ? cards : [];
        var history = (hero && hero.cardHistory && typeof hero.cardHistory === 'object') ? hero.cardHistory : {};
        var now = Number(nowMs) || Date.now();
        var todayKey = mskDayKey(now);
        var keys = Object.keys(history).filter(function(k) { return DAY_KEY_RE.test(k) && k <= todayKey; }).sort().slice(-30);
        var pm = buildPatternMatrix(list, hero, now, sched);
        var hasMatrix = Boolean(pm && pm.daysTracked >= 3 && pm.totalEntries > 0);
        if (!hasMatrix && keys.length < 7) return '';

        var bestCard = null, bestCardRate = -1;
        var worstCard = null, worstCardRate = 2;
        if (keys.length >= 3) {
            list.forEach(function(card) {
                if (!card || card.trad) return;
                if (!card.firstCompletedAt && !card.lastCompletedAt && !(card.totalCompletions > 0)) return;
                var firstKey = card.firstCompletedAt ? mskDayKey(card.firstCompletedAt) : null;
                var cardKeys = keys.filter(function(k) {
                    var v0 = history[k] && history[k][card.id];
                    var done0 = v0 === true || v0 === 1 || v0 === 'done';
                    if (firstKey && k < firstKey && !done0) return false;
                    if (k === todayKey && !done0 && v0 !== 'fail' && v0 !== 'skip' && v0 !== 'miss' && card.lastFailDay !== k) return false;
                    return true;
                });
                if (!cardKeys.length) return;
                var done = 0;
                cardKeys.forEach(function(k) {
                    var v = history[k] && history[k][card.id];
                    if (v === true || v === 1 || v === 'done') done++;
                });
                var expected = sched ? Math.max(1, sched.expectedInDays(card, cardKeys)) : cardKeys.length;
                var rate = Math.min(1, done / expected);
                if (rate > bestCardRate) { bestCardRate = rate; bestCard = card; }
                if (rate < worstCardRate) { worstCardRate = rate; worstCard = card; }
            });
        }
        var insights = [];
        if (bestCard) insights.push('🔥 Лучше всего идёт <b class="ins-good">' + safeEsc(bestCard.name) + '</b> — ' + Math.round(bestCardRate * 100) + '% выполнения');
        if (worstCard && worstCard !== bestCard) insights.push('⚠ Хуже всего <b class="ins-bad">' + safeEsc(worstCard.name) + '</b> — ' + Math.round(worstCardRate * 100) + '% выполнения');

        var dayRates = [0, 0, 0, 0, 0, 0, 0];
        var dayCounts = [0, 0, 0, 0, 0, 0, 0];
        keys.forEach(function(k) {
            var dow = new Date(k + 'T12:00:00Z').getUTCDay();
            var dayData = history[k];
            if (dayData && typeof dayData === 'object') {
                dayCounts[dow]++;
                dayRates[dow] += Object.values(dayData).filter(function(v) { return v === true || v === 1 || v === 'done'; }).length;
            }
        });
        var bestDay = -1, bestDayRate = 0, worstDay = -1, worstDayRate = 999;
        for (var i = 0; i < 7; i++) {
            if (dayCounts[i] > 0) {
                var avg = dayRates[i] / dayCounts[i];
                if (avg > bestDayRate) { bestDayRate = avg; bestDay = i; }
                if (avg < worstDayRate) { worstDayRate = avg; worstDay = i; }
            }
        }
        var dayNames = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
        if (bestDay >= 0 && bestDay !== worstDay) {
            var bAvg = Math.round(bestDayRate);
            insights.push('📅 Лучший день — <b>' + dayNames[bestDay] + '</b> (' + bAvg + ' ' + pluralRu(bAvg, 'карточка', 'карточки', 'карточек') + ' в среднем)');
        }
        if (worstDay >= 0 && worstDay !== bestDay) {
            var wAvg = Math.round(worstDayRate);
            insights.push('📅 Худший день — <b>' + dayNames[worstDay] + '</b> (' + wAvg + ' ' + pluralRu(wAvg, 'карточка', 'карточки', 'карточек') + ' в среднем)');
        }
        var bestStreak = list.reduce(function(m, c) { return (!c || c.trad) ? m : Math.max(m, c.streak || 0); }, 0);
        if (bestStreak >= 7) insights.push('🔥 Текущий рекорд стрика: <b>' + bestStreak + ' ' + pluralRu(bestStreak, 'день', 'дня', 'дней') + '</b>');
        var chainStats = (pm && pm.chains) || buildChainStats(list, hero, now, sched);
        if (chainStats && chainStats.chainsCount > 0) {
            if (chainStats.bestLink) {
                insights.push('⛓ Крепкая связка: <b class="ins-good">' + safeEsc(chainStats.bestLink.parentName) + ' → ' + safeEsc(chainStats.bestLink.childName) + '</b> — ' + chainStats.bestLink.pct + '% (' + chainStats.bestLink.bothDays + '/' + chainStats.bestLink.parentDays + ')');
            }
            if (chainStats.weakestLink && chainStats.weakestLink !== chainStats.bestLink && chainStats.weakestLink.pct < 70) {
                insights.push('⛓ Рвётся связка: <b class="ins-bad">' + safeEsc(chainStats.weakestLink.parentName) + ' → ' + safeEsc(chainStats.weakestLink.childName) + '</b> — ' + chainStats.weakestLink.pct + '%');
            } else if (!chainStats.bestLink && chainStats.followRate !== null) {
                insights.push('⛓ Цепочки привычек (' + chainStats.chainsCount + '): доведение <b>' + chainStats.followRate + '%</b>');
            }
        }

        var matrixHtml = '';
        if (hasMatrix) {
            var dowOrder = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
            var dowKeys = dowOrder.filter(function(k) { return typeof pm.byDow[k] === 'number'; });
            var dowSvg = '';
            if (dowKeys.length >= 2) {
                var W = 280, H = 74, padT = 16, padB = 18, innerH = H - padT - padB, bw = W / 7;
                var bestDowPct = -1, weakDowName = pm.weakestDow ? pm.weakestDow.dow : '';
                dowKeys.forEach(function(k) { if (pm.byDow[k] > bestDowPct) bestDowPct = pm.byDow[k]; });
                var bars = dowOrder.map(function(label, idx) {
                    var has = typeof pm.byDow[label] === 'number';
                    var pct = has ? pm.byDow[label] : 0;
                    var bh = has ? Math.max(3, Math.round((pct / 100) * innerH)) : 2;
                    var x = Math.round(idx * bw + bw * 0.2), w = Math.round(bw * 0.6), y = padT + innerH - bh;
                    var cls = !has ? 'ins-bar is-empty' : (label === weakDowName ? 'ins-bar is-weak' : (pct === bestDowPct && pct > 0 ? 'ins-bar is-strong' : 'ins-bar'));
                    return '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + bh + '" rx="3"><title>' + label + ': ' + (has ? pct + '%' : 'нет данных') + '</title></rect>' +
                        (has ? '<text class="ins-bar-val" x="' + Math.round(idx * bw + bw / 2) + '" y="' + (y - 3) + '" text-anchor="middle">' + pct + '%</text>' : '') +
                        '<text class="ins-bar-lbl" x="' + Math.round(idx * bw + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + label + '</text>';
                }).join('');
                dowSvg = '<svg class="ins-dow-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Выполнение привычек по дням недели за 30 дней">' + bars + '</svg>';
            }
            var slotMap = [{ k: 'morning', l: '🌅 Утро' }, { k: 'day', l: '☀ День' }, { k: 'evening', l: '🌙 Вечер' }];
            var slotChips = slotMap.filter(function(sl) { return typeof pm.bySlot[sl.k] === 'number'; }).map(function(sl) {
                var isWeak = pm.weakestSlot && pm.weakestSlot.slot === sl.k;
                return '<span class="ins-slot-pill' + (isWeak ? ' is-weak' : '') + '">' + sl.l + ' <b>' + pm.bySlot[sl.k] + '%</b></span>';
            }).join('');
            var chainPill = (chainStats && chainStats.chainsCount > 0)
                ? '<span class="ins-kpi-pill">⛓ Цепочки: <b>' + (chainStats.followRate !== null ? (chainStats.followRate + '%') : chainStats.chainsCount) + '</b>' + (chainStats.followRate !== null ? (' (' + chainStats.chainsCount + ')') : '') + '</span>'
                : '';
            matrixHtml = '<div class="ins-matrix">' +
                '<div class="ins-kpi-row">' +
                    '<span class="ins-kpi-pill">📊 30д: <b>' + pm.overallPct + '%</b> (' + pm.daysTracked + ' дн.)</span>' +
                    (pm.sparkRate > 0 ? '<span class="ins-kpi-pill">⚡ Искры: <b>' + pm.sparkRate + '%</b></span>' : '') +
                    chainPill +
                '</div>' +
                dowSvg +
                (slotChips ? '<div class="ins-slot-row">' + slotChips + '</div>' : '') +
            '</div>';
        }

        if (!matrixHtml && insights.length === 0) return '';
        var challenge = '';
        if (bestCard && !hasPomo) challenge = '<button class="demo-btn ins-cta" data-action="pomodoro-toggle" data-id="' + bestCard.id + '">🍅 Вызов: 25 минут на «' + safeEsc(bestCard.name) + '» (+5 XP)</button>';
        var html = '<div class="ins-card"><div class="ins-head">🧠 Инсайты · 30 дней</div>' + matrixHtml;
        insights.forEach(function(ins) {
            html += '<div class="ins-row">• ' + ins + '</div>';
        });
        html += '<div class="ins-foot"><button type="button" class="demo-btn ins-copy-btn" data-action="copy-day-digest">📋 Скопировать сводку</button></div>';
        html += '</div>' + challenge;
        return html;
    }

    function buildDayRitualHtml(rit, rec, activeFs, fsTarget, fsMins, escFn) {
        var safeEsc = typeof escFn === 'function' ? escFn : escHtml;
        return '<div class="ritual-summary">' +
            '<div class="ritual-row"><b>Привычки:</b> ' + rit.doneCount + ' / ' + rit.totalPlanned + (rit.sparkCount ? (' · ⚡ Искр: ' + rit.sparkCount) : '') + ' · 🔥 ' + rit.streak + ' дн.</div>' +
            (rit.nextChainCard ? ('<div class="ritual-row"><b>⛓ По цепочке сейчас:</b> ' + safeEsc(rit.nextChainCard.name) + '</div>') : '') +
            (rit.topPending.length ? ('<div class="ritual-row"><b>Ближайшие (' + safeEsc(rit.slotLabel) + '):</b> ' + rit.topPending.map(function(c) { return safeEsc(c.name); }).join(' · ') + '</div>') : '<div class="ritual-row">Все запланированные привычки закрыты.</div>') +
            (activeFs ? ('<div class="ritual-row"><b>⏱ Идёт Фокус-осада:</b> ' + safeEsc(fsTarget) + ' (~' + fsMins + ' мин)</div>') : '') +
            (rec ? ('<div class="ritual-row"><b>🎯 Королевство:</b> ' + safeEsc(rec.title) + ' — ' + safeEsc(rec.text) + '</div>') : '') +
            (rit.patterns && rit.patterns.summary ? ('<div class="ritual-dim">📊 ' + safeEsc(rit.patterns.summary) + '</div>') : '') +
            '<div class="ritual-actions"><button type="button" class="demo-btn" data-action="copy-day-digest">📋 Скопировать итог дня</button></div>' +
            '</div>';
    }

    function formatDayDigestText(cards, hero, c3State, dayKey, getDayKeyFn, sched, nowMs) {
        var now = Number(nowMs) || Date.now();
        var dk = String(dayKey || mskDayKey(now));
        var dm = DAY_KEY_RE.exec(dk);
        var dateRu = dm ? (dm[3] + '.' + dm[2] + '.' + dm[1]) : dk;
        var rit = buildDayRitual(cards, hero, c3State, dk, getDayKeyFn, now, sched);
        var lines = ['⚔ NeuroDeck · ' + dateRu];
        var habitLine = '📋 Привычки: ' + rit.doneCount + '/' + rit.totalPlanned;
        if (rit.sparkCount > 0) habitLine += ' (⚡ Искр: ' + rit.sparkCount + ')';
        if (rit.streak > 0) habitLine += ' · 🔥 Серия: ' + rit.streak + ' дн.';
        lines.push(habitLine);
        var pm = rit.patterns;
        if (pm && pm.daysTracked >= 3) {
            var pLine = '📊 30д: ' + pm.overallPct + '% (' + pm.daysTracked + ' дн.)';
            if (pm.chains && pm.chains.chainsCount > 0 && pm.chains.followRate !== null) {
                pLine += ' · ⛓ Цепочки: ' + pm.chains.followRate + '%';
            }
            lines.push(pLine);
        }
        if (c3State && typeof c3State === 'object') {
            var mp = Math.max(1, Math.floor(Number(c3State.mp) || 1));
            var wk = (Number(c3State.wk) || 0) + 1;
            var lairs = 0;
            if (typeof c3State.own === 'string') {
                var idx = [7, 15, 23, 31, 32];
                for (var li = 0; li < idx.length; li++) if (c3State.own.charAt(idx[li]) === '1') lairs++;
            }
            var wkLabel = mp >= 2 ? ('Карта ' + mp + ' · Нед. ' + wk) : (wk <= 12 ? ('Карта 1 · Нед. ' + wk + '/12') : ('Карта 1 · Нед. ' + wk));
            lines.push('🗺 Королевство: ' + wkLabel + ' · Логова ' + lairs + '/5 · ОД ' + rit.apTotal);
        }
        var lvl = Math.max(1, Math.floor(Number(hero && hero.level) || 1));
        var xp = Math.max(0, Math.round(Number(hero && hero.totalXp) || 0));
        lines.push('🛡 Герой: ур. ' + lvl + ' · ' + xp + ' XP');
        return lines.join('\n');
    }

    var HOTKEY_VIEWS = { '1': 'deck', '2': 'quests', '3': 'hero', '4': 'inv', '5': 'strongholds', '6': 'stats' };
    var HOTKEY_ACTIONS = { n: 'new-task', 'т': 'new-task', r: 'day-ritual', 'к': 'day-ritual', f: 'forge-card', 'а': 'forge-card' };
    function resolveHotkey(rawKey) {
        var k = String(rawKey || '').toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HOTKEY_VIEWS, k)) return { kind: 'view', view: HOTKEY_VIEWS[k] };
        if (Object.prototype.hasOwnProperty.call(HOTKEY_ACTIONS, k)) return { kind: 'action', action: HOTKEY_ACTIONS[k] };
        return null;
    }

    function buildTaskNlpPreviewHtml(parsed, showApplyBtn) {
        if (!parsed) return '';
        var chips = [];
        if (parsed.deadline) {
            var md = mskClockDate(parsed.deadline);
            var dd = String(md.getUTCDate()).padStart(2, '0') + '.' + String(md.getUTCMonth() + 1).padStart(2, '0');
            var hh = String(md.getUTCHours()).padStart(2, '0') + ':' + String(md.getUTCMinutes()).padStart(2, '0');
            chips.push('<span class="tvp-chip">📅 ' + dd + ' ' + hh + '</span>');
        }
        if (parsed.tier === 'urgent') chips.push('<span class="tvp-chip is-urgent">🔥 Срочная</span>');
        else if (parsed.tier === 'light') chips.push('<span class="tvp-chip">🌿 Лёгкая</span>');
        var spNames = { body: '💪 Тело', mind: '🧠 Разум', spirit: '🕯 Дух', ties: '🤝 Связи' };
        if (parsed.sphere && spNames[parsed.sphere]) chips.push('<span class="tvp-chip">' + spNames[parsed.sphere] + '</span>');
        if (chips.length === 0) return '';
        if (showApplyBtn) chips.push('<button type="button" class="tvp-apply" data-action="apply-task-nlp">✨ Применить</button>');
        return chips.join('');
    }

    function hfMirror(d, cls, extra) {
        return '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/><path class="' + cls + '" d="' + d + '" transform="matrix(-1 0 0 1 120 0)"' + (extra || '') + '/>';
    }
    function heroFigureParts(kind, tier) {
        var n = parseInt(String(tier).slice(1), 10) || 1;
        var cape = '<path class="pf pf-cape" d="M44 56 L76 56 C92 110 98 190 112 262 L8 262 C22 190 28 110 44 56 Z"/>' +
            '<path class="pf-line" d="M60 70 L60 262 M46 74 C40 140 30 200 18 258 M74 74 C80 140 90 200 102 258"/>';
        var legs = hfMirror('M61 128 L78 128 L80 176 L77 224 L74 262 L61 262 Z', 'pf pf-legs') + '<path class="pf-line" d="M70 176 L70 214 M50 176 L50 214"/>';
        var boots = hfMirror('M59 254 L76 254 L79 272 L88 280 L88 290 L59 290 Z', 'pf pf-boots') + '<path class="pf-line" d="M62 276 L84 276 M36 276 L58 276"/>';
        var tasset = '<path class="pf pf-tasset" d="M42 122 L78 122 L83 160 L60 172 L37 160 Z"/>';
        var torso = '<path class="pf pf-torso" d="M42 58 C50 52 70 52 78 58 L83 84 L79 112 L76 128 L44 128 L41 112 L37 84 Z"/>' +
            '<path class="pf-line" d="M60 58 L60 124 M46 74 C54 80 66 80 74 74 M45 98 C54 104 66 104 75 98"/>' +
            '<path class="pf pf-belt" d="M42 122 L78 122 L78 130 L42 130 Z"/><circle class="pf-buckle" cx="60" cy="126" r="3.4"/>';
        var arms = hfMirror('M85 70 L99 74 L102 118 L101 150 L91 150 L90 118 Z', 'pf pf-arms') + hfMirror('M88 112 L102 114 L101 140 L90 140 Z', 'pf pf-bracer') +
            hfMirror('M95.5 150.5 m-5.5 0 a5.5 5.5 0 1 0 11 0 a5.5 5.5 0 1 0 -11 0', 'pf pf-hand');
        var pauld = n >= 4 ? hfMirror('M65 55 C78 48 96 52 102 66 C104 78 98 88 88 90 L72 78 Z', 'pf pf-pauld') + hfMirror('M70 60 C80 56 92 58 97 66', 'pf-trim')
            : hfMirror('M65 55 C78 49 95 53 100 66 C102 76 97 85 88 87 L72 77 Z', 'pf pf-pauld');
        var spike = (kind === 'warrior' && n >= 3) ? hfMirror('M92 56 L100 40 L98 60 Z', 'pf pf-spike') : '';
        var neck = '<rect class="pf pf-neck" x="54" y="42" width="12" height="16" rx="3"/>';
        var head, crest = '';
        if (kind === 'guard') {
            head = '<path class="pf pf-head" d="M46 42 L46 12 L74 12 L74 42 L70 50 L50 50 Z"/><path class="pf-slit" d="M50 26 L70 26 L70 31 L50 31 Z M58 14 L62 14 L62 48 L58 48 Z"/><path class="pf-line" d="M46 20 L74 20"/>';
            if (n >= 3) crest = '<path class="pf pf-plume" d="M54 12 L60 2 L66 12 Z"/>';
        } else if (kind === 'ranger') {
            head = '<path class="pf pf-head" d="M43 52 C41 28 49 8 60 2 C71 8 79 28 77 52 L69 46 L51 46 Z"/><path class="pf-slit" d="M51 26 C51 19 69 19 69 26 L68 40 L52 40 Z"/><circle class="pf-eye" cx="55.5" cy="30" r="1.8"/><circle class="pf-eye" cx="64.5" cy="30" r="1.8"/>';
            if (n >= 3) crest = '<path class="pf-trim" d="M46 40 C44 26 50 12 60 6 C70 12 76 26 74 40"/>';
        } else {
            head = '<path class="pf pf-head" d="M47 36 C47 18 53 10 60 10 C67 10 73 18 73 36 L72 46 L66 50 L54 50 L48 46 Z"/><path class="pf-slit" d="M50 30 L70 30 L70 35 L50 35 Z"/><path class="pf-line" d="M60 10 L60 30"/>';
            if (n >= 3) crest = '<path class="pf pf-plume" d="M60 10 C56 -2 66 -6 76 2 C69 3 64 6 62 12 Z"/>';
        }
        var crown = n >= 6 ? '<path class="pf-crown" d="M48 16 L50 5 L55 12 L60 3 L65 12 L70 5 L72 16 Z"/>' : '';
        var amulet = '<path class="pf-chain" d="M50 60 C54 76 66 76 70 60"/><path class="pf pf-amulet" d="M60 72 L65 79 L60 88 L55 79 Z"/>';
        var weapon, shield, rings = '<circle class="pf-ring pf-ring1" cx="101" cy="157" r="3.4"/><circle class="pf-ring pf-ring2" cx="19" cy="157" r="3.4"/>';
        if (kind === 'guard') {
            weapon = '<path class="pf pf-weapon" d="M97 150 L100 150 L100 236 L97 236 Z M93 190 L104 190 L106 206 L102 214 L95 214 L91 206 Z"/>';
            shield = '<path class="pf pf-shield" d="M4 110 L38 110 L38 162 C38 184 24 196 21 200 C18 196 4 184 4 162 Z"/><circle class="pf-buckle" cx="21" cy="146" r="6"/><path class="pf-line" d="M21 112 L21 196 M6 140 L36 140"/>';
        } else if (kind === 'ranger') {
            weapon = '<path class="pf pf-weapon" d="M102 110 C122 146 122 196 102 232 L100 230 C116 194 116 148 100 112 Z"/><path class="pf-line" d="M102 111 L101 231"/>';
            shield = '<path class="pf pf-shield" d="M14 112 L36 112 L36 150 L14 150 Z"/><path class="pf-line" d="M18 116 L18 146 M25 116 L25 146 M32 116 L32 146"/>';
        } else {
            weapon = '<path class="pf pf-weapon" d="M96 160 L101 160 L101 238 L98.5 244 L96 238 Z M88 158 L109 158 L109 164 L88 164 Z"/><path class="pf-line" d="M98.5 166 L98.5 234"/>';
            shield = '<path class="pf pf-shield" d="M8 114 L36 114 L36 160 C36 178 22 190 22 190 C22 190 8 178 8 160 Z"/><circle class="pf-buckle" cx="22" cy="146" r="5"/>';
        }
        return { cape: cape, legs: legs, boots: boots, tasset: tasset, torso: torso, arms: arms, pauld: pauld, spike: spike, neck: neck, head: head, crest: crest, crown: crown, amulet: amulet, weapon: weapon, shield: shield, rings: rings };
    }
    function heroFigureDefs(pre) {
        return '<defs><linearGradient id="' + pre + '-steel" x1="0" y1="0" x2="1" y2="1"><stop class="hf-s0" offset="0"/><stop class="hf-s1" offset="0.55"/><stop class="hf-s2" offset="1"/></linearGradient>' +
            '<linearGradient id="' + pre + '-cloth" x1="0" y1="0" x2="0" y2="1"><stop class="hf-c0" offset="0"/><stop class="hf-c1" offset="1"/></linearGradient>' +
            '<radialGradient id="' + pre + '-aura" cx="50%" cy="42%" r="60%"><stop class="hf-a0" offset="0"/><stop class="hf-a1" offset="0.6"/><stop class="hf-a2" offset="1"/></radialGradient></defs>';
    }
    function championSvg(tier, kind) {
        var P = heroFigureParts(kind, tier);
        return '<svg class="champion hf hf-av hf-' + kind + ' hf-' + tier + '" data-hf="' + kind + '-' + tier + '" viewBox="6 -2 108 108" aria-hidden="true">' + heroFigureDefs('hfa') +
            '<circle class="hf-halo" cx="60" cy="52" r="56" fill="url(#hfa-aura)"/>' +
            '<g class="champion-breathe">' + P.cape + P.arms + P.weapon + P.torso + P.pauld + P.spike + P.neck + P.amulet + P.crest + P.head + P.crown + P.shield + '</g></svg>';
    }

    function buildAchievementsHtml(ctx) {
        var forged = Array.isArray(ctx.forged) ? ctx.forged : [];
        var hero = ctx.hero || {};
        var inv = ctx.inventory || { equipped: {} };
        var ranks = Array.isArray(ctx.rankProgression) ? ctx.rankProgression : ['C', 'B', 'A', 'S', 'SS', 'SSS'];
        var escFn = typeof ctx.esc === 'function' ? ctx.esc : function(v) { return String(v == null ? '' : v); };
        var iconFn = typeof ctx.ndIcon === 'function' ? ctx.ndIcon : function() { return ''; };
        var medalFn = typeof ctx.ndMedal === 'function' ? ctx.ndMedal : function() { return ''; };
        var c3State = ctx.c3State || null;
        var c3Model = ctx.c3Model || null;
        var totalCompletions = forged.reduce(function(a, c) { return a + (c.totalCompletions || 0); }, 0);
        var cardsN = forged.length;
        var rankReached = function(minRank) {
            var mi = ranks.indexOf(minRank);
            return forged.some(function(c) { return ranks.indexOf(c.rank) >= mi; });
        };
        var bestStreakN = forged.reduce(function(m, c) { return Math.max(m, c.streak || 0); }, 0);
        var equippedN = Object.values(inv.equipped || {}).filter(function(e) { return e; }).length;
        var fmt = function(n) { return n.toLocaleString('ru-RU'); };
        var all = [
            { art: 'anvil', tone: 'iron', name: 'Первая ковка', desc: 'Выковать первую карточку', cur: Math.min(cardsN, 1), max: 1 },
            { art: 'bookshelf', tone: 'iron', name: 'Коллекционер', desc: 'Карточек в колоде', cur: cardsN, max: 10 },
            { art: 'book-pile', tone: 'steel', name: 'Архивариус', desc: 'Карточек в колоде', cur: cardsN, max: 25 },
            { art: 'bordered-shield', tone: 'steel', name: 'Воин', desc: 'Карточка ранга B', cur: rankReached('B') ? 1 : 0, max: 1 },
            { art: 'crossed-swords', tone: 'arcane', name: 'Мастер', desc: 'Карточка ранга A', cur: rankReached('A') ? 1 : 0, max: 1 },
            { art: 'crown', tone: 'gilded', name: 'Легенда', desc: 'Карточка ранга S', cur: rankReached('S') ? 1 : 0, max: 1 },
            { art: 'boots', tone: 'iron', name: 'Искатель', desc: 'Уровень героя', cur: hero.level || 1, max: 5 },
            { art: 'visored-helm', tone: 'steel', name: 'Страж', desc: 'Уровень героя', cur: hero.level || 1, max: 10 },
            { art: 'imperial-crown', tone: 'arcane', name: 'Архонт', desc: 'Уровень героя', cur: hero.level || 1, max: 15 },
            { art: 'sparkles', tone: 'iron', name: 'Первая тысяча', desc: 'Набрать XP', cur: hero.totalXp || 0, max: 1000 },
            { art: 'cut-diamond', tone: 'steel', name: 'Десять тысяч', desc: 'Набрать XP', cur: hero.totalXp || 0, max: 10000 },
            { art: 'star-medal', tone: 'gilded', name: 'Сто тысяч', desc: 'Набрать XP', cur: hero.totalXp || 0, max: 100000 },
            { art: 'chest-armor', tone: 'steel', name: 'Полный комплект', desc: 'Слотов экипировки', cur: equippedN, max: 9 },
            { art: 'castle', tone: 'arcane', name: 'Полкоролевства', desc: 'Узлов под твоим флагом на карте', cur: (c3State && typeof c3State.own === 'string') ? (c3State.own.split('1').length - 1) : 0, max: 15 },
            { art: 'laurels', tone: 'gilded', name: 'Владыка Королевства', desc: 'Победить все логова пороков на карте', cur: (c3State && c3Model && typeof c3Model.lairsLeft === 'function') ? (5 - c3Model.lairsLeft(c3State)) : 0, max: 5 },
            { art: 'flame', tone: 'iron', name: 'Неделя дисциплины', desc: 'Стрик на карточке', cur: bestStreakN, max: 7 },
            { art: 'fire-ring', tone: 'arcane', name: 'Месяц железа', desc: 'Стрик на карточке', cur: bestStreakN, max: 30 },
            { art: 'trophy-cup', tone: 'steel', name: 'Сотня', desc: 'Выполнений карточек', cur: totalCompletions, max: 100 }
        ];
        var unlocked = all.filter(function(a) { return a.cur >= a.max; }).length;
        var html = '<div class="ach-wrap">';
        var crowns = (ctx.season && ctx.season.crownBonus) || 0;
        html += '<div class="ach-head"><div class="ach-title">' + iconFn('medal') + ' Галерея трофеев</div><div class="ach-count">' + unlocked + '/' + all.length + (crowns > 0 ? ' · 👑 ' + crowns + ' (+2% налогов)' : '') + '</div></div>';
        html += '<div class="ach-overall"><div class="ach-overall-fill" style="width:' + Math.round(unlocked / all.length * 100) + '%;"></div></div>';
        html += '<div class="ach-grid">';
        all.forEach(function(a) {
            var done = a.cur >= a.max;
            var pct = Math.min(100, Math.round(a.cur / a.max * 100));
            html += '<div class="ach-card' + (done ? ' unlocked' : '') + '" title="' + escFn(a.name) + ' — ' + escFn(a.desc) + (a.max > 1 ? ' (' + fmt(Math.min(a.cur, a.max)) + ' / ' + fmt(a.max) + ')' : '') + '">' +
                '<div class="ach-icon">' + medalFn(a.art, done ? a.tone : 'iron') + '</div>' +
                '<div class="ach-name">' + a.name + '</div>' +
                '<div class="ach-desc">' + a.desc + '</div>' +
                (a.max > 1
                    ? '<div class="ach-prog"><div class="ach-prog-fill" style="width:' + pct + '%;"></div></div><div class="ach-prog-text">' + fmt(Math.min(a.cur, a.max)) + ' / ' + fmt(a.max) + '</div>'
                    : '<div class="ach-prog-text">' + (done ? 'получено' : 'не получено') + '</div>') +
                '</div>';
        });
        html += '</div></div>';
        return html;
    }

    function buildCardHeatmapHtml(forged, hero, escFn, nowMs) {
        var cards = Array.isArray(forged) ? forged : [];
        var history = (hero && hero.cardHistory) || {};
        var esc = typeof escFn === 'function' ? escFn : function(v) { return String(v == null ? '' : v); };
        var baseNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
        var days = 28;
        var keys = [], dayNames = [], weekends = [];
        var baseKey = mskDayKey(baseNow);
        var bm = DAY_KEY_RE.exec(baseKey);
        var by = Number(bm[1]), bmo = Number(bm[2]) - 1, bd = Number(bm[3]);
        for (var i = days - 1; i >= 0; i--) {
            var d = new Date(Date.UTC(by, bmo, bd - i));
            var key = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
            var dow = d.getUTCDay();
            keys.push(key);
            dayNames.push(['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][dow]);
            weekends.push(dow === 0 || dow === 6);
        }
        var html = '<div class="hm-card">' +
            '<div class="hm-head">📊 Карточки × Дни (4 недели)</div>' +
            '<div class="hm-wrap"><table class="hm-tbl">';
        html += '<tr><td class="hm-name"></td>';
        keys.forEach(function(k, idx) {
            html += '<td class="hm-day' + (weekends[idx] ? ' is-we' : '') + '">' + dayNames[idx] + '</td>';
        });
        html += '</tr>';
        cards.filter(function(c) { return c && !c.trad; }).forEach(function(card) {
            html += '<tr><td class="hm-name">' + esc(String(card.name || '').substring(0, 12)) + '</td>';
            keys.forEach(function(k) {
                var done = isCardDoneOnDay(card, k, null, history);
                var spk = !done && isCardSparkedOnDay(card, k, history);
                html += '<td class="hm-cell' + (done ? ' is-done' : '') + '">' + (done ? '✓' : (spk ? '⚡' : '')) + '</td>';
            });
            html += '</tr>';
        });
        html += '</table></div></div>';
        return html;
    }

    function buildXpAreaChartHtml(days, maxXp) {
        if (!Array.isArray(days) || !days.length) return '';
        var safeMax = (Number.isFinite(Number(maxXp)) && Number(maxXp) > 0) ? Number(maxXp) : 1;
        var W = 340, H = 170, padB = 22, padT = 18, n = days.length;
        var innerH = H - padB - padT;
        var bw = W / n;
        var grid = '';
        for (var gi = 1; gi <= 3; gi++) {
            var gy = padT + innerH - (innerH * gi / 3);
            grid += '<line class="st-gridline" x1="0" y1="' + gy + '" x2="' + W + '" y2="' + gy + '"/>';
        }
        var bars = days.map(function(d, i) {
            var xpVal = Math.max(0, Number(d && d.xp) || 0);
            var h = Math.max(2, Math.min(innerH, (xpVal / safeMax) * innerH));
            var x = i * bw + bw * 0.18, w = bw * 0.64, y = padT + innerH - h;
            var dayLabel = d && d.date && d.date !== '—' ? String(d.date).slice(8) : '—';
            return '<rect class="st-bar" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3"><title>' + (d && d.date && d.date !== '—' ? d.date : '') + ': ' + xpVal + ' XP</title></rect>' +
            (xpVal > 0 ? '<text class="st-bar-val" x="' + (i * bw + bw / 2) + '" y="' + (y - 4) + '" text-anchor="middle">' + xpVal + '</text>' : '') +
            '<text class="st-bar-label" x="' + (i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + dayLabel + '</text>';
        }).join('');
        return '<svg class="st-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="XP за 7 дней">' +
        '<defs><linearGradient id="stBarGrad" x1="0" y1="1" x2="0" y2="0">' +
        '<stop offset="0" stop-color="#8a6d1f"/><stop offset="1" stop-color="#f4c896"/></linearGradient></defs>' +
        grid + bars + '</svg>';
    }

    function buildStreakHeatmapHtml(xpHistory, getDayKeyFn, nowMs) {
        var list = Array.isArray(xpHistory) ? xpHistory : [];
        var baseNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
        var keyFn = typeof getDayKeyFn === 'function' ? getDayKeyFn : mskDayKey;
        var days = [];
        var todayKey = keyFn(baseNow);
        var validToday = DAY_KEY_RE.test(String(todayKey || ''));
        for (var i = 55; i >= 0; i--) {
            var key = validToday ? shiftDayKeyCal(todayKey, -i) : keyFn(baseNow - i * 86400000);
            var xpDay = list.find(function(h) { return h && h.date === key; });
            var count = xpDay ? xpDay.xp : 0;
            var lvl = count === 0 ? 0 : count < 20 ? 1 : count < 50 ? 2 : count < 100 ? 3 : 4;
            days.push('<div class="hm-cell l' + lvl + '" title="' + key + ': ' + count + ' XP"></div>');
        }
        var html = '<div class="hm-grid">';
        days.forEach(function(d) { html += d; });
        html += '</div>';
        html += '<div class="hm-legend"><span>Меньше</span>';
        [0, 1, 2, 3, 4].forEach(function(l) { html += '<i class="hm-cell l' + l + '"></i>'; });
        html += '<span>Больше</span></div>';
        return html;
    }

    var ND_TZ_KEY = 'neurodeck_tz_cfg';
    function getTzCfg() {
        var def = { mode: 'msk', rolloverHour: 0 };
        try {
            var raw = (typeof localStorage !== 'undefined' && localStorage) ? localStorage.getItem(ND_TZ_KEY) : null;
            if (!raw) return def;
            var o = JSON.parse(raw);
            if (!o || typeof o !== 'object') return def;
            return {
                mode: o.mode === 'local' ? 'local' : 'msk',
                rolloverHour: Math.max(0, Math.min(5, Math.floor(Number(o.rolloverHour) || 0)))
            };
        } catch (e) { return def; }
    }
    function formatUtcOffset(min) {
        var sign = min >= 0 ? '+' : '−';
        var a = Math.abs(min);
        var h = Math.floor(a / 60), m = a % 60;
        return 'UTC' + sign + h + (m ? ':' + String(m).padStart(2, '0') : '');
    }
    function saveTzCfg(cfg) {
        var next = {
            mode: cfg && cfg.mode === 'local' ? 'local' : 'msk',
            rolloverHour: Math.max(0, Math.min(5, Math.floor(Number(cfg && cfg.rolloverHour) || 0)))
        };
        try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(ND_TZ_KEY, JSON.stringify(next)); } catch (e) {}
        return next;
    }
    function renderStarterTzHint(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        var box = d && d.getElementById('starterTzHint');
        if (!box) return;
        var locMin = -new Date().getTimezoneOffset();
        if (locMin === 180) { box.hidden = true; box.innerHTML = ''; return; }
        var cfg = getTzCfg(), isLoc = cfg.mode === 'local';
        box.hidden = false;
        box.innerHTML = '<span>Пояс устройства: <b>' + formatUtcOffset(locMin) + '</b> · сейчас ' + (isLoc ? 'локальный' : 'МСК (UTC+3)') + '</span>' +
            '<button type="button" class="demo-btn" data-action="toggle-starter-tz">' + (isLoc ? 'Вернуть МСК' : 'Включить локальный') + '</button>';
    }
    function renderTzSettings(doc, dayKeyFn) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d) return;
        var cfg = getTzCfg(), locMin = -new Date().getTimezoneOffset();
        var locBtn = d.getElementById('tzModeLocalBtn'), mskBtn = d.getElementById('tzModeMskBtn');
        var sel = d.getElementById('tzRolloverSelect'), note = d.getElementById('tzStatusNote');
        if (locBtn) {
            locBtn.setAttribute('aria-pressed', cfg.mode === 'local' ? 'true' : 'false');
            locBtn.textContent = 'Устройство (' + formatUtcOffset(locMin) + ')';
        }
        if (mskBtn) mskBtn.setAttribute('aria-pressed', cfg.mode === 'msk' ? 'true' : 'false');
        if (sel) sel.value = String(cfg.rolloverHour);
        if (note) {
            var activeTz = cfg.mode === 'local' ? formatUtcOffset(locMin) : 'UTC+3 (МСК)';
            var dk = typeof dayKeyFn === 'function' ? dayKeyFn() : mskDayKey();
            note.textContent = 'Игровые сутки: ' + dk + ' · пояс ' + activeTz + ' · смена суток в ' + String(cfg.rolloverHour).padStart(2, '0') + ':00.';
        }
    }

    function parseDeadlineMs(dateVal, timeVal) {
        var ds = String(dateVal == null ? '' : dateVal).trim();
        var dm = DAY_KEY_RE.exec(ds);
        if (!dm) return null;
        var y = Number(dm[1]), mo = Number(dm[2]), d = Number(dm[3]);
        var tsStr = String(timeVal == null || String(timeVal).trim() === '' ? '19:00' : timeVal).trim();
        var tm = /^(\d{1,2}):(\d{2})$/.exec(tsStr);
        if (!tm) return null;
        var hh = Number(tm[1]), mm = Number(tm[2]);
        if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
        var cal = new Date(Date.UTC(y, mo - 1, d));
        if (cal.getUTCFullYear() !== y || cal.getUTCMonth() !== mo - 1 || cal.getUTCDate() !== d) return null;
        var cfg = getTzCfg();
        if (cfg.mode === 'local') {
            var loc = new Date(y, mo - 1, d, hh, mm, 0, 0);
            if (isNaN(loc.getTime())) return null;
            if (loc.getFullYear() !== y || loc.getMonth() !== mo - 1 || loc.getDate() !== d) return null;
            return loc.getTime();
        }
        var ms = Date.UTC(y, mo - 1, d, hh, mm, 0, 0) - MSK_OFFSET_MS;
        return Number.isFinite(ms) ? ms : null;
    }

    function buildSphereRadarHtml(forged, hero, S, todayKey) {
        if (!S || typeof S.sphereBalance !== 'function' || !forged || !forged.length) return '';
        var history = (hero && hero.cardHistory) || {};
        var keys = Object.keys(history).filter(function(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= todayKey; }).sort().slice(-28);
        if (keys.length < 3) return '';
        var bal = S.sphereBalance(forged, history, keys);
        if (!bal || bal.active === 0) return '';
        var meta = [
            { k: 'body', name: 'Тело', fac: 'Лень', dx: 0, dy: -1, lx: 110, ly: 16, anc: 'middle' },
            { k: 'mind', name: 'Разум', fac: 'Рассеянность', dx: 1, dy: 0, lx: 186, ly: 92, anc: 'start' },
            { k: 'spirit', name: 'Дух', fac: 'Уныние', dx: 0, dy: 1, lx: 110, ly: 168, anc: 'middle' },
            { k: 'ties', name: 'Связи', fac: 'Отчуждение', dx: -1, dy: 0, lx: 34, ly: 92, anc: 'end' }
        ];
        var cx = 110, cy = 88, R = 56;
        var ring = function(f) {
            var r = (R * f).toFixed(1);
            return '<polygon class="radar-grid" points="' + cx + ',' + (cy - r) + ' ' + (cx + Number(r)) + ',' + cy + ' ' + cx + ',' + (cy + Number(r)) + ' ' + (cx - Number(r)) + ',' + cy + '"/>';
        };
        var pts = meta.map(function(m) {
            var v = bal.spheres[m.k].pct;
            var rad = R * Math.max(0.08, (v === null ? 0 : v) / 100);
            return (cx + m.dx * rad).toFixed(1) + ',' + (cy + m.dy * rad).toFixed(1);
        }).join(' ');
        var dots = meta.map(function(m) {
            var v = bal.spheres[m.k].pct;
            var rad = R * Math.max(0.08, (v === null ? 0 : v) / 100);
            return '<circle class="radar-dot" cx="' + (cx + m.dx * rad).toFixed(1) + '" cy="' + (cy + m.dy * rad).toFixed(1) + '" r="3.2"/>';
        }).join('');
        var labels = meta.map(function(m) {
            var v = bal.spheres[m.k].pct;
            return '<text class="radar-lbl" x="' + m.lx + '" y="' + m.ly + '" text-anchor="' + m.anc + '">' + m.name + (v === null ? ' —' : ' ' + v + '%') + '</text>';
        }).join('');
        var note = '';
        if (bal.weakest && bal.spheres[bal.weakest].pct < 75) {
            var wm = meta.filter(function(x) { return x.k === bal.weakest; })[0];
            note = '<div class="radar-note is-warn">⚑ Проседает сфера <b>«' + wm.name + '»</b> (' + bal.spheres[wm.k].pct + '% за ' + keys.length + ' дн.) — именно «' + wm.fac + '» чаще копит тени в Королевстве</div>';
        } else if (bal.strongest) {
            var sm = meta.filter(function(x) { return x.k === bal.strongest; })[0];
            note = '<div class="radar-note is-ok">✦ Ровный баланс сфер · лидер «' + sm.name + '» (' + bal.spheres[sm.k].pct + '%) держит рубежи Королевства</div>';
        }
        return '<div class="radar-card" role="region" aria-label="Баланс 4 сфер жизни">' +
            '<div class="radar-head">🧭 Баланс 4 сфер (' + keys.length + ' дн.)</div>' +
            '<div class="radar-wrap"><svg class="radar-svg" viewBox="0 0 220 176" aria-hidden="true">' +
            ring(1) + ring(0.66) + ring(0.33) +
            '<line class="radar-axis" x1="110" y1="32" x2="110" y2="144"/>' +
            '<line class="radar-axis" x1="54" y1="88" x2="166" y2="88"/>' +
            '<polygon class="radar-poly" points="' + pts + '"/>' + dots + labels +
            '</svg></div>' + note + '</div>';
    }

    function comboHintText(c, STATS) {
        if (c.need === 3) return 'Три разных пути за день';
        if (c.any) return STATS[c.need[0]].icon + ' ' + STATS[c.need[0]].name + ' + любой стат за день';
        return c.need.map(function(s) { return STATS[s].icon; }).join('+') + ' за один день';
    }

    function buildGrimoireHtml(hero, combos, STATS) {
        var found = (hero && hero.combosFound) || [];
        var html = '<div class="grimoire-head" data-action="grimoire-toggle">📖 Гримуар связей <span class="grimoire-count">' + found.length + '/' + combos.length + '</span><span class="grimoire-hint">комбо статов за один день</span></div><div class="grimoire-grid">';
        combos.forEach(function(c) {
            if (found.indexOf(c.id) !== -1) {
                html += '<div class="grimoire-cell found" title="' + c.desc + '"><div class="grimoire-icon">' + c.icon + '</div><div class="grimoire-name">' + c.name + '</div><div class="grimoire-desc">' + c.desc + '</div></div>';
            } else {
                html += '<div class="grimoire-cell" title="Не открыто"><div class="grimoire-icon">❓</div><div class="grimoire-name">???</div><div class="grimoire-desc">' + comboHintText(c, STATS) + '</div></div>';
            }
        });
        return html + '</div>';
    }

    function renderTraditionsDom(forged, STATS, esc, grid) {
        grid = grid || (typeof document !== 'undefined' && document.getElementById('cardGrid'));
        if (!grid) return;
        var old = grid.querySelector('.traditions-section');
        if (old) old.remove();
        var trads = (forged || []).filter(function(c) { return !!(c && c.trad); });
        if (!trads.length) return;
        var sec = document.createElement('div');
        sec.className = 'traditions-section';
        var html = '<div class="traditions-head">🏛 Традиции Королевства (' + trads.length + ')</div>';
        trads.forEach(function(c) {
            var st = STATS[c.stat] || { icon: '🏛', name: c.stat };
            var cue = c.cue ? ' <span class="card-cue">⚓ ' + esc(c.cue) + '</span>' : '';
            html += '<div class="trad-item" data-id="' + c.id + '"><span class="trad-name">' + st.icon + ' ' + esc(c.name) + cue + '</span><span class="trad-badge">+10 🛡</span></div>';
        });
        sec.innerHTML = html;
        grid.appendChild(sec);
    }

    function renderGoalsDom(ctx) {
        if (typeof document === 'undefined') return;
        var list = document.getElementById('goalsList');
        if (!list) return;
        var GOALS = ctx.GOALS, currentGoalFilter = ctx.currentGoalFilter, GOAL_REWARDS = ctx.GOAL_REWARDS, STATS = ctx.STATS, esc = ctx.esc;
        GOALS.forEach(function(g) {
            if (typeof g.deadline === 'string' && g.deadline) {
                var dl = g.deadline.indexOf('T') !== -1 ? Date.parse(g.deadline) : Date.parse(g.deadline + 'T23:59:59+03:00');
                g.deadline = Number.isFinite(dl) ? dl : null;
            }
        });
        list.innerHTML = '';
        var filtered = currentGoalFilter !== 'all' ? GOALS.filter(function(g) { return g.type === currentGoalFilter; }) : GOALS;
        if (filtered.length === 0) {
            list.innerHTML = '<div class="goals-empty">' + (currentGoalFilter === 'all' ? 'У тебя пока нет целей.<br>Создай первую — путь из Камеры начинается с решения.' : 'Нет целей этого типа.') + '</div>';
            ctx.updateHeroSummary();
            return;
        }
        filtered.forEach(function(goal) {
            var rewards = GOAL_REWARDS[goal.type] || GOAL_REWARDS.short;
            var st = STATS[goal.stat] || STATS.str;
            if (!goal.steps || goal.steps.length === 0) {
                goal.steps = [];
                for (var si = 0; si < goal.totalSteps; si++) goal.steps.push({ text: 'Шаг ' + (si + 1), done: si < goal.currentStep });
            }
            var progressPct = (goal.currentStep / goal.totalSteps) * 100;
            var countdownHtml = '';
            if (goal.deadline && !goal.completed && !goal.failed) {
                var remaining = goal.deadline - Date.now();
                if (remaining > 0) {
                    var d = Math.floor(remaining / 86400000), h = Math.floor((remaining % 86400000) / 3600000), m = Math.floor((remaining % 3600000) / 60000);
                    countdownHtml = '<span class="goal-countdown ' + (remaining < 3600000 ? 'critical' : remaining < 86400000 ? 'warning' : 'safe') + '">⏱ ' + (d > 0 ? d + 'д ' + h + 'ч' : h > 0 ? h + 'ч ' + m + 'м' : m + 'м') + '</span>';
                } else {
                    countdownHtml = '<span class="goal-countdown critical">⏱ ПРОСРОЧЕНО</span>';
                }
            }
            var deadlineStr = goal.deadline ? new Date(goal.deadline).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
            var stepsHtml = '<div class="goal-steps">' + goal.steps.map(function(step, idx) {
                var act = (!goal.completed && !goal.failed) ? ' data-action="toggle-goal-step" data-id="' + goal.id + '" data-step="' + idx + '"' : '';
                return '<div class="' + (step.done ? 'goal-step done' : 'goal-step') + '"' + act + '><span class="goal-step-check">' + (step.done ? '✓' : '○') + '</span><span class="goal-step-text">' + esc(step.text) + '</span></div>';
            }).join('') + '</div>';
            var el = document.createElement('div');
            el.className = 'goal-card ' + goal.type + ' ' + (goal.completed ? 'completed' : goal.failed ? 'failed' : '');
            el.innerHTML = '<div class="goal-head"><div class="goal-name">' + esc(goal.name) + '</div><div class="goal-type-badge">' + rewards.label + '</div></div>' +
                (goal.desc ? '<div class="goal-desc-txt">' + esc(goal.desc) + '</div>' : '') +
                '<div class="goal-meta">' + (deadlineStr ? '<span>📅 <b>' + deadlineStr + '</b></span>' : '') + countdownHtml +
                '<span>✨ <b>+' + goal.xp + ' XP</b></span><span class="txt-gold">💰 <b>+' + (goal.gold || 0) + '</b></span>' +
                '<span style="color:' + st.color + '">' + st.icon + ' <b>+' + goal.statBonus + ' пул</b></span></div>' + stepsHtml +
                '<div class="goal-progress-wrap"><div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + progressPct + '%"></div></div><div class="goal-progress-label"><b>' + goal.currentStep + '</b>/' + goal.totalSteps + '</div></div>' +
                '<div class="goal-actions">' + (!goal.completed && !goal.failed ? '<button class="goal-btn delete" data-action="delete-goal" data-id="' + goal.id + '">✕</button>' : '<button class="goal-btn goal-btn-done" disabled>' + (goal.failed ? '💀 Провалена' : '✓ Выполнено') + '</button>') + '</div>';
            list.appendChild(el);
        });
        ctx.updateHeroSummary();
    }

    return {
        SPARK_WEEK_LIMIT: SPARK_WEEK_LIMIT,
        SLOT_LABELS: SLOT_LABELS,
        mskDayKey: mskDayKey,
        mskClockDate: mskClockDate,
        mskClockDayKey: mskClockDayKey,
        parseDeadlineMs: parseDeadlineMs,
        getTzCfg: getTzCfg,
        saveTzCfg: saveTzCfg,
        formatUtcOffset: formatUtcOffset,
        renderStarterTzHint: renderStarterTzHint,
        renderTzSettings: renderTzSettings,
        getTimeSlot: getTimeSlot,
        cardTimeSlot: cardTimeSlot,
        isCardSparkedOnDay: isCardSparkedOnDay,
        isCardDoneOnDay: isCardDoneOnDay,
        canSpark: canSpark,
        recordSpark: recordSpark,
        wouldCreateChainCycle: wouldCreateChainCycle,
        sortCardsForNow: sortCardsForNow,
        nextStackedCard: nextStackedCard,
        buildPatternMatrix: buildPatternMatrix,
        buildChainStats: buildChainStats,
        buildInsightsHtml: buildInsightsHtml,
        buildDayRitualHtml: buildDayRitualHtml,
        buildTaskNlpPreviewHtml: buildTaskNlpPreviewHtml,
        heroFigureParts: heroFigureParts,
        heroFigureDefs: heroFigureDefs,
        championSvg: championSvg,
        buildAchievementsHtml: buildAchievementsHtml,
        buildCardHeatmapHtml: buildCardHeatmapHtml,
        buildXpAreaChartHtml: buildXpAreaChartHtml,
        buildStreakHeatmapHtml: buildStreakHeatmapHtml,
        buildSphereRadarHtml: buildSphereRadarHtml,
        comboHintText: comboHintText,
        buildGrimoireHtml: buildGrimoireHtml,
        renderTraditionsDom: renderTraditionsDom,
        renderGoalsDom: renderGoalsDom,
        formatDayDigestText: formatDayDigestText,
        resolveHotkey: resolveHotkey,
        parseVoiceTask: parseVoiceTask,
        buildDayRitual: buildDayRitual
    };
});
