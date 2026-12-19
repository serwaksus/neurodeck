// NeuroDeck Bilingual i18n Engine (RU / EN) & Desktop War Room Shortcuts — Wave AAA-5
// Default language is strictly 'ru' (0 DOM mutations at boot when 'ru' is active).
(function(root, factory) {
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NDI18n = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(root) {
    'use strict';

    var STORAGE_KEY = 'neurodeck_lang';
    var VALID_LANGS = ['ru', 'en'];
    var curLang = 'ru';
    var dirtyDom = false;
    var observer = null;
    var obsTimer = null;
    var listeners = [];
    var domBound = false;
    var kbdBound = false;
    var origText = typeof WeakMap === 'function' ? new WeakMap() : null;

    var EXACT_EN = {
        // Primary navigation & subnav
        'Колода': 'Deck',
        'Королевство': 'Kingdom',
        'Твердыни': 'Strongholds',
        'Твердынь': 'Strongholds',
        'Герой': 'Hero',
        'Дневник': 'Journal',
        'Карточки': 'Cards',
        'Привычки': 'Habits',
        'Задания и цели': 'Quests & Goals',
        'Задачи и цели': 'Tasks & Goals',
        'Задачи дня': 'Daily Tasks',
        'Персонаж': 'Character',
        'Оружейная': 'Armory',
        'Синхра': 'Sync',
        'Синхронизация и настройки': 'Sync & Settings',
        'Навигация': 'Navigation',
        'Выковать карточку': 'Forge Card',
        'Выполнить': 'Complete',
        'Выполнено': 'Done',
        'Всего карточек:': 'Total cards:',
        '⏰ Сейчас': '⏰ Now',
        '🌙 Итог': '🌙 Summary',
        '+ Задача': '+ Task',
        'Снаряжение ›': 'Equipment ›',
        'Рюкзак': 'Backpack',
        'Бонусы надетых вещей': 'Equipped Bonuses',
        'Фракции пороков: планы недели · затихли': 'Vice Factions: Weekly Plans · Quiet',
        'Странник': 'Wanderer',
        '💰 Казна': '💰 Treasury',
        'Казна королевства': 'Kingdom Treasury',
        'Опыт': 'XP',
        'Всего XP': 'Total XP',
        'Сумма атрибутов': 'Total Stats',
        'Множитель XP': 'XP Multiplier',
        'Приблизить': 'Zoom In',
        'Повторить': 'Retry',
        'Оружие': 'Weapon',
        'Броня': 'Armor',
        // Topbar & Dashboard
        'Золото': 'Gold',
        'Пыль': 'Dust',
        'Серия': 'Streak',
        'Логова': 'Lairs',
        'Кузня': 'Forge',
        'Настройки': 'Settings',
        'План на сегодня': "Today's Plan",
        'Ходы сегодня:': 'Moves today:',
        'Оплоты Королевства': 'Kingdom Strongholds',
        'Твердынь (летопись)': 'Strongholds (chronicle)',
        'На карту': 'To Map',
        // View headers & subtitles
        'Кузня привычек': 'Habit Forge',
        'Задания и Цели': 'Quests & Goals',
        'Боевой дневник': 'War Journal',
        'Четыре героя-сферы · ходы дают только реальные дела · пороки ходят по понедельникам': 'Four sphere heroes · only real deeds grant moves · vices march on Mondays',
        'Каждое дело даёт ход герою Королевства': 'Every deed grants a move to a Kingdom hero',
        // Spheres, Heroes, Stats
        'Тело': 'Body',
        'Разум': 'Mind',
        'Дух': 'Spirit',
        'Связи': 'Ties',
        'Воитель': 'Champion',
        'Мудрец': 'Sage',
        'Подвижник': 'Ascetic',
        'Посол': 'Envoy',
        'Сила': 'Strength',
        'Стойкость': 'Endurance',
        'Ловкость': 'Agility',
        'Интеллект': 'Intellect',
        'Воля': 'Willpower',
        'Харизма': 'Charisma',
        // Settings & Modals
        '⚙ Настройки и Синхронизация': '⚙ Settings & Sync',
        '⚙️ Настройки и Синхронизация': '⚙️ Settings & Sync',
        '🔊 Звук': '🔊 Audio',
        '↺ Сброс звука': '↺ Reset Audio',
        'Часовой пояс и смена суток': 'Timezone & Day Rollover',
        'Устройство (Авто)': 'Device (Auto)',
        'Москва (UTC+3)': 'Moscow (UTC+3)',
        'Смена суток (отбой)': 'Day rollover hour',
        '🌐 Язык интерфейса / Language': '🌐 Interface Language',
        'Язык интерфейса': 'Interface Language',
        '🤝 Общий фронт (кооп без PvP)': '🤝 Shared Front (Co-op, No PvP)',
        'По желанию: общая цель недели и коды «Подмоги» без рейтингов, чата и PvP. По умолчанию выключено.': 'Optional: weekly community goal & Sealed Aid codes with zero leaderboards, chat, or PvP. Off by default.',
        '🤝 Общий фронт: Выкл': '🤝 Shared Front: OFF',
        '🤝 Общий фронт: Вкл': '🤝 Shared Front: ON',
        'Позывной': 'Callsign',
        'Позывной (3–16 симв.)': 'Callsign (3–16 chars)',
        'По умолчанию выключено — 0 сетевых запросов, без PvP.': 'Off by default — zero network calls, zero PvP.',
        'Сохранить': 'Save',
        '⚠ Опасная зона': '⚠ Danger Zone',
        '📈 Метрика': '📈 Metrics',
        '🔔 Уведомления': '🔔 Notifications',
        '♻ Восстановить': '♻ Recover',
        '🗑 Сброс': '🗑 Reset',
        '🎲 Новая игра (карточки останутся)': '🎲 New Game (keep cards)',
        '🔔 Напоминания': '🔔 Reminders',
        '🧠 ИИ-Советник (NVIDIA)': '🧠 AI Advisor (NVIDIA)',
        'Советник': 'Advisor',
        'Живой враг': 'Living Enemy',
        'Кузня ИИ': 'AI Forge',
        'Живой Дух': 'Living Spirit',
        '⚡ Проверить связь': '⚡ Test Connection',
        '⏸ Выключить ИИ': '⏸ Disable AI',
        '▶ Включить ИИ': '▶ Enable AI',
        '⚙ Свой прокси / PIN (необязательно)': '⚙ Custom Proxy / PIN (optional)',
        '📅 Ежедневно': '📅 Daily',
        '🛡 Только осады': '🛡 Sieges Only',
        '🌑 Перед ходом пороков': '🌑 Before Vice Turn',
        '🔕 Выкл': '🔕 Off',
        'Отмена': 'Cancel',
        'Подтвердить': 'Confirm',
        'Закрыть': 'Close',
        'Пропустить': 'Skip',
        'Первые обеты Королевства': 'First Vows of the Kingdom',
        'Взять выбранные': 'Take Selected',
        // Kingdom HUD & Battle UI
        'Куда дойду?': 'Reachable?',
        'Скрыть цены': 'Hide Costs',
        '🛡 Досье': '🛡 Dossier',
        '📜 Летопись Твердынь': '📜 Stronghold Chronicle',
        '🗺 Новая карта': '🗺 New Map',
        'Поле боя': 'Battlefield',
        'Левый фланг': 'Left Flank',
        'Центр': 'Center',
        'Правый фланг': 'Right Flank',
        'Сводка боя': 'Battle Summary',
        'Автобой': 'Auto-Resolve',
        'Отступить': 'Retreat',
        'В атаку': 'Attack',
        'Принять (0 ОД)': 'Accept (0 AP)',
        'Отменить поход': 'Cancel Expedition',
        'К цели →': 'To Target →',
        'Позже (до понедельника)': 'Later (until Monday)',
        'Герой в плену': 'Hero Captive',
        '⛓ в плену': '⛓ captive',
        'Нет открытых путей без боя': 'No open routes without battle',
        'Цифры показывают цену перехода в ОД': 'Numbers show movement cost in AP',
        'Все логова пали — карта пройдена! Дела всех четырёх сфер двигали армии.': 'All lairs have fallen — map conquered! Deeds from all four spheres drove the armies.',
        'Контрибуция': 'War Tribute',
        'Венец Полководца': 'Commander\'s Crown',
        'Зал Поверенных': 'Hall of Wardens',
        'Совет Четырёх': 'Council of Four',
        'Осколки Короны': 'Crown Shards',
        'Примерочная': 'Fitting Room',
        'Гримуар связей': 'Grimoire of Bonds',
        'Слить умно (3-way)': 'Smart Merge (3-way)',
        'Взять из облака': 'Take Cloud Save',
        'Перезаписать облако': 'Overwrite Cloud'
    };

    var KT_EN = {
        miss: 'shadows to vices. An honest ✕ mark adds half as many shadows.',
        beg: 'every deed grants a move to a Kingdom hero.',
        foot: 'Visit the Kingdom — spend your hero moves.',
        ev1: 'Mountain merchants brought gold to the treasury (counts toward the 10 💰 daily cap).',
        ev2: 'Fair in the Kingdom cities. A good day for deeds.',
        ev4: 'Card XP ×2. Night of Madness!',
        ev5: 'An elder left gifts: +1 🛡 and gold for the treasury.',
        ret: '🗺 The Kingdom awaits its heroes',
        ret2: 'Next: tasks → hero moves on the Kingdom map.',
        vh_sh: 'Every deed grants a move to its sphere hero. Lead heroes across the map, recruit armies in towns, and foil vice plans.',
        st_welcome: 'Four heroes await their first moves.',
        hlp_rank: '✅ Rank-up: +1 attribute pool, stronger tactics, and −5% vice lair',
        onb: 'Every deed grants a <b>hero move</b> in its sphere: Body, Mind, Spirit, or Ties.<br><br>On the Kingdom map heroes capture <b>vice lairs</b>; vices march on Mondays.<br><br>'
    };

    var PATTERNS_EN = [
        [/^🗺\s*Карта\s+(\d+)/, '🗺 Map $1'],
        [/^логова\s+(\d+\/\d+)\s*·\s*нед\.\s*(\d+\/\d+)/, 'lairs $1 · wk. $2'],
        [/^логова\s+(\d+\/\d+)\s*·\s*нед\.\s*(\d+)\s*·\s*после Срока/, 'lairs $1 · wk. $2 · Overtime'],
        [/^нед\.\s*(\d+\/\d+)$/, 'wk. $1'],
        [/^нед\.\s*(\d+)\s*·\s*после Срока$/, 'wk. $1 · Overtime'],
        [/^(\d+)\s+(?:ход|хода|ходов)$/, function(_, n) { return n + (Number(n) === 1 ? ' move' : ' moves'); }],
        [/^На карту\s*·\s*(\d+)\s*ОД$/, 'To Map · $1 AP'],
        [/^🛡\s*Досье\s*★(\d+)$/, '🛡 Dossier ★$1'],
        [/^📖\s*Журнал\s*\((\d+)\)$/, '📖 Log ($1)'],
        [/^🏺\s*Реликвии и трофеи\s*\((\d+)\)$/, '🏺 Relics & Trophies ($1)'],
        [/^❔\s*Как это работает\s*·\s*Ступень\s*([IVX]+\/IV)$/, '❔ How It Works · Tier $1'],
        [/^❔\s*Как это работает$/, '❔ How It Works'],
        [/^🌑\s*Тени пороков за 7 дней:\s*/, '🌑 Vice Shadows (7d): '],
        [/^→\s*сила цитадели\s*×/, '→ citadel power ×'],
        [/^ур\.\s*(\d+)\s*·\s*сила(\s*)/, 'lv. $1 · power$2'],
        [/^·\s*ходов сегодня\s*\+(\d+\/\d+)/, '· moves today +$1'],
        [/(^|[^A-Za-zА-Яа-яЁё0-9])ОД(?=$|[^A-Za-zА-Яа-яЁё0-9])/g, '$1AP']
    ];

    function readSavedLang() {
        try {
            var ls = root && root.localStorage;
            var v = ls ? ls.getItem(STORAGE_KEY) : null;
            return VALID_LANGS.indexOf(v) >= 0 ? v : 'ru';
        } catch (e) {
            return 'ru';
        }
    }

    function trText(str) {
        if (typeof str !== 'string' || !str) return str;
        if (curLang !== 'en') return str;
        var lead = (str.match(/^\s*/) || [''])[0];
        var trail = (str.match(/\s*$/) || [''])[0];
        var core = str.trim();
        if (!core) return str;
        if (Object.prototype.hasOwnProperty.call(EXACT_EN, core)) {
            return lead + EXACT_EN[core] + trail;
        }
        var out = core;
        for (var i = 0; i < PATTERNS_EN.length; i++) {
            var re = PATTERNS_EN[i][0], rep = PATTERNS_EN[i][1];
            if (re.test(out)) out = out.replace(re, rep);
        }
        return out !== core ? (lead + out + trail) : str;
    }

    function t(key, fallback) {
        if (curLang === 'en') {
            if (Object.prototype.hasOwnProperty.call(EXACT_EN, key)) return EXACT_EN[key];
            if (Object.prototype.hasOwnProperty.call(KT_EN, key)) return KT_EN[key];
        }
        return fallback !== undefined ? fallback : key;
    }

    function kt(key) {
        return curLang === 'en' ? (KT_EN[key] || '') : '';
    }

    function applyAttrs(el) {
        if (!el || !el.getAttribute) return;
        var attrs = ['aria-label', 'title', 'placeholder'];
        for (var i = 0; i < attrs.length; i++) {
            var a = attrs[i];
            var origKey = 'data-i18n-orig-' + a;
            var trKey = 'data-i18n-tr-' + a;
            if (curLang === 'en') {
                var val = el.getAttribute(a);
                if (!val) continue;
                var lastTr = el.hasAttribute(trKey) ? el.getAttribute(trKey) : null;
                var orig = (lastTr !== null && val === lastTr && el.hasAttribute(origKey))
                    ? el.getAttribute(origKey)
                    : val;
                var tr = trText(orig);
                if (tr !== orig) {
                    el.setAttribute(origKey, orig);
                    el.setAttribute(trKey, tr);
                    if (val !== tr) el.setAttribute(a, tr);
                } else if (lastTr !== null && val !== lastTr) {
                    el.removeAttribute(origKey);
                    el.removeAttribute(trKey);
                }
            } else if (el.hasAttribute(origKey)) {
                var curVal = el.getAttribute(a);
                var prevTr = el.hasAttribute(trKey) ? el.getAttribute(trKey) : null;
                if (prevTr === null || curVal === prevTr) {
                    el.setAttribute(a, el.getAttribute(origKey));
                }
                el.removeAttribute(origKey);
                el.removeAttribute(trKey);
            }
        }
    }

    function walkDom(rootEl) {
        if (!rootEl) return;
        if (rootEl.nodeType === 1) {
            var tag = rootEl.tagName ? String(rootEl.tagName).toUpperCase() : '';
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'TEXTAREA' || tag === 'CODE') return;
            applyAttrs(rootEl);
            var kids = rootEl.childNodes;
            for (var i = 0; i < kids.length; i++) walkDom(kids[i]);
        } else if (rootEl.nodeType === 3) {
            var cur = rootEl.nodeValue;
            if (!cur || !cur.trim()) return;
            var rec = origText ? origText.get(rootEl) : null;
            if (curLang === 'en') {
                var base = (rec && cur === rec.tr) ? rec.orig : cur;
                var next = trText(base);
                if (next !== base) {
                    if (origText) origText.set(rootEl, { orig: base, tr: next });
                    if (cur !== next) rootEl.nodeValue = next;
                } else if (rec && cur !== rec.tr) {
                    origText.delete(rootEl);
                }
            } else if (rec) {
                if (cur === rec.tr && cur !== rec.orig) rootEl.nodeValue = rec.orig;
                origText.delete(rootEl);
            }
        }
    }

    function syncLangButtons() {
        var doc = root && root.document;
        if (!doc) return;
        if (doc.documentElement) doc.documentElement.lang = curLang;
        var btns = doc.querySelectorAll('[data-lang]');
        for (var i = 0; i < btns.length; i++) {
            var isCur = btns[i].dataset.lang === curLang;
            btns[i].setAttribute('aria-pressed', isCur ? 'true' : 'false');
            btns[i].classList.toggle('active', isCur);
        }
        updateWarRoomBar();
    }

    function disconnectObserver() {
        if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
        if (obsTimer) { clearTimeout(obsTimer); obsTimer = null; }
    }

    function connectObserver() {
        var doc = root && root.document;
        if (curLang !== 'en' || !doc || !doc.body || typeof MutationObserver !== 'function') return;
        if (observer) return;
        observer = new MutationObserver(function() {
            if (obsTimer) return;
            obsTimer = setTimeout(function() {
                obsTimer = null;
                if (curLang === 'en' && doc.body) {
                    disconnectObserver();
                    walkDom(doc.body);
                    connectObserver();
                }
            }, 40);
        });
        observer.observe(doc.body, { childList: true, subtree: true });
    }

    var EN_PACK_URL = 'config/i18n-en-content.v1.json';
    var EN_PACK_KEY = 'neurodeck_en_pack_v1';
    var enPack = null;
    var enPackLoading = false;

    function loadContentPack(force) {
        if (!force && curLang !== 'en') return Promise.resolve(null);
        if (enPack && !force) return Promise.resolve(enPack);
        if (enPackLoading) return Promise.resolve(enPack);
        try {
            var ls = root && root.localStorage;
            var cached = !force && ls ? ls.getItem(EN_PACK_KEY) : null;
            if (cached) {
                var parsed = JSON.parse(cached);
                if (parsed && parsed.v === 1 && parsed.events && parsed.bosses) {
                    enPack = parsed;
                    return Promise.resolve(enPack);
                }
            }
        } catch (e) {}
        var fn = (root && typeof root.fetch === 'function') ? root.fetch : (typeof fetch === 'function' ? fetch : null);
        if (!fn) return Promise.resolve(null);
        enPackLoading = true;
        return Promise.resolve().then(function() { return fn(EN_PACK_URL, { credentials: 'same-origin' }); })
            .then(function(r) { return r && r.ok ? r.json() : null; })
            .then(function(doc) {
                enPackLoading = false;
                if (doc && doc.v === 1 && doc.events && doc.bosses) {
                    enPack = doc;
                    try { if (root && root.localStorage) root.localStorage.setItem(EN_PACK_KEY, JSON.stringify(doc)); } catch (e) {}
                    if (curLang === 'en') {
                        applyDom();
                        if (root && typeof root.renderCampaign3 === 'function') { try { root.renderCampaign3(); } catch (e) {} }
                    }
                }
                return enPack;
            })
            .catch(function() { enPackLoading = false; return enPack; });
    }

    function setContentPackForTests(doc) { enPack = doc || null; return enPack; }
    function getContentPack() { return enPack; }

    function trEvent(ev) {
        if (!ev || curLang !== 'en' || !enPack || !enPack.events) return ev;
        var e = enPack.events[ev.id];
        if (!e) return ev;
        var out = Object.assign({}, ev, { title: e.title || ev.title, text: e.text || ev.text });
        if (ev.a && e.a) out.a = Object.assign({}, ev.a, { label: e.a });
        if (ev.b && e.b) out.b = Object.assign({}, ev.b, { label: e.b });
        return out;
    }

    function trOrder(ord) {
        if (!ord || curLang !== 'en' || !enPack || !enPack.orders) return ord;
        var o = enPack.orders[ord.id];
        if (!o) return ord;
        return Object.assign({}, ord, { name: o.name || ord.name, sub: o.sub || ord.sub, rew: o.rew || ord.rew });
    }

    function trBoss(b) {
        if (!b || curLang !== 'en' || !enPack || !enPack.bosses) return b;
        var tr = enPack.bosses[String(b.num)];
        if (!tr) return b;
        var out = Object.assign({}, b, { name: tr.name || b.name, lore: tr.lore || b.lore });
        if (b.dialogues && tr.dialogues) out.dialogues = Object.assign({}, b.dialogues, tr.dialogues);
        if (b.artifact && tr.artifact) out.artifact = Object.assign({}, b.artifact, tr.artifact);
        return out;
    }

    function trWorld(section, id, field, fallback) {
        if (curLang !== 'en' || !enPack || !enPack.world) return fallback;
        var sec = enPack.world[section];
        var item = sec && sec[String(id)];
        return (item && item[field]) ? item[field] : fallback;
    }

    function trBattle(key, fallback) {
        if (curLang !== 'en' || !enPack || !enPack.battle) return fallback;
        return enPack.battle[key] || fallback;
    }

    function trOracle(key, fallback) {
        if (curLang !== 'en' || !enPack || !enPack.oracle) return fallback;
        return enPack.oracle[key] || fallback;
    }

    function applyDom(targetEl) {
        var doc = root && root.document;
        syncLangButtons();
        if (curLang === 'en' && !enPack && !enPackLoading) loadContentPack(false);
        if (curLang === 'ru' && !dirtyDom) {
            if (!targetEl && root && root.NDSocial && typeof root.NDSocial.syncSettingsDom === 'function') {
                try { root.NDSocial.syncSettingsDom(); } catch (e) {}
            }
            return;
        }
        var el = targetEl || (doc && doc.body);
        if (!el) return;
        disconnectObserver();
        if (curLang === 'en') {
            dirtyDom = true;
            walkDom(el);
            if (!targetEl && root && root.NDSocial && typeof root.NDSocial.syncSettingsDom === 'function') {
                try { root.NDSocial.syncSettingsDom(); } catch (e) {}
            }
            connectObserver();
        } else {
            walkDom(el);
            dirtyDom = false;
            if (!targetEl && root && root.NDSocial && typeof root.NDSocial.syncSettingsDom === 'function') {
                try { root.NDSocial.syncSettingsDom(); } catch (e) {}
            }
        }
    }

    function setLang(lang) {
        if (VALID_LANGS.indexOf(lang) < 0) return false;
        var changed = curLang !== lang;
        curLang = lang;
        try {
            var ls = root && root.localStorage;
            if (ls) ls.setItem(STORAGE_KEY, curLang);
        } catch (e) {}
        applyDom();
        if (root && root.NDSocial && typeof root.NDSocial.syncSettingsDom === 'function') {
            try { root.NDSocial.syncSettingsDom(); } catch (e) {}
        }
        if (changed && root && typeof root.renderCampaign3 === 'function') {
            try { root.renderCampaign3(); } catch (e) {}
        }
        if (changed) {
            for (var i = 0; i < listeners.length; i++) {
                try { listeners[i](curLang); } catch (e) {}
            }
        }
        return true;
    }

    function updateWarRoomBar() {
        var doc = root && root.document;
        if (!doc) return;
        var bar = doc.getElementById('ndWarRoomBar');
        if (!bar) return;
        var en = curLang === 'en';
        bar.innerHTML =
            '<span><kbd class="nd-kbd">1–4</kbd> ' + (en ? 'Tabs' : 'Вкладки') + '</span>' +
            '<span><kbd class="nd-kbd">Q–R</kbd> ' + (en ? 'Heroes' : 'Герои') + '</span>' +
            '<span><kbd class="nd-kbd">Esc</kbd> ' + (en ? 'Close' : 'Закрыть') + '</span>';
    }

    function bindDesktopShortcuts() {
        var doc = root && root.document;
        if (!doc || kbdBound) return;
        kbdBound = true;
        api._shortcutsBound = true;

        var app = doc.querySelector('.app');
        if (app && !doc.getElementById('ndWarRoomBar')) {
            var bar = doc.createElement('div');
            bar.id = 'ndWarRoomBar';
            bar.className = 'nd-warroom-bar';
            bar.setAttribute('aria-hidden', 'true');
            app.appendChild(bar);
            updateWarRoomBar();
        }

        doc.addEventListener('keydown', function(ev) {
            if (!ev || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
            var tgt = ev.target;
            var tag = tgt && tgt.tagName ? tgt.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tgt && tgt.isContentEditable)) return;
            if (doc.querySelector('.modal-overlay.show, .c3-sheet, #c3TwBattle, .ndai-modal.is-open, #confirmOverlay.show')) return;

            var k = String(ev.key || '').toLowerCase();
            var tabMap = { '1': 'deck', '2': 'strongholds', '3': 'hero', '4': 'stats' };
            if (Object.prototype.hasOwnProperty.call(tabMap, k) && root && typeof root.switchView === 'function') {
                ev.preventDefault();
                if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
                if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
                root.switchView(tabMap[k]);
                return;
            }
            var heroMap = { q: '0', w: '1', e: '2', r: '3', 'й': '0', 'ц': '1', 'у': '2', 'к': '3' };
            if (Object.prototype.hasOwnProperty.call(heroMap, k)) {
                var shView = doc.getElementById('view-strongholds');
                if (shView && shView.classList.contains('active')) {
                    var tab = doc.querySelector('#c3Root .c3-tab[data-h="' + heroMap[k] + '"]');
                    if (tab) {
                        ev.preventDefault();
                        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
                        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
                        tab.click();
                    }
                }
            }
        }, true);
    }

    function bindDom() {
        var doc = root && root.document;
        if (!doc || domBound) return;
        domBound = true;
        curLang = readSavedLang();
        var sec = doc.getElementById('langSocialSection');
        if (sec) {
            sec.addEventListener('click', function(ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest('[data-lang]') : null;
                if (!btn) return;
                var next = btn.dataset.lang;
                if (setLang(next) && root && typeof root.showToast === 'function') {
                    root.showToast(
                        next === 'en' ? '🌐 Language: English' : '🌐 Язык: Русский',
                        next === 'en' ? 'Interface switched to English' : 'Интерфейс переключён на русский',
                        'save'
                    );
                }
            });
        }
        bindDesktopShortcuts();
        applyDom();
        if (root && root.NDSocial && typeof root.NDSocial.syncSettingsDom === 'function') {
            try { root.NDSocial.syncSettingsDom(); } catch (e) {}
        }
    }

    function onChange(fn) {
        if (typeof fn === 'function') listeners.push(fn);
    }

    function _resetForTests() {
        disconnectObserver();
        curLang = 'ru';
        dirtyDom = false;
        listeners.length = 0;
        try {
            var ls = root && root.localStorage;
            if (ls && typeof ls.removeItem === 'function') ls.removeItem(STORAGE_KEY);
        } catch (e) {}
    }

    var api = {
        STORAGE_KEY: STORAGE_KEY,
        VALID_LANGS: VALID_LANGS,
        _shortcutsBound: false,
        getLang: function() { return curLang; },
        isEn: function() { return curLang === 'en'; },
        setLang: setLang,
        t: t,
        kt: kt,
        trText: trText,
        loadContentPack: loadContentPack,
        setContentPackForTests: setContentPackForTests,
        getContentPack: getContentPack,
        trEvent: trEvent,
        trOrder: trOrder,
        trBoss: trBoss,
        trWorld: trWorld,
        trBattle: trBattle,
        trOracle: trOracle,
        applyDom: applyDom,
        onChange: onChange,
        bindDom: bindDom,
        _resetForTests: _resetForTests
    };

    curLang = readSavedLang();
    if (root && root.document) {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', bindDom);
        } else {
            bindDom();
        }
    }

    return api;
});
