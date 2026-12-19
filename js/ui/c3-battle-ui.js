// Кампания 3.6, Т2 (Total War): интерактивный полноэкранный театр 3-флангового фазового боя (#c3TwBattle).
(function() {
  'use strict';
  var D = window.NeuroDeckC3Data, M = window.NeuroDeckC3Model, B = window.NeuroDeckC3Battle;
  if (!D || !M || !B) return;

  var el = null, bt = null, pickedReg = null, commitRes = null, confirmExit = false, clashFx = false, clashT = null, onAutoCb = null;
  var choreo = null, choreoTimers = [];
  function clearChoreoTimers() {
    while (choreoTimers.length) clearTimeout(choreoTimers.pop());
    if (clashT) { clearTimeout(clashT); clashT = null; }
  }
  function clearChoreo() {
    choreo = null;
    clashFx = false;
    clearChoreoTimers();
  }
  function snapshotBattle(b) {
    var hp = {}, rout = {};
    if (!b) return { hp: hp, rout: rout };
    (b.pRegs || []).concat(b.eRegs || []).forEach(function(r) {
      hp[r.id] = r.hp;
      rout[r.id] = !!r.routed;
    });
    return { hp: hp, rout: rout };
  }
  function spellTone(spId) {
    var sp = spId && D.SPELLS && D.SPELLS[spId];
    var sc = sp && sp.school;
    if (sc === 'body') return 'blood';
    if (sc === 'spirit') return 'gilt';
    if (sc === 'ties') return 'fern';
    return 'arcane';
  }
  function flankVfxHtml(f) {
    if (!choreo || !choreo.flankActive || !choreo.flankActive[f]) return '';
    var k = choreo.kind || 'clash';
    var inner = '<path d="M24 27L96 5M24 5l72 22"/><polygon points="60,9 65,16 60,23 55,16"/>';
    if (k === 'spell') inner = '<circle cx="60" cy="16" r="12"/><circle cx="60" cy="16" r="6"/><path d="M60 1v5M60 26v5M44 16h5M71 16h5"/>';
    else if (k === 'volley') inner = '<path d="M16 26Q60 2 104 10"/><path d="M28 28Q66 6 108 16"/><path d="M10 22Q52 4 94 14"/>';
    else if (k === 'ability' || k === 'rally' || k === 'reserve') inner = '<path d="M36 23L60 6l24 17M45 27l15-11 15 11"/>';
    return '<svg class="c3tw-vfx is-' + e(k) + '" viewBox="0 0 120 32" aria-hidden="true">' + inner + '</svg>';
  }
  var SPH = D.SPHERES;
  var GRADE_META = {
    heroic:   { title: '🏆 Героическая победа!', cls: 'is-win' },
    decisive: { title: '⚔ Решительная победа',   cls: 'is-win' },
    pyrrhic:  { title: '🩸 Пиррова победа',      cls: 'is-win' },
    retreat:  { title: '🏳 Организованный отход', cls: 'is-retreat' },
    defeat:   { title: '💢 Поражение',            cls: 'is-lose' }
  };

  var ROMAN = ['', 'I', 'II', 'III'];
  function chevronsHtml(ug) {
    if (!ug || !D.ARMY_UPGRADES) return '';
    var parts = [];
    (D.ARMY_UPGRADE_KEYS || []).forEach(function(k) {
      var lv = ug[k] || 0;
      if (lv > 0) parts.push('<span class="c3-chev lv-' + lv + '" title="' + e(D.ARMY_UPGRADES[k].name + ' ' + ROMAN[lv]) + '">' + D.ARMY_UPGRADES[k].icon + ROMAN[lv] + '</span>');
    });
    return parts.length ? '<span class="c3tw-chevs">' + parts.join('') + '</span>' : '';
  }
  function e(t) { return (typeof esc === 'function') ? esc(String(t)) : String(t).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function artImg(id, cls) { return (typeof window.art === 'function' && window.art.img) ? window.art.img(id, cls) : ''; }
  function unitIcon(k) { return artImg('unit-' + k, 'c3-uimg') || (D.UNITS[k] ? D.UNITS[k].icon : '⚔'); }
  function tapHaptic(kind) { try { if (typeof haptic === 'function') haptic(kind); } catch (err) {} }
  function noMotion() {
    var P = window.NeuroDeckPerf || window.NDPerf;
    return (P && typeof P.isEco === 'function' && P.isEco()) ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function sfx(kind) {
    try {
      var A = window.NDAudio; if (!A) return;
      if (typeof A.battleSfx === 'function') { A.battleSfx(kind); return; }
      if (typeof A.tone === 'function') A.tone('ui', 300, 0.09, 'triangle', 0.10, 190);
    } catch (err) {}
  }

  function pickBestTactic(s, h, nodeId, offer) {
    if (!offer || !offer.length) return null;
    var best = offer[0], bestSc = -1e9;
    offer.forEach(function(t) {
      var f = M.forecast(s, h, nodeId, t);
      var sc = (isFinite(f.ratio) ? f.ratio : 99) - f.attritionPct * 0.1 + (f.countered ? 0.05 : 0);
      if (sc > bestSc) { bestSc = sc; best = t; }
    });
    return best;
  }

  function regHtml(r, isDeploy) {
    var ms = B.moraleState(r.morale, r.routed);
    var hpPct = r.maxHp > 0 ? Math.max(0, Math.min(100, Math.round(r.hp / r.maxHp * 100))) : 0;
    var morPct = Math.max(0, Math.min(100, Math.round(r.morale)));
    var morCls = morPct < 25 ? ' is-crit' : (morPct < 50 ? ' is-low' : '');
    var ico = r.side === 'p' && r.tier ? unitIcon(r.tier) : ('<span>' + e(r.icon) + '</span>');
    var dVal = (choreo && choreo.regDelta && choreo.regDelta[r.id]) || 0;
    var wasHit = (clashFx && (bt.lastEvents || []).some(function(ev) {
      return ev.flank === r.flank && (ev.kind === 'hit' || ev.kind === 'flank' || ev.kind === 'volley' || ev.kind === 'boss') && ev.side !== r.side;
    })) || dVal < 0;
    var isLunge = !!(choreo && choreo.flankActive && choreo.flankActive[r.flank] && r.hp > 0 && !r.routed && (choreo.kind === 'clash' || choreo.kind === 'reserve'));
    var cls = 'c3tw-reg ' + (r.side === 'p' ? 'is-player' : 'is-enemy') +
      (r.routed ? ' is-rout' : '') + (r.hp <= 0 ? ' is-dead' : '') +
      (r.isReinforce ? ' is-reinf' : '') +
      (wasHit ? ' is-hit' : '') +
      (isLunge ? ' is-lunge' : '') +
      (isDeploy && pickedReg === r.id ? ' is-picked' : '');
    var deltaAttr = dVal !== 0 ? (' data-delta="' + (dVal > 0 ? '+' + dVal : dVal) + '" data-delta-kind="' + (dVal > 0 ? 'heal' : 'dmg') + '"') : '';
    var vetTag = (r.side === 'p' && r.vetRank > 0) ? '<span class="c3-vet v-' + r.vetRank + '">' + e(r.vetStars) + '</span>' : '';
    var bnrObj = r.banner ? (D.REGIMENT_BANNERS || []).filter(function(x) { return x.id === r.banner; })[0] : null;
    var bnrTag = bnrObj ? '<span class="c3tw-bnr" title="' + e(bnrObj.name + ': ' + bnrObj.desc) + '">' + bnrObj.icon + '</span>' : '';
    var inner = '<span class="c3tw-rtop">' + ico + '<span class="c3tw-rname">' + e(r.name) + '</span>' + vetTag + bnrTag + '</span>' +
      '<span class="c3tw-rmeta"><span title="Сила полка"><svg class="icn" aria-hidden="true"><use href="#i-sword"/></svg> ' + r.hp + '</span><span title="Боевой дух"><svg class="icn" aria-hidden="true"><use href="#i-flame"/></svg> ' + morPct + '</span></span>' +
      '<span class="c3tw-bars">' +
        '<span class="c3tw-bar"><span class="c3tw-bar-hp" style="width:' + hpPct + '%"></span></span>' +
        '<span class="c3tw-bar"><span class="c3tw-bar-mor' + morCls + '" style="width:' + morPct + '%"></span></span>' +
      '</span>' +
      '<span class="c3tw-rstat' + (r.routed ? ' is-rout' : '') + '">' + (r.hp <= 0 ? '✕ Разбит' : e(ms.label)) + '</span>';
    if (r.side === 'p') {
      var vetTip = r.vetRank > 0 ? (' · ' + r.vetName + ' ' + r.vetStars + ' (' + r.vetXp + ' XP)') : (r.vetXp > 0 ? (' · опыт ' + r.vetXp + ' XP') : '');
      var mottoTip = r.motto ? (' · «' + r.motto + '»') : '';
      var canTap = isDeploy && r.hp > 0 && !r.routed;
      return '<button type="button" class="' + cls + '" data-tw="pick" data-id="' + e(r.id) + '"' + deltaAttr + (canTap ? '' : ' disabled') + ' title="' + e(B.roleInfo(r.role).name + vetTip + mottoTip + ': ' + B.roleInfo(r.role).perk) + '">' + inner + '</button>';
    }
    return '<div class="' + cls + '"' + deltaAttr + ' title="' + e(B.roleInfo(r.role).name + ': ' + B.roleInfo(r.role).perk) + '">' + inner + '</div>';
  }

  function tacticStripHtml(s) {
    var stObj = D.STANCES[bt.stance];
    function riskTag(rep) {
      if (!rep) return '';
      var f = rep.forecast, rLbl = isFinite(f.ratio) ? ('×' + f.ratio.toFixed(2)) : '×∞';
      if (rep.vetRisks && rep.vetRisks.length) {
        var v0 = rep.vetRisks[0];
        return rLbl + ' · <span class="c3-bad">' + (v0.wiped ? '☠' : '⚠') + ' ' + e(v0.name) + ' −' + v0.lost + '</span>';
      }
      return rLbl + (f.win ? ' · <span class="c3-ok">✓</span>' : ' · <span class="c3-bad">риск</span>');
    }
    var btns = bt.offer.map(function(t, i) {
      var T = D.TACTICS[t.kind], on = bt.tactic && bt.tactic.kind === t.kind;
      var cnt = stObj && stObj.counter === t.kind;
      var bpT = M.battleParams ? M.battleParams(s, bt.hero, bt.node, t) : null;
      var pctLbl = bpT ? Math.round(bpT.effP * 100) : Math.round(t.p * (cnt ? 200 : 100));
      var rep = M.tacticLossReport ? M.tacticLossReport(s, bt.hero, bt.node, t) : null;
      return '<button type="button" class="c3tw-tbtn' + (on ? ' is-on' : '') + (cnt ? ' is-counter' : '') + '" data-tw="tac" data-i="' + i + '">' +
        '<span>' + T.icon + ' <b>' + e(T.name) + '</b>' + (cnt ? ' <span class="c3-tac2x">×2</span>' : '') + '</span>' +
        '<span class="c3-bmuted">' + (t.rank ? e(t.rank) : 'база') + ' +' + pctLbl + '% · ' + riskTag(rep) + '</span></button>';
    }).join('');
    var baseRep = M.tacticLossReport ? M.tacticLossReport(s, bt.hero, bt.node, null) : null;
    btns += '<button type="button" class="c3tw-tbtn' + (!bt.tactic ? ' is-on' : '') + '" data-tw="tac" data-i="none"><span>🏳 <b>Без тактики</b></span><span class="c3-bmuted">' + (baseRep ? riskTag(baseRep) : 'стойка врага действует') + '</span></button>';
    return '<div class="c3tw-tstrip" role="group" aria-label="Тактика-знамя">' + btns + '</div>';
  }
  function spellStripHtml() {
    if (!bt || bt.mode === 'ghost' || !D.SPELLS) return '';
    var list = (bt.unlockedSpells && bt.unlockedSpells.length ? bt.unlockedSpells : ['stoneskin', 'blind']).filter(function(id) { return !!D.SPELLS[id]; });
    if (!list.length) return '';
    var mp = bt.manaAvail || 0, maxMp = bt.manaMax || D.C.MANA_MAX || 4;
    var usedPhase = (bt.spellPhase === bt.phase);
    var resNames = (bt.resonance || []).map(function(on, i) { return on ? D.SPHERE_NAME[SPH[i]] : null; }).filter(Boolean);
    var tgtBtns = [-1, 0, 1, 2].map(function(f) {
      var lbl = f < 0 ? 'Авто' : B.FLANKS[f].short;
      return '<button type="button" class="c3tw-tgtbtn" data-tw="sp-target" data-f="' + f + '" aria-pressed="' + ((bt.spellTarget === f) ? 'true' : 'false') + '">' + e(lbl) + '</button>';
    }).join('');
    var btns = list.map(function(id) {
      var sp = D.SPELLS[id], cost = B.effectiveSpellCost ? B.effectiveSpellCost(bt, id) : sp.cost;
      var dis = usedPhase || mp < cost;
      var prev = B.previewSpell ? B.previewSpell(bt, id) : sp.desc;
      var si = sp.school ? SPH.indexOf(sp.school) : -1;
      var hasRes = si >= 0 && bt.resonance && bt.resonance[si];
      var costLbl = cost < sp.cost ? ('<s>' + sp.cost + '</s> ' + cost + '✨') : (cost + '✨');
      return '<button type="button" class="c3tw-spbtn' + (bt.spellUsed === id && usedPhase ? ' is-used' : '') + (hasRes ? ' is-res' : '') + '" data-tw="spell" data-sp="' + id + '"' + (dis ? ' disabled' : '') + ' title="' + e(sp.desc) + '">' +
        '<b>' + sp.icon + ' ' + e(sp.name) + ' (' + costLbl + ')' + (hasRes ? ' ✦' : '') + '</b><span>' + (bt.spellUsed === id && usedPhase ? ('Применено в Ф' + bt.phase + ' ✓') : e(prev)) + '</span></button>';
    }).join('');
    return '<div class="c3tw-spstrip" role="group" aria-label="Заклинания боя">' +
      '<div class="c3tw-sph"><span>✨ Гримуар (' + mp + '/' + maxMp + (bt.tradCount > 0 ? ' · 🏛 +' + Math.round(bt.tradCount * (D.C.TRAD_SPELL_BONUS || 0.15) * 100) + '%' : '') + (resNames.length ? ' · ✦ ' + e(resNames.join(', ')) : '') + ')</span></div>' +
      '<div class="c3tw-sptgt" role="group" aria-label="Цель магии и умения"><span>🎯 Цель:</span>' + tgtBtns + '</div>' +
      '<div class="c3tw-spgrid">' + btns + '</div></div>';
  }

  function bannerStripHtml() {
    var list = bt.bannersUnlocked || [];
    if (!list.length) return '';
    var targetId = pickedReg || (bt.bannerPick && bt.bannerPick.regId) || (bt.pRegs[0] && bt.pRegs[0].id) || '';
    var allPRegs = bt.pRegs.concat(bt.reserve ? [bt.reserve] : []);
    var tgtReg = allPRegs.filter(function(r) { return r.id === targetId; })[0];
    var btns = list.map(function(bn) {
      var on = !!(bt.bannerPick && bt.bannerPick.bannerId === bn.id);
      return '<button type="button" class="c3tw-bbtn' + (on ? ' is-on' : '') + '" data-tw="banner" data-bn="' + bn.id + '" title="' + e(bn.desc) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        bn.icon + ' <b>' + e(bn.name.replace('Знамя ', '')) + '</b></button>';
    }).join('');
    return '<div class="c3tw-bstrip" role="group" aria-label="Полковые знамёна"><span class="c3tw-blbl">🚩 Знамя' + (tgtReg ? ' (' + e(tgtReg.name) + ')' : '') + ':</span>' + btns + '</div>';
  }

  function supplyStripHtml() {
    var avail = bt.suppliesAvail || [];
    if (!avail.length || !D.WAR_SUPPLIES) return '';
    var uniq = [];
    avail.forEach(function(id) { if (uniq.indexOf(id) < 0 && D.WAR_SUPPLIES[id]) uniq.push(id); });
    if (!uniq.length) return '';
    var btns = uniq.map(function(id) {
      var sp = D.WAR_SUPPLIES[id], on = bt.supplyPick === id;
      var cnt = avail.filter(function(x) { return x === id; }).length;
      return '<button type="button" class="c3tw-bbtn' + (on ? ' is-on' : '') + '" data-tw="supply" data-sp="' + id + '" title="' + e(sp.desc) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        sp.icon + ' <b>' + e(sp.short || sp.name) + (cnt > 1 ? ' ×' + cnt : '') + '</b></button>';
    }).join('');
    return '<div class="c3tw-bstrip" role="group" aria-label="Полевой припас"><span class="c3tw-blbl">🎒 Припас (1×):</span>' + btns + '</div>';
  }

  function reserveBoxHtml() {
    if (bt.phase === 0) {
      if (bt.reserve) {
        return '<div class="c3tw-resbox is-filled"><span>🛡 В резерве (скрыт в Фазе 1): <b>' + e(bt.reserve.name) + '</b> (⚔ ' + bt.reserve.hp + ')</span>' +
          '<button type="button" class="c3tw-pbtn" data-tw="clear-res">↩ На поле</button></div>';
      }
      if (pickedReg && bt.pRegs.length >= 2) {
        return '<div class="c3tw-resbox"><span>Скрыть выбранный полк от ИИ Фазы 1 (+15% урона при выходе в Фазе 2)</span>' +
          '<button type="button" class="c3tw-pbtn" data-tw="to-res">📥 В резерв</button></div>';
      }
      return '';
    }
    if (bt.phase === 2 && bt.maneuverLeft > 0) {
      if (bt.reserve) {
        return '<div class="c3tw-resbox is-ready"><span>⚡ Вывести резерв <b>' + e(bt.reserve.name) + '</b> (+15% урона, +15 духа):</span>' +
          '<div class="c3tw-resacts">' +
          '<button type="button" class="c3tw-pbtn" data-tw="deploy-res" data-f="0">⬅ Лев</button>' +
          '<button type="button" class="c3tw-pbtn" data-tw="deploy-res" data-f="1">⬆ Центр</button>' +
          '<button type="button" class="c3tw-pbtn" data-tw="deploy-res" data-f="2">➡ Прав</button>' +
          '</div></div>';
      }
      return '<div class="c3tw-resbox"><span>↪ Манёвр Фазы 2 (' + bt.maneuverLeft + '×): ' + (pickedReg ? 'выбери фланг ↪ сверху для переброски полка' : 'коснись своего полка, чтобы перебросить его на другой фланг') + '</span></div>';
    }
    return '';
  }

  function councilHtml() {
    if (bt.mode === 'ghost') return '';
    if (!bt.council) return '<div class="c3tw-council">Военный совет откроется в следующем бою после дела сферы «' + e(D.SPHERE_NAME[SPH[bt.hero]]) + '».</div>';
    var head = '<b>Военный совет</b> · потери силы за фазу';
    if (bt.pressUsed) return '<div class="c3tw-council">' + head + ' · прорыв использован</div>';
    var wings = [-1, 0, 1, 2].map(function(f) {
      return '<button type="button" data-tw="wing" data-f="' + f + '" aria-pressed="' + (bt.pendingWing === f) + '"' +
        (f !== -1 && !B.canPress(bt, f) ? ' disabled' : '') + '>' + (f < 0 ? 'Беречь' : e(B.FLANKS[f].short)) + '</button>';
    }).join('');
    var pressPct = (bt.livingRelics && bt.livingRelics.swordDiscipline) ? 45 : 35;
    var stdFree = !!(bt.relicAwakened && Array.isArray(bt.fieldRelics) && (bt.fieldRelics[0] === 'std' || bt.fieldRelics[1] === 'std'));
    return '<div class="c3tw-council">' + head +
      '<div class="c3tw-wings" role="group" aria-label="Где провести прорыв">' + wings + '</div>' +
      '<span>Прорыв один раз за бой. Выбери участок для +' + pressPct + '% атаки. ' + (stdFree ? 'Остальные не теряют защиты (Штандарт ✦).' : 'Остальные потеряют 15% защиты.') + ' Подтверди приказом.</span></div>';
  }
  function projectionHtml(id) {
    var p = B.previewOrder(bt, id);
    if (!p) return '';
    var verdict = p.outcome ? (p.outcome.retreated ? 'Отход' : (p.outcome.win ? 'Победа' : 'Поражение')) : '';
    var broken = p.player.broken + p.enemy.broken > 0 ? '<span>Выбыло полков · у тебя ' + p.player.broken + ', у врага ' + p.enemy.broken + '</span>' : '';
    return '<span class="c3tw-projection"><strong>Ты −' + p.player.hp + '</strong> <strong>Враг −' + p.enemy.hp + '</strong></span>' + broken +
      (verdict ? '<b class="c3tw-verdict">' + verdict + '</b>' : '');
  }

  function impactText(impact) {
    function amount(n) { return n > 0 ? '+' + n : String(n); }
    return 'Прорыв ' + B.FLANKS[impact.wing].loc + ' · фаза ' + impact.phase +
      '. С тем же приказом разница в потерях силы у тебя ' + amount(impact.player) + ', у врага ' + amount(impact.enemy) + '.';
  }
  function controlsHtml(s) {
    if (bt.phase === 0) {
      var presets = B.PRESETS.map(function(p) {
        return '<button type="button" class="c3tw-pbtn" data-tw="preset" data-p="' + p.id + '" title="' + e(p.desc) + '">' + p.icon + ' ' + e(p.name) + '</button>';
      }).join('');
      var apCost = bt.mode === 'ghost' ? 0 : (bt.mode === 'convoy' ? ((M.canInterceptCaptive && M.canInterceptCaptive(s, bt.hero).apCost) || 1) : (bt.mode === 'defense' ? D.C.DEFEND_AP_COST : M.nodeCost(s, bt.node, bt.hero)));
      var startLbl = bt.mode === 'ghost' ? '👤 В дуэль! (' : (bt.mode === 'convoy' ? '⛓ Засада на конвой! (' : (bt.playerWalls ? '🏰 Держать стены! (' : (bt.mode === 'defense' ? '🛡 Перехватить! (' : '⚔ В бой! (')));
      return '<div class="c3tw-presets" role="group" aria-label="Построение армии">' + presets + '</div>' +
        bannerStripHtml() +
        supplyStripHtml() +
        (bt.mode === 'defense' || bt.mode === 'ghost' || bt.mode === 'convoy' ? '' : tacticStripHtml(s)) +
        '<div class="c3tw-foot">' +
          '<button type="button" class="demo-btn primary" data-tw="start">' + startLbl + apCost + ' ОД)</button>' +
          (bt.mode === 'ghost' ? '' : '<button type="button" class="demo-btn" data-tw="auto">⚡ Авторасчёт</button>') +
        '</div>';
    }
    if (bt.phase >= 1 && bt.phase <= 3) {
      var abHtml = '';
      if (bt.ability) {
        abHtml = '<button type="button" class="c3tw-abbtn' + (bt.abilityUsed ? ' is-used' : '') + '" data-tw="ability"' + (bt.abilityUsed ? ' disabled' : '') + '>' +
          '<b>' + bt.ability.icon + ' ' + e(bt.ability.name) + (bt.abilityUsed ? ' ✓' : ' (1×/бой)') + '</b>' +
          '<span>' + e(bt.ability.desc) + '</span></button>';
      }
      var list = B.ORDERS[bt.phase] || [];
      var btns = list.map(function(o) {
        var dis = (o.id === 'rally' && bt.rallyUsed);
        var cls = 'c3tw-obtn' + (o.id === 'retreat' ? ' is-retreat' : '');
        return '<button type="button" class="' + cls + '" data-tw="order" data-o="' + o.id + '"' + (dis ? ' disabled' : '') + '>' +
          '<b>' + o.icon + ' ' + e(o.name) + '</b><span>' + e(o.desc) + '</span>' + projectionHtml(o.id) + '</button>';
      }).join('');
      var lsHtml = '';
      if (B.lastStandAvailable && B.lastStandAvailable(bt) && Array.isArray(D.LAST_STAND_ORDERS) && D.LAST_STAND_ORDERS.length) {
        var lsBtns = D.LAST_STAND_ORDERS.map(function(o) {
          return '<button type="button" class="c3tw-obtn is-laststand" data-tw="order" data-o="' + o.id + '">' +
            '<b>' + o.icon + ' ' + e(o.name) + '</b><span>' + e(o.desc) + '</span>' + projectionHtml(o.id) + '</button>';
        }).join('');
        lsHtml = '<div class="c3tw-lsh">🩸 Последний приказ (кризис строя):</div><div class="c3tw-orders" role="group" aria-label="Последний приказ">' + lsBtns + '</div>';
      }
      return abHtml + spellStripHtml() + councilHtml() + '<div class="c3tw-orders" role="group" aria-label="Приказы фазы ' + bt.phase + '">' + btns + '</div>' + lsHtml;
    }
    // Финал боя (phase === 4)
    var out = bt.outcome || {}, gm = GRADE_META[out.grade] || GRADE_META.defeat, cr = commitRes || {};
    var lossParts = D.UNIT_KEYS.filter(function(k) { return cr.losses && cr.losses[k] > 0; }).map(function(k) {
      return '<span class="c3-upill">' + unitIcon(k) + ' −' + cr.losses[k] + '</span>';
    });
    var lossLine = lossParts.length ? lossParts.join(' · ') + ' <span class="c3-bmuted">(' + Math.round((cr.attritionPct || out.attritionPct || 0) * 100) + '%)</span>' : 'Без потерь';
    var bonusBadge = '';
    if (out.win && !out.autoWin) bonusBadge = '<div class="c3tw-savebadge">⚡ Тактический триумф: ты выиграл бой, где авторасчёт давал поражение!</div>';
    else if (out.win && out.savedPct >= 3) bonusBadge = '<div class="c3tw-savebadge">🛡 Искусство полководца: спасено ~' + out.savedPct + '% армии против авторасчёта!</div>';
    else if (out.retreated) bonusBadge = '<div class="c3tw-savebadge">🏳 Строй выведен организованно — армия избежала разгрома.</div>';

    var extra = '';
    if (out.win && cr.loot) {
      var lp = [];
      if (cr.loot.g > 0) lp.push('+' + cr.loot.g + ' 💰');
      if (cr.loot.r > 0 && cr.loot.rKey) lp.push('+' + cr.loot.r + ' ' + D.RES_ICON[cr.loot.rKey] + ' ' + e(D.RES_NAME[cr.loot.rKey]));
      if (lp.length) extra += '<div class="c3-bline"><b>Добыча:</b> ' + lp.join(' · ') + '</div>';
    }
    if (cr.effects && cr.effects.length) extra += '<ul class="c3-beff">' + cr.effects.map(function(x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul>';

    var factors = [];
    factors.push('Силы: <b>' + bt.pStartPower + '</b> vs враг <b>' + bt.eStartPower + '</b> (×' + (isFinite(out.ratio) ? out.ratio.toFixed(2) : '∞') + ')');
    if (bt.countered) factors.push('Тактика ×2 сняла стойку врага');
    if (bt.playerWalls) factors.push('🏰 Оборона стен (+25% защиты, +20% залпа)');
    if (bt.siegeEngine && D.SIEGE_ENGINES && D.SIEGE_ENGINES[bt.siegeEngine]) factors.push(D.SIEGE_ENGINES[bt.siegeEngine].icon + ' ' + D.SIEGE_ENGINES[bt.siegeEngine].name);
    if (bt.pressImpact) factors.push(e(impactText(bt.pressImpact)));
    if (out.flankCount > 0) factors.push('↪ Фланговых ударов: ' + out.flankCount);
    if (out.reserveDeployed) factors.push('⚡ Выведен Резерв (+15% урона Ф2)');
    else if (out.maneuverUsed) factors.push('↪ Переброска полка в Ф2');
    if (out.usedSupply && D.WAR_SUPPLIES && D.WAR_SUPPLIES[out.usedSupply]) factors.push(D.WAR_SUPPLIES[out.usedSupply].icon + ' ' + D.WAR_SUPPLIES[out.usedSupply].name);
    if (out.abilityUsed && bt.ability) factors.push(bt.ability.icon + ' ' + bt.ability.name);
    if (Array.isArray(out.spellsCast) && out.spellsCast.length) {
      out.spellsCast.forEach(function(sc) {
        var sm = D.SPELLS && D.SPELLS[sc.id];
        if (sm) factors.push(sm.icon + ' ' + sm.name + ' (Ф' + sc.phase + ', ' + sc.cost + '✨)');
      });
    } else if (out.spellUsed && D.SPELLS && D.SPELLS[out.spellUsed]) {
      factors.push(D.SPELLS[out.spellUsed].icon + ' ' + D.SPELLS[out.spellUsed].name + ' (' + (out.spellCost || 1) + '✨)');
    }
    if (out.shieldWillUsed) factors.push('🛡 Щит Воли спас полк от гибели');
    if (bt.tradCount > 0) factors.push('🏛 Закалка Традиций (+' + bt.tradMorale + ' духа)');
    if (bt.hasHaste) factors.push('⚡ Попутный ветер (+10% Ф1 и фланг)');
    if (out.reinforceArrived && bt.reinforce) factors.push('📯 Подкрепление Ф2: ' + bt.reinforce.name);
    if (out.reinforce2Arrived && bt.reinforce2) factors.push('📯 2-е подкрепление Ф3: ' + bt.reinforce2.name);
    if (bt.isCitadel) factors.push('👑 Гранд-штурм Цитадели (3 фазы Владыки)');
    var cp = bt.citadelPrep;
    if (cp && cp.sealed > 0) factors.push('⛓ Блокада ' + cp.sealed + '/3 (' + cp.morPen + ' духа врага' + (cp.p1Retal ? ', Ф1 +12%' : '') + ')');
    if (cp && cp.blasted) factors.push('💣 Подрыв стен (пролом, Ф2 +10%)');
    if (bt.focusBreach) factors.push('⚡ Прорыв Живой Фокус-осады (стены пробиты, +15 духа)');
    if (bt.breachedBoss) factors.push('💥 Брешь прошлого штурма (способность командира врага сорвана)');
    if (bt.bpEarlyReinf) factors.push('🤝 Боевое братство (подкрепление прибыло в Ф1)');
    if (out.lastStand) factors.push('🩸 Последний приказ выполнен');
    if (bt.mode === 'convoy') factors.push('⛓ Засада на конвой');
    if (bt.slothTurtle) factors.push('⛓ Хранитель тишины (глухая оборона Лени)');
    if (bt.distractWeaver) factors.push('🕸 Ткач суеты (охота за флангами' + (bt.distractMirror ? ' + Зеркало' : '') + ')');
    if (bt.gloomReaper) factors.push('💀 Жнец уныния (−6 духа в Ф2)');
    if (bt.mode === 'ghost') factors.push(bt.bossDuel ? ('👑 Дуэль с гвардией «' + e(bt.bossDuel.name) + '» (0 ОД, 0 потерь)') : '👤 Дуэль Чести с Призраком Прошлого Себя (0 потерь)');
    if (bt.inDebt > 0) factors.push('💸 Долг (−15 духа)');
    if (bt.starving && out.usedSupply !== 'train') factors.push('🍞 Голод (−10 духа)');
    if (bt.aiPlan && bt.aiPlan.reason) factors.push('🧠 Замысел ИИ-врага: ' + e(bt.aiPlan.reason));
    var breakHtml = '<details class="c3tw-break"><summary>📊 Разбор боя (' + factors.length + ')</summary><ul class="c3tw-break-list">' +
      factors.map(function(x) { return '<li>' + x + '</li>'; }).join('') + '</ul></details>';

    var repairBtn = '';
    if (!out.win && !out.retreated && bt.faction >= 0 && window.NDAI && (typeof NDAI.canForge === 'function' ? NDAI.canForge() : (typeof NDAI.isEnabled === 'function' && NDAI.isEnabled('forge'))) && M.facSum && M.facSum(s, bt.faction) >= 2) {
      repairBtn = '<button type="button" class="demo-btn" data-tw="forge-repair">⚒ Перековать привычку с ИИ</button>';
    }
    var decObj = Object.assign({}, out, {
      stance: bt.mode === 'assault' ? bt.stance : null,
      countered: bt.mode === 'assault' ? bt.countered : false,
      tactic: bt.mode === 'assault' ? bt.tactic : null,
      focusBreach: bt.focusBreach,
      atk: bt.pStartPower,
      def: bt.eStartPower
    });
    var decHtml = M.decisiveFactor ? ('<div class="c3-bline c3-decisive"><b>Решающий фактор:</b> ' + e(M.decisiveFactor(decObj)) + '</div>') : '';
    var mvp = pickMvpRegiment(bt);
    var mvpHtml = mvp ? ('<div class="c3tw-mvp">🏅 <b>MVP схватки:</b> ' + (mvp.tier ? unitIcon(mvp.tier) + ' ' : '') + '<b>' + e(mvp.name) + '</b>' +
      (mvp.vetStars ? ' <span class="c3-vet v-' + mvp.vetRank + '">' + e(mvp.vetStars) + '</span>' : '') +
      ' · ' + mvp.hp + '/' + mvp.maxHp + ' сил' +
      (mvp.motto ? ' · <i>«' + e(mvp.motto) + '»</i>' : '') + '</div>') : '';
    var coachHtml = (!out.win && !out.retreated) ? rematchCoachHtml(bt) : '';
    var commitErrHtml = (commitRes && commitRes.ok === false) ? ('<div class="c3-bline c3-bad">⚠ Бой не зафиксирован' + (commitRes.reason ? (' (' + e(commitRes.reason) + ')') : '') + '</div>') : '';
    var bossWinHtml = (bt.bossDuel && out.win && (!commitRes || commitRes.ok !== false))
      ? ('<div class="c3tw-savebadge">👑 Гвардия «' + e(bt.bossDuel.name) + '» разбита! ' + (cr.firstWin && cr.gold > 0 ? ('Награда за первую победу: +' + cr.gold + ' 💰 (0 ОД)') : 'Тренировочный реванш пройден (0 ОД, 0 потерь)') + '</div>')
      : '';
    return '<div class="c3tw-grade ' + gm.cls + '">' + gm.title + '</div>' +
      commitErrHtml +
      bossWinHtml +
      bonusBadge +
      mvpHtml +
      decHtml +
      coachHtml +
      '<div class="c3-bline"><b>Потери:</b> ' + lossLine + (out.routCount > 0 ? ' · <span class="c3-ok">обращено в бегство полков врага: ' + out.routCount + '</span>' : '') + '</div>' +
      breakHtml +
      extra +
      '<div class="c3tw-foot">' + repairBtn + '<button type="button" class="demo-btn primary" data-tw="close">🗺 На карту</button></div>';
  }

  function pickMvpRegiment(b) {
    if (!b || !Array.isArray(b.pRegs) || !b.pRegs.length) return null;
    var best = null, bestSc = -1;
    b.pRegs.forEach(function(r) {
      if (!r || r.hp <= 0 || r.routed) return;
      var sc = r.hp + (r.maxHp || 0) * 0.5 + (r.motto ? 5 : 0) + (r.vetRank || 0) * 4;
      if (sc > bestSc) { bestSc = sc; best = r; }
    });
    return best;
  }

  function rematchCoachHtml(b) {
    if (!b) return '';
    var tip = 'Усиль армию в городе или подведи соседнего героя для подкрепления во 2-й фазе.';
    if (b.mode === 'assault' && !b.playerWalls && b.terrains && b.terrains[1] === 'walls' && !b.hasRam && !b.focusBreach) {
      tip = 'Стены дали врагу +25% защиты — начни осадный Таран или Фокус-осаду для пролома.';
    } else if (b.mode === 'assault' && b.stance && !b.countered && D.STANCES && D.STANCES[b.stance]) {
      var st = D.STANCES[b.stance];
      var cntNm = (st.counter && D.TACTICS && D.TACTICS[st.counter]) ? D.TACTICS[st.counter].name : 'контр-тактику';
      tip = 'Враг держал «' + st.name + '» — выбери тактику «' + cntNm + '» (×2) перед штурмом.';
    } else if (b.starving && b.supplyPick !== 'train') {
      tip = 'Армия шла с голодом (−10 духа) — снабди героя в городе или возьми Обоз.';
    } else if (b.mode === 'ghost') {
      tip = 'Переставь полки под рельеф флангов и усиль армию в городах перед следующим вызовом.';
    }
    return '<div class="c3tw-coach">💡 <b>Совет реванша:</b> ' + e(tip) + '</div>';
  }

  function arenaStripHtml(b) {
    if (!b || !Array.isArray(b.terrains)) return '';
    var seen = {}, chips = [];
    b.terrains.forEach(function(tk) {
      if (seen[tk]) return;
      seen[tk] = true;
      var t = B.TERRAIN[tk];
      if (t) chips.push('<span class="c3tw-tchip" title="' + e(t.desc) + '">' + t.icon + ' ' + e(t.name) + ': ' + e(t.desc) + '</span>');
    });
    return chips.length ? ('<div class="c3tw-arena-strip" aria-label="Рельеф флангов">' + chips.join('') + '</div>') : '';
  }

  function render() {
    if (!el || !bt) return;
    var s = NDC3.getState(); if (!s) { close(); return; }
    var n = D.NODES[bt.node], sp = SPH[bt.hero], isDeploy = bt.phase === 0;
    var canManeuver = (bt.phase === 2 && !bt.reserve && bt.maneuverLeft > 0);
    var canPickRegs = isDeploy || canManeuver;
    if (!canPickRegs) pickedReg = null;
    var bgId = bt.node === D.LAIR ? 'battle-lair' : ('battle-' + (n.sphere || sp));
    var bgImg = artImg(bgId, 'c3tw-bg');
    var bop = B.balancePct(bt), assess = B.flankAssess(bt), ph = B.PHASE_INFO[bt.phase] || { title: 'Итог боя', sub: '' };
    var pSum = bt.pRegs.reduce(function(a, r) { return a + (r.routed ? 0 : r.hp); }, 0) + (bt.reserve ? bt.reserve.hp : 0);
    var eSum = bt.eRegs.reduce(function(a, r) { return a + (r.routed ? 0 : r.hp); }, 0);

    if (bt.pendingWing >= 0 && !B.canPress(bt, bt.pendingWing)) bt.pendingWing = -1;
    var cols = [0, 1, 2].map(function(f) {
      var ter = B.TERRAIN[bt.terrains[f]] || B.TERRAIN.plain;
      var terName = (bt.playerWalls && bt.terrains[f] === 'walls') ? 'Твои стены' : ter.name;
      var fa = assess[f];
      var vMap = { win: '▲ Перевес', even: '≈ Равный', risk: '▼ Риск', empty: '⚠ Пусто' };
      var vLbl = isDeploy ? ('<span class="c3tw-verd is-' + fa.verdict + '">' + (fa.good ? '▲ Контра' : vMap[fa.verdict]) + '</span>') : '';
      var canDrop = canPickRegs && pickedReg !== null;
      var canSpellTgt = (!canPickRegs && bt.phase >= 1 && bt.phase <= 3 && bt.mode !== 'ghost');
      var isSpTgt = canSpellTgt && bt.spellTarget === f;
      var headInner = '<b>' + e(B.FLANKS[f].short) + (canDrop ? ' ↪' : (isSpTgt ? ' 🎯' : '')) + '</b><span class="c3tw-ter" title="' + e(ter.desc) + '">' + ter.icon + ' ' + e(terName) + '</span>' + vLbl;
      var head = canPickRegs
        ? '<button type="button" class="c3tw-fhead' + (canDrop ? ' is-target' : '') + '" data-tw="' + (isDeploy ? 'drop' : 'maneuver') + '" data-f="' + f + '">' + headInner + '</button>'
        : (canSpellTgt
          ? '<button type="button" class="c3tw-fhead' + (isSpTgt ? ' is-sptgt' : '') + '" data-tw="sp-target" data-f="' + f + '">' + headInner + '</button>'
          : '<div class="c3tw-fhead">' + headInner + '</div>');
      var eList = bt.eRegs.filter(function(r) { return r.flank === f; });
      var pList = bt.pRegs.filter(function(r) { return r.flank === f; });
      var evHere = (bt.lastEvents || []).filter(function(ev) { return ev.flank === f; }).slice(0, 3);
      var mid = evHere.length
        ? evHere.map(function(ev) { return '<span class="c3tw-fx' + (ev.kind === 'rout' ? ' is-rout' : (ev.side === 'e' ? ' is-e' : '')) + '">' + e(ev.text) + '</span>'; }).join('')
        : '<span class="c3-bmuted">⚔</span>';
      return '<div class="c3tw-col' + (bt.pendingWing === f ? ' is-press' : '') + (isSpTgt ? ' is-sptgt' : '') + (canDrop ? ' is-drop' : '') + '">' +
        head +
        '<div class="c3tw-stack">' + (eList.length ? eList.map(function(r) { return regHtml(r, false); }).join('') : '<div class="c3tw-empty">Пусто</div>') + '</div>' +
        '<div class="c3tw-mid">' + flankVfxHtml(f) + mid + '</div>' +
        '<div class="c3tw-stack">' + (pList.length ? pList.map(function(r) { return regHtml(r, canPickRegs); }).join('') : '<div class="c3tw-empty">Фланг пуст</div>') + '</div>' +
      '</div>';
    }).join('');

    var stanceBadge = bt.heroStance && bt.heroStance !== 'normal' && D.HERO_STANCES[bt.heroStance]
      ? ' · ' + D.HERO_STANCES[bt.heroStance].icon + ' ' + e(D.HERO_STANCES[bt.heroStance].name) : '';
    var eqObj = bt.siegeEngine && D.SIEGE_ENGINES ? D.SIEGE_ENGINES[bt.siegeEngine] : null;
    var siegeBadge = eqObj ? (' · ' + eqObj.icon + ' ' + e(eqObj.name)) : (bt.hasRam ? ' · 💥 Таран' : '');
    var seasonBadge = bt.season ? (' · ' + bt.season.icon + ' ' + e(bt.season.name)) : '';
    var motivBadge = bt.motivated ? ' · 🔥 Настрой' : '';
    var debtBadge = bt.inDebt > 0 ? ' · <span class="c3-bad">💸 Долг −15 духа</span>' : '';
    var starvBadge = (bt.starving && bt.supplyPick !== 'train') ? ' · <span class="c3-bad">🍞 Голод −10 духа</span>' : '';
    var woundBadge = bt.wound ? (' · <span class="c3-bad">' + bt.wound.icon + ' ' + e(bt.wound.name) + '</span>') : '';
    var oathBadge = bt.oathBroken ? ' · <span class="c3-bad">💔 Присяга −20 духа</span>' : '';
    var fsBadge = bt.focusBreach ? ' · <span class="c3-ok">⚡ Прорыв фокуса +15 духа</span>' : '';
    var tradBadge = bt.tradCount > 0 ? (' · <span class="c3-ok">🏛 Традиции +' + bt.tradMorale + ' духа</span>') : '';
    var hasteBadge = bt.hasHaste ? ' · <span class="c3-ok">⚡ Ветер +10%</span>' : '';
    var relChips = [];
    (bt.fieldRelics || []).forEach(function(rid) {
      var rm = rid && D.FIELD_RELICS && D.FIELD_RELICS[rid];
      if (rm) relChips.push(rm.icon + ' ' + rm.name + (bt.relicAwakened ? ' ✦' : ''));
    });
    (bt.fieldSets || []).forEach(function(sid) {
      var st = D.FIELD_RELIC_SETS && D.FIELD_RELIC_SETS[sid];
      if (st) relChips.push(st.icon + ' ' + st.name);
    });
    if (bt.livingRelics) {
      if (bt.livingRelics.shieldWill && !bt.shieldWillUsed) relChips.push('🛡 Щит Воли');
      if (bt.livingRelics.swordDiscipline) relChips.push('⚔ Прорыв +45%');
      if (bt.livingRelics.amuletFocus && !bt.amuletDiscountUsed) relChips.push('💠 Фокус −1✨');
    }
    var relChipsHtml = relChips.length ? ('<div class="c3tw-relchips">' + relChips.map(function(t) { return '<span>' + e(t) + '</span>'; }).join('') + '</div>') : '';
    var ugBadges = chevronsHtml(bt.upgrades);
    var reinfHtml = bt.reinforce ? ('<div class="c3tw-reinf' + (bt.reinforce.arrived ? ' is-in' : '') + '">📯 ' + (bt.reinforce.arrived ? ('Подкрепление: <b>' + e(bt.reinforce.name) + '</b> уже в бою!') : ('Подкрепление: <b>' + e(bt.reinforce.name) + '</b> прибудет в ' + (bt.bpEarlyReinf ? 'Фазе 1 (Братство)' : 'Фазе 2') + ' (+' + bt.reinforce.power + ' силы)')) + '</div>') : '';
    if (bt.reinforce2) {
      reinfHtml += '<div class="c3tw-reinf' + (bt.reinforce2.arrived ? ' is-in' : '') + '">📯 ' + (bt.reinforce2.arrived ? ('2-е подкрепление: <b>' + e(bt.reinforce2.name) + '</b> уже в бою!') : ('2-е подкрепление: <b>' + e(bt.reinforce2.name) + '</b> прибудет в Фазе 3 (+' + bt.reinforce2.power + ' силы)')) + '</div>';
    }
    var citPh = (bt.isCitadel && B.CITADEL_PHASES && bt.phase < 4) ? B.CITADEL_PHASES[Math.max(1, bt.phase)] : null;
    var citHtml = citPh ? ('<div class="c3tw-bossab">👑 Гранд-штурм Цитадели · Фаза ' + Math.max(1, bt.phase) + '/3: ' + citPh.icon + ' <b>' + e(citPh.name) + '</b> — ' + e(citPh.desc) + '</div>') : '';
    var cpB = (bt.isCitadel && bt.phase < 4) ? bt.citadelPrep : null, cpP = [];
    if (cpB && cpB.sealed > 0) cpP.push('⛓ блокада ' + cpB.sealed + '/3 (' + cpB.morPen + ' духа' + (cpB.p1Retal ? ', ⚠ Ф1 +12%' : '') + ')');
    if (cpB && cpB.blasted) cpP.push('💣 пролом (⚠ Ф2 +10%)');
    var citPrepHtml = cpP.length ? '<div class="c3tw-reinf is-in">⚔ Подготовка 4/5: ' + cpP.join(' · ') + '</div>' : '';
    var nemHtml = bt.nemesis ? ('<div class="c3tw-bossab">☠ <b>' + e(bt.nemesis.name) + '</b> (ур. ' + bt.nemesis.lvl + ') · ' + bt.nemesis.mutMeta.icon + ' ' + e(bt.nemesis.mutMeta.name) + ' (' + e(bt.nemesis.mutMeta.desc) + ')' + (bt.nemesisExposed ? ' · <span class="c3-ok">👁 Уязвим −20%</span>' : '') + '</div>') : '';
    var bossAbHtml = (bt.bossAbility && !bt.bossAbilityUsed && bt.phase <= 2) ? ('<div class="c3tw-bossab">⚠ Фаза 2 · Командир врага: <b>' + bt.bossAbility.icon + ' ' + e(bt.bossAbility.name) + '</b> (' + e(bt.bossAbility.desc) + ')</div>') : '';
    var eOrdHtml = (bt.lastEnemyOrder && bt.phase > 1 && bt.phase < 4) ? ('<div class="c3tw-bossab">🩸 Приказ врага: <b>' + bt.lastEnemyOrder.icon + ' ' + e(bt.lastEnemyOrder.name) + '</b> — ' + e(bt.lastEnemyOrder.desc) + '</div>') : '';
    var logHtml = bt.log.length ? ('<ul class="c3tw-log">' + bt.log.slice(-4).map(function(line) { return '<li>' + e(line) + '</li>'; }).join('') + '</ul>') : '';
    var confMsg = bt.mode === 'ghost'
      ? 'Дуэль Чести уже идёт! Выход завершит дуэль без побед, <b>0 ОД и 0 потерь армии</b>.'
      : 'Бой уже идёт! Досрочный выход засчитается как <b>Организованный отход</b> (потери 12–18%, ход спишется).';
    var confHtml = confirmExit ? ('<div class="c3tw-confirm">' + confMsg + '<div class="c3-acts"><button type="button" class="demo-btn" data-tw="force-retreat">🏳 Отступить</button><button type="button" class="demo-btn primary" data-tw="stay">⚔ Продолжить</button></div></div>') : '';
    var titlePrefix = bt.mode === 'ghost' ? '👤 Дуэль Чести: ' : (bt.mode === 'convoy' ? '⛓ Засада: ' : (bt.playerWalls ? '🏰 Оборона стен: ' : (bt.mode === 'defense' ? '🛡 Перехват: ' : '⚔ ')));

    var fsTop = (window.ndTgCanFullscreen && window.ndTgCanFullscreen())
      ? '<div class="c3tw-top-acts"><button type="button" class="c3tw-x c3-fs-btn" data-tw="tg-fs" aria-label="Полный экран" title="Полный экран">' + (window.ndTgIsFullscreen && window.ndTgIsFullscreen() ? '🗗' : '⛶') + '</button><button type="button" class="c3tw-x" data-tw="x" aria-label="Закрыть">✕</button></div>'
      : '<button type="button" class="c3tw-x" data-tw="x" aria-label="Закрыть">✕</button>';
    el.innerHTML = '<div class="c3-sheet-card c3tw-card" role="document">' +
      '<div class="c3tw-top">' +
        '<div><div class="c3tw-title">' + titlePrefix + e(bt.mode === 'ghost' ? bt.enemyProfile : n.name) + '</div><div class="c3tw-sub">' + e(D.HERO_NAME[sp]) + stanceBadge + siegeBadge + seasonBadge + motivBadge + debtBadge + starvBadge + woundBadge + oathBadge + fsBadge + tradBadge + hasteBadge + ' vs ' + e(bt.enemyProfile) + ugBadges + '</div></div>' +
        fsTop +
      '</div>' +
      '<div class="c3tw-bop-wrap">' +
        '<div class="c3tw-bop-lbl"><span>Твои силы: <b>' + pSum + '</b></span><span>Баланс ' + bop + '%</span><span>Враг: <b>' + eSum + '</b></span></div>' +
        '<div class="c3tw-bop" aria-label="Доля сил твоей армии" role="progressbar" aria-valuenow="' + bop + '" aria-valuemin="0" aria-valuemax="100"><div class="c3tw-bop-p" style="width:' + bop + '%"></div><div class="c3tw-bop-e"></div></div>' +
      '</div>' +
      relChipsHtml +
      confHtml +
      reinfHtml +
      citHtml +
      citPrepHtml +
      nemHtml +
      bossAbHtml +
      eOrdHtml +
      '<div class="c3tw-phase"><b>' + e(ph.title) + '</b><span>' + e(pickedReg ? 'Выбери фланг ↪ куда перенести полк' : ph.sub) + '</span></div>' +
      (isDeploy ? '<div class="c3tw-intent">👁 Разведка: ' + e(bt.enemyIntent) + '</div>' : '') +
      (bt.bossDuel ? ('<div class="c3tw-boss-banner">' + artImg('boss-' + bt.bossDuel.pad, 'c3tw-boss-pic') + '<div><b>👑 ' + e(bt.bossDuel.name) + '</b><div class="c3tw-boss-line">«' + e(bt.bossDuel.intro) + '»</div></div></div>') : '') +
      (bt.aiPlan && bt.aiPlan.taunt && bt.phase < 4 ? '<div class="c3tw-ai-taunt"><b>🧠 ' + e(bt.nemesis ? bt.nemesis.name : bt.enemyProfile) + ':</b> «' + e(bt.aiPlan.taunt) + '»</div>' : '') +
      arenaStripHtml(bt) +
      '<div class="c3tw-field' + (clashFx ? ' is-clash' : '') + '"' + (choreo ? (' data-choreo="' + e(choreo.kind) + '" data-stage="' + e(choreo.stage) + '" data-tone="' + e(choreo.tone) + '"') : '') + '>' + bgImg + '<div class="c3tw-cols">' + cols + '</div></div>' +
      reserveBoxHtml() +
      logHtml +
      controlsHtml(s) +
    '</div>';
  }

  function finishAndCommit() {
    if (!bt || !bt.outcome || commitRes) return;
    var playedBossHorn = false;
    if (bt.mode === 'ghost') {
      if (bt.bossDuel) {
        commitRes = { ok: true, win: Boolean(bt.outcome.win), losses: {}, attritionPct: 0, firstWin: false, gold: 0 };
        if (bt.outcome.win && window.NDHorizon2 && typeof NDHorizon2.recordBossDuelWin === 'function') {
          var bdw = NDHorizon2.recordBossDuelWin(bt.bossDuel.num, NDC3.getState());
          if (bdw && bdw.ok === false) {
            commitRes.ok = false;
            commitRes.reason = bdw.reason || 'storage_error';
          } else if (bdw) {
            commitRes.firstWin = Boolean(bdw.firstWin);
            commitRes.gold = Number(bdw.gold) || 0;
            if (commitRes.firstWin && NDC3.save) NDC3.save();
            if (commitRes.firstWin && window.NDAudio && NDAudio.foley) { NDAudio.foley('horn'); playedBossHorn = true; }
          }
        }
      } else {
        commitRes = NDC3.act.resolveGhostDuel(bt.hero, bt.outcome, !!bt.externalGhost);
      }
    }
    else if (bt.mode === 'convoy') commitRes = NDC3.act.resolveCaptiveManual(bt.hero, bt.outcome);
    else if (bt.mode === 'defense') commitRes = NDC3.act.engageDefense(bt.hero, bt.faction, bt.outcome);
    else commitRes = NDC3.act.engageManual(bt.hero, bt.node, bt.tactic, bt.outcome);
    if (!commitRes || !commitRes.ok) {
      var errWhy = (commitRes && commitRes.reason) ? commitRes.reason : 'state';
      if (typeof showToast === 'function') showToast('⚠ Бой не зафиксирован', 'Причина: ' + errWhy, 'blood');
      return;
    }
    if (!playedBossHorn) sfx(bt.outcome.win ? 'win' : 'lose');
    tapHaptic(bt.outcome.win ? 'heavy' : 'light');
    if (window.NDAI && typeof NDAI.triggerSpirit === 'function') {
      var evK = bt.mode === 'ghost' ? (bt.outcome.win ? 'ghost_win' : 'battle_lose')
        : (bt.isCitadel && bt.outcome.win ? 'citadel_victory' : (bt.nemesis && bt.outcome.win ? 'nemesis_slain' : (bt.outcome.win ? 'battle_win' : 'battle_lose')));
      NDAI.triggerSpirit(evK, { node: (D.NODES[bt.node] && D.NODES[bt.node].name) || '', enemy: bt.enemyProfile, nemesis: bt.nemesis ? bt.nemesis.name : '', win: Boolean(bt.outcome.win), grade: bt.outcome.grade });
    }
  }

  function startChoreo(pre, kind, opts) {
    clearChoreoTimers();
    if (noMotion() || !bt) { choreo = null; clashFx = false; return; }
    var regDelta = {}, flankActive = [false, false, false];
    (bt.pRegs || []).concat(bt.eRegs || []).forEach(function(r) {
      var prevHp = (pre && pre.hp && pre.hp[r.id] !== undefined) ? pre.hp[r.id] : r.hp;
      var d = r.hp - prevHp;
      if (d !== 0) {
        regDelta[r.id] = d;
        if (r.flank >= 0 && r.flank <= 2) flankActive[r.flank] = true;
      } else if (kind === 'reserve' && opts && opts.flank === r.flank && r.side === 'p') {
        flankActive[r.flank] = true;
      }
    });
    (bt.lastEvents || []).forEach(function(ev) {
      if (ev && ev.flank >= 0 && ev.flank <= 2) flankActive[ev.flank] = true;
    });
    if (opts && typeof opts.flank === 'number' && opts.flank >= 0 && opts.flank <= 2) {
      flankActive[opts.flank] = true;
    }
    if (!flankActive[0] && !flankActive[1] && !flankActive[2]) flankActive = [true, true, true];
    clashFx = true;
    choreo = { kind: kind || 'clash', stage: 'hitstop', tone: (opts && opts.tone) || 'gilt', regDelta: regDelta, flankActive: flankActive };
    choreoTimers.push(setTimeout(function() {
      if (!choreo) return;
      choreo.stage = 'lunge';
      var f1 = el && el.querySelector('.c3tw-field');
      if (f1) f1.setAttribute('data-stage', 'lunge');
    }, 38));
    choreoTimers.push(setTimeout(function() {
      if (!choreo) return;
      choreo.stage = 'impact';
      var f2 = el && el.querySelector('.c3tw-field');
      if (f2) f2.setAttribute('data-stage', 'impact');
    }, 310));
    choreoTimers.push(setTimeout(function() {
      choreo = null; clashFx = false; clearChoreoTimers();
      if (!el) return;
      var fld = el.querySelector('.c3tw-field');
      if (fld) {
        fld.classList.remove('is-clash');
        fld.removeAttribute('data-choreo');
        fld.removeAttribute('data-stage');
        fld.removeAttribute('data-tone');
      }
      el.querySelectorAll('.c3tw-reg.is-hit, .c3tw-reg.is-lunge').forEach(function(x) { x.classList.remove('is-hit', 'is-lunge'); });
      el.querySelectorAll('.c3tw-reg[data-delta]').forEach(function(x) { x.removeAttribute('data-delta'); x.removeAttribute('data-delta-kind'); });
      el.querySelectorAll('.c3tw-vfx').forEach(function(x) { x.remove(); });
    }, 760));
  }

  function triggerClash() {
    startChoreo(null, 'clash', { tone: 'gilt' });
  }

  function onClick(ev) {
    if (ev.target === el) {
      if (bt && bt.phase >= 1 && bt.phase <= 3) { confirmExit = true; render(); return; }
      close(); return;
    }
    var b = ev.target.closest('[data-tw]'); if (!b || b.disabled || !bt) return;
    var act = b.dataset.tw, s = NDC3.getState();
    if (act === 'tg-fs') { if (window.ndTgToggleFullscreen) window.ndTgToggleFullscreen(); render(); return; }
    if (act === 'x') {
      if (bt.phase >= 1 && bt.phase <= 3) { clearChoreo(); confirmExit = !confirmExit; render(); return; }
      close(); return;
    }
    if (act === 'close') { close(); return; }
    if (act === 'forge-repair' && bt && bt.faction >= 0 && window.NDAI && typeof NDAI.openForgeModal === 'function') {
      var spF = SPH[bt.faction], ndNm = (D.NODES[bt.node] && D.NODES[bt.node].name) || '';
      var facName = (D.FACTIONS[bt.faction] && D.FACTIONS[bt.faction].name) || '';
      var allCards = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []).filter(function(c) { return c && !c.trad; });
      var fCards = allCards.filter(function(c) { return D.SPHERE_OF_STAT[c.stat] === spF; });
      fCards.sort(function(a, b) { return (a.streak || 0) - (b.streak || 0); });
      var tgtC = fCards[0] || allCards[0] || null;
      if (!tgtC) {
        if (typeof showToast === 'function') showToast('⚒ Нет привычек для перековки', 'Сначала создай карточку в Колоде', 'save');
        return;
      }
      var openedForge = NDAI.openForgeModal(tgtC.id, { mode: 'repair', battleCtx: 'Поражение у «' + ndNm + '» против «' + facName + '»' });
      if (openedForge !== false) close();
      return;
    }
    if (act === 'stay') { clearChoreo(); confirmExit = false; render(); return; }
    if (act === 'force-retreat') {
      clearChoreo();
      confirmExit = false;
      pickedReg = null;
      bt.phase = 3;
      B.stepPhase(bt, 'retreat');
      finishAndCommit();
      render(); return;
    }
    if (act === 'pick' && (bt.phase === 0 || (bt.phase === 2 && !bt.reserve && bt.maneuverLeft > 0))) {
      clearChoreo();
      var id = b.dataset.id;
      pickedReg = (pickedReg === id) ? null : id;
      tapHaptic('light'); render(); return;
    }
    if (act === 'drop' && bt.phase === 0 && pickedReg) {
      var fl = parseInt(b.dataset.f, 10);
      if (B.moveRegiment(bt, pickedReg, fl)) { pickedReg = null; tapHaptic('light'); sfx('move'); render(); }
      return;
    }
    if (act === 'maneuver' && bt.phase === 2 && pickedReg) {
      clearChoreo();
      var mfl = parseInt(b.dataset.f, 10);
      var mRes = B.maneuverFlank(bt, pickedReg, mfl);
      if (mRes && mRes.ok) { confirmExit = false; pickedReg = null; tapHaptic('medium'); sfx('move'); render(); }
      return;
    }
    if (act === 'to-res' && bt.phase === 0 && pickedReg) {
      if (B.setReserve(bt, pickedReg)) { pickedReg = null; tapHaptic('light'); sfx('move'); render(); }
      return;
    }
    if (act === 'clear-res' && bt.phase === 0) {
      if (B.clearReserve(bt, 1)) { tapHaptic('light'); sfx('move'); render(); }
      return;
    }
    if (act === 'deploy-res' && bt.phase === 2) {
      var dfl = parseInt(b.dataset.f, 10);
      var preRes = snapshotBattle(bt);
      var dRes = B.deployReserve(bt, dfl);
      if (dRes && dRes.ok) { confirmExit = false; pickedReg = null; startChoreo(preRes, 'reserve', { flank: dfl, tone: 'gilt' }); tapHaptic('heavy'); sfx('horn'); render(); }
      return;
    }
    if (act === 'supply' && bt.phase === 0) {
      B.pickSupply(bt, b.dataset.sp);
      tapHaptic('light'); sfx('move'); render(); return;
    }
    if (act === 'preset' && bt.phase === 0) {
      pickedReg = null;
      B.applyPreset(bt, b.dataset.p);
      tapHaptic('light'); sfx('move'); render(); return;
    }
    if (act === 'banner' && bt.phase === 0) {
      var bnId = b.dataset.bn;
      var tgtId = pickedReg || (bt.bannerPick && bt.bannerPick.regId) || (bt.pRegs[0] && bt.pRegs[0].id);
      if (bt.bannerPick && bt.bannerPick.bannerId === bnId && bt.bannerPick.regId === tgtId) B.assignBanner(bt, tgtId, null);
      else B.assignBanner(bt, tgtId, bnId);
      tapHaptic('light'); sfx('move'); render(); return;
    }
    if (act === 'ability' && bt.phase >= 1 && bt.phase <= 3 && !bt.abilityUsed) {
      var preAb = snapshotBattle(bt);
      var abRes = B.useAbility(bt);
      if (!abRes || !abRes.ok) return;
      confirmExit = false;
      var abFlank = (abRes.events && abRes.events[0] && typeof abRes.events[0].flank === 'number') ? abRes.events[0].flank : bt.spellTarget;
      startChoreo(preAb, 'ability', { flank: abFlank, tone: 'gilt' });
      if (abRes.done) { pickedReg = null; finishAndCommit(); }
      else { sfx('rally'); tapHaptic('heavy'); }
      render(); return;
    }
    if (act === 'sp-target' && bt.phase >= 1 && bt.phase <= 3 && B.setSpellTarget) {
      clearChoreo();
      var stCard0 = el && el.querySelector('.c3tw-card');
      var stTop = stCard0 ? stCard0.scrollTop : 0;
      B.setSpellTarget(bt, Number(b.dataset.f));
      tapHaptic('light'); render();
      var stCard1 = el && el.querySelector('.c3tw-card');
      if (stCard1) stCard1.scrollTop = stTop;
      return;
    }
    if (act === 'spell' && bt.phase >= 1 && bt.phase <= 3 && bt.spellPhase !== bt.phase && B.castBattleSpell) {
      var preSp = snapshotBattle(bt);
      var spRes = B.castBattleSpell(bt, b.dataset.sp);
      if (!spRes || !spRes.ok) return;
      confirmExit = false;
      var spFlank = (typeof spRes.flank === 'number' && spRes.flank >= 0) ? spRes.flank : bt.spellTarget;
      startChoreo(preSp, 'spell', { flank: spFlank, tone: spellTone(b.dataset.sp) });
      if (spRes.done) { pickedReg = null; finishAndCommit(); }
      else { sfx('spell'); tapHaptic('heavy'); }
      render(); return;
    }
    if (act === 'tac' && bt.phase === 0) {
      var pick = b.dataset.i === 'none' ? null : bt.offer[parseInt(b.dataset.i, 10)];
      B.setTactic(bt, pick, s);
      tapHaptic('light'); render(); return;
    }
    if (act === 'auto' && bt.phase === 0) {
      var h = bt.hero, nid = bt.node, tac = bt.tactic, mode = bt.mode, fac = bt.faction, cb = onAutoCb;
      close();
      if (mode === 'ghost') return;
      if (mode === 'convoy') {
        var rConv = NDC3.act.interceptCaptive(h);
        if (rConv && rConv.ok) { sfx(rConv.win ? 'win' : 'lose'); tapHaptic(rConv.win ? 'heavy' : 'light'); }
        return;
      }
      if (mode === 'defense') {
        var rDef = NDC3.act.engageDefense(h, fac, null);
        if (rDef && rDef.ok) { sfx(rDef.win ? 'win' : 'lose'); tapHaptic(rDef.win ? 'heavy' : 'light'); }
        return;
      }
      var res = NDC3.act.engage(h, nid, tac);
      if (res && res.ok && typeof cb === 'function') cb(res);
      return;
    }
    if (act === 'start' && bt.phase === 0) {
      pickedReg = null;
      B.startBattle(bt);
      tapHaptic('medium'); sfx('horn'); render(); return;
    }
    if (act === 'wing') {
      clearChoreo();
      var wing = Number(b.dataset.f);
      if (!B.planWing(bt, wing)) return;
      var wCard0 = el && el.querySelector('.c3tw-card');
      var top = wCard0 ? wCard0.scrollTop : 0;
      tapHaptic('light'); render();
      var wCard1 = el && el.querySelector('.c3tw-card');
      if (wCard1) wCard1.scrollTop = top;
      var active = el && el.querySelector('[data-tw="wing"][aria-pressed="true"]');
      if (active) active.focus({ preventScroll: true });
      return;
    }
    if (act === 'order' && bt.phase >= 1 && bt.phase <= 3) {
      var ord = b.dataset.o;
      var preOrd = snapshotBattle(bt);
      var wingFlank = bt.pendingWing;
      var impact = B.pressImpact(bt, ord);
      var step = B.stepPhase(bt, ord, B.volleyTarget(bt));
      if (!step || !step.ok) return;
      confirmExit = false;
      pickedReg = null;
      if (impact) {
        bt.pressImpact = impact;
        bt.log.push(impactText(impact));
      }
      var chKind = ord === 'rally' ? 'rally' : (ord === 'volley' ? 'volley' : 'clash');
      startChoreo(preOrd, chKind, { flank: wingFlank >= 0 ? wingFlank : -1, tone: ord === 'rally' ? 'fern' : 'gilt' });
      var hasRout = (step.events || []).some(function(x) { return x.kind === 'rout'; });
      if (step.done) finishAndCommit();
      else {
        sfx(ord === 'rally' ? 'rally' : (ord === 'volley' ? 'volley' : (hasRout ? 'rout' : 'clash')));
        tapHaptic(hasRout ? 'heavy' : 'medium');
      }
      render();
    }
  }

  function mountSheet() {
    if (!el) {
      el = document.createElement('div');
      el.id = 'c3TwBattle';
      el.className = 'c3-sheet';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Поле боя Total War');
      el.addEventListener('click', onClick);
      document.body.appendChild(el);
    }
  }

  function open(h, nodeId, onAuto) {
    var s = NDC3.getState(); if (!s) return false;
    if (M.isHeroCaptive && M.isHeroCaptive(s, h)) return false;
    if (s.done || !s.heroes[h] || M.ADJ[s.heroes[h].node].indexOf(nodeId) < 0 ||
        !M.isHostile(s, nodeId) || s.ap[h] < M.nodeCost(s, nodeId, h)) return false;
    var offer = NDC3.act.offer(h);
    var defTac = pickBestTactic(s, h, nodeId, offer);
    var bossCount = (typeof NDC3.bossDefeatedCount === 'function') ? NDC3.bossDefeatedCount() : 0;
    bt = B.createBattle(s, h, nodeId, defTac, offer, { mode: 'assault', bossCount: bossCount });
    pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; clearChoreoTimers(); onAutoCb = onAuto || null;
    mountSheet();
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('battle');
    render();
    if (window.NDAI && typeof NDAI.requestCommanderPlan === 'function') {
      var curBt = bt;
      NDAI.requestCommanderPlan(curBt, function() {
        if (bt !== curBt || !el || bt.phase >= 4) return;
        var card0 = el.querySelector('.c3tw-card'), top0 = card0 ? card0.scrollTop : 0;
        render();
        var card1 = el && el.querySelector('.c3tw-card');
        if (card1) card1.scrollTop = top0;
      });
    }
    return true;
  }

  function openDefense(h, f) {
    var s = NDC3.getState(); if (!s) return false;
    if (!M.canDefendPlan || !M.canDefendPlan(s, h, f) || s.ap[h] < D.C.DEFEND_AP_COST) return false;
    var fc = M.planForecast(s, f);
    var tgtNode = (fc && fc.node >= 0) ? fc.node : s.heroes[h].node;
    var bossCount = (typeof NDC3.bossDefeatedCount === 'function') ? NDC3.bossDefeatedCount() : 0;
    bt = B.createBattle(s, h, tgtNode, null, [], { mode: 'defense', defenseFac: f, bossCount: bossCount });
    pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; clearChoreoTimers(); onAutoCb = null;
    mountSheet();
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('battle');
    render();
    if (window.NDAI && typeof NDAI.requestCommanderPlan === 'function') {
      var curDef = bt;
      NDAI.requestCommanderPlan(curDef, function() {
        if (bt !== curDef || !el || bt.phase >= 4) return;
        var card0 = el.querySelector('.c3tw-card'), top0 = card0 ? card0.scrollTop : 0;
        render();
        var card1 = el && el.querySelector('.c3tw-card');
        if (card1) card1.scrollTop = top0;
      });
    }
    return true;
  }

  function openGhost(h, externalGhost) { // 3.13 + 3.17: Дуэль Чести со своим Призраком или по Печати друга (0 ОД)
    var s = NDC3.getState(); if (!s || s.done || !s.heroes[h]) return false;
    if (M.isHeroCaptive && M.isHeroCaptive(s, h)) return false;
    if (!externalGhost && (!s.gh || s.gh.beaten)) return false;
    var bossCount = (typeof NDC3.bossDefeatedCount === 'function') ? NDC3.bossDefeatedCount() : 0;
    bt = B.createBattle(s, h, s.heroes[h].node, null, [], { mode: 'ghost', externalGhost: externalGhost || null, bossCount: bossCount });
    pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; clearChoreoTimers(); onAutoCb = null;
    mountSheet();
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('battle');
    render();
    return true;
  }

  function openConvoy(h) {
    var s = NDC3.getState(); if (!s || !s.cap || !M.canInterceptCaptive) return false;
    var chk = M.canInterceptCaptive(s, h);
    if (!chk.ok) return false;
    var bossCount = (typeof NDC3.bossDefeatedCount === 'function') ? NDC3.bossDefeatedCount() : 0;
    bt = B.createBattle(s, h, chk.node, null, [], { mode: 'convoy', bossCount: bossCount });
    pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; clearChoreoTimers(); onAutoCb = null;
    mountSheet();
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('battle');
    render();
    return true;
  }

  function close() {
    bt = null; pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; onAutoCb = null;
    clearChoreoTimers();
    if (el) { el.remove(); el = null; }
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('camp');
  }

  function openBossShowdown(h, bossNum) {
    var s = NDC3.getState(); if (!s || s.done || !s.heroes[h]) return false;
    if (M.isHeroCaptive && M.isHeroCaptive(s, h)) return false;
    if (!window.NDHorizon2 || typeof NDHorizon2.getBossGuardSeal !== 'function') return false;
    var seal = NDHorizon2.getBossGuardSeal(bossNum, s);
    var n = seal.bossNum || Math.max(1, Math.min(11, Math.floor(Number(bossNum)) || 1));
    var bossCount = (typeof NDC3.bossDefeatedCount === 'function') ? NDC3.bossDefeatedCount() : 0;
    var terrainsOverride = (Array.isArray(seal.terrains) && seal.terrains.length === 3) ? seal.terrains.slice() : null;
    bt = B.createBattle(s, h, s.heroes[h].node, null, [], { mode: 'ghost', externalGhost: seal, bossCount: bossCount, terrainsOverride: terrainsOverride });
    var bd = window.BossesData && Array.isArray(window.BossesData.BOSSES) ? window.BossesData.BOSSES.filter(function(x) { return x.num === n; })[0] : null;
    bt.bossDuel = {
      num: n,
      name: (bd && bd.name) || seal.pillar || 'Поверенный Тьмы',
      pad: (n < 10 ? '0' : '') + n,
      intro: (bd && bd.dialogues && bd.dialogues.intro) || 'Покажи, чего стоит твоё войско!'
    };
    bt.enemyProfile = seal.pillar || bt.bossDuel.name;
    bt.enemyIntent = 'Гвардия Поверенного Тьмы «' + bt.bossDuel.name + '» · 0 ОД, 0 потерь';
    pickedReg = null; commitRes = null; confirmExit = false; clashFx = false; choreo = null; clearChoreoTimers(); onAutoCb = null;
    mountSheet();
    if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('battle');
    render();
    return true;
  }

  window.NDC3BattleUI = {
    open: open,
    openDefense: openDefense,
    openConvoy: openConvoy,
    openGhost: openGhost,
    openBossShowdown: openBossShowdown,
    pickMvpRegiment: pickMvpRegiment,
    close: close,
    syncFullscreen: function() { if (bt && el) render(); },
    isOpen: function() { return !!el; },
    getBattle: function() { return bt; },
    getChoreo: function() { return choreo; }
  };
})();
