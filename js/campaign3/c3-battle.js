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

  var TERRAIN = D.BATTLE_TERRAIN;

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

  var ENEMY_PROFILES = D.BATTLE_PROFILES;
  var ENEMY_NAMES = D.BATTLE_ENEMY_NAMES;
  var ENEMY_ORDERS = D.BATTLE_ENEMY_ORDERS;
  var ENEMY_BOSS_ABILITIES = D.BATTLE_BOSS_AB;
  var PRESETS = D.BATTLE_PRESETS;
  var PHASE_INFO = D.BATTLE_PHASE_INFO;
  var ORDERS = D.BATTLE_ORDERS;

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
    var ironWallCamp = (typeof M.activeBiome === 'function' && M.activeBiome(s) === 'iron_bastion' && (nodeId === 4 || nodeId === 12 || nodeId === 20 || nodeId === 28));
    if (n.type === 'swamp') { t1 = 'swamp'; if (rnd() < 0.5) t0 = 'swamp'; else t2 = 'swamp'; }
    else if (n.type === 'bastion' || n.type === 'town' || n.type === 'lair' || ironWallCamp) {
      t1 = hasRam ? 'breach' : 'walls';
    }
    return [t0, t1, t2];
  }

  function buildPlayerRegiments(s, h, atkTotal, baseMoraleShift, armyOverride, garrisonOnly) {
    var hero = s.heroes[h], army = armyOverride || hero.army || {};
    var raw = [], rawSum = 0;
    D.UNIT_KEYS.forEach(function(k) {
      var cnt = Math.max(0, Math.floor(army[k] || 0));
      if (cnt > 0) {
        var u = D.UNITS[k], vet = (!garrisonOnly && typeof M.unitVet === 'function') ? M.unitVet(s, h, k) : { rank: 0, name: garrisonOnly ? 'Гарнизон' : 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 };
        var nr = (!garrisonOnly && typeof M.namedRegimentOf === 'function') ? M.namedRegimentOf(s, h, k) : null;
        var pw = cnt * u.power * (1 + vet.atk);
        raw.push({ tier: k, role: u.role || 'inf', name: nr ? nr.name : u.name, motto: nr ? nr.motto : '', icon: u.icon, count: cnt, rawPower: pw, vet: vet });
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
      raw.push({ tier: it.tier, role: it.role, name: it.name, motto: it.motto || '', icon: it.icon, count: half, rawPower: half * uDef.power * vMult, vet: it.vet });
    }
    // Не более 6 полков для чистоты экрана 390×844 (если все 7 тиров — самый слабый t1 сливается с t2, сохраняя mergedTiers)
    if (raw.length > 6) {
      raw.sort(function(a, b) { return b.rawPower - a.rawPower; });
      var extra = raw.pop();
      var host = raw[raw.length - 1];
      host.mergedTiers = (host.mergedTiers || [{ tier: host.tier, rawPower: host.rawPower }]).concat(
        extra.mergedTiers || [{ tier: extra.tier, rawPower: extra.rawPower }]
      );
      host.rawPower += extra.rawPower;
      host.count += extra.count;
    }
    raw.sort(function(a, b) { return b.rawPower - a.rawPower; });

    var scale = rawSum > 0 ? (atkTotal / rawSum) : 1;
    var out = raw.map(function(r, idx) {
      var hp = Math.max(4, Math.round(r.rawPower * scale));
      var rc = roleInfo(r.role), vt = r.vet || { rank: 0, name: 'Новобранцы', stars: '', xp: 0, atk: 0, def: 0, morale: 0 };
      var mor = clamp(rc.morale + (baseMoraleShift || 0) + (vt.morale || 0), 25, 100);
      return {
        id: 'p' + idx, side: 'p', tier: r.tier, mergedTiers: r.mergedTiers || null, role: r.role, name: r.name, motto: r.motto || '', icon: r.icon,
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
      var sapMult = (typeof M.activeDoctrine === 'function' && M.activeDoctrine(s) === 'guile') ? 0.69 : 0.75;
      if (siegeEngine === 'sap' && flankOrder[j] === 1) hp = Math.max(2, Math.round(hp * sapMult));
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
    if (traits.indexOf('oathkeeper') >= 0) m += 10;
    if (motivated) m += (D.C.MOTIV_MORALE || 5);
    if (season && season.id === 'winter' && hStance !== 'camp') m -= 5;
    if (isDefense) m += 10;
    if (inDebt > 0) m += (D.C.UPKEEP_DEBT_MORALE || -15);
    if (starving) m -= (D.C.STARVE_MORALE_PEN || 10);
    if (extraShift) m += extraShift;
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
    if (typeof M.hasVow === 'function' && M.hasVow(s, 'fog') && typeof M.isScouted === 'function' && !M.isScouted(s, nodeId)) return null;
    var facIdx = M.facOf(s.own.charAt(nodeId)), sg = siegeInfoOf(s, nodeId);
    var focusBreach = !!(s && s.fsb === nodeId);
    var siegeEngine = (sg && sg.ram) ? (sg.eq || 'ram') : null, hasRam = siegeEngine === 'ram' || focusBreach;
    var terrains = genTerrains(s, nodeId, hasRam);
    var cpRaw = (nodeId === D.LAIR && typeof M.citadelPrepInfo === 'function') ? M.citadelPrepInfo(s) : null;
    if (cpRaw) applyCitTerrain(terrains, cpRaw);
    var en = buildEnemyRegiments(s, nodeId, Math.max(4, M.nodeDefense(s, nodeId)), facIdx, hasRam, siegeEngine);
    if (cpRaw && cpRaw.sealed) {
      var cpMor = cpRaw.sealed >= 3 ? -15 : -8;
      en.regs.forEach(function(r) { r.morale = clamp(r.morale + cpMor, 25, 100); });
    }
    return { terrains: terrains, regs: en.regs, profileName: en.profileName, intent: en.intent };
  }

  var CITADEL_PHASES = D.BATTLE_CITADEL_PHASES;

  function buildGhostRegiments(gh, defTotal) {
    var army = (gh && gh.army) || { t1: 10 };
    var keys = D.UNIT_KEYS.filter(function(k) { return (army[k] || 0) > 0; });
    if (!keys.length) keys = ['t1'];
    keys.sort(function(a, b) { return ((army[b] || 1) * D.UNITS[b].power) - ((army[a] || 1) * D.UNITS[a].power); });
    var picked = keys.slice(0, 4);
    var rawSum = picked.reduce(function(a, k) { return a + (army[k] || 1) * D.UNITS[k].power; }, 0) || 1;
    var regs = [], flanks = [1, 0, 2];
    picked.forEach(function(k, idx) {
      var u = D.UNITS[k], cnt = army[k] || 1, share = (cnt * u.power) / rawSum;
      var hp = Math.max(8, Math.round(defTotal * share));
      var ri = roleInfo(u.role || 'inf');
      var gNm = (gh && gh.nr && gh.nr[k]) ? ('Призрак: «' + gh.nr[k] + '»') : ('Призрак: ' + u.name);
      regs.push({
        id: 'eg' + idx, side: 'e', tier: k, role: u.role || 'inf', name: gNm, icon: '👤',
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
    var ghObj = opts.externalGhost || (s && s.gh) || null;
    var isGhost = !!(opts.mode === 'ghost' && ghObj);
    var isConvoy = !isGhost && !!(opts.mode === 'convoy' && s && s.cap && M.captiveInfo);
    var ciConv = isConvoy ? M.captiveInfo(s) : null;
    if (isConvoy && ciConv) nodeId = ciConv.node;
    var isDefense = !isGhost && !isConvoy && opts.mode === 'defense' && opts.defenseFac >= 0 && opts.defenseFac < 4;
    var facIdx = isGhost ? -1 : (isConvoy ? ciConv.f : (isDefense ? opts.defenseFac : M.facOf(s.own.charAt(nodeId))));
    var sg = (isDefense || isGhost || isConvoy) ? null : siegeInfoOf(s, nodeId);
    var focusBreach = !isDefense && !isGhost && !isConvoy && s && s.fsb === nodeId;
    var siegeEngine = (sg && sg.ram) ? (sg.eq || 'ram') : null;
    var hasRam = siegeEngine === 'ram' || focusBreach;
    var hStance = heroStanceOf(s, h);
    var ug = upgradesOf(s);
    var traits = traitsOf(s, h);
    var season = seasonOf(s);
    var motivated = (typeof M.heroMotivated === 'function') ? M.heroMotivated(s, h) : false;
    var reinfList = (isGhost || isConvoy) ? [] : ((typeof M.alliedReinforcements === 'function')
      ? M.alliedReinforcements(s, h, nodeId)
      : ((typeof M.alliedReinforcement === 'function' && M.alliedReinforcement(s, h, nodeId)) ? [M.alliedReinforcement(s, h, nodeId)] : []));
    var reinfRaw = reinfList[0] || null, reinf2Raw = reinfList[1] || null;
    var bossCount = Math.max(0, Math.floor(Number(opts.bossCount) || 0));
    var bannersUnlocked = (D.REGIMENT_BANNERS || []).filter(function(bn) { return bossCount >= bn.needBosses; });

    var terrains = (Array.isArray(opts.terrainsOverride) && opts.terrainsOverride.length === 3)
      ? opts.terrainsOverride.slice()
      : (isGhost ? ['plain', 'hill', 'woods'] : (isConvoy ? ['woods', 'plain', 'woods'] : genTerrains(s, nodeId, hasRam)));
    var cpRaw = (!isDefense && !isGhost && !isConvoy && nodeId === D.LAIR && M.citadelPrepInfo) ? M.citadelPrepInfo(s) : null;
    var cpMor = cpRaw ? (cpRaw.sealed >= 3 ? -15 : (cpRaw.sealed >= 1 ? -8 : 0)) : 0;
    var citadelPrep = (cpRaw && (cpRaw.sealed || cpRaw.blasted)) ? { sealed: cpRaw.sealed, blasted: !!cpRaw.blasted, morPen: cpMor, p1Retal: cpRaw.sealed >= 3, p2Retal: !!cpRaw.blasted } : null;
    applyCitTerrain(terrains, citadelPrep);
    var isWallDef = isDefense && (typeof M.isWallDefenseTarget === 'function') && M.isWallDefenseTarget(s, nodeId);
    if (isWallDef) terrains[1] = 'walls';
    var starving = isGhost ? false : ((typeof M.heroSupply === 'function') ? M.heroSupply(s, h) === 0 : false);
    var suppliesAvail = isGhost ? [] : ((typeof M.heroSupplies === 'function') ? M.heroSupplies(s, h).slice() : []);
    var defArmyOverride = null, garrisonOnly = false;
    var autoBase, b, atkEffective, defEffective;
    if (isGhost) {
      atkEffective = Math.max(4, M.armyPower(s, h));
      defEffective = Math.max(30, ghObj.pow || 60);
      b = { atk: atkEffective, def: defEffective, baseAtk: atkEffective, baseDef: defEffective, attrMult: 0, tactic: null, effP: 0, stance: 'onslaught', countered: false };
      autoBase = { win: atkEffective >= defEffective, ratio: atkEffective / defEffective, attritionPct: 0, atk: atkEffective, def: defEffective };
    } else if (isConvoy) {
      atkEffective = Math.max(4, M.armyPower(s, h));
      defEffective = Math.max(10, ciConv.escort || 20);
      b = { atk: atkEffective, def: defEffective, baseAtk: atkEffective, baseDef: defEffective, attrMult: 1, tactic: null, effP: 0, stance: 'onslaught', countered: false };
      var outConv = M.assaultOutcome(atkEffective, defEffective, { rand: function() { return 0.5; }, attritionMult: 1 });
      autoBase = { win: outConv.win, ratio: outConv.ratio, attritionPct: outConv.attritionPct, atk: atkEffective, def: defEffective };
    } else if (isDefense) {
      var vPower = Math.max(12, Math.round(M.facPower(s, facIdx) * 0.85));
      var defBoost = isWallDef ? 1.30 : (hStance === 'camp' ? 1.25 : 1.15);
      var ti = D.TOWNS.indexOf(nodeId);
      var hasGar = (ti >= 0 && s.own.charAt(nodeId) === '1' && typeof M.townGarrisonPower === 'function' && M.townGarrisonPower(s, ti) > 0);
      var hn = s.heroes[h].node, adjH = M.ADJ[hn] || [];
      var fcDef = (typeof M.planForecast === 'function') ? M.planForecast(s, facIdx) : null;
      var defFrom = (fcDef && fcDef.from >= 0) ? fcDef.from : -1;
      var heroPresent = (hn === nodeId || adjH.indexOf(nodeId) >= 0 || (defFrom >= 0 && adjH.indexOf(defFrom) >= 0));
      if (!heroPresent && hasGar) {
        garrisonOnly = true;
        defBoost = isWallDef ? 1.30 : 1.15;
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
      var am = (!garrisonOnly && traits.indexOf('frugal') >= 0) ? 0.90 : 1;
      b = { atk: atkEffective, def: defEffective, baseAtk: atkEffective, baseDef: defEffective, attrMult: am, tactic: null, effP: 0, stance: 'onslaught', countered: false };
      var outDef = M.assaultOutcome(atkEffective, defEffective, { rand: function() { return 0.5; }, attritionMult: am });
      autoBase = { win: outDef.win, ratio: outDef.ratio, attritionPct: outDef.attritionPct, atk: atkEffective, def: defEffective };
    } else {
      autoBase = M.forecast(s, h, nodeId, tactic);
      b = M.battleParams(s, h, nodeId, tactic);
      atkEffective = Math.max(4, Math.round(b.atk * (hStance === 'raid' ? D.C.STANCE_RAID_ATK : 1)));
      defEffective = Math.max(4, b.def);
    }

    if (garrisonOnly) {
      hStance = 'normal';
      traits = [];
      motivated = false;
      starving = false;
      suppliesAvail = [];
    }
    var inDebt = (s && s.deb > 0) ? s.deb : 0;
    var wound = (!garrisonOnly && typeof M.heroWound === 'function') ? M.heroWound(s, h) : null;
    var scar = (!garrisonOnly && typeof M.heroScar === 'function') ? M.heroScar(s, h) : null;
    var spec = (!garrisonOnly && typeof M.heroSpec === 'function') ? M.heroSpec(s, h) : null;
    var heroSk = (!garrisonOnly && s && s.heroes && s.heroes[h]) ? (s.heroes[h].sk || 0) : 0;
    var nem = (!isDefense && !isGhost && !isConvoy && typeof M.nemesisAt === 'function') ? M.nemesisAt(s, nodeId) : null;
    var nemExp = !!(nem && typeof M.nemesisExposed === 'function' && M.nemesisExposed(s, nodeId));
    var po = (!garrisonOnly && typeof M.regimentOath === 'function') ? M.regimentOath(s) : null;
    var relMor = (typeof M.getRelics === 'function' && M.getRelics().moraleBonus) ? M.getRelics().moraleBonus : 0;
    var frostCampMor = (!garrisonOnly && typeof M.activeBiome === 'function' && M.activeBiome(s) === 'frost_march' && hStance === 'camp') ? 20 : 0;
    var docId = (typeof M.activeDoctrine === 'function') ? M.activeDoctrine(s) : null;
    var docMor = docId === 'vow' ? 8 : (docId === 'guile' ? -6 : 0);
    var trSpirit = (!garrisonOnly && h === 2 && typeof M.heroTrust === 'function') ? M.heroTrust(s, 2) : 0;
    var trMor = trSpirit <= -2 ? -8 : 0;
    var brgMor = (!isGhost && s && s.brg && s.brg.id === 'gloom') ? -8 : 0;
    var tradCount = (!isGhost && !garrisonOnly && typeof M.traditionCount === 'function') ? M.traditionCount(s, h) : 0;
    var tradMorale = tradCount * (D.C.TRAD_BATTLE_MORALE || 6);
    var hasHaste = !isGhost && !garrisonOnly && typeof M.hasHaste === 'function' && M.hasHaste(s, h);
    var manaAvail = isGhost ? 0 : (typeof M.mana === 'function' ? M.mana(s) : 0);
    var manaCap = (typeof M.manaMax === 'function') ? M.manaMax(s) : (D.C.MANA_MAX || 4);
    var spellPotency = (!garrisonOnly && typeof M.spellPotency === 'function') ? M.spellPotency(s, h) : 1;
    var hStats = (!garrisonOnly && typeof M.heroStats === 'function') ? M.heroStats(s, h) : { atk: 2, def: 2, spwr: 1, lead: 2, bonusAtk: 0, bonusDef: 0, bonusSpwr: 0, bonusLead: 0 };
    var perks = (!garrisonOnly && typeof M.heroPerks === 'function') ? M.heroPerks(s, h).slice() : [];
    var ultEvo = (!garrisonOnly && typeof M.heroUltEvo === 'function') ? M.heroUltEvo(s, h) : null;
    var fRel = (!garrisonOnly && typeof M.heroFieldRelics === 'function') ? M.heroFieldRelics(s, h) : { slots: [null, null], sets: [], awakened: false };
    var living = (typeof M.getRelics === 'function' && M.getRelics().living) ? Object.assign({}, M.getRelics().living) : {};
    var unlockedSpells = (typeof M.unlockedBattleSpells === 'function') ? M.unlockedBattleSpells(s) : ['stoneskin', 'blind'];
    var resonance = [0, 1, 2, 3].map(function(si) { return !!(typeof M.spellResonance === 'function' && M.spellResonance(s, si)); });
    var hasFRel = function(id) { return fRel.slots[0] === id || fRel.slots[1] === id; };
    if (fRel.awakened && hasFRel('seal')) starving = false;
    var starveAtkMult = (!isGhost && !isConvoy && !isDefense && starving)
      ? ((h === 2 && typeof M.heroTrust === 'function' && M.heroTrust(s, 2) >= 2) ? 0.96 : (D.C.STARVE_P1_MULT || 0.92))
      : 1;
    var extraMor = (wound && wound.id === 'shaken' ? -10 : 0) + (scar === 'fearless' ? 12 : 0) + (h === 2 && spec === 'b' ? 6 * heroSk : 0) +
      relMor + frostCampMor + (focusBreach ? 15 : 0) + docMor + trMor + brgMor + tradMorale +
      Math.min(24, (hStats.bonusLead || 0) * 3) + (perks.indexOf('ldr') >= 0 ? 12 : 0) + (hasFRel('horn') ? 8 : 0) + (fRel.sets.indexOf('bastion') >= 0 ? 12 : 0);
    var morShift = calcMorShift(b, hStance, ug, traits, season, motivated, isDefense, inDebt, starving, extraMor);
    var pRegs = buildPlayerRegiments(s, h, atkEffective, morShift, defArmyOverride, garrisonOnly);
    if (po && po.h === h) {
      pRegs.forEach(function(r) {
        var hasOathTier = r.tier === po.tier || (Array.isArray(r.mergedTiers) && r.mergedTiers.some(function(mt) { return mt.tier === po.tier; }));
        if (hasOathTier) {
          r.oathBroken = po.miss > 0;
          if (po.miss > 0) { r.morale = clamp(r.morale - 20, 20, 100); r.baseMorale = r.morale; }
        }
      });
    }
    var en = isGhost ? buildGhostRegiments(ghObj, defEffective) : buildEnemyRegiments(s, nodeId, defEffective, facIdx, hasRam, siegeEngine);
    if (citadelPrep && citadelPrep.morPen) {
      en.regs.forEach(function(r) { r.morale = clamp(r.morale + citadelPrep.morPen, 25, 100); });
    }
    smartInitialPlacement(pRegs, en.regs, terrains);

    var abBase = (!garrisonOnly && D.HERO_ABILITIES && D.HERO_ABILITIES[D.SPHERES[h]]) || null;
    var evoMeta = (ultEvo && D.HERO_ULT_EVOS && D.HERO_ULT_EVOS[D.SPHERES[h]] && D.HERO_ULT_EVOS[D.SPHERES[h]][ultEvo]) || null;
    var ab = abBase ? (evoMeta ? Object.assign({}, abBase, { evo: ultEvo, evoId: evoMeta.id, icon: evoMeta.icon, name: evoMeta.name, desc: evoMeta.desc }) : abBase) : null;
    var bossAbKey = (!isDefense && !isGhost && !isConvoy) ? (nodeId === D.LAIR ? 'lair' : (D.NODES[nodeId] && D.NODES[nodeId].type === 'bastion' && facIdx >= 0 && D.FACTIONS[facIdx] ? D.FACTIONS[facIdx].id : null)) : null;
    var breachedBoss = !!(s && s.brk === nodeId);
    var bossAb = (bossAbKey && !breachedBoss) ? ENEMY_BOSS_ABILITIES[bossAbKey] : null;
    var bpEarlyReinf = !!(M.borderPactBonus && M.borderPactBonus(s, h, nodeId));
    var nodeScouted = !!(!isDefense && typeof M.isScouted === 'function' && M.isScouted(s, nodeId));
    var distractMirror = !!(!isGhost && !isConvoy && s && (s.mp || 1) >= 2 && facIdx === 1 && s.amb && !s.amb.brk);
    var distractWeaver = !!(!isGhost && !isConvoy && s && (s.mp || 1) >= 2 && facIdx === 1 && ((!isDefense && !nodeScouted) || distractMirror));
    return {
      mode: isGhost ? 'ghost' : (isConvoy ? 'convoy' : (isDefense ? 'defense' : 'assault')),
      isCitadel: !isDefense && !isGhost && !isConvoy && nodeId === D.LAIR,
      citadelPrep: citadelPrep,
      focusBreach: !!focusBreach,
      breachedBoss: breachedBoss,
      bpEarlyReinf: bpEarlyReinf,
      externalGhost: !!(isGhost && opts.externalGhost),
      nodeScouted: nodeScouted,
      distractMirror: distractMirror,
      distractWeaver: distractWeaver,
      gloomReaper: !!(!isGhost && !isConvoy && s && (s.mp || 1) >= 2 && facIdx === 2 && h !== 2 && ((s.stk && s.stk[2]) || 0) < 3),
      slothTurtle: !!(!isGhost && !isConvoy && s && (s.mp || 1) >= 2 && facIdx === 0),
      lastStandOrder: null,
      playerWalls: !!isWallDef,
      garrisonOnly: !!garrisonOnly,
      starving: starving,
      starveAtkMult: starveAtkMult,
      wound: wound,
      scar: scar,
      spec: spec,
      heroSk: heroSk,
      nemesis: nem,
      nemesisExposed: nemExp,
      oathBroken: !!(po && po.h === h && po.miss > 0),
      oathTier: (po && po.h === h && po.miss > 0) ? po.tier : null,
      extraMor: extraMor,
      suppliesAvail: suppliesAvail,
      supplyPick: null,
      reserve: null,
      reserveDeployed: false,
      maneuverLeft: ((h === 0 && typeof M.heroTrust === 'function' && M.heroTrust(s, 0) >= 2) ? 2 : 1) + (perks.indexOf('flk') >= 0 ? 1 : 0),
      spiritAlly: (h === 2 && typeof M.heroTrust === 'function' && M.heroTrust(s, 2) >= 2),
      hero: h,
      node: nodeId,
      faction: facIdx,
      tactic: (isDefense || isConvoy) ? null : (tactic || null),
      offer: (isDefense || isConvoy) ? [] : (Array.isArray(offerList) ? offerList.slice() : []),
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
      tradCount: tradCount,
      tradMorale: tradMorale,
      hasHaste: hasHaste,
      manaAvail: manaAvail,
      manaMax: manaCap,
      council: !!(!isGhost && ((s.dc && s.dc[h] > 0) || living.ringInsight)),
      pendingWing: -1,
      pressUsed: false,
      heroStats: hStats,
      perks: perks,
      ultEvo: ultEvo,
      fieldRelics: fRel.slots.slice(),
      fieldSets: fRel.sets.slice(),
      relicAwakened: !!fRel.awakened,
      livingRelics: living,
      unlockedSpells: unlockedSpells.slice(),
      resonance: resonance,
      spellTarget: -1,
      spellPotency: spellPotency,
      spellUsed: null,
      spellsCast: [],
      spellCost: 0,
      manaGain: 0,
      spellPhase: 0,
      spellFlank: -1,
      spellCastPot: 0,
      shieldWillUsed: false,
      amuletDiscountUsed: false,
      arcaneDiscountUsed: false,
      wallBurnedPhase: 0,
      bossDebuffCleared: false,
      slowFlank: -1,
      slowPhase: 0,
      slowPot: 0,
      bloodlustFlank: -1,
      bloodlustPhase: 0,
      bloodlustPot: 0,
      ultDefPhase: 0,
      ultNoRoutUntil: 0,
      ultTrapLocked: -1,
      ultBribeFlank: -1,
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
      enemyProfile: isConvoy ? ('Конвой: ' + D.FACTIONS[ciConv.f].name) : (isDefense ? ('Авангард: ' + D.FACTIONS[facIdx].name) : en.profileName),
      enemyIntent: isConvoy ? ('Засада на конвой — освободи «' + D.HERO_NAME[D.SPHERES[ciConv.h]] + '»!') : en.intent,
      pRegs: pRegs,
      eRegs: en.regs,
      pStartPower: pRegs.reduce(function(a, r) { return a + r.maxHp; }, 0),
      eStartPower: en.regs.reduce(function(a, r) { return a + r.maxHp; }, 0),
      autoForecast: autoBase,
      battleParams: b,
      phase: 0,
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
      r.morale = clamp(base + bn + shift, r.oathBroken ? 20 : 25, 100);
    });
  }

  function pickSupply(bt, spId) {
    if (!bt || bt.phase !== 0) return false;
    if (!spId) { bt.supplyPick = null; applySupplyMorale(bt); return true; }
    if ((bt.suppliesAvail || []).indexOf(spId) < 0) return false;
    bt.supplyPick = (bt.supplyPick === spId) ? null : spId;
    applySupplyMorale(bt);
    return true;
  }

  function setReserve(bt, regId) {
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

  function clearReserve(bt, flank) {
    if (!bt || bt.phase !== 0 || !bt.reserve) return false;
    var r = bt.reserve;
    r.flank = (flank >= 0 && flank <= 2) ? flank : 1;
    bt.pRegs.push(r);
    bt.reserve = null;
    return true;
  }

  function deployReserve(bt, flank) {
    if (!bt || bt.phase !== 2 || !bt.reserve || bt.maneuverLeft <= 0 || !(flank >= 0 && flank <= 2)) return { ok: false, reason: 'phase' };
    var r = bt.reserve;
    bt.reserve = null;
    r.flank = flank;
    r.freshPhase = 2;
    r.morale = clamp(r.morale + 15, 0, 100);
    bt.pRegs.push(r);
    bt.reserveDeployed = true;
    bt.maneuverLeft = Math.max(0, bt.maneuverLeft - 1);
    var ev = [{ flank: flank, kind: 'reinforce', side: 'p', text: '⚡ Резерв!' }];
    var msg = '⚡ Резерв «' + r.name + '» вышел ' + FLANKS[flank].loc + ' (+15% урона в Фазе 2, +15 духа)!';
    bt.lastEvents = ev;
    bt.log.push(msg);
    return { ok: true, reg: r, flank: flank, events: ev, log: [msg] };
  }

  function maneuverFlank(bt, regId, toFlank) {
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
    bt.maneuverUsed = true;
    bt.maneuverLeft = Math.max(0, bt.maneuverLeft - 1);
    var ev = [{ flank: toFlank, kind: 'flank', side: 'p', text: '↪ Переброска!' }];
    var msg = '↪ Переброска: «' + reg.name + '» перешёл ' + FLANKS[toFlank].loc + (contested ? ' (выход из боя: −5 духа)' : ' (свободный манёвр)') + '!';
    bt.lastEvents = ev;
    bt.log.push(msg);
    return { ok: true, reg: reg, from: fromF, to: toFlank, events: ev, log: [msg] };
  }

  function assignBanner(bt, regId, bannerId) {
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
    if (!bt || bt.phase !== 0 || bt.mode === 'defense' || bt.mode === 'ghost' || bt.mode === 'convoy') return false;
    bt.tactic = tactic || null;
    if (s) {
      var b = M.battleParams(s, bt.hero, bt.node, bt.tactic);
      var autoBase = M.forecast(s, bt.hero, bt.node, bt.tactic);
      var oldFlanks = {};
      bt.pRegs.forEach(function(r) { oldFlanks[r.id] = r.flank; });
      var prevResId = bt.reserve ? bt.reserve.id : null;
      var prevPick = bt.bannerPick ? Object.assign({}, bt.bannerPick) : null;
      var ug = bt.upgrades || { wpn: 0, arm: 0, rng: 0, bnr: 0 };
      var morShift = calcMorShift(b, bt.heroStance, ug, bt.traits || [], bt.season, bt.motivated, false, bt.inDebt || 0, !!bt.starving, bt.extraMor || 0);
      var atkEff = Math.max(4, Math.round(b.atk * (bt.heroStance === 'raid' ? D.C.STANCE_RAID_ATK : 1)));
      var defEff = Math.max(4, b.def);
      var pNew = buildPlayerRegiments(s, bt.hero, atkEff, morShift);
      if (bt.oathBroken && bt.oathTier) {
        pNew.forEach(function(r) {
          var hasOathT = r.tier === bt.oathTier || (Array.isArray(r.mergedTiers) && r.mergedTiers.some(function(mt) { return mt.tier === bt.oathTier; }));
          if (hasOathT) {
            r.oathBroken = true;
            r.morale = clamp(r.morale - 20, 20, 100);
            r.baseMorale = r.morale;
          }
        });
      }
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
    var pIsDef = bt.mode === 'defense';
    return [0, 1, 2].map(function(f) {
      var ps = activeOn(bt.pRegs, f), es = activeOn(bt.eRegs, f), ter = bt.terrains[f];
      var pEff = 0, eEff = 0, good = false, warn = false;
      ps.forEach(function(r) {
        var tm = terrainMod(ter, r.role, pIsDef);
        var cm = 1;
        if (es.length) {
          cm = es.reduce(function(acc, er) { return acc + counterMult(r.role, er.role); }, 0) / es.length;
          if (cm >= 1.2) good = true;
          if (cm <= 0.82) warn = true;
        }
        pEff += r.hp * tm.atk * (pIsDef ? tm.def : 1) * cm * moraleState(r.morale, r.routed).atkMult;
      });
      es.forEach(function(er) {
        var tm = terrainMod(ter, er.role, !pIsDef);
        var cm = 1;
        if (ps.length) cm = ps.reduce(function(acc, r) { return acc + counterMult(er.role, r.role); }, 0) / ps.length;
        eEff += er.hp * tm.atk * (!pIsDef ? tm.def : 1) * cm * moraleState(er.morale, er.routed).atkMult;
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
    var pFieldActive = allActive(bt.pRegs);
    var pFieldRem = pFieldActive.reduce(function(a, r) { return a + r.hp; }, 0);
    var eRem = allActive(bt.eRegs).reduce(function(a, r) { return a + r.hp; }, 0);
    var pFieldScore = pFieldActive.reduce(function(a, r) { return a + r.hp * (0.6 + 0.4 * r.morale / 100); }, 0);
    var eScore = allActive(bt.eRegs).reduce(function(a, r) { return a + r.hp * (0.6 + 0.4 * r.morale / 100); }, 0);
    var mainRegs = allP.filter(function(r) { return !r.isReinforce; });
    var pRemainAll = mainRegs.reduce(function(a, r) { return a + r.hp; }, 0);
    var rawLoss = bt.pStartPower > 0 ? clamp(1 - pRemainAll / bt.pStartPower, 0, 1) : 0.2;
    var pBrokenRegs = mainRegs.filter(function(r) { return r.hp <= 0 || r.routed; }).length;
    var win = !forcedRetreat && (eRem <= 0 || (pFieldRem > 0 && pFieldScore > eScore));

    var attr;
    if (forcedRetreat) {
      attr = clamp(0.12 + rawLoss * 0.14, 0.12, 0.18);
    } else if (win) {
      attr = clamp(rawLoss * 0.78 + pBrokenRegs * 0.04, 0.05, 0.42);
    } else {
      attr = clamp(0.24 + rawLoss * 0.45, 0.24, 0.52);
    }
    // Модификаторы потерь кампании (Вылазка, реликвии, стойка Лагерь, тактика Строй, Полевой обоз, штрафы Натиска/Бесстрашия)
    var b = bt.battleParams || {};
    if (b.attrMult && b.attrMult < 1) attr = clamp(attr * b.attrMult, 0.04, 0.48);
    else if (b.attrMult && b.attrMult > 1 && !forcedRetreat) attr = clamp(attr * b.attrMult, 0.04, 0.55);
    if (bt.heroStance === 'camp') attr = clamp(attr * D.C.STANCE_CAMP_ATTR, 0.04, 0.45);
    if (bt.supplyPick === 'train') attr = clamp(attr * 0.80, 0.04, 0.45);
    attr = Math.round(attr * 1000) / 1000;

    // 3.8 Хардкор: адресные потери по тирам полков (подставленный и разбитый полк несёт реальную гибель!)
    var tierMax = {}, tierRem = {}, tierWiped = {}, tierRouted = {};
    mainRegs.forEach(function(r) {
      if (Array.isArray(r.mergedTiers) && r.mergedTiers.length) {
        var mSum = r.mergedTiers.reduce(function(a, mt) { return a + (mt.rawPower || 1); }, 0) || 1;
        r.mergedTiers.forEach(function(mt) {
          var share = (mt.rawPower || 1) / mSum;
          tierMax[mt.tier] = (tierMax[mt.tier] || 0) + r.maxHp * share;
          tierRem[mt.tier] = (tierRem[mt.tier] || 0) + r.hp * share;
          if (r.routed) tierRouted[mt.tier] = true;
        });
        return;
      }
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
      lastStand: bt.lastStandOrder || null,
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
      spellUsed: bt.spellUsed || null,
      spellsCast: (bt.spellsCast || []).slice(),
      spellCost: bt.spellCost || 0,
      manaGain: bt.manaGain || 0,
      shieldWillUsed: !!bt.shieldWillUsed,
      tradCount: bt.tradCount || 0,
      hasHaste: !!bt.hasHaste,
      usedSupply: bt.supplyPick || null,
      reserveDeployed: !!bt.reserveDeployed,
      maneuverUsed: !!bt.maneuverUsed || bt.maneuverLeft === 0,
      playerWalls: !!bt.playerWalls,
      ratio: bt.eStartPower > 0 ? Math.round((bt.pStartPower / bt.eStartPower) * 100) / 100 : Infinity
    };
    return bt.outcome;
  }

  function btHasPerk(bt, id) { return !!(bt && Array.isArray(bt.perks) && bt.perks.indexOf(id) >= 0); }
  function btHasRelic(bt, id) { return !!(bt && Array.isArray(bt.fieldRelics) && (bt.fieldRelics[0] === id || bt.fieldRelics[1] === id)); }
  function btHasAwake(bt, id) { return !!(bt && bt.relicAwakened && btHasRelic(bt, id)); }
  function btHasSet(bt, id) { return !!(bt && Array.isArray(bt.fieldSets) && bt.fieldSets.indexOf(id) >= 0); }
  function btHasLiving(bt, id) { return !!(bt && bt.livingRelics && bt.livingRelics[id]); }

  function setSpellTarget(bt, flank) {
    if (!bt || bt.mode === 'ghost') return false;
    var f = Number(flank);
    if (f !== -1 && f !== 0 && f !== 1 && f !== 2) return false;
    bt.spellTarget = f;
    return true;
  }

  function spellPotencyFor(bt, spellId) {
    var p = bt.spellPotency || 1;
    var sp = D.SPELLS && D.SPELLS[spellId];
    if (sp) {
      if ((spellId === 'firewall' || spellId === 'chain') && btHasRelic(bt, 'orb')) p += 0.20;
      if (spellId === 'resurrect' && btHasRelic(bt, 'seal')) p += 0.20;
      var si = sp.school ? D.SPHERES.indexOf(sp.school) : -1;
      if (si >= 0 && Array.isArray(bt.resonance) && bt.resonance[si]) p += 0.25;
      if (sp.cost === 1 && btHasLiving(bt, 'amuletFocus') && !bt.amuletDiscountUsed) p += 0.15;
    }
    return Math.round(p * 100) / 100;
  }

  function effectiveSpellCost(bt, spellId) {
    var sp = D.SPELLS && D.SPELLS[spellId];
    if (!sp) return 99;
    var cost = sp.cost || 1;
    if (cost >= 2) {
      var heroSchool = D.SPHERES[bt.hero];
      var arcHero = btHasPerk(bt, 'arc') && sp.school === heroSchool && !bt.arcaneDiscountUsed;
      var arcSet = btHasSet(bt, 'arcane') && !bt.arcaneDiscountUsed;
      var amu = btHasLiving(bt, 'amuletFocus') && !bt.amuletDiscountUsed;
      if (arcHero || arcSet || amu) cost = Math.max(1, cost - 1);
    }
    return cost;
  }

  function resolveSpellFlank(bt, spellId, targetFlank) {
    var f = (typeof targetFlank === 'number' && targetFlank >= 0 && targetFlank <= 2) ? targetFlank
      : ((typeof bt.spellTarget === 'number' && bt.spellTarget >= 0 && bt.spellTarget <= 2) ? bt.spellTarget : -1);
    if (f >= 0) return f;
    var sp = D.SPELLS && D.SPELLS[spellId];
    if (sp && sp.target === 'ally') {
      if (spellId === 'resurrect') {
        var bestLost = -1, rF = 1;
        for (var rf = 0; rf < 3; rf++) {
          var lostSum = bt.pRegs.filter(function(r) { return r.flank === rf; }).reduce(function(a, r) { return a + (r.maxHp - r.hp) + (r.routed ? 25 : 0); }, 0);
          if (lostSum > bestLost) { bestLost = lostSum; rF = rf; }
        }
        return rF;
      }
      if (spellId === 'bloodlust') {
        var topP = -1, pF = 1;
        for (var pf = 0; pf < 3; pf++) {
          var ps = activeOn(bt.pRegs, pf).reduce(function(a, r) { return a + r.hp; }, 0);
          if (ps > topP) { topP = ps; pF = pf; }
        }
        return pF;
      }
      if (spellId === 'dispel') {
        var bestRoutHp = -1, dF = -1;
        for (var dfi0 = 0; dfi0 < 3; dfi0++) {
          var rHp = bt.pRegs.filter(function(r) { return r.flank === dfi0 && r.hp > 0 && r.routed; }).reduce(function(a, r) { return a + r.hp; }, 0);
          if (rHp > bestRoutHp && rHp > 0) { bestRoutHp = rHp; dF = dfi0; }
        }
        if (dF >= 0) return dF;
      }
      var assess = flankAssess(bt), worstRatio = Infinity, bestF = -1;
      for (var sf = 0; sf < 3; sf++) {
        if (!activeOn(bt.pRegs, sf).length) continue;
        var r0 = assess[sf].pPower / Math.max(1, assess[sf].ePower);
        if (r0 < worstRatio) { worstRatio = r0; bestF = sf; }
      }
      return bestF >= 0 ? bestF : 1;
    }
    var topHp = -1, topF = 1;
    for (var bf = 0; bf < 3; bf++) {
      var hpSum = activeOn(bt.eRegs, bf).reduce(function(a, r) { return a + r.hp; }, 0);
      if (hpSum > topHp) { topHp = hpSum; topF = bf; }
    }
    return topF;
  }

  function previewSpell(bt, spellId, targetFlank) {
    var sp = D.SPELLS && D.SPELLS[spellId];
    if (!bt || !sp || sp.scope !== 'battle') return '';
    var fl = resolveSpellFlank(bt, spellId, targetFlank), fn = FLANKS[fl].short, pot = spellPotencyFor(bt, spellId);
    if (spellId === 'bloodlust') return fn + ': +' + Math.round(35 * pot) + '% атаки, +' + Math.round(8 * pot) + ' духа';
    if (spellId === 'firewall') return fn + ': ~' + Math.round(18 * pot) + ' урона + срыв Стен';
    if (spellId === 'slow') return fn + ': −' + Math.round(Math.min(40, 25 * pot)) + '% атаки, без обхода';
    if (spellId === 'chain') {
      var mainD = Math.round(22 * pot), ricPct = btHasAwake(bt, 'orb') ? 0.75 : 0.50;
      return fn + ': ~' + mainD + ' + ' + Math.round(mainD * ricPct) + ' рикошет';
    }
    if (spellId === 'stoneskin') return fn + ': +' + Math.round(35 * pot) + '% защиты, +' + Math.round(12 * pot) + ' духа';
    if (spellId === 'resurrect') return fn + ': +' + Math.round(Math.min(55, 25 * pot)) + '% макс. силы в строй';
    if (spellId === 'dispel') return fn + ': снятие дебаффа, +' + Math.round(18 * pot) + ' духа';
    if (spellId === 'blind') return fn + ': −' + Math.round(Math.min(55, 40 * pot)) + '% атаки, −' + Math.round(12 * pot) + ' духа';
    return sp.desc;
  }

  function useAbility(bt, targetFlank) {
    if (!bt || bt.phase < 1 || bt.phase > 3) return { ok: false, reason: 'phase' };
    if (bt.abilityUsed || !bt.ability) return { ok: false, reason: 'used' };
    var ab = bt.ability, evo = bt.ultEvo || null, events = [], abLog = [];
    var pot = 1 + Math.max(0, ((bt.heroStats && bt.heroStats.spwr) || 1) - ((bt.heroStats && bt.heroStats.base && bt.heroStats.base.spwr) || 1)) * 0.06 +
      (btHasPerk(bt, 'arc') ? 0.25 : 0) + (btHasRelic(bt, 'scep') ? 0.15 : 0);
    var pickF = (typeof targetFlank === 'number' && targetFlank >= 0 && targetFlank <= 2) ? targetFlank
      : ((typeof bt.spellTarget === 'number' && bt.spellTarget >= 0 && bt.spellTarget <= 2) ? bt.spellTarget : -1);
    bt.abilityUsed = true;
    if (ab.id === 'smash') {
      var fTgt = pickF >= 0 && activeOn(bt.eRegs, pickF).length ? pickF : 1;
      var targets = activeOn(bt.eRegs, fTgt);
      if (!targets.length) {
        for (var f = 0; f < 3; f++) { var l = activeOn(bt.eRegs, f); if (l.length) { targets = l; fTgt = f; break; } }
      }
      var hitPct = evo === 'a' ? 0.28 : (evo === 'b' ? 0.16 : 0.22);
      var morDmg = Math.round((evo === 'a' ? 22 : 18) * pot);
      targets.forEach(function(r) {
        var dmg = Math.max(3, Math.round(r.hp * Math.min(0.45, hitPct * pot)));
        r.hp = Math.max(0, r.hp - dmg);
        events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: dmg, text: ab.icon + ' −' + dmg });
        if (r.hp > 0) applyMoraleHit(r, morDmg, false, events, abLog);
      });
      if (evo === 'a') {
        bt.wallBurnedPhase = bt.phase;
        abLog.unshift('🔨 Таран ' + FLANKS[fTgt].loc + ': пролом и срыв бонуса Стен!');
      } else if (evo === 'b') {
        bt.ultDefPhase = bt.phase;
        bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 15, 0, 100); });
        abLog.unshift('📯 Клич авангарда: удар ' + FLANKS[fTgt].loc + ', +15 духа и +20% защиты своим!');
      } else {
        abLog.unshift('💥 ' + ab.name + ': сокрушительный удар ' + FLANKS[fTgt].loc + '!');
      }
    } else if (ab.id === 'trap') {
      var bestF = pickF >= 0 && activeOn(bt.eRegs, pickF).length ? pickF : 1, bestHp = -1;
      if (pickF < 0 || !activeOn(bt.eRegs, pickF).length) {
        for (var tf = 0; tf < 3; tf++) {
          var sum = activeOn(bt.eRegs, tf).reduce(function(a, r) { return a + r.hp; }, 0);
          if (sum > bestHp) { bestHp = sum; bestF = tf; }
        }
      }
      bt.trappedFlank = bestF;
      if (evo === 'a') {
        bt.ultTrapLocked = bestF;
        events.push({ flank: bestF, kind: 'ability', side: 'p', text: '🕸 Сеть −30%' });
        abLog.push('🕸 Сеть тактика ' + FLANKS[bestF].loc + ': −30% урона, без рельефа и обхода!');
      } else if (evo === 'b') {
        activeOn(bt.eRegs, bestF).forEach(function(r) {
          var dmg2 = Math.max(2, Math.round(r.hp * Math.min(0.28, 0.14 * pot)));
          r.hp = Math.max(0, r.hp - dmg2);
          events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: dmg2, text: '⚡ −' + dmg2 });
        });
        var gainedMana = false;
        if (bt.mode !== 'ghost') {
          var capM = bt.manaMax || (D.C.MANA_MAX || 4);
          if ((bt.manaAvail || 0) < capM) {
            bt.manaAvail = Math.min(capM, (bt.manaAvail || 0) + 1);
            bt.manaGain = (bt.manaGain || 0) + 1;
            gainedMana = true;
          }
        }
        abLog.push('⚡ Контрудар ума ' + FLANKS[bestF].loc + ': −20% урона, тактический удар' + (gainedMana ? ' и +1✨ Маны!' : '!'));
      } else {
        events.push({ flank: bestF, kind: 'ability', side: 'p', text: '🧠 Ловушка!' });
        abLog.push('🧠 ' + ab.name + ': враг ' + FLANKS[bestF].loc + ' попал в ловушку (−20% урона, без рельефа)!');
      }
    } else if (ab.id === 'vow') {
      var routed = bt.pRegs.filter(function(r) { return r.routed && r.hp > 0; }).sort(function(a, b) { return b.hp - a.hp; });
      if (evo === 'b') {
        bt.ultNoRoutUntil = bt.phase + 1;
        bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 25, 0, 100); });
        events.push({ flank: 1, kind: 'ability', side: 'p', text: '🛡 +25 духа!' });
        abLog.push('🛡 Неприступный обет: +25 духа и иммунитет к бегству на 2 фазы!');
      } else if (routed.length) {
        var rev = routed[0];
        rev.routed = false; rev.morale = evo === 'a' ? 55 : 45;
        bt.pRegs.forEach(function(r) { if (r !== rev && r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 10, 0, 100); });
        events.push({ flank: rev.flank, kind: 'ability', side: 'p', text: ab.icon + ' В строй!' });
        abLog.push(ab.icon + ' ' + ab.name + ': полк «' + rev.name + '» вернулся в строй (+' + rev.morale + ' духа)!');
      } else {
        bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + 20, 0, 100); });
        events.push({ flank: 1, kind: 'ability', side: 'p', text: ab.icon + ' +20 духа!' });
        abLog.push(ab.icon + ' ' + ab.name + ': вся армия обрела стойкость (+20 духа)!');
      }
      if (evo === 'a') {
        var hurt = bt.pRegs.filter(function(r) { return r.hp < r.maxHp; }).sort(function(a, b) { return (b.maxHp - b.hp) - (a.maxHp - a.hp); })[0];
        if (hurt) {
          var wasDown = hurt.hp <= 0 || hurt.routed;
          var healA = Math.max(2, Math.round((hurt.maxHp - hurt.hp) * Math.min(0.40, 0.20 * pot)));
          hurt.hp = Math.min(hurt.maxHp, hurt.hp + healA);
          if (wasDown) { hurt.routed = false; hurt.morale = Math.max(hurt.morale, 50); }
          events.push({ flank: hurt.flank, kind: 'ability', side: 'p', text: '✨ +' + healA });
          abLog.push('✨ Знамя Возрождения вернуло +' + healA + ' силы полку «' + hurt.name + '»!');
        }
      }
    } else if (ab.id === 'dread') {
      var weakF = pickF >= 0 && activeOn(bt.eRegs, pickF).length ? pickF : -1, lowMor = Infinity;
      if (weakF < 0) {
        for (var df = 0; df < 3; df++) {
          var act = activeOn(bt.eRegs, df);
          if (!act.length) continue;
          var avg = act.reduce(function(a, r) { return a + r.morale; }, 0) / act.length;
          if (avg < lowMor) { lowMor = avg; weakF = df; }
        }
      }
      if (weakF >= 0) {
        var dHit = Math.round((evo === 'a' ? 38 : (evo === 'b' ? 22 : 28)) * pot);
        var routedAny = false;
        activeOn(bt.eRegs, weakF).forEach(function(r) {
          events.push({ flank: r.flank, kind: 'ability', side: 'p', text: ab.icon + ' −' + dHit + ' духа' });
          if (applyMoraleHit(r, dHit, false, events, abLog)) routedAny = true;
        });
        if (evo === 'a' && routedAny) {
          adjacentFlanks(weakF).forEach(function(af) {
            activeOn(bt.eRegs, af).forEach(function(r) { applyMoraleHit(r, 14, false, events, abLog); });
          });
          abLog.unshift('🎭 Разлом строя ' + FLANKS[weakF].loc + ': паника перекинулась на соседний фланг!');
        } else if (evo === 'b') {
          bt.ultBribeFlank = weakF;
          abLog.unshift('🗡 Подкуп гарнизона ' + FLANKS[weakF].loc + ': −' + dHit + ' духа и −18% защиты врага!');
        } else {
          abLog.unshift('🎭 ' + ab.name + ': паника ' + FLANKS[weakF].loc + ' врага (−' + dHit + ' духа)!');
        }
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

  function castBattleSpell(bt, spellId, targetFlank) {
    if (!bt || bt.mode === 'ghost' || bt.phase < 1 || bt.phase > 3) return { ok: false, reason: 'phase' };
    if (bt.spellPhase === bt.phase) return { ok: false, reason: 'used' };
    var sp = D.SPELLS && D.SPELLS[spellId];
    if (!sp || sp.scope !== 'battle') return { ok: false, reason: 'spell' };
    if (Array.isArray(bt.unlockedSpells) && bt.unlockedSpells.indexOf(spellId) < 0) return { ok: false, reason: 'locked' };
    var cost = effectiveSpellCost(bt, spellId);
    if ((bt.manaAvail || 0) < cost) return { ok: false, reason: 'mana' };
    var flank = resolveSpellFlank(bt, spellId, targetFlank);
    var pot = spellPotencyFor(bt, spellId);
    if (sp.cost >= 2 && cost < sp.cost) {
      var heroSchool = D.SPHERES[bt.hero];
      if ((btHasPerk(bt, 'arc') && sp.school === heroSchool || btHasSet(bt, 'arcane')) && !bt.arcaneDiscountUsed) bt.arcaneDiscountUsed = true;
      else if (btHasLiving(bt, 'amuletFocus') && !bt.amuletDiscountUsed) bt.amuletDiscountUsed = true;
    } else if (sp.cost === 1 && btHasLiving(bt, 'amuletFocus') && !bt.amuletDiscountUsed) {
      bt.amuletDiscountUsed = true;
    }
    bt.manaAvail -= cost;
    bt.spellUsed = spellId;
    bt.spellCost = (bt.spellCost || 0) + cost;
    bt.spellPhase = bt.phase;
    bt.spellFlank = flank;
    bt.spellCastPot = pot;
    if (!Array.isArray(bt.spellsCast)) bt.spellsCast = [];
    bt.spellsCast.push({ id: spellId, flank: flank, phase: bt.phase, cost: cost });
    var events = [], spLog = [];
    if (spellId === 'bloodlust') {
      bt.bloodlustFlank = flank; bt.bloodlustPhase = bt.phase; bt.bloodlustPot = pot;
      var blMor = Math.round(8 * pot);
      activeOn(bt.pRegs, flank).forEach(function(r) { r.morale = clamp(r.morale + blMor, 0, 100); });
      events.push({ flank: flank, kind: 'ability', side: 'p', text: '🔥 Ярость +' + Math.round(35 * pot) + '%' });
      spLog.push('🔥 Жажда крови ' + FLANKS[flank].loc + ': +' + Math.round(35 * pot) + '% атаки и +' + blMor + ' духа на фазу!');
    } else if (spellId === 'firewall') {
      bt.wallBurnedPhase = bt.phase;
      var fwTgts = activeOn(bt.eRegs, flank);
      var fwTot = Math.max(6, Math.round(18 * pot));
      if (fwTgts.length) {
        var fwEach = Math.max(3, Math.round(fwTot / fwTgts.length));
        fwTgts.forEach(function(r) {
          r.hp = Math.max(0, r.hp - fwEach);
          events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: fwEach, text: '☄ −' + fwEach });
          if (r.hp > 0) applyMoraleHit(r, 8, false, events, spLog);
        });
      }
      spLog.unshift('☄ Огненный вал ' + FLANKS[flank].loc + ': −' + fwTot + ' силы врагу и срыв бонуса Стен!');
    } else if (spellId === 'slow') {
      bt.slowFlank = flank; bt.slowPhase = bt.phase; bt.slowPot = pot;
      events.push({ flank: flank, kind: 'ability', side: 'p', text: '🧊 Замедлен' });
      spLog.push('🧊 Замедление ' + FLANKS[flank].loc + ': −' + Math.round(Math.min(40, 25 * pot)) + '% атаки, без рельефа и обхода!');
    } else if (spellId === 'chain') {
      var chTgts = activeOn(bt.eRegs, flank), chMain = Math.max(8, Math.round(22 * pot));
      if (chTgts.length) {
        var chEach = Math.max(4, Math.round(chMain / chTgts.length));
        chTgts.forEach(function(r) {
          r.hp = Math.max(0, r.hp - chEach);
          events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: chEach, text: '⚡ −' + chEach });
          if (r.hp > 0) applyMoraleHit(r, 10, false, events, spLog);
        });
      }
      var ricPct = btHasAwake(bt, 'orb') ? 0.75 : 0.50;
      var adjList = adjacentFlanks(flank), ricHit = 0;
      for (var ai = 0; ai < adjList.length; ai++) {
        var aTgts = activeOn(bt.eRegs, adjList[ai]);
        if (!aTgts.length) continue;
        var ricD = Math.max(3, Math.round(chMain * ricPct / aTgts.length));
        aTgts.forEach(function(r) {
          r.hp = Math.max(0, r.hp - ricD);
          events.push({ flank: r.flank, kind: 'ability', side: 'p', dmg: ricD, text: '⚡ −' + ricD });
        });
        ricHit = Math.round(chMain * ricPct);
        break;
      }
      spLog.unshift('⚡ Цепная молния ' + FLANKS[flank].loc + ': −' + chMain + (ricHit ? (' и рикошет −' + ricHit) : '') + ' силы врагу!');
    } else if (spellId === 'stoneskin') {
      var morGain = Math.round(12 * pot);
      activeOn(bt.pRegs, flank).forEach(function(r) { r.morale = clamp(r.morale + morGain, 0, 100); });
      events.push({ flank: flank, kind: 'ability', side: 'p', text: '🪨 Камень +' + Math.round(35 * pot) + '%' });
      spLog.push('🪨 Каменная кожа ' + FLANKS[flank].loc + ': +' + Math.round(35 * pot) + '% защиты и +' + morGain + ' духа на фазу!');
    } else if (spellId === 'resurrect') {
      var cand = bt.pRegs.filter(function(r) { return r.flank === flank && (r.hp < r.maxHp || r.routed); });
      if (!cand.length) cand = bt.pRegs.filter(function(r) { return r.hp < r.maxHp || r.routed; });
      cand.sort(function(a, b) { return (b.maxHp - b.hp) - (a.maxHp - a.hp); });
      var tgtR = cand[0] || activeOn(bt.pRegs, flank)[0] || bt.pRegs[0];
      if (tgtR) {
        var healR = Math.max(4, Math.round(tgtR.maxHp * Math.min(0.55, 0.25 * pot)));
        var wasDead = tgtR.hp <= 0 || tgtR.routed;
        tgtR.hp = Math.min(tgtR.maxHp, tgtR.hp + healR);
        tgtR.routed = false;
        tgtR.morale = clamp(Math.max(tgtR.morale + 15, 55), 0, 100);
        events.push({ flank: tgtR.flank, kind: 'ability', side: 'p', text: '✨ +' + healR });
        spLog.push('✨ Воскрешение: полк «' + tgtR.name + '» ' + (wasDead ? 'вернулся в строй' : 'восстановлен') + ' (+' + healR + ' силы)!');
      }
    } else if (spellId === 'dispel') {
      bt.bossDebuffCleared = true;
      var dMor = Math.round(18 * pot);
      bt.pRegs.filter(function(r) { return r.flank === flank && r.hp > 0; }).forEach(function(r) {
        var wasRouted = !!r.routed;
        if (wasRouted) r.routed = false;
        r.morale = clamp(wasRouted ? Math.max(r.morale + dMor, 40) : (r.morale + dMor), 0, 100);
      });
      events.push({ flank: flank, kind: 'ability', side: 'p', text: '🔔 +' + dMor + ' духа' });
      spLog.push('🔔 Рассеивание ' + FLANKS[flank].loc + ': проклятия сняты, +' + dMor + ' духа!');
    } else if (spellId === 'blind') {
      var morDrop = Math.round(12 * pot);
      activeOn(bt.eRegs, flank).forEach(function(r) {
        events.push({ flank: flank, kind: 'ability', side: 'p', text: '🌫 Ослеплён' });
        applyMoraleHit(r, morDrop, false, events, spLog);
      });
      spLog.unshift('🌫 Ослепление ' + FLANKS[flank].loc + ': враг теряет ' + Math.round(Math.min(55, 40 * pot)) + '% атаки и −' + morDrop + ' духа!');
    }
    bt.lastEvents = events;
    bt.log = bt.log.concat(spLog);
    if (allActive(bt.eRegs).length === 0) {
      finalizeBattle(bt, false);
      return { ok: true, done: true, spell: sp, flank: flank, cost: cost, events: events, log: spLog, outcome: bt.outcome };
    }
    return { ok: true, done: false, spell: sp, flank: flank, cost: cost, events: events, log: spLog };
  }

  function lastStandAvailable(bt) {
    if (!bt || bt.phase !== 3 || bt.mode !== 'assault') return false;
    var mainP = bt.pRegs.filter(function(r) { return !r.isReinforce; });
    var broken = mainP.filter(function(r) { return r.hp <= 0 || r.routed; }).length;
    return balancePct(bt) < 35 || broken >= 2;
  }

  // Приказы моделируются тем же шагом, которым разыгрывается фаза. Копия
  // содержит и подкрепления, и потраченные заклинания, но не состояние карты.
  function canPress(bt, wing) {
    return !!(bt && bt.council && bt.mode !== 'ghost' && !bt.pressUsed &&
      bt.phase >= 1 && bt.phase <= 3 && Number.isInteger(wing) && wing >= 0 &&
      wing <= 2 && activeOn(bt.pRegs, wing).length);
  }
  function planWing(bt, wing) {
    if (!bt || !bt.council || bt.pressUsed || bt.mode === 'ghost' || bt.phase < 1 || bt.phase > 3) return false;
    if (wing !== -1 && !canPress(bt, wing)) return false;
    bt.pendingWing = wing;
    return true;
  }
  function volleyTarget(bt) {
    var best = -1, target = 1;
    FLANKS.forEach(function(fl) {
      var hp = activeOn(bt.eRegs, fl.id).reduce(function(a, r) { return a + r.hp; }, 0);
      if (hp > best) { best = hp; target = fl.id; }
    });
    return target;
  }
  function previewOrder(bt, orderId, withoutPress) {
    if (!bt || !bt.council || bt.mode === 'ghost' || bt.phase < 1 || bt.phase > 3) return null;
    var copy = JSON.parse(JSON.stringify(bt));
    if (withoutPress) copy.pendingWing = -1;
    var step = stepPhase(copy, orderId, volleyTarget(copy));
    if (!step.ok) return null;
    function losses(before, after) {
      function damage(rs) { return rs.reduce(function(sum, r) { return sum + r.maxHp - r.hp; }, 0); }
      function broken(rs) { return rs.filter(function(r) { return !r.hp || r.routed; }).length; }
      return { hp: damage(after) - damage(before), broken: broken(after) - broken(before) };
    }
    return { player: losses(bt.pRegs, copy.pRegs), enemy: losses(bt.eRegs, copy.eRegs),
      outcome: step.done ? step.outcome : null };
  }

  // Сопоставление ровно одной фазы. Нельзя приписывать прорыву все
  // последующие потери или победу, если бой ещё не закончился.
  function pressImpact(bt, orderId) {
    if (!bt || !canPress(bt, bt.pendingWing) || orderId === 'retreat' || orderId === 'ls_banner') return null;
    var normal = previewOrder(bt, orderId, true), chosen = previewOrder(bt, orderId);
    if (!normal || !chosen) return null;
    return { phase: bt.phase, wing: bt.pendingWing, player: chosen.player.hp - normal.player.hp,
      enemy: chosen.enemy.hp - normal.enemy.hp };
  }

  function stepPhase(bt, orderId, targetFlank) {
    if (!bt || bt.phase < 1 || bt.phase > 3) return { ok: false, reason: 'phase' };
    var ph = bt.phase;
    var isLs = (ph === 3 && lastStandAvailable(bt) && (orderId === 'ls_shields' || orderId === 'ls_breach' || orderId === 'ls_banner'));
    var valid = isLs || (ORDERS[ph] || []).some(function(o) { return o.id === orderId; });
    if (!valid) return { ok: false, reason: 'order' };
    if (orderId === 'rally' && bt.rallyUsed) return { ok: false, reason: 'used' };

    var events = [], phLog = [];
    if (ph === 3 && (orderId === 'retreat' || orderId === 'ls_banner')) {
      if (orderId === 'ls_banner') {
        bt.lastStandOrder = 'ls_banner';
        phLog.push('🔥 Последний приказ: знамя сожжено — обоз спасён, Немезида не возвысится!');
        bt.lastEvents = [{ flank: 1, kind: 'retreat', side: 'p', text: '🔥 Сжечь знамя' }];
      } else {
        phLog.push('🏳 Герой дал сигнал к организованному отходу — строй сохранён.');
        bt.lastEvents = [{ flank: 1, kind: 'retreat', side: 'p', text: '🏳 Отход строем' }];
      }
      bt.log = bt.log.concat(phLog);
      finalizeBattle(bt, true);
      return { ok: true, done: true, events: bt.lastEvents, log: phLog, outcome: bt.outcome };
    }
    if (isLs) bt.lastStandOrder = orderId;
    var wing = canPress(bt, bt.pendingWing) ? bt.pendingWing : -1;
    bt.pendingWing = -1;
    if (wing >= 0) {
      bt.pressUsed = true;
      targetFlank = wing;
      var pressPct = btHasLiving(bt, 'swordDiscipline') ? 45 : 35;
      var pressPen = btHasAwake(bt, 'std') ? 'без потери защиты других флангов.' : 'остальные направления теряют 15% защиты.';
      events.push({ flank: wing, kind: 'press', side: 'p', text: 'Натиск' });
      phLog.push('Натиск ' + FLANKS[wing].loc + ' · атака +' + pressPct + '%, ' + pressPen);
    }

    // 0. Т8 + 3.16 Боевое братство: Прибытие союзного подкрепления в Фазе 2 (или Фазе 1 при Боевом братстве!)
    if ((bt.bpEarlyReinf ? ph === 1 : ph === 2) && bt.reinforce && !bt.reinforce.arrived) {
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
    var pNoRout = ((bt.supplyPick === 'aegis' || bt.spiritAlly) && ph <= 2) || (bt.ultNoRoutUntil >= ph);
    var eCounterWeak = (bt.supplyPick === 'counter' && ph === 2) ? 0.85 : 1;
    var chalHalf = btHasAwake(bt, 'chal') ? 0.5 : 1;
    if (ph === 2 && bt.gloomReaper && allActive(bt.eRegs).length > 0) {
      bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, 6, false, events, phLog, pNoRout); });
      events.push({ flank: 1, kind: 'boss', side: 'e', text: '💀 Жнец −6' });
      phLog.push('💀 Жнец уныния (Карта 2+): −6 духа полкам (контр: Подвижник или серия Духа ≥ 3 дн.)!');
    }
    if (ph === 2 && bt.bossAbility && !bt.bossAbilityUsed && allActive(bt.eRegs).length > 0) {
      bt.bossAbilityUsed = true;
      var bab = bt.bossAbility;
      if (bt.supplyPick === 'counter' || bt.bossDebuffCleared) {
        events.push({ flank: 1, kind: 'ability', side: 'p', text: bt.bossDebuffCleared ? '🔔 Рассеяно!' : '📘 Срыв приказа!' });
        phLog.push(bt.bossDebuffCleared ? '🔔 Рассеивание нейтрализовало способность врага «' + bab.name + '»!' : '📘 Свиток контрразведки сорвал способность врага «' + bab.name + '» и ослабил его приказ (−15%)!');
      } else {
        if (bab.id === 'sloth') {
          bossPAtkPen = chalHalf < 1 ? 0.92 : 0.85;
          bt.eRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + Math.round(15 * chalHalf), 0, 100); });
          events.push({ flank: 1, kind: 'boss', side: 'e', text: '⛓ Оцепенение!' });
        } else if (bab.id === 'distract') {
          var topPf = 1, topHp = -1;
          for (var dfi = 0; dfi < 3; dfi++) {
            var sh = activeOn(bt.pRegs, dfi).reduce(function(a, r) { return a + r.hp; }, 0);
            if (sh > topHp) { topHp = sh; topPf = dfi; }
          }
          activeOn(bt.pRegs, topPf).forEach(function(r) { applyMoraleHit(r, Math.round(18 * chalHalf), false, events, phLog, pNoRout); });
          events.push({ flank: topPf, kind: 'boss', side: 'e', text: '🌫 Смута −' + Math.round(18 * chalHalf) });
        } else if (bab.id === 'gloom') {
          bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, Math.round(16 * chalHalf), false, events, phLog, pNoRout); });
          events.push({ flank: 1, kind: 'boss', side: 'e', text: '💀 Гнёт −' + Math.round(16 * chalHalf) });
        } else if (bab.id === 'estrange') {
          bossPFlankDef[0] = chalHalf < 1 ? 0.92 : 0.85; bossPFlankDef[2] = chalHalf < 1 ? 0.92 : 0.85;
          [0, 2].forEach(function(ef) { activeOn(bt.pRegs, ef).forEach(function(r) { applyMoraleHit(r, Math.round(12 * chalHalf), false, events, phLog, pNoRout); }); });
          events.push({ flank: 0, kind: 'boss', side: 'e', text: '🗡 Разлад!' });
        } else if (bab.id === 'lair') {
          bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) applyMoraleHit(r, Math.round(18 * chalHalf), false, events, phLog, pNoRout); });
          activeOn(bt.pRegs, 1).forEach(function(r) {
            var bd = Math.max(2, Math.round(r.hp * 0.12 * chalHalf));
            if (r.hp - bd <= 0 && btHasLiving(bt, 'shieldWill') && !bt.shieldWillUsed) {
              bt.shieldWillUsed = true;
              r.hp = Math.min(r.hp, Math.max(1, Math.round(r.maxHp * 0.15)));
              r.morale = clamp(r.morale + 20, 0, 100);
              events.push({ flank: r.flank, kind: 'ability', side: 'p', text: '🛡 Щит Воли!' });
              phLog.push('🛡 Щит Воли спас полк «' + r.name + '» от Воли Бездны (+20 духа)!');
              return;
            }
            r.hp = Math.max(0, r.hp - bd);
          });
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
        if (bt.slothTurtle) return ENEMY_ORDERS.e_phalanx;
        if (bt.distractWeaver) return ENEMY_ORDERS.e_flank;
        if ((pF[0] === 0 && eF[0] > 0) || (pF[2] === 0 && eF[2] > 0) || (eF[0] + eF[2] > (pF[0] + pF[2]) * 1.25)) return ENEMY_ORDERS.e_flank;
        if (eAct.some(function(r) { return r.role === 'arch'; })) return ENEMY_ORDERS.e_volley;
        if (bt.stance === 'onslaught' || eAct.some(function(r) { return r.role === 'cav'; })) return ENEMY_ORDERS.e_charge;
        return ENEMY_ORDERS.e_phalanx;
      }
      if (ph === 2) {
        var avgM = eAct.length ? (eAct.reduce(function(a, r) { return a + r.morale; }, 0) / eAct.length) : 100;
        if (!bt.enemyRallyUsed && avgM < 58) { bt.enemyRallyUsed = true; return ENEMY_ORDERS.e_rally; }
        if (bt.slothTurtle) return ENEMY_ORDERS.e_brace;
        if (bt.distractWeaver) return ENEMY_ORDERS.e_pinch;
        if (eF[1] >= pF[1] * 0.9 && eF[1] > 0) return ENEMY_ORDERS.e_crush;
        if (eF[0] + eF[2] > pF[0] + pF[2]) return ENEMY_ORDERS.e_pinch;
        return ENEMY_ORDERS.e_brace;
      }
      if (bt.slothTurtle) return ENEMY_ORDERS.e_iron;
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
    if (ph === 1 && bt.distractWeaver && allActive(bt.eRegs).length > 0) {
      var dwUnsc = !bt.nodeScouted && bt.mode !== 'defense';
      var dwPen = (dwUnsc ? 5 : 0) + (bt.distractMirror ? 5 : 0);
      if (dwPen > 0) {
        var dwTgts = bt.pRegs.filter(function(r) { return r.hp > 0 && !r.routed && (r.flank === 0 || r.flank === 2); });
        if (!dwTgts.length) dwTgts = allActive(bt.pRegs);
        if (dwTgts.length) {
          dwTgts.forEach(function(r) { applyMoraleHit(r, dwPen, false, events, phLog, pNoRout); });
          if (bt.distractMirror) { eAtk[0] *= 1.08; eAtk[2] *= 1.08; }
          events.push({ flank: dwTgts[0].flank, kind: 'boss', side: 'e', text: '🕸 Ткач −' + dwPen });
          phLog.push('🕸 Ткач суеты (Карта 2+): ' + (bt.distractMirror && dwUnsc ? 'слабый день Зеркала (+8% флангам) и фланги без разведки' : (bt.distractMirror ? 'засада в слабый день Зеркала (+8% флангам)' : 'охота за флангами без разведки')) + ' (−' + dwPen + ' духа; контр: разведка и дело Зеркала)!');
        }
      }
    }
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
    function applyAuras(myRegs, oppRegs, oppNoRout) {
      myRegs.forEach(function(r) {
        if (r.hp <= 0 || r.routed) return;
        if (r.role === 'guard') {
          adjacentFlanks(r.flank).forEach(function(af) {
            activeOn(myRegs, af).forEach(function(ally) { ally.morale = clamp(ally.morale + 12, 0, 100); });
          });
        }
        if (r.role === 'titan') {
          activeOn(oppRegs, r.flank).forEach(function(foe) {
            applyMoraleHit(foe, 15, false, events, phLog, oppNoRout);
          });
        }
      });
    }
    applyAuras(bt.pRegs, bt.eRegs, false);
    applyAuras(bt.eRegs, bt.pRegs, pNoRout);

    // 2. Модификаторы приказа игрока
    var pAtk = [1, 1, 1], pDef = [1, 1, 1], pMorHit = [1, 1, 1], pMorSelf = 0, volleyTf = -1;
    if (orderId === 'volley') {
      volleyTf = (targetFlank >= 0 && targetFlank <= 2) ? targetFlank : 1;
      pAtk[volleyTf] *= 1.12;
      events.push({ flank: volleyTf, kind: 'volley', side: 'p', text: '🏹 Залп!' });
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
    } else if (orderId === 'ls_shields') {
      pDef = [1.45, 1.45, 1.45]; pAtk = [0.85, 0.85, 0.85]; pMorSelf = 12;
      phLog.push('🛡 Последний приказ: щиты сомкнуты — прикрываем гвардию и Присягу!');
    } else if (orderId === 'ls_breach') {
      pAtk = [1.38, 1.38, 1.38]; pDef = [0.78, 0.78, 0.78];
      phLog.push('💥 Последний приказ: пролом ценой крови!');
    }
    if (wing >= 0) {
      var pressAtkM = btHasLiving(bt, 'swordDiscipline') ? 1.45 : 1.35;
      pAtk[wing] *= pressAtkM;
      if (!btHasAwake(bt, 'std')) {
        pDef = pDef.map(function(v, i) { return i === wing ? v : v * 0.85; });
      }
    }
    if (orderId === 'rally' && btHasLiving(bt, 'ringCharisma')) {
      pAtk = pAtk.map(function(v) { return v * 1.12; });
    }
    if ((orderId === 'shieldwall' || orderId === 'hold' || orderId === 'secure' || orderId === 'ls_shields') && btHasLiving(bt, 'chestVirtue')) {
      pMorSelf += 10;
      pDef = pDef.map(function(v) { return v * 1.14; });
    }
    if (bt.ultDefPhase === ph) {
      pDef = pDef.map(function(v) { return v * 1.20; });
    }
    if (bt.ultBribeFlank >= 0) {
      eDef[bt.ultBribeFlank] *= 0.82;
    }
    if (pMorSelf > 0) bt.pRegs.forEach(function(r) { if (r.hp > 0 && !r.routed) r.morale = clamp(r.morale + pMorSelf, 0, 100); });
    var spActive = !!(bt.spellUsed && bt.spellPhase === ph && bt.spellFlank >= 0);
    var spPot = spActive ? (bt.spellCastPot || spellPotencyFor(bt, bt.spellUsed)) : (bt.spellPotency || 1);
    if (spActive && bt.spellUsed === 'stoneskin') {
      pDef[bt.spellFlank] *= (1 + 0.35 * spPot);
    }
    if (spActive && bt.spellUsed === 'blind') {
      eAtk[bt.spellFlank] *= Math.max(0.45, 1 - 0.40 * spPot);
    }
    if (bt.bloodlustPhase === ph && bt.bloodlustFlank >= 0) {
      pAtk[bt.bloodlustFlank] *= (1 + 0.35 * (bt.bloodlustPot || spellPotencyFor(bt, 'bloodlust')));
    }
    if (bt.slowPhase === ph && bt.slowFlank >= 0) {
      eAtk[bt.slowFlank] *= Math.max(0.60, 1 - 0.25 * (bt.slowPot || spellPotencyFor(bt, 'slow')));
    }
    if (bt.hasHaste && ph === 1) {
      pAtk = pAtk.map(function(v) { return v * 1.10; });
      phLog.push('⚡ Попутный ветер: фланговый темп (+10% в Фазе 1 и при охвате)!');
    }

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
    var trainUnstarve = (bt.starving && bt.supplyPick === 'train' && bt.starveAtkMult > 0 && bt.starveAtkMult < 1) ? (1 / bt.starveAtkMult) : 1;
    var boltsMult = (bt.supplyPick === 'bolts' && ph === 1) ? 1.25 : 1;
    var ambSpecMult = (bt.hero === 1 && bt.spec === 'a' && bt.heroSk > 0) ? (1 + 0.08 * bt.heroSk) : 1;
    var stormWallMult = (bt.hero === 0 && bt.spec === 'a' && bt.heroSk > 0 && (bt.terrains[1] === 'walls' || bt.terrains[1] === 'breach')) ? (1 + 0.05 * bt.heroSk) : 1;
    var nemIronMult = (bt.nemesis && bt.nemesis.mut === 'iron') ? (bt.nemesisExposed ? 0.85 : 0.65) : 1;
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
    function doArchVolley(attackers, defenders, isPlayer, attArr, defArr) {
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
        var attMod = attArr ? (attArr[f] || 1) : 1;
        if (isPlayer && orderId === 'volley' && f === volleyTf) attMod /= 1.12;
        var defMod = defArr ? Math.max(0.5, defArr[tgt.flank] || 1) : 1;
        var upgMult = isPlayer ? (pWpnMult * pRngMult * motivPhase1 * boltsMult * trainUnstarve * ambSpecMult * nemIronMult * (bt.playerWalls ? 1.20 : 1) * (r.banner === 'fury' ? 1.20 : 1) * (hasSiegeMaster ? 1.10 : 1) * (btHasRelic(bt, 'bow') ? 1.15 : 1)) : ((1 / (pArmDef * (tgt.banner === 'aegis' ? 1.25 : 1))) * (towerActive ? 0.70 : 1) * (bt.trappedFlank === f ? (bt.ultTrapLocked === f ? 0.70 : 0.80) : 1));
        var summerMult = isSummer ? 1.10 : 1;
        var dmg = Math.max(1, Math.round(r.hp * 0.28 * tm.atk * cm * ordMult * attMod / defMod * upgMult * summerMult * moraleState(r.morale, r.routed).atkMult));
        if (!isPlayer && tgt.hp - dmg <= 0 && btHasLiving(bt, 'shieldWill') && !bt.shieldWillUsed) {
          bt.shieldWillUsed = true;
          tgt.hp = Math.min(tgt.hp, Math.max(1, Math.round(tgt.maxHp * 0.15)));
          tgt.morale = clamp(tgt.morale + 20, 0, 100);
          events.push({ flank: tgt.flank, kind: 'ability', side: 'p', text: '🛡 Щит Воли!' });
          phLog.push('🛡 Щит Воли спас полк «' + tgt.name + '» от залпа (+20 духа)!');
          return;
        }
        tgt.hp = Math.max(0, tgt.hp - dmg);
        var tgtMorRes = isPlayer ? 1 : (pBnrRes * (tgt.banner === 'valor' ? 0.70 : 1) * (btHasPerk(bt, 'ldr') ? 0.80 : 1) * (btHasRelic(bt, 'chal') ? 0.85 : 1));
        var mHit = ((dmg / Math.max(1, tgt.maxHp)) * 45 + (isPlayer && orderId === 'volley' ? 12 : (!isPlayer && eOrd.id === 'e_volley' ? 10 : 4)) + (isPlayer && btHasAwake(bt, 'bow') ? 10 : 0)) * tgtMorRes;
        applyMoraleHit(tgt, mHit, false, events, phLog, !isPlayer && pNoRout);
        events.push({ flank: tgt.flank, kind: 'volley', side: isPlayer ? 'p' : 'e', dmg: dmg, text: '🏹 −' + dmg });
      });
    }
    if (ph === 1) {
      doArchVolley(bt.pRegs, bt.eRegs, true, pAtk, eDef);
      doArchVolley(bt.eRegs, bt.pRegs, false, eAtk, pDef);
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
          if (isSummer && (a.role === 'arch' || a.role === 'cav')) rawShare *= 1.10;
          if (isPlayer) {
            rawShare *= pAtk[f] * pWpnMult * motivPhase1 * bossPAtkPen * trainUnstarve * stormWallMult;
            if (a.role === 'arch' || ambushBonus) rawShare *= ambSpecMult;
            if (a.role === 'arch') rawShare *= nemIronMult;
            if (a.freshPhase === ph) rawShare *= 1.15;
            if (a.banner === 'fury') rawShare *= 1.20;
            if (hasSiegeMaster) rawShare *= 1.10;
          } else {
            rawShare *= eAtk[f] * eCounterWeak;
            if (towerActive) rawShare *= 0.70;
            if (bt.trappedFlank === f) rawShare *= (bt.ultTrapLocked === f ? 0.70 : 0.80);
          }
          var enemyBlindedHere = (!isPlayer && spActive && bt.spellUsed === 'blind' && f === bt.spellFlank);
          var enemySlowedHere = (!isPlayer && ((bt.slowPhase === ph && bt.slowFlank === f) || bt.ultTrapLocked === f));
          var chargeBonus = (ph === 1 && a.role === 'cav' && !enemyHasSpear && !enemyBlindedHere);
          if (chargeBonus) rawShare *= 1.30;
          if (ph === 1 && a.role === 'cav' && enemyHasSpear) {
            rawShare *= (!isPlayer && ug.rng > 0) ? Math.max(0.45, 0.65 - 0.05 * ug.rng) : 0.65;
            events.push({ flank: tgtFlank, kind: 'spearwall', side: isPlayer ? 'e' : 'p', text: '🔱 Стена копий!' });
          }
          var effFlank = !enemySlowedHere && (isFlankStrike || (isPlayer && sapBreach && f === 1));
          if (effFlank) {
            if (isPlayer) {
              rawShare *= (a.role === 'cav' ? 1.45 : 1.35) * (hasFlanker ? 1.15 : 1) * (bt.hasHaste ? 1.10 : 1) * (btHasPerk(bt, 'flk') ? 1.18 : 1) * (btHasRelic(bt, 'lens') ? 1.10 : 1);
              bt.flankCount = (bt.flankCount || 0) + 1;
            } else {
              rawShare *= enemyBlindedHere ? 1.10 : (a.role === 'cav' ? 1.65 : 1.55);
            }
            events.push({ flank: tgtFlank, kind: 'flank', side: isPlayer ? 'p' : 'e', text: sapBreach && !isFlankStrike ? '⛏ Прорыв подкопа!' : '↪ Удар во фланг!' });
          }
          var perTarget = rawShare / defs.length;
          defs.forEach(function(d) {
            var defIsDef = (bt.mode === 'defense') ? !isPlayer : isPlayer;
            var wallOff = isPlayer && (bt.wallBurnedPhase === ph || (ph === 1 && btHasAwake(bt, 'axe'))) && bt.terrains[tgtFlank] === 'walls';
            var tmD = (isPlayer && (bt.trappedFlank === tgtFlank || (bt.slowPhase === ph && bt.slowFlank === tgtFlank) || wallOff))
              ? { atk: 1, def: 1, morLoss: 1 }
              : terrainMod(bt.terrains[tgtFlank], d.role, defIsDef);
            if (isPlayer && bt.terrains[tgtFlank] === 'walls' && btHasPerk(bt, 'sgm') && tmD.def > 1) {
              tmD = { atk: tmD.atk, def: 1 + (tmD.def - 1) * 0.5, morLoss: tmD.morLoss };
            }
            var cm = counterMult(a.role, d.role);
            if (isPlayer && cm > 1 && ug.rng > 0) cm = 1 + (cm - 1) * pRngMult;
            var vetDefMult = (!isPlayer && d.vetDef > 0) ? (1 + d.vetDef) : 1;
            var aegisMult = (!isPlayer && d.banner === 'aegis') ? 1.25 : 1;
            var capeDef = (!isPlayer && btHasLiving(bt, 'capeShadows') && (ambushBonus || (bt.flankCount || 0) > 0)) ? 1.33 : 1;
            var perkRelDef = !isPlayer ? ((btHasPerk(bt, 'vgr') ? 1.12 : 1) * (btHasRelic(bt, 'aeg') ? 1.08 : 1) * (btHasSet(bt, 'bastion') ? 1.10 : 1) * capeDef) : 1;
            var defFactor = tmD.def * (isPlayer ? eDef[tgtFlank] : (pDef[tgtFlank] * pArmDef * vetDefMult * aegisMult * bossPFlankDef[tgtFlank] * perkRelDef)) * (wallAmbushPen && !isPlayer ? 0.90 : 1);
            var dmg = Math.max(1, Math.round(perTarget * cm / Math.max(0.5, defFactor)));
            var morDmg = (dmg / Math.max(1, d.maxHp)) * 78 * tmD.morLoss;
            if (chargeBonus) morDmg += 18;
            if (effFlank) morDmg += (isPlayer ? 20 : 28);
            if (isPlayer) morDmg *= pMorHit[f];
            else morDmg *= eMorHit[f] * pBnrRes * (d.banner === 'valor' ? 0.70 : 1) * (btHasPerk(bt, 'ldr') ? 0.80 : 1) * (btHasRelic(bt, 'chal') ? 0.85 : 1);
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
        if (r.hp - d <= 0 && btHasLiving(bt, 'shieldWill') && !bt.shieldWillUsed) {
          bt.shieldWillUsed = true;
          var prevHp = r.hp;
          var saveHp = Math.min(prevHp, Math.max(1, Math.round(r.maxHp * 0.15)));
          r.hp = saveHp;
          r.morale = clamp(r.morale + 20, 0, 100);
          totDmgP += Math.max(0, prevHp - saveHp);
          events.push({ flank: r.flank, kind: 'ability', side: 'p', text: '🛡 Щит Воли!' });
          phLog.push('🛡 Щит Воли спас полк «' + r.name + '» от гибели (+20 духа)!');
          return;
        }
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

    var hasReserve = ph === 1 && bt.reserve && bt.reserve.hp > 0 && !bt.reserve.routed && bt.maneuverLeft > 0;
    var pAlive = allActive(bt.pRegs).length + (hasReserve ? 1 : 0), eAlive = allActive(bt.eRegs).length;
    if (eAlive === 0 || pAlive === 0 || ph >= 3) {
      finalizeBattle(bt, false);
      return { ok: true, done: true, events: events, log: phLog, outcome: bt.outcome };
    }
    bt.phase = ph + 1;
    bt.spellTarget = -1;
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
    setSpellTarget: setSpellTarget,
    effectiveSpellCost: effectiveSpellCost,
    previewSpell: previewSpell,
    useAbility: useAbility,
    castBattleSpell: castBattleSpell,
    lastStandAvailable: lastStandAvailable,
    canPress: canPress,
    planWing: planWing,
    volleyTarget: volleyTarget,
    previewOrder: previewOrder,
    pressImpact: pressImpact,
    stepPhase: stepPhase
  };
});
