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
  var EVOLVE_CHIPS = [
    'Поднять планку на 20%',
    'Углубить качество без роста времени',
    'Добавить проверку результата',
    'Перейти на следующий уровень',
    'Предложи эволюцию сразу!'
  ];
  var EVO_Q_KEY = 'nd_evo_q_v1';

  var advisorBusy = false;
  var advisorExpanded = false;
  var lastAdvisorErr = '';
  var cfgEpoch = 0;
  var dmBusy = false;
  var dmReplyOpen = false;
  var dmReplyBusy = false;
  var dmExpanded = false;
  var dmLore = null;
  var dmReqSig = '';
  var dmRetryAfter = 0;
  var forgeEl = null;
  var forgeState = null;
  var evoEl = null;
  var evoPicks = {};
  var keydownBound = false;
  var hooks = {
    getCards: null,
    getHero: null,
    getDayKey: null,
    applyReforge: null,
    applyCue: null,
    applyEvoPreset: null,
    openManualEdit: null,
    spiritSay: null,
    toast: null,
    rerender: null,
    startFocus: null,
    dmExec: null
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
    var s = String(raw || '').trim();
    if (!s || /[\s?#]/.test(s)) return '';
    var URLCtor = (root && typeof root.URL === 'function') ? root.URL : (typeof URL === 'function' ? URL : null);
    if (URLCtor) {
      try {
        var u = new URLCtor(s);
        if (u.username || u.password || u.search || u.hash) return '';
        var isHttps = u.protocol === 'https:';
        var isLocalHttp = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
        if (!isHttps && !isLocalHttp) return '';
        if (!u.hostname) return '';
        return u.origin + (u.pathname || '').replace(/\/+$/, '');
      } catch (e) {
        return '';
      }
    }
    var trimmed = s.replace(/\/+$/, '');
    if (/@/.test(trimmed.split('/')[2] || '')) return '';
    if (/^https:\/\/[^\s/$.?#][^/\s@]*(\/[^\s?#]*)?$/i.test(trimmed)) return trimmed;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s?#]*)?$/i.test(trimmed)) return trimmed;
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
    cfgEpoch++;
    storageSet(CFG_KEY, JSON.stringify(cur));
    return cur;
  }

  function clearConfig() {
    cfgEpoch++;
    storageDel(CFG_KEY);
    var prevCache = getCache();
    if (prevCache && prevCache.dm) {
      saveCache({ dm: prevCache.dm });
    } else {
      storageDel(CACHE_KEY);
    }
    lastAdvisorErr = '';
    advisorBusy = false;
    dmBusy = false;
    dmReplyBusy = false;
    dmRetryAfter = 0;
  }

  var UNSAFE_DM_KEYS = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };
  function isSafeDmKey(k) { return typeof k === 'string' && k.length > 0 && k.length <= 64 && !UNSAFE_DM_KEYS[k]; }
  function putLru(obj, key, val, limit) {
    if (!obj || !isSafeDmKey(key)) return;
    delete obj[key];
    obj[key] = val;
    var ks = Object.keys(obj);
    if (ks.length > limit) {
      for (var i = 0; i < ks.length - limit; i++) delete obj[ks[i]];
    }
  }
  function sanitizeVoices(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length && out.length < 4; i++) {
      var v = raw[i];
      if (!v || typeof v !== 'object') continue;
      var h = v.h;
      if (typeof h !== 'number' || !Number.isInteger(h) || h < 0 || h > 3) continue;
      if (typeof v.text !== 'string' || !v.text.trim()) continue;
      out.push({ h: h, text: v.text.trim().slice(0, 240) });
    }
    return out;
  }
  function heroMeta(hMap, h) {
    var key = String(h);
    if (hMap && Object.prototype.hasOwnProperty.call(hMap, key) && hMap[key] && typeof hMap[key] === 'object') return hMap[key];
    if (Object.prototype.hasOwnProperty.call(HERO_DEF, key)) return HERO_DEF[key];
    return { icon: '⚔', name: 'Герой' };
  }
  function defaultDm(map) {
    var m = Math.max(1, Math.min(99, Math.floor(Number(map) || 1)));
    return { map: m, act: 1, sageFate: '', stance: { iron: 0, guile: 0, vow: 0 }, trust: [0, 0, 0, 0], seen: {}, wkSeen: {}, facts: [], scenes: {}, replies: {} };
  }
  function normDm(raw) {
    var d = defaultDm(raw && raw.map);
    if (!raw || typeof raw !== 'object') return d;
    d.act = Math.max(1, Math.min(4, Math.floor(Number(raw.act) || 1)));
    if (raw.sageFate === 'intercept' || raw.sageFate === 'exchange' || raw.sageFate === 'escape') d.sageFate = raw.sageFate;
    if (raw.stance && typeof raw.stance === 'object') ['iron', 'guile', 'vow'].forEach(function(k) { d.stance[k] = Math.max(0, Math.floor(Number(raw.stance[k]) || 0)); });
    if (Array.isArray(raw.trust)) for (var ti = 0; ti < 4; ti++) d.trust[ti] = Math.max(-3, Math.min(3, Math.round(Number(raw.trust[ti]) || 0)));
    if (raw.seen && typeof raw.seen === 'object' && !Array.isArray(raw.seen)) Object.keys(raw.seen).filter(isSafeDmKey).slice(-16).forEach(function(k) { d.seen[k] = String(raw.seen[k]).slice(0, 32); });
    if (raw.wkSeen && typeof raw.wkSeen === 'object' && !Array.isArray(raw.wkSeen)) Object.keys(raw.wkSeen).filter(isSafeDmKey).slice(-12).forEach(function(k) { d.wkSeen[k] = String(raw.wkSeen[k]).slice(0, 32); });
    if (Array.isArray(raw.facts)) {
      d.facts = raw.facts.filter(function(f) { return f && typeof f === 'object' && typeof f.text === 'string' && f.text.trim(); }).slice(-8).map(function(f) {
        return {
          day: typeof f.day === 'string' ? f.day.slice(0, 10) : '',
          act: Math.max(1, Math.min(4, Math.floor(Number(f.act) || 1))),
          tag: typeof f.tag === 'string' ? f.tag.slice(0, 40) : 'note',
          text: f.text.slice(0, 140)
        };
      });
    }
    if (raw.scenes && typeof raw.scenes === 'object' && !Array.isArray(raw.scenes)) {
      Object.keys(raw.scenes).filter(isSafeDmKey).slice(-8).forEach(function(k) {
        var sc0 = raw.scenes[k];
        if (!sc0 || typeof sc0 !== 'object' || typeof sc0.narration !== 'string' || !sc0.narration.trim()) return;
        var cn = {};
        if (sc0.choiceNotes && typeof sc0.choiceNotes === 'object' && !Array.isArray(sc0.choiceNotes)) {
          Object.keys(sc0.choiceNotes).filter(isSafeDmKey).slice(0, 8).forEach(function(ck) {
            if (typeof sc0.choiceNotes[ck] === 'string') cn[ck] = sc0.choiceNotes[ck].slice(0, 140);
          });
        }
        d.scenes[k] = {
          sig: typeof sc0.sig === 'string' ? sc0.sig.slice(0, 160) : '',
          title: typeof sc0.title === 'string' ? sc0.title.slice(0, 100) : '',
          narration: sc0.narration.slice(0, 1200),
          voices: sanitizeVoices(sc0.voices),
          choiceNotes: cn,
          model: typeof sc0.model === 'string' ? sc0.model.slice(0, 80) : ''
        };
      });
    }
    if (raw.replies && typeof raw.replies === 'object' && !Array.isArray(raw.replies)) {
      Object.keys(raw.replies).filter(isSafeDmKey).slice(-6).forEach(function(k) {
        var rp0 = raw.replies[k];
        if (!rp0 || typeof rp0 !== 'object') return;
        d.replies[k] = {
          speech: typeof rp0.speech === 'string' ? rp0.speech.slice(0, 140) : '',
          voices: sanitizeVoices(rp0.voices),
          trustDelta: (rp0.trustDelta && typeof rp0.trustDelta === 'object' && !Array.isArray(rp0.trustDelta)) ? rp0.trustDelta : null,
          memoryLine: typeof rp0.memoryLine === 'string' ? rp0.memoryLine.slice(0, 160) : ''
        };
      });
    }
    return d;
  }
  function getCache() {
    var raw = storageGet(CACHE_KEY);
    var def = { advisor: null, chronicle: [], weekOrder: null, lastAuth: '', dm: defaultDm(1) };
    if (!raw) return def;
    try {
      var o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        def.advisor = o.advisor && typeof o.advisor === 'object' ? o.advisor : null;
        def.chronicle = Array.isArray(o.chronicle) ? o.chronicle.slice(-6) : [];
        def.weekOrder = o.weekOrder && typeof o.weekOrder === 'object' ? o.weekOrder : null;
        def.lastAuth = typeof o.lastAuth === 'string' ? o.lastAuth : '';
        def.dm = normDm(o.dm);
      }
    } catch (e) {}
    return def;
  }

  function saveCache(c) {
    storageSet(CACHE_KEY, JSON.stringify(c));
  }

  function exportDmSync() {
    var dm = getCache().dm;
    if (!dm) return null;
    var hasSeen = Object.keys(dm.seen || {}).length > 0;
    var hasWk = Object.keys(dm.wkSeen || {}).length > 0;
    var hasFacts = Array.isArray(dm.facts) && dm.facts.length > 0;
    var hasTrust = Array.isArray(dm.trust) && dm.trust.some(Boolean);
    var hasStance = dm.stance && (dm.stance.iron > 0 || dm.stance.guile > 0 || dm.stance.vow > 0);
    if (!hasSeen && !hasWk && !hasFacts && !hasTrust && !hasStance && !dm.sageFate && dm.act <= 1 && (dm.map || 1) <= 1) return null;
    return {
      map: dm.map || 1,
      act: dm.act || 1,
      sageFate: dm.sageFate || '',
      stance: Object.assign({ iron: 0, guile: 0, vow: 0 }, dm.stance || {}),
      trust: Array.isArray(dm.trust) ? dm.trust.slice(0, 4) : [0, 0, 0, 0],
      seen: Object.assign({}, dm.seen || {}),
      wkSeen: Object.assign({}, dm.wkSeen || {}),
      facts: (dm.facts || []).slice(-8)
    };
  }

  function importDmSync(raw) {
    if (!raw || typeof raw !== 'object') return false;
    var inc = normDm(raw);
    var cache = getCache();
    var cur = cache.dm || defaultDm(inc.map);
    if (inc.map !== cur.map) {
      if (inc.map > cur.map) {
        cache.dm = inc;
        saveCache(cache);
        return true;
      }
      return false;
    }
    cur.act = Math.max(cur.act || 1, inc.act || 1);
    if (!cur.sageFate && inc.sageFate) cur.sageFate = inc.sageFate;
    ['iron', 'guile', 'vow'].forEach(function(k) {
      cur.stance[k] = Math.max(cur.stance[k] || 0, inc.stance[k] || 0);
    });
    for (var ti = 0; ti < 4; ti++) {
      if (Math.abs(inc.trust[ti] || 0) > Math.abs(cur.trust[ti] || 0)) cur.trust[ti] = inc.trust[ti];
    }
    Object.keys(inc.seen || {}).forEach(function(k) { if (!Object.prototype.hasOwnProperty.call(cur.seen, k)) cur.seen[k] = inc.seen[k]; });
    Object.keys(inc.wkSeen || {}).forEach(function(k) { if (!Object.prototype.hasOwnProperty.call(cur.wkSeen, k)) cur.wkSeen[k] = inc.wkSeen[k]; });
    var seenFact = Object.create(null);
    var mergedFacts = [];
    (cur.facts || []).concat(inc.facts || []).forEach(function(f) {
      if (!f || typeof f.text !== 'string' || !f.text) return;
      var fk = String(f.tag || '') + '|' + f.text;
      if (seenFact[fk]) return;
      seenFact[fk] = true;
      mergedFacts.push(f);
    });
    cur.facts = mergedFacts.slice(-8);
    cache.dm = normDm(cur);
    saveCache(cache);
    return true;
  }

  function resetDm() {
    var cache = getCache();
    cache.dm = defaultDm(1);
    saveCache(cache);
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
      return root.location.origin === 'https://serwaksus.github.io' || root.location.origin === 'https://tauri.localhost' || Boolean(getTgInitData());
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

    var reqPayload = Object.assign({}, payload || {});
    if (!reqPayload.lang && typeof window !== 'undefined' && window.NDI18n && typeof window.NDI18n.isEn === 'function' && window.NDI18n.isEn()) {
      reqPayload.lang = 'en';
    }
    var clearT = function() { if (timer) { clearTimeout(timer); timer = null; } };
    return fetchFn(url + '/v1/oracle', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({ role: role, payload: reqPayload }),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function(res) {
      return res.json().then(function(json) {
        clearT();
        if (!res.ok) {
          var err = new Error((json && json.error) || ('http_' + res.status));
          err.status = res.status;
          throw err;
        }
        if (!json || typeof json !== 'object') {
          throw new Error('invalid_json');
        }
        return json;
      }, function(je) {
        clearT();
        if (ctrl && ctrl.signal && ctrl.signal.aborted) throw je;
        if (!res.ok) {
          var err = new Error('http_' + res.status);
          err.status = res.status;
          throw err;
        }
        var jerr = new Error('invalid_json');
        jerr.cause = je;
        throw jerr;
      });
    }, function(err) {
      clearT();
      throw err;
    });
  }

  function ping(overrideCfg) {
    var reqEpoch = cfgEpoch;
    return postOracle('ping', {}, { config: overrideCfg, timeoutMs: 8000 }).then(function(res) {
      if (cfgEpoch === reqEpoch) {
        var cache = getCache();
        cache.lastAuth = typeof res.auth === 'string' ? res.auth : 'ok';
        saveCache(cache);
      }
      return res;
    });
  }

  // --- Сбор безопасного снимка кампании и карточек ---
  function readCards() {
    if (hooks.getCards) return hooks.getCards() || [];
    if (root && Array.isArray(root.FORGED)) return root.FORGED;
    return (root && Array.isArray(root.CARDS)) ? root.CARDS : [];
  }
  function readHero() {
    if (hooks.getHero) return hooks.getHero();
    return (root && root.HERO) ? root.HERO : null;
  }
  function readDayKey() {
    if (hooks.getDayKey) return hooks.getDayKey();
    if (root && typeof root.getMSKDayKey === 'function') return root.getMSKDayKey();
    return new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  }

  function dayKeyOfMs(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n <= 0) return '';
    return new Date(n + 3 * 3600000).toISOString().slice(0, 10);
  }
  function isCardDoneToday(c, today) {
    if (!c) return false;
    if (c.lastCompletedDate === today) return true;
    if (c.lastCompletedAt && dayKeyOfMs(c.lastCompletedAt) === today) return true;
    var hero = readHero();
    var hDay = hero && hero.cardHistory && hero.cardHistory[today];
    if (hDay && typeof hDay === 'object') {
      var v = hDay[c.id];
      if (v === true || v === 1 || v === 'done') return true;
    }
    return false;
  }
  function dayAddKey(day, delta) {
    var t = Date.parse(String(day || '') + 'T00:00:00Z');
    return isFinite(t) ? new Date(t + (delta || 0) * 86400000).toISOString().slice(0, 10) : '';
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
    if (am.dom && !am.dom.ok) {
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

    var cardNameById = Object.create(null);
    cards.forEach(function(c) { if (c && c.id != null) cardNameById[String(c.id)] = String(c.name || '').slice(0, 40); });
    var heroHist = hero && hero.cardHistory && typeof hero.cardHistory === 'object' ? hero.cardHistory : null;
    var activeCards = cards.filter(function(c) { return c && !c.trad; });
    var totalDone = 0;
    for (var ai = 0; ai < activeCards.length; ai++) {
      if (isCardDoneToday(activeCards[ai], today)) totalDone++;
    }
    var cardList = activeCards.slice(0, 12).map(function(c) {
      var sparked = Boolean(
        (root && root.NDSmart && typeof root.NDSmart.isCardSparkedOnDay === 'function')
          ? root.NDSmart.isCardSparkedOnDay(c, today, heroHist)
          : (c && c.spk && (c.spk.d === today || (c.spk.n === 2 && c.spk.p === today)))
      );
      var o = {
        name: String(c.name || '').slice(0, 40),
        stat: c.stat,
        rank: c.rank,
        streak: c.streak || 0,
        done: isCardDoneToday(c, today)
      };
      if (sparked) o.sparked = true;
      if (c.cue) o.cue = String(c.cue).slice(0, 40);
      if (c.afterCardId != null && cardNameById[String(c.afterCardId)]) o.after = cardNameById[String(c.afterCardId)];
      return o;
    });
    var snap = {
      day: today,
      heroLvl: hero ? (hero.level || 1) : 1,
      cardsDone: totalDone,
      cardsTotal: activeCards.length,
      cards: cardList
    };
    if (s && D) {
      var bio = (M && typeof M.biomeMeta === 'function') ? M.biomeMeta(s) : null;
      var gp = (M && typeof M.ghostPace === 'function') ? M.ghostPace(s) : null;
      var lairsLeft = (M && typeof M.lairsLeft === 'function')
        ? M.lairsLeft(s)
        : (typeof s.own === 'string'
            ? [7, 15, 23, 31, 32].filter(function(idx) { return s.own.charAt(idx) !== '1'; }).length
            : 5);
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
        lairsLeft: lairsLeft,
        apLeft: Array.isArray(s.ap) ? s.ap.slice(0, 4) : [0, 0, 0, 0],
        shadow: shadows,
        wounds: (s.wn || []).filter(function(w) { return w && (w.d > 0 || w.need > 0); }).length,
        nemeses: nems,
        mirror: summarizeMirror(s, M, D),
        ghostDelta: gp ? gp.diff : null,
        storyAct: getDmMemory().act,
        sageFate: getDmMemory().sageFate || '',
        heroTrust: modelTrust(s, getDmMemory()),
        storyFacts: dmMemorySummary(4),
        activeBargain: s && s.brg ? s.brg.id : ''
      };
    }
    if (root && root.NDSmart && typeof root.NDSmart.buildPatternMatrix === 'function') {
      var schedObj = (root && root.NeuroDeckSchedule) || null;
      var pm = root.NDSmart.buildPatternMatrix(cards, hero, Date.now(), schedObj);
      if (pm && pm.daysTracked > 0) {
        snap.patterns = {
          daysTracked: pm.daysTracked,
          weakestDow: pm.weakestDow,
          weakestSlot: pm.weakestSlot,
          sparkRate: pm.sparkRate,
          summary: pm.summary
        };
      }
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
    if (!isEnabled('advisor') || advisorBusy || (!force && lastAdvisorErr)) return Promise.resolve(getCachedAdvisor());
    var snap = buildAdvisorSnapshot();
    var sig = advisorSignature(snap);
    var cached = getCachedAdvisor();
    if (!force && cached && cached.sig === sig) return Promise.resolve(cached);

    var reqEpoch = cfgEpoch;
    advisorBusy = true;
    lastAdvisorErr = '';
    if (hooks.rerender) hooks.rerender();

    return postOracle('advisor', snap, { timeoutMs: 15000 }).then(function(res) {
      advisorBusy = false;
      if (cfgEpoch !== reqEpoch || !isEnabled('advisor')) return null;
      if (!res || !res.data || typeof res.data !== 'object') {
        lastAdvisorErr = 'invalid_response';
        if (hooks.rerender) hooks.rerender();
        return null;
      }
      var entry = {
        day: snap.day,
        sig: sig,
        ts: Date.now(),
        model: typeof res.model === 'string' ? res.model : '',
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
      if (cfgEpoch !== reqEpoch || !isEnabled('advisor')) return null;
      lastAdvisorErr = err && err.message ? err.message : 'offline';
      var fb = buildLocalAdvisor(snap);
      if (fb) {
        var fbEntry = { day: snap.day, sig: sig, ts: Date.now(), model: 'local/tactician', offline: true, data: fb };
        var fbCache = getCache();
        fbCache.advisor = fbEntry;
        saveCache(fbCache);
        if (hooks.rerender) hooks.rerender();
        return fbEntry;
      }
      if (hooks.rerender) hooks.rerender();
      return null;
    });
  }

  function buildLocalAdvisor(snap) {
    snap = snap || {};
    var cards = Array.isArray(snap.cards) ? snap.cards : [];
    var pending = cards.filter(function(c) { return c && !(c.done || c.doneToday); });
    pending.sort(function(a, b) { return (a.streak || 0) - (b.streak || 0); });
    var pick = pending[0] || cards[0] || null;
    var leftCount = (typeof snap.cardsTotal === 'number' && typeof snap.cardsDone === 'number')
      ? Math.max(0, snap.cardsTotal - snap.cardsDone)
      : pending.length;
    var k = snap.kingdom || null;
    var lairsLeft = (k && typeof k.lairsLeft === 'number' && isFinite(k.lairsLeft)) ? k.lairsLeft : 5;
    var wkNum = (k && typeof k.wk === 'number' && isFinite(k.wk)) ? k.wk : 1;
    var verdict = k && lairsLeft <= 1
      ? 'Цитадель на расстоянии удара — держи ритм без срывов.'
      : (leftCount ? ('Осталось дел на сегодня: ' + leftCount + ' — закрой главное, чтобы накормить фронт.') : 'Дневная норма закрыта — переводи ОД в наступление на карте.');
    var habitAction = pick ? ('Закрой «' + pick.name + '» (серия ' + (pick.streak || 0) + ' дн.) для свежего ОД.') : 'Выполни первую привычку дня, чтобы дать ход герою.';
    var mapMove = k ? ('Неделя ' + wkNum + ', логов осталось ' + lairsLeft + '/5 — проверь «Угрозы недели» и укрепи слабый узел.') : 'Открой Королевство и распредели ходы героев.';
    return {
      verdict: verdict,
      habitAction: habitAction,
      mapMove: mapMove,
      weekOrder: 'Сталь куётся ежедневным шагом',
      focusCardName: pick ? pick.name : ''
    };
  }

  function buildLocalCommanderPlan(bt, snap) {
    if (!bt) return null;
    var p = bt.pRegs || [];
    var counts = [0, 0, 0];
    p.forEach(function(r) { if (r && r.hp > 0 && !r.routed && r.flank >= 0 && r.flank <= 2) counts[r.flank]++; });
    var weakFlank = counts[0] <= counts[2] ? 'левый' : 'правый';
    var orders = sanitizeLegalOrders({
      1: counts[1] >= 2 ? 'e_flank' : 'e_volley',
      2: bt.nemesis ? 'e_crush' : 'e_pinch',
      3: 'e_iron'
    });
    var enemyName = (bt.nemesis && bt.nemesis.name) || bt.enemyProfile || 'Командир порока';
    return {
      taunt: 'Твой ' + weakFlank + ' фланг открыт. Посмотрим, выдержит ли строй натиск!',
      orders: orders,
      reason: enemyName + ' давит на ' + weakFlank + ' фланг и бережёт стойкость на Фазу 3.',
      model: 'local/commander'
    };
  }

  function canForge() {
    var cfg = getConfig();
    return Boolean(cfg.enabled !== false && cfg.roles && cfg.roles.forge !== false);
  }

  function buildLocalForgeTurn(st, userText) {
    var c = (st && st.card) || { name: 'Привычка', meta: '', rank: 'C', streak: 0 };
    var isEvo = st && st.mode === 'evolve';
    var txt = String(userText || '').toLowerCase();
    var mDur = String(c.meta || '').match(/(\d+)\s*мин/);
    var baseDur = mDur ? Math.max(5, Math.min(90, parseInt(mDur[1], 10))) : 15;
    var dur = isEvo ? Math.min(90, Math.round(baseDur * 1.2)) : Math.max(5, Math.round(baseDur * 0.5));
    var tod = 'утро';
    if (txt.indexOf('вечер') >= 0 || txt.indexOf('усталост') >= 0) tod = 'утро';
    else if (txt.indexOf('днём') >= 0 || txt.indexOf('времени') >= 0) { dur = Math.max(5, Math.min(10, dur)); tod = 'утро'; }
    else if (String(c.meta || '').indexOf('вечер') >= 0) tod = isEvo ? 'вечер' : 'день';
    var cue = 'После первого стакана воды утром';
    if (txt.indexOf('забыва') >= 0) cue = 'Сразу после утреннего кофе — карточка открыта на экране';
    else if (txt.indexOf('порог') >= 0) cue = 'Ровно 5 минут старта без идеального результата';
    else if (isEvo) cue = 'Сразу в привычное окно с фиксацией результата в дневнике';
    var mirTxt = (st && st.mirror && st.mirror.weakestDay) ? (' Учтён слабый день: ' + st.mirror.weakestDay + '.') : '';
    var reply = isEvo
      ? ('Привычка «' + c.name + '» окрепла. Предлагаю поднять планку до ' + dur + ' мин с чётким якорем.' + mirTxt)
      : ('Снизим трение для «' + c.name + '»: начнём с ' + dur + ' мин в окно «' + tod + '», чтобы серия не рвалась.' + mirTxt);
    return {
      reply: reply,
      ready: true,
      proposal: {
        name: c.name,
        duration: dur,
        timeOfDay: tod,
        cue: cue,
        triggerRule: isEvo ? 'Выполнять в новом объёме 7 дней подряд' : 'Даже в тяжёлый день — минимум ' + dur + ' мин',
        why: isEvo ? 'Плавный рост нагрузки +20% без выгорания.' : 'Убираем порог входа и защищаем серию.'
      }
    };
  }

  function matchFocusCard(focusCardName) {
    if (!focusCardName) return null;
    var needle = String(focusCardName).toLowerCase().trim();
    if (!needle) return null;
    var cards = readCards();
    var partial = null;
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (!c || c.trad) continue;
      var nm = String(c.name || '').toLowerCase().trim();
      if (!nm) continue;
      if (nm === needle) return c;
      if (!partial && (nm.indexOf(needle) >= 0 || needle.indexOf(nm) >= 0)) partial = c;
    }
    return partial;
  }

  function advisorCardHtml(opts) {
    if (!isEnabled('advisor')) return '';
    opts = opts || {};
    var compact = Boolean(opts.compact) && !advisorExpanded;
    var entry = getCachedAdvisor();
    var headRight = '<button type="button" class="ndai-mini-btn" data-ndai="advisor-refresh"' + (advisorBusy ? ' disabled' : '') + '>' +
      (advisorBusy ? '⏳' : '🔄') + '</button>' +
      (opts.compact ? ('<button type="button" class="ndai-mini-btn" data-ndai="advisor-toggle">' + (advisorExpanded ? '▲' : '▼ Разбор') + '</button>') : '');
    if (!entry) {
      if (compact && lastAdvisorErr) return '<div class="ndai-advisor is-compact"><div class="ndai-head"><b>🧠 Разбор Стратега</b><span class="ndai-muted">офлайн</span>' + headRight + '</div></div>';
      var sub = advisorBusy
        ? 'Советник анализирует твой фронт и колоду…'
        : (lastAdvisorErr ? ('Связь с советником недоступна (' + esc(lastAdvisorErr) + ') — нажми «🔄» позже.') : 'Нажми «🔄», чтобы получить тактический разбор дня от NVIDIA.');
      return '<div class="ndai-advisor' + (compact ? ' is-compact' : '') + '"><div class="ndai-head"><b>🧠 Совет Стратега</b>' + headRight + '</div>' + (compact ? '' : ('<div class="ndai-muted">' + sub + '</div>')) + '</div>';
    }
    var d = entry.data || {};
    var fc = matchFocusCard(d.focusCardName);
    var focusBtn = fc ? ('<button type="button" class="ndai-action-btn" data-ndai="advisor-focus" data-cid="' + esc(fc.id) + '">🔥 Фокус-осада: ' + esc(fc.name) + '</button>') : '';
    if (compact) {
      return '<div class="ndai-advisor is-compact"><div class="ndai-head"><b>🧠 Разбор:</b><span class="ndai-verdict">' + esc(d.verdict || '') + '</span><div class="ndai-dm-hbtns">' + headRight + '</div></div>' + focusBtn + '</div>';
    }
    var wkLine = d.weekOrder ? ('<div class="ndai-week">⚜ Девиз недели: <i>«' + esc(d.weekOrder) + '»</i></div>') : '';
    var mdl = (typeof entry.model === 'string' && entry.model) ? ('<span class="ndai-mdl">' + esc(entry.model.split('/').pop()) + '</span>') : '';
    return '<div class="ndai-advisor">' +
      '<div class="ndai-head"><b>🧠 Совет Стратега ' + mdl + '</b><div class="ndai-dm-hbtns">' + headRight + '</div></div>' +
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
    var weakCards = cards.filter(function(c) { return c && !c.trad && ((c.streak || 0) === 0 || !isCardDoneToday(c, today)); })
      .slice(0, 4).map(function(c) { return c.name; });
    var flP = [0, 0, 0], flE = [0, 0, 0];
    (bt.pRegs || []).forEach(function(r) { if (r && r.hp > 0 && !r.routed && (r.flank === 0 || r.flank === 1 || r.flank === 2)) flP[r.flank] += r.hp; });
    (bt.eRegs || []).forEach(function(r) { if (r && r.hp > 0 && !r.routed && (r.flank === 0 || r.flank === 1 || r.flank === 2)) flE[r.flank] += r.hp; });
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
      mirror: summarizeMirror(s, M, root && root.NeuroDeckC3Data),
      sageFate: getDmMemory().sageFate || '',
      rulerStance: dmTopStance(getDmMemory()),
      heroTrust: modelTrust(s, getDmMemory()),
      storyFacts: dmMemorySummary(4),
      activeBargain: s && s.brg ? s.brg.id : ''
    };
  }

  function requestCommanderPlan(bt, onReady) {
    if (!bt || bt.mode === 'ghost' || !isEnabled('commander')) return Promise.resolve(null);
    var reqEpoch = cfgEpoch;
    var snap = buildCommanderSnapshot(bt);
    return postOracle('commander', snap, { timeoutMs: 7000 }).then(function(res) {
      // После расстановки игрок уже видит расчёт приказов. Не подменять
      // намерение противника, если ответ пришёл после начала первой фазы.
      if (cfgEpoch !== reqEpoch || !isEnabled('commander') || bt.phase > 0 || !res || !res.data) return null;
      var orders = sanitizeLegalOrders(res.data.orders);
      var plan = {
        taunt: res.data.taunt || '',
        orders: orders,
        reason: res.data.reason || '',
        model: typeof res.model === 'string' ? res.model : ''
      };
      bt.aiPlan = plan;
      if (Object.keys(orders).length) bt.aiOrders = orders;
      if (typeof onReady === 'function') onReady(plan);
      return plan;
    }).catch(function() {
      if (cfgEpoch !== reqEpoch || !isEnabled('commander') || !bt || bt.phase > 0) return null;
      var fb = buildLocalCommanderPlan(bt, snap);
      if (fb) {
        bt.aiPlan = fb;
        if (fb.orders && Object.keys(fb.orders).length) bt.aiOrders = fb.orders;
        if (typeof onReady === 'function') onReady(fb);
      }
      return fb;
    });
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
      mode: forgeState.mode || 'repair',
      battleCtx: forgeState.battleCtx || '',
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
    var curForge = forgeState;
    var reqEpoch = cfgEpoch;
    if (!isConfigured()) {
      forgeState.busy = false;
      var loc0 = buildLocalForgeTurn(forgeState, userText);
      forgeState.history.push({ role: 'assistant', text: loc0.reply });
      if (loc0.proposal) forgeState.proposal = loc0.proposal;
      renderForgeModal();
      return;
    }
    postOracle('forge', payload, { timeoutMs: 16000 }).then(function(res) {
      if (forgeState !== curForge) return;
      if (cfgEpoch !== reqEpoch) { forgeState.busy = false; return; }
      forgeState.busy = false;
      var d = res && res.data;
      if (d) {
        forgeState.history.push({ role: 'assistant', text: d.reply || (forgeState.mode === 'evolve' ? 'Давай закалим привычку на новом ранге.' : 'Давай перекуём эту привычку.') });
        if (d.proposal) forgeState.proposal = d.proposal;
      }
      renderForgeModal();
    }).catch(function() {
      if (forgeState !== curForge) return;
      if (cfgEpoch !== reqEpoch) { forgeState.busy = false; return; }
      forgeState.busy = false;
      forgeState.err = '';
      var loc = buildLocalForgeTurn(forgeState, userText);
      forgeState.history.push({ role: 'assistant', text: loc.reply });
      if (loc.proposal) forgeState.proposal = loc.proposal;
      renderForgeModal();
    });
  }

  function renderForgeModal() {
    if (!forgeEl || !forgeState) return;
    var c = forgeState.card, isEvo = forgeState.mode === 'evolve';
    var msgs = forgeState.history.map(function(m) {
      return '<div class="ndai-msg is-' + m.role + '"><b>' + (m.role === 'assistant' ? '⚒ Мастер Кузни' : 'Ты') + ':</b> ' + esc(m.text) + '</div>';
    }).join('');
    if (forgeState.busy) msgs += '<div class="ndai-msg is-assistant is-wait">⏳ Мастер Кузни обдумывает ответ…</div>';
    if (forgeState.err) msgs += '<div class="ndai-msg is-err">⚠ Нет связи с ИИ (' + esc(forgeState.err) + '). Попробуй ещё раз.</div>';

    var propHtml = '';
    if (forgeState.proposal) {
      var pr = forgeState.proposal;
      propHtml = '<div class="ndai-proposal">' +
        '<div class="ndai-prop-title">' + (isEvo ? '⚔ Проект эволюции' : '⚒ Проект перековки') + '</div>' +
        '<div class="ndai-row"><b>Новое имя:</b> ' + esc(pr.name) + '</div>' +
        '<div class="ndai-row"><b>Формат:</b> ' + esc(pr.duration) + ' мин · ' + esc(pr.timeOfDay) + '</div>' +
        (pr.cue ? '<div class="ndai-row"><b>⚓ Якорь:</b> ' + esc(pr.cue) + '</div>' : '') +
        (pr.triggerRule ? '<div class="ndai-row"><b>Правило:</b> ' + esc(pr.triggerRule) + '</div>' : '') +
        (pr.why ? '<div class="ndai-muted">' + esc(pr.why) + '</div>' : '') +
        (pr.cue ? '<button type="button" class="ndai-chip" data-ndai="forge-cue">⚓ Принять якорь</button>' : '') +
        '<button type="button" class="demo-btn primary ndai-apply-btn" data-ndai="forge-apply">' + (isEvo ? '⚔ Закалить на новый ранг' : '⚒ Применить перековку в 1 клик') + '</button>' +
      '</div>';
    }
    var chips = (isEvo ? EVOLVE_CHIPS : QUICK_CHIPS).map(function(txt) {
      return '<button type="button" class="ndai-chip" data-ndai="forge-chip" data-txt="' + esc(txt) + '"' + (forgeState.busy ? ' disabled' : '') + '>' + esc(txt) + '</button>';
    }).join('');
    var mirLine = forgeState.mirror
      ? (' · 🪞 Слабый день: ' + esc(forgeState.mirror.weakestDay) + ' (' + forgeState.mirror.slips + ' ср.)') : '';

    forgeEl.innerHTML = '<div class="ndai-dialog" role="document">' +
      '<div class="ndai-dhead">' +
        '<div><div class="ndai-dtitle">' + (isEvo ? '⚔ Кузня Эволюции (ИИ)' : '🧠 Кузня Привычек (ИИ)') + '</div><div class="ndai-dsub">' + esc(c.name) + ' · ' + esc(c.meta || '') + ' · 🔥' + (c.streak || 0) + mirLine + '</div></div>' +
        '<button type="button" class="c3tw-x" data-ndai="forge-close" aria-label="Закрыть">✕</button>' +
      '</div>' +
      '<div class="ndai-chat">' + msgs + '</div>' +
      propHtml +
      '<div class="ndai-chips">' + chips + '</div>' +
      '<form class="ndai-form" data-ndai="forge-form">' +
        '<input type="text" class="ndai-input" id="ndAiForgeInput" placeholder="' + (isEvo ? 'Как хочешь усложнить привычку на новом ранге?' : 'Что мешает делать эту привычку?') + '" maxlength="300" autocomplete="off"' + (forgeState.busy ? ' disabled' : '') + ' />' +
        '<button type="submit" class="demo-btn primary ndai-send-btn"' + (forgeState.busy ? ' disabled' : '') + '>→</button>' +
      '</form>' +
    '</div>';
    forgeEl.classList.add('is-open');
    var chat = forgeEl.querySelector('.ndai-chat');
    if (chat) chat.scrollTop = chat.scrollHeight;
  }

  function openForgeModal(cardId, opts) {
    opts = opts || {};
    if (!canForge()) {
      if (hooks.toast) hooks.toast('🧠 Кузня выключена', 'Включи роль «Кузня» в Настройках → «ИИ-Советник».', 'info');
      return false;
    }
    var cards = readCards();
    var card = null;
    for (var i = 0; i < cards.length; i++) if (String(cards[i].id) === String(cardId)) { card = cards[i]; break; }
    if (!card || card.trad) return false;
    ensureForgeModal();
    forgeState = {
      card: card,
      mode: opts.mode === 'evolve' ? 'evolve' : 'repair',
      battleCtx: opts.battleCtx ? String(opts.battleCtx).slice(0, 180) : '',
      mirror: cardMirrorContext(card),
      history: [],
      proposal: null,
      busy: false,
      err: ''
    };
    sendForgeTurn('');
    return true;
  }

  // --- Пакетный «Совет эволюции дня» (0.5B: 1 лист вместо каскада модалок «Пропустить») ---
  function getRankupQueue() {
    var day = readDayKey(), raw = storageGet(EVO_Q_KEY);
    if (!raw) return [];
    try {
      var o = JSON.parse(raw);
      if (!o || o.day !== day || !Array.isArray(o.items)) return [];
      var cards = readCards(), byId = {};
      cards.forEach(function(c) { byId[String(c.id)] = c; });
      return o.items.filter(function(it) { return it && byId[String(it.id)] && !byId[String(it.id)].trad; });
    } catch (e) { return []; }
  }
  function saveRankupQueue(items) {
    var day = readDayKey();
    if (!items || !items.length) { storageDel(EVO_Q_KEY); return; }
    storageSet(EVO_Q_KEY, JSON.stringify({ day: day, items: items.slice(0, 20) }));
  }
  function queueRankup(cardId, oldRank, newRank) {
    var q = getRankupQueue().filter(function(it) { return String(it.id) !== String(cardId); });
    q.push({ id: cardId, oldRank: String(oldRank || 'C'), newRank: String(newRank || 'CC') });
    saveRankupQueue(q);
    return q.length;
  }
  function dismissRankup(cardId) {
    var q = getRankupQueue().filter(function(it) { return String(it.id) !== String(cardId); });
    saveRankupQueue(q);
    delete evoPicks[String(cardId)];
    return q;
  }
  function clearRankupQueue() {
    storageDel(EVO_Q_KEY);
    evoPicks = {};
  }
  function closeEvoBatch() {
    if (evoEl) { evoEl.classList.remove('is-open'); evoEl.innerHTML = ''; }
  }
  function ensureEvoModal() {
    if (evoEl || !root || !root.document) return evoEl;
    evoEl = root.document.createElement('div');
    evoEl.id = 'ndEvoBatchModal';
    evoEl.className = 'ndai-modal';
    evoEl.setAttribute('role', 'dialog');
    evoEl.setAttribute('aria-modal', 'true');
    evoEl.setAttribute('aria-label', 'Совет эволюции дня');
    evoEl.addEventListener('click', onEvoClick);
    root.document.body.appendChild(evoEl);
    return evoEl;
  }
  function renderEvoBatch() {
    if (!evoEl) return;
    var q = getRankupQueue(), cards = readCards(), byId = {};
    cards.forEach(function(c) { byId[String(c.id)] = c; });
    if (!q.length) { closeEvoBatch(); return; }
    var aiOn = isEnabled('forge');
    var rows = q.map(function(it) {
      var c = byId[String(it.id)]; if (!c) return '';
      var cidEsc = esc(c.id);
      var pk = evoPicks[String(c.id)] || {};
      var dur = parseInt(((c.meta || '').match(/\d+/) || [])[0], 10) || 15;
      var pathRow = (!c.evolutionPath && c.rank !== 'SSS') ? (
        '<div class="ndai-evo-paths" role="group" aria-label="Путь эволюции">' +
        [['depth', '🧘 Глубже'], ['frequency', '⚡ Чаще'], ['stability', '🌟 Стабильнее']].map(function(p) {
          var on = pk.path === p[0];
          return '<button type="button" class="ndai-chip' + (on ? ' is-on' : '') + '" data-evo="path" data-id="' + cidEsc + '" data-val="' + p[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + p[1] + '</button>';
        }).join('') + '</div>'
      ) : '';
      return '<div class="ndai-evo-item" data-id="' + cidEsc + '">' +
        '<div class="ndai-evo-head"><b>' + esc(c.name) + '</b><span class="ndai-evo-rk">' + esc(it.oldRank) + ' → <b>' + esc(it.newRank) + '</b></span></div>' +
        '<div class="ndai-muted">' + esc(c.meta || '') + ' · порог ' + esc(c.masteryThreshold || 7) + '</div>' +
        pathRow +
        '<div class="ndai-evo-acts">' +
          '<button type="button" class="ndai-chip' + (pk.addMin ? ' is-on' : '') + '" data-evo="min" data-id="' + cidEsc + '">+5 мин (' + (dur + 5) + ')</button>' +
          '<button type="button" class="ndai-chip' + (pk.addThr ? ' is-on' : '') + '" data-evo="thr" data-id="' + cidEsc + '">+2 порог</button>' +
          (aiOn ? ('<button type="button" class="ndai-chip" data-evo="ai" data-id="' + cidEsc + '">⚔ ИИ-Кузня</button>') : '') +
          '<button type="button" class="ndai-chip" data-evo="manual" data-id="' + cidEsc + '">✏ Вручную</button>' +
          '<button type="button" class="ndai-chip" data-evo="skip" data-id="' + cidEsc + '">Оставить</button>' +
        '</div></div>';
    }).join('');
    evoEl.innerHTML = '<div class="ndai-dialog ndai-evo-dialog" role="document">' +
      '<div class="ndai-dhead"><div><div class="ndai-dtitle">✨ Совет эволюции дня (' + q.length + ')</div><div class="ndai-dsub">Все повышенные карточки за сегодня — усиль нужные или оставь как есть в 1 клик.</div></div>' +
      '<button type="button" class="c3tw-x" data-evo="close" aria-label="Закрыть">✕</button></div>' +
      '<div class="ndai-evo-list">' + rows + '</div>' +
      '<div class="ndai-btn-row">' +
        '<button type="button" class="demo-btn" data-evo="skip-all">Оставить всё</button>' +
        '<button type="button" class="demo-btn primary" data-evo="apply-all">✓ Применить выбранное</button>' +
      '</div></div>';
    evoEl.classList.add('is-open');
  }
  function openEvoBatch() {
    if (!getRankupQueue().length) return false;
    ensureEvoModal();
    renderEvoBatch();
    return true;
  }
  function onEvoClick(ev) {
    if (ev.target === evoEl) { closeEvoBatch(); return; }
    var b = ev.target.closest('[data-evo]'); if (!b) return;
    var act = b.dataset.evo, id = b.dataset.id;
    if (act === 'close') { closeEvoBatch(); return; }
    if (act === 'skip-all') { clearRankupQueue(); closeEvoBatch(); if (hooks.rerender) hooks.rerender(); return; }
    if (act === 'skip' && id) { dismissRankup(id); renderEvoBatch(); if (hooks.rerender) hooks.rerender(); return; }
    if (act === 'path' && id) {
      var pk = evoPicks[id] || (evoPicks[id] = {});
      pk.path = pk.path === b.dataset.val ? null : b.dataset.val;
      renderEvoBatch(); return;
    }
    if (act === 'min' && id) { var pk2 = evoPicks[id] || (evoPicks[id] = {}); pk2.addMin = !pk2.addMin; renderEvoBatch(); return; }
    if (act === 'thr' && id) { var pk3 = evoPicks[id] || (evoPicks[id] = {}); pk3.addThr = !pk3.addThr; renderEvoBatch(); return; }
    if (act === 'manual' && id) {
      dismissRankup(id); closeEvoBatch();
      if (hooks.openManualEdit) hooks.openManualEdit(parseInt(id, 10));
      if (hooks.rerender) hooks.rerender();
      return;
    }
    if (act === 'ai' && id) {
      dismissRankup(id); closeEvoBatch();
      openForgeModal(id, { mode: 'evolve' });
      if (hooks.rerender) hooks.rerender();
      return;
    }
    if (act === 'apply-all') {
      var q = getRankupQueue(), applied = 0;
      q.forEach(function(it) {
        var pk4 = evoPicks[String(it.id)];
        if (pk4 && (pk4.path || pk4.addMin || pk4.addThr) && hooks.applyEvoPreset) {
          if (hooks.applyEvoPreset(parseInt(it.id, 10), pk4)) applied++;
        }
      });
      clearRankupQueue(); closeEvoBatch();
      if (hooks.rerender) hooks.rerender();
      if (hooks.toast) hooks.toast(applied ? '✨ Эволюция применена' : '✓ Ранги сохранены', applied ? ('Усилено карточек: ' + applied) : 'Все карточки оставлены без изменений', applied ? 'crit' : 'save');
    }
  }

  function onForgeClick(ev) {
    if (ev.target === forgeEl) { closeForgeModal(); return; }
    var b = ev.target.closest('[data-ndai]');
    if (!b || b.disabled) return;
    var act = b.dataset.ndai;
    if (act === 'forge-close') { closeForgeModal(); return; }
    if (act === 'forge-chip') { sendForgeTurn(b.dataset.txt || ''); return; }
    if (act === 'forge-cue' && forgeState && forgeState.proposal && forgeState.proposal.cue) {
      var okCue = hooks.applyCue ? hooks.applyCue(forgeState.card.id, forgeState.proposal.cue) : false;
      if (okCue !== false) {
        forgeState.card.cue = forgeState.proposal.cue;
        if (hooks.toast) hooks.toast('⚓ Якорь принят', forgeState.proposal.cue, 'save');
        renderForgeModal();
      }
      return;
    }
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
    var reqEpoch = cfgEpoch;
    var dmM = getDmMemory();
    var payload = { event: String(eventType || 'milestone'), detail: detail || {}, sageFate: dmM.sageFate || '', storyFacts: dmMemorySummary(3) };
    return postOracle('spirit', payload, { timeoutMs: 4000 }).then(function(res) {
      if (cfgEpoch !== reqEpoch || !isEnabled('spirit')) return null;
      var line = res && res.data && typeof res.data.line === 'string' ? res.data.line : '';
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
      if (cfgEpoch !== reqEpoch) return null;
      if (fallbackText && say) say(fallbackText);
      return null;
    });
  }

  function chronicleHtml() {
    var cache = getCache();
    var list = cache.chronicle || [];
    var dm = cache.dm || defaultDm(1);
    var wk = cache.weekOrder && cache.weekOrder.text
      ? '<div class="c3-chron-sub">⚜ Девиз недели (ИИ): <i>«' + esc(cache.weekOrder.text) + '»</i></div>' : '';
    var stKey = dmTopStance(dm), stMeta = stKey && dmLore && dmLore.stances && dmLore.stances[stKey];
    var sChron = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
    var trChron = modelTrust(sChron, dm);
    var trustLine = trChron.some(Boolean) ? ('<div class="c3-chron-sub">Совет: ' + dmTrustStrip({ trust: trChron }) + '</div>') : '';
    var dmList = (dm.facts || []).slice().reverse().map(function(f) { return '<li><span class="ndai-ch-day">Акт ' + (f.act || 1) + '</span> ' + esc(f.text) + '</li>'; }).join('');
    var dmBlock = dmList ? ('<div class="ndai-chron-box"><div class="c3-chron-sub"><b>📜 Летопись Мастера (Карта ' + (dm.map || 1) + ' · Акт ' + dm.act + '/4' + (stMeta ? ' · ' + stMeta.icon + ' ' + esc(stMeta.name) : '') + ')</b></div>' + trustLine + '<ul class="ndai-chron-list">' + dmList + '</ul></div>') : '';
    if (!list.length && !wk) return dmBlock;
    var items = list.slice().reverse().map(function(item) {
      return '<li><span class="ndai-ch-day">' + esc(item.day || '') + '</span> «' + esc(item.line || '') + '»</li>';
    }).join('');
    return dmBlock + '<div class="ndai-chron-box">' +
      '<div class="c3-chron-sub"><b>🧠 Записи ИИ-Летописца</b></div>' +
      wk +
      (items ? '<ul class="ndai-chron-list">' + items + '</ul>' : '') +
    '</div>';
  }

  // --- Данжн Мастер: память кампании, 4 Акта Карты 1 и «Плен Мудреца» ---
  var HERO_DEF = { 0: { name: 'Воитель', icon: '⚔' }, 1: { name: 'Мудрец', icon: '📘' }, 2: { name: 'Подвижник', icon: '🕯' }, 3: { name: 'Посол', icon: '🤝' } };
  var HERO_GEN = { 0: 'Воителя', 1: 'Мудреца', 2: 'Подвижника', 3: 'Посла' };
  function pickCaptiveRescuer(s, M) {
    if (!s || !s.cap || !M) return null;
    if (typeof M.captiveRescuer === 'function') return M.captiveRescuer(s);
    var ci = M.captiveInfo ? M.captiveInfo(s) : null;
    if (!ci || !M.canInterceptCaptive) return null;
    var rh = ci.to, ic = M.canInterceptCaptive(s, rh);
    if (!ic || !ic.ok) {
      for (var i = 0; i < 4; i++) {
        if (i === ci.h || i === rh) continue;
        var tryIc = M.canInterceptCaptive(s, i);
        if (tryIc && tryIc.ok) { rh = i; ic = tryIc; break; }
      }
    }
    return { h: rh, ic: ic, ci: ci };
  }
  try { if (typeof require === 'function' && typeof module === 'object') dmLore = require('../config/c3-dm-lore.v1.json'); } catch (e) {}
  function setDmLore(data) { if (data && typeof data === 'object' && data.scenes) dmLore = data; }
  function getDmMemory() { return getCache().dm; }
  function dmTopStance(dm) {
    var st = (dm && dm.stance) || {}, best = '', bv = 0;
    ['iron', 'guile', 'vow'].forEach(function(k) { if ((st[k] || 0) > bv) { bv = st[k]; best = k; } });
    return best;
  }
  function dmMemorySummary(limit) { return (getDmMemory().facts || []).slice(-(limit || 4)).map(function(f) { return f.text; }); }
  function recordDmFact(tag, text, stanceKey, actNum) {
    var cache = getCache(), dm = cache.dm;
    if (actNum && actNum > dm.act) dm.act = Math.min(4, actNum);
    if (stanceKey && dm.stance[stanceKey] !== undefined) dm.stance[stanceKey]++;
    if (text) {
      dm.facts = (dm.facts || []).filter(function(f) { return f.tag !== tag; });
      dm.facts.push({ day: readDayKey(), act: dm.act, tag: String(tag || 'note'), text: String(text).slice(0, 120) });
      dm.facts = dm.facts.slice(-8);
    }
    saveCache(cache); return dm;
  }
  function trustRankKey(v) { return v >= 2 ? 'ally' : (v >= 1 ? 'high' : (v <= -1 ? 'low' : 'mid')); }
  function applyTrust(dm, delta) {
    if (!dm || !delta || typeof delta !== 'object') return;
    for (var h = 0; h < 4; h++) {
      var d = Number(delta[h] !== undefined ? delta[h] : delta[String(h)]);
      if (d) dm.trust[h] = Math.max(-3, Math.min(3, (dm.trust[h] || 0) + Math.round(d)));
    }
  }
  function modelTrust(s, dm) {
    if (s && Array.isArray(s.dtr) && s.dtr.length === 4) return s.dtr.slice(0, 4);
    if (s && Array.isArray(s.dst) && s.dst.some(Boolean)) return [0, 0, 0, 0];
    return (dm && Array.isArray(dm.trust) && dm.trust.length === 4) ? dm.trust.slice(0, 4) : [0, 0, 0, 0];
  }
  function dmTrustStrip(dm) {
    var rMap = (dmLore && dmLore.trustRanks) || { low: 'Скепсис', mid: 'Сдержан', high: 'Уважает', ally: 'Соратник' };
    var hMap = (dmLore && dmLore.heroes) || HERO_DEF;
    return [0, 1, 2, 3].map(function(i) {
      var v = (dm.trust && dm.trust[i]) || 0, hm = hMap[String(i)] || HERO_DEF[i], rk = trustRankKey(v);
      var cls = v >= 2 ? ' is-ally' : (v <= -1 ? ' is-low' : '');
      return '<span class="ndai-tr' + cls + '" title="' + esc(hm.name + ': ' + (rMap[rk] || rk)) + '">' + hm.icon + (v > 0 ? '+' + v : v) + '</span>';
    }).join(' ');
  }
  function syncDmMap(s) {
    if (!s || !(s.mp >= 1)) return getDmMemory();
    var cache = getCache(), dm = cache.dm;
    if (dm.map === s.mp) return dm;
    dm.map = s.mp; dm.act = 1; dm.seen = {}; dm.wkSeen = {}; dm.scenes = {}; dm.replies = {};
    dm.trust = (dm.trust || [0, 0, 0, 0]).map(function(v) { return v > 0 ? v - 1 : (v < 0 ? v + 1 : 0); });
    dm.facts = (dm.facts || []).slice(-2);
    saveCache(cache); dmExpanded = false; dmReplyOpen = false; dmReqSig = ''; dmRetryAfter = 0;
    return dm;
  }
  function resetCampaignStory() {
    var cache = getCache(); cache.dm = defaultDm(1); cache.chronicle = []; saveCache(cache);
    dmExpanded = false; dmReplyOpen = false; dmReqSig = ''; dmRetryAfter = 0;
  }
  function onCaptivityResolved(kind, capHero, rescuerHero) {
    if (kind !== 'intercept' && kind !== 'exchange' && kind !== 'escape') return;
    var ch = (typeof capHero === 'number' && capHero >= 0 && capHero <= 3) ? capHero : 1;
    var hasRes = (typeof rescuerHero === 'number' && rescuerHero >= 0 && rescuerHero <= 3 && rescuerHero !== ch);
    var rh = hasRes ? rescuerHero : ((ch + 1) % 4);
    var cache = getCache(), dm = cache.dm;
    if (ch === 1) dm.sageFate = kind;
    dm.seen.cap_ambush = 'cap_' + kind;
    var canonRow = ch === 1 && (kind !== 'intercept' || !hasRes || rh === 0);
    var row = canonRow ? (dmLore && dmLore.aftermath && dmLore.aftermath[kind]) : null;
    var st = row ? row[0] : (kind === 'intercept' ? 'iron' : (kind === 'exchange' ? 'guile' : 'vow'));
    var hNm = (HERO_DEF[ch] && HERO_DEF[ch].name) || 'Герой';
    var rNm = (HERO_DEF[rh] && HERO_DEF[rh].name) || 'Герой';
    var hGen = HERO_GEN[ch] || hNm;
    var txt = row ? row[1] : (kind === 'intercept' ? (hasRes ? ('Конвой разбит — ' + rNm + ' освободил ' + hGen + ' в бою.') : ('Конвой разбит — «' + hNm + '» освобождён в бою.')) : (kind === 'exchange' ? (ch === 3 ? 'Дипломатический выкуп освободил Посла без боя.' : ('Посол выменял «' + hNm + '» без боя.')) : ('«' + hNm + '» сам вырвался из плена спустя 3 дня.')));
    var trDelta = row ? row[2] : (kind === 'intercept' ? (function() { var o = {}; o[rh] = 1; o[ch] = 1; return o; })() : (kind === 'exchange' ? { 3: 1 } : { 2: 1 }));
    dm.stance[st] = (dm.stance[st] || 0) + 1;
    if (trDelta) applyTrust(dm, trDelta);
    var factTag = ch === 1 ? 'sage_fate' : ('cap_fate_' + ch);
    dm.facts = (dm.facts || []).filter(function(f) { return f.tag !== factTag; });
    dm.facts.push({ day: readDayKey(), act: dm.act, tag: factTag, text: txt });
    dm.facts = dm.facts.slice(-8); saveCache(cache);
    var sCap = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
    if (sCap) syncDmTrustToModel(sCap, trDelta, st);
  }
  function isDmVisible(s) {
    if (!s || !dmLore) return false;
    var cfg = getConfig();
    if (!cfg.enabled || cfg.roles.spirit === false) return false;
    var isWd = Boolean(root && root.navigator && root.navigator.webdriver);
    return !(isWd && !isConfigured());
  }
  function prologueIdOf(s) {
    if ((s.mp || 1) === 1) return 'act1_gates';
    var M = root && root.NeuroDeckC3Model, bio = M && M.activeBiome ? M.activeBiome(s) : '';
    return bio === 'shattered' ? 'map_shattered' : (bio === 'iron_bastion' ? 'map_iron' : 'map_frost');
  }
  function dmContextMeta(s) {
    var M = root && root.NeuroDeckC3Model, D = root && root.NeuroDeckC3Data;
    var sh = M && M.shadowSum ? Math.round(M.shadowSum(s) * 10) / 10 : 0;
    var worstF = -1, worstP = -1;
    for (var f = 0; f < 4; f++) if (s.fac && s.fac[f] && !s.fac[f].dead) {
      var pw = M && M.facPower ? M.facPower(s, f) : 0;
      if (pw > worstP) { worstP = pw; worstF = f; }
    }
    var nemKeys = s.nem ? Object.keys(s.nem) : [], nemNode = nemKeys.length ? parseInt(nemKeys[0], 10) : -1;
    var nemObj = nemNode >= 0 ? s.nem[nemNode] : null;
    var mir = summarizeMirror(s, M, D)[0] || null;
    var hasW = (s.wn || []).some(function(w) { return w && (w.d > 0 || w.need > 0); });
    var hasSt = M && M.heroSupply ? [0, 1, 2, 3].some(function(h) { return M.heroSupply(s, h) === 0; }) : false;
    var nemMeta = (nemNode >= 0 && M && M.nemesisAt) ? M.nemesisAt(s, nemNode) : null;
    var nemBaseNm = (nemMeta && nemMeta.name) || (nemObj && (nemObj.name || (D && D.NEMESIS_NAMES && D.NEMESIS_NAMES[nemObj.f]))) || '';
    return { sh: sh, worstF: worstF, viceName: (worstF >= 0 && D && D.FACTIONS && D.FACTIONS[worstF]) ? D.FACTIONS[worstF].name : 'Порок', nemNode: nemNode, nemObj: nemObj, nemName: nemObj ? ((nemBaseNm || 'Капитан Порока') + ' (ур.' + (nemObj.lvl || 1) + ')') : '', mir: mir, mirText: mir ? (mir.sphere + (mir.weekday ? ' · ' + mir.weekday : ' · Домино')) : '', attrition: Boolean(hasW || hasSt || (s.deb || 0) > 0) };
  }
  function pickWeeklyStorylet(s, dm, ctx) {
    var wkKey = (s.mp || 1) + ':' + (s.wk || 0);
    if (dm.wkSeen && dm.wkSeen[wkKey]) {
      var prev = dm.wkSeen[wkKey];
      return dm.seen && dm.seen[wkKey + ':' + prev] ? '' : prev;
    }
    if (ctx.sh >= 3 && ctx.worstF >= 0) return 'wk_ultimatum';
    if (ctx.mir) return 'wk_mirror';
    if (ctx.nemObj) return 'wk_nemesis';
    if (ctx.attrition) return 'wk_attrition';
    if ((s.wk || 0) >= 1 && s.res && s.res.g >= 75) return 'wk_treasury';
    if ((s.wk || 0) >= 1) return 'wk_front';
    return '';
  }
  function detectDmSceneId(s) {
    var M = root && root.NeuroDeckC3Model, dm = syncDmMap(s), prol = prologueIdOf(s);
    if (s.done) return s.imfail ? 'act4_defeat' : 'act4_victory';
    if (s.cap) return 'cap_ambush';
    if (M && M.citadelReady && M.citadelReady(s) && !dm.seen.act3_ring) return 'act3_ring';
    if (M && M.lairsLeft && M.lairsLeft(s) <= 4 && !dm.seen.act2_frontier) return 'act2_frontier';
    if (!dm.seen[prol] && (!M || !M.lairsLeft || M.lairsLeft(s) >= 5)) return prol;
    var wkSid = pickWeeklyStorylet(s, dm, dmContextMeta(s));
    if (wkSid) return wkSid;
    if (M && M.citadelReady && M.citadelReady(s)) return 'act3_ring';
    if (M && M.lairsLeft && M.lairsLeft(s) <= 4) return 'act2_frontier';
    return prol;
  }
  function sceneSeenKey(s, sid) { return sid.indexOf('wk_') === 0 ? ((s.mp || 1) + ':' + (s.wk || 0) + ':' + sid) : sid; }
  function fillDmTpl(str, s, ctx) {
    return String(str || '').replace(/\{SHADOWS\}/g, String(ctx.sh)).replace(/\{VICE\}/g, ctx.viceName).replace(/\{MIRROR\}/g, ctx.mirText || 'слабый день').replace(/\{NEMESIS\}/g, ctx.nemName || 'Немезида').replace(/\{GOLD\}/g, String((s.res && s.res.g) || 0));
  }
  function firstSabotageTarget(s, M) {
    if (!s || !M || !M.diploState) return -1;
    var can = function(f) { return M.diploCanAct ? M.diploCanAct(s, f) : !M.diploState(s, f); };
    for (var f = 0; f < 4; f++) if (s.fac[f] && !s.fac[f].dead && can(f)) return f;
    return -1;
  }
  function firstOpenableTrade(s, M, D) {
    if (!s || !M || !D || !D.TRADE_ROUTES || !M.tradeConnected) return null;
    var open = Array.isArray(s.trd) ? s.trd : [];
    for (var i = 0; i < D.TRADE_ROUTES.length; i++) {
      var rt = D.TRADE_ROUTES[i];
      if (open.indexOf(rt.id) < 0 && M.tradeConnected(s, rt.id)) return rt;
    }
    return null;
  }
  function resolveDmScene(s) {
    var sid = detectDmSceneId(s), base = dmLore && dmLore.scenes && dmLore.scenes[sid];
    if (!base) return null;
    var dm = getDmMemory(), M = root && root.NeuroDeckC3Model, D = root && root.NeuroDeckC3Data, ctx = dmContextMeta(s);
    var trCur = modelTrust(s, dm);
    var ciM = (sid === 'cap_ambush' && s.cap && M && M.captiveInfo) ? M.captiveInfo(s) : null;
    var seenK = sceneSeenKey(s, sid), sig = seenK + '|' + (dm.sageFate || '') + '|' + (ciM ? (ciM.h + ':' + ciM.f + ':' + (s.cap.st || 0) + ':' + ciM.left + ':' + ciM.to) : 0) + '|' + trCur.join(',');
    var c = dm.scenes && dm.scenes[seenK] && dm.scenes[seenK].sig === sig ? dm.scenes[seenK] : null;
    var actLbl = base.actLabel, narration = c ? c.narration : fillDmTpl(base.narration, s, ctx);
    var capNm = ciM ? ((D && D.HERO_NAME && D.SPHERES) ? D.HERO_NAME[D.SPHERES[ciM.h]] : (HERO_DEF[ciM.h] ? HERO_DEF[ciM.h].name : 'Герой')) : '';
    var capGen = ciM ? (HERO_GEN[ciM.h] || capNm) : '';
    if (!c && ciM && (ciM.h !== 1 || ciM.to !== 0 || ciM.f !== 1)) {
      var facNm0 = (D && D.FACTIONS && D.FACTIONS[ciM.f]) ? D.FACTIONS[ciM.f].name : 'Порока';
      var toNm0 = (D && D.HERO_NAME && D.SPHERES) ? D.HERO_NAME[D.SPHERES[ciM.to]] : (HERO_DEF[ciM.to] ? HERO_DEF[ciM.to].name : 'союзник');
      var spNm0 = (D && D.SPHERE_NAME && D.SPHERES) ? D.SPHERE_NAME[D.SPHERES[ciM.h]] : '';
      actLbl = ciM.h === 1 ? base.actLabel : ('Кризис · Плен: ' + capNm);
      narration = 'Штурм захлебнулся: «' + capNm + '» в плену у «' + facNm0 + '». Конвой ведёт пленника к Оплоту (' + ciM.left + ' дн.). Дела сферы «' + spNm0 + '» работают как обычно — их ОД перехватывает «' + toNm0 + '».';
    }
    if (!c && sid !== 'act1_gates' && sid !== 'cap_ambush' && dm.sageFate && dmLore.echoes && dmLore.echoes[dm.sageFate]) {
      narration += ' ' + dmLore.echoes[dm.sageFate];
    }
    var rawVoices = (c && c.voices && c.voices.length) ? c.voices : (base.voices || []).filter(function(v) { return !(ciM && v.h === ciM.h); }).map(function(v) {
      var txt = fillDmTpl(v.text, s, ctx), q = dmLore.trustQuips && dmLore.trustQuips[String(v.h)], tv = trCur[v.h] || 0;
      if (ciM && ciM.h !== 1) txt = txt.replace(/Мудреца/g, capGen).replace(/Мудрец/g, capNm).replace(/к Академии/g, 'в город').replace(/к Обелиску с двумя ходами/g, 'к рубежу или конвою');
      else if (ciM && ((s.mp || 1) >= 2 || ciM.to !== 0)) txt = txt.replace(/к Обелиску с двумя ходами/g, 'к рубежу или конвою');
      if (q && tv <= -1 && q.low) txt = q.low + ' ' + txt;
      else if (q && tv >= 2 && q.ally && (sid === 'act3_ring' || sid.indexOf('wk_') === 0)) txt = txt + ' ' + q.ally;
      return { h: v.h, text: txt };
    });
    if (!c && ciM && ciM.h !== 1 && !rawVoices.some(function(v) { return v.h === ciM.to; })) {
      rawVoices.unshift({ h: ciM.to, text: 'Я готов перехватить конвой на рубеже — вытащим ' + capGen + ' силой!' });
    }
    var canDip = function(f) { return M && (M.diploCanAct ? M.diploCanAct(s, f) : !M.diploState(s, f)); };
    var choices = (base.choices || []).map(function(ch) {
      var dis = false, stake = (c && c.choiceNotes && c.choiceNotes[ch.id]) || ch.stake, lbl = fillDmTpl(ch.label, s, ctx), fact = ch.fact;
      if (typeof ch.hero === 'number' && trCur[ch.hero] >= 2 && (sid === 'act3_ring' || sid.indexOf('wk_') === 0)) lbl = '★ ' + lbl;
      if (ch.id === 'cap_intercept' && s.cap && M && M.canInterceptCaptive) {
        var pickI = pickCaptiveRescuer(s, M), resH = pickI ? pickI.h : 0, ic = pickI ? pickI.ic : M.canInterceptCaptive(s, resH);
        var resMeta = HERO_DEF[resH] || HERO_DEF[0];
        var resNm = (D && D.HERO_NAME && D.SPHERES) ? D.HERO_NAME[D.SPHERES[resH]] : resMeta.name;
        var resGen = HERO_GEN[resH] || resNm;
        if (ic && ic.ok) { lbl = '⚔ Перехватить конвой (' + ic.apCost + ' ОД)'; stake = resNm + ' (' + ic.power + ' vs ' + ic.escort + ') · бой и потери'; }
        else {
          if (resH !== 0) lbl = resH === 3 ? '⚔ Перехват (Посол): готовить удар' : (resMeta.icon + ' Путь ' + resGen + ': готовить перехват');
          stake = (ic && ic.reason === 'pos' ? ('К «' + resNm + '» (подведи к рубежу / конвою)') : ('Нужно ' + ((ic && ic.apCost) || 1) + ' ОД «' + resNm + '»')) + ' · эскорт ' + ((ic && ic.escort) || 20);
        }
        if (ciM && ciM.h !== 1) fact = 'На совете о плене ' + capGen + ' ты выбрал силовой перехват конвоя.';
      } else if (ch.id === 'cap_exchange' && ciM) {
        var ci = ciM, dip = !canDip(ci.f);
        var facNm = (D && D.FACTIONS && D.FACTIONS[ci.f]) ? D.FACTIONS[ci.f].name : 'фракции';
        dis = Boolean(dip || s.res['in'] < ci.exCost['in'] || s.res.g < ci.exCost.g);
        if (ci.h === 3) lbl = '🤝 Дипломатический выкуп: освободить Посла';
        if (dis) stake = dip ? ('Дипломатия «' + facNm + '» занята') : ('Нужно ' + ci.exCost['in'] + '🤝 и ' + ci.exCost.g + '💰');
        else if (ci.h !== 1 && !(c && c.choiceNotes && c.choiceNotes[ch.id])) stake = ci.exCost['in'] + '🤝 + ' + ci.exCost.g + '💰 + слот дипломатии недели · 0 ОД, без боя · 🤝+1';
        if (ci.h !== 1) fact = ci.h === 3 ? 'На совете о плене Посла ты решил выкупить его дипломатией.' : ('На совете о плене ' + capGen + ' ты доверил спасение дипломатии Посла.');
      } else if (ch.id === 'cap_wait' && ciM) {
        lbl = (ciM.h === 2 ? '🕯 Путь выдержки' : '🕯 Путь Подвижника') + ': переждать плен (' + ciM.left + ' дн.)';
        if (!(c && c.choiceNotes && c.choiceNotes[ch.id])) stake = '0 ОД и 0 ресурсов · ' + capNm + ' вырвется сам (+0.5 тени) · 🕯+1';
        fact = 'На совете о плене ты решил беречь армии и дождаться побега ' + capGen + '.';
      } else if ((ch.id === 'act1_vow' || ch.id === 'wk_truce') && s.fac && ((s.lz && s.lz.on) || s.fac.some(function(f) { return f.truce; }) || (ch.id === 'act1_vow' && s.fac[1] && s.fac[1].dead))) {
        dis = true; stake = (ch.id === 'act1_vow' && s.fac[1] && s.fac[1].dead) ? 'Рассеянность уже разбита' : 'Перемирие уже активно / лазарет';
      } else if ((ch.id === 'act2_sabotage' || ch.id === 'wk_sabotage') && M && M.diploCost) {
        var tf = (ch.id === 'wk_sabotage' && ctx.nemObj && canDip(ctx.nemObj.f)) ? ctx.nemObj.f : (ch.id === 'wk_sabotage' && ctx.worstF >= 0 && canDip(ctx.worstF) ? ctx.worstF : firstSabotageTarget(s, M));
        var cs = M.diploCost(s, 'sabotage');
        dis = tf < 0 || s.res.g < cs.g || s.res['in'] < cs['in'];
        var tfNm = (tf >= 0 && D && D.FACTIONS && D.FACTIONS[tf]) ? D.FACTIONS[tf].name : 'Порока';
        stake = tf < 0 ? 'Дипломатия занята' : (dis ? ('Нужно ' + cs.g + '💰 ' + cs['in'] + '🤝') : ('Саботаж «' + tfNm + '» (' + cs.g + '💰 ' + cs['in'] + '🤝)'));
      } else if (ch.id === 'wk_provoke' && M && M.diploCost) {
        var cp = M.diploCost(s, 'provoke'), dpW = ctx.worstF >= 0 && !canDip(ctx.worstF);
        dis = ctx.worstF < 0 || Boolean(dpW) || s.res.g < cp.g;
        stake = dpW ? 'Дипломатия уже занята' : (dis ? ('Нужно ' + cp.g + '💰') : ('Вызов «' + ctx.viceName + '» → Натиск (' + cp.g + '💰)'));
      } else if (ch.id === 'wk_nem_scout' && M && M.isScouted) {
        var scCost = M.scoutCost ? M.scoutCost(s) : ((D && D.C && D.C.SCOUT_COST) || 15);
        dis = ctx.nemNode < 0 || M.isScouted(s, ctx.nemNode) || s.res.g < scCost;
        stake = ctx.nemNode < 0 || M.isScouted(s, ctx.nemNode) ? 'Немезида уже разведан' : (dis ? ('Нужно ' + scCost + '💰') : ('Разведка узла Немезиды (−20% силы · ' + scCost + '💰)'));
      } else if (ch.id === 'wk_rest' && M && M.restLeft) {
        var tmr = dayAddKey(s.day, 1);
        var rl = tmr ? M.restLeft(s, tmr) : 0, isR = Boolean(tmr && M.isRestDay && M.isRestDay(s, tmr));
        dis = !tmr || rl <= 0 || isR;
        stake = isR ? 'На завтра уже объявлен отдых' : (rl <= 0 ? 'Лимит отдыха на неделе исчерпан (2/2)' : ('Объявить отдых на завтра (осталось ' + rl + '/2 на неделе)'));
      } else if (ch.id === 'wk_trade') {
        var trt = firstOpenableTrade(s, M, D), tc = (trt && M && M.tradeOpenCost) ? M.tradeOpenCost(s, trt.id) : ((D && D.C && D.C.TRADE_OPEN_COST) || 35);
        dis = !trt || s.res.g < tc;
        stake = !trt ? 'Нет связанного свободного торгового пути' : (dis ? ('Нужно ' + tc + '💰') : ('Открыть путь «' + trt.name + '» (' + tc + '💰)'));
      } else if (ch.id === 'wk_mirror_focus' && M && M.focusSiege) {
        dis = Boolean(M.focusSiege(s));
        if (dis) stake = 'Фокус-осада уже активна';
      }
      return { id: ch.id, label: lbl, stake: stake, stance: ch.stance, trust: ch.trust, fact: fact, disabled: dis };
    });
    return {
      id: sid, seenKey: seenK, sig: sig, act: base.act, actLabel: actLbl, title: c ? c.title : fillDmTpl(base.title, s, ctx),
      narration: narration, voices: rawVoices, choices: choices,
      source: c ? 'ai' : 'lore', model: c ? (c.model || '') : '',
      resolved: dm.seen ? (dm.seen[seenK] || '') : '',
      reply: dm.replies ? (dm.replies[seenK] || null) : null
    };
  }
  function buildDmSnapshot(s, sc) {
    var M = root && root.NeuroDeckC3Model, D = root && root.NeuroDeckC3Data, dm = getDmMemory();
    var ci = !s.done && s.cap && M && M.captiveInfo ? M.captiveInfo(s) : null;
    var bio = M && M.biomeMeta ? M.biomeMeta(s) : null;
    return {
      sceneId: sc.id, act: sc.act, actLabel: sc.actLabel, map: s.mp || 1, biome: bio ? bio.name : '', wk: (s.wk || 0) + 1, day: s.day || readDayKey(),
      gold: s.res ? s.res.g : 0, lairsLeft: M && M.lairsLeft ? M.lairsLeft(s) : 5,
      captiveHero: ci ? ci.h : null, captiveNode: (ci && D && D.NODES && D.NODES[ci.node]) ? D.NODES[ci.node].name : '', captiveLeft: ci ? ci.left : 0, escort: ci ? ci.escort : 0,
      sageFate: dm.sageFate || '', rulerStance: dmTopStance(dm), heroTrust: modelTrust(s, dm), storyFacts: dmMemorySummary(5),
      legalChoiceIds: sc.choices.map(function(x) { return x.id; }),
      cards: readCards().filter(function(x) { return x && !x.trad; }).slice(0, 6).map(function(x) { return x.name + '(' + x.stat + ')'; })
    };
  }
  function requestDmScene(s, force) {
    if (!s || dmBusy || !isEnabled('spirit') || !isConfigured() || !isDmVisible(s)) return Promise.resolve(null);
    var sc = resolveDmScene(s);
    if (!sc) return Promise.resolve(null);
    if (!force && (sc.source === 'ai' || (dmReqSig === sc.sig && Date.now() < dmRetryAfter))) return Promise.resolve(sc);
    var reqMap = s.mp || 1;
    var reqEpoch = cfgEpoch;
    dmBusy = true; dmReqSig = sc.sig; dmRetryAfter = Infinity;
    if (hooks.rerender) hooks.rerender();
    return postOracle('dm', buildDmSnapshot(s, sc), { timeoutMs: 12000 }).then(function(res) {
      dmBusy = false;
      if (cfgEpoch !== reqEpoch || !isEnabled('spirit')) {
        dmRetryAfter = 0;
        return null;
      }
      if (res && res.data && typeof res.data.narration === 'string' && res.data.narration.trim()) {
        var cache = getCache();
        if ((cache.dm.map || 1) !== reqMap) {
          dmRetryAfter = 0;
          return null;
        }
        var cn = {};
        if (res.data.choiceNotes && typeof res.data.choiceNotes === 'object' && !Array.isArray(res.data.choiceNotes)) {
          Object.keys(res.data.choiceNotes).filter(isSafeDmKey).slice(0, 8).forEach(function(ck) {
            if (typeof res.data.choiceNotes[ck] === 'string') cn[ck] = res.data.choiceNotes[ck].slice(0, 140);
          });
        }
        putLru(cache.dm.scenes, sc.seenKey, {
          sig: sc.sig,
          title: (typeof res.data.title === 'string' && res.data.title.trim()) ? res.data.title.slice(0, 100) : sc.title,
          narration: res.data.narration.slice(0, 1200),
          voices: sanitizeVoices(res.data.voices),
          choiceNotes: cn,
          model: typeof res.model === 'string' ? res.model.slice(0, 80) : ''
        }, 8);
        if (typeof res.data.memoryLine === 'string' && res.data.memoryLine.trim()) {
          cache.chronicle = (cache.chronicle || []).concat([{ ts: Date.now(), day: readDayKey(), event: sc.id, line: res.data.memoryLine.slice(0, 160) }]).slice(-6);
        }
        saveCache(cache);
        dmRetryAfter = 0;
      } else {
        dmRetryAfter = Date.now() + 30000;
      }
      if (hooks.rerender) hooks.rerender();
      var curS = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : s;
      return resolveDmScene(curS || s);
    }).catch(function() {
      dmBusy = false;
      if (cfgEpoch !== reqEpoch) { dmRetryAfter = 0; return null; }
      dmRetryAfter = Date.now() + 30000;
      if (hooks.rerender) hooks.rerender();
      return null;
    });
  }
  function syncDmTrustToModel(s, delta, stanceKey) {
    var M = root && root.NeuroDeckC3Model;
    if (!s || !M) return;
    if (delta && typeof M.adjustHeroTrust === 'function') M.adjustHeroTrust(s, delta);
    if (stanceKey && typeof M.bumpStance === 'function') M.bumpStance(s, stanceKey);
    if (root && typeof root.saveGameState === 'function') { try { root.saveGameState(); } catch (e) {} }
  }
  function sendDmTone(tone) {
    var s = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
    var D = root && root.NeuroDeckC3Data;
    var tpl = (D && D.DM_OFFLINE_REPLIES && typeof tone === 'string' && Object.prototype.hasOwnProperty.call(D.DM_OFFLINE_REPLIES, tone))
      ? D.DM_OFFLINE_REPLIES[tone]
      : null;
    if (!s || !tpl) return false;
    var sc = resolveDmScene(s); if (!sc || sc.reply || sc.resolved) return false;
    var cache = getCache();
    putLru(cache.dm.replies, sc.seenKey, { speech: tpl.speech, voices: sanitizeVoices(tpl.voices), trustDelta: tpl.trust, memoryLine: tpl.memoryLine }, 6);
    if (cache.dm.stance && Object.prototype.hasOwnProperty.call(cache.dm.stance, tone)) {
      cache.dm.stance[tone] = (cache.dm.stance[tone] || 0) + 1;
    }
    applyTrust(cache.dm, tpl.trust);
    var rTag = 'reply_' + sc.seenKey;
    cache.dm.facts = (cache.dm.facts || []).filter(function(f) { return f.tag !== rTag; });
    cache.dm.facts.push({ day: readDayKey(), act: cache.dm.act, tag: rTag, text: String(tpl.memoryLine || '').slice(0, 120) });
    cache.dm.facts = cache.dm.facts.slice(-8);
    saveCache(cache);
    syncDmTrustToModel(s, tpl.trust, tone);
    dmReplyOpen = false;
    if (hooks.rerender) hooks.rerender();
    return true;
  }
  function sendDmReply(speech) {
    var txt = String(speech || '').trim().slice(0, 120);
    var s = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
    if (!txt || !s || dmReplyBusy || !isConfigured()) return Promise.resolve(null);
    var sc = resolveDmScene(s); if (!sc || sc.reply || sc.resolved) return Promise.resolve(null);
    var reqMap = s.mp || 1;
    var reqEpoch = cfgEpoch;
    dmReplyBusy = true;
    if (hooks.rerender) hooks.rerender();
    var snap = buildDmSnapshot(s, sc); snap.speech = txt;
    return postOracle('dm_reply', snap, { timeoutMs: 12000 }).then(function(res) {
      dmReplyBusy = false; dmReplyOpen = false;
      if (cfgEpoch !== reqEpoch || !isConfigured()) return null;
      if (res && res.data && (res.data.voices || res.data.memoryLine)) {
        var cache = getCache();
        if ((cache.dm.map || 1) !== reqMap) { if (hooks.rerender) hooks.rerender(); return null; }
        var cleanVoices = sanitizeVoices(res.data.voices);
        var memLine = typeof res.data.memoryLine === 'string' ? res.data.memoryLine.slice(0, 160) : '';
        putLru(cache.dm.replies, sc.seenKey, { speech: txt, voices: cleanVoices, trustDelta: res.data.trustDelta || null, memoryLine: memLine }, 6);
        if (res.data.trustDelta) applyTrust(cache.dm, res.data.trustDelta);
        if (memLine) {
          cache.chronicle = (cache.chronicle || []).concat([{ ts: Date.now(), day: readDayKey(), event: 'dm_reply', line: memLine }]).slice(-6);
          var rTag = 'reply_' + sc.seenKey;
          cache.dm.facts = (cache.dm.facts || []).filter(function(f) { return f.tag !== rTag; });
          cache.dm.facts.push({ day: readDayKey(), act: cache.dm.act, tag: rTag, text: memLine.slice(0, 120) });
          cache.dm.facts = cache.dm.facts.slice(-8);
        }
        saveCache(cache);
        var curS = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
        if (res.data.trustDelta && curS && (curS.mp || 1) === reqMap) syncDmTrustToModel(curS, res.data.trustDelta, null);
      }
      if (hooks.rerender) hooks.rerender();
      return res && res.data;
    }).catch(function() { dmReplyBusy = false; if (cfgEpoch === reqEpoch && hooks.rerender) hooks.rerender(); return null; });
  }
  function dmCardHtml(s) {
    if (!isDmVisible(s)) return '';
    var sc = resolveDmScene(s); if (!sc) return '';
    var dm = getDmMemory(), hMap = (dmLore && dmLore.heroes) || HERO_DEF;
    var badge = sc.source === 'ai' ? '<span class="ndai-mdl">✦ NVIDIA</span>' : '<span class="ndai-mdl">📖 Хроника</span>';
    var refBtn = isConfigured() ? ('<button type="button" class="ndai-mini-btn" data-ndai="dm-refresh"' + (dmBusy ? ' disabled' : '') + '>' + (dmBusy ? '⏳' : '🔄') + '</button>') : '';
    if (sc.resolved && !dmExpanded) {
      var chObj = sc.choices.filter(function(x) { return x.id === sc.resolved; })[0];
      return '<div class="ndai-dm is-done" role="region" aria-label="Хроника Мастера"><div class="ndai-head"><b>📜 ' + esc(sc.actLabel) + '</b><div class="ndai-dm-hbtns">' + badge + '<button type="button" class="ndai-mini-btn" data-ndai="dm-toggle">📖 Совет</button></div></div><div class="ndai-muted">' + esc(chObj ? chObj.label : sc.title) + '</div></div>';
    }
    var voicesHtml = sanitizeVoices(sc.voices).map(function(v) {
      var hm = heroMeta(hMap, v.h);
      return '<div class="ndai-dm-voice"><b>' + esc(hm.icon || '⚔') + ' ' + esc(hm.name || 'Герой') + ':</b> «' + esc(v.text) + '»</div>';
    }).join('');
    var repHtml = '';
    if (sc.reply) {
      repHtml = '<div class="ndai-dm-replyout"><div class="ndai-dm-voice"><b>👑 Ты:</b> «' + esc(sc.reply.speech) + '»</div>' + sanitizeVoices(sc.reply.voices).map(function(v) {
        var hm = heroMeta(hMap, v.h);
        return '<div class="ndai-dm-voice"><b>' + esc(hm.icon || '⚔') + ' ' + esc(hm.name || 'Герой') + ':</b> «' + esc(v.text) + '»</div>';
      }).join('') + '</div>';
    } else if (isConfigured()) {
      repHtml = dmReplyOpen
        ? '<div class="ndai-dm-rform"><input type="text" class="ndai-input" id="ndDmSpeech" placeholder="Скажи слово Совету (до 120 симв.)…" maxlength="120" autocomplete="off"' + (dmReplyBusy ? ' disabled' : '') + ' /><button type="button" class="demo-btn primary ndai-send-btn" data-ndai="dm-reply-send"' + (dmReplyBusy ? ' disabled' : '') + '>' + (dmReplyBusy ? '⏳' : '→') + '</button></div>'
        : '<button type="button" class="ndai-mini-btn ndai-dm-rbtn" data-ndai="dm-reply-open">✍ Ответить Совету</button>';
    } else {
      var Dtone = root && root.NeuroDeckC3Data, tones = Dtone && Dtone.DM_OFFLINE_REPLIES;
      if (tones && !sc.resolved) {
        repHtml = '<div class="ndai-evo-acts">' + ['iron', 'guile', 'vow'].map(function(tk) {
          return tones[tk] ? '<button type="button" class="ndai-chip" data-ndai="dm-tone" data-tone="' + tk + '">' + esc(tones[tk].label) + '</button>' : '';
        }).join('') + '</div>';
      }
    }
    var M1 = root && root.NeuroDeckC3Model, D1 = root && root.NeuroDeckC3Data, docHtml = '';
    if (M1 && D1 && D1.DOCTRINES && M1.canAdoptDoctrine && M1.canAdoptDoctrine(s)) {
      docHtml = '<div class="ndai-dm-capmeta"><b>👑 Доктрина Королевства (на всю карту, 0 ОД):</b><div class="ndai-evo-acts">' +
        (D1.DOCTRINE_KEYS || []).map(function(dk) {
          var dm0 = D1.DOCTRINES[dk];
          return dm0 ? '<button type="button" class="ndai-chip" data-c3="adopt-doc" data-doc="' + dk + '" title="' + esc(dm0.plus + ' / ' + dm0.minus) + '">' + dm0.icon + ' ' + esc(dm0.name) + '</button>' : '';
        }).join('') + '</div></div>';
    }
    var choicesHtml = sc.choices.map(function(ch) {
      var picked = sc.resolved === ch.id;
      var isDis = Boolean(ch.disabled || sc.resolved);
      return '<button type="button" class="ndai-dm-choice' + (picked ? ' is-picked' : '') + '" data-ndai="dm-choose" data-cid="' + esc(ch.id) + '"' + (isDis ? ' disabled' : '') + '><b>' + esc(ch.label) + (picked ? ' ✓' : '') + '</b><span>' + esc(ch.stake) + '</span></button>';
    }).join('');
    var hideBtn = sc.resolved ? '<button type="button" class="ndai-mini-btn" data-ndai="dm-toggle">▲</button>' : '';
    var trSource = modelTrust(s, dm);
    var trBar = trSource.some(Boolean) ? ('<div class="ndai-dm-trust">Совет: ' + dmTrustStrip({ trust: trSource }) + '</div>') : '';
    var capMetaHtml = '';
    if (sc.id === 'cap_ambush') {
      var M0 = root && root.NeuroDeckC3Model, D0 = root && root.NeuroDeckC3Data;
      var ci0 = M0 && M0.captiveInfo ? M0.captiveInfo(s) : null;
      if (ci0 && D0 && D0.NODES) {
        var rt0 = (ci0.route || []).map(function(nid) { return (D0.NODES[nid] && D0.NODES[nid].name) || ''; }).filter(Boolean).join(' → ');
        var capNodeNm = (D0.NODES[ci0.node] && D0.NODES[ci0.node].name) || '';
        var pick0 = pickCaptiveRescuer(s, M0), resH0 = pick0 ? pick0.h : ci0.to, ic0 = pick0 ? pick0.ic : null;
        var twBtn0 = (root && root.NDC3BattleUI && typeof root.NDC3BattleUI.openConvoy === 'function')
          ? ('<div class="ndai-evo-acts"><button type="button" class="ndai-chip" data-c3="cap-tw" data-h="' + resH0 + '"' + (ic0 && ic0.ok ? '' : ' disabled title="Подведи героя к конвою (нужно ' + ((ic0 && ic0.apCost) || 1) + ' ОД)"') + '>🎯 Засада вручную (' + ((ic0 && ic0.apCost) || 1) + ' ОД · ' + esc(D0.HERO_NAME[D0.SPHERES[resH0]]) + ')</button></div>')
          : '';
        capMetaHtml = '<div class="ndai-dm-capmeta">⛓ Конвой: <b>' + esc(capNodeNm) + '</b> (' + ci0.left + ' дн.) · ' + esc(rt0) + ' · ОД → <b>' + esc(D0.HERO_NAME[D0.SPHERES[ci0.to]]) + '</b>' + twBtn0 + '</div>';
      }
    }
    return '<div class="ndai-dm" data-scene="' + esc(sc.id) + '" role="region" aria-label="Мастер Хроники"><div class="ndai-head"><b>📜 ' + esc(sc.actLabel) + '</b><div class="ndai-dm-hbtns">' + badge + refBtn + hideBtn + '</div></div><div class="ndai-verdict">' + esc(sc.title) + '</div><div class="ndai-dm-prose">' + esc(sc.narration) + '</div>' + capMetaHtml + docHtml + trBar + (voicesHtml ? '<div class="ndai-dm-voices">' + voicesHtml + '</div>' : '') + repHtml + '<div class="ndai-dm-choices" role="group" aria-label="Решения совета">' + choicesHtml + '</div></div>';
  }
  function chooseDmOption(choiceId) {
    var s = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
    if (!s) return false;
    var sc = resolveDmScene(s); if (!sc || sc.resolved) return false;
    var ch = sc.choices.filter(function(x) { return x.id === choiceId; })[0];
    if (!ch || ch.disabled) return false;
    var execRes = hooks.dmExec ? hooks.dmExec(choiceId, s, dmContextMeta(s)) : { ok: true };
    if (execRes && execRes.ok === false) return false;
    if (execRes && (execRes.focusOnly || execRes.resolvedCaptivity === false)) { if (hooks.rerender) hooks.rerender(); return true; }
    var cache = getCache(); putLru(cache.dm.seen, sc.seenKey, choiceId, 16);
    if (sc.id.indexOf('wk_') === 0) putLru(cache.dm.wkSeen, (s.mp || 1) + ':' + (s.wk || 0), sc.id, 12);
    if (sc.act > cache.dm.act) cache.dm.act = sc.act;
    var needModelSync = !(execRes && execRes.resolvedCaptivity);
    if (needModelSync && ch.trust) applyTrust(cache.dm, ch.trust);
    saveCache(cache);
    if (choiceId !== 'cap_intercept' && choiceId !== 'cap_exchange') recordDmFact(sc.seenKey, ch.fact, ch.stance, sc.act);
    else if (!execRes || !execRes.resolvedCaptivity) recordDmFact(sc.seenKey + '_plan', ch.fact, ch.stance, sc.act);
    if (needModelSync && (ch.trust || ch.stance)) syncDmTrustToModel(s, ch.trust || null, ch.stance || null);
    dmExpanded = false; dmReplyOpen = false;
    if (hooks.rerender) hooks.rerender();
    return true;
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
    var candidateCfg = { url: parsed.url, pin: parsed.pin, enabled: true, roles: roles };
    var targetUrl = effectiveUrl(candidateCfg) || DEFAULT_PROXY_URL;
    var testEpoch = cfgEpoch;
    if (stEl) { stEl.textContent = '⏳ Проверка связи с NVIDIA…'; stEl.className = 'ndai-status'; }
    ping(Object.assign({}, candidateCfg, { url: targetUrl })).then(function(res) {
      if (cfgEpoch !== testEpoch) return;
      setConfig(candidateCfg);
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
      if (cfgEpoch !== testEpoch) return;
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
        advisorBusy = false;
        dmBusy = false;
        dmReplyBusy = false;
        dmRetryAfter = 0;
        var preservedCache = getCache();
        preservedCache.advisor = null;
        preservedCache.weekOrder = null;
        preservedCache.lastAuth = '';
        saveCache(preservedCache);
        lastAdvisorErr = '';
        if (hooks.toast) hooks.toast('🧠 ИИ выключен', 'Игра перешла в чистый офлайн-режим (память Хроники сохранена).', 'info');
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
    if (act === 'advisor-toggle') {
      advisorExpanded = !advisorExpanded;
      if (hooks.rerender) hooks.rerender();
      return true;
    }
    if (act === 'advisor-focus' && el) {
      if (hooks.startFocus) hooks.startFocus(el.dataset.cid);
      return true;
    }
    if (act === 'dm-choose' && el) {
      return chooseDmOption(el.dataset.cid);
    }
    if (act === 'dm-toggle') {
      dmExpanded = !dmExpanded;
      if (hooks.rerender) hooks.rerender();
      return true;
    }
    if (act === 'dm-refresh') {
      var stDm = root && root.NDC3 && typeof root.NDC3.getState === 'function' ? root.NDC3.getState() : null;
      if (stDm) requestDmScene(stDm, true);
      return true;
    }
    if (act === 'dm-reply-open') {
      dmReplyOpen = !dmReplyOpen;
      if (hooks.rerender) hooks.rerender();
      return true;
    }
    if (act === 'dm-reply-send') {
      var inp = root && root.document ? root.document.getElementById('ndDmSpeech') : null;
      if (inp && inp.value.trim()) sendDmReply(inp.value);
      return true;
    }
    if (act === 'dm-tone' && el) {
      return sendDmTone(el.dataset.tone);
    }
    return false;
  }

    var BEACON_KEY = 'nd_beacon_v1';
    var BEACON_INTERVAL_MS = 6 * 3600 * 1000;
    var beaconPending = false;
    function buildBeaconPayload() {
      var s = (root && root.NDC3 && typeof root.NDC3.getState === 'function') ? root.NDC3.getState() : null;
      var M = root && root.NeuroDeckC3Model;
      if (!s || !M || typeof M.buildBeaconLines !== 'function') return null;
      var payload = { lines: M.buildBeaconLines(s), day: String(s.day || '') };
      try {
        var meta = typeof M.buildBeaconMeta === 'function' ? M.buildBeaconMeta(s) : {};
        if (!meta) meta = {};
        var hero = (hooks.getHero && hooks.getHero()) || (root && root.HERO) || null;
        var cards = (hooks.getCards && hooks.getCards()) || (root && root.FORGED) || [];
        var sched = (root && root.NeuroDeckSchedule) || null;
        var todayKey = String(s.day || '') || new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
        if (hero && typeof hero === 'object') {
          meta.streak = Math.max(0, Math.min(9999, Math.floor(Number(hero.dayStreak) || 0)));
          var hist = hero.cardHistory && typeof hero.cardHistory === 'object' ? hero.cardHistory : {};
          var wkDeeds = 0;
          var todayTs = Date.parse(todayKey + 'T12:00:00Z');
          var cutoffTs = todayTs - 6 * 86400000;
          Object.keys(hist).forEach(function(dk) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return;
            var ts = Date.parse(dk + 'T12:00:00Z');
            if (ts >= cutoffTs && ts <= todayTs && hist[dk] && typeof hist[dk] === 'object') {
              Object.keys(hist[dk]).forEach(function(cid) { var st = hist[dk][cid]; if (st === true || st === 1 || st === 'done' || st === 'spark') wkDeeds++; });
            }
          });
          meta.wkDeeds = Math.max(0, Math.min(999, wkDeeds));
        }
        if (Array.isArray(cards) && cards.length) {
          var active = cards.filter(function(c) { return c && !c.trad && c.id != null; });
          var histObj = (hero && hero.cardHistory) || {};
          var planned = active.filter(function(c) {
            return !sched || typeof sched.isPlannedToday !== 'function' || sched.isPlannedToday(c, todayKey, histObj);
          });
          var doneToday = 0;
          planned.forEach(function(c) {
            var hVal = histObj[todayKey] ? histObj[todayKey][c.id] : null;
            var doneH = isCardDoneToday(c, todayKey) || hVal === true || hVal === 1 || hVal === 'done';
            var sparked = Boolean(
              (root && root.NDSmart && typeof root.NDSmart.isCardSparkedOnDay === 'function')
                ? root.NDSmart.isCardSparkedOnDay(c, todayKey, histObj)
                : (hVal === 'spark' || (c.spk && (c.spk.d === todayKey || (c.spk.n === 2 && c.spk.p === todayKey))))
            );
            if (doneH || sparked) doneToday++;
          });
          meta.doneToday = Math.max(0, Math.min(99, doneToday));
          meta.plannedToday = Math.max(0, Math.min(99, planned.length));
          var chains = active.filter(function(c) { return c.afterCardId != null; }).length;
          meta.chains = Math.max(0, Math.min(99, chains));
        }
        if (Object.keys(meta).length) payload.meta = meta;
      } catch (e) {}
      return payload;
    }
    function maybeSendBeacon(opts) {
      var o = opts || {};
      var tgInit = getTgInitData();
      if (!tgInit) return Promise.resolve({ skipped: 'no_tg' });
      var cfg = o.config || getConfig();
      if (!cfg.enabled) return Promise.resolve({ skipped: 'disabled' });
      var url = effectiveUrl(cfg);
      if (!url) return Promise.resolve({ skipped: 'no_url' });
      var payload = o.payload || buildBeaconPayload();
      if (!payload) return Promise.resolve({ skipped: 'no_state' });
      var now = o.now || Date.now();
      if (!o.force) {
        try {
          var prev = JSON.parse(storageGet(BEACON_KEY) || 'null');
          if (prev && Number.isFinite(prev.at) && now >= prev.at && (now - prev.at) < BEACON_INTERVAL_MS) {
            return Promise.resolve({ skipped: 'throttled' });
          }
        } catch (e) {}
      }
      var fetchFn = o.fetch || (root && root.fetch);
      if (typeof fetchFn !== 'function') return Promise.resolve({ skipped: 'no_fetch' });
      if (beaconPending) return Promise.resolve({ skipped: 'pending' });
      beaconPending = true;
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller && setTimeout(function() { controller.abort(); }, 10000);
      return Promise.resolve().then(function() {
        return fetchFn(url + '/v1/beacon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-TG-Init-Data': tgInit },
          signal: controller ? controller.signal : undefined,
          body: JSON.stringify(payload)
        });
      }).then(function(res) {
        if (res && res.ok) storageSet(BEACON_KEY, JSON.stringify({ at: now }));
        return { ok: Boolean(res && res.ok), status: res ? res.status : 0 };
      }, function() {
        return { ok: false };
      }).finally(function() {
        if (timer) clearTimeout(timer);
        beaconPending = false;
      });
    }

  function init(h) {
    if (h && typeof h === 'object') {
      Object.keys(h).forEach(function(k) { if (Object.prototype.hasOwnProperty.call(hooks, k)) hooks[k] = h[k]; });
    }
    if (root && root.document && !keydownBound) {
      keydownBound = true;
      root.document.addEventListener('keydown', function(ev) {
        if (ev.key === 'Escape') {
          if (ev.defaultPrevented || (root.document.querySelector && root.document.querySelector('#confirmOverlay.show'))) return;
          if (evoEl && evoEl.classList.contains('is-open')) { ev.preventDefault(); closeEvoBatch(); }
          else if (forgeEl && forgeEl.classList.contains('is-open')) { ev.preventDefault(); closeForgeModal(); }
        }
        if (ev.key === 'Enter' && ev.target && ev.target.id === 'ndDmSpeech') { ev.preventDefault(); if (ev.target.value.trim()) sendDmReply(ev.target.value); }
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
    buildBeaconPayload: buildBeaconPayload,
    maybeSendBeacon: maybeSendBeacon,
    buildAdvisorSnapshot: buildAdvisorSnapshot,
    getCachedAdvisor: getCachedAdvisor,
    requestAdvisor: requestAdvisor,
    advisorCardHtml: advisorCardHtml,
    buildCommanderSnapshot: buildCommanderSnapshot,
    requestCommanderPlan: requestCommanderPlan,
    sanitizeLegalOrders: sanitizeLegalOrders,
    openForgeModal: openForgeModal,
    closeForgeModal: closeForgeModal,
    queueRankup: queueRankup,
    getRankupQueue: getRankupQueue,
    clearRankupQueue: clearRankupQueue,
    openEvoBatch: openEvoBatch,
    closeEvoBatch: closeEvoBatch,
    triggerSpirit: triggerSpirit,
    chronicleHtml: chronicleHtml,
    setDmLore: setDmLore,
    exportDmSync: exportDmSync,
    importDmSync: importDmSync,
    resetDm: resetDm,
    getDmMemory: getDmMemory,
    dmMemorySummary: dmMemorySummary,
    recordDmFact: recordDmFact,
    resetCampaignStory: resetCampaignStory,
    onCaptivityResolved: onCaptivityResolved,
    isDmVisible: isDmVisible,
    resolveDmScene: resolveDmScene,
    requestDmScene: requestDmScene,
    dmCardHtml: dmCardHtml,
    chooseDmOption: chooseDmOption,
    sendDmReply: sendDmReply,
    syncSettingsUI: syncSettingsUI,
    handleAction: handleAction,
    canForge: canForge,
    buildLocalAdvisor: buildLocalAdvisor,
    buildLocalCommanderPlan: buildLocalCommanderPlan,
    buildLocalForgeTurn: buildLocalForgeTurn,
    LEGAL_ORDERS: LEGAL_ORDERS
  };
});
