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
        REFORGE_STEEL: 3           // цена перековки 3→1 реликвий в стали ⚒ (0 ОД)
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

    // Ф3 «Реликвии ↔ Королевство»: 9 реликвий экипировки + 11 трофеев Поверенных Тьмы → пассивные бонусы с жёсткими потолками, строго 0 ОД (C4/C18).
    var RELIC_CAPS = { atk: 0.10, attr: 0.12, def: 0.12, income: 0.15, hire: 0.08, build: 0.10, shadow: 0.10, loot: 0.15, tactic: 0.03 };
    var RELIC_EFFECTS = {
        swordDiscipline: { atk: 0.04, label: '+4% сила армий в бою' },
        shieldWill:      { attr: 0.05, label: '−5% потерь в бою' },
        amuletFocus:     { tactic: 0.02, label: '+2% к силе тактик' },
        ringCharisma:    { hire: 0.04, label: '−4% цена найма воинов' },
        bootsWanderer:   { loot: 0.08, label: '+8% добычи золота с узлов' },
        crownArchon:     { atk: 0.03, income: 0.05, label: '+3% сила армий · +5% доход городов' },
        capeShadows:     { shadow: 0.08, label: '−8% сила теней пороков' },
        chestVirtue:     { def: 0.06, label: '+6% оборона узлов и городов' },
        ringInsight:     { build: 0.04, label: '−4% цена построек (💰)' }
    };
    var BOSS_TROPHY_EFFECTS = {
        1:  { income: 0.03, label: '+3% доход городов' },
        2:  { attr: 0.03,   label: '−3% потерь в бою' },
        3:  { def: 0.04,    label: '+4% оборона узлов и городов' },
        4:  { income: 0.03, label: '+3% доход городов' },
        5:  { attr: 0.03,   label: '−3% потерь в бою' },
        6:  { def: 0.04,    label: '+4% оборона узлов и городов' },
        7:  { income: 0.03, label: '+3% доход городов' },
        8:  { attr: 0.03,   label: '−3% потерь в бою' },
        9:  { loot: 0.10,   label: '+10% добычи с узлов (+10% XP карт)' },
        10: { income: 0.03, label: '+3% доход городов' },
        11: { build: 0.06, hire: 0.04, label: '−6% цена построек · −4% найм' }
    };
    var TOTEM_EFFECTS = { // Ф6: тотемы героя ↔ Королевство (0 ОД, в потолках RELIC_CAPS)
        wolf: { loot: 0.05, label: '+5% добычи с узлов' },
        bear: { def: 0.05,  label: '+5% оборона узлов и городов' },
        owl:  { label: '+10% XP карточек' }
    };
    var GOAL_C3_REWARD = { // Ф6: закрытие Цели ослабляет логово сферы и даёт ресурс (0 ОД)
        short:  { pct: 0.05, res: 2 },
        medium: { pct: 0.08, res: 4 },
        long:   { pct: 0.12, res: 6 }
    };
    var PACT_KEYS = ['frost', 'tithe', 'duel'];
    var PACTS = { // Ф7: Сезонные Пакты Карт 2–4 (добровольный выбор на неделе 1 карты mp ≥ 2, строго 0 ОД)
        frost: { id: 'frost', icon: '❄️', name: 'Холодный фронт', plus: 'Топи стоят 1 ход вместо 2', minus: 'пороки и логова +10% силы' },
        tithe: { id: 'tithe', icon: '⚒',  name: 'Железная десятина', plus: 'Шахты +1 ресурса/день', minus: 'города −2 💰/день' },
        duel:  { id: 'duel',  icon: '⚔',  name: 'Клятва реванша', plus: 'Ответ ×2 даёт +15 💰 за победу', minus: 'неснятые стойки опаснее' }
    };
    var BASTION_TRAITS = { // Ф12: уникальные черты 4 оплотов на Картах 2+ (снимаются взятием оплота, 0 ОД)
        sloth:    { name: 'Вязкие топи',    desc: 'топь Тела стоит +1 ход, пока оплот стоит' },
        distract: { name: 'Завеса тумана',  desc: 'в понедельник укрывает туманом дальний нейтральный узел Разума' },
        gloom:    { name: 'Тяжёлый гнёт',   desc: 'натиск Уныния +5%, пока оплот стоит' },
        estrange: { name: 'Холодный рынок', desc: 'цена найма воинов +5%, пока оплот стоит' }
    };
    var HERO_STANCE_KEYS = ['normal', 'camp', 'ambush', 'raid'];
    var HERO_STANCES = { // 3.6 Т3: 4 походные стойки армии на карте Total War (0 ОД на смену)
        normal: { id: 'normal', icon: '🚶', name: 'Поход',   plus: 'Обычное движение и бой', minus: 'без особых бонусов' },
        camp:   { id: 'camp',   icon: '🏕', name: 'Лагерь',  plus: '+25% обороны узла, +15 морали и −15% потерь', minus: 'армия не двигается, пока в лагере' },
        ambush: { id: 'ambush', icon: '🌲', name: 'Засада',  plus: 'Фаза 1: +20% урона, −15 морали врагу, снимает засаду', minus: 'только вне стен; на штурме стен −10% защиты' },
        raid:   { id: 'raid',   icon: '🔥', name: 'Налёт',   plus: 'У рубежа фракции: +4 💰/д и −5% гарнизона врага', minus: 'усталость: −10% атаки и −10 морали в бою' }
    };
    var EDICT_KEYS = ['tax', 'levy', 'guard'];
    var EDICTS = { // 3.6 Т4: 3 указа провинций (открываются при контроле города + шахты или ≥4 узлов региона, 0 ОД)
        tax:   { id: 'tax',   icon: '💰', name: 'Военный налог',     plus: '+4 💰/д дохода города', minus: '−15% прироста существ в регионе' },
        levy:  { id: 'levy',  icon: '⚔',  name: 'Всеобщий призыв',   plus: '+25% прироста и −10% цены найма', minus: '−3 💰/д дохода города' },
        guard: { id: 'guard', icon: '🛡', name: 'Осадное положение', plus: '+20 обороны узлам и −10% натиска фракции', minus: '−2 💰/д дохода города' }
    };
    var ARMY_UPGRADE_KEYS = ['wpn', 'arm', 'rng', 'bnr'];
    var ARMY_UPGRADES = { // 3.6 Т6 + 3.8 Хардкор: 4 ветки улучшений снаряжения армии за 💰 (3 уровня, 0 ОД)
        wpn: { id: 'wpn', icon: '⚔',  name: 'Оружие',        short: 'Оружие',  tiers: ['Бронза', 'Сталь', 'Золото'], costs: [110, 290, 620], desc: '+6% силы армий и +4% урона полков за ур.' },
        arm: { id: 'arm', icon: '🛡', name: 'Щиты и латы',   short: 'Щиты',    tiers: ['Бронза', 'Сталь', 'Золото'], costs: [110, 290, 620], desc: '−8% потерь в бою и +8% защиты полков за ур.' },
        rng: { id: 'rng', icon: '🏹', name: 'Тетивы и пики', short: 'Пики',    tiers: ['Бронза', 'Сталь', 'Золото'], costs: [95, 250, 540],  desc: '+10% залпа стрелков, стены копий и контр-ударов за ур.' },
        bnr: { id: 'bnr', icon: '🚩', name: 'Знамёна',       short: 'Знамёна', tiers: ['Бронза', 'Сталь', 'Золото'], costs: [95, 250, 540],  desc: '+8 боевого духа и −12% урона морали за ур.' }
    };
    var UNIT_VET_RANKS = [ // 3.6 Т7: 4 ступени ветеранства полков Total War (0 → ★ → ★★ → ★★★)
        { rank: 0, name: 'Новобранцы', stars: '',    xp: 0,  atk: 0,    def: 0,    morale: 0 },
        { rank: 1, name: 'Закалённые', stars: '★',   xp: 4,  atk: 0.05, def: 0.05, morale: 6 },
        { rank: 2, name: 'Ветераны',   stars: '★★',  xp: 10, atk: 0.10, def: 0.10, morale: 12 },
        { rank: 3, name: 'Гвардия',    stars: '★★★', xp: 18, atk: 0.16, def: 0.16, morale: 18 }
    ];
    // 3.7 Т8: 4 фирменные способности полководцев в ручном бою (1 раз за бой, 0 ОД)
    var HERO_ABILITIES = {
        body:   { id: 'smash',  icon: '💥', name: 'Сокрушительный прорыв', desc: 'Удар по центру врага (−22% силы, −18 духа)' },
        mind:   { id: 'trap',   icon: '🧠', name: 'Ловушка стратега',      desc: 'Ослабляет сильнейший фланг врага (−20% урона, снимает рельеф)' },
        spirit: { id: 'vow',    icon: '🕯', name: 'Несокрушимый обет',     desc: 'Возвращает бежавший полк в строй (+45 духа) или +20 духа всем' },
        ties:   { id: 'dread',  icon: '🎭', name: 'Смятение в рядах',      desc: '−28 духа слабейшему флангу врага (провоцирует бегство)' }
    };
    // 3.7 Т10: 6 командирских черт полководцев (до 3 на героя, копятся от поступков, 0 ОД)
    var HERO_TRAITS = {
        siege_master: { id: 'siege_master', icon: '💥', name: 'Гроза осад',       desc: '+10% урона по стенам и оплотам' },
        flanker:      { id: 'flanker',      icon: '🐎', name: 'Мастер флангов',   desc: '+15% урона при фланговом обходе' },
        frugal:       { id: 'frugal',       icon: '🛡', name: 'Бережливый',       desc: '−10% потерь полков в бою' },
        oathkeeper:   { id: 'oathkeeper',   icon: '🕊', name: 'Хранитель обета',  desc: '+10 стартового боевого духа армии' },
        unbroken:     { id: 'unbroken',     icon: '🔥', name: 'Несломленный',     desc: '+5% силы армии героя' },
        guardian:     { id: 'guardian',     icon: '🏰', name: 'Страж рубежа',     desc: '+15 обороны узла, на котором стоит герой' }
    };
    var HERO_TRAIT_KEYS = ['siege_master', 'flanker', 'frugal', 'oathkeeper', 'unbroken', 'guardian'];
    // 3.7 Т11: 3 осадных проекта (выбираются при начале осады, строятся за 1 день)
    var SIEGE_ENGINE_KEYS = ['ram', 'tower', 'sap'];
    var SIEGE_ENGINES = {
        ram:   { id: 'ram',   icon: '💥', name: 'Таран',         desc: 'Пробивает стены в центре и снижает мораль врага на −10' },
        tower: { id: 'tower', icon: '🗼', name: 'Осадная башня', desc: '−30% входящего урона по твоим полкам в Фазах 1–2' },
        sap:   { id: 'sap',   icon: '⛏',  name: 'Подкоп',        desc: '−25% силы вражескому центру до боя и прорыв во фланг' }
    };
    // 3.7 Т12: 4 сезона года (цикл 12 недель по 3 недели на сезон: Лето → Осень → Зима → Весна)
    var SEASONS = [
        { id: 'summer', icon: '☀',  name: 'Лето',  desc: 'Ясно: стрелки и конница +10% урона на поле боя' },
        { id: 'autumn', icon: '🍂', name: 'Осень', desc: 'Урожай: найм воинов в городах дешевле на 10%' },
        { id: 'winter', icon: '❄',  name: 'Зима',  desc: 'Топи промёрзли (1 ОД), осады −12%/д; без Лагеря −5 духа в бою' },
        { id: 'spring', icon: '🌱', name: 'Весна', desc: 'Оттепель: прирост рекрутов +8% в городах' }
    ];
    // 3.7 Т13: 4 торговых маршрута между соседними городами и пул полевых наёмников
    var TRADE_ROUTES = [
        { id: '0-1', a: 0, b: 1, name: 'Путь Стали и Знаний' },
        { id: '1-2', a: 1, b: 2, name: 'Путь Знаний и Воли' },
        { id: '2-3', a: 2, b: 3, name: 'Путь Воли и Влияния' },
        { id: '3-0', a: 3, b: 0, name: 'Путь Влияния и Стали' }
    ];
    var MERC_POOL = [
        { tier: 't2', count: 5, gold: 65,  name: 'Отряд вольных копейщиков' },
        { tier: 't3', count: 3, gold: 105, name: 'Вольные стрелки-следопыты' },
        { tier: 't4', count: 2, gold: 210, name: 'Наёмные клинки рассвета' },
        { tier: 't5', count: 1, gold: 340, name: 'Вольный всадник степей' }
    ];
    // 3.7 Т14: 3 полковых знамени из трофеев Поверенных Тьмы (крепятся к 1 полку на расстановке боя)
    var REGIMENT_BANNERS = [
        { id: 'valor',  icon: '🦁', name: 'Знамя Стойкости', needBosses: 1, desc: 'Выбранный полк: +25 морали и −30% урона морали' },
        { id: 'fury',   icon: '🔥', name: 'Знамя Ярости',    needBosses: 2, desc: 'Выбранный полк: +20% урона в бою' },
        { id: 'aegis',  icon: '🛡', name: 'Знамя Эгиды',     needBosses: 4, desc: 'Выбранный полк: +25% защиты от всех ударов' }
    ];
    // 3.9: 4 одноразовых полевых припаса за ресурсы сфер (0 ОД, до 2 на героя, 1 на бой)
    var WAR_SUPPLY_KEYS = ['bolts', 'counter', 'aegis', 'train'];
    var WAR_SUPPLIES = {
        bolts:   { id: 'bolts',   icon: '⚒', short: 'Болты',          name: 'Закалённые болты',       gold: 20, res: 'st', rCost: 4, desc: 'Фаза 1: +25% урона стрелков и осадного залпа' },
        counter: { id: 'counter', icon: '📘', short: 'Контрразведка',  name: 'Свиток контрразведки',   gold: 20, res: 'kn', rCost: 4, desc: 'Срывает способность командира Оплота/Цитадели в Фазе 2 и ослабляет его приказ (−15%)' },
        aegis:   { id: 'aegis',   icon: '🕯', short: 'Знамя рубежа',   name: 'Знамя последнего рубежа', gold: 20, res: 'wl', rCost: 4, desc: '+12 духа и иммунитет твоих полков к бегству в Фазах 1–2' },
        train:   { id: 'train',   icon: '🤝', short: 'Полевой обоз',   name: 'Полевой обоз',           gold: 20, res: 'in', rCost: 4, desc: '−20% потерь в бою и снятие штрафа голода в этом бою' }
    };
    // 3.10: Ранения, Шрамы, 2 ветки специализации полководцев, Немезиды и Кризисы середины кампании
    var HERO_WOUND_KEYS = ['concuss', 'shaken', 'lame'];
    var HERO_WOUNDS = {
        concuss: { id: 'concuss', icon: '🩸', name: 'Контузия',    desc: '−10% силы армии в бою' },
        shaken:  { id: 'shaken',  icon: '💔', name: 'Надлом духа', desc: '−10 боевого духа полков в бою' },
        lame:    { id: 'lame',    icon: '🦴', name: 'Хромота',     desc: 'Топи стоят 2 ОД даже зимой' }
    };
    var HERO_SCARS = {
        fearless: { id: 'fearless', icon: '🔥', name: 'Шрам Бесстрашного', desc: '+12 морали в бою, но +8% риск потерь' },
        bane:     { id: 'bane',     icon: '🐺', name: 'Шрам Оплота',       desc: '+10% силы против Оплотов и Цитадели' }
    };
    var HERO_SPECS = {
        body: {
            a: { id: 'storm',      icon: '⚔',  name: 'Штурмовик',      desc: '+6%/ур. силы и +5%/ур. урона по стенам' },
            b: { id: 'marshal',    icon: '🛡', name: 'Маршал',         desc: '−10%/ур. жалования отряда и −4%/ур. потерь' }
        },
        mind: {
            a: { id: 'ambusher',   icon: '🏹', name: 'Мастер засад',   desc: '+8%/ур. урона стрелкам и в засаде' },
            b: { id: 'engineer',   icon: '⛏',  name: 'Осадный инженер', desc: 'Осады дополнительно снимают −4%/ур. в день' }
        },
        spirit: {
            a: { id: 'inquisitor', icon: '🔥', name: 'Инквизитор',     desc: '+8%/ур. силы против Оплотов и Цитадели' },
            b: { id: 'chaplain',   icon: '🕯', name: 'Капеллан',       desc: '+6/ур. духа полкам и вдвое меньше потерь опыта при разгроме' }
        },
        ties: {
            a: { id: 'magnate',    icon: '💰', name: 'Магнат',         desc: '+1 💰/д за ур. с каждого торгового пути и −8%/ур. цена наёмников' },
            b: { id: 'spymaster',  icon: '🕵', name: 'Тайный советник', desc: 'Саботаж сильнее на −5%/ур. и дешевле на −5 💰/ур.' }
        }
    };
    var NEMESIS_MUT_KEYS = ['iron', 'dread', 'reaver'];
    var NEMESIS_MUTATORS = {
        iron:   { id: 'iron',   icon: '🛡', name: 'Броня от стрел',  desc: '−35% входящего урона от твоих стрелков' },
        dread:  { id: 'dread',  icon: '💀', name: 'Ужас Фазы 1',     desc: '−14 морали твоим полкам в Фазе 1' },
        reaver: { id: 'reaver', icon: '💰', name: 'Грабитель казны', desc: 'При твоём поражении унесёт 20 💰 из казны' }
    };
    var NEMESIS_NAMES = [
        'Капитан Лени — Разрушитель строя',
        'Капитан Рассеянности — Ловец тумана',
        'Капитан Уныния — Пепельный страж',
        'Капитан Отчуждения — Железный изгой'
    ];
    var CRISIS_KEYS = ['black_winter', 'shadow_tide', 'famine_year'];
    var CRISES = {
        black_winter: { id: 'black_winter', icon: '❄', name: 'Чёрная зима',    desc: '+50% жалования элите в поле, но +50% золота добычи за победы' },
        shadow_tide:  { id: 'shadow_tide',  icon: '🌑', name: 'Восстание теней', desc: 'Все живые пороки +15% силы, но за перехват/оборону +20 💰 сверху' },
        famine_year:  { id: 'famine_year',  icon: '🌾', name: 'Голодный год',   desc: 'Найм дороже на +20%, но оборона всех твоих узлов +20' }
    };
    // 3.12: 3 комплекта (сета) экипировки (в потолках RELIC_CAPS, строго 0 ОД) и 3 уникальных Биома Карт 2–4+
    var RELIC_SET_KEYS = ['sieger', 'warden', 'lord'];
    var RELIC_SETS = {
        sieger: { id: 'sieger', icon: '💥', name: 'Сет Осадника',   slots: ['weapon', 'shield'],          desc: '+15%/д к истощению осад и +4% к силе в штурме',      effect: { atk: 0.04, siegeBonus: 0.15 } },
        warden: { id: 'warden', icon: '🏰', name: 'Сет Стража',     slots: ['chest', 'head'],             desc: '−15% жалования армии и +4% обороны узлов',            effect: { def: 0.04, upkeepCut: 0.15 } },
        lord:   { id: 'lord',   icon: '👑', name: 'Сет Полководца', slots: ['amulet', 'cape', 'boots'],   desc: '+6 боевого духа полкам и +2% бонуса тактик',          effect: { tactic: 0.02, moraleBonus: 6 } }
    };
    var BIOME_KEYS = ['frost_march', 'shattered', 'iron_bastion'];
    var BIOMES = {
        frost_march:  { id: 'frost_march',  icon: '❄',  name: 'Ледяной рубеж',         desc: 'Зима длится 6 нед. (нед. 4–9); осады −15%/д; «Лагерь» даёт +20 духа' },
        shattered:    { id: 'shattered',    icon: '⚔',  name: 'Расколотые королевства', desc: '2 стартовых Немезиды; торговые пути +6 💰/д; наёмники −20%' },
        iron_bastion: { id: 'iron_bastion', icon: '🏰', name: 'Осадный рубеж',         desc: 'Гарнизоны врага +15%; осадные машины готовы сразу; шахта Стали +1 ⚒/д' }
    };

    return { SPHERES: SPHERES, SPHERE_NAME: SPHERE_NAME, HERO_NAME: HERO_NAME, RES_KEY: RES_KEY, RES_NAME: RES_NAME, RES_ICON: RES_ICON,
        SPHERE_OF_STAT: SPHERE_OF_STAT, HALL: HALL, NODES: NODES, EDGES: EDGES, LAIR: LAIR, TOWNS: TOWNS, MINES: MINES, LOOT: LOOT,
        UNITS: UNITS, UNIT_KEYS: UNIT_KEYS, UNIT_CLASSES: UNIT_CLASSES, DWELLING: DWELLING, DWELLING_KEYS: DWELLING_KEYS, TOWN_HALL: TOWN_HALL, FACTIONS: FACTIONS, OBELISK: OBELISK, LEGACY_POWER: LEGACY_POWER, LEGACY: LEGACY, RANKS: RANKS, TACTICS: TACTICS, TACTIC_KEYS: TACTIC_KEYS, STANCES: STANCES, STANCE_KEYS: STANCE_KEYS, SKILL: SKILL,
        RELIC_CAPS: RELIC_CAPS, RELIC_EFFECTS: RELIC_EFFECTS, BOSS_TROPHY_EFFECTS: BOSS_TROPHY_EFFECTS, TOTEM_EFFECTS: TOTEM_EFFECTS, GOAL_C3_REWARD: GOAL_C3_REWARD,
        RELIC_SET_KEYS: RELIC_SET_KEYS, RELIC_SETS: RELIC_SETS, BIOME_KEYS: BIOME_KEYS, BIOMES: BIOMES,
        PACT_KEYS: PACT_KEYS, PACTS: PACTS, BASTION_TRAITS: BASTION_TRAITS, HERO_STANCE_KEYS: HERO_STANCE_KEYS, HERO_STANCES: HERO_STANCES, EDICT_KEYS: EDICT_KEYS, EDICTS: EDICTS,
        ARMY_UPGRADE_KEYS: ARMY_UPGRADE_KEYS, ARMY_UPGRADES: ARMY_UPGRADES, UNIT_VET_RANKS: UNIT_VET_RANKS,
        HERO_ABILITIES: HERO_ABILITIES, HERO_TRAITS: HERO_TRAITS, HERO_TRAIT_KEYS: HERO_TRAIT_KEYS,
        SIEGE_ENGINES: SIEGE_ENGINES, SIEGE_ENGINE_KEYS: SIEGE_ENGINE_KEYS, SEASONS: SEASONS,
        TRADE_ROUTES: TRADE_ROUTES, MERC_POOL: MERC_POOL, REGIMENT_BANNERS: REGIMENT_BANNERS,
        WAR_SUPPLY_KEYS: WAR_SUPPLY_KEYS, WAR_SUPPLIES: WAR_SUPPLIES,
        HERO_WOUND_KEYS: HERO_WOUND_KEYS, HERO_WOUNDS: HERO_WOUNDS, HERO_SCARS: HERO_SCARS, HERO_SPECS: HERO_SPECS,
        NEMESIS_MUT_KEYS: NEMESIS_MUT_KEYS, NEMESIS_MUTATORS: NEMESIS_MUTATORS, NEMESIS_NAMES: NEMESIS_NAMES,
        CRISIS_KEYS: CRISIS_KEYS, CRISES: CRISES,
        ORDER_KEYS: ORDER_KEYS, ORDERS: ORDERS, EVENTS: EVENTS, setCatalog: setCatalog, C: C };
});
