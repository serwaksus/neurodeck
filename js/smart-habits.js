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

    function mskDate(nowMs) {
        return new Date((Number(nowMs) || Date.now()) + MSK_OFFSET_MS);
    }

    function mskDayKey(nowMs) {
        var d = mskDate(nowMs);
        return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }

    function getTimeSlot(nowMs) {
        var h = mskDate(nowMs).getUTCHours();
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

    function sortCardsForNow(cards, slot, dayKey, getDayKeyFn) {
        var list = Array.isArray(cards) ? cards.slice() : [];
        var curSlot = slot || getTimeSlot();
        var score = function(c) {
            if (!c) return 99;
            var done = Boolean(c.lastCompletedAt && typeof getDayKeyFn === 'function' && getDayKeyFn(c.lastCompletedAt) === dayKey);
            if (done) return 50;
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

    function nextStackedCard(cards, completedCard, dayKey, getDayKeyFn) {
        if (!Array.isArray(cards) || !completedCard) return null;
        var slot = cardTimeSlot(completedCard);
        var pending = cards.filter(function(c) {
            if (!c || c.trad || c.id === completedCard.id) return false;
            var done = Boolean(c.lastCompletedAt && typeof getDayKeyFn === 'function' && getDayKeyFn(c.lastCompletedAt) === dayKey);
            return !done;
        });
        if (!pending.length) return null;
        // Prefer another unfinished card in the same time-of-day slot, then any-time
        var sameSlot = pending.find(function(c) { return cardTimeSlot(c) === slot && slot !== 'any'; });
        return sameSlot || pending[0];
    }

    function buildPatternMatrix(cards, hero, nowMs) {
        var now = Number(nowMs) || Date.now();
        var hist = (hero && hero.cardHistory && typeof hero.cardHistory === 'object') ? hero.cardHistory : {};
        var cardById = Object.create(null);
        (Array.isArray(cards) ? cards : []).forEach(function(c) { if (c && c.id != null) cardById[String(c.id)] = c; });

        var cutoff = now - 30 * 86400000;
        var dowDone = [0, 0, 0, 0, 0, 0, 0];
        var dowTotal = [0, 0, 0, 0, 0, 0, 0];
        var slotDone = { morning: 0, day: 0, evening: 0 };
        var slotTotal = { morning: 0, day: 0, evening: 0 };
        var activeDays = Object.create(null);
        var totalDone = 0, totalSpark = 0, totalEntries = 0;

        Object.keys(hist).forEach(function(cid) {
            var days = hist[cid];
            if (!days || typeof days !== 'object') return;
            var card = cardById[cid];
            var slot = cardTimeSlot(card);
            Object.keys(days).forEach(function(dk) {
                var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dk);
                if (!m) return;
                var ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
                if (ts < cutoff - 86400000 || ts > now + 86400000) return;
                var dow = new Date(ts).getUTCDay();
                var st = days[dk];
                var isDone = st === 'done' || st === 'spark' || st === true || st === 1;
                var isSpark = st === 'spark';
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
            });
        });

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
        var parts = [];
        var daysTracked = Object.keys(activeDays).length;
        if (daysTracked > 0) parts.push('30д: ' + daysTracked + ' дн.');
        if (weakestDow) parts.push('слабый день ' + weakestDow.dow + ' (' + weakestDow.pct + '%)');
        if (weakestSlot) parts.push('слабое окно ' + weakestSlot.label.toLowerCase() + ' (' + weakestSlot.pct + '%)');
        if (totalSpark > 0) parts.push('Искр ' + sparkRate + '%');

        return {
            daysTracked: daysTracked,
            totalEntries: totalEntries,
            byDow: byDow,
            weakestDow: weakestDow,
            bySlot: bySlot,
            weakestSlot: weakestSlot,
            sparkRate: sparkRate,
            summary: parts.join(' · ').slice(0, 140)
        };
    }

    function parseVoiceTask(transcript, nowMs) {
        var raw = String(transcript || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!raw) return null;
        var now = Number(nowMs) || Date.now();
        var lower = raw.toLowerCase();

        // 1. Tier detection
        var tier = 'normal';
        if (/(?:^|\s)(срочн|горит|дедлайн|обязательно|критичн|важн)/i.test(lower)) tier = 'urgent';
        else if (/(?:^|\s)(мелоч|быстро|лёгк|легк|простеньк)/i.test(lower)) tier = 'light';

        // 2. Sphere detection (body / mind / spirit / ties)
        var sphere = '';
        if (/(спорт|зал|бег|врач|доктор|сон|трениров|аптек|зуб|фитнес|зарядк|здоров)/i.test(lower)) sphere = 'body';
        else if (/(отчёт|отчет|код|книг|учёб|учеб|работ|проект|презентац|таблиц|письм|документ|релиз|тест|экзамен)/i.test(lower)) sphere = 'mind';
        else if (/(медитац|отдых|дневник|тишин|фокус|прогулк|йог|дыхан|осознан)/i.test(lower)) sphere = 'spirit';
        else if (/(звонок|позвон|подарок|встреч|семь|мам|пап|жен|муж|друг|коллег|созвон|родител|поздрав)/i.test(lower)) sphere = 'ties';

        // 3. Deadline extraction in MSK
        var baseMsk = mskDate(now);
        var addDays = null;
        var timeH = 21, timeM = 0;

        var timeMatch = /(?:до|в|к)\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*(?:час|ч\b))?/i.exec(lower);
        if (timeMatch) {
            var hh = parseInt(timeMatch[1], 10);
            var mm = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
            if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
                timeH = hh;
                timeM = mm;
            }
        }

        if (/(?:^|[\s,.:;!?])послезавтра(?=$|[\s,.:;!?])/i.test(lower)) addDays = 2;
        else if (/(?:^|[\s,.:;!?])завтра(?=$|[\s,.:;!?])/i.test(lower)) addDays = 1;
        else if (/(?:^|[\s,.:;!?])сегодня(?=$|[\s,.:;!?])/i.test(lower)) addDays = 0;
        else {
            var inDays = /через\s+(\d{1,2})\s*(?:дн|ден|дня|суток)/i.exec(lower);
            if (inDays) {
                addDays = Math.min(30, Math.max(1, parseInt(inDays[1], 10)));
            } else {
                var dowMap = [
                    { re: /(?:в|во|до|к)\s+понедельник/i, dow: 1 },
                    { re: /(?:в|во|до|к)\s+вторник/i, dow: 2 },
                    { re: /(?:в|во|до|к)\s+среду/i, dow: 3 },
                    { re: /(?:в|во|до|к)\s+четверг/i, dow: 4 },
                    { re: /(?:в|во|до|к)\s+пятницу/i, dow: 5 },
                    { re: /(?:в|во|до|к)\s+субботу/i, dow: 6 },
                    { re: /(?:в|во|до|к)\s+воскресень/i, dow: 0 }
                ];
                for (var di = 0; di < dowMap.length; di++) {
                    if (dowMap[di].re.test(lower)) {
                        var diff = (dowMap[di].dow - baseMsk.getUTCDay() + 7) % 7;
                        addDays = diff === 0 ? 7 : diff;
                        break;
                    }
                }
            }
        }

        var deadlineTs = null;
        if (addDays !== null || timeMatch) {
            var target = new Date(Date.UTC(baseMsk.getUTCFullYear(), baseMsk.getUTCMonth(), baseMsk.getUTCDate() + (addDays || 0), timeH, timeM, 0) - MSK_OFFSET_MS);
            if (addDays === null && target.getTime() <= now) {
                target = new Date(target.getTime() + 86400000);
            }
            deadlineTs = target.getTime();
        }

        // 4. Clean title (strip boilerplate prefixes & date/urgency tokens)
        var title = raw
            .replace(/^(?:добавь|создай|запиши|поставь|напомни(?:\s+мне)?)\s+(?:задачу\s+)?/i, '')
            .replace(/^(?:срочно|важно|нужно|надо)\s+/i, '')
            .replace(/(?:^|[\s,.:;!?])(?:послезавтра|завтра|сегодня)(?=$|[\s,.:;!?])/gi, ' ')
            .replace(/через\s+\d{1,2}\s*(?:дн[яей]*|день|суток)/gi, ' ')
            .replace(/(?:в|во|до|к)\s+(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)/gi, ' ')
            .replace(/(?:до|в|к)\s+\d{1,2}(?:[:.]\d{2})?(?:\s*(?:часов|часа|час|ч(?=$|[\s,.:;!?])))?/gi, ' ')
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
            deadlineDay: deadlineTs ? mskDayKey(deadlineTs) : ''
        };
    }

    function buildDayRitual(cards, hero, c3State, dayKey, getDayKeyFn, nowMs) {
        var now = Number(nowMs) || Date.now();
        var slot = getTimeSlot(now);
        var active = (Array.isArray(cards) ? cards : []).filter(function(c) { return c && !c.trad; });
        var hist = (hero && hero.cardHistory) || {};
        var doneCount = 0, sparkCount = 0;
        var pending = [];
        active.forEach(function(c) {
            var isDone = Boolean(c.lastCompletedAt && typeof getDayKeyFn === 'function' && getDayKeyFn(c.lastCompletedAt) === dayKey);
            if (isDone) {
                doneCount++;
                if (hist[String(c.id)] && hist[String(c.id)][dayKey] === 'spark') sparkCount++;
            } else {
                pending.push(c);
            }
        });
        var sortedPending = sortCardsForNow(pending, slot, dayKey, getDayKeyFn);
        var mode = (slot === 'morning' && doneCount === 0) ? 'morning' : 'evening';
        var patterns = buildPatternMatrix(active, hero, now);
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
            apTotal: apTotal,
            streak: Number(hero && hero.dayStreak) || 0,
            patterns: patterns,
            headline: headline
        };
    }

    return {
        SPARK_WEEK_LIMIT: SPARK_WEEK_LIMIT,
        SLOT_LABELS: SLOT_LABELS,
        getTimeSlot: getTimeSlot,
        cardTimeSlot: cardTimeSlot,
        canSpark: canSpark,
        recordSpark: recordSpark,
        sortCardsForNow: sortCardsForNow,
        nextStackedCard: nextStackedCard,
        buildPatternMatrix: buildPatternMatrix,
        parseVoiceTask: parseVoiceTask,
        buildDayRitual: buildDayRitual
    };
});
