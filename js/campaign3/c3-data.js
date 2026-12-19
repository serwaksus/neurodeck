// Кампания 3.0, Ф6 — данные карты: 4 региона-сферы × 8 узлов + Цитадель Пороков в центре, 4 героя, 5 ресурсов, 4 города, 4 фракции пороков.
// Чистые данные без DOM; UMD как js/stronghold-model.js. Дизайн: docs/plan/CAMPAIGN-3.0.md.
(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.NeuroDeckC3Data = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    // Сферы жизни = герои. Порядок фиксирован: он же индекс героя, региона и города.
    var SPHERES = ['body', 'mind', 'spirit', 'ties'];
    var SPHERE_NAME = { body: 'Тело', mind: 'Разум', spirit: 'Дух', ties: 'Связи' };
    var HERO_NAME = { body: 'Воитель', mind: 'Мудрец', spirit: 'Подвижник', ties: 'Посол' };
    // ресурс сферы (ключ в state.res); золото — общий ресурс res.g
    var RES_KEY = { body: 'st', mind: 'kn', spirit: 'wl', ties: 'in' };
    var RES_NAME = { st: 'Сталь', kn: 'Знания', wl: 'Воля', in: 'Влияние' };
    var RES_ICON = { st: '⚒', kn: '📘', wl: '🕯', in: '🤝' };
    var SPHERE_OF_STAT = { str: 'body', end: 'body', agi: 'body', int: 'mind', wil: 'spirit', cha: 'ties' };
    var HALL = {};

    // ---------- карта ----------
    // Шаблон региона (Юго-запад = Тело): 8 локальных узлов; остальные регионы — зеркала. Узел = {t:type, x, y, c:вход, g:оборона}.
    //   0 город — 1 тропа — 2 шахта сферы; 1 — 3 обелиск сферы — 4 застава (граница); 3 — 5 топь — 6 тайник (граница), 5 — 7 оплот фракции порока этой сферы
    var TEMPLATE = [
        { t: 'town',   x: 10, y: 90, c: 1, g: 0 },
        { t: 'path',   x: 23, y: 85, c: 1, g: 0 },
        { t: 'mine',   x: 9,  y: 71, c: 1, g: 18 },
        { t: 'obelisk', x: 30, y: 74, c: 1, g: 0 },
        { t: 'camp',   x: 22, y: 58, c: 1, g: 55 },
        { t: 'swamp',  x: 42, y: 78, c: 2, g: 0 },
        { t: 'cache',  x: 43, y: 91, c: 1, g: 35 },
        { t: 'bastion', x: 40, y: 62, c: 1, g: 165 }
    ];
    var LOCAL_EDGES = [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [3, 5], [4, 7], [5, 6], [5, 7]]; // 3.5 Э5 (Д4): развилки шахта–застава [2,4] и застава–оплот [4,7]
    var NAMES = {
        town:  { body: 'Кузня', mind: 'Академия', spirit: 'Монастырь', ties: 'Ярмарка' },
        mine:  { body: 'Сталелитейная шахта', mind: 'Библиотека-копи', spirit: 'Родник воли', ties: 'Торговая жила' },
        path: 'Дорога', obelisk: 'Обелиск', camp: 'Застава', swamp: 'Топь', cache: 'Святилище',
        bastion: { body: 'Оплот Лени', mind: 'Оплот Рассеянности', spirit: 'Оплот Уныния', ties: 'Оплот Отчуждения' }
    };
    function mirror(k, p) { // k: 0 Тело(ЮЗ), 1 Разум(СЗ), 2 Дух(СВ), 3 Связи(ЮВ)
        return k === 0 ? { x: p.x, y: p.y } : k === 1 ? { x: p.x, y: 100 - p.y } : k === 2 ? { x: 100 - p.x, y: 100 - p.y } : { x: 100 - p.x, y: p.y };
    }
    var NODES = [], EDGES = [];
    SPHERES.forEach(function(sp, k) {
        TEMPLATE.forEach(function(n, j) {
            var pos = mirror(k, n);
            var nm = (n.t === 'town' || n.t === 'mine' || n.t === 'bastion') ? NAMES[n.t][sp] : NAMES[n.t] || n.t;
            NODES.push({ id: k * 8 + j, type: n.t, sphere: sp, name: nm, cost: n.c, gar: n.g, x: pos.x, y: pos.y });
        });
        LOCAL_EDGES.forEach(function(e) { EDGES.push([k * 8 + e[0], k * 8 + e[1]]); });
    });
    var LAIR = NODES.length; // 32
    NODES.push({ id: LAIR, type: 'lair', sphere: null, name: 'Цитадель Пороков', cost: 1, gar: 2600, x: 50, y: 50 }); // 3.8 Хардкор: 2300→2600 (финальный рейд всех 4 армий под хардкор-экономикой)
    // граничные дороги по кольцу Тело–Разум–Дух–Связи и подступы к логову
    EDGES.push([4, 12], [14, 22], [20, 28], [30, 6]);
    [7, 15, 23, 31].forEach(function(f) { EDGES.push([f, LAIR]); });
    var TOWNS = [0, 8, 16, 24]; // индекс = сфера
    // Фракции пороков: по одной на сферу; оплот — форт региона у центра. Растут от срывов ИМЕННО своей сферы.
    // 3.5 Э3: stance — фирменная стойка фракции (выпадает с весом 50%, остальные две по 25%).
    var FACTIONS = [
        { id: 'sloth',    name: 'Лень',         sphere: 'body',   bastion: 7,  stance: 'wall' },
        { id: 'distract', name: 'Рассеянность', sphere: 'mind',   bastion: 15, stance: 'ambush' },
        { id: 'gloom',    name: 'Уныние',       sphere: 'spirit', bastion: 23, stance: 'wall' },
        { id: 'estrange', name: 'Отчуждение',   sphere: 'ties',   bastion: 31, stance: 'onslaught' }
    ];
    var MINES = [2, 10, 18, 26];

    var LOOT = {};

    // 3.5 Э6: 7 видов существ; сила совпадает с UNIT_TIERS (stronghold-data.js), цена золота ×2.
    // own — ресурс сферы города, nb — соседней (+1 по кольцу), opp — противоположной (+2).
    var UNITS = {
        t1: { icon: '🗡', name: 'Ополченец',       role: 'inf',   power: 2,    cost: 2,    own: 0,  nb: 0, opp: 0 },
        t2: { icon: '🔱', name: 'Копейщик',        role: 'spear', power: 6,    cost: 10,   own: 1,  nb: 0, opp: 0 },
        t3: { icon: '🏹', name: 'Тень-Лучник',     role: 'arch',  power: 16,   cost: 30,   own: 2,  nb: 0, opp: 0 },
        t4: { icon: '⚔',  name: 'Заревый Мечник',  role: 'sword', power: 45,   cost: 100,  own: 4,  nb: 1, opp: 0 },
        t5: { icon: '🐎', name: 'Всадник Пепла',   role: 'cav',   power: 140,  cost: 320,  own: 6,  nb: 3, opp: 0 },
        t6: { icon: '🛡', name: 'Хранитель Терна', role: 'guard', power: 450,  cost: 1050, own: 10, nb: 5, opp: 2 },
        t7: { icon: '👑', name: 'Архонт Угасания', role: 'titan', power: 1400, cost: 3600, own: 16, nb: 8, opp: 4 }
    };
    var UNIT_CLASSES = {};
    var UNIT_KEYS = ['t1', 't2', 't3', 't4', 't5', 't6', 't7'];
    var DWELLING_KEYS = ['t2', 't3', 't4', 't5', 't6', 't7'];
    var TOWN_HALL = [], DWELLING = {}, TACTICS = {}, STANCES = {}, SKILL = {};
    var RANKS = ['C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS'];
    var TACTIC_KEYS = ['rush', 'formation', 'cunning'];
    var STANCE_KEYS = ['onslaught', 'wall', 'ambush'];
    // Наследие твердынь 2.0 (бонусы старта, не 1:1): сила юнитов 2.0 для конвертации армии
    var LEGACY_POWER = { t1: 2, t2: 6, t3: 16, t4: 45, t5: 140, t6: 450, t7: 1400 };
    var LEGACY = { GOLD_MAX: 2000, GOLD_SEASON: 100, GOLD_THRONE: 300, GOLD_ASC: 300, CAPTURED_PER_HALL: 5, HALL_MAX: 3, BOSSES_PER_SKILL: 3, ARMY_SHARE: 0.1, ARMY_POWER_MAX: 600, LVL_MAX: 4, STAT_BASE: 3, STAT_PER_LVL: 8 };
    // Обелиски (по одному в регионе): реальный челлендж — после активации сделай OB_NEED дел СФЕРЫ обелиска в тот же день, забери награду один раз за карту.
    var OBELISK = { NEED: 2, RES: 6, REVEAL: 3, XP: 4 };
    var C = {
        AP_CAP_DAY: 6, AP_CARRY: 1, TASK_CAP_DAY: 5, COMEBACK_IDLE: 3,
        GOLD_TOWN_DAY: 8, DEED_GOLD_CAP_DAY: 10, BOSS_KEYS_MAX: 11, MINE_DAY: 1,
        SHADOW_K: 0.18, SHADOW_CAP: 3.0, FAC_BASE: 72, FAC_MIN_SHADOW: 1, FAC_RATIO: 1.15,
        FAC_NODE_GAR: 55, FAC_TOWN_GAR: 130, FAC_FORT_GROW: 15,
        PLAN_FX_DEF: 35, PLAN_FX_COST: 3, PLAN_FX_MAX: 8,
        SIEGE_WEEKS: 2, SIEGE_TOLL: 0.5, TOWN_DEF: 40, TOWN_HALL_DEF: 20, TOWN_HALL_MAX: 3, TOWN_GAR: 40,
        FREE_DAYS: 7, FREE_DEF: 0.7, RUBBER_SHARE: 0.20, RUBBER_MULT: 0.85, TRUCE_BREAK_MULT: 2.0,
        LAIR_DIV: 2, WEAKEN_STREAK: 7, WEAKEN_STREAK_PCT: 0.10, WEAKEN_GAR_PCT: 0.05, WEAKEN_GAR_FLOOR: 0.5,
        TACTIC_MIN: 0.05, TACTIC_MAX: 0.25, TACTIC_COUNTER_CAP: 0.50,
        RUSH_ATTR_MULT: 1.15, FORM_SOLO_THR: 0.38, FORM_LOOT_MULT: 0.80,
        STANCE_DEF: 1.15, STANCE_ATK: 0.9, STANCE_ATTR: 1.3, COUNTER_MULT: 2, STANCE_SIG_WEIGHT: 0.5,
        SKILL_STEP: 0.05, SKILL_MAX: 3, SHRINE_STREAK: 3, DIPLO_LOOT: 0.25,
        CYC_K: 0.18, CARRY_GOLD_SHARE: 0.25, CARRY_GOLD_MAX: 1000,
        LAZARET_DAYS: 5, REST_PER_WEEK: 2, REST_AHEAD: 7, REST_MAX: 14, SEASON_WEEKS: 12,
        NODE_DEF: 40, HALL_MAX: 3, HALL_COST: 5,
        HALL_ATK: 0.1, HALL_GROW: 0.1, HALL_DEF: 20, HALL_SHADOW: 0.1, HALL_GOLD: 5, HALL_DISC: 0.1,
        LVL_ATK: 0.02, XP_PER_LVL: 8,
        POOL_GROW: { t1: 14, t2: 9, t3: 6, t4: 4, t5: 2, t6: 1, t7: 1 },
        POOL_CAP:  { t1: 42, t2: 27, t3: 18, t4: 12, t5: 6, t6: 3, t7: 2 },
        GROW_FLOOR: 0.25, GROW_AP_FULL: 7,
        START_ARMY: { t1: 8, t3: 0, t5: 0 }, START_POOL: { t1: 10, t3: 0, t5: 0 }, START_GOLD: 40, LOG_MAX: 6,
        ORD_WATCH_DEF: 10, ORD_RAID_MULT: 0.8,
        PACT_FROST_MULT: 1.1, PACT_TITHE_GOLD: 2, PACT_TITHE_MINE: 1,
        PACT_DUEL_GOLD: 15, PACT_DUEL_DEF: 1.25, PACT_DUEL_ATK: 0.85, PACT_DUEL_ATTR: 1.45,
        TRAIT_GLOOM_MULT: 1.05, TRAIT_ESTRANGE_HIRE: 0.05,
        STANCE_CAMP_DEF: 0.25, STANCE_CAMP_ATTR: 0.85, STANCE_AMBUSH_ATK: 0.20,
        STANCE_RAID_GOLD: 4, STANCE_RAID_WEAK: 0.05, STANCE_RAID_ATK: 0.90,
        SIEGE_AP_COST: 1, SIEGE_DAILY_WEAK: 0.08, SIEGE_RAM_DAYS: 1,
        EDICT_TAX_GOLD: 4, EDICT_TAX_GROW: 0.85, EDICT_LEVY_GROW: 1.25, EDICT_LEVY_DISC: 0.10, EDICT_LEVY_GOLD: 3,
        EDICT_GUARD_DEF: 20, EDICT_GUARD_FAC: 0.90, EDICT_GUARD_GOLD: 2,
        DIPLO_SAB_GOLD: 30, DIPLO_SAB_IN: 2, DIPLO_SAB_MULT: 0.80, DIPLO_SAB_WEAK: 0.05, DIPLO_PROV_GOLD: 20, DIPLO_SKILL_DISC: 0.20,
        UPG_MAX: 3, UPG_HALL_DISC: 0.10, UPG_WPN_ATK: 0.06, UPG_WPN_PIERCE: 0.04,
        UPG_ARM_ATTR: 0.08, UPG_ARM_DEF: 0.08, UPG_RNG_BONUS: 0.10, UPG_BNR_MORALE: 8, UPG_BNR_RESIST: 0.12,
        VET_XP_MAX: 24, VET_XP_AUTO: 1, VET_XP_MANUAL_WIN: 2, VET_XP_HEROIC: 3, VET_XP_LOSS: 1, VET_DRILL_COST: 65, VET_DRILL_XP: 2,
        DEFEND_AP_COST: 1, DEFEND_SHADOW_DROP: 2, DEFEND_GOLD: 25, TRAIT_MAX: 3,
        SCOUT_COST: 15, TRADE_OPEN_COST: 35, TRADE_GOLD_DAY: 4, MOTIV_MORALE: 5, MOTIV_ATK: 0.05,
        UNIT_UPKEEP: { t1: 0, t2: 0, t3: 0.5, t4: 1, t5: 2.5, t6: 6, t7: 12 },
        UPKEEP_DEBT_MORALE: -15, UPKEEP_DESERT_DAYS: 2, SOLO_DEATH_PCT: 0.25,
        SUPPLY_MAX: 3, SUPPLY_RESUPPLY_GOLD: 15, STARVE_MORALE_PEN: 10, STARVE_P1_MULT: 0.92,
        GARRISON_UPKEEP_MULT: 0.50, GARRISON_DEF_MULT: 0.60, SUPPLY_CARRY_MAX: 2,
        WOUND_DAYS: 3, WOUND_DEEDS: 2, WOUND_HEAL_GOLD: 40,
        NEMESIS_STREAK_EXPOSE: 3, NEMESIS_REAVER_GOLD: 20, CRISIS_WEEK: 6,
        POMO_BARRAGE_MAX: 2, POMO_BARRAGE_PCT: 0.10,
        BLOOD_CONTRACT_DAYS: 3, BLOOD_CONTRACT_DROP: 0.25, BLOOD_CONTRACT_GOLD: 45, BLOOD_CONTRACT_PEN_SHADOW: 2, BLOOD_CONTRACT_PEN_GOLD: 30,
        REFORGE_GOLD: 30, REFORGE_STEEL: 3,
        MIRROR_WEAK_MIN: 2, MIRROR_AMBUSH_GOLD: 35, MIRROR_AMBUSH_SHADOW: 2, MIRROR_AMBUSH_XP: 2, MIRROR_AMBUSH_PEN: 1.5,
        MIRROR_DOMINO_GOLD: 15, MIRROR_DOMINO_SHADOW: 1, FOCUS_SIEGE_SECS: 1500, FOCUS_SIEGE_DROP: 0.20, FOCUS_SIEGE_ABORT_SH: 0.5,
        GHOST_DUEL_GOLD: 40, GHOST_DUEL_XP: 3,
        MANA_MAX: 4, TRAD_BATTLE_MORALE: 6, TRAD_SPELL_BONUS: 0.15, CH1_GOLD: 35, CH1_XP: 2, SPELL_VISION_DROP: 0.05
    };

    // 3.5 Э4: каталог 8 приказов и 24 событий узлов — из config/c3-events.v1.json (в Node — require, в браузере — setCatalog из c3-loader.js).
    var ORDER_KEYS = ['march', 'drill', 'supply', 'purge', 'convoy', 'watch', 'raid', 'muster'];
    var ORDERS = [], EVENTS = [], CHRONICLE_EVENTS = [], CHAIN_EVENTS = [], CHAIN_BY_ID = {}, CHAIN_TRIGGERS = {};
    function isPlainObj(v) { return !!(v && typeof v === 'object' && !Array.isArray(v)); }
    function setCatalog(raw) {
        if (!isPlainObj(raw)) return false;
        if (!Array.isArray(raw.orders) || !raw.orders.length || !Array.isArray(raw.events) || !raw.events.length) return false;
        if (!raw.orders.every(isPlainObj) || !raw.events.every(isPlainObj)) return false;
        if (raw.chronicleEvents !== undefined && (!Array.isArray(raw.chronicleEvents) || !raw.chronicleEvents.every(isPlainObj))) return false;
        if (raw.chainEvents !== undefined && (!Array.isArray(raw.chainEvents) || !raw.chainEvents.every(isPlainObj))) return false;
        if (raw.chainTriggers !== undefined && !isPlainObj(raw.chainTriggers)) return false;
        ORDERS.length = 0; raw.orders.forEach(function(o) { ORDERS.push(o); });
        EVENTS.length = 0; raw.events.forEach(function(ev) { EVENTS.push(ev); });
        if (Array.isArray(raw.chronicleEvents)) { CHRONICLE_EVENTS.length = 0; raw.chronicleEvents.forEach(function(ev) { CHRONICLE_EVENTS.push(ev); }); }
        if (Array.isArray(raw.chainEvents)) {
            CHAIN_EVENTS.length = 0;
            Object.keys(CHAIN_BY_ID).forEach(function(k) { delete CHAIN_BY_ID[k]; });
            raw.chainEvents.forEach(function(ev) { CHAIN_EVENTS.push(ev); if (ev && ev.id) CHAIN_BY_ID[ev.id] = ev; });
        }
        if (isPlainObj(raw.chainTriggers)) {
            Object.keys(CHAIN_TRIGGERS).forEach(function(k) { delete CHAIN_TRIGGERS[k]; });
            Object.keys(raw.chainTriggers).forEach(function(k) { CHAIN_TRIGGERS[k] = raw.chainTriggers[k]; });
        }
        return !!(ORDERS.length && EVENTS.length);
    }
    try { if (typeof require === 'function') setCatalog(require('../../config/c3-events.v1.json')); } catch (e) {}

    var RELIC_CAPS = { atk: 0.10, attr: 0.12, def: 0.12, income: 0.15, hire: 0.08, build: 0.10, shadow: 0.10, loot: 0.15, tactic: 0.03 };
    var GOAL_C3_REWARD = { short: { pct: 0.05, res: 2 }, medium: { pct: 0.08, res: 4 }, long: { pct: 0.12, res: 6 } };
    var PACT_KEYS = ['frost', 'tithe', 'duel'];
    var HERO_STANCE_KEYS = ['normal', 'camp', 'ambush', 'raid'];
    var EDICT_KEYS = ['tax', 'levy', 'guard'];
    var ARMY_UPGRADE_KEYS = ['wpn', 'arm', 'rng', 'bnr'];
    var HERO_TRAIT_KEYS = ['siege_master', 'flanker', 'frugal', 'oathkeeper', 'unbroken', 'guardian'];
    var SIEGE_ENGINE_KEYS = ['ram', 'tower', 'sap'];
    var WAR_SUPPLY_KEYS = ['bolts', 'counter', 'aegis', 'train'];
    var HERO_WOUND_KEYS = ['concuss', 'shaken', 'lame'];
    var NEMESIS_MUT_KEYS = ['iron', 'dread', 'reaver'];
    var CRISIS_KEYS = ['black_winter', 'shadow_tide', 'famine_year'];
    var RELIC_SET_KEYS = ['sieger', 'warden', 'lord'];
    var WD_NAMES = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    var BIOME_KEYS = ['frost_march', 'shattered', 'iron_bastion'];

    var RELIC_EFFECTS = {}, BOSS_TROPHY_EFFECTS = {}, TOTEM_EFFECTS = {}, PACTS = {}, BASTION_TRAITS = {};
    var HERO_STANCES = {}, EDICTS = {}, ARMY_UPGRADES = {}, UNIT_VET_RANKS = [], HERO_ABILITIES = {}, HERO_TRAITS = {};
    var SIEGE_ENGINES = {}, SEASONS = [], TRADE_ROUTES = [], MERC_POOL = [], REGIMENT_BANNERS = [], WAR_SUPPLIES = {};
    var HERO_WOUNDS = {}, HERO_SCARS = {}, HERO_SPECS = {}, NEMESIS_MUTATORS = {}, NEMESIS_NAMES = [], CRISES = {}, RELIC_SETS = {}, BIOMES = {};
    var BATTLE_TERRAIN = {}, BATTLE_PROFILES = {}, BATTLE_ENEMY_NAMES = {}, BATTLE_ENEMY_ORDERS = {}, BATTLE_BOSS_AB = {}, BATTLE_PRESETS = [], BATTLE_PHASE_INFO = {}, BATTLE_ORDERS = {}, BATTLE_CITADEL_PHASES = {};
    var DOCTRINES = {}, DM_OFFLINE_REPLIES = {}, BARGAINS = {}, LAST_STAND_ORDERS = [], GARRISON_ORDERS = {}, VICE_PERSONALITIES = {}, NAMED_MOTTOS = [];
    var DOCTRINE_KEYS = ['iron', 'guile', 'vow'], BARGAIN_KEYS = ['sloth', 'distract', 'gloom', 'estrange'], GARRISON_ORDER_KEYS = ['hold', 'burn', 'underground'];
    var SPELL_KEYS = ['haste', 'vision', 'bloodlust', 'firewall', 'slow', 'chain', 'stoneskin', 'resurrect', 'dispel', 'blind'], SPELLS = {};
    var BATTLE_SPELL_KEYS = ['bloodlust', 'firewall', 'slow', 'chain', 'stoneskin', 'resurrect', 'dispel', 'blind'];
    var HERO_PERK_KEYS = ['log', 'med', 'arc', 'sgm', 'ldr', 'flk', 'sup', 'vgr'];
    var FIELD_RELIC_KEYS = ['std', 'axe', 'bow', 'aeg', 'scep', 'fang', 'orb', 'seal', 'horn', 'chal', 'lens', 'bell'];
    var FIELD_RELIC_SET_KEYS = ['assault', 'siege', 'arcane', 'bastion'];
    var HERO_BASE_STATS = {}, HERO_PERKS = {}, HERO_ULT_EVOS = {}, LIVING_RELIC_RULES = {}, FIELD_RELICS = {}, FIELD_RELIC_SETS = {};

    var WORLD_OBJS = {
        RELIC_EFFECTS: RELIC_EFFECTS, BOSS_TROPHY_EFFECTS: BOSS_TROPHY_EFFECTS, TOTEM_EFFECTS: TOTEM_EFFECTS,
        PACTS: PACTS, BASTION_TRAITS: BASTION_TRAITS, HERO_STANCES: HERO_STANCES, EDICTS: EDICTS,
        ARMY_UPGRADES: ARMY_UPGRADES, HERO_ABILITIES: HERO_ABILITIES, HERO_TRAITS: HERO_TRAITS,
        SIEGE_ENGINES: SIEGE_ENGINES, WAR_SUPPLIES: WAR_SUPPLIES, HERO_WOUNDS: HERO_WOUNDS,
        HERO_SCARS: HERO_SCARS, HERO_SPECS: HERO_SPECS, NEMESIS_MUTATORS: NEMESIS_MUTATORS,
        CRISES: CRISES, RELIC_SETS: RELIC_SETS, BIOMES: BIOMES,
        BATTLE_TERRAIN: BATTLE_TERRAIN, BATTLE_PROFILES: BATTLE_PROFILES, BATTLE_ENEMY_NAMES: BATTLE_ENEMY_NAMES,
        BATTLE_ENEMY_ORDERS: BATTLE_ENEMY_ORDERS, BATTLE_BOSS_AB: BATTLE_BOSS_AB, BATTLE_PHASE_INFO: BATTLE_PHASE_INFO,
        BATTLE_ORDERS: BATTLE_ORDERS, BATTLE_CITADEL_PHASES: BATTLE_CITADEL_PHASES,
        DOCTRINES: DOCTRINES, DM_OFFLINE_REPLIES: DM_OFFLINE_REPLIES, BARGAINS: BARGAINS,
        GARRISON_ORDERS: GARRISON_ORDERS, VICE_PERSONALITIES: VICE_PERSONALITIES, UNIT_CLASSES: UNIT_CLASSES,
        HALL: HALL, LOOT: LOOT, DWELLING: DWELLING, TACTICS: TACTICS, STANCES: STANCES, SKILL: SKILL, SPELLS: SPELLS,
        HERO_BASE_STATS: HERO_BASE_STATS, HERO_PERKS: HERO_PERKS, HERO_ULT_EVOS: HERO_ULT_EVOS,
        LIVING_RELIC_RULES: LIVING_RELIC_RULES, FIELD_RELICS: FIELD_RELICS, FIELD_RELIC_SETS: FIELD_RELIC_SETS
    };
    var WORLD_ARRS = {
        UNIT_VET_RANKS: UNIT_VET_RANKS, SEASONS: SEASONS, TRADE_ROUTES: TRADE_ROUTES,
        MERC_POOL: MERC_POOL, REGIMENT_BANNERS: REGIMENT_BANNERS, NEMESIS_NAMES: NEMESIS_NAMES,
        BATTLE_PRESETS: BATTLE_PRESETS, LAST_STAND_ORDERS: LAST_STAND_ORDERS, NAMED_MOTTOS: NAMED_MOTTOS,
        TOWN_HALL: TOWN_HALL
    };
    function setWorld(data) {
        if (!isPlainObj(data)) return false;
        var objKeys = Object.keys(WORLD_OBJS);
        var arrKeys = Object.keys(WORLD_ARRS);
        for (var i = 0; i < objKeys.length; i++) {
            var ov = data[objKeys[i]];
            if (!isPlainObj(ov) || !Object.keys(ov).length) return false;
        }
        for (var j = 0; j < arrKeys.length; j++) {
            var av = data[arrKeys[j]];
            if (!Array.isArray(av) || !av.length) return false;
        }
        objKeys.forEach(function(k) {
            var src = data[k], dst = WORLD_OBJS[k];
            Object.keys(dst).forEach(function(x) { delete dst[x]; });
            Object.keys(src).forEach(function(x) { dst[x] = src[x]; });
        });
        arrKeys.forEach(function(k) {
            var src = data[k], dst = WORLD_ARRS[k];
            dst.length = 0;
            src.forEach(function(x) { dst.push(x); });
        });
        return true;
    }
    function isWorldReady() {
        return TOWN_HALL.length > 0 && Object.keys(DWELLING).length > 0 && Object.keys(TACTICS).length > 0;
    }
    try { if (typeof require === 'function') setWorld(require('../../config/c3-world.v1.json')); } catch (e) {}

    return { SPHERES: SPHERES, SPHERE_NAME: SPHERE_NAME, HERO_NAME: HERO_NAME, RES_KEY: RES_KEY, RES_NAME: RES_NAME, RES_ICON: RES_ICON,
        SPHERE_OF_STAT: SPHERE_OF_STAT, HALL: HALL, NODES: NODES, EDGES: EDGES, LAIR: LAIR, TOWNS: TOWNS, MINES: MINES, LOOT: LOOT,
        UNITS: UNITS, UNIT_KEYS: UNIT_KEYS, UNIT_CLASSES: UNIT_CLASSES, DWELLING: DWELLING, DWELLING_KEYS: DWELLING_KEYS, TOWN_HALL: TOWN_HALL, FACTIONS: FACTIONS, OBELISK: OBELISK, LEGACY_POWER: LEGACY_POWER, LEGACY: LEGACY, RANKS: RANKS, TACTICS: TACTICS, TACTIC_KEYS: TACTIC_KEYS, STANCES: STANCES, STANCE_KEYS: STANCE_KEYS, SKILL: SKILL,
        RELIC_CAPS: RELIC_CAPS, RELIC_EFFECTS: RELIC_EFFECTS, BOSS_TROPHY_EFFECTS: BOSS_TROPHY_EFFECTS, TOTEM_EFFECTS: TOTEM_EFFECTS, GOAL_C3_REWARD: GOAL_C3_REWARD,
        RELIC_SET_KEYS: RELIC_SET_KEYS, RELIC_SETS: RELIC_SETS, BIOME_KEYS: BIOME_KEYS, BIOMES: BIOMES, WD_NAMES: WD_NAMES,
        PACT_KEYS: PACT_KEYS, PACTS: PACTS, BASTION_TRAITS: BASTION_TRAITS, HERO_STANCE_KEYS: HERO_STANCE_KEYS, HERO_STANCES: HERO_STANCES, EDICT_KEYS: EDICT_KEYS, EDICTS: EDICTS,
        ARMY_UPGRADE_KEYS: ARMY_UPGRADE_KEYS, ARMY_UPGRADES: ARMY_UPGRADES, UNIT_VET_RANKS: UNIT_VET_RANKS,
        HERO_ABILITIES: HERO_ABILITIES, HERO_TRAITS: HERO_TRAITS, HERO_TRAIT_KEYS: HERO_TRAIT_KEYS,
        SIEGE_ENGINES: SIEGE_ENGINES, SIEGE_ENGINE_KEYS: SIEGE_ENGINE_KEYS, SEASONS: SEASONS,
        TRADE_ROUTES: TRADE_ROUTES, MERC_POOL: MERC_POOL, REGIMENT_BANNERS: REGIMENT_BANNERS,
        WAR_SUPPLY_KEYS: WAR_SUPPLY_KEYS, WAR_SUPPLIES: WAR_SUPPLIES,
        HERO_WOUND_KEYS: HERO_WOUND_KEYS, HERO_WOUNDS: HERO_WOUNDS, HERO_SCARS: HERO_SCARS, HERO_SPECS: HERO_SPECS,
        NEMESIS_MUT_KEYS: NEMESIS_MUT_KEYS, NEMESIS_MUTATORS: NEMESIS_MUTATORS, NEMESIS_NAMES: NEMESIS_NAMES,
        CRISIS_KEYS: CRISIS_KEYS, CRISES: CRISES,
        BATTLE_TERRAIN: BATTLE_TERRAIN, BATTLE_PROFILES: BATTLE_PROFILES, BATTLE_ENEMY_NAMES: BATTLE_ENEMY_NAMES,
        BATTLE_ENEMY_ORDERS: BATTLE_ENEMY_ORDERS, BATTLE_BOSS_AB: BATTLE_BOSS_AB, BATTLE_PRESETS: BATTLE_PRESETS,
        BATTLE_PHASE_INFO: BATTLE_PHASE_INFO, BATTLE_ORDERS: BATTLE_ORDERS, BATTLE_CITADEL_PHASES: BATTLE_CITADEL_PHASES,
        DOCTRINE_KEYS: DOCTRINE_KEYS, DOCTRINES: DOCTRINES, DM_OFFLINE_REPLIES: DM_OFFLINE_REPLIES,
        BARGAIN_KEYS: BARGAIN_KEYS, BARGAINS: BARGAINS, LAST_STAND_ORDERS: LAST_STAND_ORDERS,
        GARRISON_ORDER_KEYS: GARRISON_ORDER_KEYS, GARRISON_ORDERS: GARRISON_ORDERS,
        VICE_PERSONALITIES: VICE_PERSONALITIES, NAMED_MOTTOS: NAMED_MOTTOS,
        SPELL_KEYS: SPELL_KEYS, BATTLE_SPELL_KEYS: BATTLE_SPELL_KEYS, SPELLS: SPELLS,
        HERO_PERK_KEYS: HERO_PERK_KEYS, HERO_PERKS: HERO_PERKS, HERO_BASE_STATS: HERO_BASE_STATS,
        HERO_ULT_EVOS: HERO_ULT_EVOS, LIVING_RELIC_RULES: LIVING_RELIC_RULES,
        FIELD_RELIC_KEYS: FIELD_RELIC_KEYS, FIELD_RELICS: FIELD_RELICS,
        FIELD_RELIC_SET_KEYS: FIELD_RELIC_SET_KEYS, FIELD_RELIC_SETS: FIELD_RELIC_SETS,
        ORDER_KEYS: ORDER_KEYS, ORDERS: ORDERS, EVENTS: EVENTS,
        CHRONICLE_EVENTS: CHRONICLE_EVENTS, CHAIN_EVENTS: CHAIN_EVENTS, CHAIN_BY_ID: CHAIN_BY_ID, CHAIN_TRIGGERS: CHAIN_TRIGGERS,
        allEvents: function() { return EVENTS.concat(CHRONICLE_EVENTS, CHAIN_EVENTS); },
        setCatalog: setCatalog, setWorld: setWorld, isWorldReady: isWorldReady, C: C };
});
