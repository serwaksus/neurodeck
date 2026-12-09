// Кампания 3.6, Т1 (Total War): чистый детерминированный движок фазового тактического боя на 3 флангах.
// 0 DOM, 100% детерминизм (mulberry32), 7 родов войск (t1..t7), рельеф, мораль/бегство, фланговый охват и 3 фазы приказов.
(function(root, factory) {
    var D = (typeof module === 'object' && module.exports) ? require('./c3-data.js') : root.NeuroDeckC3Data;
    var M = (typeof module === 'object' && module.exports) ? require('./c3-model.js') : root.NeuroDeckC3Model;
    var api = factory(D, M);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else if (root) root.NeuroDeckC3Battle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(D, M) {
    'use strict';

    var FLANKS = [
        { id: 0, name: 'Левый фланг',  short: 'Левый',  loc: 'на левом фланге' },
        { id: 1, name: 'Центр',        short: 'Центр',  loc: 'в центре' },
        { id: 2, name: 'Правый фланг', short: 'Правый', loc: 'на правом фланге' }
    ];

    var TERRAIN = {
        plain:  { id: 'plain',  icon: '🌾', name: 'Равнина',         desc: 'Конница +15% натиска' },
        hill:   { id: 'hill',   icon: '⛰',  name: 'Холм',            desc: 'Стрелки +25%, защита +15%' },
        woods:  { id: 'woods',  icon: '🌲', name: 'Лес',             desc: 'Стрелы −25%, конница −20%, пехота/копья +15%' },
        walls:  { id: 'walls',  icon: '🧱', name: 'Стены',           desc: 'Оборона врага +25% (снимает таран)' },
        breach: { id: 'breach', icon: '💥', name: 'Пролом в стенах', desc: 'Таран пробил стены · мораль врага −10' },
        swamp:  { id: 'swamp',  icon: '🌫', name: 'Топь',            desc: 'Конница −25%, мораль падает быстрее' }
    };

    // Контр-матрица Total War (атакующий → защитник): >1 перевес, <1 уязвимость
    var COUNTER = {
        inf:   { sword: 0.80, cav: 0.80, guard: 0.80, titan: 0.80 },
        spear: { cav: 1.40, sword: 0.80, arch: 0.80 },
        arch:  { spear: 1.30, inf: 1.25, cav: 0.65, sword: 0.75 },
        sword: { spear: 1.30, inf: 1.30 },
        cav:   { arch: 1.45, inf: 1.25, spear: 0.65 },
        guard: { inf: 1.25, sword: 1.20 },
        titan: { inf: 1.20, spear: 1.20, arch: 1.20, sword: 1.20, cav: 1.20, guard: 1.15 }
    };

    var ENEMY_PROFILES = {
        sloth:    { name: 'Легион Лени',        roles: ['spear', 'guard', 'sword', 'inf'],   intent: 'Стена копий и стражей держит центр — руби их мечниками и залпами' },
        distract: { name: 'Засада Рассеянности', roles: ['arch', 'cav', 'arch', 'inf'],       intent: 'Стрелки и наездники бьют с флангов — закрывайся копьями и бей лучников конницей' },
        gloom:    { name: 'Орда Уныния',        roles: ['sword', 'guard', 'spear', 'arch'],  intent: 'Тяжёлый строй давит боевой дух — береги мораль и обходи с фланга' },
        estrange: { name: 'Натиск Отчуждения',  roles: ['cav', 'sword', 'cav', 'spear'],     intent: 'Ударная конница рвёт края — встреть фланги копьями' },
        lair:     { name: 'Гвардия Цитадели',   roles: ['guard', 'titan', 'cav', 'arch'],    intent: 'Элита Цитадели и Архонты — сокруши фланги и обрушь боевой дух' },
        neutral:  { name: 'Гарнизон рубежа',    roles: ['spear', 'arch', 'sword', 'inf'],    intent: 'Сбалансированный гарнизон — используй рельеф и контр-связи флангов' }
    };

    var ENEMY_NAMES = {
        inf:   'Тени-пехотинцы',
        spear: 'Копейщики мрака',
        arch:  'Мрачные лучники',
        sword: 'Клинки порока',
        cav:   'Всадники мглы',
        guard: 'Стражи бездны',
        titan: 'Архонт скверны'
    };

    var ENEMY_ORDERS = { // 3.8 Хардкор: адаптивные тактические приказы командира врага по фазам
        e_volley:  { id: 'e_volley',  icon: '🏹', name: 'Тёмный залп',       desc: 'Стрелки врага +30% урона и удар по морали' },
        e_flank:   { id: 'e_flank',   icon: '🦊', name: 'Клещи тьмы',        desc: 'Крайние фланги врага +30% урона и паника' },
        e_charge:  { id: 'e_charge',  icon: '🐎', name: 'Ярость натиска',    desc: 'Враг +22% урона (−10% защиты)' },
        e_phalanx: { id: 'e_phalanx', icon: '🛡', name: 'Стена мрака',       desc: 'Враг +28% защиты и +10 морали' },
        e_rally:   { id: 'e_rally',   icon: '📯', name: 'Тёмный рог',        desc: 'Враг поднял боевой дух (+18 морали)' },
        e_crush:   { id: 'e_crush',   icon: '⚔',  name: 'Давка центра',      desc: 'Центр врага +28% урона и −14 морали' },
        e_pinch:   { id: 'e_pinch',   icon: '🗡', name: 'Зажим краёв',       desc: 'Фланги врага +25% урона и удар по морали' },
        e_brace:   { id: 'e_brace',   icon: '🛡', name: 'Железный строй',    desc: 'Враг +30% защиты и +8 морали' },
        e_frenzy:  { id: 'e_frenzy',  icon: '🔥', name: 'Последний натиск',  desc: 'Враг +28% урона и +30% удара по морали' },
        e_iron:    { id: 'e_iron',    icon: '🛡', name: 'Стоять насмерть',   desc: 'Враг +35% защиты и +12 морали' }
    };

    var ENEMY_BOSS_ABILITIES = { // 3.8 Хардкор: способности командиров Оплотов и Цитадели (Фаза 2)
        sloth:    { id: 'sloth',    icon: '⛓', name: 'Оцепенение',  desc: '−15% урона твоих полков в Фазе 2 и +15 духа врагу' },
        distract: { id: 'distract', icon: '🌫', name: 'Смута',       desc: '−18 духа твоему сильнейшему флангу' },
        gloom:    { id: 'gloom',    icon: '💀', name: 'Гнёт тоски',  desc: '−16 духа всем твоим полкам' },
        estrange: { id: 'estrange', icon: '🗡', name: 'Разлад',      desc: '−15% защиты и −12 духа твоим крайним флангам' },
        lair:     { id: 'lair',     icon: '👑', name: 'Воля Бездны', desc: '−18 духа всей армии и −12% силы твоему центру' }
    };

    var PRESETS = [
        { id: 'line',    icon: '🛡', name: 'Линия щитов', desc: 'Равномерно по всем 3 флангам' },
        { id: 'wedge',   icon: '⚔',  name: 'Клин',        desc: 'Ударный кулак в центр' },
        { id: 'envelop', icon: '🐎', name: 'Охват',       desc: 'Усилить левый и правый фланги' }
    ];

    var PHASE_INFO = {
        0: { title: 'Расстановка',       sub: 'Расставь полки по флангам и оцени рельеф' },
        1: { title: 'Фаза 1 · Сближение', sub: 'Залпы стрелков, первый натиск и стена копий' },
        2: { title: 'Фаза 2 · Стычка',    sub: 'Главная схватка, прорыв и удары во фланг' },
        3: { title: 'Фаза 3 · Развязка',  sub: 'Решающий удар по морали или отход строем' }
    };

    var ORDERS = {
        1: [
            { id: 'volley',     icon: '🏹', name: 'Залп по врагу',     desc: 'Стрелки +35% урона и −12 морали врагу в Фазе 1' },
            { id: 'charge',     icon: '🐎', name: 'Стремительный натиск', desc: 'Все полки +25% урона (+10% ответного)' },
            { id: 'shieldwall', icon: '🛡', name: 'Стена щитов',       desc: '−30% входящего урона, +10 морали (урон −15%)' },
            { id: 'outflank',   icon: '🦊', name: 'Фланговый охват',   desc: 'Левый и правый фланги +35% урона и −12 морали' }
        ],
        2: [
            { id: 'breakthrough', icon: '⚔',  name: 'Прорыв центра',    desc: 'Центр +30% урона и −14 морали врагу' },
            { id: 'anvil',        icon: '🐎', name: 'Молот и наковальня', desc: 'Фланги и обходы +35% урона по морали' },
            { id: 'rally',        icon: '📯', name: 'Боевой клич',      desc: '+25 морали всем полкам (раз за бой), гасит панику' },
            { id: 'hold',         icon: '🛡', name: 'Выдержка строя',   desc: '−35% потерь в этой фазе, +8 морали' }
        ],
        3: [
            { id: 'allout',  icon: '🔥', name: 'Всеобщий натиск',      desc: '+30% урона и удара по морали (+15% риск потерь)' },
            { id: 'secure',  icon: '🛡', name: 'Закрепить победу',     desc: '−35% потерь, удержание строя (+10 морали)' },
            { id: 'retreat', icon: '🏳', name: 'Организованный отход', desc: 'Вывести армию с поля (потери 12–18%)' }
        ]
    };

    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function counterMult(attRole, defRole) {
        var row = COUNTER[attRole];
        return (row && row[defRole]) ? row[defRole] : 1;
    }
    function roleInfo(role) {
        return (D.UNIT_CLASSES && D.UNIT_CLASSES[role]) || { name: 'Пехота', icon: '🗡', morale: 60, perk: '' };
    }
    function moraleState(m, routed) {
        if (routed || m <= 0) return { code: 'rout', label: '🏳 Бегство', atkMult: 0 };
        if (m < 25) return { code: 'wavering', label: '⚠ Паника', atkMult: 0.72 };
        if (m < 50) return { code: 'shaken', label: '⚡ Потрясён', atkMult: 0.86 };
        return { code: 'steady', label: '● Стойкий', atkMult: 1.0 };
    }

    function genTerrains(s, nodeId, hasRam) {
        var n = D.NODES[nodeId] || { type: 'camp' };
        var rnd = M.mulberry32(M.hashStr((s.mp || 1) + '|' + (s.wk || 0) + '|' + nodeId + '|ter'));
        var pool = ['plain', 'hill', 'woods'];
        var pick = function() { return pool[Math.floor(rnd() * pool.length)]; };
        var t0 = pick(), t1 = pick(), t2 = pick();
        if (n.type === 'swamp') { t1 = 'swamp'; if (rnd() < 0.5) t0 = 'swamp'; else t2 = 'swamp'; }
        else if (n.type === 'bastion' || n.type === 'town' || n.type === 'lair') {
            t1 = hasRam ? 'breach' : 'walls';
        }
        return [t0, t1, t2];
    }

    function buildPlayerRegiments(s, h, atkTotal, baseMoraleShift, armyOverride) {
        var hero = s.heroes[h], army = armyOverride || hero.army || {};
        var raw = [], rawSum = 0;
        D.UNIT_KEYS.forEach(function(k) {
            var cnt = Math.max(0, Math.floor(army[k] || 0));
            if (cnt > 0) {
                var u = D.UNITS[k], vet = (typeof M.unitVet === 'function') ? M.unitVet(s, h, k) : { rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 };
                var pw = cnt * u.power * (1 + vet.atk);
                raw.push({ tier: k, role: u.role || 'inf', name: u.name, icon: u.icon, count: cnt, rawPower: pw, vet: vet });
                rawSum += pw;
            }
        });
        if (!raw.length) raw.push({ tier: 't1', role: 'inf', name: D.UNITS.t1.name, icon: D.UNITS.t1.icon, count: 1, rawPower: 2, vet: { rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 } }), rawSum = 2;

        // Если у игрока 1–2 тира (ранняя неделя), делим крупнейший стек до 3 полков, чтобы работали все 3 фланга Total War
        while (raw.length < 3) {
            var bestIdx = -1, bestCnt = 1;
            for (var i = 0; i < raw.length; i++) if (raw[i].count > bestCnt) { bestCnt = raw[i].count; bestIdx = i; }
            if (bestIdx < 0) break;
            var it = raw[bestIdx], half = Math.floor(it.count / 2), rest = it.count - half;
            var uDef = D.UNITS[it.tier], vMult = 1 + ((it.vet && it.vet.atk) || 0);
            it.count = rest; it.rawPower = rest * uDef.power * vMult;
            raw.push({ tier: it.tier, role: it.role, name: it.name, icon: it.icon, count: half, rawPower: half * uDef.power * vMult, vet: it.vet });
        }
        // Не более 6 полков для чистоты экрана 390×844 (если все 7 тиров — самый слабый t1 сливается с t2)
        if (raw.length > 6) {
            raw.sort(function(a, b) { return b.rawPower - a.rawPower; });
            var extra = raw.pop();
            raw[raw.length - 1].rawPower += extra.rawPower;
            raw[raw.length - 1].count += extra.count;
        }
        raw.sort(function(a, b) { return b.rawPower - a.rawPower; });

        var scale = rawSum > 0 ? (atkTotal / rawSum) : 1;
        var out = raw.map(function(r, idx) {
            var hp = Math.max(4, Math.round(r.rawPower * scale));
            var rc = roleInfo(r.role), vt = r.vet || { rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 };
            var mor = clamp(rc.morale + (baseMoraleShift || 0) + (vt.morale || 0), 25, 100);
            return {
                id: 'p' + idx, side: 'p', tier: r.tier, role: r.role, name: r.name, icon: r.icon,
                count: r.count, maxHp: hp, hp: hp, maxMorale: 100, morale: mor, baseMorale: mor, routed: false, flank: idx % 3,
                vetRank: vt.rank || 0, vetStars: vt.stars || '', vetName: vt.name || 'Новобранцы', vetXp: vt.xp || 0, vetDef: vt.def || 0,
                banner: null
            };
        });
        return out;
    }

    function buildEnemyRegiments(s, nodeId, defTotal, facIdx, hasRam, siegeEngine) {
        var profKey = nodeId === D.LAIR ? 'lair' : (facIdx >= 0 && D.FACTIONS[facIdx] ? D.FACTIONS[facIdx].id : 'neutral');
        var prof = ENEMY_PROFILES[profKey] || ENEMY_PROFILES.neutral;
        var rnd = M.mulberry32(M.hashStr((s.mp || 1) + '|' + (s.wk || 0) + '|' + nodeId + '|' + (s.bc || 0) + '|en'));
        var regCount = defTotal >= 400 ? 5 : (defTotal >= 90 ? 4 : 3);
        var weights = [], wSum = 0;
        for (var i = 0; i < regCount; i++) {
            var w = (i === 0 ? 1.35 : (i === 1 ? 1.15 : 0.85)) + rnd() * 0.25;
            weights.push(w); wSum += w;
        }
        var flankOrder = regCount === 3 ? [1, 0, 2] : (regCount === 4 ? [1, 0, 2, 1] : [1, 0, 2, 0, 2]);
        var morPen = hasRam ? -10 : 0;
        var out = [];
        for (var j = 0; j < regCount; j++) {
            var role = prof.roles[j % prof.roles.length];
            var hp = Math.max(4, Math.round(defTotal * weights[j] / wSum));
            if (siegeEngine === 'sap' && flankOrder[j] === 1) hp = Math.max(2, Math.round(hp * 0.75)); // 3.7 Т11 Подкоп: −25% силы центру врага до боя
            var rc = roleInfo(role);
            var mor = clamp(rc.morale + morPen + (nodeId === D.LAIR ? 10 : 0), 30, 100);
            out.push({
                id: 'e' + j, side: 'e', role: role, name: ENEMY_NAMES[role] || rc.name, icon: rc.icon,
                maxHp: hp, hp: hp, maxMorale: 100, morale: mor, routed: false, flank: flankOrder[j]
            });
        }
        return { regs: out, profileName: prof.name, intent: prof.intent };
    }

    function smartInitialPlacement(pRegs, eRegs, terrains) {
        // Умная стартовая расстановка: элита/копья в центр, стрелки на холм, конница против стрелков или на свободный край
        var flankLoad = [0, 0, 0];
        pRegs.forEach(function(r) {
            var bestF = 1, bestScore = -1e9;
            for (var f = 0; f < 3; f++) {
                var sc = -flankLoad[f] * 0.45;
                if (r.role === 'arch' && terrains[f] === 'hill') sc += 35;
                if (r.role === 'cav' && (terrains[f] === 'plain' || f !== 1)) sc += 20;
                if ((r.role === 'guard' || r.role === 'titan' || r.role === 'sword') && f === 1) sc += 18;
                var enemiesHere = eRegs.filter(function(er) { return er.flank === f; });
                enemiesHere.forEach(function(er) {
                    var cm = counterMult(r.role, er.role);
                    sc += (cm - 1) * 60;
                });
                if (sc > bestScore) { bestScore = sc; bestF = f; }
            }
            r.flank = bestF;
            flankLoad[bestF] += r.hp;
        });
    }

    function heroStanceOf(s, h) {
        return (typeof M.heroStance === 'function') ? M.heroStance(s, h) : 'normal';
    }
    function siegeInfoOf(s, nodeId) {
        return (typeof M.siegeAt === 'function') ? M.siegeAt(s, nodeId) : null;
    }
    function upgradesOf(s) {
        return (typeof M.upgradesSummary === 'function') ? M.upgradesSummary(s) : { wpn: 0, arm: 0, rng: 0, bnr: 0 };
    }
    function traitsOf(s, h) {
        return (typeof M.heroTraits === 'function') ? M.heroTraits(s, h) : [];
    }
    function seasonOf(s) {
        return (typeof M.currentSeason === 'function') ? M.currentSeason(s) : { id: 'spring', icon: '🌱', name: 'Весна', desc: '' };
    }
    function calcMorShift(b, hStance, ug, traits, season, motivated, isDefense, inDebt, starving, extraShift) {
        var m = (b && b.countered ? 15 : 0) + (hStance === 'camp' ? 15 : 0) + (hStance === 'raid' ? -10 : 0) + ((ug.bnr || 0) * (D.C.UPG_BNR_MORALE || 8));
        if (traits.indexOf('oathkeeper') >= 0) m += 10; // 3.7 Т10 Хранитель обета
        if (motivated) m += (D.C.MOTIV_MORALE || 5); // 3.7 Т14 Боевой настрой дня
        if (season && season.id === 'winter' && hStance !== 'camp') m -= 5; // 3.7 Т12 Зима без Лагеря
        if (isDefense) m += 10; // 3.7 Т9 Перехват: защитник на своей земле
        if (inDebt > 0) m += (D.C.UPKEEP_DEBT_MORALE || -15); // 3.8 Хардкор: долг по жалованию армии
        if (starving) m -= (D.C.STARVE_MORALE_PEN || 10); // 3.9: голод в отрыве от линий снабжения
        if (extraShift) m += extraShift; // 3.10: ранения, шрамы, ветка Капеллан
        return m;
    }

    function applyCitTerrain(terrains, cp) {
        if (!cp) return;
        if (cp.blasted) terrains[1] = 'breach';
        if (cp.sealed >= 2) {
            if (terrains[0] === 'walls' || terrains[0] === 'woods') terrains[0] = 'plain';
            if (terrains[2] === 'walls' || terrains[2] === 'woods') terrains[2] = 'plain';
        }
    }
    function scoutPreview(s, nodeId) {
        var facIdx = M.facOf(s.own.charAt(nodeId)), sg = siegeInfoOf(s, nodeId);
        var siegeEngine = (sg && sg.ram) ? (sg.eq || 'ram') : null, hasRam = siegeEngine === 'ram';
        var terrains = genTerrains(s, nodeId, hasRam);
        if (nodeId === D.LAIR && typeof M.citadelPrepInfo === 'function') applyCitTerrain(terrains, M.citadelPrepInfo(s));
        var en = buildEnemyRegiments(s, nodeId, Math.max(4, M.nodeDefense(s, nodeId)), facIdx, hasRam, siegeEngine);
        return { terrains: terrains, regs: en.regs, profileName: en.profileName, intent: en.intent };
    }

    var CITADEL_PHASES = { // 3.12: Гранд-штурм Цитадели — смена боевой ауры Владыки Пороков в Фазах 1→2→3
        1: { id: 'wall',    icon: '🛡', name: 'Стена Бездны',     desc: 'Враг +15% защиты в Фазе 1',               eDef: 1.15, eAtk: 1.00 },
        2: { id: 'fury',    icon: '🔥', name: 'Ярость Бездны',    desc: 'Воля Бездны + враг +12% атаки в Фазе 2',  eDef: 1.00, eAtk: 1.12 },
        3: { id: 'despair', icon: '💀', name: 'Отчаяние Владыки', desc: 'Враг +20% атаки, но −10% защиты в Фазе 3', eDef: 0.90, eAtk: 1.20 }
    };

    function buildGhostRegiments(gh, defTotal) { // 3.13: армия Призрака Прошлого Себя из твоих реальных полков прошлой карты
        var army = (gh && gh.army) || { t1: 10 };
        var keys = D.UNIT_KEYS.filter(function(k) { return (army[k] || 0) > 0; });
        if (!keys.length) keys = ['t1'];
        var rawSum = keys.reduce(function(a, k) { return a + (army[k] || 1) * D.UNITS[k].power; }, 0) || 1;
        var regs = [], flanks = [1, 0, 2];
        keys.slice(0, 4).forEach(function(k, idx) {
            var u = D.UNITS[k], cnt = army[k] || 1, share = (cnt * u.power) / rawSum;
            var hp = Math.max(8, Math.round(defTotal * share));
            var ri = roleInfo(u.role || 'inf');
            regs.push({
                id: 'eg' + idx, side: 'e', tier: k, role: u.role || 'inf', name: 'Призрак: ' + u.name, icon: '👤',
                count: cnt, maxHp: hp, hp: hp, maxMorale: 100, morale: clamp(ri.morale + 10, 60, 95), baseMorale: clamp(ri.morale + 10, 60, 95),
                routed: false, flank: flanks[idx % 3]
            });
        });
        return {
            regs: regs,
            profileName: 'Призрак Карты ' + ((gh && gh.mp) || 1),
            intent: 'Твоя собственная армия из Карты ' + ((gh && gh.mp) || 1) + (gh && gh.pillar ? (' · опора «' + gh.pillar + '»') : '')
        };
    }

    function createBattle(s, h, nodeId, tactic, offerList, opts) {
        opts = opts || {};
        var isGhost = !!(opts.mode === 'ghost' && s && s.gh);
        var isDefense = !isGhost && opts.mode === 'defense' && opts.defenseFac >= 0 && opts.defenseFac < 4;
        var facIdx = isGhost ? -1 : (isDefense ? opts.defenseFac : M.facOf(s.own.charAt(nodeId)));
        var sg = (isDefense || isGhost) ? null : siegeInfoOf(s, nodeId);
        var focusBreach = !isDefense && !isGhost && s && s.fsb === nodeId; // 3.13: Прорыв Живой Фокус-осады
        var siegeEngine = (sg && sg.ram) ? (sg.eq || 'ram') : null;
        var hasRam = siegeEngine === 'ram' || focusBreach;
        var hStance = heroStanceOf(s, h);
        var ug = upgradesOf(s);
        var traits = traitsOf(s, h);
        var season = seasonOf(s);
        var motivated = (typeof M.heroMotivated === 'function') ? M.heroMotivated(s, h) : false;
        var reinfList = isGhost ? [] : ((typeof M.alliedReinforcements === 'function')
            ? M.alliedReinforcements(s, h, nodeId)
            : ((typeof M.alliedReinforcement === 'function' && M.alliedReinforcement(s, h, nodeId)) ? [M.alliedReinforcement(s, h, nodeId)] : []));
        var reinfRaw = reinfList[0] || null, reinf2Raw = reinfList[1] || null;
        var bossCount = Math.max(0, Math.floor(Number(opts.bossCount) || 0));
        var bannersUnlocked = (D.REGIMENT_BANNERS || []).filter(function(bn) { return bossCount >= bn.needBosses; });

        var terrains = isGhost ? ['plain', 'hill', 'woods'] : genTerrains(s, nodeId, hasRam);
        var cpRaw = (!isDefense && !isGhost && nodeId === D.LAIR && M.citadelPrepInfo) ? M.citadelPrepInfo(s) : null;
        var cpMor = cpRaw ? (cpRaw.sealed >= 3 ? -15 : (cpRaw.sealed >= 1 ? -8 : 0)) : 0;
        var citadelPrep = (cpRaw && (cpRaw.sealed || cpRaw.blasted)) ? { sealed: cpRaw.sealed, blasted: !!cpRaw.blasted, morPen: cpMor, p1Retal: cpRaw.sealed >= 3, p2Retal: !!cpRaw.blasted } : null;
        applyCitTerrain(terrains, citadelPrep);
        var isWallDef = isDefense && (typeof M.isWallDefenseTarget === 'function') && M.isWallDefenseTarget(s, nodeId);
        if (isWallDef) terrains[1] = 'walls';
        var starving = isGhost ? false : ((typeof M.heroSupply === 'function') ? M.heroSupply(s, h) === 0 : false);
        var suppliesAvail = isGhost ? [] : ((typeof M.heroSupplies === 'function') ? M.heroSupplies(s, h).slice() : []);
        var defArmyOverride = null;
        var autoBase, b, atkEffective, defEffective;
        if (isGhost) {
            atkEffective = Math.max(4, M.armyPower(s, h));
            defEffective = Math.max(30, s.gh.pow || 60);
            b = { atk: atkEffective, def: defEffective, baseAtk: atkEffective, baseDef: defEffective, attrMult: 0, tactic: null, effP: 0, stance: 'onslaught', countered: false };
            autoBase = { win: atkEffective >= defEffective, ratio: atkEffective / defEffective, attritionPct: 0, atk: atkEffective, def: defEffective };
        } else if (isDefense) {
            var vPower = Math.max(12, Math.round(M.facPower(s, facIdx) * 0.85));
            var defBoost = isWallDef ? 1.30 : (hStance === 'camp' ? 1.25 : 1.15);
            var ti = D.TOWNS.indexOf(nodeId);
            var hasGar = (ti >= 0 && s.own.charAt(nodeId) === '1' && typeof M.townGarrisonPower === 'function' && M.townGarrisonPower(s, ti) > 0);
            var hn = s.heroes[h].node, adjH = M.ADJ[hn] || [];
            var heroPresent = (hn === nodeId || adjH.indexOf(nodeId) >= 0);
            if (!heroPresent && hasGar) {
                defArmyOverride = Object.assign({}, M.townGarrison(s, ti));
                atkEffective = Math.max(4, Math.round(M.townGarrisonPower(s, ti) * defBoost));
            } else if (hasGar) {
                var tg = M.townGarrison(s, ti), ha = s.heroes[h].army || {}, merged = {};
                D.UNIT_KEYS.forEach(function(k) { var c = (ha[k] || 0) + (tg[k] || 0); if (c > 0) merged[k] = c; });
                defArmyOverride = merged;
                atkEffective = Math.max(4, Math.round((M.armyPower(s, h) + M.townGarrisonPower(s, ti)) * defBoost));
            } else {
                atkEffective = Math.max(4, Math.round(M.armyPower(s, h) * defBoost));
            }
            defEffective = vPower;
            var am = traits.indexOf('frugal') >= 0 ? 0.90 : 1;
            b = { atk: atkEffective, def: defEffective, baseAtk: atkEffective, baseDef: defEffective, attrMult: am, tactic: null, effP: 0, stance: 'onslaught', countered: false };
            var outDef = M.assaultOutcome(atkEffective, defEffective, { rand: function() { return 0.5; }, attritionMult: am });
            autoBase = { win: outDef.win, ratio: outDef.ratio, attritionPct: outDef.attritionPct, atk: atkEffective, def: defEffective };
        } else {
            autoBase = M.forecast(s, h, nodeId, tactic);
            b = M.battleParams(s, h, nodeId, tactic);
            atkEffective = Math.max(4, Math.round(b.atk * (hStance === 'raid' ? D.C.STANCE_RAID_ATK : 1)));
            defEffective = Math.max(4, b.def);
        }

        var inDebt = (s && s.deb > 0) ? s.deb : 0;
        var wound = (typeof M.heroWound === 'function') ? M.heroWound(s, h) : null;
        var scar = (typeof M.heroScar === 'function') ? M.heroScar(s, h) : null;
        var spec = (typeof M.heroSpec === 'function') ? M.heroSpec(s, h) : null;
        var heroSk = (s && s.heroes && s.heroes[h]) ? (s.heroes[h].sk || 0) : 0;
        var nem = (!isDefense && !isGhost && typeof M.nemesisAt === 'function') ? M.nemesisAt(s, nodeId) : null;
        var nemExp = !!(nem && typeof M.nemesisExposed === 'function' && M.nemesisExposed(s, nodeId));
        var po = (typeof M.regimentOath === 'function') ? M.regimentOath(s) : null;
        var relMor = (typeof M.getRelics === 'function' && M.getRelics().moraleBonus) ? M.getRelics().moraleBonus : 0; // 3.12 Сет Полководца
        var frostCampMor = (typeof M.activeBiome === 'function' && M.activeBiome(s) === 'frost_march' && hStance === 'camp') ? 20 : 0; // 3.12 Ледяной рубеж: Лагерь +20 духа
        var extraMor = (wound && wound.id === 'shaken' ? -10 : 0) + (scar === 'fearless' ? 12 : 0) + (h === 2 && spec === 'b' ? 6 * heroSk : 0) + relMor + frostCampMor + (focusBreach ? 15 : 0);
        var morShift = calcMorShift(b, hStance, ug, traits, season, motivated, isDefense, inDebt, starving, extraMor);
        var pRegs = buildPlayerRegiments(s, h, atkEffective, morShift, defArmyOverride);
        if (po && po.h === h) {
            pRegs.forEach(function(r) {
                if (r.tier === po.tier) {
                    r.oathBroken = po.miss > 0;
                    if (po.miss > 0) { r.morale = clamp(r.morale - 20, 20, 100); r.baseMorale = r.morale; }
                }
            });
        }
        var en = isGhost ? buildGhostRegiments(s.gh, defEffective) : buildEnemyRegiments(s, nodeId, defEffective, facIdx, hasRam, siegeEngine);
        if (citadelPrep && citadelPrep.morPen) {
            en.regs.forEach(function(r) { r.morale = clamp(r.morale + citadelPrep.morPen, 25, 100); });
        }
        smartInitialPlacement(pRegs, en.regs, terrains);

        var ab = (D.HERO_ABILITIES && D.HERO_ABILITIES[D.SPHERES[h]]) || null;
        var bossAbKey = (!isDefense && !isGhost) ? (nodeId === D.LAIR ? 'lair' : (D.NODES[nodeId] && D.NODES[nodeId].type === 'bastion' && facIdx >= 0 && D.FACTIONS[facIdx] ? D.FACTIONS[facIdx].id : null)) : null;
        var bossAb = bossAbKey ? ENEMY_BOSS_ABILITIES[bossAbKey] : null;
        return {
            mode: isGhost ? 'ghost' : (isDefense ? 'defense' : 'assault'),
            isCitadel: !isDefense && !isGhost && nodeId === D.LAIR,
            citadelPrep: citadelPrep,
            focusBreach: !!focusBreach,
            playerWalls: !!isWallDef,
            starving: starving,
            wound: wound,
            scar: scar,
            spec: spec,
            heroSk: heroSk,
            nemesis: nem,
            nemesisExposed: nemExp,
            oathBroken: !!(po && po.h === h && po.miss > 0),
            suppliesAvail: suppliesAvail,
            supplyPick: null,
            reserve: null,
            reserveDeployed: false,
            maneuverLeft: 1,
            hero: h,
            node: nodeId,
            faction: facIdx,
            tactic: isDefense ? null : (tactic || null),
            offer: isDefense ? [] : (Array.isArray(offerList) ? offerList.slice() : []),
            stance: b.stance,
            countered: b.countered,
            heroStance: hStance,
            upgrades: ug,
            traits: traits,
            season: season,
            motivated: motivated,
            inDebt: inDebt,
            ability: ab,
            abilityUsed: false,
            bossAbility: bossAb,
            bossAbilityUsed: false,
            enemyRallyUsed: false,
            lastEnemyOrder: null,
            trappedFlank: -1,
            reinforce: reinfRaw ? Object.assign({}, reinfRaw, { arrived: false, flank: -1 }) : null,
            reinforce2: reinf2Raw ? Object.assign({}, reinf2Raw, { arrived: false, flank: -1 }) : null,
            bannersUnlocked: bannersUnlocked,
            bannerPick: null,
            hasRam: hasRam,
            siegeEngine: siegeEngine,
            terrains: terrains,
            enemyProfile: isDefense ? ('Авангард: ' + D.FACTIONS[facIdx].name) : en.profileName,
            enemyIntent: en.intent,
            pRegs: pRegs,
            eRegs: en.regs,
            pStartPower: pRegs.reduce(function(a, r) { return a + r.maxHp; }, 0),
            eStartPower: en.regs.reduce(function(a, r) { return a + r.maxHp; }, 0),
            autoForecast: autoBase,
            battleParams: b,
            phase: 0, // 0 расстановка, 1..3 фазы, 4 завершено
            rallyUsed: false,
            flankCount: 0,
            log: [],
            lastEvents: [],
            outcome: null
        };
    }

    function applySupplyMorale(bt) {
        var allP = bt.pRegs.concat(bt.reserve ? [bt.reserve] : []);
        var shift = (bt.supplyPick === 'aegis' ? 12 : 0) + (bt.supplyPick === 'train' && bt.starving ? (D.C.STARVE_MORALE_PEN || 10) : 0);
        allP.forEach(function(r) {
            var base = typeof r.baseMorale === 'number' ? r.baseMorale : r.morale;
            var bn = r.banner === 'valor' ? 25 : 0;
            r.morale = clamp(base + bn + shift, 25, 100);
        });
    }

    function pickSupply(bt, spId) { // 3.9: выбрать 1 полевой припас на бой на расстановке (фаза 0)
        if (!bt || bt.phase !== 0) return false;
        if (!spId) { bt.supplyPick = null; applySupplyMorale(bt); return true; }
        if ((bt.suppliesAvail || []).indexOf(spId) < 0) return false;
        bt.supplyPick = (bt.supplyPick === spId) ? null : spId;
        applySupplyMorale(bt);
        return true;
    }

    function setReserve(bt, regId) { // 3.9: скрыть 1 полк в тактический резерв (фаза 0; ≥1 полк обязан остаться на поле)
        if (!bt || bt.phase !== 0) return false;
        var idx = -1;
        for (var i = 0; i < bt.pRegs.length; i++) if (bt.pRegs[i].id === regId) { idx = i; break; }
        if (idx < 0) return false;
        if (!bt.reserve && bt.pRegs.length < 2) return false;
        var chosen = bt.pRegs.splice(idx, 1)[0];
        if (bt.reserve) {
            bt.reserve.flank = chosen.flank >= 0 ? chosen.flank : 1;
            bt.pRegs.push(bt.reserve);
        }
        chosen.flank = -1;
        bt.reserve = chosen;
        return true;
    }

    function clearReserve(bt, flank) { // вернуть полк из резерва обратно на поле в фазе 0
        if (!bt || bt.phase !== 0 || !bt.reserve) return false;
        var r = bt.reserve;
        r.flank = (flank >= 0 && flank <= 2) ? flank : 1;
        bt.pRegs.push(r);
        bt.reserve = null;
        return true;
    }

    function deployReserve(bt, flank) { // 3.9: ввести Резерв в Фазе 2 на любой фланг (+15% урона в Фазе 2 и +15 духа)
        if (!bt || bt.phase !== 2 || !bt.reserve || bt.maneuverLeft <= 0 || !(flank >= 0 && flank <= 2)) return { ok: false, reason: 'phase' };
        var r = bt.reserve;
        bt.reserve = null;
        r.flank = flank;
        r.freshPhase = 2;
        r.morale = clamp(r.morale + 15, 0, 100);
        bt.pRegs.push(r);
        bt.reserveDeployed = true;
        bt.maneuverLeft = 0;
        var ev = [{ flank: flank, kind: 'reinforce', side: 'p', text: '⚡ Резерв!' }];
        var msg = '⚡ Резерв «' + r.name + '» вышел ' + FLANKS[flank].loc + ' (+15% урона в Фазе 2, +15 духа)!';
        bt.lastEvents = ev;
        bt.log.push(msg);
        return { ok: true, reg: r, flank: flank, events: ev, log: [msg] };
    }

    function maneuverFlank(bt, regId, toFlank) { // 3.9: 1 переброска полка между флангами в Фазе 2 (если резерва нет)
        if (!bt || bt.phase !== 2 || bt.reserve || bt.maneuverLeft <= 0 || !(toFlank >= 0 && toFlank <= 2)) return { ok: false, reason: 'phase' };
        var reg = null;
        for (var i = 0; i < bt.pRegs.length; i++) {
            if (bt.pRegs[i].id === regId && bt.pRegs[i].hp > 0 && !bt.pRegs[i].routed) { reg = bt.pRegs[i]; break; }
        }
        if (!reg || reg.flank === toFlank) return { ok: false, reason: 'reg' };
        var fromF = reg.flank;
        var contested = activeOn(bt.eRegs, fromF).length > 0;
        reg.flank = toFlank;
        if (contested) reg.morale = clamp(reg.morale - 5, 15, 100);
        bt.maneuverLeft = 0;
        var ev = [{ flank: toFlank, kind: 'flank', side: 'p', text: '↪ Переброска!' }];
        var msg = '↪ Переброска: «' + reg.name + '» перешёл ' + FLANKS[toFlank].loc + (contested ? ' (выход из боя: −5 духа)' : ' (свободный манёвр)') + '!';
        bt.lastEvents = ev;
        bt.log.push(msg);
        return { ok: true, reg: reg, from: fromF, to: toFlank, events: ev, log: [msg] };
    }

    function assignBanner(bt, regId, bannerId) { // 3.7 Т14: прикрепить полковое знамя из трофеев к 1 полку на расстановке
        if (!bt || bt.phase !== 0) return false;
        var validBanner = null;
        if (bannerId) {
            var unlocked = bt.bannersUnlocked || [];
            for (var bi = 0; bi < unlocked.length; bi++) if (unlocked[bi].id === bannerId) { validBanner = unlocked[bi]; break; }
            if (!validBanner) return false;
        }
        var found = false;
        var allP = bt.pRegs.concat(bt.reserve ? [bt.reserve] : []);
        allP.forEach(function(r) {
            r.banner = null;
            if (validBanner && r.id === regId) {
                r.banner = validBanner.id;
                found = true;
            }
        });
        applySupplyMorale(bt);
        bt.bannerPick = (validBanner && found) ? { regId: regId, bannerId: validBanner.id } : null;
        return !validBanner || found;
    }

    function setTactic(bt, tactic, s) {
        if (!bt || bt.phase !== 0 || bt.mode === 'defense') return false;
        bt.tactic = tactic || null;
        if (s) {
            var b = M.battleParams(s, bt.hero, bt.node, bt.tactic);
            var autoBase = M.forecast(s, bt.hero, bt.node, bt.tactic);
            var oldFlanks = {};
            bt.pRegs.forEach(function(r) { oldFlanks[r.id] = r.flank; });
            var prevResId = bt.reserve ? bt.reserve.id : null;
            var prevPick = bt.bannerPick ? Object.assign({}, bt.bannerPick) : null;
            var ug = bt.upgrades || { wpn: 0, arm: 0, rng: 0, bnr: 0 };
            var morShift = calcMorShift(b, bt.heroStance, ug, bt.traits || [], bt.season, bt.motivated, false, bt.inDebt || 0, !!bt.starving);
            var atkEff = Math.max(4, Math.round(b.atk * (bt.heroStance === 'raid' ? D.C.STANCE_RAID_ATK : 1)));
            var defEff = Math.max(4, b.def);
            var pNew = buildPlayerRegiments(s, bt.hero, atkEff, morShift);
            pNew.forEach(function(r) { if (oldFlanks[r.id] !== undefined) r.flank = oldFlanks[r.id]; });
            var enNew = buildEnemyRegiments(s, bt.node, defEff, bt.faction, bt.hasRam, bt.siegeEngine);
            if (bt.citadelPrep && bt.citadelPrep.morPen) {
                enNew.regs.forEach(function(r) { r.morale = clamp(r.morale + bt.citadelPrep.morPen, 25, 100); });
            }
            bt.pRegs = pNew;
            bt.reserve = null;
            if (prevResId) setReserve(bt, prevResId);
            bt.eRegs = enNew.regs;
            bt.pStartPower = pNew.concat(bt.reserve ? [bt.reserve] : []).reduce(function(a, r) { return a + r.maxHp; }, 0);
            bt.eStartPower = enNew.regs.reduce(function(a, r) { return a + r.maxHp; }, 0);
            bt.battleParams = b;
            bt.autoForecast = autoBase;
            bt.countered = b.countered;
            bt.stance = b.stance;
            if (prevPick) assignBanner(bt, prevPick.regId, prevPick.bannerId);
            else applySupplyMorale(bt);
        }
        return true;
    }

    function moveRegiment(bt, regId, flank) {
        if (!bt || bt.phase !== 0 || !(flank >= 0 && flank <= 2)) return false;
        for (var i = 0; i < bt.pRegs.length; i++) {
            if (bt.pRegs[i].id === regId) { bt.pRegs[i].flank = flank; return true; }
        }
        return false;
    }

    function applyPreset(bt, presetId) {
        if (!bt || bt.phase !== 0) return false;
        var regs = bt.pRegs.slice().sort(function(a, b) { return b.hp - a.hp; });
        if (presetId === 'wedge') {
            regs.forEach(function(r, i) { r.flank = i < Math.ceil(regs.length * 0.6) ? 1 : (i % 2 === 0 ? 0 : 2); });
        } else if (presetId === 'envelop') {
            regs.forEach(function(r, i) { r.flank = i === regs.length - 1 ? 1 : (i % 2 === 0 ? 0 : 2); });
        } else {
            regs.forEach(function(r, i) { r.flank = [1, 0, 2][i % 3]; });
        }
        return true;
    }

    function activeOn(regs, flank) {
        return regs.filter(function(r) { return r.flank === flank && r.hp > 0 && !r.routed; });
    }
    function allActive(regs) {
        return regs.filter(function(r) { return r.hp > 0 && !r.routed; });
    }

    function terrainMod(terrainId, role, isDefender) {
        var atk = 1, def = 1, morLoss = 1;
        if (terrainId === 'plain' && role === 'cav') atk *= 1.15;
        if (terrainId === 'hill') {
            if (role === 'arch') atk *= 1.25;
            def *= 1.15;
        }
        if (terrainId === 'woods') {
            if (role === 'arch') atk *= 0.75;
            if (role === 'cav') atk *= 0.80;
            if (role === 'inf' || role === 'spear') atk *= 1.15;
        }
        if (terrainId === 'walls' && isDefender) def *= 1.25;
        if (terrainId === 'swamp') {
            if (role === 'cav') atk *= 0.75;
            morLoss *= 1.20;
        }
        return { atk: atk, def: def, morLoss: morLoss };
    }

    function flankAssess(bt) {
        return [0, 1, 2].map(function(f) {
            var ps = activeOn(bt.pRegs, f), es = activeOn(bt.eRegs, f), ter = bt.terrains[f];
            var pEff = 0, eEff = 0, good = false, warn = false;
            ps.forEach(function(r) {
                var tm = terrainMod(ter, r.role, false);
                var cm = 1;
                if (es.length) {
                    cm = es.reduce(function(acc, er) { return acc + counterMult(r.role, er.role); }, 0) / es.length;
                    if (cm >= 1.2) good = true;
                    if (cm <= 0.82) warn = true;
                }
                pEff += r.hp * tm.atk * cm * moraleState(r.morale, r.routed).atkMult;
            });
            es.forEach(function(er) {
                var tm = terrainMod(ter, er.role, true);
                var cm = 1;
                if (ps.length) cm = ps.reduce(function(acc, r) { return acc + counterMult(er.role, r.role); }, 0) / ps.length;
                eEff += er.hp * tm.atk * tm.def * cm * moraleState(er.morale, er.routed).atkMult;
            });
            var ratio = eEff > 0 ? pEff / eEff : (pEff > 0 ? 9 : 1);
            var verdict = !ps.length && es.length ? 'empty' : (ratio >= 1.15 ? 'win' : (ratio >= 0.85 ? 'even' : 'risk'));
            return { flank: f, terrain: ter, pPower: Math.round(pEff), ePower: Math.round(eEff), verdict: verdict, good: good, warn: warn };
        });
    }

    function balancePct(bt) {
        var allP = allActive(bt.pRegs).concat(bt.reserve ? [bt.reserve] : []);
        var p = allP.reduce(function(a, r) { return a + r.hp * (0.5 + 0.5 * r.morale / 100); }, 0);
        var e = allActive(bt.eRegs).reduce(function(a, r) { return a + r.hp * (0.5 + 0.5 * r.morale / 100); }, 0);
        if (p + e <= 0) return 50;
        return clamp(Math.round(p / (p + e) * 100), 4, 96);
    }

    function startBattle(bt) {
        if (!bt || bt.phase !== 0) return false;
        bt.phase = 1;
        bt.log.push('📯 Рог протрубил! Войска сошлись на поле боя.');
        return true;
    }

    function adjacentFlanks(f) { return f === 1 ? [0, 2] : [1]; }

    function applyMoraleHit(reg, delta, flankHit, events, log, noRout) {
        if (reg.hp <= 0 || reg.routed) return false;
        reg.morale = clamp(Math.round(reg.morale - delta), 0, 100);
        if (noRout && reg.morale < 15) {
            reg.morale = 15;
            return false;
        }
        var threshold = flankHit ? 15 : 0;
        if (reg.morale <= threshold) {
            reg.routed = true;
            reg.morale = 0;
            events.push({ flank: reg.flank, kind: 'rout', side: reg.side, regId: reg.id, text: '🏳 Бегство!' });
            log.push('🏳 ' + (reg.side === 'e' ? (reg.name + ' врага обратились в бегство!') : ('Полк «' + reg.name + '» дрогнул и обратился в бегство!')));
            return true;
        }
        return false;
    }

    function finalizeBattle(bt, forcedRetreat) {
        bt.phase = 4;
        var allP = bt.pRegs.concat(bt.reserve ? [bt.reserve] : []);
        var pRem = allActive(bt.pRegs).concat(bt.reserve ? [bt.reserve] : []).reduce(function(a, r) { return a + r.hp; }, 0);
        var eRem = allActive(bt.eRegs).reduce(function(a, r) { return a + r.hp; }, 0);
        var pScore = allActive(bt.pRegs).concat(bt.reserve ? [bt.reserve] : []).reduce(function(a, r) { return a + r.hp * (0.6 + 0.4 * r.morale / 100); }, 0);
        var eScore = allActive(bt.eRegs).reduce(function(a, r) { return a + r.hp * (0.6 + 0.4 * r.morale / 100); }, 0);
        var mainRegs = allP.filter(function(r) { return !r.isReinforce; });
        var pRemainAll = mainRegs.reduce(function(a, r) { return a + r.hp; }, 0);
        var rawLoss = bt.pStartPower > 0 ? clamp(1 - pRemainAll / bt.pStartPower, 0, 1) : 0.2;
        var pBrokenRegs = mainRegs.filter(function(r) { return r.hp <= 0 || r.routed; }).length;
        var win = !forcedRetreat && (eRem <= 0 || (pRem > 0 && pScore > eScore));

        var attr;
        if (forcedRetreat) {
            attr = clamp(0.12 + rawLoss * 0.14, 0.12, 0.18); // 3.8 Хардкор: отход стоит 12–18%
        } else if (win) {
            attr = clamp(rawLoss * 0.78 + pBrokenRegs * 0.04, 0.05, 0.42); // 3.8 Хардкор: разбитые/бежавшие полки реально бьют по потерям
        } else {
            attr = clamp(0.24 + rawLoss * 0.45, 0.24, 0.52); // 3.8 Хардкор: разгром — 24–52% потерь
        }
        // Модификаторы потерь кампании (Вылазка, реликвии, стойка Лагерь, тактика Строй, Полевой обоз)
        var b = bt.battleParams || {};
        if (b.attrMult && b.attrMult < 1) attr = clamp(attr * b.attrMult, 0.04, 0.48);
        if (bt.heroStance === 'camp') attr = clamp(attr * D.C.STANCE_CAMP_ATTR, 0.04, 0.45);
        if (bt.supplyPick === 'train') attr = clamp(attr * 0.80, 0.04, 0.45); // 3.9 Полевой обоз: −20% потерь
        attr = Math.round(attr * 1000) / 1000;

        // 3.8 Хардкор: адресные потери по тирам полков (подставленный и разбитый полк несёт реальную гибель!)
        var tierMax = {}, tierRem = {}, tierWiped = {}, tierRouted = {};
        mainRegs.forEach(function(r) {
            if (!r.tier) return;
            tierMax[r.tier] = (tierMax[r.tier] || 0) + r.maxHp;
            tierRem[r.tier] = (tierRem[r.tier] || 0) + r.hp;
            if (r.routed) tierRouted[r.tier] = true;
        });
        var regLoss = {}, wipedTiers = {};
        Object.keys(tierMax).forEach(function(tk) {
            var tLost = tierMax[tk] > 0 ? clamp(1 - (tierRem[tk] || 0) / tierMax[tk], 0, 1) : 0;
            if ((tierRem[tk] || 0) <= 0) {
                wipedTiers[tk] = true;
                regLoss[tk] = 1;
            } else {
                var baseT = attr * 0.45 + tLost * 0.65 + (tierRouted[tk] && !win ? 0.15 : 0);
                regLoss[tk] = Math.round(clamp(baseT, 0.04, 0.75) * 1000) / 1000;
            }
        });

        var autoAttr = bt.autoForecast ? bt.autoForecast.attritionPct : attr;
        var savedPct = Math.round((autoAttr - attr) * 100);
        var routCount = bt.eRegs.filter(function(r) { return r.routed; }).length;
        var grade;
        if (forcedRetreat) grade = 'retreat';
        else if (!win) grade = 'defeat';
        else if (attr <= 0.11 || (bt.autoForecast && !bt.autoForecast.win)) grade = 'heroic';
        else if (attr <= 0.22) grade = 'decisive';
        else grade = 'pyrrhic';

        bt.outcome = {
            win: win,
            retreated: !!forcedRetreat,
            grade: grade,
            attritionPct: attr,
            regLoss: regLoss,
            wipedTiers: wipedTiers,
            autoAttritionPct: autoAttr,
            autoWin: !!(bt.autoForecast && bt.autoForecast.win),
            savedPct: savedPct,
            pRemainPct: bt.pStartPower > 0 ? Math.round(pRemainAll / bt.pStartPower * 100) : 0,
            eRemainPct: bt.eStartPower > 0 ? Math.round(eRem / bt.eStartPower * 100) : 0,
            routCount: routCount,
            flankCount: bt.flankCount || 0,
            reinforceArrived: !!(bt.reinforce && bt.reinforce.arrived),
            reinforce2Arrived: !!(bt.reinforce2 && bt.reinforce2.arrived),
            abilityUsed: !!bt.abilityUsed,
            usedSupply: bt.supplyPick || null,
            reserveDeployed: !!bt.reserveDeployed,
            maneuverUsed: bt.maneuverLeft === 0,
            playerWalls: !!bt.playerWalls,
            ratio: bt.eStartPower > 0 ? Math.round((bt.pStartPower / bt.eStartPower) * 100) / 100 : Infinity
        };
        return bt.outcome;
    }

    function useAbility(bt) { // 3.7 Т8: фирменная способность полководца (1 раз за бой в Фазах 1–3)
        if (!bt || bt.phase < 1 || bt.phase > 3) return { ok: false, reason: 'phase' };
        if (bt.abilityUsed || !bt.ability) return { ok: false, reason: 'used' };
        var ab = bt.ability, events = [], abLog = [];
        bt.abilityUsed = true;
        if (ab.id === 'smash') {
            var targets = activeOn(bt.eRegs, 1);
            var fTgt = 1;
            if (!targets.length) {
                for (var f = 0; f < 3; f++) { var l = activeOn(bt.eRegs, f); if (l.length) { targets = l; fTgt = f; break; } }
            }
            targets.forEach(function(r) {
                var dmg = Math.max(3, Math.round(r.hp * 0.22));
                r.hp = Math.max(0, r.hp - dmg);
                events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: dmg, text: '💥 −' + dmg });
                if (r.hp > 0) applyMoraleHit(r, 18, false, events, abLog);
            });
            abLog.unshift('💥 ' + ab.name + ': сокрушительный удар ' + FLANKS[fTgt].loc + '!');
        } else if (ab.id === 'trap') {
            var bestF = 1, bestHp = -1;
            for (var tf = 0; tf < 3; tf++) {
                var sum = activeOn(bt.eRegs, tf).reduce(function(a, r) { return a + r.hp; }, 0);
                if (sum > bestHp) { bestHp = sum; bestF = tf; }
            }
            bt.trappedFlank = bestF;
            events.push({ flank: bestF, kind: 'ability', side: 'p', text: '🧠 Ловушка!' });
            abLog.push('🧠 ' + ab.name + ': враг ' + FLANKS[bestF].loc + ' попал в ловушку (−20% урона, без рельефа)!');
        } else if (ab.id === 'vow') {
            var routed = bt.pRegs.filter(function(r) { return r.routed && r.hp > 0; }).sort(function(a, b) { return b.hp - a.hp; });
            if (routed.length) {
                var rev = routed[0];
                rev.routed = false; rev.morale = 45;
                bt.pRegs.forEach(function(r) { if (r !== rev && r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 10, 0, 100); });
                events.push({ flank: rev.flank, kind: 'ability', side: 'p', text: '🕯 В строй!' });
                abLog.push('🕯 ' + ab.name + ': полк «' + rev.name + '» вернулся в строй (+45 духа)!');
            } else {
                bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 20, 0, 100); });
                events.push({ flank: 1, kind: 'ability', side: 'p', text: '🕯 +20 духа!' });
                abLog.push('🕯 ' + ab.name + ': вся армия обрела стойкость (+20 духа)!');
            }
        } else if (ab.id === 'dread') {
            var weakF = -1, lowMor = Infinity;
            for (var df = 0; df < 3; df++) {
                var act = activeOn(bt.eRegs, df);
                if (!act.length) continue;
                var avg = act.reduce(function(a, r) { return a + r.morale; }, 0) / act.length;
                if (avg < lowMor) { lowMor = avg; weakF = df; }
            }
            if (weakF >= 0) {
                activeOn(bt.eRegs, weakF).forEach(function(r) {
                    events.push({ flank: r.flank, kind: 'ability', side: 'p', text: '🎭 −28 духа' });
                    applyMoraleHit(r, 28, false, events, abLog);
                });
                abLog.unshift('🎭 ' + ab.name + ': паника ' + FLANKS[weakF].loc + ' врага (−28 духа)!');
            }
        }
        bt.lastEvents = events;
        bt.log = bt.log.concat(abLog);
        if (allActive(bt.eRegs).length === 0) {
            finalizeBattle(bt, false);
            return { ok: true, done: true, ability: ab, events: events, log: abLog, outcome: bt.outcome };
        }
        return { ok: true, done: false, ability: ab, events: events, log: abLog };
    }

    function stepPhase(bt, orderId, targetFlank) {
        if (!bt || bt.phase < 1 || bt.phase > 3) return { ok: false, reason: 'phase' };
        var ph = bt.phase;
        var valid = (ORDERS[ph] || []).some(function(o) { return o.id === orderId; });
        if (!valid) return { ok: false, reason: 'order' };
        if (orderId === 'rally' && bt.rallyUsed) return { ok: false, reason: 'used' };

        var events = [], phLog = [];
        if (ph === 3 && orderId === 'retreat') {
            phLog.push('🏳 Герой дал сигнал к организованному отходу — строй сохранён.');
            bt.lastEvents = [{ flank: 1, kind: 'retreat', side: 'p', text: '🏳 Отход строем' }];
            bt.log = bt.log.concat(phLog);
            finalizeBattle(bt, true);
            return { ok: true, done: true, events: bt.lastEvents, log: phLog, outcome: bt.outcome };
        }

        // 0. Т8: Прибытие союзного подкрепления в Фазе 2 на самый горячий фланг!
        if (ph === 2 && bt.reinforce && !bt.reinforce.arrived) {
            var rf = bt.reinforce, bestF = 1, worstRatio = Infinity;
            for (var rfF = 0; rfF < 3; rfF++) {
                var pSum = activeOn(bt.pRegs, rfF).reduce(function(a, r) { return a + r.hp; }, 0);
                var eSum = activeOn(bt.eRegs, rfF).reduce(function(a, r) { return a + r.hp; }, 0);
                if (eSum <= 0) continue;
                var rat = pSum / eSum;
                if (rat < worstRatio) { worstRatio = rat; bestF = rfF; }
            }
            var rMor = clamp(roleInfo(rf.role).morale + 15 + ((rf.vet && rf.vet.morale) || 0), 40, 100);
            bt.pRegs.push({
                id: 'pr0', side: 'p', tier: rf.tier, role: rf.role, name: rf.unitName + ' (' + rf.name + ')', icon: rf.icon,
                count: 1, maxHp: rf.power, hp: rf.power, maxMorale: 100, morale: rMor, baseMorale: rMor, routed: false, flank: bestF,
                isReinforce: true, banner: null,
                vetRank: (rf.vet && rf.vet.rank) || 0, vetStars: (rf.vet && rf.vet.stars) || '', vetName: (rf.vet && rf.vet.name) || '', vetXp: (rf.vet && rf.vet.xp) || 0, vetDef: (rf.vet && rf.vet.def) || 0
            });
            rf.arrived = true; rf.flank = bestF;
            events.push({ flank: bestF, kind: 'reinforce', side: 'p', text: '📯 Подкрепление!' });
            phLog.push('📯 Подкрепление! ' + rf.name + ' вывел «' + rf.unitName + '» ' + FLANKS[bestF].loc + ' (+' + rf.power + ' силы)!');
        }
        // 3.12 Гранд-штурм Цитадели: второе союзное подкрепление в Фазе 3!
        if (ph === 3 && bt.reinforce2 && !bt.reinforce2.arrived) {
            var rf2 = bt.reinforce2, bestF2 = 1, worstRatio2 = Infinity;
            for (var rfF2 = 0; rfF2 < 3; rfF2++) {
                var pSum2 = activeOn(bt.pRegs, rfF2).reduce(function(a, r) { return a + r.hp; }, 0);
                var eSum2 = activeOn(bt.eRegs, rfF2).reduce(function(a, r) { return a + r.hp; }, 0);
                if (eSum2 <= 0) continue;
                var rat2 = pSum2 / eSum2;
                if (rat2 < worstRatio2) { worstRatio2 = rat2; bestF2 = rfF2; }
            }
            var rMor2 = clamp(roleInfo(rf2.role).morale + 18 + ((rf2.vet && rf2.vet.morale) || 0), 40, 100);
            bt.pRegs.push({
                id: 'pr1', side: 'p', tier: rf2.tier, role: rf2.role, name: rf2.unitName + ' (' + rf2.name + ')', icon: rf2.icon,
                count: 1, maxHp: rf2.power, hp: rf2.power, maxMorale: 100, morale: rMor2, baseMorale: rMor2, routed: false, flank: bestF2,
                isReinforce: true, banner: null,
                vetRank: (rf2.vet && rf2.vet.rank) || 0, vetStars: (rf2.vet && rf2.vet.stars) || '', vetName: (rf2.vet && rf2.vet.name) || '', vetXp: (rf2.vet && rf2.vet.xp) || 0, vetDef: (rf2.vet && rf2.vet.def) || 0
            });
            rf2.arrived = true; rf2.flank = bestF2;
            events.push({ flank: bestF2, kind: 'reinforce', side: 'p', text: '📯 2-е подкрепление!' });
            phLog.push('📯 Гранд-штурм! ' + rf2.name + ' ударил на помощь ' + FLANKS[bestF2].loc + ' (+' + rf2.power + ' силы)!');
        }

        // 0b. 3.8 Хардкор + 3.9 Контрразведка: Способность командира Оплота / Цитадели в Фазе 2 + Адаптивный приказ ИИ врага
        var bossPAtkPen = 1, bossPFlankDef = [1, 1, 1];
        var pNoRout = (bt.supplyPick === 'aegis' && ph <= 2); // 3.9 Знамя последнего рубежа: иммунитет к бегству в Фазах 1–2
        var eCounterWeak = (bt.supplyPick === 'counter' && ph === 2) ? 0.85 : 1; // 3.9 Свиток контрразведки ослабляет приказ врага в Фазе 2
        if (ph === 2 && bt.bossAbility && !bt.bossAbilityUsed && allActive(bt.eRegs).length > 0) {
            bt.bossAbilityUsed = true;
            var bab = bt.bossAbility;
            if (bt.supplyPick === 'counter') {
                events.push({ flank: 1, kind: 'ability', side: 'p', text: '📘 Срыв приказа!' });
                phLog.push('📘 Свиток контрразведки сорвал способность врага «' + bab.name + '» и ослабил его приказ (−15%)!');
            } else {
                if (bab.id === 'sloth') {
                    bossPAtkPen = 0.85;
                    bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 15, 0, 100); });
                    events.push({ flank: 1, kind: 'boss', side: 'e', text: '⛓ Оцепенение!' });
                } else if (bab.id === 'distract') {
                    var topPf = 1, topHp = -1;
                    for (var dfi = 0; dfi < 3; dfi++) {
                        var sh = activeOn(bt.pRegs, dfi).reduce(function(a, r) { return a + r.hp; }, 0);
                        if (sh > topHp) { topHp = sh; topPf = dfi; }
                    }
                    activeOn(bt.pRegs, topPf).forEach(function(r) { applyMoraleHit(r, 18, false, events, phLog, pNoRout); });
                    events.push({ flank: topPf, kind: 'boss', side: 'e', text: '🌫 Смута −18' });
                } else if (bab.id === 'gloom') {
                    bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, 16, false, events, phLog, pNoRout); });
                    events.push({ flank: 1, kind: 'boss', side: 'e', text: '💀 Гнёт −16' });
                } else if (bab.id === 'estrange') {
                    bossPFlankDef[0] = 0.85; bossPFlankDef[2] = 0.85;
                    [0, 2].forEach(function(ef) { activeOn(bt.pRegs, ef).forEach(function(r) { applyMoraleHit(r, 12, false, events, phLog, pNoRout); }); });
                    events.push({ flank: 0, kind: 'boss', side: 'e', text: '🗡 Разлад!' });
                } else if (bab.id === 'lair') {
                    bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, 18, false, events, phLog, pNoRout); });
                    activeOn(bt.pRegs, 1).forEach(function(r) { var bd = Math.max(2, Math.round(r.hp * 0.12)); r.hp = Math.max(0, r.hp - bd); });
                    events.push({ flank: 1, kind: 'boss', side: 'e', text: '👑 Воля Бездны!' });
                }
                phLog.push(bab.icon + ' Командир врага применил «' + bab.name + '»: ' + bab.desc + '!');
            }
        }

        // Выбор адаптивного приказа ИИ врага на фазу ph (100% детерминированно по полю боя; 3.14: опциональный легальный приказ ИИ-Полководца NVIDIA)
        function chooseEnemyOrder() {
            var aiPick = bt.aiOrders && bt.aiOrders[ph];
            var legalByPh = { 1: ['e_volley', 'e_flank', 'e_charge', 'e_phalanx'], 2: ['e_rally', 'e_crush', 'e_pinch', 'e_brace'], 3: ['e_frenzy', 'e_iron'] };
            if (aiPick && legalByPh[ph] && legalByPh[ph].indexOf(aiPick) >= 0 && ENEMY_ORDERS[aiPick]) {
                if (aiPick === 'e_rally') {
                    if (!bt.enemyRallyUsed) { bt.enemyRallyUsed = true; return ENEMY_ORDERS.e_rally; }
                } else {
                    return ENEMY_ORDERS[aiPick];
                }
            }
            var eAct = allActive(bt.eRegs), pF = [0, 1, 2].map(function(f) { return activeOn(bt.pRegs, f).reduce(function(a, r) { return a + r.hp; }, 0); });
            var eF = [0, 1, 2].map(function(f) { return activeOn(bt.eRegs, f).reduce(function(a, r) { return a + r.hp; }, 0); });
            if (ph === 1) {
                if ((pF[0] === 0 && eF[0] > 0) || (pF[2] === 0 && eF[2] > 0) || (eF[0] + eF[2] > (pF[0] + pF[2]) * 1.25)) return ENEMY_ORDERS.e_flank;
                if (eAct.some(function(r) { return r.role === 'arch'; })) return ENEMY_ORDERS.e_volley;
                if (bt.stance === 'onslaught' || eAct.some(function(r) { return r.role === 'cav'; })) return ENEMY_ORDERS.e_charge;
                return ENEMY_ORDERS.e_phalanx;
            }
            if (ph === 2) {
                var avgM = eAct.length ? (eAct.reduce(function(a, r) { return a + r.morale; }, 0) / eAct.length) : 100;
                if (!bt.enemyRallyUsed && avgM < 58) { bt.enemyRallyUsed = true; return ENEMY_ORDERS.e_rally; }
                if (eF[1] >= pF[1] * 0.9 && eF[1] > 0) return ENEMY_ORDERS.e_crush;
                if (eF[0] + eF[2] > pF[0] + pF[2]) return ENEMY_ORDERS.e_pinch;
                return ENEMY_ORDERS.e_brace;
            }
            var eTot = eF[0] + eF[1] + eF[2], pTot = pF[0] + pF[1] + pF[2];
            return (eTot >= pTot * 0.75) ? ENEMY_ORDERS.e_frenzy : ENEMY_ORDERS.e_iron;
        }
        var eOrd = chooseEnemyOrder();
        bt.lastEnemyOrder = eOrd;
        var eAtk = [1, 1, 1], eDef = [1, 1, 1], eMorHit = [1, 1, 1];
        if (eOrd.id === 'e_flank') { eAtk[0] *= 1.30; eAtk[2] *= 1.30; eMorHit[0] *= 1.25; eMorHit[2] *= 1.25; }
        else if (eOrd.id === 'e_charge') { eAtk = [1.22, 1.22, 1.22]; eDef = [0.90, 0.90, 0.90]; }
        else if (eOrd.id === 'e_phalanx') { eDef = [1.28, 1.28, 1.28]; bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 10, 0, 100); }); }
        else if (eOrd.id === 'e_rally') { bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 18, 0, 100); }); events.push({ flank: 1, kind: 'rally', side: 'e', text: '📯 Тёмный рог!' }); }
        else if (eOrd.id === 'e_crush') { eAtk[1] *= 1.28; eMorHit[1] *= 1.25; }
        else if (eOrd.id === 'e_pinch') { eAtk[0] *= 1.25; eAtk[2] *= 1.25; eMorHit[0] *= 1.30; eMorHit[2] *= 1.30; }
        else if (eOrd.id === 'e_brace') { eDef = [1.30, 1.30, 1.30]; bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 8, 0, 100); }); }
        else if (eOrd.id === 'e_frenzy') { eAtk = [1.28, 1.28, 1.28]; eMorHit = [1.30, 1.30, 1.30]; eDef = [0.90, 0.90, 0.90]; }
        else if (eOrd.id === 'e_iron') { eDef = [1.35, 1.35, 1.35]; bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 12, 0, 100); }); }
        phLog.push('🩸 Враг: ' + eOrd.icon + ' «' + eOrd.name + '» (' + eOrd.desc + ').');
        // 3.12 Гранд-штурм Цитадели: смена боевой фазы Владыки Пороков (Ф1 Стена → Ф2 Ярость → Ф3 Отчаяние)
        if (bt.isCitadel && CITADEL_PHASES[ph]) {
            var cp = CITADEL_PHASES[ph];
            eAtk = eAtk.map(function(v) { return v * cp.eAtk; });
            eDef = eDef.map(function(v) { return v * cp.eDef; });
            events.push({ flank: 1, kind: 'boss', side: 'e', text: cp.icon + ' ' + cp.name });
            phLog.push('👑 Владыка Цитадели · Фаза ' + ph + ': ' + cp.icon + ' «' + cp.name + '» (' + cp.desc + ').');
        }
        if (bt.isCitadel && bt.citadelPrep) {
            var cp2 = bt.citadelPrep;
            if (ph === 1 && cp2.p1Retal) { eAtk = eAtk.map(function(v) { return v * 1.12; }); events.push({ flank: 1, kind: 'boss', side: 'e', text: '🔥 Вылазка +12%' }); phLog.push('🔥 Вылазка Цитадели (+12% атаки Ф1)!'); }
            if (ph === 2 && cp2.p2Retal) { eAtk = eAtk.map(function(v) { return v * 1.10; }); events.push({ flank: 1, kind: 'boss', side: 'e', text: '💥 Контрудар +10%' }); phLog.push('💥 Контрудар из пролома (+10% атаки Ф2)!'); }
        }

        // 1. Ауры элиты и боевой клич
        if (orderId === 'rally') {
            bt.rallyUsed = true;
            bt.pRegs.forEach(function(r) {
                if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 25, 0, 100);
            });
            events.push({ flank: 1, kind: 'rally', side: 'p', text: '📯 Клич +25 духа!' });
            phLog.push('📯 Боевой клич полководца поднял дух всей армии (+25 морали)!');
        }
        // Хранители Терна (guard): +12 морали союзникам на соседних флангах; Архонт (titan): −15 морали врагам напротив
        function applyAuras(myRegs, oppRegs) {
            myRegs.forEach(function(r) {
                if (r.hp <= 0 || r.routed) return;
                if (r.role === 'guard') {
                    adjacentFlanks(r.flank).forEach(function(af) {
                        activeOn(myRegs, af).forEach(function(ally) { ally.morale = clamp(ally.morale + 12, 0, 100); });
                    });
                }
                if (r.role === 'titan') {
                    activeOn(oppRegs, r.flank).forEach(function(foe) { foe.morale = clamp(foe.morale - 15, 0, 100); });
                }
            });
        }
        applyAuras(bt.pRegs, bt.eRegs);
        applyAuras(bt.eRegs, bt.pRegs);

        // 2. Модификаторы приказа игрока
        var pAtk = [1, 1, 1], pDef = [1, 1, 1], pMorHit = [1, 1, 1], pMorSelf = 0;
        if (orderId === 'volley') {
            var tf = (targetFlank >= 0 && targetFlank <= 2) ? targetFlank : 1;
            pAtk[tf] *= 1.12;
            events.push({ flank: tf, kind: 'volley', side: 'p', text: '🏹 Залп!' });
        } else if (orderId === 'charge') {
            pAtk = [1.25, 1.25, 1.25]; pDef = [0.91, 0.91, 0.91];
        } else if (orderId === 'shieldwall') {
            pAtk = [0.85, 0.85, 0.85]; pDef = [1.42, 1.42, 1.42]; pMorSelf = 10;
        } else if (orderId === 'outflank') {
            pAtk[0] *= 1.35; pAtk[2] *= 1.35; pMorHit[0] *= 1.35; pMorHit[2] *= 1.35;
        } else if (orderId === 'breakthrough') {
            pAtk[1] *= 1.30; pMorHit[1] *= 1.35;
        } else if (orderId === 'anvil') {
            pMorHit[0] *= 1.40; pMorHit[2] *= 1.40; pAtk[0] *= 1.15; pAtk[2] *= 1.15;
        } else if (orderId === 'hold') {
            pDef = [1.50, 1.50, 1.50]; pAtk = [0.90, 0.90, 0.90]; pMorSelf = 8;
        } else if (orderId === 'allout') {
            pAtk = [1.30, 1.30, 1.30]; pMorHit = [1.35, 1.35, 1.35]; pDef = [0.87, 0.87, 0.87];
        } else if (orderId === 'secure') {
            pDef = [1.50, 1.50, 1.50]; pMorSelf = 10;
        }
        if (pMorSelf > 0) bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + pMorSelf, 0, 100); });

        // Стойка героя на карте: Засада даёт внезапный удар в Фазе 1 (кроме штурма стен)
        var ambushBonus = (ph === 1 && bt.heroStance === 'ambush' && bt.terrains[1] !== 'walls');
        var wallAmbushPen = (bt.heroStance === 'ambush' && bt.terrains[1] === 'walls');
        if (ambushBonus) {
            pAtk = pAtk.map(function(v) { return v * (1 + D.C.STANCE_AMBUSH_ATK); });
            pMorHit = pMorHit.map(function(v) { return v * 1.25; });
            phLog.push('🌲 Засада сработала! Первый удар нанесён врасплох (+20% урона).');
        }

        var ug = bt.upgrades || { wpn: 0, arm: 0, rng: 0, bnr: 0 };
        var pWpnMult = 1 + (D.C.UPG_WPN_PIERCE || 0.04) * (ug.wpn || 0);
        var pArmDef = 1 + (D.C.UPG_ARM_DEF || 0.08) * (ug.arm || 0);
        var pRngMult = 1 + (D.C.UPG_RNG_BONUS || 0.10) * (ug.rng || 0);
        var pBnrRes = Math.max(0.55, 1 - (D.C.UPG_BNR_RESIST || 0.12) * (ug.bnr || 0));
        var isSummer = !!(bt.season && bt.season.id === 'summer');
        var traits = bt.traits || [];
        var hasSiegeMaster = traits.indexOf('siege_master') >= 0 && (bt.terrains[1] === 'walls' || bt.terrains[1] === 'breach');
        var hasFlanker = traits.indexOf('flanker') >= 0;
        var towerActive = (bt.siegeEngine === 'tower' && (ph === 1 || ph === 2));
        var sapBreach = (bt.siegeEngine === 'sap' && ph === 1);
        var motivPhase1 = (bt.motivated && ph === 1) ? (1 + (D.C.MOTIV_ATK || 0.05)) : 1;
        var trainUnstarve = (bt.starving && bt.supplyPick === 'train') ? (1 / (D.C.STARVE_P1_MULT || 0.92)) : 1;
        var boltsMult = (bt.supplyPick === 'bolts' && ph === 1) ? 1.25 : 1; // 3.9 Закалённые болты
        var ambSpecMult = (bt.hero === 1 && bt.spec === 'a' && bt.heroSk > 0) ? (1 + 0.08 * bt.heroSk) : 1; // 3.10 Мастер засад
        var stormWallMult = (bt.hero === 0 && bt.spec === 'a' && bt.heroSk > 0 && (bt.terrains[1] === 'walls' || bt.terrains[1] === 'breach')) ? (1 + 0.05 * bt.heroSk) : 1; // 3.10 Штурмовик против стен
        var nemIronMult = (bt.nemesis && bt.nemesis.mut === 'iron') ? (bt.nemesisExposed ? 0.85 : 0.65) : 1; // 3.10 Немезида: Броня от стрел
        if (ph === 1 && bt.nemesis && bt.nemesis.mut === 'dread') {
            var drPen = bt.nemesisExposed ? 7 : 14;
            bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, drPen, false, events, phLog, pNoRout); });
            events.push({ flank: 1, kind: 'boss', side: 'e', text: '💀 Ужас −' + drPen });
            phLog.push('💀 ' + bt.nemesis.name + ' нагнал ужас (−' + drPen + ' морали твоим полкам)!');
        }
        if (towerActive && ph === 1) phLog.push('🗼 Осадная башня прикрывает штурм (−30% входящего урона в Фазах 1–2).');
        if (sapBreach) phLog.push('⛏ Подкоп обрушил центр врага — прорыв во фланг в Фазе 1!');
        if (boltsMult > 1) phLog.push('⚒ Закалённые болты: залп стрелков усилен (+25%)!');
        if (bt.supplyPick === 'aegis' && ph === 1) phLog.push('🕯 Знамя последнего рубежа: твои полки не побегут в Фазах 1–2!');
        if (bt.supplyPick === 'train' && ph === 1) phLog.push('🤝 Полевой обоз: −20% потерь и полное снабжение полков!');

        // 3. Фаза 1 — приоритетный залп стрелков (arch) ДО рукопашной
        function doArchVolley(attackers, defenders, isPlayer) {
            attackers.forEach(function(r) {
                if (r.hp <= 0 || r.routed || r.role !== 'arch') return;
                var f = r.flank;
                var targets = activeOn(defenders, f);
                if (!targets.length) {
                    var adj = adjacentFlanks(f);
                    for (var ai = 0; ai < adj.length && !targets.length; ai++) targets = activeOn(defenders, adj[ai]);
                }
                if (!targets.length) return;
                var tgt = targets[0];
                var tm = terrainMod(bt.terrains[f], 'arch', bt.mode === 'defense' ? isPlayer : !isPlayer);
                var cm = counterMult('arch', tgt.role);
                var ordMult = isPlayer ? (orderId === 'volley' ? 1.35 : 1) : (eOrd.id === 'e_volley' ? 1.30 : 1);
                var upgMult = isPlayer ? (pWpnMult * pRngMult * motivPhase1 * boltsMult * trainUnstarve * ambSpecMult * nemIronMult * (bt.playerWalls ? 1.20 : 1) * (r.banner === 'fury' ? 1.20 : 1) * (hasSiegeMaster ? 1.10 : 1)) : ((1 / (pArmDef * (tgt.banner === 'aegis' ? 1.25 : 1))) * (towerActive ? 0.70 : 1) * (bt.trappedFlank === f ? 0.80 : 1));
                var summerMult = isSummer ? 1.10 : 1; // 3.7 Т12 Лето: стрелки +10%
                var dmg = Math.max(1, Math.round(r.hp * 0.28 * tm.atk * cm * ordMult * upgMult * summerMult * moraleState(r.morale, r.routed).atkMult));
                tgt.hp = Math.max(0, tgt.hp - dmg);
                var tgtMorRes = isPlayer ? 1 : (pBnrRes * (tgt.banner === 'valor' ? 0.70 : 1));
                var mHit = ((dmg / Math.max(1, tgt.maxHp)) * 45 + (isPlayer && orderId === 'volley' ? 12 : (!isPlayer && eOrd.id === 'e_volley' ? 10 : 4))) * tgtMorRes;
                applyMoraleHit(tgt, mHit, false, events, phLog, !isPlayer && pNoRout);
                events.push({ flank: tgt.flank, kind: 'volley', side: isPlayer ? 'p' : 'e', dmg: dmg, text: '🏹 −' + dmg });
            });
        }
        if (ph === 1) {
            doArchVolley(bt.pRegs, bt.eRegs, true);
            doArchVolley(bt.eRegs, bt.pRegs, false);
        }

        // 4. Основной обмен ударами по 3 флангам (+ фланговый обход «молот и наковальня», если напротив пусто!)
        var BASE_LETHALITY = ph === 1 ? 0.34 : (ph === 2 ? 0.42 : 0.48);
        var pDmgToE = {}, eDmgToP = {}, pMorToE = {}, eMorToP = {}, flankedE = {}, flankedP = {};
        function acc(map, id, v) { map[id] = (map[id] || 0) + v; }

        function findFlankTarget(oppRegs, myFlank) {
            var adj = adjacentFlanks(myFlank);
            for (var i = 0; i < adj.length; i++) {
                var list = activeOn(oppRegs, adj[i]);
                if (list.length) return { flank: adj[i], list: list };
            }
            for (var j = 0; j < 3; j++) {
                var list2 = activeOn(oppRegs, j);
                if (list2.length) return { flank: j, list: list2 };
            }
            return null;
        }

        function resolveSide(attRegs, defRegs, isPlayer) {
            for (var f = 0; f < 3; f++) {
                var atts = activeOn(attRegs, f);
                if (!atts.length) continue;
                var defs = activeOn(defRegs, f);
                var isFlankStrike = false, tgtFlank = f;
                if (!defs.length) {
                    var ft = findFlankTarget(defRegs, f);
                    if (!ft) continue;
                    defs = ft.list; tgtFlank = ft.flank; isFlankStrike = true;
                }
                var enemyHasSpear = defs.some(function(d) { return d.role === 'spear'; });
                atts.forEach(function(a) {
                    var attIsDef = (bt.mode === 'defense') ? isPlayer : !isPlayer;
                    var tmA = terrainMod(bt.terrains[f], a.role, attIsDef);
                    var msA = moraleState(a.morale, a.routed).atkMult;
                    var rawShare = a.hp * BASE_LETHALITY * tmA.atk * msA;
                    if (isSummer && (a.role === 'arch' || a.role === 'cav')) rawShare *= 1.10; // 3.7 Т12 Лето
                    if (isPlayer) {
                        rawShare *= pAtk[f] * pWpnMult * motivPhase1 * bossPAtkPen * trainUnstarve * stormWallMult;
                        if (a.role === 'arch' || ambushBonus) rawShare *= ambSpecMult; // 3.10 Мастер засад
                        if (a.role === 'arch') rawShare *= nemIronMult; // 3.10 Немезида: Броня от стрел
                        if (a.freshPhase === ph) rawShare *= 1.15; // 3.9 Свежий Резерв в Фазе 2: +15% урона
                        if (a.banner === 'fury') rawShare *= 1.20; // 3.7 Т14 Знамя Ярости
                        if (hasSiegeMaster) rawShare *= 1.10; // 3.7 Т10 Гроза осад
                    } else {
                        rawShare *= eAtk[f] * eCounterWeak; // 3.8 Хардкор + 3.9 Контрразведка
                        if (towerActive) rawShare *= 0.70; // 3.7 Т11 Осадная башня
                        if (bt.trappedFlank === f) rawShare *= 0.80; // 3.7 Т8 Ловушка стратега
                    }
                    var chargeBonus = (ph === 1 && a.role === 'cav' && !enemyHasSpear);
                    if (chargeBonus) rawShare *= 1.30;
                    if (ph === 1 && a.role === 'cav' && enemyHasSpear) {
                        rawShare *= (!isPlayer && ug.rng > 0) ? Math.max(0.45, 0.65 - 0.05 * ug.rng) : 0.65;
                        events.push({ flank: tgtFlank, kind: 'spearwall', side: isPlayer ? 'e' : 'p', text: '🔱 Стена копий!' });
                    }
                    var effFlank = isFlankStrike || (isPlayer && sapBreach && f === 1);
                    if (effFlank) {
                        if (isPlayer) {
                            rawShare *= (a.role === 'cav' ? 1.45 : 1.35) * (hasFlanker ? 1.15 : 1);
                            bt.flankCount = (bt.flankCount || 0) + 1;
                        } else {
                            rawShare *= (a.role === 'cav' ? 1.65 : 1.55); // 3.8 Хардкор: оголённый фланг наказывается жёстко!
                        }
                        events.push({ flank: tgtFlank, kind: 'flank', side: isPlayer ? 'p' : 'e', text: sapBreach && !isFlankStrike ? '⛏ Прорыв подкопа!' : '↪ Удар во фланг!' });
                    }
                    var perTarget = rawShare / defs.length;
                    defs.forEach(function(d) {
                        var defIsDef = (bt.mode === 'defense') ? !isPlayer : isPlayer;
                        var tmD = (isPlayer && bt.trappedFlank === tgtFlank) ? { atk: 1, def: 1, morLoss: 1 } : terrainMod(bt.terrains[tgtFlank], d.role, defIsDef);
                        var cm = counterMult(a.role, d.role);
                        if (isPlayer && cm > 1 && ug.rng > 0) cm = 1 + (cm - 1) * pRngMult;
                        var vetDefMult = (!isPlayer && d.vetDef > 0) ? (1 + d.vetDef) : 1;
                        var aegisMult = (!isPlayer && d.banner === 'aegis') ? 1.25 : 1; // 3.7 Т14 Знамя Эгиды
                        var defFactor = tmD.def * (isPlayer ? eDef[tgtFlank] : (pDef[tgtFlank] * pArmDef * vetDefMult * aegisMult * bossPFlankDef[tgtFlank])) * (wallAmbushPen && !isPlayer ? 0.90 : 1);
                        var dmg = Math.max(1, Math.round(perTarget * cm / Math.max(0.5, defFactor)));
                        var morDmg = (dmg / Math.max(1, d.maxHp)) * 78 * tmD.morLoss;
                        if (chargeBonus) morDmg += 18;
                        if (effFlank) morDmg += (isPlayer ? 20 : 28);
                        if (isPlayer) morDmg *= pMorHit[f];
                        else morDmg *= eMorHit[f] * pBnrRes * (d.banner === 'valor' ? 0.70 : 1);
                        if (isPlayer) { acc(pDmgToE, d.id, dmg); acc(pMorToE, d.id, morDmg); if (effFlank) flankedE[d.id] = true; }
                        else { acc(eDmgToP, d.id, dmg); acc(eMorToP, d.id, morDmg); if (effFlank) flankedP[d.id] = true; }
                    });
                });
            }
        }

        resolveSide(bt.pRegs, bt.eRegs, true);
        resolveSide(bt.eRegs, bt.pRegs, false);

        // 5. Применение урона, морали и цепной паники (chain rout)
        var pRoutedNow = 0, eRoutedNow = 0, totDmgE = 0, totDmgP = 0;
        bt.eRegs.forEach(function(r) {
            var d = pDmgToE[r.id] || 0;
            if (d > 0) {
                r.hp = Math.max(0, r.hp - d);
                totDmgE += d;
                events.push({ flank: r.flank, kind: flankedE[r.id] ? 'flank' : 'hit', side: 'p', dmg: d, text: '−' + d });
                if (r.hp === 0) phLog.push('⚔ ' + r.name + ' разбиты ' + FLANKS[r.flank].loc + '!');
                else if (applyMoraleHit(r, pMorToE[r.id] || 0, !!flankedE[r.id], events, phLog)) eRoutedNow++;
            }
        });
        bt.pRegs.forEach(function(r) {
            var d = eDmgToP[r.id] || 0;
            if (d > 0) {
                r.hp = Math.max(0, r.hp - d);
                totDmgP += d;
                events.push({ flank: r.flank, kind: flankedP[r.id] ? 'flank' : 'hit', side: 'e', dmg: d, text: '−' + d });
                if (r.hp === 0) phLog.push('💢 Полк «' + r.name + '» смят ' + FLANKS[r.flank].loc + '.');
                else if (applyMoraleHit(r, eMorToP[r.id] || 0, !!flankedP[r.id], events, phLog, pNoRout)) pRoutedNow++;
            }
        });
        // Цепная паника: бегство союзного полка бьёт по морали остальной армии (−10)
        if (eRoutedNow > 0) bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, eRoutedNow * 10, false, events, phLog); });
        if (pRoutedNow > 0) bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, pRoutedNow * 8, false, events, phLog, pNoRout); });

        if (!phLog.length) {
            phLog.push('⚔ Фаза ' + ph + ': враг потерял ' + totDmgE + ' силы, твои полки — ' + totDmgP + '.');
        }
        bt.lastEvents = events;
        bt.log = bt.log.concat(phLog);

        var pAlive = allActive(bt.pRegs).length, eAlive = allActive(bt.eRegs).length;
        if (eAlive === 0 || pAlive === 0 || ph >= 3) {
            finalizeBattle(bt, false);
            return { ok: true, done: true, events: events, log: phLog, outcome: bt.outcome };
        }
        bt.phase = ph + 1;
        return { ok: true, done: false, phase: bt.phase, events: events, log: phLog };
    }

    return {
        FLANKS: FLANKS,
        TERRAIN: TERRAIN,
        COUNTER: COUNTER,
        PRESETS: PRESETS,
        PHASE_INFO: PHASE_INFO,
        ORDERS: ORDERS,
        ENEMY_ORDERS: ENEMY_ORDERS,
        ENEMY_BOSS_ABILITIES: ENEMY_BOSS_ABILITIES,
        CITADEL_PHASES: CITADEL_PHASES,
        ENEMY_PROFILES: ENEMY_PROFILES,
        counterMult: counterMult,
        roleInfo: roleInfo,
        moraleState: moraleState,
        createBattle: createBattle,
        scoutPreview: scoutPreview,
        assignBanner: assignBanner,
        pickSupply: pickSupply,
        setReserve: setReserve,
        clearReserve: clearReserve,
        deployReserve: deployReserve,
        maneuverFlank: maneuverFlank,
        setTactic: setTactic,
        moveRegiment: moveRegiment,
        applyPreset: applyPreset,
        flankAssess: flankAssess,
        balancePct: balancePct,
        startBattle: startBattle,
        useAbility: useAbility,
        stepPhase: stepPhase
    };
});
