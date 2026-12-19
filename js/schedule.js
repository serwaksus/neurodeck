/* NeuroDeck — гибкое расписание привычек (Ф2):
   Чистый UMD-модуль без DOM и побочных эффектов:
   - daily (по умолчанию, в сейве опускается)
   - days: { type: 'days', days: [1..7] } (ISO: 1=Пн .. 7=Вс)
   - weekly: { type: 'weekly', target: 1..6 } (раз в неделю Пн–Вс, MSK) */
(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.NeuroDeckSchedule = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    var MSK_MS = 3 * 3600000;
    var DAY_MS = 86400000;
    var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
    var DAY_LABELS = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

    function dayToUtcMs(dayKey) {
        if (typeof dayKey !== 'string' || !DAY_RE.test(dayKey)) return NaN;
        var p = dayKey.split('-');
        return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    }

    function utcMsToDay(ms) {
        var d = new Date(ms);
        return d.getUTCFullYear() + '-' +
            String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
            String(d.getUTCDate()).padStart(2, '0');
    }

    function mskDayFromTs(ts) {
        var n = Number(ts);
        if (!Number.isFinite(n)) return null;
        var offMs = MSK_MS;
        try {
            var raw = (typeof localStorage !== 'undefined' && localStorage) ? localStorage.getItem('neurodeck_tz_cfg') : null;
            if (raw) {
                var cfg = JSON.parse(raw);
                if (cfg && typeof cfg === 'object') {
                    var rh = Math.max(0, Math.min(5, Math.floor(Number(cfg.rolloverHour) || 0)));
                    var tzMin = cfg.mode === 'local' ? (-new Date(n).getTimezoneOffset()) : 180;
                    offMs = (tzMin * 60 - rh * 3600) * 1000;
                }
            }
        } catch (e) {}
        return utcMsToDay(n + offMs);
    }

    function shiftDayKey(dayKey, delta) {
        var ms = dayToUtcMs(dayKey);
        if (!Number.isFinite(ms)) return dayKey;
        return utcMsToDay(ms + (delta || 0) * DAY_MS);
    }

    function diffDays(a, b) {
        var ma = dayToUtcMs(a), mb = dayToUtcMs(b);
        if (!Number.isFinite(ma) || !Number.isFinite(mb)) return 0;
        return Math.round((mb - ma) / DAY_MS);
    }

    function isoWeekday(dayKey) {
        var ms = dayToUtcMs(dayKey);
        if (!Number.isFinite(ms)) return 1;
        return new Date(ms).getUTCDay() || 7;
    }

    function mondayOf(dayKey) {
        return shiftDayKey(dayKey, -(isoWeekday(dayKey) - 1));
    }

    function sundayOf(dayKey) {
        return shiftDayKey(mondayOf(dayKey), 6);
    }

    // Возвращает null для daily (ленивое хранение в сейве) или нормализованный объект days/weekly
    function sanitize(raw) {
        if (!raw || typeof raw !== 'object') return null;
        if (raw.type === 'days') {
            var arr = Array.isArray(raw.days) ? raw.days : [];
            var seen = Object.create(null);
            var out = [];
            for (var i = 0; i < arr.length; i++) {
                var rv = arr[i];
                if (rv === null || rv === undefined || typeof rv === 'boolean' || (typeof rv === 'string' && !rv.trim())) continue;
                var n = Math.round(Number(rv));
                if (n >= 1 && n <= 7 && !seen[n]) { seen[n] = true; out.push(n); }
            }
            out.sort(function(a, b) { return a - b; });
            if (out.length === 0 || out.length === 7) return null;
            return { type: 'days', days: out };
        }
        if (raw.type === 'weekly') {
            var rt = raw.target;
            if (rt === null || rt === undefined || typeof rt === 'boolean' || (typeof rt === 'string' && !rt.trim())) return null;
            var t = Math.round(Number(rt));
            if (!Number.isFinite(t)) return null;
            if (t >= 7) return null;
            return { type: 'weekly', target: Math.max(1, Math.min(6, t)) };
        }
        return null;
    }

    function normalize(card) {
        var s = sanitize(card && card.schedule);
        return s || { type: 'daily' };
    }

    function isDaily(card) {
        return normalize(card).type === 'daily';
    }

    function isHistDone(v) {
        return v === true || v === 1 || v === 'done';
    }

    function isDoneOnDay(card, dayKey, cardHistory) {
        if (!card || !dayKey) return false;
        if (cardHistory && typeof cardHistory === 'object' && cardHistory[dayKey] && typeof cardHistory[dayKey] === 'object' && Object.prototype.hasOwnProperty.call(cardHistory[dayKey], card.id)) {
            return isHistDone(cardHistory[dayKey][card.id]);
        }
        if (card.lastCompletedAt && mskDayFromTs(card.lastCompletedAt) === dayKey) {
            if (cardHistory && typeof cardHistory === 'object') {
                var next = shiftDayKey(dayKey, 1);
                if (cardHistory[next] && isHistDone(cardHistory[next][card.id])) return false;
                var prev = shiftDayKey(dayKey, -1);
                if (cardHistory[prev] && isHistDone(cardHistory[prev][card.id]) && card.wkKey === mondayOf(dayKey) && Array.isArray(card.wkDays) && card.wkDays.indexOf(isoWeekday(dayKey)) === -1) return false;
            }
            return true;
        }
        return false;
    }

    // Уникальные ISO-дни недели (1..7), в которые карточка выполнялась в неделе dayKey (Пн–Вс)
    function weekDoneDays(card, dayKey, cardHistory, excludeDayKey) {
        if (!card || !DAY_RE.test(String(dayKey || ''))) return [];
        var mon = mondayOf(dayKey);
        var sun = sundayOf(dayKey);
        var seen = Object.create(null);
        var out = [];
        var addWd = function(wd) {
            if (wd < 1 || wd > 7 || seen[wd]) return;
            if (excludeDayKey && shiftDayKey(mon, wd - 1) === excludeDayKey) return;
            seen[wd] = true;
            out.push(wd);
        };
        var hasWk = false, hasHist = false;
        if (card.wkKey === mon && Array.isArray(card.wkDays)) {
            for (var i = 0; i < card.wkDays.length; i++) { addWd(Math.round(Number(card.wkDays[i]))); hasWk = true; }
        }
        if (cardHistory && typeof cardHistory === 'object') {
            for (var d = 0; d < 7; d++) {
                var dk = shiftDayKey(mon, d);
                if (cardHistory[dk] && isHistDone(cardHistory[dk][card.id])) {
                    hasHist = true;
                    if (dk !== excludeDayKey) addWd(d + 1);
                }
            }
        }
        if (card.lastCompletedAt && !hasWk && !hasHist) {
            var lk = mskDayFromTs(card.lastCompletedAt);
            if (lk && lk >= mon && lk <= sun && lk !== excludeDayKey) addWd(isoWeekday(lk));
        }
        out.sort(function(a, b) { return a - b; });
        return out;
    }

    function weekDoneCount(card, dayKey, cardHistory, excludeDayKey) {
        return weekDoneDays(card, dayKey, cardHistory, excludeDayKey).length;
    }

    // В неполную первую неделю (старт в Сб/Вс) цель не превышает число оставшихся дней до Вс
    function effectiveWeeklyTarget(card, dayKey) {
        var s = normalize(card);
        if (s.type !== 'weekly') return 0;
        if (card && card.firstCompletedAt && DAY_RE.test(String(dayKey || ''))) {
            var firstKey = mskDayFromTs(card.firstCompletedAt);
            if (firstKey && mondayOf(firstKey) === mondayOf(dayKey)) {
                var avail = 8 - isoWeekday(firstKey);
                return Math.max(1, Math.min(s.target, avail));
            }
        }
        return s.target;
    }

    function hasHonestSkipInWeek(card, dayKey) {
        if (!card || !card.lastFailDay || !DAY_RE.test(card.lastFailDay)) return false;
        var mon = mondayOf(dayKey);
        var sun = sundayOf(dayKey);
        return card.lastFailDay >= mon && card.lastFailDay <= sun;
    }

    // Входит ли карточка в активный план на todayKey (верхняя группа колоды, знаменатель «Сегодня»)
    function isPlannedToday(card, todayKey, cardHistory) {
        if (!card || card.trad) return false;
        var s = normalize(card);
        if (s.type === 'daily') return true;
        if (s.type === 'days') return s.days.indexOf(isoWeekday(todayKey)) !== -1;
        var beforeToday = weekDoneCount(card, todayKey, cardHistory, todayKey);
        return beforeToday < effectiveWeeklyTarget(card, todayKey);
    }

    // Обязательна ли карточка именно сегодня (невыполнение сломает расписание / недельный план)
    function isUrgentToday(card, todayKey, cardHistory) {
        if (!card || card.trad || isDoneOnDay(card, todayKey, cardHistory)) return false;
        var s = normalize(card);
        if (s.type === 'daily') return true;
        if (s.type === 'days') return s.days.indexOf(isoWeekday(todayKey)) !== -1;
        if (hasHonestSkipInWeek(card, todayKey)) return false;
        var done = weekDoneCount(card, todayKey, cardHistory);
        var rem = effectiveWeeklyTarget(card, todayKey) - done;
        var daysLeftIncl = 8 - isoWeekday(todayKey);
        return rem > 0 && rem >= daysLeftIncl;
    }

    // Показывать ли кнопку честного пропуска ✕ сегодня
    function isSkippableToday(card, todayKey, cardHistory) {
        return isUrgentToday(card, todayKey, cardHistory);
    }

    // Одна дата защищает серию один раз. Полное дело после Искры расходует
    // заряд, но не закрывает ещё один день недельной нормы.
    function hasSpark(card, day, cardHistory) {
        if (!card || !day) return false;
        var sp = card.spk;
        if (sp && sp.w === mondayOf(day) && (sp.d === day || (sp.n === 2 && sp.p === day))) return true;
        return Boolean(cardHistory && cardHistory[day] && typeof cardHistory[day] === 'object' && cardHistory[day][card.id] === 'spark');
    }
    function protectedWeekCount(card, day, history) {
        var done = weekDoneDays(card, day, history), sp = card.spk;
        var mon = mondayOf(day);
        var dates = Array.isArray(card.guardDays) ? card.guardDays.slice() : [];
        if (sp && sp.w === mon) dates.push(sp.d, sp.n === 2 && sp.p);
        if (history && typeof history === 'object') {
            for (var sd = 0; sd < 7; sd++) {
                var sk = shiftDayKey(mon, sd);
                if (history[sk] && typeof history[sk] === 'object' && history[sk][card.id] === 'spark') dates.push(sk);
            }
        }
        dates.forEach(function(k) {
            if (k && mondayOf(k) === mon && done.indexOf(isoWeekday(k)) < 0) done.push(isoWeekday(k));
        });
        return done.length;
    }

    // Молчаливый пропуск при закрытии суток dayKey (opts.closedSunday — закрывшееся Вс при возврате после разрыва)
    function isSilentMissOnDay(card, dayKey, cardHistory, opts) {
        if (!card || card.trad || !card.firstCompletedAt || !DAY_RE.test(String(dayKey || ''))) return false;
        var firstKey = mskDayFromTs(card.firstCompletedAt);
        var s = normalize(card);
        if (s.type === 'daily') {
            if (firstKey && firstKey > dayKey) return false;
            if (card.lastFailDay === dayKey) return false;
            if (hasSpark(card, dayKey, cardHistory)) return false;
            if (Array.isArray(card.guardDays) && card.guardDays.indexOf(dayKey) !== -1) return false;
            if (isDoneOnDay(card, dayKey, cardHistory)) return false;
            return true;
        }
        if (s.type === 'days') {
            if (firstKey && firstKey > dayKey) return false;
            if (s.days.indexOf(isoWeekday(dayKey)) === -1) return false;
            if (card.lastFailDay === dayKey) return false;
            if (hasSpark(card, dayKey, cardHistory)) return false;
            if (Array.isArray(card.guardDays) && card.guardDays.indexOf(dayKey) !== -1) return false;
            if (isDoneOnDay(card, dayKey, cardHistory)) return false;
            return true;
        }
        // weekly: пропуск только по закрытию воскресенья (либо yesterdayKey = Вс, либо closedSunday при пропуске Пн)
        var sunKey = (opts && opts.closedSunday && DAY_RE.test(opts.closedSunday))
            ? opts.closedSunday
            : (isoWeekday(dayKey) === 7 ? dayKey : null);
        if (!sunKey) return false;
        if (firstKey && firstKey > sunKey) return false;
        if (hasHonestSkipInWeek(card, sunKey)) return false;
        return protectedWeekCount(card, sunKey, cardHistory) < effectiveWeeklyTarget(card, sunKey);
    }

    function latestDoneOnOrBefore(card, todayKey, cardHistory) {
        var best = card.lastCompletedAt ? mskDayFromTs(card.lastCompletedAt) : null;
        if (cardHistory && typeof cardHistory === 'object') {
            var id = card.id;
            var keys = Object.keys(cardHistory);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                if (!DAY_RE.test(k) || k > todayKey) continue;
                if (best && k <= best) continue;
                var day = cardHistory[k];
                if (day && typeof day === 'object' && isHistDone(day[id])) best = k;
            }
        }
        return best;
    }

    // Нужно ли обнулить стрик карточки при наступлении todayKey
    function shouldBreakStreak(card, todayKey, cardHistory) {
        if (!card || card.trad || !(card.streak > 0)) return false;
        var lastKey = latestDoneOnOrBefore(card, todayKey, cardHistory);
        if (!lastKey) return true;
        if (lastKey >= todayKey) return false;
        var spkDay = (card.spk && DAY_RE.test(card.spk.d || '')) ? card.spk.d : null;
        var effLast = (spkDay && hasSpark(card, spkDay, cardHistory) && spkDay > lastKey && spkDay < todayKey) ? spkDay : lastKey;
        var s = normalize(card);
        if (s.type !== 'weekly') {
            // Отсутствие до Искры тоже важно. Не переносим последнюю дату
            // выполнения через пропущенный обязательный день.
            var gap = diffDays(lastKey, todayKey);
            if (gap > 21) return true;
            for (var i = 1; i < gap; i++) {
                var dk = shiftDayKey(lastKey, i);
                if (s.type === 'days' && s.days.indexOf(isoWeekday(dk)) < 0) continue;
                if (!isDoneOnDay(card, dk, cardHistory) && !hasSpark(card, dk, cardHistory) && !(Array.isArray(card.guardDays) && card.guardDays.indexOf(dk) !== -1)) return true;
            }
            return false;
        }
        // weekly: сгорает только если предыдущая завершённая неделя не набрала цель (или пропущена целиком)
        var thisMon = mondayOf(todayKey);
        if (effLast >= thisMon) return false;
        var prevMon = shiftDayKey(thisMon, -7);
        var prevSun = shiftDayKey(thisMon, -1);
        if (effLast < prevMon && protectedWeekCount(card, prevSun, cardHistory) === 0) return true;
        return protectedWeekCount(card, prevSun, cardHistory) < effectiveWeeklyTarget(card, prevSun);
    }

    // Была ли хотя бы одна карточка с обязательным планом на dayKey (для честной заморозки серии дня в общий выходной)
    function anyRequiredOnDay(cards, dayKey, cardHistory, opts) {
        if (!Array.isArray(cards) || !cards.length) return false;
        var wd = isoWeekday(dayKey);
        var closedSun = (opts && opts.closedSunday && DAY_RE.test(opts.closedSunday))
            ? opts.closedSunday : (wd === 7 ? dayKey : null);
        for (var i = 0; i < cards.length; i++) {
            var c = cards[i];
            if (!c || c.trad) continue;
            var s = normalize(c);
            if (s.type === 'daily') return true;
            if (s.type === 'days' && s.days.indexOf(wd) !== -1) return true;
            if (s.type === 'weekly' && closedSun) {
                if (!hasHonestSkipInWeek(c, closedSun) && protectedWeekCount(c, closedSun, cardHistory) < effectiveWeeklyTarget(c, closedSun)) return true;
            }
        }
        return false;
    }

    // Проверка для Клятвы на крови: была ли карточка обязана выполняться в yesterdayKey
    function isRequiredForOath(card, yesterdayKey, cardHistory) {
        if (!card || card.trad) return false;
        if (hasSpark(card, yesterdayKey, cardHistory)) return false;
        if (Array.isArray(card.guardDays) && card.guardDays.indexOf(yesterdayKey) !== -1) return false;
        var s = normalize(card);
        if (s.type === 'daily') return true;
        if (s.type === 'days') return s.days.indexOf(isoWeekday(yesterdayKey)) !== -1;
        if (isoWeekday(yesterdayKey) !== 7) return false;
        return protectedWeekCount(card, yesterdayKey, cardHistory) < effectiveWeeklyTarget(card, yesterdayKey);
    }

    function recordCompletion(card, dayKey) {
        if (!card || !DAY_RE.test(String(dayKey || ''))) return;
        var s = normalize(card);
        if (s.type !== 'weekly') return;
        var mon = mondayOf(dayKey);
        var wd = isoWeekday(dayKey);
        if (card.wkKey !== mon || !Array.isArray(card.wkDays)) {
            card.wkKey = mon;
            card.wkDays = [wd];
        } else if (card.wkDays.indexOf(wd) === -1) {
            card.wkDays.push(wd);
            card.wkDays.sort(function(a, b) { return a - b; });
        }
    }

    function syncWeeklyFromHistory(card, todayKey, cardHistory) {
        if (!card) return;
        var s = normalize(card);
        if (s.type !== 'weekly') {
            delete card.wkKey;
            delete card.wkDays;
            return;
        }
        if (!DAY_RE.test(String(todayKey || ''))) return;
        card.wkKey = mondayOf(todayKey);
        card.wkDays = weekDoneDays(card, todayKey, cardHistory);
    }

    function formatLabel(card, todayKey, cardHistory) {
        var s = normalize(card);
        if (s.type === 'daily') return '';
        if (s.type === 'days') {
            var key = s.days.join(',');
            if (key === '1,2,3,4,5') return 'Будни';
            if (key === '6,7') return 'Выходные';
            return s.days.map(function(d) { return DAY_LABELS[d]; }).join('·');
        }
        if (todayKey && DAY_RE.test(todayKey)) {
            var done = weekDoneCount(card, todayKey, cardHistory);
            var target = effectiveWeeklyTarget(card, todayKey);
            return done + '/' + target + ' нед';
        }
        return s.target + '×/нед';
    }

    // Ожидаемое число выполнений за массив ключей dayKeys (для честного % в инсайтах/сводке)
    function expectedInDays(card, dayKeys) {
        if (!Array.isArray(dayKeys) || !dayKeys.length) return 0;
        var s = normalize(card);
        if (s.type === 'daily') return dayKeys.length;
        if (s.type === 'days') {
            var n = 0;
            for (var i = 0; i < dayKeys.length; i++) {
                if (s.days.indexOf(isoWeekday(dayKeys[i])) !== -1) n++;
            }
            return n;
        }
        var byWeek = Object.create(null);
        for (var j = 0; j < dayKeys.length; j++) {
            var m = mondayOf(dayKeys[j]);
            byWeek[m] = (byWeek[m] || 0) + 1;
        }
        var total = 0;
        Object.keys(byWeek).forEach(function(m) {
            total += Math.min(s.target, byWeek[m]);
        });
        return total;
    }

    // Ф11: баланс 4 сфер жизни за период dayKeys с учётом расписаний Ф2
    var SPHERE_BY_STAT = { str: 'body', end: 'body', agi: 'body', int: 'mind', wil: 'spirit', cha: 'ties' };
    var SPHERE_ORDER = ['body', 'mind', 'spirit', 'ties'];
    function sphereBalance(cards, cardHistory, dayKeys) {
        var spheres = {};
        SPHERE_ORDER.forEach(function(sp) { spheres[sp] = { pct: null, done: 0, expected: 0, cards: 0 }; });
        var keys = Array.isArray(dayKeys) ? dayKeys : [];
        (Array.isArray(cards) ? cards : []).forEach(function(card) {
            if (!card || card.trad) return;
            var sp = SPHERE_BY_STAT[card.stat] || 'body';
            var b = spheres[sp];
            b.cards++;
            var firstKey = card.firstCompletedAt ? mskDayFromTs(card.firstCompletedAt) : null;
            var cardKeys = firstKey ? keys.filter(function(dk) { return dk >= firstKey || isDoneOnDay(card, dk, cardHistory); }) : keys;
            var exp = expectedInDays(card, cardKeys);
            b.expected += exp;
            for (var i = 0; i < cardKeys.length; i++) {
                var dk = cardKeys[i];
                if (isDoneOnDay(card, dk, cardHistory)) b.done++;
            }
        });
        var strongest = null, weakest = null, active = 0;
        SPHERE_ORDER.forEach(function(sp) {
            var b = spheres[sp];
            if (b.expected > 0) {
                b.pct = Math.min(100, Math.round(b.done / b.expected * 100));
                active++;
                if (!strongest || b.pct > spheres[strongest].pct) strongest = sp;
                if (!weakest || b.pct < spheres[weakest].pct) weakest = sp;
            }
        });
        if (active < 2 || (strongest && weakest && spheres[strongest].pct === spheres[weakest].pct)) weakest = null;
        return { spheres: spheres, strongest: strongest, weakest: weakest, active: active };
    }

    return {
        DAY_LABELS: DAY_LABELS,
        dayToUtcMs: dayToUtcMs,
        utcMsToDay: utcMsToDay,
        mskDayFromTs: mskDayFromTs,
        shiftDayKey: shiftDayKey,
        diffDays: diffDays,
        isoWeekday: isoWeekday,
        mondayOf: mondayOf,
        sundayOf: sundayOf,
        sanitize: sanitize,
        normalize: normalize,
        isDaily: isDaily,
        isDoneOnDay: isDoneOnDay,
        weekDoneDays: weekDoneDays,
        weekDoneCount: weekDoneCount,
        effectiveWeeklyTarget: effectiveWeeklyTarget,
        hasHonestSkipInWeek: hasHonestSkipInWeek,
        isPlannedToday: isPlannedToday,
        isUrgentToday: isUrgentToday,
        isSkippableToday: isSkippableToday,
        isSilentMissOnDay: isSilentMissOnDay,
        shouldBreakStreak: shouldBreakStreak,
        anyRequiredOnDay: anyRequiredOnDay,
        isRequiredForOath: isRequiredForOath,
        recordCompletion: recordCompletion,
        syncWeeklyFromHistory: syncWeeklyFromHistory,
        formatLabel: formatLabel,
        expectedInDays: expectedInDays,
        sphereBalance: sphereBalance,
        createPicker: function(onWarn) {
            var state = {
                forge: { mode: 'daily', days: [1, 3, 5], target: 3 },
                edit:  { mode: 'daily', days: [1, 3, 5], target: 3 }
            };
            function sync(scope) {
                var st = state[scope]; if (!st || typeof document === 'undefined') return;
                var root = document.getElementById(scope + 'SchedBox'); if (!root) return;
                root.querySelectorAll('[data-action="sched-mode"]').forEach(function(b) {
                    var on = b.dataset.mode === st.mode;
                    b.classList.toggle('selected', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                var dBox = document.getElementById(scope + 'SchedDays');
                var wBox = document.getElementById(scope + 'SchedWeekly');
                if (dBox) dBox.hidden = st.mode !== 'days';
                if (wBox) wBox.hidden = st.mode !== 'weekly';
                root.querySelectorAll('[data-action="sched-day"]').forEach(function(b) {
                    var on = st.days.indexOf(parseInt(b.dataset.day, 10)) !== -1;
                    b.classList.toggle('selected', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                root.querySelectorAll('[data-action="sched-target"]').forEach(function(b) {
                    var on = parseInt(b.dataset.target, 10) === st.target;
                    b.classList.toggle('selected', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
            }
            return {
                load: function(scope, sched) {
                    var norm = normalize({ schedule: sched });
                    state[scope] = {
                        mode: norm.type,
                        days: norm.type === 'days' ? norm.days.slice() : [1, 3, 5],
                        target: norm.type === 'weekly' ? norm.target : 3
                    };
                    sync(scope);
                },
                mode: function(scope, mode) {
                    if (!state[scope] || (mode !== 'daily' && mode !== 'days' && mode !== 'weekly')) return;
                    state[scope].mode = mode;
                    sync(scope);
                },
                toggleDay: function(scope, day) {
                    var st = state[scope]; if (!st || !(day >= 1 && day <= 7)) return;
                    var idx = st.days.indexOf(day);
                    if (idx !== -1) {
                        if (st.days.length <= 1) { if (onWarn) onWarn('Нужен хотя бы один день недели'); return; }
                        st.days.splice(idx, 1);
                    } else {
                        st.days.push(day);
                        st.days.sort(function(a, b) { return a - b; });
                    }
                    sync(scope);
                },
                preset: function(scope, csv) {
                    var st = state[scope]; if (!st) return;
                    var parsed = String(csv || '').split(',').map(function(x) { return parseInt(x, 10); }).filter(function(n) { return n >= 1 && n <= 7; });
                    if (parsed.length) { st.mode = 'days'; st.days = parsed; sync(scope); }
                },
                target: function(scope, t) {
                    var st = state[scope]; if (!st || !(t >= 1 && t <= 6)) return;
                    st.target = t;
                    sync(scope);
                },
                read: function(scope) {
                    var st = state[scope]; if (!st || st.mode === 'daily') return null;
                    if (st.mode === 'days') {
                        if (!st.days.length) { if (onWarn) onWarn('Выбери хотя бы один день недели'); return false; }
                        return sanitize({ type: 'days', days: st.days });
                    }
                    if (st.mode === 'weekly') return sanitize({ type: 'weekly', target: st.target });
                    return null;
                }
            };
        }
    };
});
