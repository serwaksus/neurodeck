(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else { root.NeuroDeckStateGuards = factory(root); root.STATE_GUARDS = root.NeuroDeckStateGuards; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
  'use strict';

  var RANK_PROGRESSION = ['C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS'];
  var VALID_STATS = Object.assign(Object.create(null), { str: true, end: true, int: true, cha: true, wil: true, agi: true });
  var GOAL_TYPES = Object.assign(Object.create(null), { short: true, medium: true, long: true });
  var DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/; // ключ МСК-дня; всё, что идёт в innerHTML, обязано пройти через него
  var EQUIP_SLOTS = ['head', 'amulet', 'chest', 'cape', 'weapon', 'shield', 'ring1', 'ring2', 'boots'];
  var EQUIP_SLOT_SET = EQUIP_SLOTS.reduce(function(acc, slot) { acc[slot] = true; return acc; }, Object.create(null));

  function toFiniteNum(value) {
    if (value === null || value === undefined || typeof value === 'boolean' || Array.isArray(value)) return NaN;
    if (typeof value === 'string' && value.trim() === '') return NaN;
    var n = Number(value);
    return Number.isFinite(n) ? n : NaN;
  }

  function clampNumber(value, min, max, fallback) {
    var n = toFiniteNum(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function safeTimestamp(value, fallback) {
    var n = toFiniteNum(value);
    return (Number.isFinite(n) && n > 0 && n < 8.64e15) ? Math.round(n) : fallback;
  }

  function sliceSafe(str, maxLen) {
    if (str.length <= maxLen) return str;
    var cut = maxLen;
    if (cut > 0) {
      var cc = str.charCodeAt(cut - 1);
      if (cc >= 0xD800 && cc <= 0xDBFF) cut--;
    }
    return str.slice(0, cut);
  }

  function safeString(value, fallback, maxLen) {
    if (typeof value !== 'string') return fallback;
    var trimmed = value.trim();
    if (!trimmed) return fallback;
    var sliced = sliceSafe(trimmed, maxLen).trim();
    return sliced || fallback;
  }

  function isValidDayKey(v) {
    if (typeof v !== 'string' || !DAY_KEY_RE.test(v)) return false;
    var ms = Date.parse(v + 'T00:00:00Z');
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
  }

  function currentGameDayKey() {
    var now = Date.now();
    try {
      if (root && root.NeuroDeckSchedule && typeof root.NeuroDeckSchedule.mskDayFromTs === 'function') {
        var sd = root.NeuroDeckSchedule.mskDayFromTs(now);
        if (sd) return sd;
      }
    } catch (e) {}
    var offMs = 3 * 3600000;
    try {
      var ls = (typeof localStorage !== 'undefined' && localStorage) ? localStorage : (root && root.localStorage);
      var raw = ls ? ls.getItem('neurodeck_tz_cfg') : null;
      if (raw) {
        var cfg = JSON.parse(raw);
        if (cfg && typeof cfg === 'object') {
          var rh = Math.max(0, Math.min(5, Math.floor(Number(cfg.rolloverHour) || 0)));
          var tzMin = cfg.mode === 'local' ? (-new Date(now).getTimezoneOffset()) : 180;
          offMs = (tzMin * 60 - rh * 3600) * 1000;
        }
      }
    } catch (e) {}
    return new Date(now + offMs).toISOString().slice(0, 10);
  }

  function sanitizeRank(rank) {
    return RANK_PROGRESSION.indexOf(rank) === -1 ? 'C' : rank;
  }

  function sanitizeSchedule(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type === 'days') {
      var arr = Array.isArray(raw.days) ? raw.days : [];
      var seen = Object.create(null);
      var days = [];
      for (var i = 0; i < arr.length; i++) {
        var d = Math.round(toFiniteNum(arr[i]));
        if (d >= 1 && d <= 7 && !seen[d]) { seen[d] = true; days.push(d); }
      }
      days.sort(function(a, b) { return a - b; });
      if (days.length === 0 || days.length === 7) return null;
      return { type: 'days', days: days };
    }
    if (raw.type === 'weekly') {
      var t = Math.round(toFiniteNum(raw.target));
      if (!Number.isFinite(t) || t >= 7) return null;
      return { type: 'weekly', target: Math.max(1, Math.min(6, t)) };
    }
    return null;
  }

  function sanitizeCard(card, fallbackId) {
    card = card && typeof card === 'object' ? card : {};
    var masteryThreshold = Math.round(clampNumber(card.masteryThreshold, 2, 50, 7));
    var rawId = toFiniteNum(card.id);
    var id = Number.isFinite(rawId) && rawId >= 1 ? Math.round(Math.min(1000000000, rawId)) : (fallbackId || 1);
    var out = {
      id: id,
      name: safeString(card.name, 'Безымянная карточка', 80),
      meta: safeString(card.meta, '⚔ 15 мин · день', 120),
      rank: sanitizeRank(card.rank),
      streak: Math.round(clampNumber(card.streak, 0, 10000, 0)),
      stat: VALID_STATS[card.stat] ? card.stat : 'str',
      progress: Math.round(clampNumber(card.progress, 0, 100, 0)),
      mastery: clampNumber(card.mastery, 0, masteryThreshold, 0),
      masteryThreshold: masteryThreshold,
      totalCompletions: Math.round(clampNumber(card.totalCompletions, 0, 1000000, 0)),
      prestige: Math.round(clampNumber(card.prestige, 0, 3, 0)),
      evolutionPath: ['depth', 'frequency', 'stability'].indexOf(card.evolutionPath) === -1 ? null : card.evolutionPath,
      daysActive: Math.round(clampNumber(card.daysActive, 0, 36500, 0)),
      firstCompletedAt: safeTimestamp(card.firstCompletedAt, null),
      lastCompletedAt: safeTimestamp(card.lastCompletedAt, null),
      lastFailDay: typeof card.lastFailDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(card.lastFailDay) ? card.lastFailDay : null
    };
    var sched = sanitizeSchedule(card.schedule);
    if (sched) {
      out.schedule = sched;
      if (sched.type === 'weekly' && typeof card.wkKey === 'string' && DAY_KEY_RE.test(card.wkKey) && Array.isArray(card.wkDays)) {
        var wSeen = Object.create(null), wDays = [];
        for (var wi = 0; wi < card.wkDays.length; wi++) {
          var wd = Math.round(toFiniteNum(card.wkDays[wi]));
          if (wd >= 1 && wd <= 7 && !wSeen[wd]) { wSeen[wd] = true; wDays.push(wd); }
        }
        wDays.sort(function(a, b) { return a - b; });
        out.wkKey = card.wkKey;
        out.wkDays = wDays;
      }
    }
    if (Array.isArray(card.guardDays)) {
      var safe = [];
      card.guardDays.slice(-21).forEach(function(k) {
        if (typeof k === 'string' && DAY_KEY_RE.test(k) && Number.isFinite(Date.parse(k)) &&
            new Date(k).toISOString().slice(0, 10) === k && safe.indexOf(k) < 0) safe.push(k);
      });
      if (safe.length) out.guardDays = safe;
    }
    if (card.spk && typeof card.spk === 'object') {
      var sw = (typeof card.spk.w === 'string' && DAY_KEY_RE.test(card.spk.w)) ? card.spk.w : null;
      var sn = Math.round(clampNumber(card.spk.n, 0, 2, 0));
      var sd = (typeof card.spk.d === 'string' && DAY_KEY_RE.test(card.spk.d)) ? card.spk.d : null;
      if (sw && (sn > 0 || sd)) {
        out.spk = { w: sw, n: sn };
        if (sd) out.spk.d = sd;
        var prevSpark = card.spk.p;
        if (sn === 2 && sd && typeof prevSpark === 'string' && DAY_KEY_RE.test(prevSpark) &&
            prevSpark >= sw && prevSpark < sd && Date.parse(sd) - Date.parse(sw) < 7 * 86400000) out.spk.p = prevSpark;
      }
    }
    if (typeof card.cue === 'string') {
      var cleanCue = sliceSafe(card.cue.replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim(), 40).trim();
      if (cleanCue) out.cue = cleanCue;
    }
    if (card.afterCardId != null) {
      var afterId = Math.round(toFiniteNum(card.afterCardId));
      if (Number.isFinite(afterId) && afterId > 0 && afterId !== out.id) out.afterCardId = afterId;
    }
    if (card.trad && typeof card.trad === 'object' && typeof card.trad.s === 'string' && DAY_KEY_RE.test(card.trad.s)) {
      out.trad = { s: card.trad.s };
      delete out.afterCardId;
    }
    return out;
  }

  function createEmptyEquipped() {
    return EQUIP_SLOTS.reduce(function(acc, slot) { acc[slot] = null; return acc; }, {});
  }

  function sanitizeArtifactItem(item, catalog, forcedSlot, fallbackUid) {
    if (!item || typeof item !== 'object' || !catalog || typeof item.id !== 'string' || !Object.prototype.hasOwnProperty.call(catalog, item.id) || !catalog[item.id]) return null;
    var canonical = catalog[item.id];
    var targetSlot = canonical.slot;
    if (!EQUIP_SLOT_SET[targetSlot]) return null;
    // A backpack stores the natural slot. Only rings may occupy either hand.
    if (/^ring[12]$/.test(targetSlot) && /^ring[12]$/.test(forcedSlot)) targetSlot = forcedSlot;
    var uid = safeString(item.uid, fallbackUid || ('i' + Date.now()), 40);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(uid)) uid = fallbackUid || ('i' + Date.now()); // uid попадает в data-атрибуты/innerHTML
    return Object.assign({}, canonical, { uid: uid, slot: targetSlot });
  }

  function sanitizeInventory(input, catalog, maxSlots) {
    var clean = { backpack: [], equipped: createEmptyEquipped(), maxSlots: Math.round(clampNumber(maxSlots, 1, 60, 30)) };
    var usedIds = Object.create(null);
    var usedUids = Object.create(null);
    var displaced = [];
    input = input && typeof input === 'object' ? input : {};
    function pickFallbackUid(prefix, startIdx) {
      var n = startIdx;
      while (usedUids[prefix + n]) n++;
      return prefix + n;
    }

    EQUIP_SLOTS.forEach(function(slot, idx) {
      var item = input.equipped && input.equipped[slot];
      var cleanItem = sanitizeArtifactItem(item, catalog, slot, pickFallbackUid('eq', idx));
      if (!cleanItem || usedIds[cleanItem.id] || usedUids[cleanItem.uid]) return;
      if (cleanItem.slot !== slot) { displaced.push(cleanItem); return; }
      clean.equipped[slot] = cleanItem;
      usedIds[cleanItem.id] = true;
      usedUids[cleanItem.uid] = true;
    });

    var bag = Array.isArray(input.backpack) ? input.backpack : [];
    bag.concat(displaced).forEach(function(item, idx) {
        if (clean.backpack.length >= clean.maxSlots) return;
        var cleanItem = sanitizeArtifactItem(item, catalog, null, pickFallbackUid('bp', idx));
        if (!cleanItem || usedIds[cleanItem.id] || usedUids[cleanItem.uid]) return;
        clean.backpack.push(cleanItem);
        usedIds[cleanItem.id] = true;
        usedUids[cleanItem.uid] = true;
    });

    // Never import stats, markup or item copies from a saved outfit.
    if (Array.isArray(input.loadouts)) {
      clean.loadouts = [0,1].map(function(i) {
        var ids = input.loadouts[i], seen = Object.create(null);
        if (!Array.isArray(ids) || ids.length !== EQUIP_SLOTS.length) return null;
        for (var j = 0; j < EQUIP_SLOTS.length; j++) {
          var id = ids[j], slot = EQUIP_SLOTS[j];
          if (id === null) continue;
          if (!catalog || typeof id !== 'string' || seen[id] || !Object.prototype.hasOwnProperty.call(catalog,id)) return null;
          var a = catalog[id];
          if (!a || (a.slot !== slot && !(/^ring[12]$/.test(slot) && /^ring[12]$/.test(a.slot)))) return null;
          seen[id] = true;
        }
        return ids.some(Boolean) ? ids.slice() : null;
      });
    }
    return clean;
  }

  function sanitizeCounter(value, minimum) {
    return Math.round(clampNumber(value, minimum || 1, 1000000000, minimum || 1));
  }

  var UNSAFE_OBJ_KEYS = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };

  function isSafeObjKey(k) {
    return typeof k === 'string' && k.length > 0 && k.length <= 40 && !UNSAFE_OBJ_KEYS[k];
  }

  function sanitizeCardHistory(input) {
    var out = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
    var validStatuses = { done: 1, spark: 1, skip: 1, miss: 1 };
    var rawKeys = Object.keys(input);
    var validOuter = [];
    for (var i = 0; i < rawKeys.length; i++) {
      var k = rawKeys[i];
      if (!isSafeObjKey(k)) continue;
      if (!DAY_KEY_RE.test(k) && !/^\d{1,9}$/.test(k)) continue;
      var inner = input[k];
      if (!inner || typeof inner !== 'object' || Array.isArray(inner)) continue;
      validOuter.push(k);
    }
    validOuter.sort();
    var entries = [];
    for (var oi = 0; oi < validOuter.length; oi++) {
      var ok = validOuter[oi];
      var inObj = input[ok];
      var rawInKeys = Object.keys(inObj);
      var validInKeys = [];
      for (var j = 0; j < rawInKeys.length; j++) {
        var ik = rawInKeys[j];
        if (!isSafeObjKey(ik)) continue;
        if (!/^\d{1,9}$/.test(ik) && !DAY_KEY_RE.test(ik)) continue;
        var v = inObj[ik];
        if (v === true || v === false || v === 1 || (typeof v === 'string' && validStatuses[v])) {
          validInKeys.push(ik);
        }
      }
      if (!validInKeys.length) continue;
      validInKeys.sort();
      if (validInKeys.length > 120) validInKeys = validInKeys.slice(-120);
      var cleanInner = {};
      for (var vj = 0; vj < validInKeys.length; vj++) {
        var vik = validInKeys[vj];
        var vv = inObj[vik];
        cleanInner[vik] = (vv === 1) ? true : vv;
      }
      entries.push([ok, cleanInner]);
    }
    if (entries.length > 180) entries = entries.slice(-180);
    for (var ei = 0; ei < entries.length; ei++) out[entries[ei][0]] = entries[ei][1];
    return out;
  }

  function sanitizeStreakMilestones(input) {
    var out = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
    var keys = Object.keys(input).filter(function(k) { return isSafeObjKey(k) && /^[a-zA-Z0-9_-]{1,32}$/.test(k); });
    var count = 0;
    for (var i = 0; i < keys.length && count < 64; i++) {
      var k = keys[i], v = input[k];
      if (typeof v === 'boolean') { out[k] = v; count++; }
      else if (typeof v === 'number' && Number.isFinite(v)) { out[k] = Math.round(clampNumber(v, 0, 1e9, 0)); count++; }
      else if (typeof v === 'string') { out[k] = safeString(v, '', 32); count++; }
    }
    return out;
  }

  function sanitizeDailyUniqueStats(input) {
    var out = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
    var validStats = { str: 1, end: 1, int: 1, cha: 1, wil: 1, agi: 1 };
    Object.keys(input).filter(function(k) {
      return isSafeObjKey(k) && (validStats[k] || DAY_KEY_RE.test(k));
    }).sort().slice(-90).forEach(function(k) {
      var v = input[k];
      if (validStats[k]) {
        if (typeof v === 'boolean') out[k] = v;
        else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(clampNumber(v, 0, 1000, 0));
      } else if (DAY_KEY_RE.test(k) && v && typeof v === 'object' && !Array.isArray(v)) {
        var sub = {};
        var any = false;
        Object.keys(v).forEach(function(sk) {
          if (!validStats[sk]) return;
          if (typeof v[sk] === 'boolean') { sub[sk] = v[sk]; any = true; }
          else if (typeof v[sk] === 'number' && Number.isFinite(v[sk])) { sub[sk] = Math.round(clampNumber(v[sk], 0, 1000, 0)); any = true; }
        });
        if (any) out[k] = sub;
      }
    });
    return out;
  }

  function sanitizeLastWeeklyReport(input) {
    if (typeof input === 'string') return DAY_KEY_RE.test(input) ? input : null;
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    var out = {};
    var keys = Object.keys(input).filter(isSafeObjKey).slice(0, 24);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = input[k];
      if (typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'number' && Number.isFinite(v)) out[k] = clampNumber(v, -1e9, 1e10, 0);
      else if (typeof v === 'string') out[k] = safeString(v, '', 200);
    }
    return Object.keys(out).length ? out : null;
  }

  // Closes CRITICAL #1: hero was previously polluted via raw Object.assign
  // without whitelist. Replaces bad fields with safe defaults.
  function sanitizeHero(input) {
    var hero = input && typeof input === 'object' ? input : {};
    var clean = {
      name: safeString(hero.name, 'Странник', 40),
      title: safeString(hero.title, '', 80),
      level: Math.round(clampNumber(hero.level, 1, 99, 1)),
      xp: clampNumber(hero.xp, 0, 1e10, 0),
      xpToNext: Math.round(clampNumber(hero.xpToNext, 1, 1e6, 50)),
      totalXp: clampNumber(hero.totalXp, 0, 1e10, 0),
      gold: Math.round(clampNumber(hero.gold, 0, 1e9, 30)),
      consecutivePerfectDays: Math.round(clampNumber(hero.consecutivePerfectDays, 0, 1000, 0)),
      streakShields: Math.round(clampNumber(hero.streakShields, 0, 100, 0)), // QA3-M1: whitelist вместо Object.assign-потери
      dayStreak: Math.round(clampNumber(hero.dayStreak, 0, 100000, 0)), // #19: дневной стрик активности
      streakMilestones: sanitizeStreakMilestones(hero.streakMilestones),
      lastActiveDay: safeString(hero.lastActiveDay, '', 10),
      dailyCompletions: Math.round(clampNumber(hero.dailyCompletions, 0, 1000, 0)),
      dailySkips: Math.round(clampNumber(hero.dailySkips, 0, 1000, 0)),
      lastSessionAt: safeTimestamp(hero.lastSessionAt, Date.now()),
      dailyUniqueStats: sanitizeDailyUniqueStats(hero.dailyUniqueStats),
      cardHistory: sanitizeCardHistory(hero.cardHistory),
      lastWeeklyReport: sanitizeLastWeeklyReport(hero.lastWeeklyReport),
      weeklyPrev: sanitizeWeeklyPrev(hero.weeklyPrev), // #42: снапшот прошлой недели для дельт
      storm: sanitizeStorm(hero.storm), // Г1-5: коррупционная буря сезона
      warlordAhead: hero.warlordAhead === true, // Г1-6: обгон воеводы
      pityCounter: Math.round(clampNumber(hero.pityCounter, 0, 25, 0)),
      doctrines: (function(d) { // Г1-2: whitelist 9 id доктрин по тирам, иначе null
        if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
        function pick(v, ids) { return (ids.indexOf(v) !== -1) ? v : null; }
        return {
          t1: pick(d.t1, ['tax', 'upkeep', 'atk']),
          t2: pick(d.t2, ['growth', 'lore', 'fort']),
          t3: pick(d.t3, ['crown', 'veteran', 'engine'])
        };
      })(hero.doctrines),
      totem: (hero.totem && typeof hero.totem === 'object' && !Array.isArray(hero.totem)) ? { // волна 3 Ф2: тотемное животное
        id: (['wolf', 'owl', 'bear'].indexOf(hero.totem.id) !== -1 ? hero.totem.id : null),
        chosenDayKey: safeString(hero.totem.chosenDayKey, '', 10),
        rechoose: hero.totem.rechoose === true
      } : null,
      tower: (hero.tower && typeof hero.tower === 'object' && !Array.isArray(hero.tower)) ? { // волна 3 Ф3: башня-марафон
        floor: Math.round(clampNumber(hero.tower.floor, 0, 50, 0)),
        lastFloorDay: safeString(hero.tower.lastFloorDay, '', 10)
      } : null,
      bosses: (function(bs) { // Г2-1: Поверенные Тьмы — whitelist-стиль doctrines/totem/tower; C5: босс-арки
        function bossNum(v) { return (Number.isInteger(v) && v >= 1 && v <= 11) ? v : null; }
        if (!bs || typeof bs !== 'object' || Array.isArray(bs)) bs = {};
        var seen = (Array.isArray(bs.introSeen) ? bs.introSeen : []).map(bossNum)
          .filter(function(n) { return n !== null; })
          .filter(function(n, i, a) { return a.indexOf(n) === i; }); // C5: лор-вступления
        var rc = {};
        var VALID_RC = ['artifact', 'crown', 'ruin', 'tribute', 'insight'];
        if (bs.rewardChoice && typeof bs.rewardChoice === 'object' && !Array.isArray(bs.rewardChoice)) {
          Object.keys(bs.rewardChoice).filter(function(k) {
            return /^[1-9]\d?$/.test(k) && bossNum(parseInt(k, 10)) !== null && VALID_RC.indexOf(bs.rewardChoice[k]) !== -1;
          }).slice(0, 11).forEach(function(k) {
            rc[k] = bs.rewardChoice[k];
          });
        } // C5 + AAA-H2: num → 'artifact'|'crown'|'ruin'|'tribute'|'insight'
        return {
          defeated: (Array.isArray(bs.defeated) ? bs.defeated : []).map(bossNum).filter(function(n, i, a) { return n !== null && a.indexOf(n) === i; }),
          activeNum: bossNum(bs.activeNum),
          phase: Math.round(clampNumber(bs.phase, 0, 2, 0)),
          attemptDay: safeString(bs.attemptDay, '', 10) || null,
          closedDay: safeString(bs.closedDay, '', 10) || null,
          closedCount: Math.round(clampNumber(bs.closedCount, 0, 2, 0)), // G2 (круг 11): фаз за сегодня, 2/день
          introSeen: seen,
          rewardChoice: rc,
          pendingReward: bossNum(bs.pendingReward) // C5: босс ждёт выбора награды
        };
      })(hero.bosses),
      scouts: (function(sc) { // Г2-3: лазутчик — {idx 0..19, readyDayKey} иначе null
        if (!sc || typeof sc !== 'object' || Array.isArray(sc)) return null;
        var idx = Math.round(clampNumber(sc.idx, 0, 19, -1));
        var day = safeString(sc.readyDayKey, '', 10);
        return (idx >= 0 && day) ? { idx: idx, readyDayKey: day } : null;
      })(hero.scouts),
      ascension: Math.max(0, Math.round(clampNumber(hero.ascension, 0, 999, 0))), // Г2-5: круг Вознесения (0..999)
      combosFound: (Array.isArray(hero.combosFound) ? hero.combosFound : []).filter(function(id) { // Г2-4: гримуар связей
        return (typeof id === 'string' && ['fortress', 'blades', 'axis', 'focus', 'harmony', 'triumvirate', 'vortex', 'dawn'].indexOf(id) !== -1);
      }).filter(function(id, i, a) { return a.indexOf(id) === i; }),
      dayStatCounts: (function(c) { // Г2-4: счётчик статов дня
        var out = {};
        if (c && typeof c === 'object' && !Array.isArray(c)) {
          Object.keys(c).forEach(function(k) { if (!VALID_STATS[k]) return; var v = Math.round(clampNumber(c[k], 0, 1000, 0)); if (v > 0) out[k] = v; });
        }
        return out;
      })(hero.dayStatCounts),
      combosToday: (function(t) { // Г2-4: сработавшие сегодня комбо (id → dayKey), ключи — только известные id
        var ids = ['fortress', 'blades', 'axis', 'focus', 'harmony', 'triumvirate', 'vortex', 'dawn'];
        var out = {};
        if (t && typeof t === 'object' && !Array.isArray(t)) {
          Object.keys(t).forEach(function(k) { if (ids.indexOf(k) !== -1) out[k] = safeString(t[k], '', 10); });
        }
        return out;
      })(hero.combosToday),
      comboDayXp: (hero.comboDayXp === 1.1) ? 1.1 : null, // Г2-4: Вихрь — единственное допустимое значение
      dayFlags: (function(f) { // Ф0.5: флаги суток {day, chests, reroll, goal} — иначе null (создаётся лениво)
        if (!f || typeof f !== 'object' || Array.isArray(f) || !/^\d{4}-\d{2}-\d{2}$/.test(String(f.day))) return null;
        return { day: f.day, chests: Math.round(clampNumber(f.chests, 0, 1000, 0)), reroll: f.reroll === true, goal: f.goal === true };
      })(hero.dayFlags),
      pomodoro: (function(p) { // Ф0.5 (аудит 2026-10-03): помодоро в сейве {active: {id: конец-мс}, done: {"id_день": "день"}} — иначе null; капы чужих дней не храним
        if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
        var active = {}, a = (p.active && typeof p.active === 'object' && !Array.isArray(p.active)) ? p.active : {};
        var aKeys = Object.keys(a), aCount = 0;
        for (var ai = 0; ai < aKeys.length && aCount < 20; ai++) { // живых таймеров ≤ числа карточек — 20 с запасом; фильтр ДО капа
          var id = aKeys[ai];
          if (!/^\d{1,9}$/.test(id)) continue;
          var end = toFiniteNum(a[id]);
          if (!Number.isFinite(end) || end <= 0 || end >= 8.64e15) continue; // битая дата — мусор; истёкший валиден, награду выдаст sweep
          active[id] = Math.round(end);
          aCount++;
        }
        var today = currentGameDayKey(); // игровой день с учётом neurodeck_tz_cfg (local TZ / rolloverHour)
        var done = {}, dn = (p.done && typeof p.done === 'object' && !Array.isArray(p.done)) ? p.done : {};
        var dKeys = Object.keys(dn), dCount = 0;
        for (var di = 0; di < dKeys.length && dCount < 100; di++) {
          var k = dKeys[di];
          var m = /^(\d{1,9})_(\d{4}-\d{2}-\d{2})$/.exec(k);
          if (!m || dn[k] !== m[2] || m[2] !== today) continue; // ключ согласован со значением и это сегодня; вчерашние хвосты капов не нужны
          done[k] = m[2];
          dCount++;
        }
        return (Object.keys(active).length || Object.keys(done).length) ? { active: active, done: done } : null;
      })(hero.pomodoro)
    };
    if (hero.sparkWeek && typeof hero.sparkWeek === 'object' && !Array.isArray(hero.sparkWeek) && typeof hero.sparkWeek.wk === 'string' && DAY_KEY_RE.test(hero.sparkWeek.wk)) {
      var swByCard = {};
      if (hero.sparkWeek.byCard && typeof hero.sparkWeek.byCard === 'object' && !Array.isArray(hero.sparkWeek.byCard)) {
        Object.keys(hero.sparkWeek.byCard).filter(isSafeObjKey).slice(0, 100).forEach(function(cid) {
          if (!/^\d{1,9}$/.test(cid)) return;
          var n = Math.round(clampNumber(hero.sparkWeek.byCard[cid], 0, 2, 0));
          if (n > 0) swByCard[cid] = n;
        });
      }
      clean.sparkWeek = { wk: hero.sparkWeek.wk, byCard: swByCard };
    }
    return clean;
  }

  function sanitizeStorm(input) { // Г1-5: {num, regionIdx 0-19, dueDayKey, paid} иначе null
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    return {
      num: Math.round(clampNumber(input.num, 0, 1e6, 0)),
      regionIdx: Math.round(clampNumber(input.regionIdx, 0, 19, 0)),
      dueDayKey: safeString(input.dueDayKey, '', 10),
      paid: input.paid === true
    };
  }

  function sanitizeWeeklyPrev(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    return {
      gold: Math.round(clampNumber(input.gold, 0, 1e9, 0)),
      xp: Math.round(clampNumber(input.xp, 0, 1e10, 0)),
      completions: Math.round(clampNumber(input.completions, 0, 1e6, 0)),
      week: Math.round(clampNumber(input.week, 1, 520, 1))
    };
  }

  function sanitizeGoalStep(step, idx) {
    if (!step || typeof step !== 'object') return { text: 'Шаг ' + (idx + 1), done: false };
    return {
      text: safeString(step.text, 'Шаг ' + (idx + 1), 200),
      done: typeof step.done === 'boolean' ? step.done : false
    };
  }
  function sanitizeGoals(input) {
    if (!Array.isArray(input)) return [];
    var out = [];
    var seen = Object.create(null);
    input.forEach(function(g, i) {
      if (!g || typeof g !== 'object' || Array.isArray(g)) return;
      if (out.length >= 200) return;  // hard cap
      // detect type, fallback to 'short'
      var type = GOAL_TYPES[g.type] ? g.type : 'short';
      var rawId = toFiniteNum(g.id);
      var id = Number.isFinite(rawId) && rawId >= 1 ? Math.round(Math.min(1000000000, rawId)) : (i + 1);
      while (seen[id]) id++;
      seen[id] = true;
      // deadline must be parseable to ms, never NaN
      var dl = Date.parse(g.deadline);
      if (!Number.isFinite(dl)) dl = Date.now() + 86400000;
      // steps validation
      var steps = Array.isArray(g.steps) ? g.steps.slice(0, 50) : [];
      steps = steps.map(sanitizeGoalStep);
      if (steps.length === 0) steps = [{ text: 'Шаг 1', done: false }];
      out.push({
        id: id,
        type: type,
        name: safeString(g.name, 'Безымянная цель', 100),
        description: safeString(g.description, '', 400),
        deadline: new Date(dl).toISOString(),
        steps: steps,
        stat: VALID_STATS[g.stat] ? g.stat : 'str',
        failed: typeof g.failed === 'boolean' ? g.failed : false,
        completedAt: safeTimestamp(g.completedAt, null)
      });
    });
    return out;
  }

  function sanitizeXpHistory(input) {
    if (!Array.isArray(input)) return [];
    var out = [];
    for (var i = 0; i < input.length && out.length < 366; i++) {  // 1 year cap
      var e = input[i];
      if (!e || typeof e !== 'object') continue;
      var xp = Math.round(clampNumber(e.xp, 0, 1e8, 0));
      var day = (typeof e.date === 'string' && DAY_KEY_RE.test(e.date)) ? e.date : null; // только ГГГГ-ММ-ДД: дата рисуется в графике через innerHTML
      if (day === null) continue;
      out.push({ date: day, xp: xp });
    }
    return out;
  }

  function sanitizeBossKills(input) {
    input = input && typeof input === 'object' ? input : {};
    return {
      snake:    Math.round(clampNumber(input.snake, 0, 1e6, 0)),
      social:   Math.round(clampNumber(input.social, 0, 1e6, 0)),
      chimera:  Math.round(clampNumber(input.chimera, 0, 1e6, 0))
    };
  }
  function sanitizeGoal(goal, fallbackId) {
    goal = goal && typeof goal === 'object' ? goal : {};
    var totalSteps = Math.round(clampNumber(goal.totalSteps, 1, 50, 3));
    var steps = [];
    if (Array.isArray(goal.steps)) {
      goal.steps.slice(0, totalSteps).forEach(function(s) {
        s = s && typeof s === 'object' ? s : {};
        var txt = safeString(s.text, '', 300);
        steps.push({ text: txt || ('Шаг ' + (steps.length + 1)), done: s.done === true });
      });
    }
    while (steps.length < totalSteps) {
      steps.push({ text: 'Шаг ' + (steps.length + 1), done: false });
    }
    var rawId = toFiniteNum(goal.id);
    return {
      id: Number.isFinite(rawId) && rawId >= 1 ? Math.round(Math.min(1000000000, rawId)) : (fallbackId || 1),
      type: GOAL_TYPES[goal.type] ? goal.type : 'short',
      name: safeString(goal.name, 'Безымянная цель', 120),
      desc: safeString(goal.desc, '', 500),
      deadline: safeTimestamp(goal.deadline, null),
      totalSteps: totalSteps,
      currentStep: Math.round(clampNumber(goal.currentStep, 0, totalSteps, 0)),
      steps: steps,
      stat: VALID_STATS[goal.stat] ? goal.stat : 'str',
      xp: Math.round(clampNumber(goal.xp, 0, 100000, 30)),
      gold: Math.round(clampNumber(goal.gold, 0, 100000, 0)),
      dmg: Math.round(clampNumber(goal.dmg, 0, 100, 5)),
      statBonus: Math.round(clampNumber(goal.statBonus, 0, 1000, 1)),
      completed: goal.completed === true,
      failed: goal.failed === true,
      createdAt: safeTimestamp(goal.createdAt, Date.now()),
      lastStepAt: safeTimestamp(goal.lastStepAt, null)
    };
  }

  function sanitizeStrongholds(input, catalog) {
    var STAGES = { ok: true, worn: true, ruin: true };
    var TIER_RE = /^t[1-7]$/;
    function sanitizeGarrisonStacks(arr) {
      var out = [];
      if (!Array.isArray(arr)) return out;
      arr.forEach(function(u) {
        if (!u || typeof u !== 'object' || typeof u.tier !== 'string' || !TIER_RE.test(u.tier)) return;
        var count = Math.round(clampNumber(u.count, 0, 1e6, 0));
        for (var i = 0; i < out.length; i++) {
          if (out[i].tier === u.tier) { out[i].count = Math.min(1e6, out[i].count + count); return; }
        }
        if (out.length < 7) out.push({ tier: u.tier, count: count });
      });
      return out;
    }
    function sanitizeBuildingMap(map) {
      var defs = (catalog && catalog.BUILDINGS && typeof catalog.BUILDINGS === 'object') ? catalog.BUILDINGS : null;
      var src = (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
      var out = {}, count = 0;
      Object.keys(src).forEach(function(id) {
        if (defs ? !Object.prototype.hasOwnProperty.call(defs, id) : !/^[a-z]{2}\d{1,2}$/.test(id)) return;
        if (count >= 20) return;
        var b = src[id];
        if (!b || typeof b !== 'object') return;
        count++;
        if (b.built !== true) { out[id] = { built: false, corruptionStage: 'ok', debtDays: 0 }; return; }
        out[id] = {
          built: true,
          builtAt: safeTimestamp(b.builtAt, null),
          corruptionStage: STAGES[b.corruptionStage] ? b.corruptionStage : 'ok',
          debtDays: Math.round(clampNumber(b.debtDays, 0, 365, 0))
        };
      });
      return out;
    }
    var defs = (catalog && Array.isArray(catalog.STRONGHOLDS)) ? catalog.STRONGHOLDS : null;
    if (!defs) {
      defs = [];
      for (var fi = 1; fi <= 20; fi++) defs.push({ id: 'sh' + (fi < 10 ? '0' : '') + fi });
    }
    var byId = Object.create(null);
    (Array.isArray(input) ? input : []).forEach(function(s) {
      if (s && typeof s === 'object' && typeof s.id === 'string') byId[s.id] = s;
    });
    var catIds = Object.create(null);
    defs.forEach(function(d) { if (d && typeof d.id === 'string') catIds[d.id] = true; });
    return defs.map(function(def, di) {
      if (!def || typeof def.id !== 'string') return null;
      var s = Object.prototype.hasOwnProperty.call(byId, def.id) ? byId[def.id] : null;
      if (!s && Array.isArray(input)) {
        var legacy = input[di]; // fallback: легаси-id sh5..sh20 мимо каталога — только если номер совпадает с позицией (чужой/мусор id не матчится)
        var lm = legacy && typeof legacy === 'object' && typeof legacy.id === 'string' ? /^sh(\d{1,2})$/.exec(legacy.id) : null;
        if (lm && Number(lm[1]) === di + 1) s = legacy;
      }
      if (!s) s = {};
      var corr = (s.corruption && typeof s.corruption === 'object') ? s.corruption : {};
      return {
        id: def.id,
        captured: s.captured === true,
        garrison: sanitizeGarrisonStacks(s.garrison),
        buildings: sanitizeBuildingMap(s.buildings),
        corruption: {
          stage: STAGES[corr.stage] ? corr.stage : 'ok',
          debtDays: Math.round(clampNumber(corr.debtDays, 0, 365, 0))
        }
      };
    }).filter(Boolean);
  }

  function sanitizeArmy(input) {
    var TIER_KEYS = ['t1', 't2', 't3', 't4', 't5', 't6', 't7'];
    var src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
    var unitsSrc = (src.units && typeof src.units === 'object' && !Array.isArray(src.units)) ? src.units : {};
    var units = {};
    TIER_KEYS.forEach(function(t) {
      units[t] = Math.round(clampNumber(unitsSrc[t], 0, 1e6, 0));
    });
    return { units: units, week: Math.round(clampNumber(src.week, 0, 520, 0)) };
  }

  function sanitizeHirePool(input) {
    var src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
    var out = {};
    for (var i = 1; i <= 7; i++) {
      var k = 't' + i;
      out[k] = Math.round(clampNumber(src[k], 0, 1e6, 0));
    }
    return out;
  }
  function sanitizeSiege(input) {
    var src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
    var last = src.lastResult;
    if (!last || typeof last !== 'object' || Array.isArray(last)) {
      last = null;
    } else {
      var clean = {}, lrCount = 0;
      var lrKeys = Object.keys(last);
      for (var li = 0; li < lrKeys.length && lrCount < 16; li++) {
        var lk = lrKeys[li];
        if (!isSafeObjKey(lk)) continue;
        var v = last[lk];
        if (typeof v === 'string') { clean[lk] = sliceSafe(v, 200); lrCount++; }
        else if (typeof v === 'number' && Number.isFinite(v)) { clean[lk] = v; lrCount++; }
        else if (typeof v === 'boolean') { clean[lk] = v; lrCount++; }
      }
      last = lrCount > 0 ? clean : null;
    }
    var assaultDay = (typeof src.assaultDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.assaultDay)) ? src.assaultDay : null;
    var wkSkips = Math.round(clampNumber(src.wkSkips, 0, 1000, 0));
    var wkTaskFails = Math.round(clampNumber(src.wkTaskFails, 0, 1000, 0));
    var wkHonest = Math.round(clampNumber(src.wkHonest, 0, 1000, 0)); // Ф0.1: честные пропуски недели (весят вдвое меньше молчаливых)
    var rams = Math.round(clampNumber(src.rams, 0, 999, 0)); // C4: осадные ресурсы (схема v12) — счётчики, всегда в выходе
    var ladders = Math.round(clampNumber(src.ladders, 0, 999, 0));
    var stance = ['assault', 'defend', 'scout', 'economy'].indexOf(src.stance) >= 0 ? src.stance : null; // Г4: стойка недели
    var approach = ['assault', 'siege', 'trick'].indexOf(src.approach) >= 0 ? src.approach : 'assault'; // P11: подход недели персистентный (схема v14), дефолт — норма «Штурм»
    var out = { week: Math.round(clampNumber(src.week, 1, 520, 1)), lastResult: last, assaultDay: assaultDay, wkSkips: wkSkips, wkTaskFails: wkTaskFails, retriedThisWeek: src.retriedThisWeek === true, rams: rams, ladders: ladders, approach: approach };
    if (src.wkHonest !== undefined) out.wkHonest = wkHonest; // лениво — байт-стабильный раундтрип старых сейвов
    if (src.stance !== undefined) out.stance = stance; // Г4: лениво — байт-стабильный раундтрип сейвов без стойки
    return out;
  }

  // Кампания 3.0, Ф6: состояние c3 (33 узла, 4 героя-сферы, 4 фракции, навыки, наследие, обелиски, номер карты). Невосстановимое (v1–v5 прежних фаз беты) → null: рантайм начнёт карту заново.
  function sanitizeC3(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    var N = 33, DATE = /^\d{4}-\d{2}-\d{2}$/;
    if (input.v !== 7 || typeof input.own !== 'string' || input.own.length !== N || !/^[0-6]+$/.test(input.own) || !isValidDayKey(input.day)) return null;
    function int(v, lo, hi, d) { return Math.round(clampNumber(v, lo, hi, d)); }
    function arr(a, len, lo, hi, d) { var out = []; for (var i = 0; i < len; i++) out.push(int(Array.isArray(a) ? a[i] : d, lo, hi, d)); return out; }
    function arrHalf(a, len, lo, hi, d) { var out = []; for (var i = 0; i < len; i++) { var v = clampNumber(Array.isArray(a) ? a[i] : d, lo, hi, d); out.push(Math.round(v * 2) / 2); } return out; }
    function ids(a) { var o = []; (Array.isArray(a) ? a : []).forEach(function(x) { x = int(x, 0, N - 1, 0); if (o.indexOf(x) < 0 && o.length < 8) o.push(x); }); return o; } // узлы без повторов, ≤ 8
    var src = input, res = (src.res && typeof src.res === 'object') ? src.res : {}, pend = (src.pend && typeof src.pend === 'object') ? src.pend : {};
    var i;
    var lz = (src.lz && typeof src.lz === 'object') ? src.lz : {};
    var heroes = [], towns = [];
    var EXTRA_U = ['t2', 't4', 't6', 't7'];
    for (i = 0; i < 4; i++) {
      var h = (Array.isArray(src.heroes) && src.heroes[i] && typeof src.heroes[i] === 'object') ? src.heroes[i] : {};
      var army = (h.army && typeof h.army === 'object') ? h.army : {};
      var hArmy = { t1: int(army.t1, 0, 1e6, 0), t3: int(army.t3, 0, 1e6, 0), t5: int(army.t5, 0, 1e6, 0) };
      EXTRA_U.forEach(function(k) { if (army[k] !== undefined) hArmy[k] = int(army[k], 0, 1e6, 0); });
      heroes.push({ node: int(h.node, 0, N - 1, 8 * i), lvl: int(h.lvl, 1, 99, 1), xp: int(h.xp, 0, 100000, 0), sk: int(h.sk, 0, 3, 0), army: hArmy });
      var t = (Array.isArray(src.towns) && src.towns[i] && typeof src.towns[i] === 'object') ? src.towns[i] : {};
      var pool = (t.pool && typeof t.pool === 'object') ? t.pool : {}, dw = (t.dw && typeof t.dw === 'object') ? t.dw : {};
      var tPool = { t1: int(pool.t1, 0, 1000, 0), t3: int(pool.t3, 0, 1000, 0), t5: int(pool.t5, 0, 1000, 0) };
      EXTRA_U.forEach(function(k) { if (pool[k] !== undefined) tPool[k] = int(pool[k], 0, 1000, 0); });
      var tDw = { t3: dw.t3 ? 1 : 0, t5: (dw.t3 && dw.t5) ? 1 : 0 };
      if (dw.t2 !== undefined) tDw.t2 = dw.t2 ? 1 : 0;
      if (dw.t4 !== undefined) tDw.t4 = (tDw.t3 && dw.t4) ? 1 : 0;
      if (dw.t6 !== undefined) tDw.t6 = (tDw.t5 && dw.t6) ? 1 : 0;
      if (dw.t7 !== undefined) tDw.t7 = (tDw.t6 && dw.t7) ? 1 : 0;
      var town = { pool: tPool, dw: tDw, hall: int(t.hall, 0, 3, 0) };
      if (t.gar !== undefined) town.gar = int(t.gar, 0, 100000, 40); // ленивое поле
      if (t.th !== undefined) town.th = int(t.th, 0, 3, 0); // 3.5 Э6: Ратуша 0..3
      if (typeof t.bd === 'string' && DATE.test(t.bd) && t.bd === src.day) town.bd = t.bd; // 3.5 Э6: 1 стройка/день на город
      towns.push(town);
    }
    var facs = [];
    for (i = 0; i < 4; i++) {
      var fz = (Array.isArray(src.fac) && src.fac[i] && typeof src.fac[i] === 'object') ? src.fac[i] : {}, sh = [];
      for (var d = 0; d < 7; d++) sh.push(clampNumber(Array.isArray(fz.sh) ? fz.sh[d] : 0, 0, 100, 0));
      var fo = { sh: sh, dead: fz.dead ? 1 : 0, truce: (fz.truce && !fz.dead) ? 1 : 0, lost: ids(fz.lost) };
      if (Array.isArray(fz.pl)) fo.pl = [int(fz.pl[0], 0, 3, 3), int(fz.pl[1], -1, N - 1, -1)]; // 3.5 Э2: план [вид, узел]
      facs.push(fo);
    }
    var truces = 0; facs.forEach(function(f) { if (f.truce) { truces++; if (truces > 1) f.truce = 0; } }); // не больше одного обета
    var log = (Array.isArray(src.log) ? src.log : []).slice(-6).filter(function(e) { return e && typeof e === 'object'; }).map(function(e) {
      return { d: DATE.test(String(e.d)) ? e.d : src.day, t: safeString(e.t, '', 90) };
    });
    var own = src.own; // города (0, 8, 16, 24) могут пасть в осаде ('2'..'5') или стать свободными после гибели фракции ('0'), но не бывают цитаделью ('6'), и ≥ 1 город всегда остаётся у игрока (аудит 2026-12-07 P1)
    var TOWNS = [0, 8, 16, 24], playerTowns = 0;
    TOWNS.forEach(function(c) {
      var ch = own.charAt(c);
      if (ch === '6') { own = own.slice(0, c) + '1' + own.slice(c + 1); ch = '1'; }
      if (ch === '1') playerTowns++;
    });
    var mpVal = int(src.mp, 1, 999, 1);
    if (playerTowns === 0 && !(mpVal >= 2 && src.im && src.imfail && src.done)) own = '1' + own.slice(1);
    var lzOut = { on: lz.on ? 1 : 0, left: int(lz.left, 0, 30, 7) };
    if (isValidDayKey(lz.ld)) lzOut.ld = lz.ld;
    var out = {
      v: 7, gd: int(src.gd, 0, 10, 0), bk: int(src.bk, 0, 11, 0), day: src.day, wk: int(src.wk, 0, 520, 0), idle: int(src.idle, 0, 100000, 0), bc: int(src.bc, 0, 10000000, 0), stk: arr(src.stk, 4, 0, 99, 0), dc: arr(src.dc, 4, 0, 99, 0), ob: arr(src.ob, 4, 0, 2, 0), obb: arr(src.obb, 4, 0, 99, 0), cyc: int(src.cyc, 0, 99, 0), mp: mpVal,
      tasksToday: int(src.tasksToday, 0, 5, 0), deedsToday: int(src.deedsToday, 0, 1000, 0),
      ap: arr(src.ap, 4, 0, 20, 0), apDay: arr(src.apDay, 4, 0, 6, 0), apWeek: arr(src.apWeek, 4, 0, 1000, 0),
      pend: { s: arr(pend.s, 4, 0, 1000, 0), h: arrHalf(pend.h, 4, 0, 50, 0), o: arr(pend.o, 4, 0, 1000, 0) },
      res: { g: int(res.g, 0, 1e9, 0), st: int(res.st, 0, 1e6, 0), kn: int(res.kn, 0, 1e6, 0), wl: int(res.wl, 0, 1e6, 0), in: int(res['in'], 0, 1e6, 0) },
      heroes: heroes, own: own, seen: (typeof src.seen === 'string' && src.seen.length === N && /^[01]+$/.test(src.seen)) ? src.seen : '0'.repeat(N),
      gar: arr(src.gar, N, 0, 100000, 0), towns: towns, fac: facs, sg: arr(src.sg, 4, 0, 10, 0), lz: lzOut, log: log, done: src.done === true
    };
    if (src.lg && typeof src.lg === 'object') {
      out.lg = { g: int(src.lg.g, 0, 2000, 0), hall: arr(src.lg.hall, 4, 0, 1, 0), sk: arr(src.lg.sk, 4, 0, 1, 0), a: int(src.lg.a, 0, 1000, 0), l: arr(src.lg.l, 4, 1, 4, 1) }; // наследие 2.0 — для экрана «Наследие»
      if (Array.isArray(src.lg.th)) out.lg.th = arr(src.lg.th, 4, 0, 1, 0); // 3.5 Э6: Ратуша ≥ 2 → 1 на новую карту
      if (src.lg.ug && typeof src.lg.ug === 'object' && !Array.isArray(src.lg.ug)) { // 3.6 Т6: перенос снаряжения ≥ 2 → 1
        var lgUg = {}, anyLgUg = false;
        ['wpn', 'arm', 'rng', 'bnr'].forEach(function(k) { var v = int(src.lg.ug[k], 0, 1, 0); if (v > 0) { lgUg[k] = v; anyLgUg = true; } });
        if (anyLgUg) out.lg.ug = lgUg;
      }
    }
    if (src.nw === 1) out.nw = 1; // карточка «Новая кампания» не закрыта
    if (src.rest !== undefined) { // объявленный отдых: дни без повторов, ≤ 14
      var seenRest = {}, rest = [];
      (Array.isArray(src.rest) ? src.rest : []).forEach(function(k) { if (typeof k === 'string' && DATE.test(k) && !seenRest[k]) { seenRest[k] = 1; rest.push(k); } });
      rest.sort();
      out.rest = rest.slice(-14); // при переполнении остаются самые поздние (будущие)
    }
    if (typeof src.eot === 'string' && DATE.test(src.eot) && src.eot === src.day) out.eot = src.eot; // «Закончить ход»: только текущий день
    if (src.lib !== undefined) { // день освобождения города: 0 или дата
      out.lib = [0, 1, 2, 3].map(function(k) { var v = Array.isArray(src.lib) ? src.lib[k] : 0; return (typeof v === 'string' && DATE.test(v)) ? v : 0; });
    }
    if (src.fx !== undefined) out.fx = ids(src.fx); // 3.5 Э2: «Укрепить узел» до понедельника
    if (src.wd) out.wd = 1; // 3.5 Э4 «Дозор»: +10 обороны до понедельника
    var ORD_RE = /^(?:(?:march|drill|supply|purge):[0-3]|convoy|watch|raid|muster)$/;
    if (src.ord && typeof src.ord === 'object' && src.ord.d === src.day) { // 3.5 Э4: приказ дня (только текущий день)
      var oo = (Array.isArray(src.ord.o) ? src.ord.o : []).filter(function(x) { return typeof x === 'string' && ORD_RE.test(x); }).slice(0, 3);
      var ok = (typeof src.ord.k === 'string' && ORD_RE.test(src.ord.k)) ? src.ord.k : '';
      if (oo.length === 3 && ok) out.ord = { d: src.day, o: oo, k: ok, n: int(src.ord.n, 0, 9, 0), f: src.ord.f ? 1 : 0, m: int(src.ord.m, 0, 15, 0) };
    }
    if (Array.isArray(src.ev)) { // 3.5 Э4: события на карте (≤ 4 пары [узел, id])
      var evSeen = {}, evOut = [];
      src.ev.forEach(function(p) {
        if (!Array.isArray(p) || p.length < 2 || evOut.length >= 4) return;
        var nid = int(p[0], 0, N - 1, -1), eid = int(p[1], 0, 23, -1);
        if (nid >= 0 && eid >= 0 && !evSeen[nid]) { evSeen[nid] = 1; evOut.push([nid, eid]); }
      });
      if (evOut.length) out.ev = evOut;
    }
    if (src.evu !== undefined) out.evu = int(src.evu, 0, 16777215, 0);
    if (src.evp && typeof src.evp === 'object') out.evp = { s: int(src.evp.s, 0, 3, 0), n: int(src.evp.n, 0, N - 1, 0), id: int(src.evp.id, 0, 23, 0) };
    if (out.mp >= 2 && (src.pact === 'frost' || src.pact === 'tithe' || src.pact === 'duel')) out.pact = src.pact; // Ф7: сезонный пакт Карты 2+
    if (Array.isArray(src.hof) && src.hof.length) { // Ф15: Зал Славы пройденных карт (≤ 8)
      var hof = [];
      src.hof.slice(-8).forEach(function(r) {
        if (!r || typeof r !== 'object') return;
        var item = { mp: int(r.mp, 1, 999, 1), wk: int(r.wk, 1, 520, 1), cyc: int(r.cyc, 0, 99, 0), d: (typeof r.d === 'string' && DATE.test(r.d)) ? r.d : src.day };
        if (r.p === 'frost' || r.p === 'tithe' || r.p === 'duel') item.p = r.p;
        if (typeof r.ti === 'string' && r.ti) item.ti = safeString(r.ti, '', 60); // Т10: титул лучшего героя
        if (r.im) item.im = 1;
        if (r.ct) item.ct = 1;
        hof.push(item);
      });
      if (hof.length) out.hof = hof;
    }
    // 3.6 Total War (Т3–Т4): ленивые поля st (стойки), bs (осады), ed (указы), dp (дипломатия недели)
    if (Array.isArray(src.st)) {
      var ST_OK = Object.assign(Object.create(null), { normal: 1, camp: 1, ambush: 1, raid: 1 });
      var stArr = [0, 1, 2, 3].map(function(i) { var v = src.st[i]; return (typeof v === 'string' && ST_OK[v]) ? v : 'normal'; });
      if (stArr.some(function(v) { return v !== 'normal'; })) out.st = stArr;
    }
    if (src.bs && typeof src.bs === 'object' && !Array.isArray(src.bs)) {
      var bsOut = {}, bsN = 0;
      Object.keys(src.bs).forEach(function(k) {
        if (bsN >= 4) return;
        var nid = parseInt(k, 10), e = src.bs[k];
        if (!(/^\d{1,2}$/.test(k)) || !(nid >= 0 && nid < N) || !e || typeof e !== 'object') return;
        var entry = { h: int(e.h, 0, 3, 0), d: int(e.d, 0, 14, 0), ram: e.ram ? 1 : 0 };
        if (e.eq === 'tower' || e.eq === 'sap') entry.eq = e.eq;
        bsOut[String(nid)] = entry;
        bsN++;
      });
      if (bsN > 0) out.bs = bsOut;
    }
    if (Array.isArray(src.ed)) {
      var ED_OK = Object.assign(Object.create(null), { tax: 1, levy: 1, guard: 1 });
      var edArr = [0, 1, 2, 3].map(function(i) { var v = src.ed[i]; return (typeof v === 'string' && ED_OK[v]) ? v : null; });
      if (edArr.some(Boolean)) out.ed = edArr;
    }
    if (src.dp && typeof src.dp === 'object' && !Array.isArray(src.dp)) {
      var DP_OK = Object.assign(Object.create(null), { sabotage: 1, provoke: 1, exchange: 1, bargain: 1 });
      var dpOut = {}, dpN = 0;
      [0, 1, 2, 3].forEach(function(fi) {
        var v = src.dp[fi];
        if (typeof v === 'string') {
          if (DP_OK[v]) {
            dpOut[fi] = v; dpN++;
          } else if (v.indexOf('+') !== -1) {
            var parts = v.split('+'), seenDp = Object.create(null), cleanParts = [];
            for (var dpi = 0; dpi < parts.length; dpi++) {
              if (DP_OK[parts[dpi]] && !seenDp[parts[dpi]]) { seenDp[parts[dpi]] = 1; cleanParts.push(parts[dpi]); }
            }
            if (cleanParts.length) { dpOut[fi] = cleanParts.join('+'); dpN++; }
          }
        }
      });
      if (dpN > 0) out.dp = dpOut;
    }
    if (src.dp2) out.dp2 = 1;
    if (src.ug && typeof src.ug === 'object' && !Array.isArray(src.ug)) { // 3.6 Т6: Арсенал войск (wpn/arm/rng/bnr 0..3)
      var ugOut = {}, ugN = 0;
      ['wpn', 'arm', 'rng', 'bnr'].forEach(function(k) {
        var v = int(src.ug[k], 0, 3, 0);
        if (v > 0) { ugOut[k] = v; ugN++; }
      });
      if (ugN > 0) out.ug = ugOut;
    }
    if (Array.isArray(src.ux)) { // 3.6 Т7: опыт ветеранства полков по героям и тирам (t1..t7: 0..24)
      var uxAny = false;
      var uxOut = [0, 1, 2, 3].map(function(i) {
        var obj = {}, srcH = src.ux[i];
        if (srcH && typeof srcH === 'object' && !Array.isArray(srcH)) {
          ['t1', 't2', 't3', 't4', 't5', 't6', 't7'].forEach(function(tk) {
            var v = int(srcH[tk], 0, 24, 0);
            if (v > 0) { obj[tk] = v; uxAny = true; }
          });
        }
        return obj;
      });
      if (uxAny) out.ux = uxOut;
    }
    if (Array.isArray(src.ud)) { // 3.6 Т7: муштра дня по героям (только текущий день)
      var udAny = false;
      var udOut = [0, 1, 2, 3].map(function(i) {
        var v = src.ud[i];
        if (typeof v === 'string' && DATE.test(v) && v === src.day) { udAny = true; return v; }
        return 0;
      });
      if (udAny) out.ud = udOut;
    }
    // 3.7 Grand Campaign Total War (Т10–Т13): ленивые поля tr (черты), tc (счётчики черт), sc (разведка недели), trd (торговые пути), mc (лагерь наёмников)
    if (Array.isArray(src.tr)) {
      var TR_OK = Object.assign(Object.create(null), { siege_master: 1, flanker: 1, frugal: 1, oathkeeper: 1, unbroken: 1, guardian: 1 });
      var trAny = false;
      var trOut = [0, 1, 2, 3].map(function(i) {
        var arrH = Array.isArray(src.tr[i]) ? src.tr[i] : [], seenT = Object.create(null), resH = [];
        arrH.forEach(function(t) { if (typeof t === 'string' && TR_OK[t] && !seenT[t] && resH.length < 3) { seenT[t] = 1; resH.push(t); trAny = true; } });
        return resH;
      });
      if (trAny) out.tr = trOut;
    }
    if (Array.isArray(src.tc)) {
      var tcAny = false;
      var tcOut = [0, 1, 2, 3].map(function(i) {
        var o = {}, sH = src.tc[i];
        if (sH && typeof sH === 'object' && !Array.isArray(sH)) {
          ['sg', 'fl'].forEach(function(k) { var v = int(sH[k], 0, 99, 0); if (v > 0) { o[k] = v; tcAny = true; } });
        }
        return o;
      });
      if (tcAny) out.tc = tcOut;
    }
    if (Array.isArray(src.sc)) {
      var seenSc = {}, scOut = [];
      src.sc.forEach(function(v) {
        var n = Math.floor(Number(v));
        if (Number.isFinite(n) && n >= 0 && n < N && !seenSc[n]) { seenSc[n] = 1; scOut.push(n); }
      });
      scOut.sort(function(a, b) { return a - b; });
      if (scOut.length) out.sc = scOut;
    }
    if (Array.isArray(src.trd)) {
      var TRD_OK = Object.assign(Object.create(null), { '0-1': 1, '1-2': 1, '2-3': 1, '3-0': 1 });
      var seenTrd = Object.create(null), trdOut = [];
      src.trd.forEach(function(id) { if (typeof id === 'string' && TRD_OK[id] && !seenTrd[id]) { seenTrd[id] = 1; trdOut.push(id); } });
      if (trdOut.length) out.trd = trdOut;
    }
    if (src.mc && typeof src.mc === 'object' && !Array.isArray(src.mc)) {
      var mn = int(src.mc.n, 0, N - 1, -1), mi = int(src.mc.i, 0, 3, -1);
      if (mn >= 0 && mi >= 0) out.mc = { n: mn, i: mi };
    }
    var deb = int(src.deb, 0, 7, 0); // 3.8 Хардкор: дней невыплаченного жалования армии (ленивое)
    if (deb > 0) out.deb = deb;
    // 3.9: припасы героев (sup: [0..3]*4, ленивое), гарнизоны городов (tg: [army|null]*4, ленивое), полевые припасы (ws: [ids]*4, ленивое)
    if (Array.isArray(src.sup)) {
      var supOut = [3, 3, 3, 3], supAny = false;
      for (var si = 0; si < 4; si++) {
        var sv = int(src.sup[si], 0, 3, 3);
        supOut[si] = sv;
        if (sv < 3) supAny = true;
      }
      if (supAny) out.sup = supOut;
    }
    if (Array.isArray(src.tg)) {
      var tgOut = [null, null, null, null], tgAny = false;
      var TG_KEYS = ['t1', 't2', 't3', 't4', 't5', 't6', 't7'];
      for (var gi = 0; gi < 4; gi++) {
        var gsrc = src.tg[gi];
        if (gsrc && typeof gsrc === 'object' && !Array.isArray(gsrc)) {
          var gobj = {}, gHas = false;
          TG_KEYS.forEach(function(tk) {
            var v = int(gsrc[tk], 0, 99999, 0);
            if (v > 0) { gobj[tk] = v; gHas = true; }
          });
          if (gHas) { tgOut[gi] = gobj; tgAny = true; }
        }
      }
      if (tgAny) out.tg = tgOut;
    }
    if (Array.isArray(src.ws)) {
      var WS_OK = Object.assign(Object.create(null), { bolts: 1, counter: 1, aegis: 1, train: 1 });
      var wsOut = [[], [], [], []], wsAny = false;
      for (var wi = 0; wi < 4; wi++) {
        var wsrc = Array.isArray(src.ws[wi]) ? src.ws[wi] : [];
        for (var wj = 0; wj < wsrc.length && wsOut[wi].length < 2; wj++) {
          if (typeof wsrc[wj] === 'string' && WS_OK[wsrc[wj]]) { wsOut[wi].push(wsrc[wj]); wsAny = true; }
        }
      }
      if (wsAny) out.ws = wsOut;
    }
    // 3.10: Ранения (wn), Шрамы (sc2), Ветки (sp), Немезиды (nem), Кризисы (crs/crsd), Присяга полка (po), Залпы Помодоро (pb), Кровавый контракт (kcon) — строго ленивые
    if (Array.isArray(src.wn)) {
      var WN_OK = Object.assign(Object.create(null), { concuss: 1, shaken: 1, lame: 1 }), wnOut = [null, null, null, null], wnAny = false;
      for (var wni = 0; wni < 4; wni++) {
        var wObj = src.wn[wni];
        if (wObj && typeof wObj === 'object' && typeof wObj.id === 'string' && WN_OK[wObj.id]) {
          var wd = int(wObj.d, 1, 5, 1), wneed = int(wObj.need, 1, 3, 2);
          wnOut[wni] = { id: wObj.id, d: wd, need: wneed }; wnAny = true;
        }
      }
      if (wnAny) out.wn = wnOut;
    }
    if (Array.isArray(src.sc2)) {
      var SC_OK = Object.assign(Object.create(null), { fearless: 1, bane: 1 }), sc2Out = [null, null, null, null], sc2Any = false;
      for (var sci = 0; sci < 4; sci++) if (typeof src.sc2[sci] === 'string' && SC_OK[src.sc2[sci]]) { sc2Out[sci] = src.sc2[sci]; sc2Any = true; }
      if (sc2Any) out.sc2 = sc2Out;
    }
    if (Array.isArray(src.sp)) {
      var spOut = [null, null, null, null], spAny = false;
      for (var spi = 0; spi < 4; spi++) if (src.sp[spi] === 'a' || src.sp[spi] === 'b') { spOut[spi] = src.sp[spi]; spAny = true; }
      if (spAny) out.sp = spOut;
    }
    if (src.nem && typeof src.nem === 'object' && !Array.isArray(src.nem)) {
      var MUT_OK = Object.assign(Object.create(null), { iron: 1, dread: 1, reaver: 1 }), nemOut = {}, nemCnt = 0;
      Object.keys(src.nem).forEach(function(nk) {
        if (nemCnt >= 4 || !/^\d{1,2}$/.test(nk)) return;
        var nid = parseInt(nk, 10), nv = src.nem[nk];
        if (!(nid >= 0 && nid < N) || !nv || typeof nv !== 'object') return;
        var nf = int(nv.f, 0, 3, -1);
        if (nf < 0 || typeof nv.mut !== 'string' || !MUT_OK[nv.mut]) return;
        nemOut[String(nid)] = { f: nf, mut: nv.mut, lvl: int(nv.lvl, 1, 3, 1), gold: int(nv.gold, 15, 150, 35) };
        nemCnt++;
      });
      if (nemCnt > 0) out.nem = nemOut;
    }
    if (src.crs && typeof src.crs === 'object' && !Array.isArray(src.crs)) {
      var CRS_OK = Object.assign(Object.create(null), { black_winter: 1, shadow_tide: 1, famine_year: 1 });
      if (typeof src.crs.id === 'string' && CRS_OK[src.crs.id]) {
        var cl = int(src.crs.left, 1, 3, 1);
        out.crs = { id: src.crs.id, left: cl };
      }
    }
    if (src.crsd) out.crsd = 1;
    if (src.po && typeof src.po === 'object' && !Array.isArray(src.po)) {
      var poh = int(src.po.h, 0, 3, -1), pot = src.po.tier, pocid = int(src.po.cid, 1, 1e9, 0);
      var PO_TIERS = Object.assign(Object.create(null), { t1: 1, t2: 1, t3: 1, t4: 1, t5: 1, t6: 1, t7: 1 });
      if (poh >= 0 && typeof pot === 'string' && PO_TIERS[pot] && pocid > 0) {
        out.po = { h: poh, tier: pot, cid: pocid, cname: safeString(src.po.cname, 'Дело', 42), miss: int(src.po.miss, 0, 3, 0) };
        if (typeof src.po.okDay === 'string' && DAY_KEY_RE.test(src.po.okDay)) out.po.okDay = src.po.okDay;
      }
    }
    var pb = int(src.pb, 0, 2, 0);
    if (pb > 0) out.pb = pb;
    if (src.kcon && typeof src.kcon === 'object' && !Array.isArray(src.kcon)) {
      var kcf = int(src.kcon.f, 0, 3, -1), kcw = int(src.kcon.wk, 0, 999, 0);
      if (kcf >= 0) {
        var kc = { f: kcf, done: int(src.kcon.done, 0, 3, 0), wk: kcw };
        if (src.kcon.fin) kc.fin = 1;
        out.kcon = kc;
      }
    }
    // 3.12: ленивые поля Биом карты (Карты 2+) и счётчик поверженных Немезид
    var BIO_OK = Object.assign(Object.create(null), { frost_march: 1, shattered: 1, iron_bastion: 1 });
    if (out.mp >= 2 && typeof src.bio === 'string' && BIO_OK[src.bio]) out.bio = src.bio;
    var nemk = int(src.nemk, 0, 999, 0);
    if (nemk > 0) out.nemk = nemk;
    // 3.19 + 3.21: Мана Дисциплины (mpw 0..6 с Короной Архонта, mpd, hst) — строго до mw/dom ради байт-стабильного раундтрипа c3-guards
    var mpw = int(src.mpw, 0, 6, 0);
    if (mpw > 0) out.mpw = mpw;
    if (typeof src.mpd === 'string' && DAY_KEY_RE.test(src.mpd) && src.mpd === out.day) out.mpd = src.mpd;
    var hst = int(src.hst, 0, 15, 0);
    if (hst > 0) out.hst = hst;
    // 3.13: ленивые поля Зеркала Порока (mw, amb, dom, mww), Живой Фокус-осады (fs, fsb) и Призрака Прошлого Себя (lw, gh, ghw)
    if (Array.isArray(src.mw) && src.mw.length === 4) {
      var mwOut = [], anyMw = false;
      for (var mwf = 0; mwf < 4; mwf++) {
        var rowM = Array.isArray(src.mw[mwf]) ? src.mw[mwf] : [];
        var cleanRow = [];
        for (var mwd = 0; mwd < 7; mwd++) {
          var mv = Math.round(clampNumber(rowM[mwd], 0, 99, 0) * 10) / 10;
          if (mv > 0) anyMw = true;
          cleanRow.push(mv);
        }
        mwOut.push(cleanRow);
      }
      if (anyMw) out.mw = mwOut;
    }
    if (src.amb && typeof src.amb === 'object' && !Array.isArray(src.amb)) {
      var ambf = int(src.amb.f, 0, 3, -1), ambw = int(src.amb.wd, 0, 6, -1);
      if (ambf >= 0 && ambw >= 0) out.amb = { f: ambf, wd: ambw, brk: src.amb.brk ? 1 : 0 };
    }
    if (src.dom && typeof src.dom === 'object' && !Array.isArray(src.dom)) {
      var domf = int(src.dom.f, 0, 3, -1);
      if (domf >= 0) out.dom = { f: domf, ok: src.dom.ok ? 1 : 0 };
    }
    var mww = int(src.mww, 0, 127, 0);
    if (mww > 0) out.mww = mww;
    if (src.fs && typeof src.fs === 'object' && !Array.isArray(src.fs)) {
      var fsn = int(src.fs.n, 0, N - 1, -1), fsh = int(src.fs.h, 0, 3, -1);
      var fsend = toFiniteNum(src.fs.end), fsdur = int(src.fs.dur, 60, 7200, 1500);
      if (fsn >= 0 && fsh >= 0 && Number.isFinite(fsend) && fsend > 0 && fsend < 8.64e15) {
        out.fs = { n: fsn, h: fsh, cid: int(src.fs.cid, 0, 1e9, 0), cname: safeString(src.fs.cname, 'Осада', 32), end: Math.round(fsend), dur: fsdur, brk: int(src.fs.brk, 0, 3, 0) };
        if (src.fs.sp !== undefined) out.fs.sp = int(src.fs.sp, -1, 3, -1);
        if (typeof src.fs.hit === 'number' && Number.isFinite(src.fs.hit) && src.fs.hit > 0) out.fs.hit = int(src.fs.hit, 0, 100000, 0);
      }
    }
    var fsb = int(src.fsb, 0, N - 1, -1);
    if (src.fsb !== undefined && src.fsb !== null && fsb >= 0) out.fsb = fsb;
    if (typeof src.fsd === 'string' && DAY_KEY_RE.test(src.fsd) && src.fsd === out.day) out.fsd = src.fsd;
    if (Array.isArray(src.lw) && src.lw.length) {
      out.lw = src.lw.slice(0, 12).map(function(v) { return int(v, 0, 5, 0); });
    }
    if (src.gh && typeof src.gh === 'object' && !Array.isArray(src.gh)) {
      var gmp = int(src.gh.mp, 1, 999, 1), gwk = int(src.gh.wk, 1, 52, 12), ghH = int(src.gh.h, 0, 3, 0);
      var gpow = int(src.gh.pow, 20, 50000, 60);
      var gArmy = {}, gaSrc = (src.gh.army && typeof src.gh.army === 'object') ? src.gh.army : {};
      ['t1', 't2', 't3', 't4', 't5', 't6', 't7'].forEach(function(tk) {
        var cnt = int(gaSrc[tk], 0, 999, 0);
        if (cnt > 0) gArmy[tk] = cnt;
      });
      if (!Object.keys(gArmy).length) gArmy.t1 = 10;
      var glw = Array.isArray(src.gh.lw) ? src.gh.lw.slice(0, 12).map(function(v) { return int(v, 0, 5, 0); }) : [];
      out.gh = { mp: gmp, wk: gwk, h: ghH, army: gArmy, pow: gpow, lw: glw, pillar: safeString(src.gh.pillar, '', 28), beaten: src.gh.beaten ? 1 : 0 };
      if (src.gh.nr && typeof src.gh.nr === 'object' && !Array.isArray(src.gh.nr)) {
        var gnr = {};
        ['t1', 't2', 't3', 't4', 't5', 't6', 't7'].forEach(function(tk) {
          var nm = safeString(src.gh.nr[tk], '', 24);
          if (nm) gnr[tk] = nm;
        });
        if (Object.keys(gnr).length) out.gh.nr = gnr;
      }
    }
    var ghw = int(src.ghw, 0, 999, 0);
    if (ghw > 0) out.ghw = ghw;
    var cb = int(src.cb, 0, 31, 0); // 3.14.2: битовая маска подготовки штурма Цитадели (4/5) — ленивая (0 B до 4/5)
    if (cb > 0) out.cb = cb;
    if (src.cap && typeof src.cap === 'object' && !Array.isArray(src.cap)) {
      var ch = int(src.cap.h, 0, 3, -1), cto = int(src.cap.to, 0, 3, 0);
      var crt = (Array.isArray(src.cap.rt) ? src.cap.rt : []).slice(0, 4).map(function(v) { return int(v, 0, N - 1, -1); }).filter(function(v) { return v >= 0; });
      if (ch >= 0 && crt.length) {
        if (cto === ch) cto = ch === 0 ? 1 : 0;
        out.cap = { h: ch, n: int(src.cap.n, 0, N - 1, crt[0]), rt: crt, st: int(src.cap.st, 0, crt.length - 1, 0), left: int(src.cap.left, 1, 7, 1), to: cto };
      }
    }
    if (src.capd) out.capd = 1;
    // 3.15 Волна 1: механический Данжн Мастер 3.0 (доверие dtr — отдельно от черт tr, вектор dst, доктрина doc, исход плена sf, ультиматум ult)
    var dtrSrc = Array.isArray(src.dtr) ? src.dtr
      : (Array.isArray(src.tr) && src.tr.some(function(v) { return typeof v === 'number'; }) ? src.tr : null);
    if (dtrSrc) {
      var dtrOut = [0, 1, 2, 3].map(function(i) { return typeof dtrSrc[i] === 'number' ? int(dtrSrc[i], -3, 3, 0) : 0; });
      if (dtrOut.some(Boolean)) out.dtr = dtrOut;
    }
    if (Array.isArray(src.dst) && src.dst.length === 3) {
      var dstOut = src.dst.map(function(v) { return int(v, 0, 99, 0); });
      if (dstOut.some(Boolean)) out.dst = dstOut;
    }
    if (src.doc === 'iron' || src.doc === 'guile' || src.doc === 'vow') out.doc = src.doc;
    if (src.sf === 'i' || src.sf === 'e' || src.sf === 'x') out.sf = src.sf;
    if (src.ult && typeof src.ult === 'object' && !Array.isArray(src.ult)) {
      var uh = int(src.ult.h, 0, 3, -1), ul = int(src.ult.left, 1, 3, 0);
      if (uh >= 0 && ul > 0) out.ult = { h: uh, left: ul };
    }
    // 3.16 Волна 2: Сделки с Пороками (brg/brgd/brgp), Последний приказ (brk/co/ugt), Чёрные обозы (bcv), Пограничный Пакт (bp)
    var BRG_OK = Object.assign(Object.create(null), { sloth: 1, distract: 1, gloom: 1, estrange: 1 });
    if (src.brg && typeof src.brg === 'object' && !Array.isArray(src.brg) && typeof src.brg.id === 'string' && BRG_OK[src.brg.id]) {
      var bLeft = int(src.brg.left, 1, 7, 0);
      if (bLeft > 0) {
        out.brg = { id: src.brg.id, left: bLeft };
        if (typeof src.brg.due === 'number' && Number.isFinite(src.brg.due) && src.brg.due > 0) out.brg.due = int(src.brg.due, 10, 500, 100);
      }
    }
    if (src.brgd) out.brgd = 1;
    if (src.brgp) out.brgp = 1;
    var brk = int(src.brk, 0, N - 1, -1);
    if (src.brk !== undefined && src.brk !== null && brk >= 0) out.brk = brk;
    var CO_OK = Object.assign(Object.create(null), { hold: 1, burn: 1, underground: 1 });
    if (Array.isArray(src.co) && src.co.length === 4) {
      var coOut = src.co.map(function(v) { return (typeof v === 'string' && CO_OK[v]) ? v : null; });
      if (coOut.some(Boolean)) out.co = coOut;
    }
    var ugt = int(src.ugt, 0, 15, 0);
    if (ugt > 0) out.ugt = ugt;
    if (src.bcv && typeof src.bcv === 'object' && !Array.isArray(src.bcv)) {
      var bf = int(src.bcv.f, 0, 3, -1);
      var brt = (Array.isArray(src.bcv.rt) ? src.bcv.rt : []).slice(0, 4).map(function(v) { return int(v, 0, N - 1, -1); }).filter(function(v) { return v >= 0; });
      if (bf >= 0 && brt.length && !out.done && !(out.fac[bf] && out.fac[bf].dead)) out.bcv = { f: bf, rt: brt, st: int(src.bcv.st, 0, brt.length - 1, 0), left: int(src.bcv.left, 1, 3, 1) };
    }
    if (src.bp && typeof src.bp === 'object' && !Array.isArray(src.bp)) {
      var bpp = int(src.bp.p, 0, 3, -1);
      if (bpp >= 0) out.bp = { p: bpp, a: src.bp.on || out.dc[bpp] ? 1 : 0, b: src.bp.on || out.dc[(bpp + 1) % 4] ? 1 : 0, on: src.bp.on ? 1 : 0 };
    }
    // 3.17 Волна 3: Именные полки (nr), Стена Павших (wf), Тризна (trzn), Тень Поверенного (ec), Железный Обет (im/imfail)
    if (Array.isArray(src.nr)) {
      var nrOut = [], nrSeen = Object.create(null);
      src.nr.slice(0, 4).forEach(function(r) {
        if (!r || typeof r !== 'object' || !/^t[1-7]$/.test(String(r.tier || ''))) return;
        var nh = int(r.h, 0, 3, -1), nm = safeString(r.name, '', 24);
        if (nh < 0 || !nm) return;
        var nk = nh + ':' + r.tier;
        if (nrSeen[nk]) return;
        nrSeen[nk] = true;
        var it = { h: nh, tier: r.tier, name: nm, motto: safeString(r.motto, '', 24), b: int(r.b, 0, 999, 0) };
        if (typeof r.cid === 'number' && Number.isFinite(r.cid) && r.cid > 0) it.cid = int(r.cid, 1, 1e9, 0);
        nrOut.push(it);
      });
      if (nrOut.length) out.nr = nrOut;
    }
    if (Array.isArray(src.wf)) {
      var wfOut = [];
      src.wf.slice(0, 6).forEach(function(w) {
        if (!w || typeof w !== 'object' || !/^t[1-7]$/.test(String(w.tier || ''))) return;
        var wn = safeString(w.name, '', 24);
        if (!wn) return;
        var wd = (typeof w.day === 'string' && DAY_KEY_RE.test(w.day)) ? w.day : out.day;
        var it2 = { name: wn, tier: w.tier, node: int(w.node, 0, N - 1, 0), day: wd };
        if (typeof w.cid === 'number' && Number.isFinite(w.cid) && w.cid > 0) it2.cid = int(w.cid, 1, 1e9, 0);
        wfOut.push(it2);
      });
      if (wfOut.length) out.wf = wfOut;
    }
    if (src.trzn && typeof src.trzn === 'object' && !Array.isArray(src.trzn) && /^t[1-7]$/.test(String(src.trzn.tier || ''))) {
      var th = int(src.trzn.h, 0, 3, -1), tl = int(src.trzn.left, 1, 3, 0), tn = safeString(src.trzn.name, '', 24);
      if (th >= 0 && tl > 0 && tn) out.trzn = { h: th, tier: src.trzn.tier, name: tn, cid: int(src.trzn.cid, 0, 1e9, 0), left: tl };
      if (out.trzn && src.trzn.motto) {
        out.trzn.motto = safeString(src.trzn.motto, '', 24);
        out.trzn.b = int(src.trzn.b, 0, 999, 0);
      }
    }
    if (typeof src.ec === 'number' && Number.isFinite(src.ec) && src.ec >= 0) out.ec = int(src.ec, 0, 520, 0);
    if (src.im && out.mp >= 2) out.im = 1;
    if (src.imfail && out.mp >= 2) out.imfail = 1;
    var victory = src.victory;
    if (out.done && !out.imfail && victory && Number.isInteger(victory.wk) &&
        victory.wk >= 1 && victory.wk <= out.wk + 1 && typeof victory.d === 'string' &&
        DATE.test(victory.d) && victory.d <= out.day && Number.isFinite(Date.parse(victory.d)) &&
        new Date(victory.d).toISOString().slice(0, 10) === victory.d) {
      out.victory = { wk: victory.wk, d: victory.d };
    }
    if (Array.isArray(src.tdn)) {
      var tdnArr = [0, 1, 2, 3].map(function(i) { return int(src.tdn[i], 0, 2, 0); });
      if (tdnArr.some(Boolean)) out.tdn = tdnArr;
    }
    if (src.opd === 1) out.opd = 1;
    var op = src.op;
    if (op && !out.done && Number.isInteger(op.h) && op.h >= 0 && op.h < 4 &&
        Number.isInteger(op.n) && op.n >= 0 && op.n < out.own.length &&
        (op.k === 'raid' || op.k === 'breach') && out.own.charAt(op.n) !== '1' &&
        (out.gar[op.n] > 0 || out.own.charAt(op.n) !== '0')) {
      out.op = { h: op.h, n: op.n, k: op.k };
      if (op.a === 1) out.op.a = 1;
    }
    // 3.20. Не округлять и не зажимать мусор до готового проекта.
    if (Array.isArray(src.rd) && src.rd.length === 4) {
      var ranks = [0, 1, 2, 3].map(function(i) {
        var v = src.rd[i];
        return Number.isInteger(v) && v >= 0 && v <= 4 ? v : 0;
      });
      if (ranks.some(Boolean)) {
        out.rd = ranks;
        var mask = 0;
        ranks.forEach(function(rank, i) {
          if (rank > 0 && rank <= 2 && out.dc[i] > 0 && Number.isInteger(src.rdm) &&
              src.rdm > 0 && src.rdm <= 15 && (src.rdm & (1 << i))) mask |= 1 << i;
        });
        if (mask) out.rdm = mask;
      }
    }
    // 3.19: Первая глава (ch1), Эстафета полков (rly), Личные рекорды карты (rec) — строго ленивые
    if (src.ch1 && typeof src.ch1 === 'object' && !Array.isArray(src.ch1)) {
      var c1sp = int(src.ch1.sp, 0, 3, -1), c1st = int(src.ch1.st, 1, 3, 0);
      if (c1sp >= 0 && c1st >= 1) {
        var c1o = { sp: c1sp, st: c1st };
        if (src.ch1.p === 'hold' || src.ch1.p === 'push') c1o.p = src.ch1.p;
        if (src.ch1.w) c1o.w = 1;
        out.ch1 = c1o;
      }
    }
    var rly = int(src.rly, 0, 15, 0);
    if (rly > 0) out.rly = rly;
    if (src.rec && typeof src.rec === 'object' && !Array.isArray(src.rec)) {
      var recO = {};
      var rm1 = int(src.rec.m1, 1, 521, 0), rb1 = int(src.rec.b1, 1, 521, 0);
      if (rm1 > 0) recO.m1 = rm1;
      if (rb1 > 0) recO.b1 = rb1;
      if (recO.m1 || recO.b1) out.rec = recO;
    }
    // 3.21: Перки героев (hp), эволюция ульт (ue), полевые реликвии (eq, bag), свитки школ (sc), дневная логистика (hpd) — строго ленивые
    var PERK_OK = Object.assign(Object.create(null), { log: 1, med: 1, arc: 1, sgm: 1, ldr: 1, flk: 1, sup: 1, vgr: 1 });
    if (Array.isArray(src.hp) && src.hp.length === 4) {
      var hpAny = false;
      var hpOut = [0, 1, 2, 3].map(function(i) {
        var lvl = (out.heroes[i] && out.heroes[i].lvl) || 1;
        var cap = (lvl >= 2 ? 1 : 0) + (lvl >= 4 ? 1 : 0) + (lvl >= 6 ? 1 : 0);
        var arr = Array.isArray(src.hp[i]) ? src.hp[i] : [];
        var seenP = Object.create(null), res = [];
        for (var pi = 0; pi < arr.length && res.length < cap; pi++) {
          var pk = arr[pi];
          if (typeof pk === 'string' && PERK_OK[pk] && !seenP[pk]) { seenP[pk] = 1; res.push(pk); }
        }
        if (res.length) hpAny = true;
        return res;
      });
      if (hpAny) out.hp = hpOut;
    }
    if (Array.isArray(src.ue) && src.ue.length === 4) {
      var ueOut = [0, 1, 2, 3].map(function(i) {
        var lvl = (out.heroes[i] && out.heroes[i].lvl) || 1;
        var v = src.ue[i];
        return (lvl >= 4 && (v === 'a' || v === 'b')) ? v : null;
      });
      if (ueOut.some(Boolean)) out.ue = ueOut;
    }
    var RELIC_SLOT = Object.assign(Object.create(null), { std: 0, axe: 0, bow: 0, aeg: 0, scep: 0, fang: 0, orb: 1, seal: 1, horn: 1, chal: 1, lens: 1, bell: 1 });
    var usedRelics = Object.create(null);
    if (Array.isArray(src.eq) && src.eq.length === 4) {
      var eqAny = false;
      var eqOut = [0, 1, 2, 3].map(function(i) {
        var pair = Array.isArray(src.eq[i]) ? src.eq[i] : [];
        return [0, 1].map(function(sl) {
          var id = pair[sl];
          if (typeof id === 'string' && RELIC_SLOT[id] === sl && !usedRelics[id]) {
            usedRelics[id] = 1; eqAny = true; return id;
          }
          return null;
        });
      });
      if (eqAny) out.eq = eqOut;
    }
    if (Array.isArray(src.bag) && src.bag.length) {
      var bagOut = [];
      for (var bi = 0; bi < src.bag.length && bagOut.length < 8; bi++) {
        var rid = src.bag[bi];
        if (typeof rid === 'string' && RELIC_SLOT[rid] !== undefined && !usedRelics[rid]) {
          usedRelics[rid] = 1; bagOut.push(rid);
        }
      }
      if (bagOut.length) out.bag = bagOut;
    }
    var scr = int(src.scr, 0, 15, 0);
    if (scr > 0) out.scr = scr;
    var hpd = int(src.hpd, 0, 15, 0);
    if (hpd > 0) out.hpd = hpd;
    return out;
  }

  function sanitizeSeason(input, todayKey) {
    var src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
    var num = Math.round(clampNumber(src.num, 1, 999, 1));
    var start = (typeof src.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.start)) ? src.start : (todayKey || '2000-01-01');
    var snap = (src.snapshot && typeof src.snapshot === 'object' && !Array.isArray(src.snapshot)) ? src.snapshot : {};
    var crownBonus = Math.round(clampNumber(src.crownBonus, 0, 5, 0));
    var snapshot = {
      totalXp: Math.round(clampNumber(snap.totalXp, 0, 1e12, 0)),
      gold: Math.round(clampNumber(snap.gold, 0, 1e12, 0)),
      captured: Math.round(clampNumber(snap.captured, 0, 20, 0)),
      completions: Math.round(clampNumber(snap.completions, 0, 1e9, 0)),
      level: Math.round(clampNumber(snap.level, 1, 1000, 1))
    };
    var EDICTS = ['tax', 'levy', 'order'];
    function provObj(srcObj, valFn) { // Г4: ключи '1'..'4', ≤4 записей
      var out = {};
      var s = (srcObj && typeof srcObj === 'object' && !Array.isArray(srcObj)) ? srcObj : {};
      Object.keys(s).filter(function(k) { return ['1', '2', '3', '4'].indexOf(k) >= 0; }).slice(0, 4).forEach(function(k) {
        var v = valFn(s[k]);
        if (v !== null && v !== undefined) out[k] = v;
      });
      return out;
    }
    var edicts = provObj(src.edicts, function(v) { return EDICTS.indexOf(v) >= 0 ? v : null; });
    var order = provObj(src.order, function(v) { return Math.round(clampNumber(v, 0, 100, 75)); });
    var lastRevoltDay = provObj(src.lastRevoltDay, function(v) { return (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : null; });
    var resource = provObj(src.resource, function(v) { return Math.round(clampNumber(v, 0, 999, 0)); });
    var out = { num: num, start: start, crownBonus: crownBonus, snapshot: snapshot };
    if (src.edicts !== undefined) out.edicts = edicts; // Г4: ленивые поля — только если были во входе (байт-стабильный раундтрип старых сейвов)
    if (src.order !== undefined) out.order = order;
    if (src.lastRevoltDay !== undefined) out.lastRevoltDay = lastRevoltDay;
    if (src.resource !== undefined) out.resource = resource;
    return out;
  }

  // Аудит 2026-10-02 (P0): дневные задания из импорта/облака — по каталогу, не как есть (icon/text рисуются через innerHTML)
  function sanitizeDailyQuests(input, pool) {
    var src = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
    var day = (typeof src.day === 'string' && DAY_KEY_RE.test(src.day)) ? src.day : null;
    var byId = Object.create(null);
    (Array.isArray(pool) ? pool : []).forEach(function(q) { if (q && typeof q.id === 'string') byId[q.id] = q; });
    var quests = [];
    var seen = Object.create(null);
    (Array.isArray(src.quests) ? src.quests : []).forEach(function(q) {
      var id = q && typeof q === 'object' ? q.id : null;
      if (typeof id !== 'string' || !byId[id] || seen[id] || quests.length >= 6) return;
      seen[id] = true;
      quests.push(byId[id]);
    });
    var done = {};
    if (src.done && typeof src.done === 'object' && !Array.isArray(src.done)) {
      Object.keys(byId).forEach(function(id) { if (src.done[id] === true) done[id] = true; });
    }
    var progress = {};
    if (src.progress && typeof src.progress === 'object' && !Array.isArray(src.progress)) {
      ['cards', 'gold', 'hire', 'build', 'quest', 'assault'].forEach(function(k) {
        var n = toFiniteNum(src.progress[k]);
        if (Number.isFinite(n) && n > 0) progress[k] = Math.min(1e9, Math.round(n));
      });
    }
    return { day: day, quests: quests, done: done, progress: progress };
  }

  // Аудит 2026-10-02 (P0): клятва на крови из импорта/облака — только известные поля и типы
  function sanitizeBloodOath(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    if (['active', 'completed', 'failed'].indexOf(input.status) < 0) return null;
    var cardId = toFiniteNum(input.cardId);
    if (!Number.isFinite(cardId) || cardId < 1) return null;
    var requiredDays = Math.round(clampNumber(input.requiredDays, 1, 30, 5));
    return {
      cardId: Math.min(1000000000, Math.round(cardId)),
      cardName: safeString(input.cardName, '', 80),
      streak: Math.round(clampNumber(input.streak, 0, requiredDays, 0)),
      requiredDays: requiredDays,
      status: input.status,
      assignedMonday: (typeof input.assignedMonday === 'string' && DAY_KEY_RE.test(input.assignedMonday)) ? input.assignedMonday : null,
      lastCompletedDay: (typeof input.lastCompletedDay === 'string' && DAY_KEY_RE.test(input.lastCompletedDay)) ? input.lastCompletedDay : null
    };
  }

  return {
    RANK_PROGRESSION: RANK_PROGRESSION,
    EQUIP_SLOTS: EQUIP_SLOTS,
    sanitizeRank: sanitizeRank,
    sanitizeSchedule: sanitizeSchedule,
    sanitizeCard: sanitizeCard,
    sanitizeInventory: sanitizeInventory,
    sanitizeCounter: sanitizeCounter,
    sanitizeHero: sanitizeHero,
    sanitizeGoals: sanitizeGoals,
    sanitizeXpHistory: sanitizeXpHistory,
    sanitizeBossKills: sanitizeBossKills,
    sanitizeGoal: sanitizeGoal,
    sanitizeStrongholds: sanitizeStrongholds,
    sanitizeArmy: sanitizeArmy,
    sanitizeSiege: sanitizeSiege,
    sanitizeHirePool: sanitizeHirePool,
    sanitizeSeason: sanitizeSeason,
    sanitizeC3: sanitizeC3, // Кампания 3.0, Ф6
    sanitizeDailyQuests: sanitizeDailyQuests,
    sanitizeBloodOath: sanitizeBloodOath,
    sanitizeStorm: sanitizeStorm // Г1-5
  };
});
