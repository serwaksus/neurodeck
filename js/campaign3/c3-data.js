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
    // здание-«зал» города сферы: Кузня / Академия / Монастырь / Ярмарка (до 3 уровней, цена в ресурсе сферы)
    var HALL = {
        body:   { name: 'Кузня',    desc: '+10% атаки всех армий за уровень' },
        mind:   { name: 'Академия', desc: '+10% прироста существ во всех городах за уровень' },
        spirit: { name: 'Монастырь', desc: '+20 обороны занятых узлов и −10% к росту теней за уровень' },
        ties:   { name: 'Ярмарка',  desc: '+5 золота в день и −10% цены найма за уровень' }
    };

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

    // награда за первое взятие узла: золото 3.0 (свой кошелёк, не HERO.gold) и ресурс сферы региона
    var LOOT = { camp: { g: 25 }, bastion: { g: 80 }, cache: { g: 50, r: 4 }, lair: { g: 200 }, mine: {} };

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
    // 3.6 Т1 (Total War): 7 родов войск с базовой моралью, специализацией и контр-связями (используются в ручном бою)
    var UNIT_CLASSES = {
        inf:   { name: 'Пехота',       icon: '🗡', morale: 55, perk: 'Дёшевый заслон фланга' },
        spear: { name: 'Копья',        icon: '🔱', morale: 70, perk: 'Стена копий: бьёт конницу (+40%) и гасит её чардж' },
        arch:  { name: 'Стрелки',      icon: '🏹', morale: 60, perk: 'Залп в Фазе 1 до рукопашной; сильны против пехоты и копий' },
        sword: { name: 'Тяж. пехота',  icon: '⚔',  morale: 80, perk: 'Щиты (−25% от стрел); рубит пехоту и копья (+30%)' },
        cav:   { name: 'Кавалерия',    icon: '🐎', morale: 75, perk: 'Фланговый чардж (−18 морали); громит лучников (+45%)' },
        guard: { name: 'Элита',        icon: '🛡', morale: 95, perk: 'Якорь духа: +12 морали союзным флангам рядом' },
        titan: { name: 'Сокрушитель',  icon: '👑', morale: 100, perk: 'Ужас: −15 морали всем врагам напротив' }
    };
    var UNIT_KEYS = ['t1', 't2', 't3', 't4', 't5', 't6', 't7'];
    var DWELLING_KEYS = ['t2', 't3', 't4', 't5', 't6', 't7'];
    // 3.5 Э6: дерево из 8 построек (Ратуша 0..3, Зал сферы 0..3, 6 жилищ t2..t7); одна стройка в день на город, издалека (Д6)
    var TOWN_HALL = [
        { g: 100, own: 5,  nb: 0, gold: 15 },
        { g: 250, own: 10, nb: 3, gold: 22 },
        { g: 500, own: 15, nb: 6, gold: 30 }
    ];
    var DWELLING = {
        t2: { name: 'Казармы',         g: 40,  own: 3,  nb: 0,  opp: 0, req: { hall: 1 } },
        t3: { name: 'Стрельбище',      g: 60,  own: 5,  nb: 0,  opp: 0, req: { dw: 't2' } },
        t4: { name: 'Оружейная',       g: 120, own: 8,  nb: 2,  opp: 0, req: { dw: 't3', th: 1 } },
        t5: { name: 'Конюшни',         g: 200, own: 10, nb: 5,  opp: 0, req: { dw: 't4', hall: 2 } },
        t6: { name: 'Роща Терна',      g: 400, own: 14, nb: 8,  opp: 4, req: { dw: 't5', th: 2 } },
        t7: { name: 'Чертог Угасания', g: 800, own: 20, nb: 12, opp: 8, req: { dw: 't6', th: 3, hall: 3 } }
    };

    // Тактики перед боем (авторасчёт остаётся, игрок выбирает 1 из 3 карт): сила от ранга реальной карточки сферы.
    var RANKS = ['C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS'];
    var TACTICS = {
        rush:      { name: 'Натиск',    icon: '⚔', desc: 'атака +%' },
        formation: { name: 'Строй',     icon: '🛡', desc: 'потери −%' },
        cunning:   { name: 'Хитрость',  icon: '🦊', desc: 'оборона врага −%' }
    };
    var TACTIC_KEYS = ['rush', 'formation', 'cunning'];
    // 3.5 Э3: стойки враждебных узлов (закреплены на неделю). Тактика-ответ снимает действие стойки и получает двойную силу (×2).
    var STANCES = {
        onslaught: { name: 'Натиск', icon: '⚔', desc: 'потери атакующего ×1,3', counter: 'formation' },
        wall:      { name: 'Стена',  icon: '🛡', desc: 'оборона +15%',            counter: 'cunning' },
        ambush:    { name: 'Засада', icon: '🏹', desc: 'атака героя −10%',        counter: 'rush' }
    };
    var STANCE_KEYS = ['onslaught', 'wall', 'ambush'];
    // навык героя (до 3 уровней) даёт святилище; тактика своего вида получает +5% за уровень, у Связей — +25% золота добычи
    var SKILL = {
        body:   { name: 'Мастер натиска', kind: 'rush' },
        mind:   { name: 'Стратег',        kind: 'cunning' },
        spirit: { name: 'Стойкость',      kind: 'formation' },
        ties:   { name: 'Дипломатия',     kind: null }
    };
    // Наследие твердынь 2.0 (бонусы старта, не 1:1): сила юнитов 2.0 для конвертации армии
    var LEGACY_POWER = { t1: 2, t2: 6, t3: 16, t4: 45, t5: 140, t6: 450, t7: 1400 };
    var LEGACY = { GOLD_MAX: 2000, GOLD_SEASON: 100, GOLD_THRONE: 300, GOLD_ASC: 300, CAPTURED_PER_HALL: 5, HALL_MAX: 3, BOSSES_PER_SKILL: 3, ARMY_SHARE: 0.1, ARMY_POWER_MAX: 600, LVL_MAX: 4, STAT_BASE: 3, STAT_PER_LVL: 8 };
    // Обелиски (по одному в регионе): реальный челлендж — после активации сделай OB_NEED дел СФЕРЫ обелиска в тот же день, забери награду один раз за карту.
    var OBELISK = { NEED: 2, RES: 6, REVEAL: 3, XP: 4 };
    var C = {
        AP_CAP_DAY: 6,        // очков движения в сутки на героя
        AP_CARRY: 1,          // переносится на следующий день (на героя)
        TASK_CAP_DAY: 5,      // задач в сутки, дающих ОД (всего)
        COMEBACK_IDLE: 3,     // дней без дел, после которых первое дело дня даёт ×2 ОД
        GOLD_TOWN_DAY: 8,     // доход одного города (3.5 Э1: 10 → 8 — компенсация золота из дел, гейт C1)
        DEED_GOLD_CAP_DAY: 10, // «Королевство» (3.5 Э1): золото из дел и квестов в казну — не больше стольких в сутки (счётчик gd, обнуляется в dayEnd)
        BOSS_KEYS_MAX: 11,    // ключей вызова Поверенных Тьмы (bk) не больше, чем самих Поверенных
        MINE_DAY: 1,          // ресурса сферы в день с шахты
        SHADOW_K: 0.18,       // 3.8 Хардкор: рост силы фракции за «тень» её сферы (окно 7 дней)
        SHADOW_CAP: 3.0,      // потолок множителя
        FAC_BASE: 72,         // 3.8 Хардкор: базовый натиск фракции (город без стен осаждается уже от 2 теней!)
        FAC_MIN_SHADOW: 1,    // меньше теней за неделю — фракция не ходит
        FAC_RATIO: 1.15,      // 3.8 Хардкор: успешный натиск при сила/оборона > 1.15
        FAC_NODE_GAR: 55,     // гарнизон узла, взятого фракцией
        FAC_TOWN_GAR: 130,    // гарнизон захваченного города (его можно отбить)
        FAC_FORT_GROW: 15,    // рост гарнизона за одно укрепление (потолок — двойной исходный гарнизон узла)
        PLAN_FX_DEF: 35,      // 3.8 Хардкор «Укрепить узел»: +35 обороны своему узлу до пн (отбивает 1 тень против натиска 72)
        PLAN_FX_COST: 3,      // ...за столько ресурса сферы региона узла; один раз на узел в неделю, без ОД
        PLAN_FX_MAX: 8,       // укреплённых узлов в неделю (поле fx)
        SIEGE_WEEKS: 2,       // недель успешной осады до падения города (последний город не падает)
        SIEGE_TOLL: 0.5,      // осаждённый город (sg>0) платит эту долю золота и прироста — «осада снижает прирост и доход»
        TOWN_DEF: 40,         // стены города игрока (узлы — NODE_DEF); вместе с гарнизоном TOWN_GAR — прежние 80
        TOWN_HALL_DEF: 20,    // 3.5 Э6: Ратуша даёт +20 стен города за уровень (0..3)
        TOWN_HALL_MAX: 3,
        TOWN_GAR: 40,         // собственный гарнизон города: в обороне складывается со стенами и армией героя в городе
        FREE_DAYS: 7,         // дней ослабленной обороны освобождённого города («освобождение»)
        FREE_DEF: 0.7,        // множитель обороны города в первые FREE_DAYS дней после освобождения (−30%)
        RUBBER_SHARE: 0.20,   // 3.8 Хардкор: анти-спираль только при катастрофе (<20% карты, −15%)
        RUBBER_MULT: 0.85,
        TRUCE_BREAK_MULT: 2.0, // 3.8 Хардкор: срыв обета перемирия — фракция бьёт вдвое сильнее!
        LAIR_DIV: 2,          // множитель цитадели: 1 + SHADOW_K × (тени всех фракций / LAIR_DIV)
        WEAKEN_STREAK: 7,     // дней подряд с делами сферы → натиск её фракции −WEAKEN_STREAK_PCT («как ослабить», §3)
        WEAKEN_STREAK_PCT: 0.10,
        WEAKEN_GAR_PCT: 0.05, // ранг-ап карточки сферы: −гарнизон логова её фракции (цитадели, если оплот пал)
        WEAKEN_GAR_FLOOR: 0.5, // гарнизон логова не падает ниже этой доли исходного
        TACTIC_MIN: 0.05, TACTIC_MAX: 0.25, // сила тактики от ранга карточки: C 5% … SSS 25%
        TACTIC_COUNTER_CAP: 0.50, // 3.15 Автобой 2.0: единый потолок усиления тактики (симметрия Натиск/Хитрость)
        RUSH_ATTR_MULT: 1.15,     // 3.15 Натиск: +15% риск потерь
        FORM_SOLO_THR: 0.38,      // 3.15 Строй: порог гибели одиночной элиты 25% → 38%
        FORM_LOOT_MULT: 0.80,     // 3.15 Строй: −20% золотой добычи за осторожность
        STANCE_DEF: 1.15,     // 3.5 Э3 «Стена»: оборона врага ×1,15 (пока не снята Хитростью)
        STANCE_ATK: 0.9,      // 3.5 Э3 «Засада»: атака игрока ×0,9 (пока не снята Натиском)
        STANCE_ATTR: 1.3,     // 3.5 Э3 «Натиск»: потери атакующего ×1,3 (пока не снят Строем)
        COUNTER_MULT: 2,      // 3.5 Э3: тактика-ответ получает двойную силу (p′ = 2p)
        STANCE_SIG_WEIGHT: 0.5, // вес фирменной стойки фракции (остальные две по 25%)
        SKILL_STEP: 0.05,     // +к тактике своего вида за уровень навыка
        SKILL_MAX: 3,
        SHRINE_STREAK: 3,     // дней подряд с делами сферы героя, чтобы святилище дало навык
        DIPLO_LOOT: 0.25,     // +к золоту добычи за уровень «Дипломатии»
        CYC_K: 0.18,          // 3.8 Хардкор: каждая следующая карта сложнее на +18%
        CARRY_GOLD_SHARE: 0.25, CARRY_GOLD_MAX: 1000, // перенос на новую карту: доля казны и потолок
        LAZARET_DAYS: 5,      // 3.8 Хардкор: 5 дней лазарета за сезон (болезнь/отпуск)
        REST_PER_WEEK: 2,     // объявленных дней отдыха на календарную неделю (пн–вс), считая неделю дня-цели
        REST_AHEAD: 7,        // отдых объявляется заранее: строго будущий день, не дальше 7 дней вперёд
        REST_MAX: 14,         // записей rest в сейве (прошедшие дни чистятся в dayEnd)
        SEASON_WEEKS: 12,
        NODE_DEF: 40,         // оборона занятого игроком узла
        HALL_MAX: 3,
        HALL_COST: 5,         // ресурса сферы за уровень зала: HALL_COST × (уровень+1)
        HALL_ATK: 0.1, HALL_GROW: 0.1, HALL_DEF: 20, HALL_SHADOW: 0.1, HALL_GOLD: 5, HALL_DISC: 0.1,
        LVL_ATK: 0.02,        // +к атаке героя за уровень
        XP_PER_LVL: 8,
        POOL_GROW: { t1: 14, t2: 9, t3: 6, t4: 4, t5: 2, t6: 1, t7: 1 }, // недельный прирост (t7 — только чётные недели)
        POOL_CAP:  { t1: 42, t2: 27, t3: 18, t4: 12, t5: 6, t6: 3, t7: 2 },
        GROW_FLOOR: 0.25,     // прирост = GROW × (GROW_FLOOR + (1−GROW_FLOOR) × min(1, ОД сферы за неделю / GROW_AP_FULL))
        GROW_AP_FULL: 7,
        START_ARMY: { t1: 8, t3: 0, t5: 0 },
        START_POOL: { t1: 10, t3: 0, t5: 0 },
        START_GOLD: 40,
        LOG_MAX: 6,
        ORD_WATCH_DEF: 10,    // 3.5 Э4 «Дозор»: +10 обороны всем своим узлам до понедельника
        ORD_RAID_MULT: 0.8,   // 3.5 Э4 «Вылазка»: первый бой дня — потери ×0,8
        PACT_FROST_MULT: 1.1, // Ф7 «Холодный фронт»: топи 1 ОД, пороки и логова +10% силы
        PACT_TITHE_GOLD: 2,   // Ф7 «Железная десятина»: города −2 💰/д, шахты +1 ресурса/д
        PACT_TITHE_MINE: 1,
        PACT_DUEL_GOLD: 15,   // Ф7 «Клятва реванша»: +15 💰 за победу с ответной тактикой ×2
        PACT_DUEL_DEF: 1.25,  // ...но неснятые стойки врагов опаснее
        PACT_DUEL_ATK: 0.85,
        PACT_DUEL_ATTR: 1.45,
        TRAIT_GLOOM_MULT: 1.05,    // Ф12 Карты 2+: черта Оплота Уныния (+5% натиска, пока оплот стоит)
        TRAIT_ESTRANGE_HIRE: 0.05, // Ф12 Карты 2+: черта Оплота Отчуждения (+5% цены найма, пока оплот стоит)
        // 3.6 Total War (Т3–Т4): стойки армий, осады, указы провинций и дипломатия (строго 0 ОД без дел)
        STANCE_CAMP_DEF: 0.25,     // Т3 «Лагерь»: +25% обороны узла героя, −15% потерь и +15 морали в бою; движение заблокировано
        STANCE_CAMP_ATTR: 0.85,
        STANCE_AMBUSH_ATK: 0.20,   // Т3 «Засада»: +20% урона и −15 морали врагу в Фазе 1 (не на стенах); −10% защиты на штурме стен
        STANCE_RAID_GOLD: 4,       // Т3 «Налёт»: +4 💰/день у рубежа живой фракции (до 1 раза на фракцию/день) + −5% гарнизона врага; усталость −10% атаки
        STANCE_RAID_WEAK: 0.05,
        STANCE_RAID_ATK: 0.90,
        SIEGE_AP_COST: 1,          // Т3 «Осада»: 1 ОД за взятие укреплённого узла в осаду; −8% гарнизона/день до WEAKEN_GAR_FLOOR; таран готов за 1 день
        SIEGE_DAILY_WEAK: 0.08,
        SIEGE_RAM_DAYS: 1,
        EDICT_TAX_GOLD: 4,         // Т4 «Военный налог»: +4 💰/день городу, −15% прироста
        EDICT_TAX_GROW: 0.85,
        EDICT_LEVY_GROW: 1.25,     // Т4 «Всеобщий призыв»: +25% прироста, −10% цены найма, −3 💰/день городу
        EDICT_LEVY_DISC: 0.10,
        EDICT_LEVY_GOLD: 3,
        EDICT_GUARD_DEF: 20,       // Т4 «Осадное положение»: +20 обороны узлам и городу региона, −10% натиска фракции, −2 💰/день
        EDICT_GUARD_FAC: 0.90,
        EDICT_GUARD_GOLD: 2,
        DIPLO_SAB_GOLD: 30,        // Т4 «Саботаж»: 30 💰 + 2 Влияния (скидка −20%/ур. Дипломатии Посла) → −20% натиска на неделю и −5% оплота
        DIPLO_SAB_IN: 2,
        DIPLO_SAB_MULT: 0.80,
        DIPLO_SAB_WEAK: 0.05,
        DIPLO_PROV_GOLD: 20,       // Т4 «Вызов»: 20 💰 (скидка Посла) → цель фракции на ближайший узел героя + стойка Натиск
        DIPLO_SKILL_DISC: 0.20,
        // 3.6 Т6 «Арсенал войск» (улучшения снаряжения за 💰, 0 ОД, скидка Кузни −10%/ур.)
        UPG_MAX: 3,
        UPG_HALL_DISC: 0.10,       // скидка цены ковки за уровень Кузни (Тело hall)
        UPG_WPN_ATK: 0.06,         // +6% силы атаки армии за уровень Оружия
        UPG_WPN_PIERCE: 0.04,      // +4% урона полков в фазовом бою за уровень Оружия
        UPG_ARM_ATTR: 0.08,        // −8% потерь армии за уровень Щитов и лат
        UPG_ARM_DEF: 0.08,         // +8% защиты полков в фазовом бою за уровень Щитов и лат
        UPG_RNG_BONUS: 0.10,       // +10% залпа стрелков, стены копий и контр-ударов за уровень Тетив и пик
        UPG_BNR_MORALE: 8,         // +8 стартовой морали полкам за уровень Знамён и выучки
        UPG_BNR_RESIST: 0.12,      // −12% потерь боевого духа за уровень Знамён и выучки
        // 3.6 Т7 «Ветераны и опыт войск» (0 ОД; усреднение при найме/передаче; Муштра в городе за 💰)
        VET_XP_MAX: 24,
        VET_XP_AUTO: 1,            // автобой при победе
        VET_XP_MANUAL_WIN: 2,      // ручной бой Total War при победе
        VET_XP_HEROIC: 3,          // Героическая победа в ручном бою
        VET_XP_LOSS: 1,            // отход/поражение в ручном бою (выжившие закаляются)
        VET_DRILL_COST: 65,        // 3.8 Хардкор: цена Муштры армии в городе (скидка Кузни −10%/ур., 0 ОД, 1 раз/день на героя)
        VET_DRILL_XP: 2,
        // 3.7 Grand Campaign Total War (Т8–Т14): строго 0 ОД без дел
        DEFEND_AP_COST: 1,         // Т9 «Перехват авангарда»: 1 ОД → при победе −2 тени фракции и +25 💰
        DEFEND_SHADOW_DROP: 2,
        DEFEND_GOLD: 25,
        TRAIT_MAX: 3,              // Т10: до 3 командирских черт на героя
        SCOUT_COST: 15,            // Т11 «Разведка узла»: 15 💰, 0 ОД (до понедельника)
        TRADE_OPEN_COST: 35,       // Т13 «Торговый путь»: 35 💰, +4 💰/д пока дорога между городами твоя
        TRADE_GOLD_DAY: 4,
        MOTIV_MORALE: 5,           // Т14 «Боевой настрой дня»: +5 духа и +5% урона в Фазе 1, если сегодня сделано дело сферы
        MOTIV_ATK: 0.05,
        // 3.8 Хардкор: ежедневное жалование (Upkeep) элите t3–t7 (t1–t2 бесплатны; Ярмарка −10%/ур.) и штраф банкротства
        UNIT_UPKEEP: { t1: 0, t2: 0, t3: 0.5, t4: 1, t5: 2.5, t6: 6, t7: 12 },
        UPKEEP_DEBT_MORALE: -15,   // при невыплаченном жаловании −15 духа полкам в бою
        UPKEEP_DESERT_DAYS: 2,     // 2+ дня банкротства подряд → дезертирует 1 элитный боец (t7→t3)
        SOLO_DEATH_PCT: 0.25,      // одиночная элита (1× t2..t7) погибает при потерях боя ≥ 25% (или при гибели полка в ручном бою)
        // 3.9 Тактика, Обоз, Гарнизоны и Полевые припасы (строго 0 ОД без дел)
        SUPPLY_MAX: 3,             // дней автономного похода в отрыве от своих дорог
        SUPPLY_RESUPPLY_GOLD: 15,  // экстренное пополнение обоза в стойке Лагерь (0 ОД)
        STARVE_MORALE_PEN: 10,     // штраф морали в бою при 0/3 припасов
        STARVE_P1_MULT: 0.92,      // −8% силы при 0/3 припасов
        GARRISON_UPKEEP_MULT: 0.50, // войска в гарнизоне города стоят на 50% дешевле по жалованию
        GARRISON_DEF_MULT: 0.60,   // вклад гарнизона города в оборону стен от пороков
        SUPPLY_CARRY_MAX: 2,       // макс. полевых припасов с собой на героя
        // 3.10: Ранения, Шрамы, Ветки, Немезиды, Кризисы, Присяга полка, Помодоро-залп и Кровавые контракты (строго 0 ОД)
        WOUND_DAYS: 3,             // длительность ранения после разгрома ≥25%
        WOUND_DEEDS: 2,            // реальных дел сферы для досрочного исцеления ранения
        WOUND_HEAL_GOLD: 40,       // цена лекаря в городе (0 ОД)
        NEMESIS_STREAK_EXPOSE: 3,  // серия дел сферы → уязвимость Немезиды (−25% силы)
        NEMESIS_REAVER_GOLD: 20,   // Грабитель казны уносит золото при твоём поражении
        CRISIS_WEEK: 6,            // неделя середины кампании, на которой запускается 1 Кризис карты (2 нед.)
        POMO_BARRAGE_MAX: 2,       // макс. накопленных «Пристрелочных залпов» от 25-мин Помодоро
        POMO_BARRAGE_PCT: 0.10,    // −10% гарнизона враждебного узла (или +1 день осады мгновенно)
        BLOOD_CONTRACT_DAYS: 3,    // 3 чистых дня дел сферы без теней
        BLOOD_CONTRACT_DROP: 0.25, // −25% гарнизона Оплота при выполнении контракта
        BLOOD_CONTRACT_GOLD: 45,   // +45 💰 награда контракта
        BLOOD_CONTRACT_PEN_SHADOW: 2, // +2 тени при срыве контракта
        BLOOD_CONTRACT_PEN_GOLD: 30,  // −30 💰 при срыве контракта
        // 3.12: Кузница Реликвий (3→1, 0 ОД), Сеты экипировки и Биомы Карт 2–4
        REFORGE_GOLD: 30,          // цена перековки 3→1 реликвий в золоте (0 ОД)
        REFORGE_STEEL: 3,          // цена перековки 3→1 реликвий в стали ⚒ (0 ОД)
        // 3.13: Зеркало Порока, Живая Фокус-осада и Призрак Прошлого Себя (строго 0 ОД)
        MIRROR_WEAK_MIN: 2,        // мин. накопленных теней в день недели для срабатывания Засады Порока
        MIRROR_AMBUSH_GOLD: 35,    // награда за Слом Проклятия (контрзасада в слабый день)
        MIRROR_AMBUSH_SHADOW: 2,   // снятие теней за Слом Проклятия
        MIRROR_AMBUSH_XP: 2,       // бонус XP полкам героя за Слом Проклятия
        MIRROR_AMBUSH_PEN: 1.5,    // множитель теней, если снова сорвался в слабый день
        MIRROR_DOMINO_GOLD: 15,    // награда за срыв «Охоты на домино»
        MIRROR_DOMINO_SHADOW: 1,   // снятие теней за удержание строя после вчерашнего срыва
        FOCUS_SIEGE_SECS: 1500,    // длительность Живой Фокус-осады (25 мин)
        FOCUS_SIEGE_DROP: 0.20,    // ослабление гарнизона узла при завершении Фокус-осады
        FOCUS_SIEGE_ABORT_SH: 0.5, // тень при досрочном бегстве с Фокус-осады
        GHOST_DUEL_GOLD: 40,       // награда за победу в Дуэли с Призраком Прошлого Себя
        GHOST_DUEL_XP: 3           // бонус XP полкам за победу над Призраком
    };

    // 3.5 Э4: каталог 8 приказов и 24 событий узлов — из config/c3-events.v1.json (в Node — require, в браузере — setCatalog из c3-loader.js).
    var ORDER_KEYS = ['march', 'drill', 'supply', 'purge', 'convoy', 'watch', 'raid', 'muster'];
    var ORDERS = [], EVENTS = [];
    function setCatalog(raw) {
        if (!raw || typeof raw !== 'object') return false;
        if (Array.isArray(raw.orders) && raw.orders.length) { ORDERS.length = 0; raw.orders.forEach(function(o) { ORDERS.push(o); }); }
        if (Array.isArray(raw.events) && raw.events.length) { EVENTS.length = 0; raw.events.forEach(function(ev) { EVENTS.push(ev); }); }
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
        GARRISON_ORDERS: GARRISON_ORDERS, VICE_PERSONALITIES: VICE_PERSONALITIES
    };
    var WORLD_ARRS = {
        UNIT_VET_RANKS: UNIT_VET_RANKS, SEASONS: SEASONS, TRADE_ROUTES: TRADE_ROUTES,
        MERC_POOL: MERC_POOL, REGIMENT_BANNERS: REGIMENT_BANNERS, NEMESIS_NAMES: NEMESIS_NAMES,
        BATTLE_PRESETS: BATTLE_PRESETS, LAST_STAND_ORDERS: LAST_STAND_ORDERS, NAMED_MOTTOS: NAMED_MOTTOS
    };
    function setWorld(data) {
        if (!data || typeof data !== 'object') return;
        Object.keys(WORLD_OBJS).forEach(function(k) {
            var src = data[k], dst = WORLD_OBJS[k];
            if (src && typeof src === 'object') {
                Object.keys(dst).forEach(function(x) { delete dst[x]; });
                Object.keys(src).forEach(function(x) { dst[x] = src[x]; });
            }
        });
        Object.keys(WORLD_ARRS).forEach(function(k) {
            var src = data[k], dst = WORLD_ARRS[k];
            if (Array.isArray(src)) { dst.length = 0; src.forEach(function(x) { dst.push(x); }); }
        });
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
        ORDER_KEYS: ORDER_KEYS, ORDERS: ORDERS, EVENTS: EVENTS, setCatalog: setCatalog, setWorld: setWorld, C: C };
});
