// «Королевство» (3.0 + 3.5 Э1–Э5) — UI вкладки, обвязка шапки/Колоды, планы пороков, бой, приказы/события, живая карта.
(function() {
  'use strict';
  var D = window.NeuroDeckC3Data, M = window.NeuroDeckC3Model;
  if (!D || !M) return;
  var selH = 0, selN = null, tacOpen = null, evSnooze = null, walkT = null;
  var townTab = 'all', modalTownTab = 'army'; // 3.11: вкладки Штаба города (inline default='all', modal default='army')
  var openK = { fac: false, rest: false, log: false, note: false, brief: false, herald: false, social: false }; // раскрытые блоки — выбор игрока; по умолчанию свёрнуты (главное о фракциях — в заголовке блока)
  var hooked = false, pendSig = '', lastChrome = { g: null, left: null }, chronEl = null, battleEl = null, townEl = null, townModal = null, fsEl = null, fsTimer = null, promptEl = null, promptCfg = null, tvSlot = null, tvSlotTown = null, townTreeOpen = false, justBuilt = null, justBuiltT = null, FCS = [];
  var TOWN_SLOTS = {
    body:   [['t7', 24, 46, 24], ['t6', 77, 48, 20], ['hall', 44, 50, 23], ['th', 61, 54, 20], ['t4', 35, 61, 18], ['t5', 73, 62, 20], ['t3', 23, 68, 17], ['t2', 53, 67, 18]],
    mind:   [['t7', 50, 50, 23], ['t6', 77, 52, 19], ['hall', 32, 55, 22], ['th', 63, 59, 22], ['t4', 44, 64, 19], ['t5', 78, 68, 20], ['t3', 27, 72, 18], ['t2', 57, 75, 20]],
    spirit: [['t7', 52, 46, 23], ['t6', 77, 48, 19], ['hall', 35, 50, 21], ['th', 65, 54, 19], ['t4', 48, 59, 19], ['t5', 78, 63, 20], ['t3', 31, 65, 19], ['t2', 61, 68, 19]],
    ties:   [['t7', 43, 47, 23], ['t6', 64, 49, 18], ['th', 26, 52, 20], ['hall', 51, 59, 23], ['t5', 19, 63, 20], ['t4', 37, 66, 19], ['t3', 68, 65, 19], ['t2', 51, 74, 19]]
  };
  var QUEST_TXT = { dq_assault: 'Штурмуй узел на карте' };
  var SPH = D.SPHERES;
  var TONE = { body: 'steel', mind: 'arcane', spirit: 'gilded', ties: 'ec' };
  var HERO_ART = { body: 'broadsword', mind: 'book-pile', spirit: 'lotus', ties: 'trade' };
  var HERO_IMG = { body: 'c3-hero-body', mind: 'c3-hero-mind', spirit: 'c3-hero-spirit', ties: 'c3-hero-ties' };
  var NODE_IMG = { obelisk: 'c3-node-obelisk', camp: 'c3-node-camp', swamp: 'c3-node-swamp', cache: 'c3-node-shrine', lair: 'c3-lair' };
  var TACTIC_IMG = { rush: 'tactic-rush', formation: 'tactic-formation', cunning: 'tactic-cunning' };
  var TOWN_ART = { body: 'anvil', mind: 'bookshelf', spirit: 'church', ties: 'coins-pile' };
  var TYPE_ART = { obelisk: 'magic-gate', mine: 'gold-mine', camp: 'watchtower', bastion: 'guarded-tower', cache: 'cut-diamond', swamp: 'swamp', lair: 'crowned-skull' };
  var TYPE_NAME = { town: 'Город', mine: 'Шахта', camp: 'Застава нейтралов', bastion: 'Оплот порока', cache: 'Тайник', swamp: 'Топь', lair: 'Цитадель пороков', path: 'Дорога', obelisk: 'Обелиск' };
  var FAC_LETTER = ['Л', 'Р', 'У', 'О'];
  var REASON = { away: 'Герой не в своём городе', lost: 'Город потерян', pool: 'Пул недели исчерпан', gold: 'Не хватает золота', res: 'Не хватает ресурса', nodwelling: 'Нужно жилище', built: 'Уже построено', prereq: 'Не выполнены условия', max: 'Максимальный уровень', day: 'Одна стройка в день на город', captive: 'Герой в плену' };

  function e(t) { return (typeof esc === 'function') ? esc(String(t)) : String(t).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tapHaptic(kind) { try { if (typeof haptic === 'function') haptic(kind); } catch (err) {} }
  function adjSeen(s, i) { return s.heroes.some(function(h) { return h.node === i || M.ADJ[h.node].indexOf(i) >= 0; }); }
  function visible(s, i) { return s.seen.charAt(i) === '1' || adjSeen(s, i); }
  function artImg(id, cls) { return (typeof window.art === 'function' && window.art.img) ? window.art.img(id, cls) : ''; }
  function nodeArtId(n) { return (n.type === 'town' || n.type === 'mine' || n.type === 'bastion') ? ('c3-' + n.type + '-' + n.sphere) : (NODE_IMG[n.type] || ''); }
  function medal(art, tone, cls) { return '<span class="nd-medal tone-' + tone + (cls ? ' ' + cls : '') + '" aria-hidden="true" style="--art:url(../img/gameicons/' + art + '.svg)"></span>'; }
  function medalArt(artId, fallbackIcon, tone, cls) {
    var img = artId ? artImg(artId, 'c3-mimg') : '';
    if (img) return '<span class="nd-medal has-img tone-' + tone + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + img + '</span>';
    return medal(fallbackIcon, tone, cls);
  }
  function unitIcon(k) { return artImg('unit-' + k, 'c3-uimg') || D.UNITS[k].icon; }
  function bossPad(num) { return (num < 10 ? '0' : '') + num; }
  function armyLine(a, s, h) {
    var ks = D.UNIT_KEYS.filter(function(k) { return k === 't1' || (a[k] || 0) > 0; });
    return ks.map(function(k) {
      var vet = (s && h >= 0 && M.unitVet) ? M.unitVet(s, h, k) : null;
      var star = (vet && vet.rank > 0) ? ' <span class="c3-vet v-' + vet.rank + '">' + vet.stars + '</span>' : '';
      var tip = D.UNITS[k].name + (vet && vet.xp > 0 ? (' · ' + vet.name + (vet.stars ? ' ' + vet.stars : '') + ' (' + vet.xp + ' XP)') : '');
      return '<span class="c3-upill" title="' + e(tip) + '">' + unitIcon(k) + ' ' + (a[k] || 0) + star + '</span>';
    }).join(' · ');
  }
  function resChips(s) {
    var upk = (M.armyUpkeep && M.armyUpkeep(s)) || 0;
    var upkChip = upk > 0 ? '<span class="c3-chip c3-upk' + (s.deb > 0 ? ' is-debt' : '') + '" title="Ежедневное жалование элите t3–t7 (Ярмарка снижает до −30%)">💸 <b>−' + upk + '</b>/д</span>' : '';
    return '<span class="c3-chip" title="Золото">💰 <b>' + s.res.g + '</b></span>' + upkChip + SPH.map(function(sp) {
      var k = D.RES_KEY[sp]; return '<span class="c3-chip" title="' + e(D.RES_NAME[k]) + '">' + D.RES_ICON[k] + ' <b>' + s.res[k] + '</b></span>';
    }).join('');
  }
  function ratioTxt(r) { return isFinite(r) ? '×' + r.toFixed(2) : '∞ (без охраны)'; }
  function check(s, fn) { var c = JSON.parse(JSON.stringify(s)); return fn(c); }
  var sheetPrevFocus = {};
  function saveSheetFocus(key) {
    var ae = document.activeElement;
    if (ae && ae !== document.body && typeof ae.focus === 'function') sheetPrevFocus[key] = ae;
  }
  function restoreSheetFocus(key) {
    var prev = sheetPrevFocus[key];
    delete sheetPrevFocus[key];
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      try { prev.focus({ preventScroll: true }); } catch (e0) { try { prev.focus(); } catch (e1) {} }
    }
  }
  function focusFirstIn(el) {
    if (!el) return;
    var b = el.querySelector('button:not([disabled]), input:not([disabled]), [tabindex="0"]');
    if (b) { try { b.focus({ preventScroll: true }); } catch (e0) { try { b.focus(); } catch (e1) {} } }
  }
  function copyPromptCode(v, inp, okTitle, okBody, done) {
    var finish = function(ok) {
      if (typeof showToast === 'function') showToast(ok ? okTitle : '📋 Выдели код вручную', ok ? okBody : 'Буфер недоступен — скопируй код из поля выше', 'save');
      if (done) done(ok ? '' : 'Не удалось скопировать автоматически — выдели и скопируй код выше');
    };
    var fallback = function() {
      var ok = false, ta = null;
      try {
        if (inp && inp.isConnected && inp.select) { inp.focus(); inp.select(); ok = Boolean(document.execCommand('copy')); }
        else { ta = document.createElement('textarea'); ta.value = v; ta.style.cssText = 'position:fixed;opacity:0;left:-9999px'; document.body.appendChild(ta); ta.select(); ok = Boolean(document.execCommand('copy')); ta.remove(); }
      } catch (e0) { if (ta) ta.remove(); }
      finish(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(function() { finish(true); }, fallback);
    else fallback();
  }
  function ownedShortestPath(s, fromN, toN) {
    if (fromN === toN) return [fromN];
    var q = [fromN], prev = {}; prev[fromN] = -1;
    while (q.length) {
      var u = q.shift(), nbrs = (M.ADJ && M.ADJ[u]) || [];
      for (var i = 0; i < nbrs.length; i++) {
        var v = nbrs[i];
        if (prev[v] !== undefined || s.own.charAt(v) !== '1') continue;
        prev[v] = u;
        if (v === toN) {
          var path = [v], cur = u;
          while (cur >= 0) { path.push(cur); cur = prev[cur]; }
          return path.reverse();
        }
        q.push(v);
      }
    }
    return null;
  }

  function nodeHtml(s, n, reach) {
    var vis = visible(s, n.id), owner = s.own.charAt(n.id), hostile = vis && M.isHostile(s, n.id);
    var here = []; s.heroes.forEach(function(h, i) { if (h.node === n.id) here.push(i); });
    var fo = M.facOf(owner), sieged = n.type === 'town' && s.sg[SPH.indexOf(n.sphere)] > 0;
    var cls = 'c3-node t-' + n.type + (n.sphere ? ' sp-' + n.sphere : '') + (fo >= 0 ? ' is-fac' : '') + (sieged ? ' is-siege' : '') + (owner === '1' ? ' is-own' : '') + (hostile ? ' is-hostile' : '') + (!vis ? ' is-fog' : '') + (selN === n.id ? ' is-sel' : '') + (here.indexOf(selH) >= 0 ? ' is-active' : '');
    var inner, label = vis ? n.name : 'Неизвестно';
    if (here.length) {
      var top = here.indexOf(selH) >= 0 ? selH : here[0];
      inner = medalArt(HERO_IMG[SPH[top]], HERO_ART[SPH[top]], TONE[SPH[top]], 'c3-hero is-face') + (here.length > 1 ? '<span class="c3-count">' + here.length + '</span>' : '');
      label += ' — ' + here.map(function(i) { return D.HERO_NAME[SPH[i]]; }).join(', ');
    } else if (vis && n.type === 'town') inner = medalArt(nodeArtId(n), TOWN_ART[n.sphere], TONE[n.sphere], 'is-tok');
    else if (vis && n.type === 'mine') inner = medalArt(nodeArtId(n), TYPE_ART.mine, TONE[n.sphere], 'is-tok');
    else if (vis && n.type === 'bastion') inner = medalArt(nodeArtId(n), TYPE_ART.bastion, TONE[n.sphere], 'is-tok');
    else if (vis && n.type === 'obelisk') inner = medalArt(nodeArtId(n), TYPE_ART.obelisk, TONE[n.sphere], (s.ob[SPH.indexOf(n.sphere)] === 2 ? 'c3-done-ob ' : '') + 'is-tok');
    else if (vis && TYPE_ART[n.type]) inner = medalArt(nodeArtId(n), TYPE_ART[n.type], 'iron', 'is-tok');
    else inner = '<span class="c3-dot" aria-hidden="true"></span>';
    if (vis && fo >= 0) { inner += '<span class="c3-fbadge" aria-hidden="true">' + FAC_LETTER[fo] + '</span>'; label += ' — под властью «' + D.FACTIONS[fo].name + '»'; }
    if (hostile) {
      var st = D.STANCES[M.nodeStance(s, n.id)];
      inner += '<span class="c3-stbadge" aria-hidden="true">' + (st && st.icon !== '⚔' ? '⚔' + st.icon : '⚔') + '</span>';
      label += ' — бой' + (st ? ', стойка «' + st.name + '»' : '');
    }
    var hasReachCost = Boolean(vis && reach && reach[n.id] > 0);
    var hasTopRight = hostile || here.length > 1;
    var brUsed = hasReachCost ? 1 : 0;
    function nextBrPos() {
      if (brUsed === 0) { brUsed = 1; return ''; }
      if (!hasTopRight) { hasTopRight = true; return ' style="bottom:auto;top:-4px;right:-4px"'; }
      var off = -4 + brUsed * 18; brUsed++;
      return ' style="right:' + off + 'px"';
    }
    if (vis && M.eventAt(s, n.id)) { inner += '<span class="c3-evbadge"' + nextBrPos() + ' aria-hidden="true">!</span>'; label += ' — событие'; }
    var hasTopLeft = false;
    if (vis && M.siegeAt && M.siegeAt(s, n.id)) {
      var psg = M.siegeAt(s, n.id);
      var peq = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[psg.eq || 'ram']) || { icon: '💥', name: 'Таран' };
      inner += '<span class="c3-sbadge" aria-hidden="true">' + (psg.ram ? peq.icon : '⛺') + '</span>';
      hasTopLeft = true;
      label += psg.ram ? (' — осада (' + peq.name + ' готов)') : ' — идёт осада';
    } else if (here.length && M.heroStance) {
      var topH = here.indexOf(selH) >= 0 ? selH : here[0], hst = M.heroStance(s, topH);
      if (hst !== 'normal' && D.HERO_STANCES && D.HERO_STANCES[hst]) {
        inner += '<span class="c3-sbadge" aria-hidden="true">' + D.HERO_STANCES[hst].icon + '</span>';
        hasTopLeft = true;
        label += ' — стойка «' + D.HERO_STANCES[hst].name + '»';
      }
    }
    var bcvN = vis && M.blackConvoyInfo ? M.blackConvoyInfo(s) : null;
    var hasConvoy = Boolean(bcvN && bcvN.node === n.id);
    if (hasConvoy) {
      inner += '<span class="c3-mbadge"' + nextBrPos() + ' aria-hidden="true">🏴</span>';
      label += ' — Чёрный обоз (' + bcvN.left + ' дн.)';
    } else if (vis && M.mercAt && M.mercAt(s, n.id)) {
      inner += '<span class="c3-mbadge"' + nextBrPos() + ' aria-hidden="true">🪙</span>';
      label += ' — полевой лагерь наёмников';
    }
    if (vis && M.nemesisAt && M.nemesisAt(s, n.id)) {
      var nemB = M.nemesisAt(s, n.id);
      inner += '<span class="c3-nembadge' + (hasTopLeft ? ' is-mid' : '') + '" aria-hidden="true">☠</span>';
      label += ' — Немезида «' + nemB.name + '»';
    }
    if (here.length) {
      var wh = here.indexOf(selH) >= 0 ? selH : here[0];
      var capHere = M.captiveInfo ? M.captiveInfo(s) : null;
      var isCapN = !!(capHere && capHere.node === n.id);
      var hwB = M.heroWound && M.heroWound(s, wh);
      var hsB = M.heroSupply && M.heroSupply(s, wh) === 0;
      if (isCapN) {
        inner += '<span class="c3-wbadge is-wound" aria-hidden="true">⛓</span>';
        label += ' — ' + (capHere.h === 1 ? 'Мудрец' : D.HERO_NAME[SPH[capHere.h]]) + ' в плену (конвой, ' + capHere.left + ' дн.)';
      } else if (hwB || hsB) {
        inner += '<span class="c3-wbadge ' + (hwB ? 'is-wound' : 'is-starve') + '" aria-hidden="true">' + (hwB ? '🩸' : '🍞') + '</span>';
        if (hwB) label += ' — ранен (' + hwB.name + ')';
        if (hsB) label += ' — голод обоза';
      }
    }
    if (sieged) { inner += '<span class="c3-fbadge c3-sg"' + nextBrPos() + ' aria-hidden="true">' + s.sg[SPH.indexOf(n.sphere)] + '/' + D.C.SIEGE_WEEKS + '</span>'; label += ' — осада'; }
    if (vis && s.op && s.op.n === n.id && hostile && !s.done) {
      cls += ' is-exp-target';
      label += ' · цель похода';
    }
    if (vis && reach && reach[n.id] > 0) {
      cls += ' is-reachable';
      inner += '<span class="c3-cost" aria-hidden="true">' + reach[n.id] + '</span>';
      label += ' · можно дойти за ' + reach[n.id] + ' ОД';
    }
    var named = vis && (n.type === 'town' || n.type === 'lair' || here.length || selN === n.id || (n.type === 'bastion' && hostile));
    if (named) {
      var nlbl = n.type === 'lair' ? 'Цитадель' : (n.type === 'bastion' && selN !== n.id ? D.FACTIONS[SPH.indexOf(n.sphere)].name : n.name);
      inner += '<span class="c3-nlabel' + ((n.y >= 85 || (n.type === 'bastion' && n.y < 50)) ? ' is-top' : '') + '" aria-hidden="true">' + e(nlbl) + '</span>';
    }
    return '<button type="button" class="' + cls + '" data-c3="select" data-n="' + n.id + '" style="left:' + n.x + '%;top:' + n.y + '%" aria-label="' + e(label) + '"' + (!vis ? ' aria-disabled="true"' : '') + '>' + inner + '</button>';
  }
  // Координаты в системе карты, орнамент не перехватывает выбор узлов.
  function compassRose() {
    var ticks = '';
    for (var i = 0; i < 32; i++) ticks += '<path transform="rotate(' + i * 11.25 + ')" d="M0 -46v' + (i % 4 ? '1.1' : '2.2') + '"/>';
    return '<g class="c3-compass" transform="translate(50 50)"><circle r="46"/><circle r="45.4"/>' + ticks +
      '<path d="M0 -22L3 -3 22 0 3 3 0 22 -3 3 -22 0 -3 -3Z M-11 -11L0 -6 11 -11 6 0 11 11 0 6 -11 11 -6 0Z"/></g>';
  }
  var atlasRose = compassRose();
  function terrainHtml(s) {
    var out = '', q = [['body', 0, 50], ['mind', 0, 0], ['spirit', 50, 0], ['ties', 50, 50]];
    q.forEach(function(r) { out += '<rect class="c3-q c3-q-' + r[0] + '" x="' + r[1] + '" y="' + r[2] + '" width="50" height="50"/>'; });
    out += atlasRose + '<path class="c3-axis" d="M50 0 V100 M0 50 H100"/>';
    [15, 29, 43].forEach(function(r) { out += '<circle class="c3-ring" cx="50" cy="50" r="' + r + '"/>'; });
    var roads = '', cased = '';
    D.EDGES.forEach(function(ed) {
      var va = visible(s, ed[0]), vb = visible(s, ed[1]);
      if (!va && !vb) return;
      var a = D.NODES[ed[0]], b = D.NODES[ed[1]], own = s.own.charAt(ed[0]) === '1' && s.own.charAt(ed[1]) === '1';
      var d = 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y;
      cased += '<path d="' + d + '"/>';
      roads += '<path class="c3-road' + (va && vb ? '' : ' is-dim') + (own ? ' is-own' : '') + '" d="' + d + '"/>';
    });
    var trdLines = '';
    if (Array.isArray(s.trd) && s.trd.length && D.TRADE_ROUTES && M.tradeConnected) {
      D.TRADE_ROUTES.forEach(function(rt) {
        if (s.trd.indexOf(rt.id) < 0 || !M.tradeConnected(s, rt.id)) return;
        var fromN = D.TOWNS[rt.a], toN = D.TOWNS[rt.b];
        var pathT = ownedShortestPath(s, fromN, toN);
        if (!pathT || pathT.length < 2) return;
        var tPts = pathT.map(function(i) { return D.NODES[i].x + ',' + D.NODES[i].y; }).join(' ');
        trdLines += '<polyline class="c3-trdline" data-rt="' + e(rt.id) + '" points="' + tPts + '"/>';
      });
    }
    out += '<g class="c3-roadbg">' + cased + '</g>' + roads + trdLines + kingRoadsHtml(s) + planMarks(s);
    var capM = M.captiveInfo ? M.captiveInfo(s) : null;
    if (capM && capM.route.length > 1) {
      var capPts = capM.route.slice(capM.step);
      if (capPts.length > 1) out += '<polyline class="c3-caproute" points="' + capPts.map(function(i) { return D.NODES[i].x + ',' + D.NODES[i].y; }).join(' ') + '"/>';
    }
    if (selN !== null && visible(s, selN) && s.heroes[selH].node !== selN) {
      var rt = M.travelPreview ? M.travelPreview(s, selH, selN) : M.route(s, selH, selN);
      if (rt) {
        var pts = [s.heroes[selH].node].concat(rt.steps); if (rt.battleNode !== null) pts.push(rt.battleNode);
        if (pts.length > 1) {
          out += '<polyline class="c3-route" points="' + pts.map(function(i) { return D.NODES[i].x + ',' + D.NODES[i].y; }).join(' ') + '"/>';
          if (rt.partial && rt.clickSteps && rt.clickSteps.length) {
            var nowPts = [s.heroes[selH].node].concat(rt.clickSteps);
            out += '<polyline class="c3-route-now" points="' + nowPts.map(function(i) { return D.NODES[i].x + ',' + D.NODES[i].y; }).join(' ') + '"/>';
          }
          for (var si = 0; si < pts.length - 1; si++) {
            var pa = D.NODES[pts[si]], pb = D.NODES[pts[si + 1]], f = pa.type === 'town' ? 0.62 : 0.5;
            var mx = (pa.x + (pb.x - pa.x) * f).toFixed(1), my = (pa.y + (pb.y - pa.y) * f).toFixed(1);
            var stepC = (rt.stepCosts && si < rt.stepCosts.length) ? rt.stepCosts[si] : (rt.battleNode === pb.id && rt.battleCost ? rt.battleCost : M.nodeCost(s, pb.id, selH));
            out += '<g class="c3-step"><circle class="c3-stepbg" cx="' + mx + '" cy="' + my + '" r="2.7"/><text class="c3-steptxt" x="' + mx + '" y="' + my + '">' + stepC + '</text></g>';
          }
        }
      }
    }
    return '<svg class="c3-edges" viewBox="0 0 100 100" aria-hidden="true">' + out + '</svg>';
  }
  function qnamesHtml() {
    var pos = { mind: 'left:1%;top:45%', body: 'left:1%;top:51%', spirit: 'right:1%;top:45%', ties: 'right:1%;top:51%' };
    return SPH.map(function(sp) { return '<span class="c3-qname c3-qn-' + sp + '" style="' + pos[sp] + '" aria-hidden="true">' + e(D.SPHERE_NAME[sp]) + '</span>'; }).join('');
  }
  function legendHtml() {
    return '<div class="c3-legend" aria-hidden="true"><span><i class="c3-lg c3-lg-own"></i>твоё</span><span><i class="c3-lg c3-lg-hostile"></i>враг</span><span><i class="c3-lg c3-lg-fac"></i>под пороком</span><span><i class="c3-lg c3-lg-route"></i>маршрут</span><span><i class="c3-lg c3-lg-fog"></i>туман</span></div>';
  }

  function btn(label, attrs, ok, why) {
    return '<button type="button" class="demo-btn' + (attrs.primary ? ' primary' : '') + '" ' + attrs.data + (ok ? '' : ' disabled') + (!ok && why ? ' title="' + e(why) + '"' : '') + '>' + label + '</button>';
  }
  function costTxt(g, need) {
    var p = [];
    if (g > 0) p.push(g + '💰');
    if (need) Object.keys(need).forEach(function(k) { if (need[k] > 0) p.push(need[k] + D.RES_ICON[k]); });
    return p.join(' ');
  }
  function reqTxt(t, req) {
    if (!req) return '';
    var p = [], sp = SPH[t];
    if (req.dw) p.push(D.DWELLING[req.dw].name);
    if (req.th) p.push('Ратуша ' + req.th);
    if (req.hall) p.push(D.HALL[sp].name + ' ' + req.hall);
    return 'Нужно: ' + p.join(', ');
  }
  function townSfx(kind) {
    try {
      var A = window.NDAudio; if (!A) return;
      if (typeof A.foley === 'function') { A.foley(kind === 'build' ? 'anvil' : 'coin'); return; }
      if (typeof A.tone !== 'function') return;
      if (kind === 'build') {
        A.tone('reward', 196, 0.14, 'triangle', 0.14, 140);
        setTimeout(function() { A.tone('reward', 392, 0.16, 'triangle', 0.14); }, 85);
        setTimeout(function() { A.tone('reward', 523, 0.24, 'triangle', 0.15); }, 170);
      } else {
        A.tone('ui', 330, 0.1, 'triangle', 0.11);
        setTimeout(function() { A.tone('ui', 440, 0.14, 'triangle', 0.12); }, 65);
      }
    } catch (err) {}
  }
  function markBuilt(t, id) {
    justBuilt = t + ':' + id;
    if (justBuiltT) clearTimeout(justBuiltT);
    justBuiltT = setTimeout(function() { justBuilt = null; justBuiltT = null; }, 900);
    townSfx('build');
  }
  function slotMeta(s, t, id) {
    var town = s.towns[t], sp = SPH[t], key = D.RES_KEY[sp], hallInfo = D.HALL[sp], lv = M.townHall(s, t);
    if (id === 'th') {
      var thC = M.townHallCost(s, t), thR = check(s, function(c) { return M.buildTownHall(c, t); });
      return { id: id, icon: '🏛 ', title: 'Ратуша ' + lv + '/3', short: 'Ратуша', sub: thC ? ('доход ' + thC.gold + '💰/д, стены +20') : 'максимум (30💰/д)',
        costStr: thC ? costTxt(thC.g, thC.need) : '', built: lv > 0, done: lv >= D.C.TOWN_HALL_MAX, lv: lv, r: thR, can: lv < D.C.TOWN_HALL_MAX && thR.ok,
        attr: 'data-c3="th" data-town="' + t + '"', pre: '' };
    }
    if (id === 'hall') {
      var hlR = check(s, function(c) { return M.buyHallAt(c, t); });
      return { id: id, icon: '🔨 ', title: hallInfo.name + ' ' + town.hall + '/3', short: hallInfo.name, sub: hallInfo.desc,
        costStr: M.hallCost(s, t) + D.RES_ICON[key], built: town.hall > 0, done: town.hall >= D.C.HALL_MAX, lv: town.hall, r: hlR, can: town.hall < D.C.HALL_MAX && hlR.ok,
        attr: 'data-c3="hall-at" data-town="' + t + '"', pre: '' };
    }
    var dw = D.DWELLING[id], u = D.UNITS[id], done = !!town.dw[id];
    var r = check(s, function(c) { return M.buildDwellingAt(c, t, id); }), c = M.dwellingCost(s, t, id), pre = M.dwellingPrereq(s, t, id) ? reqTxt(t, dw.req) : '';
    return { id: id, icon: unitIcon(id) + ' ', title: dw.name, short: dw.name, sub: u.name + ' (сила ' + u.power + (id === 't7' ? ', 1/2 нед.' : '') + ')',
      costStr: costTxt(c.g, c.need), built: done, done: done, lv: done ? 1 : 0, r: r, can: !done && r.ok,
      attr: 'data-c3="dw-at" data-town="' + t + '" data-t="' + id + '"', pre: pre };
  }
  function builtCountOf(s, t) {
    var town = s.towns[t], n = (M.townHall(s, t) > 0 ? 1 : 0) + (town.hall > 0 ? 1 : 0);
    D.DWELLING_KEYS.forEach(function(k) { if (town.dw[k]) n++; });
    return n;
  }
  function townStageHtml(s, h, t, here, isModal) {
    var town = s.towns[t], sp = SPH[t], rec = M.recommendBuild(s, t), slots = TOWN_SLOTS[sp] || [];
    var baseImg = artImg('town-base-' + sp, 'c3-tvimg') || artImg('town-view-' + sp, 'c3-tvimg');
    var hasLayerArt = typeof window.art === 'function' && window.art.has && window.art.has('town-base-' + sp);
    var builtN = builtCountOf(s, t), activeSlot = (tvSlotTown === t) ? tvSlot : null;
    var layers = slots.map(function(sl, idx) {
      var id = sl[0], x = sl[1], y = sl[2], w = sl[3], m = slotMeta(s, t, id);
      var isAdv = !m.done && rec === id, isSel = activeSlot === id, rise = !noMotion() && justBuilt === (t + ':' + id);
      var pool = (id !== 'th' && id !== 'hall') ? (town.pool[id] || 0) : 0;
      var bImg = (m.built && hasLayerArt) ? artImg('town-bld-' + sp + '-' + id, 'c3-tvbld') : '';
      var cls = 'c3-tvslot ' + (m.built ? 'is-built' : 'is-plot') + (m.can ? ' is-can' : '') + (isAdv ? ' is-adv' : '') + (isSel ? ' is-sel' : '') + (rise ? ' is-rise' : '');
      var tag = (m.built && m.can && (id === 'th' || id === 'hall')) ? '<span class="c3-tvtag is-up" aria-hidden="true">▲</span>' : '';
      var inner = m.built ? (bImg || '<span class="c3-tvplot is-done" aria-hidden="true">✓</span>') + tag
        : '<span class="c3-tvplot" aria-hidden="true">' + (m.can ? '+' : '·') + '</span>';
      var st = m.built ? ('left:' + x + '%;top:' + y + '%;width:' + w + '%;z-index:' + (2 + idx)) : ('left:' + x + '%;top:' + Math.max(12, y - 6) + '%;z-index:' + (12 + idx));
      return '<button type="button" class="' + cls + '" data-c3="tv-slot" data-town="' + t + '" data-slot="' + id + '" style="' + st + '" aria-label="' + e(m.title + (m.built ? ' — построено' : (m.can ? ' — можно построить' : ''))) + '">' + inner + '</button>';
    }).join('');
    var hud = '<div class="c3-tvhud"><span class="c3-tvpill">🏰 ' + e(D.HALL[sp].name) + ' · ' + builtN + '/8</span>' +
      (isModal ? '<button type="button" class="c3-tvfull" data-c3="town-close">✕ На карту</button>'
        : '<button type="button" class="c3-tvfull" data-c3="town-open" data-town="' + t + '" title="Открыть экран города">⛶ Город</button>') + '</div>';
    var pop = activeSlot ? slotPopoverHtml(s, h, t, here, activeSlot) : '';
    return '<div class="c3-townview' + (baseImg ? '' : ' is-fallback') + (isModal ? ' is-modal' : '') + '" data-town="' + t + '">' + baseImg + layers + hud + '</div>' + pop;
  }
  function slotPopoverHtml(s, h, t, here, id) {
    var m = slotMeta(s, t, id), town = s.towns[t], acts = '';
    var why = m.done ? 'Максимум' : (m.r.reason === 'prereq' ? m.pre : (REASON[m.r.reason] || ''));
    if (!m.done) acts += btn('🏗 ' + (m.built ? 'Улучшить' : 'Построить') + ' (' + m.costStr + ')', { primary: m.can, data: m.attr }, m.can, why);
    if (m.built && id !== 'th' && id !== 'hall') {
      if (here) {
        var u = D.UNITS[id], pool = town.pool[id] || 0, hr = check(s, function(c) { return M.hire(c, h, id, 1); });
        var hc = costTxt(M.hireGold(s, id, 1, t), M.resNeed(u, 1, t));
        acts += btn(unitIcon(id) + ' Нанять +1 (' + hc + ')', { primary: hr.ok, data: 'data-c3="hire" data-t="' + id + '" data-k="1"' }, hr.ok, pool <= 0 ? REASON.pool : (REASON[hr.reason] || ''));
      } else acts += '<span class="c3-bmuted">Для найма приведи героя в город</span>';
    }
    return '<div class="c3-tvpop" role="region" aria-label="' + e(m.title) + '">' +
      '<div class="c3-tvpop-h"><span>' + m.icon + '<b>' + e(m.title) + '</b></span><button type="button" class="c3-tvpop-x" data-c3="tv-slot-close" aria-label="Закрыть">✕</button></div>' +
      '<div class="c3-bsub">' + e(m.sub) + (!m.done && !m.can && why ? ' · <span class="c3-bad">' + e(why) + '</span>' : '') + '</div>' +
      (acts ? '<div class="c3-acts">' + acts + '</div>' : '') + '</div>';
  }
  function bTreeHtml(s, t) {
    var rec = M.recommendBuild(s, t), order = ['th', 'hall'].concat(D.DWELLING_KEYS);
    var tiles = order.map(function(id) {
      var m = slotMeta(s, t, id), adv = !m.done && rec === id;
      var why = m.done ? 'Построено' : (m.r.reason === 'prereq' ? m.pre : (REASON[m.r.reason] || ''));
      return '<button type="button" class="c3-btile' + (m.done ? ' is-done' : '') + (m.can ? ' is-can' : '') + (adv ? ' is-adv' : '') + '" ' + m.attr + (m.can ? '' : ' disabled') + (why ? ' title="' + e(why) + '"' : '') + '>' +
        '<span class="c3-btop">' + m.icon + '<b>' + e(m.title) + '</b>' + (adv ? '<span class="c3-adv">Совет</span>' : '') + '</span>' +
        '<span class="c3-bsub">' + e(m.sub) + '</span>' +
        '<span class="c3-bcost">' + (m.done ? '✓ готово' : (m.r.reason === 'prereq' && m.pre ? e(m.pre) : e(m.costStr))) + '</span></button>';
    }).join('');
    return '<div class="c3-btree" role="group" aria-label="Постройки города">' + tiles + '</div>';
  }
  function townTabsHtml(cur, withAll, isModal) {
    var tabs = withAll
      ? [['all', 'Все'], ['army', '⚔ Войска'], ['armory', '⚒ Арсенал'], ['power', '🏛 Власть']]
      : [['army', '⚔ Войска'], ['armory', '⚒ Арсенал'], ['power', '🏛 Власть']];
    var scope = isModal ? 'modal' : 'inline';
    return '<div class="c3-ttabs" role="tablist" aria-label="Разделы штаба города">' + tabs.map(function(tb) {
      var on = cur === tb[0];
      return '<button type="button" class="c3-ttab' + (on ? ' is-on' : '') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-c3="town-tab" data-scope="' + scope + '" data-tab="' + tb[0] + '">' + tb[1] + '</button>';
    }).join('') + '</div>';
  }
  function townHtml(s, h, t, here) {
    var town = s.towns[t], lv = M.townHall(s, t), builtDay = M.townBuiltToday(s, t);
    var html = townStageHtml(s, h, t, here, false), acts = '';
    if (s.sg[t] > 0) html += '<div class="c3-dline c3-bad">🏰 Под осадой: доход золота и прирост города −' + Math.round((1 - D.C.SIEGE_TOLL) * 100) + '%</div>' + garrisonOrderHtml(s, t);
    html += '<div class="c3-dline">Доход: <b>' + M.townIncome(s, t) + ' 💰/д</b> · Ратуша ' + lv + '/3 (стены +' + (lv * D.C.TOWN_HALL_DEF) + ') · Стройка дня: ' + (builtDay ? '<span class="c3-ok">✓ 1/1</span>' : '<b>0/1</b>') + '</div>';
    var visU = D.UNIT_KEYS.filter(function(k) { return k === 't1' || town.dw[k] || (town.pool[k] || 0) > 0; });
    html += '<div class="c3-dline">Пул недели: ' + visU.map(function(k) { return '<span class="c3-upill" title="' + e(D.UNITS[k].name) + '">' + unitIcon(k) + ' ' + (town.pool[k] || 0) + '</span>'; }).join(' · ') + '</div>';
    html += townTabsHtml(townTab, true, false);
    var showArmy = townTab === 'all' || townTab === 'army';
    var showArmory = townTab === 'all' || townTab === 'armory';
    var showPower = townTab === 'all' || townTab === 'power';
    if (showArmy) {
      if (here) {
        var ha = check(s, function(c) { return M.hireAll(c, h); });
        acts += btn('⚔ Нанять всех' + (ha.ok ? ' (+' + ha.total + ', ' + ha.cost + '💰)' : ''), { primary: ha.ok, data: 'data-c3="hire-all"' }, ha.ok, 'Нет доступных существ для найма');
        if (M.drillArmy && M.drillCost) {
          var dr = check(s, function(c) { return M.drillArmy(c, h); }), dc = M.drillCost(s), drDone = M.drilledToday(s, h);
          acts += btn(drDone ? '🎖 Муштра ✓' : ('🎖 Муштра (+' + D.C.VET_DRILL_XP + ' XP · ' + dc + '💰)'), { data: 'data-c3="drill"' }, dr.ok, drDone ? 'Муштра уже проведена сегодня' : (REASON[dr.reason] || 'Нужно ' + dc + ' 💰'));
        }
        visU.forEach(function(k) {
          if (k !== 't1' && !town.dw[k]) return;
          var u = D.UNITS[k], n = k === 't1' ? Math.max(1, Math.min(5, town.pool.t1 || 0)) : 1;
          var r = check(s, function(c) { return M.hire(c, h, k, n); });
          var ct = costTxt(M.hireGold(s, k, n, t), M.resNeed(u, n, t));
          acts += btn(unitIcon(k) + ' +' + n + ' (' + ct + ')', { data: 'data-c3="hire" data-t="' + k + '" data-k="' + n + '"' }, r.ok, REASON[r.reason] || '');
        });
        html += '<div class="c3-acts">' + acts + '</div>';
      } else {
        html += '<div class="c3-dline c3-bmuted">🏗 Нажми на площадку в городе или в дереве ниже (1 стройка/день); для найма приведи героя.</div>';
      }
      html += townGarrisonHtml(s, h, t, here);
      html += regimentOathHtml(s, h, here);
    }
    if (showArmory) {
      html += supplyCraftHtml(s, h, here);
      html += armoryHtml(s);
    }
    if (showPower) {
      html += tradeRoutesHtml(s, t);
      html += edictHtml(s, t);
      html += borderPactHtml(s);
      html += ghostSealBoxHtml(s);
      html += bTreeHtml(s, t);
    }
    return html;
  }
  function townModalHtml(s, t) {
    var sp = SPH[t], town = s.towns[t], h = selH, here = M.townAt(s, h) === t, lv = M.townHall(s, t), builtDay = M.townBuiltToday(s, t);
    var roster = D.UNIT_KEYS.map(function(k) {
      var u = D.UNITS[k], unlocked = k === 't1' || !!town.dw[k], pool = town.pool[k] || 0;
      var n = k === 't1' ? Math.max(1, Math.min(5, pool)) : 1;
      var hr = (here && unlocked) ? check(s, function(c) { return M.hire(c, h, k, n); }) : { ok: false };
      var act = unlocked ? (here ? ('data-c3="hire" data-t="' + k + '" data-k="' + n + '"') : '') : ('data-c3="tv-slot" data-town="' + t + '" data-slot="' + k + '"');
      var dis = unlocked ? !hr.ok : false;
      return '<button type="button" class="c3-tvu' + (unlocked ? '' : ' is-lock') + (hr.ok ? ' is-can' : '') + '" ' + act + (dis ? ' disabled' : '') + ' title="' + e(u.name + ' · сила ' + u.power + (unlocked ? ' · пул ' + pool : ' · нужно жилище')) + '">' +
        (artImg('unit-' + k, 'c3-tvuimg') || '<span class="c3-tvuem">' + u.icon + '</span>') +
        '<span class="c3-tvucnt">' + (unlocked ? pool : '🔒') + '</span></button>';
    }).join('');
    var acts = '';
    if (here) {
      var ha = check(s, function(c) { return M.hireAll(c, h); });
      acts += btn('⚔ Нанять всех' + (ha.ok ? ' (+' + ha.total + ', ' + ha.cost + '💰)' : ''), { primary: ha.ok, data: 'data-c3="hire-all"' }, ha.ok, 'Нет доступных существ для найма');
      if (M.drillArmy && M.drillCost) {
        var dr2 = check(s, function(c) { return M.drillArmy(c, h); }), dc2 = M.drillCost(s), drDone2 = M.drilledToday(s, h);
        acts += btn(drDone2 ? '🎖 Муштра ✓' : ('🎖 Муштра (+' + D.C.VET_DRILL_XP + ' XP · ' + dc2 + '💰)'), { data: 'data-c3="drill"' }, dr2.ok, drDone2 ? 'Муштра уже проведена сегодня' : (REASON[dr2.reason] || 'Нужно ' + dc2 + ' 💰'));
      }
    } else {
      var tp = M.travelPreview ? M.travelPreview(s, h, D.TOWNS[t]) : M.route(s, h, D.TOWNS[t]);
      var hCap = M.isHeroCaptive && M.isHeroCaptive(s, h);
      var canGo = Boolean(tp && tp.steps && tp.steps.length && !hCap && (tp.canMove !== undefined ? tp.canMove : s.ap[h] >= 1));
      var goWhy = hCap ? REASON.captive : (tp && tp.camp ? 'Герой в лагере' : 'Нет очков движения');
      if (tp && tp.steps && tp.steps.length) acts += btn('➜ Привести героя (' + tp.cost + ' ОД)', { primary: canGo, data: 'data-c3="go" data-n="' + D.TOWNS[t] + '"' }, canGo, goWhy);
    }
    acts += '<button type="button" class="demo-btn" data-c3="town-tree">' + (townTreeOpen ? '▲ Скрыть список' : '🏗 Все постройки (' + builtCountOf(s, t) + '/8)') + '</button>';
    var tabBody = '';
    if (modalTownTab === 'army') {
      tabBody = townGarrisonHtml(s, h, t, here) + regimentOathHtml(s, h, here);
    } else if (modalTownTab === 'armory') {
      tabBody = supplyCraftHtml(s, h, here) + armoryHtml(s);
    } else {
      tabBody = (s.sg[t] > 0 ? garrisonOrderHtml(s, t) : '') + tradeRoutesHtml(s, t) + edictHtml(s, t) + borderPactHtml(s) + ghostSealBoxHtml(s);
    }
    return '<div class="c3-sheet-card c3-towncard" role="document">' +
      '<div class="c3-townhead"><div><div class="c3-sheet-h">🏰 ' + e(D.HALL[sp].name) + ' <span class="c3-dtype">' + e(D.SPHERE_NAME[sp]) + '</span></div>' +
      '<div class="c3-dline">Доход <b>' + M.townIncome(s, t) + ' 💰/д</b> · Ратуша ' + lv + '/3 · Стройка дня: ' + (builtDay ? '<span class="c3-ok">✓ 1/1</span>' : '<b>0/1</b>') + (M.currentSeason ? (' · ' + M.currentSeason(s).icon + ' ' + e(M.currentSeason(s).name)) : '') + '</div></div>' +
      '<div class="c3-stats">' + resChips(s) + '</div></div>' +
      townStageHtml(s, h, t, here, true) +
      '<div class="c3-tvroster" role="group" aria-label="Гарнизон города (7 существ)">' + roster + '</div>' +
      '<div class="c3-acts">' + acts + '</div>' +
      townTabsHtml(modalTownTab, false, true) +
      tabBody +
      (townTreeOpen ? bTreeHtml(s, t) : '') + '</div>';
  }
  function openTown(t) {
    if (t === null || t === undefined) {
      townModal = null;
      if (townEl) { townEl.remove(); townEl = null; restoreSheetFocus('town'); }
      if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('camp');
      return;
    }
    var s = NDC3.getState(); if (!s || !M.townOwned(s, t)) { openTown(null); return; }
    var keepScroll = (townEl && townModal === t) ? townEl.scrollTop : 0;
    var prevTwC = (townEl && townModal === t) ? townEl.querySelector('.c3-towncard') : null;
    var keepCardScroll = prevTwC ? prevTwC.scrollTop : 0;
    var wasNew = !townEl;
    townModal = t;
    if (!townEl) {
      saveSheetFocus('town');
      townEl = document.createElement('div'); townEl.id = 'c3Town'; townEl.className = 'c3-sheet c3-townsheet';
      townEl.setAttribute('role', 'dialog'); townEl.setAttribute('aria-modal', 'true'); townEl.setAttribute('aria-label', 'Город');
      townEl.addEventListener('click', function(ev) {
        if (ev.target === townEl || ev.target.closest('[data-c3="town-close"]')) { openTown(null); return; }
        onClick(ev);
      });
      document.body.appendChild(townEl);
      if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('town');
    }
    townEl.innerHTML = townModalHtml(s, t);
    if (keepScroll > 0) townEl.scrollTop = keepScroll;
    if (keepCardScroll > 0) { var newTwC = townEl.querySelector('.c3-towncard'); if (newTwC) newTwC.scrollTop = keepCardScroll; }
    if (wasNew) focusFirstIn(townEl);
  }
  function obeliskHtml(s, h, k) {
    var sp = SPH[k], st = s.ob[k], left = M.obeliskLeft(s, k), need = D.OBELISK.NEED, html = '<div class="c3-dline">🗿 Обелиск «' + e(D.SPHERE_NAME[sp]) + '»: ';
    if (st === 2) return html + '<span class="c3-ok">ответил — награда получена</span></div>';
    if (st === 0) return html + 'принять испытание — сегодня сделай <b>' + need + '</b> дела сферы «' + e(D.SPHERE_NAME[sp]) + '». Награда: +' + D.OBELISK.RES + ' ' + D.RES_ICON[D.RES_KEY[sp]] + ' и открытая карта.</div><div class="c3-acts">' + btn('🗿 Принять испытание', { primary: true, data: 'data-c3="ob-on"' }, true, '') + '</div>';
    return html + (left > 0 ? 'осталось дел сферы сегодня: <b>' + left + '</b> (испытание сгорит в полночь)' : '<span class="c3-ok">условие выполнено</span>') + '</div><div class="c3-acts">' + btn('🗿 Забрать награду', { primary: true, data: 'data-c3="ob-claim"' }, left === 0, 'Сделай ещё дела сферы') + '</div>';
  }
  function tacticsHtml(s, h, id) {
    var offer = NDC3.act.offer(h), base = M.forecast(s, h, id), fogM = Boolean(base.fogMasked), ST = fogM ? null : D.STANCES[base.stance], CT = ST ? D.TACTICS[ST.counter] : null;
    var capPct = Math.round((D.C.TACTIC_COUNTER_CAP || 0.50) * 100);
    function fxLine(f, kind, rep) {
      var price = kind === 'rush' ? ' · +15% риск' : (kind === 'formation' ? ' · −20%💰, щит элите' : (kind === 'cunning' ? (f.cunningCost === 'sup' ? ' · −1 припас' : ' · 0 XP') : ''));
      if (f.fogMasked) return '<span class="c3-bmuted">исход скрыт (🌫 Туман войны)</span>' + price;
      var cm = M.battleCompareMeta ? M.battleCompareMeta(f) : null;
      var out = f.win ? '<span class="c3-ok">победа ' + ratioTxt(f.ratio) + '</span>'
        : (cm && cm.isTie) ? '<span class="c3-bad">' + (cm.showFrac ? (cm.atkLabel + ' vs ' + cm.defLabel + ' · нужно ≥ ' + cm.needAtk) : ('ничья ' + ratioTxt(f.ratio) + ' · +' + cm.deficit)) + '</span>'
        : '<span class="c3-bad">' + ratioTxt(f.ratio) + ' (−' + (cm ? cm.deficit : Math.max(1, f.def - f.atk + 1)) + ')</span>';
      var lossTxt = f.maskedPreview ? ('потери ~' + Math.max(5, Math.round(f.attritionPct * 100) - 8) + '–' + Math.round(f.attritionPct * 100 + 8) + '%') : (function() {
        var pl = f.previewLosses || {}, parts = [];
        D.UNIT_KEYS.forEach(function(k) { if (pl[k] > 0) parts.push(D.UNITS[k].icon + '−' + pl[k]); });
        var baseL = parts.length ? ('потери: ' + parts.join(' ')) : ('потери ≈ ' + Math.round(f.attritionPct * 100) + '%');
        if (rep && rep.vetRisks && rep.vetRisks.length) {
          var v0 = rep.vetRisks[0];
          baseL += ' <span class="c3-bad">' + (v0.wiped ? '☠ ' : '⚠ ') + e(v0.name) + (v0.stars ? ' ' + e(v0.stars) : '') + ' −' + v0.lost + (rep.vetRisks.length > 1 ? ' (+' + (rep.vetRisks.length - 1) + ')' : '') + '</span>';
        } else if (rep && rep.vetSafe && D.UNIT_KEYS.some(function(k) { return (s.heroes[h].army[k] || 0) > 0 && (k !== 't1' && k !== 't2' || (M.unitVet && M.unitVet(s, h, k).rank >= 1)); })) {
          baseL += ' <span class="c3-ok">✓ ветераны целы</span>';
        } else if (f.eliteAtRisk && f.eliteAtRisk.length) baseL += ' <span class="c3-bad">⚠ элита</span>';
        return baseL;
      })();
      return out + ' · ' + lossTxt + price;
    }
    var cards = offer.map(function(t, i) {
      var T = D.TACTICS[t.kind], rep = M.tacticLossReport ? M.tacticLossReport(s, h, id, t) : null;
      var f = rep ? rep.forecast : M.forecast(s, h, id, t), eff = Math.round((fogM ? (t.p || 0) : f.effP) * 100), cnt = !fogM && f.countered;
      var pic = artImg(TACTIC_IMG[t.kind], 'c3-tacimg');
      var badge = cnt ? ' <span class="c3-tac2x" title="Снимает стойку врага и удваивает эффект (кап ' + capPct + '%)">×2</span>' : '';
      return '<button type="button" class="c3-tac' + (pic ? ' has-art' : '') + (cnt ? ' is-counter' : '') + '" data-c3="tac" data-n="' + id + '" data-i="' + i + '">' + pic + '<span class="c3-tacbody"><span class="c3-tacname">' + T.icon + ' ' + e(T.name) + ' +' + eff + '%' + badge + '</span><span class="c3-tacsrc">' + (t.rank ? 'карточка ранга ' + e(t.rank) : 'нет карточки') + (cnt ? ' · бьёт стойку' : '') + '</span><span class="c3-tacfx">' + fxLine(f, t.kind, rep) + '</span></span></button>';
    }).join('');
    var baseRep = M.tacticLossReport ? M.tacticLossReport(s, h, id, null) : null;
    return '<div class="c3-tactics"><div class="c3-dline">' + (fogM ? 'Выбери тактику (🌫 Туман войны — стойка врага скрыта без разведки):' : ('Выбери тактику (сила — от рангов карточек сферы' + (CT ? '; ответ <b>' + CT.icon + ' ' + e(CT.name) + '</b> даёт ×2' : '') + '):')) + '</div><div class="c3-tacrow">' + cards + '<button type="button" class="c3-tac" data-c3="tac" data-n="' + id + '" data-i="none"><span class="c3-tacbody"><span class="c3-tacname">Без тактики</span><span class="c3-tacsrc">стойка врага действует</span><span class="c3-tacfx">' + fxLine(base, '', baseRep) + '</span></span></button></div></div>';
  }
  function spellBookHtml(s, h, nodeId) {
    if (!s || s.done || !D.SPELLS || !M.mana) return '';
    var mp = M.mana(s), maxMp = M.manaMax ? M.manaMax(s) : (D.C.MANA_MAX || 4), trC = M.traditionCount ? M.traditionCount(s, h) : 0;
    var hasH = M.hasHaste && M.hasHaste(s, h), cap = M.isHeroCaptive && M.isHeroCaptive(s, h);
    var spH = D.SPELLS.haste, spV = D.SPELLS.vision;
    var okH = !cap && !hasH && mp >= (spH ? spH.cost : 1);
    var hostTarget = (nodeId !== null && nodeId >= 0 && visible(s, nodeId) && M.isHostile(s, nodeId)) ? nodeId : -1;
    var okV = !cap && hostTarget >= 0 && mp >= (spV ? spV.cost : 1);
    var whyH = cap ? 'Герой в плену' : (hasH ? 'Уже действует сегодня' : ('Нужна ' + (spH ? spH.cost : 1) + ' ✨ Мана Дисциплины'));
    var whyV = cap ? 'Герой в плену' : (hostTarget < 0 ? 'Выбери враждебный узел на карте' : ('Нужна ' + (spV ? spV.cost : 1) + ' ✨ Мана Дисциплины'));
    var potTag = trC > 0 ? (' · 🏛 +' + Math.round(trC * (D.C.TRAD_SPELL_BONUS || 0.15) * 100) + '%') : '';
    var hint = mp === 0 ? '<div class="c3-bsub">Заряжается от жизни (0 ОД): дела 2+ сфер за день, Помодоро, комбо Гримуара или цель.</div>' : '';
    var isOpen = (openK.spell !== undefined) ? Boolean(openK.spell) : (mp > 0 || hasH);
    return det('spell', '✨ Гримуар похода · <b>' + mp + '/' + maxMp + '</b>' + potTag + (hasH ? ' · ⚡ Ветер' : ''),
      '<div class="c3-spellrow">' +
        '<button type="button" class="c3-spbtn' + (hasH ? ' is-on' : '') + '" data-c3="spell-map" data-sp="haste"' + (okH ? '' : ' disabled title="' + e(whyH) + '"') + '>' +
          '<span>⚡ <b>' + e(spH ? spH.name : 'Попутный ветер') + '</b> (' + (spH ? spH.cost : 1) + '✨)</span>' +
          '<span class="c3-stsub">' + (hasH ? 'Топи 1 ОД · +10% темп сегодня ✓' : 'Топи 1 ОД и +10% флангам сегодня') + '</span></button>' +
        '<button type="button" class="c3-spbtn" data-c3="spell-map" data-sp="vision" data-n="' + hostTarget + '"' + (okV ? '' : ' disabled title="' + e(whyV) + '"') + '>' +
          '<span>👁 <b>' + e(spV ? spV.name : 'Орлиный глаз') + '</b> (' + (spV ? spV.cost : 1) + '✨)</span>' +
          '<span class="c3-stsub">' + (hostTarget >= 0 ? ('На «' + e(D.NODES[hostTarget].name) + '»: разведка и −5% гарн.') : 'Выбери враждебный узел на карте') + '</span></button>' +
      '</div>' + hint, isOpen);
  }
  function chapter1Html(s) {
    if (!s || s.done || !M.chapter1Info) return '';
    var c = M.chapter1Info(s);
    if (!c || c.done) return '';
    if (c.canPick) {
      return '<div class="c3-pact-bar c3-ch1bar" role="region" aria-label="Первая глава кампании">' +
        '<div>📜 <b>Глава 1 · Рубеж «' + e(c.sphereName) + '»</b> — шахта взята! Выбери задачу первой недели (награда: +35💰, +1✨, +2 XP ★):</div>' +
        '<div class="c3-acts">' +
          '<button type="button" class="c3-mini c3-act" data-c3="ch1-pick" data-p="hold">🛡 Удержать рубеж</button>' +
          '<button type="button" class="c3-mini c3-act" data-c3="ch1-pick" data-p="push">⚔ Прорыв к заставе</button>' +
        '</div></div>';
    }
    var goal = c.p === 'push'
      ? ('Возьми любую Заставу или раскрой Обелиск' + ' <button type="button" class="c3-mini" data-c3="pick" data-n="' + c.campId + '">К заставе</button>')
      : ('Удержи шахту до понедельника или отстрой город на серии 2+');
    return '<div class="c3-pact-bar c3-ch1bar" role="status">📜 <b>Глава 1 (' + (c.p === 'push' ? 'Прорыв' : 'Удержание') + '):</b> ' + goal + ' · награда +35💰, +1✨, +2 XP ★</div>';
  }
  function threatDilemmaHtml(s) {
    if (!s || s.done || !M.topThreatDilemma) return '';
    var d = M.topThreatDilemma(s);
    if (!d) return '';
    var th = d.threat, def = d.defense, m = d.march;
    var defActs = '';
    if (def.fortify) {
      var fxShift = def.fortify.afterOut === 'repel' ? 'пробьёт → отбит' : ('порог → ' + (def.fortify.afterThr === Infinity ? '∞' : def.fortify.afterThr));
      var fxTitleD = def.fortify.full ? ('Лимит укреплений на неделю (' + (D.C.PLAN_FX_MAX || 8) + '/' + (D.C.PLAN_FX_MAX || 8) + ')') : ('Нужно ' + def.fortify.cost + ' ' + def.fortify.resIcon);
      defActs += '<button type="button" class="c3-mini c3-act" data-c3="fx" data-n="' + th.node + '"' + (def.fortify.can ? '' : ' disabled title="' + fxTitleD + '"') + '>🛡 Укрепить (−' + def.fortify.cost + def.fortify.resIcon + ' · ' + fxShift + ')</button>';
    }
    if (def.intercept) {
      var ic = def.intercept;
      defActs += '<button type="button" class="c3-mini c3-act" data-c3="defend" data-f="' + th.f + '" data-h="' + ic.hero + '"' + (ic.hasAp ? '' : ' disabled title="Нужен 1 ОД"') + '>' + (ic.wallDefense ? '🏰 Стены' : '⚔ Перехват') + ' (' + ic.pPower + ' vs ' + ic.vPower + ' · ' + ic.apCost + ' ОД)</button>';
    }
    if (!defActs) defActs = '<button type="button" class="c3-mini c3-act" data-c3="pick" data-n="' + th.node + '">👣 Поставить героя на «' + e(th.nodeName) + '»</button>';
    var marchTxt = m.hirePower > 0 ? ('Нанять <b>+' + m.hirePower + '</b> силы за ' + m.hireGold + ' 💰') : (m.targetNode >= 0 ? ('Поход на «' + e(m.targetName) + '» (' + m.distAp + ' ОД)') : 'Усилить армию и идти в наступление');
    var marchBtn = m.hirePower > 0
      ? '<button type="button" class="c3-mini c3-act" data-c3="town-open" data-town="' + m.townIdx + '">🏰 К найму</button>'
      : (m.targetNode >= 0 ? '<button type="button" class="c3-mini c3-act" data-c3="pick" data-n="' + m.targetNode + '">⚔ К цели</button>' : '');
    return '<div class="c3-dilemma" role="region" aria-label="Выбор: оборона или поход">' +
      '<div class="c3-dilemma-h">⚖ <b>Оборона или поход:</b> ' + e(th.facName) + ' → «' + e(th.nodeName) + '» (' + th.power + ' vs ' + th.def + ', <span class="' + (th.out === 'pass' ? 'c3-bad' : 'c3-ok') + '">' + (th.falls ? 'город падёт' : (th.out === 'pass' ? 'пробьёт' : 'на грани')) + '</span>)</div>' +
      '<div class="c3-dilemma-grid">' +
        '<div class="c3-dilemma-col"><span class="c3-dilemma-lbl">🛡 Оборона сейчас</span><div class="c3-acts">' + defActs + '</div></div>' +
        '<div class="c3-dilemma-col"><span class="c3-dilemma-lbl">⚔ Цена отказа (поход)</span><div class="c3-bsub">' + marchTxt + '</div><div class="c3-acts">' + marchBtn + '</div></div>' +
      '</div></div>';
  }
  function heroStanceHtml(s, h) {
    if (!D.HERO_STANCES || !M.heroStance) return '';
    var cur = M.heroStance(s, h), node = s.heroes[h].node, isTown = D.NODES[node].type === 'town', hasFoe = M.adjEnemyFac(s, node) >= 0;
    var isCap = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, h));
    var btns = (D.HERO_STANCE_KEYS || []).map(function(id) {
      var st = D.HERO_STANCES[id], on = cur === id;
      var dis = Boolean(s.done || isCap || (id === 'ambush' && isTown) || (id === 'raid' && !hasFoe));
      var why = s.done ? 'Карта завершена' : (isCap ? 'Герой в плену' : (id === 'ambush' ? 'Засада недоступна в городе' : (id === 'raid' ? 'Встань рядом с владением живой фракции' : '')));
      return '<button type="button" class="c3-stbtn' + (on ? ' is-on' : '') + '" data-c3="hero-st" data-st="' + id + '"' + (dis ? ' disabled title="' + e(why) + '"' : '') + ' aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span>' + st.icon + ' <b>' + e(st.name) + '</b></span><span class="c3-stsub">' + e(st.plus) + '</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>⚑ Стойка армии (0 ОД)</span><span class="c3-bmuted">' + e(D.HERO_STANCES[cur].minus) + '</span></div><div class="c3-stgrid" role="group" aria-label="Стойка армии">' + btns + '</div></div>';
  }
  var ROMAN = ['', 'I', 'II', 'III'];
  function armoryChips(s) {
    if (!D.ARMY_UPGRADES || !M.upgradeLvl) return '';
    var out = [];
    (D.ARMY_UPGRADE_KEYS || []).forEach(function(k) {
      var lv = M.upgradeLvl(s, k);
      if (lv > 0) out.push('<span class="c3-chev lv-' + lv + '" title="' + e(D.ARMY_UPGRADES[k].name + ' ' + ROMAN[lv]) + '">' + D.ARMY_UPGRADES[k].icon + ROMAN[lv] + '</span>');
    });
    return out.length ? ' · ' + out.join(' ') : '';
  }
  function armoryHtml(s) {
    if (!D.ARMY_UPGRADES || !M.upgradeLvl || !M.upgradeCost) return '';
    var discPct = Math.round(D.C.UPG_HALL_DISC * 100 * M.hall(s, 'body'));
    var btns = (D.ARMY_UPGRADE_KEYS || []).map(function(k) {
      var m = D.ARMY_UPGRADES[k], lv = M.upgradeLvl(s, k), cost = M.upgradeCost(s, k);
      var isMax = lv >= D.C.UPG_MAX, can = !isMax && !s.done && cost !== null && s.res.g >= cost;
      var tierLbl = lv > 0 ? (m.tiers[lv - 1] + ' ' + ROMAN[lv]) : '0/3';
      var nextLbl = isMax ? '✓ макс.' : ('→ ' + m.tiers[lv] + ' · ' + cost + ' 💰');
      return '<button type="button" class="c3-armbtn' + (isMax ? ' is-max' : (can ? ' is-can' : '')) + '" data-c3="upgrade" data-ug="' + k + '"' + (can ? '' : ' disabled') + (isMax ? ' title="Максимальный уровень"' : (!can ? ' title="Нужно ' + cost + ' 💰"' : '')) + '>' +
        '<span class="c3-armtop"><span>' + m.icon + ' <b>' + e(m.name) + '</b></span><span class="c3-chev' + (lv > 0 ? ' lv-' + lv : '') + '">' + e(tierLbl) + '</span></span>' +
        '<span class="c3-stsub">' + e(m.desc) + '</span>' +
        '<span class="c3-armcost">' + e(nextLbl) + '</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>⚒ Арсенал войск (за 💰 · 0 ОД)</span><span class="c3-bmuted">' + (discPct > 0 ? 'скидка Кузни −' + discPct + '%' : 'на всю армию') + '</span></div><div class="c3-armgrid" role="group" aria-label="Улучшения снаряжения войск">' + btns + '</div></div>';
  }
  function edictHtml(s, regIdx) {
    if (!D.EDICTS || !M.edictUnlocked) return '';
    var unl = M.edictUnlocked(s, regIdx), cur = M.regionEdict(s, regIdx);
    if (!unl) return '<div class="c3-twbox"><div class="c3-twbox-h"><span>📜 Указ провинции</span><span class="c3-bmuted">закрыт</span></div><div class="c3-bsub">Возьми шахту или 4 узла региона «' + e(D.SPHERE_NAME[SPH[regIdx]]) + '», чтобы издавать указы (0 ОД).</div></div>';
    var btns = (D.EDICT_KEYS || []).map(function(id) {
      var ed = D.EDICTS[id], on = cur === id;
      var riftLock = (regIdx === 2 && id === 'guard' && !on && M.heroTrust && M.heroTrust(s, 2) <= -2);
      var disEd = Boolean(s.done || riftLock);
      var whyEd = s.done ? 'Карта завершена' : 'Раскол Подвижника (≤ −2): указ «Осадное положение» заблокирован';
      return '<button type="button" class="c3-stbtn' + (on ? ' is-on' : '') + '" data-c3="edict" data-r="' + regIdx + '" data-ed="' + (on ? 'none' : id) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + (disEd ? ' disabled title="' + e(whyEd) + '"' : '') + '>' +
        '<span>' + ed.icon + ' <b>' + e(ed.name) + '</b></span><span class="c3-stsub">' + e(riftLock ? 'Заблокировано Расколом Подвижника' : (ed.plus + ' · ' + ed.minus)) + '</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>📜 Указ провинции (0 ОД)</span><span class="c3-bmuted">' + (cur ? 'активен — нажми снова, чтобы снять' : 'выбери 1 из 3') + '</span></div><div class="c3-edgrid" role="group" aria-label="Указ провинции">' + btns + '</div></div>';
  }
  function garrisonOrderHtml(s, t) {
    if (!M.garrisonOrder || !D.GARRISON_ORDERS || s.done || s.sg[t] !== 1) return '';
    var cur = M.garrisonOrder(s, t);
    var btns = (D.GARRISON_ORDER_KEYS || ['hold', 'burn', 'underground']).map(function(id) {
      var gm = D.GARRISON_ORDERS[id], on = cur === id;
      return '<button type="button" class="c3-stbtn' + (on ? ' is-on' : '') + '" data-c3="gar-ord" data-town="' + t + '" data-ord="' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span>' + gm.icon + ' <b>' + e(gm.name) + '</b></span><span class="c3-stsub">' + e(gm.desc) + '</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>🔥 Приказ гарнизону (осада 1/2 · 0 ОД)</span><span class="c3-bmuted">на случай падения</span></div><div class="c3-edgrid" role="group" aria-label="Приказ гарнизону">' + btns + '</div></div>';
  }
  function borderPactHtml(s) {
    if (!M.borderPactInfo || !M.BORDER_PAIRS || s.done) return '';
    var bp = M.borderPactInfo(s);
    if (bp) {
      var aNm = D.SPHERE_NAME[SPH[bp.a]], bNm = D.SPHERE_NAME[SPH[bp.b]];
      var st = bp.active ? '<span class="c3-ok">✓ Братство активно: рубеж 1 ОД, +12% силы, подкрепление в Ф1</span>'
        : ('Выполни оба дела за день · ' + (bp.doneA ? '✓ ' : '○ ') + e(aNm) + ' · ' + (bp.doneB ? '✓ ' : '○ ') + e(bNm));
      return '<div class="c3-twbox"><div class="c3-twbox-h"><span>🤝 Пограничный Пакт</span><span class="c3-bmuted">до пн</span></div><div class="c3-dline">' + st + '</div></div>';
    }
    var btns = M.BORDER_PAIRS.map(function(pr, idx) {
      return '<button type="button" class="c3-stbtn" data-c3="bp-pick" data-pair="' + idx + '"><span>🤝 <b>' + e(D.SPHERE_NAME[SPH[pr[0]]]) + ' + ' + e(D.SPHERE_NAME[SPH[pr[1]]]) + '</b></span><span class="c3-stsub">рубеж 1 ОД, +12% силы, Ф1</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>🤝 Пограничный Пакт (0 ОД · 1×/нед.)</span><span class="c3-bmuted">без перетока ОД</span></div><div class="c3-stgrid" role="group" aria-label="Пограничный Пакт">' + btns + '</div></div>';
  }
  function ghostSealBoxHtml(s) {
    if (!M.encodeGhostSeal || s.done) return '';
    var selCap = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, selH));
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>👤 Печать Призрака (офлайн PvP · 0 ОД)</span><span class="c3-bmuted">0 потерь</span></div>' +
      '<div class="c3-acts"><button type="button" class="c3-mini" data-c3="ghost-copy">📋 Моя Печать</button><button type="button" class="c3-mini" data-c3="ghost-paste"' + (selCap ? ' disabled title="Выбранный герой в плену"' : '') + '>⚔ Дуэль по коду</button></div></div>';
  }
  function bargainStripHtml(s) {
    if (!s || s.done || !D.BARGAINS || !s.brg || !D.BARGAINS[s.brg.id]) return '';
    var bm = D.BARGAINS[s.brg.id];
    var repBtn = '';
    if (s.brg.id === 'estrange') {
      var due = s.brg.due || 100;
      repBtn = ' <button type="button" class="c3-mini" data-c3="brg-repay"' + (s.res.g >= due ? '' : ' disabled title="Нужно ' + due + ' 💰"') + '>💰 Погасить (' + due + '💰 · ' + s.brg.left + 'д)</button>';
    }
    var leftTxt = s.brg.id === 'gloom' ? (' (' + s.brg.left + ' боёв)') : (s.brg.id === 'distract' ? ' (нужна Фокус-осада до пн)' : (' (' + s.brg.left + ' дн.)'));
    return '<div class="c3-debtbar c3-bargainbar" role="status">😈 <b>Сделка «' + e(bm.name) + '»' + leftTxt + ':</b> ' + e(bm.price) + repBtn + '</div>';
  }
  function bargainOfferHtml(s) {
    if (!s || s.done || s.brg || !M.availableBargain) return '';
    var av = M.availableBargain(s);
    if (!av) return '';
    return '<div class="c3-debtbar c3-bargainbar" role="region" aria-label="Сделка с Пороком"><span>😈 <b>Сделка «' + e(av.name) + '»:</b> ' + e(av.offer) + ' · <span class="c3-bmuted">цена: ' + e(av.price) + '</span></span> <button type="button" class="c3-mini" data-c3="brg-accept" data-brg="' + av.id + '">Принять (0 ОД)</button></div>';
  }
  function blackConvoyStripHtml(s) {
    if (!s || s.done || !M.blackConvoyInfo) return '';
    var bc = M.blackConvoyInfo(s);
    if (!bc) return '';
    var p = M.convoyPlan(s, selH), action = 'Подведи героя к обозу';
    if (p) {
      var hero = e(D.HERO_NAME[SPH[p.h]]);
      action = p.need ? (hero + ' · не хватает ' + p.need + ' ОД' + missionLink(p.h)) :
        '<button type="button" class="c3-mini" data-c3="' + (p.cost === 1 ? 'bcv-int' : 'bcv-route') + '" data-h="' + p.h + '" data-n="' + p.node + '">' +
        hero + (p.cost === 1 ? ' · перехватить за 1 ОД' : ' · показать путь (' + (p.cost - 1) + ' + 1 ОД)') + '</button>';
    }
    var next = bc.left > 1 && bc.route[bc.step + 1];
    return '<div class="c3-ghostbar" role="region" aria-label="Чёрный обоз"><span>🏴 <b>Чёрный обоз («' + e(D.NODES[bc.node].name) + '», ' + bc.left + ' дн.):</b> перехват +45💰 +3 рес., иначе +40 Цитадели</span>' +
      (next ? '<span>Завтра · ' + e(D.NODES[next].name) + '</span>' : '') + action + '</div>';
  }
  // Дела из плана на сегодня. Сначала жёсткий срок, затем короткая серия.
  function kingRoadsHtml(s) {
    return M.royalRoads(s).map(function(r) {
      var a = D.NODES[r[0]], b = D.NODES[r[1]], gate = b.type === 'town';
      var cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (gate) {
        if (a.x === b.x) cx += a.x < 50 ? -9 : 9;
        else cy += a.y < 50 ? -9 : 9;
      }
      return '<path class="c3-kingroad' + (gate ? ' is-gate' : '') + '" d="M' + a.x + ' ' + a.y +
        ' Q' + cx + ' ' + cy + ' ' + b.x + ' ' + b.y + '"/>';
    }).join('');
  }
  function mapJump(n, label) {
    return '<button type="button" class="c3-mini" data-c3="pick" data-n="' + n + '">' + e(label) + ' →</button>';
  }
  function frontierHtml(s, h) {
    if (s.done) return '';
    var q = M.frontier(s, h), sp = e(D.SPHERE_NAME[SPH[h]]), town = e(D.NODES[q.town].name);
    var title = 'Рубеж · ' + sp, desc = '', choices = '', jump = '';
    if (!q.held) {
      if (!q.days && !visible(s, q.mine)) return '';
      desc = (q.days ? 'Верни шахту. Развитие сохранено.' : 'Возьми шахту и выполни дела сферы «' + sp + '» в два разных дня.');
      if (visible(s, q.mine)) jump = mapJump(q.mine, 'К шахте');
    } else if (q.ready) {
      var view = M.frontierPreview(s, h);
      var roadText = view.current ? 'До ' + (q.campHeld ? 'заставы' : 'шахты') + ' из города ' +
        view.current + ' → ' + view.after + ' ОД. ' : 'Путь откроется после освобождения города. ';
      var saveText = view.saves.length ? ' Прогноз на неделю · «' + e(D.NODES[view.saves[0]].name) + '» отобьёт атаку.' : '';
      title = town + ' · выбери постройку';
      desc = 'Одна на всю карту. Работает, пока ты удерживаешь шахту.';
      choices = '<div class="c3-choices">' +
        '<button type="button" data-c3="build-front" data-h="' + h + '" data-kind="road"><b>Тракт</b>' + roadText + 'Два тракта и дела обеих сфер за день свяжут города.</button>' +
        '<button type="button" data-c3="build-front" data-h="' + h + '" data-kind="watch"><b>Дозор</b>+' + M.WATCH_BONUS + ' к обороне всех владений области при нападении фракций.' + saveText + '</button></div>';
    } else if (q.built === 'road') {
      title = town + ' · тракт';
      desc = q.home ? 'Из города за 1 ОД до шахты' + (q.campHeld ? ' и заставы.' : '. Возьми заставу для нового пути.') : 'Освободи город, чтобы открыть тракт.';
      if (q.home) {
        var links = M.royalRoads(s).filter(function(r) { return D.NODES[r[1]].type === 'town' && r.indexOf(q.town) !== -1; });
        if (links.length) {
          desc += ' Сегодня за 1 ОД' + links.map(function(r) {
            var to = r[0] === q.town ? r[1] : r[0];
            return ' ' + mapJump(to, D.NODES[to].name);
          }).join('');
        } else {
          desc += ' Дела двух сфер за день связывают их тракты.';
          if (!s.dc[h]) jump = missionLink(h);
        }
      }
    } else if (q.built === 'watch') {
      title = town + ' · дозор';
      desc = '+' + q.watch + ' к обороне владений области. Бонус учтён в прогнозе нападений.';
    } else {
      title += ' · ' + q.days + '/2';
      desc = q.today ? 'Сегодня зачтено. Ещё одно дело этой сферы в другой день откроет тракт или дозор.' :
        'Для тракта или дозора выполни дело сферы «' + sp + '» в два разных дня. Перерыв ничего не сбросит.';
      if (!q.today) jump = missionLink(h);
    }
    return '<div class="c3-front' + (q.ready ? ' is-ready' : '') + '" data-sphere="' + SPH[h] + '">' +
      '<b>' + title + '</b> ' + desc + jump + choices + '</div>';
  }
  function expTitle(p) {
    return p.known ? (D.NODES[p.n].type === 'camp' ? 'Застава ' + GEN[D.NODES[p.n].sphere] : D.NODES[p.n].name) : 'Цель в тумане';
  }
  function expNext(s, p) {
    if (M.isHeroCaptive(s, p.h)) return 'Освободи героя';
    if (p.ready) return p.kind === 'breach' ? 'Готово · защита врага −15%' : 'Готово · +' + M.RAID_GOLD + ' золота за победу';
    return (p.kind === 'breach' ? 'Разведка' : 'Трофеи') + (s.opd ? ' · дело с завтрашнего дня' : ' · следующее дело') + ' · ' + D.SPHERE_NAME[SPH[p.h]];
  }
  function expeditionHtml(s) {
    var p = M.expedition(s);
    if (!p) return '';
    var aim = p.known && (selH !== p.h || selN !== p.n) ?
      '<button type="button" class="c3-mini" data-c3="exp-target">К цели →</button>' : '';
    var link = (!p.ready && !s.opd || p.ready && !s.ap[p.h]) ? missionLink(p.h) : '';
    var rt = p.known && M.travelPreview(s, p.h, p.n);
    var cost = rt ? ' · путь ' + rt.total + ' ОД' : '';
    if (rt && rt.eventNode !== null) cost += ' · остановка у события';
    else if (rt && rt.battleNode !== null && rt.battleNode !== p.n) cost += ' · впереди другой бой';
    else if (rt && rt.total > s.ap[p.h]) cost += ' · не хватает ' + (rt.total - s.ap[p.h]);
    return '<div class="c3-front is-exp" data-sphere="' + SPH[p.h] + '"><b>' + e(D.HERO_NAME[SPH[p.h]]) + ' → ' + e(expTitle(p)) +
      '</b> ' + e(expNext(s,p)) + cost + aim + link +
      '<button type="button" class="c3-mini" data-c3="exp-cancel">Отменить поход</button></div>';
  }
  function planExpHtml(s,h,n) {
    if (s.done || !M.isHostile(s,n) || s.seen.charAt(n) !== '1') return '';
    var p = M.expedition(s);
    if (p) {
      if (p.n !== n) return '';
      var txt = p.h !== h ? 'Поход ведёт другой герой. Если возьмёшь цель, подготовка пропадёт.' :
        p.ready ? 'Подготовка действует на одну попытку, включая ручной бой.' :
        'Можно атаковать сейчас без подготовки. Бонус даст следующее дело сферы «' + e(D.SPHERE_NAME[SPH[h]]) + '»' + (s.opd ? ' начиная с завтрашнего дня.' : '.');
      return '<div class="c3-dline">' + txt + '</div>';
    }
    var before = M.battleParams(s,h,n,null);
    var after = M.battleParams(Object.assign({},s,{op:{h:h,n:n,k:'breach',a:1}}),h,n,null);
    return '<details class="c3-front"><summary>Подготовить поход · 0 ОД</summary>' +
      'Выбери цель до выполнения дела сферы «' + e(D.SPHERE_NAME[SPH[h]]) + '». ' + (s.opd ? 'Следующая подготовка возможна завтра.' : 'Одно дело подготовит одну атаку.') +
      '<div class="c3-choices"><button type="button" data-c3="exp-plan" data-n="' + n + '" data-kind="breach"><b>Разведка</b>−15% к защите врага. Без тактики ' + before.def + ' → ' + after.def + '.</button>' +
      '<button type="button" data-c3="exp-plan" data-n="' + n + '" data-kind="raid"><b>Трофеи</b>+' + M.RAID_GOLD + ' золота за победу</button></div></details>';
  }
  // Одна строка в колоде, приоритет у готового выбора. Ни одна кнопка не закрывает дело.
  function campaignLink(s) {
    if (s.done) return '';
    var p = M.expedition(s), h = -1, title = '';
    for (var i = 0; i < 4; i++) {
      if (M.frontier(s, i).ready) { h = i; title = D.SPHERE_NAME[SPH[i]] + ' · выбери тракт или дозор'; break; }
    }
    if (h < 0 && p) {
      h = p.h;
      title = expTitle(p) + ' · ' + expNext(s,p);
    }
    if (h < 0) {
      for (var j = 0; j < 4; j++) {
        var q = M.frontier(s, j);
        if (q.held && !q.built && !q.today) {
          h = j;
          title = D.SPHERE_NAME[SPH[j]] + ' · дело для рубежа · ' + q.days + '/2';
          break;
        }
      }
    }
    return h < 0 ? '' : '<button type="button" class="c3-campaign-link" data-guide-map="' + h + '" data-sphere="' + SPH[h] +
      '" data-goal="' + (p && p.h === h && p.known && !M.frontier(s,h).ready ? p.n : -1) + '">' + e(title) + ' →</button>';
  }

  function missionCard(h, cid) {
    return NDC3.forgedCards().filter(function(c) {
      return c.due && (cid ? c.id === cid : D.SPHERE_OF_STAT[c.stat] === SPH[h]);
    }).sort(function(a, b) { return b.urgent - a.urgent || a.streak - b.streak || a.id - b.id; })[0];
  }
  function missionLink(h, cid) {
    var c = missionCard(h, cid);
    return c ? '<button type="button" class="c3-mini c3-mission" data-c3="mission" data-id="' + Number(c.id) + '">В колоду · ' + e(c.name) + ' →</button>' : '';
  }
  function rescueHtml(s) {
    var ci = !s.done && !s.fs && M.captiveInfo(s);
    if (!ci || !M.isHostile(s, ci.bastion)) return '';
    var card = missionCard(ci.h);
    return card ? '<button type="button" class="c3-stbtn c3-mission" data-c3="rescue" data-id="' + Number(card.id) + '">' +
      '<b>🔥 Тайный побег · 25 мин · 0 ОД</b><span class="c3-stsub">«' + e(card.name) + '» · ' + e(D.NODES[ci.bastion].name) +
      '. Доведи осаду до конца, чтобы освободить героя. Отмена добавит тень.</span></button>' : '';
  }
  function borderPactStripHtml(s) {
    if (!s || s.done || !M.borderPactInfo) return '';
    var bp = M.borderPactInfo(s);
    if (!bp) return '';
    var lbl = D.SPHERE_NAME[SPH[bp.a]] + ' + ' + D.SPHERE_NAME[SPH[bp.b]];
    var progress = [bp.a, bp.b].map(function(h, i) {
      var done = i ? bp.doneB : bp.doneA;
      return (done ? '✓ ' : '○ ') + e(D.SPHERE_NAME[SPH[h]]) + (done || bp.active ? '' : missionLink(h));
    });
    return '<div class="c3-pact-bar" role="status">🤝 <b>Пакт «' + e(lbl) + '»</b> ' + (bp.active ? '<span class="c3-pact-plus">Боевое братство до пн (+12% силы, рубеж 1 ОД, Ф1)</span>' : ('· оба дела за день' + '<div class="c3-pair"><div>' + progress.join('</div><div>') + '</div></div>')) + '</div>';
  }
  function traitChips(s, h) {
    if (!M.heroTraits || !D.HERO_TRAITS) return '';
    var tr = M.heroTraits(s, h);
    if (!tr.length) return '';
    return ' ' + tr.map(function(id) {
      var m = D.HERO_TRAITS[id];
      return '<span class="c3-trait" title="' + e(m.name + ': ' + m.desc) + '">' + m.icon + ' ' + e(m.name) + '</span>';
    }).join(' ');
  }
  function seasonLineHtml(s) {
    if (!M.currentSeason) return '';
    var se = M.currentSeason(s);
    return '<div class="c3-seasonbar">' + se.icon + ' <b>' + e(se.name) + '</b> — ' + e(se.desc) + '</div>';
  }
  function heroSupplyChip(s, h) {
    if (!M.heroSupply) return '';
    var sup = M.heroSupply(s, h), max = D.C.SUPPLY_MAX || 3;
    if (sup >= max) return '';
    return ' <span class="c3-sup-warn' + (sup === 0 ? ' is-zero' : '') + '" title="Припасы похода: пополняются на своих дорогах или в стойке Лагерь">' +
      (sup === 0 ? '🍞 Голод 0/' + max + ' (−10 духа)' : '🍞 Припасы ' + sup + '/' + max) + '</span>';
  }
  function heroSuppliesChips(s, h) {
    if (!M.heroSupplies || !D.WAR_SUPPLIES) return '';
    var list = M.heroSupplies(s, h);
    if (!list.length) return '';
    return ' ' + list.map(function(id) {
      var sp = D.WAR_SUPPLIES[id];
      return sp ? '<span class="c3-upg-chip" title="' + e(sp.name + ': ' + sp.desc) + '">' + sp.icon + '</span>' : '';
    }).join('');
  }
  function townGarrisonHtml(s, h, t, here) {
    if (!M.townGarrison || !M.townGarrisonPower) return '';
    var gar = M.townGarrison(s, t), gp = M.townGarrisonPower(s, t);
    if (!here && gp <= 0) return '';
    var army = (here && s.heroes[h]) ? (s.heroes[h].army || {}) : {};
    var totalH = 0;
    D.UNIT_KEYS.forEach(function(k) { totalH += (army[k] || 0); });
    var isCapG = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, h));
    var rows = [];
    D.UNIT_KEYS.forEach(function(k) {
      var hc = army[k] || 0, gc = gar[k] || 0;
      if (hc <= 0 && gc <= 0) return;
      var u = D.UNITS[k];
      var isOathLast = Boolean(s.po && s.po.h === h && s.po.tier === k && hc <= 1);
      var canIn = here && !s.done && !isCapG && hc > 0 && totalH > 1 && !isOathLast;
      var canOut = here && !s.done && !isCapG && gc > 0;
      var inTitle = isCapG ? 'Герой в плену' : (isOathLast ? 'Последний отряд присягнувшего полка нельзя сдать в гарнизон' : 'Оставить 1 в гарнизоне (−50% жалования)');
      var outTitle = isCapG ? 'Герой в плену' : 'Забрать 1 в армию героя';
      rows.push('<div class="c3-garrow"><span>' + unitIcon(k) + ' <b>' + e(u.name) + '</b> · отряд ' + hc + ' / гарнизон ' + gc + '</span>' +
        (here ? '<span>' +
          '<button type="button" class="c3-mini" data-c3="gar-in" data-t="' + t + '" data-tier="' + k + '"' + (canIn ? '' : ' disabled') + ' title="' + e(inTitle) + '">→ Гарн.</button> ' +
          '<button type="button" class="c3-mini" data-c3="gar-out" data-t="' + t + '" data-tier="' + k + '"' + (canOut ? '' : ' disabled') + ' title="' + e(outTitle) + '">← Взять</button>' +
        '</span>' : '') + '</div>');
    });
    var defAdd = Math.round(gp * (D.C.GARRISON_DEF_MULT || 0.6));
    return '<div class="c3-garbox"><div class="c3-twbox-h"><span>🏰 Гарнизон города (−50% жалования, 0 ОД)</span><span class="c3-bmuted">' +
      (gp > 0 ? 'сила ' + gp + ' (+' + defAdd + ' к стенам)' : 'пуст') + '</span></div>' +
      (rows.length ? rows.join('') : '<div class="c3-bsub">Паркуй дорогую элиту между походами — содержание в городе вдвое дешевле.</div>') + '</div>';
  }
  function heroRpgChips(s, h) {
    var out = '';
    var w = M.heroWound ? M.heroWound(s, h) : null;
    if (w) out += ' <span class="c3-sup-warn is-zero" title="' + e(w.desc + ' · лечится ' + w.need + ' делами сферы или за ' + D.C.WOUND_HEAL_GOLD + ' 💰 в городе') + '">' + w.icon + ' ' + e(w.name) + ' (' + w.d + 'д)</span>';
    var sc = M.heroScar ? M.heroScar(s, h) : null;
    if (sc && D.HERO_SCARS && D.HERO_SCARS[sc]) {
      var sm = D.HERO_SCARS[sc];
      out += ' <span class="c3-upg-chip" title="' + e(sm.name + ': ' + sm.desc) + '">' + sm.icon + ' ' + e(sm.name.replace('Шрам ', '')) + '</span>';
    }
    var sp = M.heroSpec ? M.heroSpec(s, h) : null;
    if (sp && D.HERO_SPECS && D.HERO_SPECS[SPH[h]] && D.HERO_SPECS[SPH[h]][sp]) {
      var spm = D.HERO_SPECS[SPH[h]][sp];
      out += ' <span class="c3-upg-chip" title="' + e(spm.name + ': ' + spm.desc) + '">' + spm.icon + ' ' + e(spm.name) + '</span>';
    }
    var po = M.regimentOath ? M.regimentOath(s) : null;
    if (po && po.h === h) {
      out += ' <span class="' + (po.miss > 0 ? 'c3-sup-warn is-zero' : 'c3-upg-chip') + '" title="' + e('Присяга полка ' + D.UNITS[po.tier].name + ' делу «' + po.cname + '»') + '">' + (po.miss > 0 ? '💔 Присяга (−20 духа)' : '⚔ Присяга «' + e(po.cname.slice(0, 14)) + '»') + '</span>';
    }
    return out;
  }
  function crisisHtml(s) {
    var cid = M.activeCrisis ? M.activeCrisis(s) : null;
    if (!cid || !D.CRISES || !D.CRISES[cid]) return '';
    var cm = D.CRISES[cid];
    return '<div class="c3-crisisbar">' + cm.icon + ' <b>Кризис карты: «' + e(cm.name) + '»</b> (осталось ' + s.crs.left + ' нед.) — ' + e(cm.desc) + '</div>';
  }
  function specPickerHtml(s, h) {
    if (!M.heroSpec || s.done || M.heroSpec(s, h) || !(s.heroes[h].sk >= 1 || s.heroes[h].lvl >= 2) || !D.HERO_SPECS) return '';
    var pair = D.HERO_SPECS[SPH[h]];
    if (!pair) return '';
    return '<div class="c3-specbox"><div class="c3-twbox-h"><span>🎓 Выбор пути полководца (0 ОД)</span><span class="c3-bmuted">на всю карту</span></div>' +
      '<div class="c3-supgrid">' +
      '<button type="button" class="c3-mini" data-c3="choose-spec" data-br="a"><b>' + pair.a.icon + ' ' + e(pair.a.name) + '</b><br><span class="c3-bmuted">' + e(pair.a.desc) + '</span></button>' +
      '<button type="button" class="c3-mini" data-c3="choose-spec" data-br="b"><b>' + pair.b.icon + ' ' + e(pair.b.name) + '</b><br><span class="c3-bmuted">' + e(pair.b.desc) + '</span></button>' +
      '</div></div>';
  }
  function regimentOathHtml(s, h, here) {
    if (!here || !M.regimentOath || !M.unitVet) return '';
    var isCapO = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, h));
    var nrList = M.namedRegiments ? M.namedRegiments(s, h) : [];
    var nrHtml = nrList.length ? ('<div class="c3-dline">🏅 Именные: ' + nrList.map(function(r) { return '<b>«' + e(r.name) + '»</b> (' + e(D.UNITS[r.tier].name) + ', ' + (r.b || 0) + ' боёв)'; }).join(' · ') + '</div>') : '';
    var nameBtn = '';
    if (here && !s.done && M.nameRegiment && (M.namedRegiments ? M.namedRegiments(s).length : 0) < 4) {
      for (var ni = D.UNIT_KEYS.length - 1; ni >= 0; ni--) {
        var nk = D.UNIT_KEYS[ni];
        if ((s.heroes[h].army[nk] || 0) > 0 && M.unitVet(s, h, nk).rank >= 1 && !(M.namedRegimentOf && M.namedRegimentOf(s, h, nk))) {
          nameBtn = '<div class="c3-acts"><button type="button" class="c3-mini" data-c3="name-reg" data-tier="' + nk + '">🏅 Наречь полк ' + e(D.UNITS[nk].name) + ' ★ (0 ОД)</button></div>';
          break;
        }
      }
    }
    var po = M.regimentOath(s);
    if (po) {
      return '<div class="c3-oathbox"><div class="c3-twbox-h"><span>⚔ Присяга полка (0 ОД)</span>' + (s.done ? '' : '<button type="button" class="c3-mini" data-c3="clear-oath">Снять</button>') + '</div>' +
        '<div class="c3-dline">' + unitIcon(po.tier) + ' <b>' + e(D.UNITS[po.tier].name) + '</b> ↔ «<b>' + e(po.cname) + '</b>» · ' +
        (po.miss > 0 ? '<span class="c3-bad">срыв (' + po.miss + '): −20 духа до выполнения!</span>' : '<span class="c3-ok">+10% силы, −50% жалования</span>') + '</div>' + nrHtml + nameBtn + '</div>';
    }
    if (s.done) return nrHtml ? ('<div class="c3-oathbox">' + nrHtml + '</div>') : '';
    var vetTier = null;
    for (var i = D.UNIT_KEYS.length - 1; i >= 0; i--) {
      var tk = D.UNIT_KEYS[i];
      if ((s.heroes[h].army[tk] || 0) > 0 && M.unitVet(s, h, tk).rank >= 1) { vetTier = tk; break; }
    }
    if (!vetTier) return nrHtml ? ('<div class="c3-oathbox">' + nrHtml + '</div>') : '';
    var cards = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []).slice(0, 4);
    if (!cards.length) return (nrHtml || nameBtn) ? ('<div class="c3-oathbox">' + nrHtml + nameBtn + '</div>') : '';
    var btns = cards.map(function(c) {
      return '<button type="button" class="c3-mini" data-c3="swear-oath" data-tier="' + vetTier + '" data-cid="' + c.id + '" data-cname="' + e(c.name) + '"' + (isCapO ? ' disabled title="Герой в плену"' : '') + '>⚔ «' + e(c.name.slice(0, 18)) + '»</button>';
    }).join('');
    return '<div class="c3-oathbox"><div class="c3-twbox-h"><span>⚔ Присяга полка ' + e(D.UNITS[vetTier].name) + ' ★ (0 ОД)</span><span class="c3-bmuted">+10% силы, −50% жалования</span></div>' +
      '<div class="c3-supgrid">' + btns + '</div>' + nrHtml + nameBtn + '</div>';
  }
  function supplyCraftHtml(s, h, here) {
    if (!here || !D.WAR_SUPPLIES || !M.canCraftSupply) return '';
    var carried = M.heroSupplies ? M.heroSupplies(s, h) : [];
    var max = D.C.SUPPLY_CARRY_MAX || 2;
    var btns = (D.WAR_SUPPLY_KEYS || []).map(function(id) {
      var sp = D.WAR_SUPPLIES[id], chk = M.canCraftSupply(s, h, id);
      var gc = (chk && chk.goldCost !== undefined) ? chk.goldCost : sp.gold;
      var why = chk.ok ? sp.desc
        : (chk.reason === 'full' ? ('Герой уже несёт ' + max + '/' + max)
        : (chk.reason === 'supply' ? 'Нужна линия снабжения'
        : (chk.reason === 'captive' ? 'Герой в плену'
        : (chk.reason === 'gold' ? ('Нужно ' + gc + ' 💰')
        : (chk.reason === 'res' ? ('Нужно ' + sp.rCost + ' ' + D.RES_ICON[sp.res])
        : (s.done ? 'Карта завершена' : sp.desc))))));
      return '<button type="button" class="c3-mini" data-c3="craft-sup" data-sp="' + id + '"' + (chk.ok ? '' : ' disabled') + ' title="' + e(why) + '">' +
        sp.icon + ' <b>' + e(sp.short || sp.name) + '</b> (' + gc + '💰 ' + sp.rCost + D.RES_ICON[sp.res] + ')</button>';
    }).join('');
    var carriedTxt = carried.length ? carried.map(function(id) { var x = D.WAR_SUPPLIES[id]; return x ? (x.icon + ' ' + x.name) : ''; }).join(', ') : 'пусто';
    return '<div class="c3-supcraft"><div class="c3-twbox-h"><span>🎒 Полевые припасы (0 ОД · ' + carried.length + '/' + max + ')</span><span class="c3-bmuted">' + e(carriedTxt) + '</span></div>' +
      '<div class="c3-supgrid">' + btns + '</div></div>';
  }
  function tradeRoutesHtml(s, t) {
    if (!D.TRADE_ROUTES || !M.tradeConnected) return '';
    var list = D.TRADE_ROUTES.filter(function(rt) { return rt.a === t || rt.b === t; });
    if (!list.length) return '';
    var perRt = M.tradePerRoute ? M.tradePerRoute(s) : D.C.TRADE_GOLD_DAY;
    var items = list.map(function(rt) {
      var other = rt.a === t ? rt.b : rt.a, otherName = D.NODES[D.TOWNS[other]].name;
      var open = M.tradeRouteOpen(s, rt.id), conn = M.tradeConnected(s, rt.id);
      if (open) return '<div class="c3-trdrow is-open"><span>💰 <b>' + e(rt.name) + '</b></span><span class="c3-ok">✓ +' + perRt + ' 💰/д</span></div>';
      if (conn) {
        var trCost = M.tradeOpenCost ? M.tradeOpenCost(s, rt.id) : D.C.TRADE_OPEN_COST;
        var nemBlk = M.activeBiome && M.activeBiome(s) === 'shattered' && s.nem && Object.keys(s.nem).length >= 2;
        var can = !s.done && !nemBlk && s.res.g >= trCost;
        return '<div class="c3-trdrow"><span>💰 <b>' + e(rt.name) + '</b>' + (nemBlk ? ' <span class="c3-bad">(Немезиды перекрыли тракт)</span>' : ' (дорога свободна)') + '</span>' +
          '<button type="button" class="c3-mini" data-c3="trade-open" data-rt="' + rt.id + '"' + (can ? '' : ' disabled title="' + (nemBlk ? 'Убей Немезиду на карте' : ('Нужно ' + trCost + ' 💰')) + '"') + '>Открыть (' + trCost + '💰)</button></div>';
      }
      return '<div class="c3-trdrow is-lock"><span>💰 ' + e(rt.name) + '</span><span class="c3-bmuted">расчисти дорогу к «' + e(otherName) + '»</span></div>';
    }).join('');
    var inc = M.tradeIncome ? M.tradeIncome(s) : 0;
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>💰 Торговые пути (0 ОД)</span><span class="c3-bmuted">' + (inc > 0 ? '+' + inc + ' 💰/д всего' : '+' + perRt + ' 💰/д за путь') + '</span></div><div class="c3-trdlist">' + items + '</div></div>';
  }
  function mercBoxHtml(s, h, nodeId, here) {
    if (!M.mercAt) return '';
    var m = M.mercAt(s, nodeId);
    if (!m) return '';
    var ofr = m.offer, u = D.UNITS[ofr.tier], can = here && !s.done && s.res.g >= ofr.gold;
    var act = here
      ? btn('⛺ Нанять +' + ofr.count + ' ' + e(u.name) + ' (' + ofr.gold + '💰)', { primary: can, data: 'data-c3="merc-hire"' }, can, 'Нужно ' + ofr.gold + ' 💰')
      : '<div class="c3-bsub">Подойди героем на узел, чтобы нанять наёмников в поле (0 ОД).</div>';
    return '<div class="c3-twbox c3-mercbox"><div class="c3-twbox-h"><span>🪙 ' + e(ofr.name) + '</span><span class="c3-bmuted">0 ОД · до пн</span></div>' +
      '<div class="c3-dline">' + unitIcon(ofr.tier) + ' <b>+' + ofr.count + ' ' + e(u.name) + '</b> (сила ' + (ofr.count * u.power) + ') за <b>' + ofr.gold + ' 💰</b></div>' +
      (here ? '<div class="c3-acts">' + act + '</div>' : act) + '</div>';
  }
  function scoutBoxHtml(s, id) {
    if (!M.isScouted || !M.isScouted(s, id) || !window.NeuroDeckC3Battle || !NeuroDeckC3Battle.scoutPreview) return '';
    var B = NeuroDeckC3Battle, pv = B.scoutPreview(s, id);
    var cols = [0, 1, 2].map(function(fi) {
      var ter = B.TERRAIN[pv.terrains[fi]] || B.TERRAIN.plain;
      var rs = pv.regs.filter(function(r) { return r.flank === fi; }).map(function(r) { return r.icon + ' ' + r.hp; }).join(', ') || '—';
      return '<div class="c3-scoutcol"><b>' + e(B.FLANKS[fi].short) + '</b><span>' + ter.icon + ' ' + e(ter.name) + '</span><span class="c3-bmuted">' + e(rs) + '</span></div>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>👁 Разведка узла</span><span class="c3-bmuted">' + e(pv.profileName) + '</span></div><div class="c3-scoutgrid">' + cols + '</div></div>';
  }
  function citadelDefHtml(s, f) {
    if (!M.citadelDefenseInfo) return '';
    var cd = M.citadelDefenseInfo(s), stObj = f && D.STANCES[f.stance];
    var stPart = (f && f.def !== cd.currentDef && stObj) ? (' · стойка «' + e(stObj.name) + '»: <b>' + f.def + '</b>') : '';
    var bTxt = cd.bastionsLeft > 0
      ? ('Следующий оплот (осталось ' + cd.bastionsLeft + '): напрямую гарнизон не режет, но перенаправит ранг-апы/цели его сферы в Цитадель (−' + cd.rankDropPct + '% до ' + cd.passiveFloor + ')' + (cd.bastionsLeft === 1 ? ' и откроет 4/5: блокаду и подрыв (до ' + cd.prepFloor + ')' : '') + '.')
      : cd.atPrepFloor ? ('Достигнут минимум (' + cd.prepFloor + ') — дальше ослаблять некуда, пора на штурм.')
      : cd.atPassiveFloor ? ('Пассивный порог (' + cd.passiveFloor + ') достигнут — осада/ранг-апы ниже не снизят; до ' + cd.prepFloor + ' режут блокада/подрыв ниже или можно штурмовать.')
      : ('Все 4 оплота пали: ранг-апы, цели и осада режут Цитадель до ' + cd.passiveFloor + ', а блокада и подрыв — до ' + cd.prepFloor + '.');
    return '<div class="c3-twbox c3-citdef"><div class="c3-dline">🏰 <b>Оборона Цитадели:</b> база <b>' + cd.baseGar + '</b> → гарнизон <b>' + cd.gar + '</b>' + (cd.garDrop > 0 ? ' (−' + cd.garDropPct + '%)' : '') + ' → сейчас <b>' + cd.currentDef + '</b>' + stPart + '.</div>' +
      '<div class="c3-bsub">Причины: ' + e(cd.reasons.join(' · ')) + '. Пороги: ' + cd.passiveFloor + ' (осада/ранг-апы), ' + cd.prepFloor + ' (подготовка 4/5).</div>' +
      '<div class="c3-bsub">' + e(bTxt) + '</div></div>';
  }
  function routeUi(s, h, id, hostile) {
    var tp = M.travelPreview ? M.travelPreview(s, h, id) : null;
    if (!tp) return { info: '', act: '' };
    var n = D.NODES[id], ap = s.ap[h] || 0, nm = function(i) { return e(nodeShort(i)); };
    var stTxt = tp.camp ? '<span class="c3-bad">герой в стойке «Лагерь» — сними стойку, чтобы двинуться</span>'
      : (ap >= tp.cost ? '<span class="c3-ok">хватает</span>'
        : ('<span class="c3-bad">не хватает (есть ' + ap + (tp.canMove ? (', за клик до «' + nm(tp.clickDest) + '»: ' + tp.clickCost + ' ОД') : (', на шаг нужно ' + tp.firstCost + ' ОД')) + ')</span>'));
    var info = hostile
      ? (!tp.steps.length ? ('<div class="c3-dline c3-rtinfo">До «' + e(n.name) + '»: <b>' + tp.total + ' ' + pl(tp.total, 'ход', 'хода', 'ходов') + '</b> · путь перекрыт узлом «' + nm(tp.battleNode) + '».</div>')
        : ('<div class="c3-dline c3-rtinfo">До границы («' + nm(tp.routeDest) + '»): <b>' + tp.cost + ' ' + pl(tp.cost, 'ход', 'хода', 'ходов') + '</b> · до «' + e(n.name) + '»: <b>' + tp.total + ' ОД</b> — ' + stTxt + '.</div>'))
      : (tp.steps.length ? ('<div class="c3-dline c3-rtinfo">До «' + e(n.name) + '»: <b>' + tp.cost + ' ' + pl(tp.cost, 'ход', 'хода', 'ходов') + '</b>' + (tp.eventNode !== null && tp.eventNode !== id ? (' (до события «' + nm(tp.eventNode) + '»)') : '') + ' — ' + stTxt + '.</div>') : '');
    var act = '';
    if (tp.steps.length) {
      var lbl = tp.canMove
        ? ((tp.clickSteps.length === 1 ? '➜ Шаг до «' : ((hostile && !tp.partial) ? '➜ К границе «' : '➜ Пройти до «')) + nm(tp.clickDest) + '»: ' + tp.clickCost + ' ОД')
        : ('➜ Шаг до «' + nm(tp.firstId) + '»: ' + tp.firstCost + ' ОД');
      var why = tp.canMove ? '' : (tp.camp ? 'Сними стойку «Лагерь», чтобы двинуться' : (ap > 0 ? ('Нужно ' + tp.firstCost + ' ОД на первый шаг (есть ' + ap + ')') : 'Нет очков движения'));
      act = btn(lbl, { primary: !hostile, data: 'data-c3="go" data-n="' + id + '"' }, tp.canMove, why);
    }
    return { info: info, act: act };
  }
  function citadelPrepHtml(s, h) {
    if (!M.citadelReady || !M.citadelReady(s)) return '';
    var cp = M.citadelPrepInfo(s), sec = [7, 15, 23, 31].indexOf(s.heroes[h].node), rk = D.RES_KEY[SPH[sec >= 0 ? sec : h]];
    var sc = check(s, function(c) { return M.sealCitadelApproach(c, h); }), bc = check(s, function(c) { return M.citadelBlast(c, h); });
    var SW = { max: '3/3', pos: 'На подступ', already: 'Перекрыт', ring: 'Нужно ≥2 героев на разных подступах (' + cp.ringSectors + '/2)', ap: 'Нужен 1 ОД', res: 'Нужно ' + cp.sealRes + D.RES_ICON[rk] };
    var BW = { already: 'Готово', nosiege: 'Нужна осада', pos: 'К Цитадели', ap: 'Нужен 1 ОД', gold: 'Нужно ' + cp.blastCost.g + '💰', res: 'Нужно ' + cp.blastCost.st + '⚒ ' + cp.blastCost.kn + '📘' };
    var sw = sc.ok ? '' : (SW[sc.reason] || ''), bw = bc.ok ? '' : (BW[bc.reason] || '');
    var sSub = cp.sealed >= cp.sealedMax ? '✓ −15 духа · ⚠ Ф1 +12%' : ('1 ОД ' + cp.sealRes + D.RES_ICON[rk] + ' → −14% гарн., −дух (3/3: Ф1 +12%)');
    var bSub = cp.blasted ? '✓ Пролом · ⚠ Ф2 +10%' : ('1 ОД ' + cp.blastCost.g + '💰 ' + cp.blastCost.st + '⚒ ' + cp.blastCost.kn + '📘 −1 обоз → −22% гарн., пролом (Ф2 +10%)');
    function pBtn(act, on, ok, why, lbl, sub) {
      return '<button type="button" class="c3-stbtn' + (on ? ' is-on' : '') + '" data-c3="' + act + '"' + (ok ? '' : ' disabled title="' + e(why) + '"') + '><span><b>' + lbl + '</b></span><span class="c3-stsub">' + e(ok ? sub : (why + ' · ' + sub)) + '</span></button>';
    }
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>⛓ Подготовка (4/5)</span><span class="c3-bmuted">подступы ' + cp.ringSectors + '/4 · блокада ' + cp.sealed + '/' + cp.sealedMax + '</span></div><div class="c3-edgrid" role="group" aria-label="Подготовка Цитадели">' +
      pBtn('cit-seal', cp.sealed >= cp.sealedMax, sc.ok, sw, '⛓ Перекрыть (' + cp.sealed + '/' + cp.sealedMax + ')', sSub) +
      pBtn('cit-blast', cp.blasted, bc.ok, bw, cp.blasted ? '💣 Подорвано ✓' : '💣 Подрыв стен', bSub) + '</div></div>';
  }
  function siegeProjectsHtml(s, h, id) {
    if (!M.canSiege || !M.canSiege(s, h, id) || !D.SIEGE_ENGINES) return '';
    var okAp = s.ap[h] >= D.C.SIEGE_AP_COST;
    var btns = (D.SIEGE_ENGINE_KEYS || ['ram', 'tower', 'sap']).map(function(k) {
      var eq = D.SIEGE_ENGINES[k];
      return '<button type="button" class="c3-stbtn" data-c3="siege-on" data-n="' + id + '" data-eq="' + k + '"' + (okAp ? '' : ' disabled title="Нужен 1 ход (ОД)"') + '>' +
        '<span>' + eq.icon + ' <b>' + e(eq.name) + '</b></span><span class="c3-stsub">' + e(eq.desc) + '</span></button>';
    }).join('');
    return '<div class="c3-twbox"><div class="c3-twbox-h"><span>⛺ Взять в осаду (' + D.C.SIEGE_AP_COST + ' ОД)</span><span class="c3-bmuted">проект готов завтра</span></div><div class="c3-edgrid" role="group" aria-label="Выбор осадного проекта">' + btns + '</div></div>';
  }
  function detailHtml(s) {
    var h = selH, hero = s.heroes[h];
    if (M.isHeroCaptive && M.isHeroCaptive(s, h)) {
      var ciD = M.captiveInfo(s);
      return '<div class="c3-detail c3-hint">⛓ <b>' + e(D.HERO_NAME[SPH[h]]) + ' в плену</b> (узел «' + e(D.NODES[ciD.node].name) + '», осталось ' + ciD.left + ' дн.). Выбери другого героя для перехвата или используй ' + (h === 3 ? 'дипломатический выкуп' : 'обмен через Посла') + ' выше.</div>';
    }
    if (selN === null || !visible(s, selN)) return '<div class="c3-detail c3-hint">Выбери узел на карте: путь, бой, найм в городе. Каждый герой ходит на свои очки движения.</div>';
    var n = D.NODES[selN], html = '<div class="c3-detail"><div class="c3-dname">' + e(n.name) + ' <span class="c3-dtype">' + e(TYPE_NAME[n.type] || '') + (n.sphere ? ' · ' + e(D.SPHERE_NAME[n.sphere]) : '') + '</span></div>' + seasonLineHtml(s), acts = '';
    html += planExpHtml(s,h,selN);
    var hereOthers = []; s.heroes.forEach(function(o, i) { if (i !== h && o.node === selN && !(M.isHeroCaptive && M.isHeroCaptive(s, i))) hereOthers.push(i); });
    if (hero.node === selN) {
      var motivTxt = (M.heroMotivated && M.heroMotivated(s, h)) ? '<div class="c3-dline c3-ok">🔥 Боевой настрой дня (+5 духа, +5% Фаза 1)</div>' : '';
      html += '<div class="c3-dline">' + e(D.HERO_NAME[SPH[h]]) + ' здесь.' + traitChips(s, h) + heroSupplyChip(s, h) + heroSuppliesChips(s, h) + heroRpgChips(s, h) + '</div>' + motivTxt;
      html += specPickerHtml(s, h);
      if (M.heroWound && M.heroWound(s, h) && M.townAt && M.townAt(s, h) >= 0) {
        var hCost = D.C.WOUND_HEAL_GOLD || 40;
        acts += btn('💚 Лекарь (' + hCost + ' 💰 · 0 ОД)', { data: 'data-c3="heal-wound"' }, !s.done && s.res.g >= hCost, 'Нужно ' + hCost + ' 💰');
      }
      if (M.heroSupply && M.heroSupply(s, h) < (D.C.SUPPLY_MAX || 3)) {
        var rCost = D.C.SUPPLY_RESUPPLY_GOLD || 15;
        var nearSup = M.isNodeSupplied && (M.isNodeSupplied(s, selN) || (M.ADJ[selN] || []).some(function(a) { return M.isNodeSupplied(s, a); }));
        var canResup = !s.done && s.res.g >= rCost && (M.heroStance(s, h) === 'camp' || nearSup);
        acts += btn('🍞 Пополнить обоз (' + rCost + ' 💰)', { data: 'data-c3="resupply"' }, canResup, M.heroStance(s, h) !== 'camp' && !nearSup ? 'Перейди в стойку «Лагерь» или к своим дорогам' : 'Нужно ' + rCost + ' 💰');
      }
      var defTgt = M.defendTargetOf ? M.defendTargetOf(s, h) : null;
      if (defTgt) {
        var fName = D.FACTIONS[defTgt.f].name;
        var defLbl = defTgt.wallDefense ? ('🏰 Оборона стен против «' + e(fName) + '» (' + D.C.DEFEND_AP_COST + ' ОД)') : ('🛡 Перехватить «' + e(fName) + '» (' + D.C.DEFEND_AP_COST + ' ОД)');
        acts += btn(defLbl, { primary: true, data: 'data-c3="defend" data-f="' + defTgt.f + '" data-h="' + h + '"' }, s.ap[h] >= D.C.DEFEND_AP_COST, 'Нужен 1 ход (ОД)');
      }
      html += heroStanceHtml(s, h);
      html += mercBoxHtml(s, h, selN, true);
      var evF = M.eventAt(s, selN);
      if (evF) {
        if (evSnooze !== selN) html += eventCardHtml(s, h, evF);
        else acts += btn('✨ Открыть событие', { primary: true, data: 'data-c3="ev-open"' }, true, '');
      }
      var t = M.townAt(s, h);
      if (t >= 0) html += townHtml(s, h, t, true);
      var ok = M.obeliskAt(s, h);
      if (ok >= 0) html += obeliskHtml(s, h, ok);
    } else if (M.isHostile(s, selN)) {
      var f = M.forecast(s, h, selN), fo2 = M.facOf(s.own.charAt(selN));
      var stObj = D.STANCES[f.stance], ctObj = stObj ? D.TACTICS[stObj.counter] : null;
      if (fo2 >= 0) html += '<div class="c3-dline c3-bad">Под властью «' + e(D.FACTIONS[fo2].name) + '»' + (n.type === 'town' ? ' — освободи город: он снова растит армию' : (selN === D.FACTIONS[fo2].bastion ? ' — разгром оплота обезвредит фракцию' : '')) + '.</div>';
      var nemHere = M.nemesisAt ? M.nemesisAt(s, selN) : null;
      if (nemHere) {
        var nemExp = M.nemesisExposed && M.nemesisExposed(s, selN);
        html += '<div class="c3-nembox">☠ <b>' + e(nemHere.name) + '</b> (ур. ' + nemHere.lvl + ' · награда +' + nemHere.gold + ' 💰)<br>' + nemHere.mutMeta.icon + ' <b>' + e(nemHere.mutMeta.name) + ':</b> ' + e(nemHere.mutMeta.desc) +
          (nemExp ? ' · <span class="c3-ok">👁 Уязвим (−20% силы)</span>' : ' · <span class="c3-bmuted">серия 3 дн. сферы вскроет уязвимость</span>') + '</div>';
      }
      if (!f.fogMasked && stObj && ctObj) html += '<div class="c3-stance">Стойка: <b>' + stObj.icon + ' ' + e(stObj.name) + '</b> — ' + e(stObj.desc) + '. Бьёт её: <b class="c3-ok">' + ctObj.icon + ' ' + e(ctObj.name) + ' (×2)</b></div>';
      var sg = M.siegeAt ? M.siegeAt(s, selN) : null;
      if (sg) {
        var sEq = (D.SIEGE_ENGINES && D.SIEGE_ENGINES[sg.eq || 'ram']) || { icon: '💥', name: 'Таран', desc: 'стены пробиты' };
        html += '<div class="c3-siegebar">⛺ <b>Осада идёт (день ' + sg.d + '):</b> ' + (sg.ram ? ('<span class="c3-ok">' + sEq.icon + ' ' + e(sEq.name) + ' готов — ' + e(sEq.desc) + '!</span>') : (e(sEq.name) + ' будет готов завтра · гарнизон тает')) + ' <button type="button" class="c3-mini" data-c3="siege-off" data-n="' + selN + '">Снять</button></div>';
      }
      var reinfList = M.alliedReinforcements ? M.alliedReinforcements(s, h, selN) : (M.alliedReinforcement && M.alliedReinforcement(s, h, selN) ? [M.alliedReinforcement(s, h, selN)] : []);
      if (reinfList.length === 1) html += '<div class="c3-dline c3-ok">📯 Союзник рядом: <b>' + e(reinfList[0].name) + '</b> приведёт подкрепление (+' + reinfList[0].power + ' силы) в Фазе 2 боя!</div>';
      else if (reinfList.length >= 2) html += '<div class="c3-dline c3-ok">📯 Гранд-штурм: <b>' + e(reinfList[0].name) + '</b> (+' + reinfList[0].power + ') в Ф2 и <b>' + e(reinfList[1].name) + '</b> (+' + reinfList[1].power + ') в Ф3!</div>';
      if (f.fogMasked) {
        html += '<div class="c3-dline c3-bmuted">🌫 <b>Туман войны:</b> состав, стойка и оборона гарнизона скрыты — проведи разведку, чтобы вскрыть узел · сила ' + e(D.HERO_NAME[SPH[h]]) + ' <b>' + f.atk + '</b>.</div>';
      } else {
        var cmp = M.battleCompareMeta ? M.battleCompareMeta(f) : null;
        var cmpTxt = f.win ? '<span class="c3-ok">перевес ' + ratioTxt(f.ratio) + '</span>'
          : (cmp && cmp.isTie) ? '<span class="c3-bad">' + (cmp.showFrac ? (cmp.fracBelow ? ('не хватает ' + Math.abs(cmp.rawGap).toFixed(1) + ' (нужно ≥ ' + cmp.needAtk + ')') : ('ничья после округления (' + f.atk + '=' + f.def + ' · нужно ≥ ' + cmp.needAtk + ')')) : ('ничья (' + ratioTxt(f.ratio) + ' · нужно ≥ ' + cmp.needAtk + ', +' + cmp.deficit + ')')) + '</span>'
          : '<span class="c3-bad">не хватает +' + (cmp ? cmp.deficit : Math.max(1, f.def - f.atk + 1)) + ' (' + ratioTxt(f.ratio) + ', нужно ≥ ' + (f.def + 1) + ')</span>';
        html += '<div class="c3-dline">Оборона <b>' + (cmp ? cmp.defLabel : f.def) + '</b> · сила ' + e(D.HERO_NAME[SPH[h]]) + ' <b>' + (cmp ? cmp.atkLabel : f.atk) + '</b> · ' + cmpTxt + '</div>';
      }
      html += scoutBoxHtml(s, selN);
      if (M.isScouted && !M.isScouted(s, selN) && !s.done) {
        var scCost = M.scoutCost ? M.scoutCost(s) : D.C.SCOUT_COST;
        acts += btn('👁 Разведка (' + scCost + '💰 · 0 ОД)', { data: 'data-c3="scout" data-n="' + selN + '"' }, s.res.g >= scCost, 'Нужно ' + scCost + ' 💰');
      }
      if (M.pomodoroBarrages && M.pomodoroBarrages(s) > 0 && !s.done) {
        acts += btn('🎯 Залп Помодоро (−10% / +1д осады · 0 ОД)', { data: 'data-c3="pomo-barrage" data-n="' + selN + '"' }, true, '');
      }
      if (s.fsb === selN) {
        html += '<div class="c3-dline c3-ok">⚡ <b>Прорыв Фокус-осады готов:</b> стены пробиты, +15 духа в штурме!</div>';
      }
      if (!s.done && M.focusSiege) {
        var actFs = M.focusSiege(s);
        if (!actFs) acts += btn('🔥 Фокус-осада 25 мин (0 ОД)', { data: 'data-c3="fs-start" data-n="' + selN + '"' }, true, '');
        else if (actFs.n === selN) acts += btn('🔥 Открыть лагерь осады', { primary: true, data: 'data-c3="fs-open"' }, true, '');
      }
      if (selN === D.LAIR) {
        var lordPic = artImg('c3-vice-lord', 'c3-lordimg');
        html += (lordPic ? '<div class="c3-lairbox">' + lordPic + '<div class="c3-dline">' : '<div class="c3-dline">') + '👑 <b>Гранд-штурм Цитадели:</b> Владыка меняет ауру в 3 фазах (🛡 Стена → 🔥 Ярость → 💀 Отчаяние), а до 2 союзных героев с соседних узлов приведут подкрепления в Ф2 и Ф3!' + (lordPic ? '</div></div>' : '</div>');
        html += citadelDefHtml(s, f) + citadelPrepHtml(s, h);
      } else if (n.type === 'bastion' && fo2 >= 0 && M.bastionTraitActive && M.bastionTraitActive(s, fo2) && D.BASTION_TRAITS) {
        var bt = D.BASTION_TRAITS[D.FACTIONS[fo2].id];
        if (bt) html += '<div class="c3-dline c3-bad">⚡ Черта оплота (Карта ' + s.mp + '): <b>«' + e(bt.name) + '»</b> — ' + e(bt.desc) + '.</div>';
      }
      if (f.adjacent) {
        if (window.NDC3BattleUI) acts += btn('⚔ Командовать боем (' + f.ap + ' ОД)', { primary: tacOpen !== selN, data: 'data-c3="tw-open" data-n="' + selN + '"' }, s.ap[h] >= f.ap, 'Не хватает очков движения');
        acts += btn(tacOpen === selN ? '✕ Отмена' : '⚡ Авторасчёт (' + f.ap + ' ОД)', { primary: !window.NDC3BattleUI && tacOpen !== selN, data: 'data-c3="atk" data-n="' + selN + '"' }, s.ap[h] >= f.ap, 'Не хватает очков движения');
        html += siegeProjectsHtml(s, h, selN);
        if (tacOpen === selN) html += tacticsHtml(s, h, selN);
      }
      else {
        var rH = routeUi(s, h, selN, true);
        html += rH.info; acts += rH.act;
      }
    } else {
      var tt = D.TOWNS.indexOf(selN), fl = tt >= 0 ? M.freedLeft(s, tt) : 0;
      html += '<div class="c3-dline">' + (s.own.charAt(selN) === '1' ? 'Твой узел. Оборона ' + M.nodeDefense(s, selN) + (fl > 0 ? ' — ослаблена после освобождения (−30%, ещё ' + fl + ' дн.)' : '') + '.' : 'Свободная земля.') + '</div>';
      html += mercBoxHtml(s, h, selN, false);
      var evAhead = M.eventAt(s, selN);
      if (evAhead) html += '<div class="c3-dline c3-ok">✨ На узле ждёт событие «' + e(evAhead.ev.title) + '» — подойди, чтобы открыть.</div>';
      var rF = routeUi(s, h, selN, false);
      html += rF.info; acts += rF.act;
      if (tt >= 0 && M.townOwned(s, tt)) html += townHtml(s, h, tt, false);
    }
    if (hero.node === selN && hereOthers.length) hereOthers.forEach(function(o) { acts += btn('🤝 Принять армию: ' + e(D.HERO_NAME[SPH[o]]) + ' (' + armyLine(s.heroes[o].army, s, o) + ')', { data: 'data-c3="gather" data-from="' + o + '"' }, true, ''); });
    if (hero.node === selN && M.relayPlan && !s.done) {
      var adjList = M.ADJ[selN] || [];
      for (var rh = 0; rh < 4; rh++) {
        if (rh === h || adjList.indexOf(s.heroes[rh].node) < 0 || (M.isHeroCaptive && M.isHeroCaptive(s, rh))) continue;
        var rpIn = M.relayPlan(s, rh, h);
        if (rpIn.totalCount > 0) {
          var whyIn = rpIn.usedToday ? 'Эстафета уже проведена сегодня' : ('Закрой дело сферы «' + D.SPHERE_NAME[SPH[rh]] + '» сегодня, чтобы передать полки');
          acts += btn('🐎 Эстафета от ' + e(D.HERO_NAME[SPH[rh]]) + ' (+' + rpIn.powerMoved + ' силы · 0 ОД)', { data: 'data-c3="relay" data-from="' + rh + '" data-to="' + h + '"' }, rpIn.ok, whyIn);
        }
        var rpOut = M.relayPlan(s, h, rh);
        if (rpOut.totalCount > 0) {
          var whyOut = rpOut.usedToday ? 'Эстафета уже проведена сегодня' : ('Закрой дело сферы «' + D.SPHERE_NAME[SPH[h]] + '» сегодня, чтобы передать полки');
          acts += btn('🐎 Эстафета → ' + e(D.HERO_NAME[SPH[rh]]) + ' (+' + rpOut.powerMoved + ' силы · 0 ОД)', { data: 'data-c3="relay" data-from="' + h + '" data-to="' + rh + '"' }, rpOut.ok, whyOut);
        }
      }
    }
    return html + (acts ? '<div class="c3-acts">' + acts + '</div>' : '') + '</div>';
  }

  function skillLine(s, h) {
    var sp = SPH[h], K = D.SKILL[sp], hero = s.heroes[h], need = D.C.SHRINE_STREAK;
    return '🎓 ' + e(K.name) + ' ' + hero.sk + '/' + D.C.SKILL_MAX + (K.kind ? ' (' + e(D.TACTICS[K.kind].name) + ' +' + Math.round(D.C.SKILL_STEP * 100 * hero.sk) + '%)' : ' (+' + Math.round(D.C.DIPLO_LOOT * 100 * hero.sk) + '% золота добычи)') + ' · серия дел сферы: <b>' + s.stk[h] + '</b>/' + need + (s.stk[h] >= need ? ' — святилище даст навык' : '');
  }
  function legacyRows(s) {
    var lg = s.lg; if (!lg) return '';
    var halls = SPH.filter(function(sp, i) { return lg.hall[i]; }).map(function(sp) { return D.HALL[sp].name; });
    var sks = SPH.filter(function(sp, i) { return lg.sk[i]; }).map(function(sp) { return D.HERO_NAME[sp] + ': ' + D.SKILL[sp].name; });
    return row('Казна', '+' + lg.g + ' 💰 к старту') + row('Залы', halls.length ? e(halls.join(', ')) + ' (1 ур.)' : '—') + row('Навыки', sks.length ? e(sks.join(' · ')) : '—') +
      row('Армия', '+' + lg.a + ' 🗡 каждому герою') + row('Уровни героев', lg.l.join(' / ') + ' — от твоих характеристик');
  }
  function row(name, val) { return '<li class="c3-frow"><span class="c3-fname">' + name + '</span><span class="c3-fstat">' + val + '</span></li>'; }
  function det(k, title, body, open) { return '<details class="c3-facs" data-k="' + k + '"' + (open ? ' open' : '') + '><summary>' + title + '</summary>' + body + '</details>'; }
  function pl(n, a, b, c) { var x = Math.abs(n) % 100, y = x % 10; return (x > 10 && x < 20) ? c : y === 1 ? a : (y >= 2 && y <= 4) ? b : c; }
  function nextDayKey(day, n) {
    var ms = Date.parse(String(day || '') + 'T00:00:00Z');
    return isFinite(ms) ? new Date(ms + (n || 1) * 86400000).toISOString().slice(0, 10) : '';
  }
  var WD_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  function eotPanel(s) {
    var ap = s.ap[0] + s.ap[1] + s.ap[2] + s.ap[3], ended = M.turnEnded(s);
    var b = ended
      ? '<button type="button" class="c3-mini" data-c3="eot" disabled title="Сводка за сегодня показана. Смена суток в 00:00 МСК — дела и действия до неё остаются доступны">Итог дня подведён ✓</button>'
      : '<button type="button" class="c3-mini" data-c3="eot" title="Показать сводку за сегодня. Смена суток в 00:00 МСК — дела, квесты и ОД до полуночи остаются доступны">📋 Подвести итог дня</button>';
    var evoN = (typeof window.ndRankupQueueCount === 'function') ? window.ndRankupQueueCount() : 0;
    var evoB = evoN > 0 ? ' <button type="button" class="c3-mini c3-evo-btn" data-action="open-evo-batch">✨ Эволюция (' + evoN + ')</button>' : '';
    return '<div class="c3-lz">📋 ОД <b>' + ap + '</b> · дел ' + s.deedsToday + ' · сутки до 00:00 МСК ' + b + evoB + '</div>';
  }
  function restPanel(s) {
    var tm = nextDayKey(s.day, 1), on = M.isRestDay(s, tm), left = M.restLeft(s, tm);
    var b = on
      ? '<button type="button" class="c3-mini" data-c3="rest-off" title="День снова обычный">✕ Отменить отдых на завтра</button>'
      : '<button type="button" class="c3-mini" data-c3="rest-on"' + (left > 0 ? '' : ' disabled title="Лимит недели: ' + D.C.REST_PER_WEEK + ' дня"') + '>🌙 Объявить отдых на завтра</button>';
    var days7 = [];
    for (var i = 1; i <= D.C.REST_AHEAD; i++) {
      var dk = nextDayKey(s.day, i), wd = WD_SHORT[new Date(Date.parse(dk + 'T00:00:00Z')).getUTCDay()];
      var isOn = M.isRestDay(s, dk), can = isOn || M.restLeft(s, dk) > 0;
      days7.push('<button type="button" class="c3-rday' + (isOn ? ' is-on' : '') + '" data-c3="rest-day" data-day="' + dk + '" data-on="' + (isOn ? 1 : 0) + '"' + (can ? '' : ' disabled title="Лимит недели ' + D.C.REST_PER_WEEK + '/' + D.C.REST_PER_WEEK + '"') + ' aria-pressed="' + (isOn ? 'true' : 'false') + '"><span>' + wd + '</span><b>' + Number(dk.slice(8)) + '</b></button>');
    }
    var restCnt = Array.isArray(s.rest) ? s.rest.filter(function(k) { return k > s.day; }).length : 0;
    var leftToday = M.restLeft(s, s.day);
    var strip = '<div class="c3-restdays" role="group" aria-label="Планирование отдыха на 7 дней">' + days7.join('') + '</div>';
    var lz = '<div class="c3-lz">' + artImg('scene-lazaret', 'c3-miniimg') + '🏥 Лазарет: ' + (s.lz.on ? '<b>идёт</b>, осталось ' + s.lz.left + ' дн.' : 'запас <b>' + s.lz.left + '</b> дн. за сезон') + ' <button type="button" class="c3-mini" data-c3="lazaret" data-on="' + (s.lz.on ? 0 : 1) + '"' + (!s.lz.on && s.lz.left <= 0 ? ' disabled' : '') + ' title="Болезнь или отпуск: тени не копятся, фракции не ходят">' + (s.lz.on ? 'Выйти' : 'Объявить') + '</button></div>';
    return det('rest', '🌙 Отдых и лазарет' + (s.lz.on ? ' · лазарет идёт' : (restCnt > 0 ? ' · отдых: ' + restCnt + ' дн.' : '')), '<div class="c3-lz">' + artImg('scene-rest', 'c3-miniimg') + '🌙 Отдых: объявлено <b>' + (D.C.REST_PER_WEEK - leftToday) + '</b> из ' + D.C.REST_PER_WEEK + ' на этой неделе · ' + b + '</div>' + strip + lz, openK.rest);
  }
  var VICE_ART = ['hooded-figure', 'masked-spider', 'reaper-scythe', 'drama-masks'];
  var SHORT = { mine: 'шахта', path: 'дорога', obelisk: 'обелиск', camp: 'застава', swamp: 'топь', cache: 'святилище', bastion: 'оплот' };
  var WHY = { hero: 'на узле герой', far: 'цель отрезана от владений порока', owner: 'узел уже не свободен', gone: 'цели нет', bargain: 'тихая уступка (сделка)' };
  var GEN = { body: 'Тела', mind: 'Разума', spirit: 'Духа', ties: 'Связей' };
  function nodeShort(id) { var n = D.NODES[id]; return n.type === 'town' ? n.name : (SHORT[n.type] || n.name) + ' ' + GEN[n.sphere]; }
  function tn(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }
  function shTxt(T) { return tn(T) + ' ' + (T % 1 ? 'тени' : pl(T, 'тень', 'тени', 'теней')); }
  function thrTxt(thr, town) {
    if (thr === Infinity) return (town ? 'Город' : 'Узел') + ' выдержит любой натиск';
    if (thr <= 0) return (town ? 'Город падает' : 'Узел падает') + ' от первой же тени';
    return (town ? 'Город' : 'Узел') + ' выдержит ' + thr + ' ' + pl(thr, 'тень', 'тени', 'теней');
  }
  function mineOf(s, fc) { return fc.node >= 0 && s.own.charAt(fc.node) === '1'; }
  function outShort(s, fc) {
    var mine = mineOf(s, fc), town = fc.node >= 0 && D.NODES[fc.node].type === 'town';
    return { pass: mine ? (town ? (fc.falls ? 'город падёт' : 'осада') : 'пройдёт') : 'займёт', repel: mine ? 'отбит' : 'устоит', broken: 'сорван', idle: 'копит силы', retreat: 'отступит', lazaret: 'лазарет', fortify: 'укрепится', hold: 'стоит' }[fc.out];
  }
  function outLong(s, fc) {
    var mine = mineOf(s, fc), town = fc.node >= 0 && D.NODES[fc.node].type === 'town';
    if (fc.out === 'pass') return mine ? (town ? (fc.falls ? 'город падёт' : 'осада ' + fc.siege + '/' + D.C.SIEGE_WEEKS) : 'натиск пройдёт') : 'займёт узел';
    if (fc.out === 'repel') return mine ? 'натиск отбит' : 'гарнизон устоит';
    if (fc.out === 'broken') return 'план сорван: ' + WHY[fc.why];
    if (fc.out === 'retreat') return 'затихла, в понедельник отступит' + (fc.back >= 0 ? ' с «' + e(D.NODES[fc.back].name) + '»' : '');
    if (fc.out === 'lazaret') return 'лазарет, хода не будет';
    return 'копит силы, хода не будет';
  }
  function threatLine(s) {
    var parts = [], calm = [];
    for (var f = 0; f < 4; f++) {
      var fc = FCS[f]; if (!fc) continue;
      if (fc.out === 'retreat' || fc.out === 'idle' || fc.out === 'lazaret' || fc.out === 'hold') { calm.push(e(D.FACTIONS[f].name)); continue; }
      parts.push(e(D.FACTIONS[f].name) + (fc.kind === M.PLAN.FORT ? ' укрепляется' : ' → ' + e(nodeShort(fc.node)) + ' <span class="' + (fc.out === 'pass' ? 'c3-bad' : 'c3-ok') + '">(' + outShort(s, fc) + ')</span>'));
    }
    if (!parts.length && !calm.length) return '';
    if (calm.length) parts.push('<span class="c3-calm">тихо: ' + calm.join(', ') + '</span>');
    return '<button type="button" class="c3-threats" data-c3="plans" aria-label="Угрозы недели — открыть планы пороков"><span class="c3-threats-t">🌑 Угрозы недели:</span> ' + parts.join(' · ') + '</button>';
  }
  function planLine(s, f, fc) {
    var F = D.FACTIONS[f], n = fc.node >= 0 ? D.NODES[fc.node] : null, nm = '<b>' + e(F.name) + '</b>';
    if (fc.kind === M.PLAN.HOLD) return nm + ': целей рядом нет — хода не будет.';
    if (fc.kind === M.PLAN.FORT) return nm + ' укрепляет «' + e(n.name) + '»: гарнизон +' + D.C.FAC_FORT_GROW + ' в понедельник.' + (fc.out === 'retreat' || fc.out === 'lazaret' ? ' <span class="c3-ok">' + outLong(s, fc) + '</span>' : '');
    var mine = mineOf(s, fc), town = n.type === 'town', bad = fc.out === 'pass';
    var head = nm + (fc.counter ? ' контратакует «' : (mine ? ' идёт на «' : ' идёт занять «')) + e(n.name) + '» (' + (mine ? 'оборона ' : 'гарнизон ') + fc.def + '). ';
    var thr = mine ? thrTxt(fc.thr, town) : (fc.def > 0 ? 'Гарнизон выдержит ' + (fc.thr === Infinity ? 'любой натиск' : fc.thr + ' ' + pl(fc.thr, 'тень', 'тени', 'теней')) : 'Займёт с первой же тени');
    var now = fc.T > 0 ? ', сейчас их ' + tn(fc.T) : ', сейчас теней нет';
    return head + thr + now + ': <b class="' + (bad ? 'c3-bad' : 'c3-ok') + '">' + outLong(s, fc) + '</b>';
  }
  function planActs(s, fc) {
    if (fc.kind > M.PLAN.TAKE || !(fc.out === 'pass' || (fc.out === 'repel' && fc.thr < fc.T + 1))) return '';
    var n = D.NODES[fc.node], town = n.type === 'town', k = D.RES_KEY[n.sphere], out = '';
    if (fc.fx === 1) {
      var fxFullP = Array.isArray(s.fx) && s.fx.length >= (D.C.PLAN_FX_MAX || 8);
      var ok = !fxFullP && s.res[k] >= D.C.PLAN_FX_COST && !s.done;
      var gain = fc.fxThr === Infinity ? 'выдержит любой натиск' : (fc.fxThr <= 0 ? 'всё ещё падает от первой тени' : 'выдержит ' + fc.fxThr + ' ' + pl(fc.fxThr, 'тень', 'тени', 'теней') + ' за неделю');
      var fxD = M.planFxDef(s);
      var fxWhy = fxFullP ? ('Лимит укреплений на неделю (' + (D.C.PLAN_FX_MAX || 8) + '/' + (D.C.PLAN_FX_MAX || 8) + ')') : ('Нужно ' + D.C.PLAN_FX_COST + ' ' + D.RES_ICON[k] + ' ' + e(D.RES_NAME[k]));
      out += '<button type="button" class="c3-mini c3-act" data-c3="fx" data-n="' + fc.node + '"' + (ok ? '' : ' disabled title="' + fxWhy + '"') + '>🛡 Укрепи узел: +' + fxD + ' обороны за ' + D.C.PLAN_FX_COST + ' ' + D.RES_ICON[k] + ' — ' + gain + '</button>';
    } else if (fc.fx === 2) out += '<div class="c3-dline c3-ok">🛡 Узел укреплён: +' + M.planFxDef(s) + ' обороны до понедельника</div>';
    var needFight = !mineOf(s, fc) && M.isHostile(s, fc.node);
    out += '<button type="button" class="c3-mini c3-act" data-c3="pick" data-n="' + fc.node + '">' + (needFight ? '⚔ Возьми узел и оставь героя — план сорвётся' : '👣 Поставь героя ' + (town ? 'в город' : 'на узел') + ' — план сорвётся') + '</button>';
    return '<div class="c3-vacts">' + out + '</div>';
  }
  function facPanel(s) {
    var anyTruce = s.fac.some(function(f) { return f.truce; });
    var rows = D.FACTIONS.map(function(F, f) {
      var fs = s.fac[f], nodes = 0, code = M.facCode(f), i;
      for (i = 0; i < s.own.length; i++) if (s.own.charAt(i) === code) nodes++;
      var face = medalArt('c3-vice-' + F.id, VICE_ART[f], 'iron', 'c3-vface is-face');
      var name = '<span class="c3-fname">' + e(F.name) + ' <i>' + e(D.SPHERE_NAME[F.sphere]) + '</i></span>';
      if (fs.dead) return '<li class="c3-vcard is-dead">' + face + '<div class="c3-vbody">' + name + '<div class="c3-fstat"><span class="c3-ok">разбита</span> — оплот взят</div></div></li>';
      var fc = FCS[f];
      var can = !s.done && !s.lz.on && (!anyTruce || fs.truce);
      var tbtn = '<button type="button" class="c3-mini" data-c3="truce" data-f="' + f + '" data-on="' + (fs.truce ? 0 : 1) + '"' + (can ? '' : ' disabled') + ' title="Обет: неделя без срывов в сфере «' + e(D.SPHERE_NAME[F.sphere]) + '». Соблюдёшь — фракция отступит, нарушишь — ударит сильнее.">' + (fs.truce ? '🕊 Обет дан ✕' : '🕊 Перемирие') + '</button>';
      var stat = '<div class="c3-fstat">сила сейчас <b>' + fc.power + '</b> · тени недели ' + tn(fc.T) + ' · узлов ' + nodes + '</div>';
      var oath = fs.truce ? '<div class="c3-dline c3-oath">🕊 Обет: соблюдёшь — отступит, нарушишь — ударит вдвое сильнее (×2).</div>' : '';
      var dipHtml = '';
      if (M.diploState && M.diploCost && !s.done) {
        var ds = M.diploState(s, f);
        if (ds === 'sabotage') dipHtml = '<div class="c3-dline c3-ok">🕵 Саботаж проведён: натиск −20% до понедельника</div>';
        else if (ds === 'provoke') dipHtml = '<div class="c3-dline c3-ok">📯 Вызов брошен: стойка фракции — Натиск</div>';
        else if (ds === 'exchange') dipHtml = '<div class="c3-dline c3-ok">🤝 Обмен пленника проведён (дипломатия недели занята)</div>';
        else if (ds === 'bargain') dipHtml = '<div class="c3-dline c3-ok">🌑 Тихая уступка: натиск остановлен без боя до понедельника</div>';
        var canActDip = M.diploCanAct ? M.diploCanAct(s, f) : !ds;
        if (canActDip) {
          var cs = M.diploCost(s, 'sabotage'), cp = M.diploCost(s, 'provoke');
          var okS = s.res.g >= cs.g && s.res['in'] >= cs['in'], okP = s.res.g >= cp.g;
          var extraLbl = ds ? '<span class="c3-bmuted">🤝 2-й слот Посла:</span> ' : '';
          dipHtml += '<div class="c3-diprow">' + extraLbl +
            '<button type="button" class="c3-mini" data-c3="sabotage" data-f="' + f + '"' + (okS ? '' : ' disabled title="Нужно ' + cs.g + '💰 и ' + cs['in'] + '🤝"') + '>🕵 Саботаж (' + cs.g + '💰 ' + cs['in'] + '🤝)</button>' +
            '<button type="button" class="c3-mini" data-c3="provoke" data-f="' + f + '"' + (okP ? '' : ' disabled title="Нужно ' + cp.g + '💰"') + '>📯 Вызов (' + cp.g + '💰)</button></div>';
        }
      }
      var defH = M.defendHeroFor ? M.defendHeroFor(s, f) : -1;
      var defBtn = (defH >= 0 && !s.done)
        ? '<div class="c3-diprow"><button type="button" class="c3-mini" data-c3="defend" data-f="' + f + '" data-h="' + defH + '"' + (s.ap[defH] >= D.C.DEFEND_AP_COST ? '' : ' disabled title="Герою «' + e(D.HERO_NAME[SPH[defH]]) + '» нужен 1 ОД"') + '>' + ((M.isWallDefenseTarget && fc && M.isWallDefenseTarget(s, fc.node)) ? '🏰 Оборона стен (' : '🛡 Перехватить авангард (') + e(D.HERO_NAME[SPH[defH]]) + ' · ' + D.C.DEFEND_AP_COST + ' ОД)</button></div>'
        : '';
      var kc = M.bloodContract ? M.bloodContract(s) : null;
      var kcHtml = '';
      if (kc && kc.f === f) {
        kcHtml = '<div class="c3-dline c3-bad">🩸 Кровавый контракт: <b>' + kc.done + '/' + (D.C.BLOOD_CONTRACT_DAYS || 3) + ' дн.</b> без срывов → оплот −25%, +' + (D.C.BLOOD_CONTRACT_GOLD || 45) + ' 💰 (срыв: +2 тени, −30 💰)</div>';
      } else if (!s.done && (!s.kcon || s.kcon.wk !== s.wk)) {
        kcHtml = '<div class="c3-diprow"><button type="button" class="c3-mini" data-c3="blood-con" data-f="' + f + '" title="3 чистых дня дел сферы без срывов → оплот −25% и +45 💰; срыв → +2 тени и −30 💰">🩸 Кровавый контракт (3 дн.)</button></div>';
      }
      var vp = M.vicePersonality ? M.vicePersonality(s, f) : null;
      var vpHtml = vp ? ('<div class="c3-bsub">' + vp.icon + ' <b>' + e(vp.name) + ':</b> ' + e(vp.telegraph) + '</div>') : '';
      return '<li class="c3-vcard" data-f="' + f + '">' + face + '<div class="c3-vbody"><div class="c3-vhead">' + name + tbtn + '</div>' + stat +
        '<div class="c3-vplan">' + planLine(s, f, fc) + '</div>' + vpHtml + oath + kcHtml + defBtn + dipHtml + planActs(s, fc) + '</div></li>';
    }).join('');
    var worst = -1, total = 0, alive = 0;
    s.fac.forEach(function(f, i) { if (f.dead) return; alive++; var fc = FCS[i], v = fc ? fc.T : 0; total += v; if (v > 0 && (worst < 0 || v > (FCS[worst] ? FCS[worst].T : 0))) worst = i; });
    var head = alive === 0 ? ' · все разбиты' : (worst < 0 ? ' · затихли' : ' · тени недели ' + tn(total) + ' · опаснее всех «' + e(D.FACTIONS[worst].name) + '» (сила ' + FCS[worst].power + ')');
    return det('fac', '🌑 Фракции пороков: планы недели' + head, threatDilemmaHtml(s) + bargainOfferHtml(s) + '<ul class="c3-flist c3-vlist">' + rows + '</ul>', openK.fac);
  }
  function planMarks(s) {
    var out = '';
    for (var f = 0; f < 4; f++) {
      var fc = FCS[f]; if (!fc || fc.node < 0) continue;
      var b = D.NODES[fc.node], r = b.type === 'town' ? 5.4 : 4.2, g = '';
      if (fc.kind <= M.PLAN.TAKE && fc.from >= 0) {
        var a = D.NODES[fc.from], dx = b.x - a.x, dy = b.y - a.y, L = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / L, uy = dy / L;
        var x1 = a.x + ux * 3.4, y1 = a.y + uy * 3.4, x2 = b.x - ux * (r + 0.3), y2 = b.y - uy * (r + 0.3), bx = x2 - ux * 2.2, by = y2 - uy * 2.2;
        var p = function(v) { return Math.round(v * 100) / 100; };
        g += '<line class="c3-parrow" x1="' + p(x1) + '" y1="' + p(y1) + '" x2="' + p(bx) + '" y2="' + p(by) + '"/>' +
          '<polygon class="c3-phead" points="' + p(x2) + ',' + p(y2) + ' ' + p(bx - uy * 1.3) + ',' + p(by + ux * 1.3) + ' ' + p(bx + uy * 1.3) + ',' + p(by - ux * 1.3) + '"/>';
      }
      g += '<circle class="c3-pring" cx="' + b.x + '" cy="' + b.y + '" r="' + r + '"/>';
      out += '<g class="c3-plan k-' + fc.kind + ' is-' + fc.out + '" data-f="' + f + '" data-n="' + fc.node + '">' + g + '</g>';
    }
    return out;
  }
  function weekPlansHtml() {
    var sum = NDC3.weekSummary && NDC3.weekSummary(), ev = NDC3.weekPlans && NDC3.weekPlans(), s = NDC3.getState(); if ((!sum && !ev) || !s) return '';
    function q(id) { return (id >= 0 && D.NODES[id]) ? ('«' + e(D.NODES[id].name) + '»') : ''; }
    var lines = D.FACTIONS.map(function(F, f) {
      var x = (sum && sum[f]) || (ev ? ev.filter(function(y) { return y.f === f; }).slice(-1)[0] : null), ok = false, t;
      if ((x && x.kind === 'dead') || (!x && s.fac[f].dead)) return '';
      if (!x || x.kind === 'idle') t = 'мало теней — копила силы, хода не было';
      else if (x.kind === 'calm') t = 'без теней — затихла, хода не было';
      else if (x.kind === 'kept') t = 'обет соблюдён, хода не было';
      else if (x.kind === 'lazaret') t = 'лазарет, хода не было';
      else if (x.kind === 'hold') t = 'целей нет, хода не было';
      else if (x.kind === 'take') { ok = true; t = (/возвращает/.test(x.text) ? 'вернула ' : 'заняла ') + q(x.node); }
      else if (x.kind === 'siege') { ok = true; t = 'осадила город ' + q(x.node); }
      else if (x.kind === 'fall') { ok = true; t = 'взяла город ' + q(x.node); }
      else if (x.kind === 'fortify') { ok = true; t = 'укрепила ' + q(x.node); }
      else if (x.kind === 'repelled') t = 'натиск на ' + q(x.node) + ' отбит';
      else if (x.kind === 'broken') t = (x.why === 'bargain' || !(x.node >= 0 && D.NODES[x.node])) ? (WHY[x.why] || 'план сорван') : ('цель ' + q(x.node) + ' недосягаема: ' + (WHY[x.why] || 'план сорван'));
      else t = (/Перемирие/.test(x.text) ? 'обет соблюдён, отступила' : 'без теней отступила') + (x.node >= 0 && D.NODES[x.node] ? ', ' + q(x.node) + ' свободна' : '');
      return '<li class="' + (ok ? 'is-done' : 'is-broken') + '"><b>' + e(F.name) + '</b>: ' + (ok ? 'план исполнен' : 'план сорван') + ' — ' + t + '</li>';
    }).filter(Boolean);
    return lines.length ? '<div class="c3-wkplans">' + artImg('scene-week', 'c3-scene-sm') + '<div class="dt-label">🌑 Планы пороков на прошлой неделе</div><ul>' + lines.join('') + '</ul></div>' : '';
  }
  function ritualHtml(s) {
    if (!s || typeof M.mondayRitual !== 'function') return '';
    var r = M.mondayRitual(s, NDC3.weekSummary && NDC3.weekSummary());
    if (!r) return '';
    var a = r.action || { kind: 'map' }, btnHtml = '';
    if (a.kind === 'fortify') {
      btnHtml = '<button type="button" class="demo-btn primary c3-ritual-btn" data-c3-ritual="fortify" data-n="' + a.node + '" data-gain="' + a.defGain + '">🛡 Укрепить «' + e(a.nodeName) + '» (+' + a.defGain + ' об. за ' + a.cost + ' ' + a.resIcon + ')</button>';
    } else if (a.kind === 'truce') {
      btnHtml = '<button type="button" class="demo-btn primary c3-ritual-btn" data-c3-ritual="truce" data-f="' + a.f + '">🕊 Обет с «' + e(a.facName) + '» (неделя без срывов «' + e(a.sphereName) + '»)</button>';
    } else {
      btnHtml = '<button type="button" class="demo-btn primary c3-ritual-btn" data-c3-ritual="map">🗺 Перейти на карту Королевства</button>';
    }
    return '<div class="c3-ritual" role="region" aria-label="Понедельничный ритуал">' +
      '<div class="c3-ritual-h">🧭 Понедельничный ритуал</div>' +
      '<div class="c3-ritual-ok">✦ ' + e(r.echoOk) + '</div>' +
      (r.echoRisk ? '<div class="c3-ritual-risk">⚑ ' + e(r.echoRisk) + '</div>' : '') +
      btnHtml + '</div>';
  }

  function introHtml(s) {
    if (!s.nw) return '';
    var pic = artImg('scene-newmap', 'c3-scene') || artImg('key-land', 'c3-scene');
    return '<div class="c3-intro" role="note">' + pic + '<div class="c3-intro-t">🗺 Новая кампания</div>' +
      '<div class="c3-intro-b">Правила обновились: «Твердыни» ушли в летопись, игра теперь одна — «Королевство». Карта начата заново. Карточки, ранги и характеристики на месте' + (s.lg ? ', а заслуги прежней игры перешли бонусами наследия' : '') + '.</div>' +
      '<ul class="c3-intro-l"><li>Каждое дело даёт ход герою своей сферы.</li><li>Золото одно — казна Королевства: за дела и задания до ' + D.C.DEED_GOLD_CAP_DAY + ' 💰 в день.</li><li>Взятый оплот порока даёт ключ вызова Поверенного Тьмы.</li></ul>' +
      '<button type="button" class="demo-btn primary" data-c3="intro">Понятно, к карте</button></div>';
  }
  function bossHtml(s) {
    var bi = NDC3.bossInfo(); if (!bi) return '';
    var b = bi.active || ((s.bk || 0) > 0 ? bi.next : null);
    if (!b) return '';
    var phI = bi.active ? bi.phase : 0, pp = b.phaseProg || [], curProg = pp[phI] || null;
    var phases = b.phases.map(function(t, i) {
      var pTag = (i === phI && pp[i] && pp[i].text) ? (' <b class="c3-bprog">(' + e(pp[i].text) + ')</b>') : '';
      return '<li class="c3-bph' + (i < phI ? ' is-done' : (i === phI ? ' is-now' : '')) + '">' + (i < phI ? '✅' : (i === phI ? '🎯' : '🔒')) + ' Фаза ' + (i + 1) + '/3: ' + e(t) + pTag + '</li>';
    }).join('');
    var hintHtml = (curProg && curProg.hint) ? ('<div class="c3-dline">ℹ ' + e(curProg.hint) + '</div>') : '', foot;
    var duelDone = Boolean(window.NDHorizon2 && typeof NDHorizon2.canBossDuel === 'function' && !NDHorizon2.canBossDuel(b.num));
    var duelBtn = (window.NDC3BattleUI && typeof NDC3BattleUI.openBossShowdown === 'function' && !s.done)
      ? ('<button type="button" class="c3-mini" data-c3="boss-duel" data-bnum="' + b.num + '">' + (duelDone ? '✓ Гвардия разбита (реванш · 0 ОД)' : '⚔ Штурм Гвардии (0 ОД · +20💰)') + '</button>') : '';
    if (bi.accepted) foot = hintHtml + '<div class="c3-dline c3-ok">⚔ Вызов принят — фаза ' + (phI + 1) + '/3' + (curProg && curProg.text ? (' (' + e(curProg.text) + ')') : '') + '. Условие считается по делам сегодня.</div>' + (duelBtn ? '<div class="c3-acts">' + duelBtn + '</div>' : '');
    else if (!bi.canToday) foot = hintHtml + '<div class="c3-dline">⚔ Попытка сегодня использована — возвращайся завтра.</div>' + (duelBtn ? '<div class="c3-acts">' + duelBtn + '</div>' : '');
    else foot = hintHtml + '<div class="c3-acts"><button type="button" class="demo-btn primary" data-c3="boss">⚔ ' + (bi.active ? 'Продолжить вызов' : 'Бросить вызов (−1 🗝)') + '</button>' + duelBtn + '</div>';
    var pad = bossPad(b.num), bpic = artImg('boss-' + pad, 'c3-boss-art'), rpic = b.relic ? artImg('relic-boss-' + pad, 'c3-relic-sm') : '';
    var head = '<div class="c3-boss-h">👑 Поверенный Тьмы: ' + (bi.active ? e(b.name) : 'бросить вызов') + '</div>' +
      '<div class="c3-dline">' + (bi.active ? '' : e(b.icon) + ' <b>' + e(b.name) + '</b> · ') + 'ключей вызова: <b>' + (s.bk || 0) + '</b> 🗝 · повержено ' + bi.defeated.length + '/' + bi.total + (b.relic ? ' · ' + rpic + ' реликвия: ' + e(b.relic) + (b.kDesc ? ' (' + e(b.kDesc) + ')' : '') : '') + '</div>';
    var bdObj = window.BossesData && Array.isArray(window.BossesData.BOSSES) ? window.BossesData.BOSSES.filter(function(x) { return x.num === b.num; })[0] : null;
    var dlgKey = !bi.active ? 'intro' : (phI === 0 ? 'intro' : (phI === 1 ? 'phase2' : 'phase3'));
    var dlgLine = bdObj && bdObj.dialogues && bdObj.dialogues[dlgKey] ? bdObj.dialogues[dlgKey] : '';
    var dlgHtml = dlgLine ? ('<div class="c3-boss-dlg">«' + e(dlgLine) + '»' + (bdObj.dialogues.vow ? '<span class="c3-boss-vow"> — «' + e(bdObj.dialogues.vow) + '»</span>' : '') + '</div>') : '';
    var curseHtml = (M.envoyCurseActive && M.envoyCurseActive(s)) ? '<div class="c3-dline c3-bad">🌑 Тень Поверенного: +5% к натиску Пороков — победи Поверенного, чтобы снять проклятие и ударить −8% по Цитадели!</div>' : '';
    return '<div class="c3-boss">' + (bpic ? '<div class="c3-boss-top">' + bpic + '<div class="c3-boss-meta">' + head + '</div></div>' : head) +
      dlgHtml + curseHtml + '<ul class="c3-bphs">' + phases + '</ul>' + foot + '</div>';
  }
  function questsToday() {
    try {
      var day = getMSKDayKey();
      if (!dailyQuests || dailyQuests.day !== day || !dailyQuests.quests || !dailyQuests.quests.length) {
        var seed = parseInt(day.replace(/-/g, ''), 10), same = !!(dailyQuests && dailyQuests.day === day);
        dailyQuests = { day: day, quests: [DQ_POOL[seed % 6], DQ_POOL[(seed + 2) % 6], DQ_POOL[(seed + 4) % 6]], done: same ? (dailyQuests.done || {}) : {}, progress: same ? (dailyQuests.progress || {}) : {} };
      }
      return dailyQuests;
    } catch (err) { return null; }
  }
  function questsHtml() {
    var dq = questsToday(); if (!dq) return '';
    return '<div class="sh-quest-board c3-quests"><div class="sh-quest-title">📋 Задания дня</div>' + dq.quests.map(function(q) {
      var text = e(QUEST_TXT[q.id] || q.text), rTag = q.res ? (' · +' + q.res + ' рес.') : '';
      if (dq.done && dq.done[q.id]) return '<div class="sh-quest done">✓ ' + text + ' (+' + q.reward + ' 💰' + rTag + ')</div>';
      var p = (dq.progress || {})[q.counter] || 0;
      return '<div class="sh-quest" role="button" tabindex="0" data-action="sh-daily-quest" data-qid="' + e(q.id) + '" data-reward="' + q.reward + '">☐ ' + q.icon + ' ' + text + ' (' + Math.min(p, q.goal) + '/' + q.goal + ') → +' + q.reward + ' 💰' + rTag + '</div>';
    }).join('') + '</div>';
  }
  function chronicleHtml(s) {
    var cap = 0, total = 20, sn = 1, thr = 0, gold = 0, units = [], bi = NDC3.bossInfo();
    try { if (Array.isArray(strongholds)) { strongholds.forEach(function(x) { if (x && x.captured) cap++; }); if (strongholds.length > 0) total = strongholds.length; } } catch (err) {}
    try { if (season && season.num) sn = season.num; } catch (err) {}
    try { thr = Number(throne) || 0; } catch (err) {}
    try { gold = Math.max(0, Math.floor(HERO.gold || 0)); } catch (err) {}
    try { D.UNIT_KEYS.forEach(function(k) { var n = (army && army.units && army.units[k]) || 0; if (n > 0) units.push(D.UNITS[k].icon + ' ' + e(D.UNITS[k].name) + ' ' + n); }); } catch (err) {}
    var lg = legacyRows(s);
    var hofHtml = '';
    if (Array.isArray(s.hof) && s.hof.length) {
      var hRows = s.hof.slice().reverse().map(function(r) {
        var pObj = (r.p && D.PACTS && D.PACTS[r.p]) ? D.PACTS[r.p] : null;
        var meta = '<b>' + r.wk + '</b> нед.' + (r.ct ? ' · 👑 В срок' : '') + (r.cyc > 0 ? ' · +' + Math.round(D.C.CYC_K * 100 * r.cyc) + '%' : '') + (pObj ? ' · ' + pObj.icon + ' ' + e(pObj.name) : '') + (r.im ? ' · 🏅 Железный Обет' : '') + (r.ti ? ' · 🎖 ' + e(r.ti) : '');
        return row('Карта ' + r.mp + ' (' + e(String(r.d || '').slice(5)) + ')', meta);
      }).join('');
      hofHtml = '<div class="c3-sheet-h2">🏆 Зал Славы Королевства (' + s.hof.length + ')</div><ul class="c3-flist">' + hRows + '</ul>';
    }
    var recHtml = '';
    if (M.personalRecords) {
      var pr = M.personalRecords(s), rRows = [];
      if (pr.bestWk) rRows.push(row('Лучший срок победы', '<b>' + pr.bestWk + '</b> нед.' + (pr.paceVsBest !== null ? (pr.paceVsBest >= 0 ? ' (сейчас в графике)' : ' (текущая нед. ' + pr.curWk + ')') : '')));
      if (pr.crownWins > 0) rRows.push(row('Побед в Срок Короны 👑', '<b>' + pr.crownWins + '</b> из ' + pr.mapsWon));
      if (pr.firstMineWk) rRows.push(row('Первая шахта карты', 'неделя <b>' + pr.firstMineWk + '</b>'));
      if (pr.firstBastionWk) rRows.push(row('Первый оплот карты', 'неделя <b>' + pr.firstBastionWk + '</b>'));
      if (pr.ch1Done) rRows.push(row('Глава 1 (Рубеж)', pr.ch1InTime ? '<b>👑 Закрыта в срок</b>' : '<b>Закрыта</b>'));
      if (pr.nemeses > 0) rRows.push(row('Повержено Немезид ☠', '<b>' + pr.nemeses + '</b>'));
      if (pr.ghostWins > 0) rRows.push(row('Побед над Призраком 👤', '<b>' + pr.ghostWins + '</b>'));
      if (rRows.length) recHtml = '<div class="c3-sheet-h2">🏅 Личные рекорды</div><ul class="c3-flist">' + rRows.join('') + '</ul>';
    }
    var unfC = M.unfoldingTier ? M.unfoldingTier(s) : null;
    var unfHtml = unfC ? ('<div class="c3-sheet-h2">🗺 Лестница похода (' + e(unfC.title) + ')</div><ul class="c3-flist">' +
      unfC.ladder.map(function(st) {
        var cls = st.tier === unfC.tier ? ' class="c3-unf-now"' : '';
        return '<li' + cls + '><b>Ступень ' + st.roman + ' · ' + e(st.name) + '</b> (' + e(st.when) + ') — ' + e(st.focus) + '</li>';
      }).join('') + '</ul>') : '';
    return '<div class="c3-sheet-card" role="document"><div class="c3-sheet-h">📜 Летопись Твердынь</div>' +
      hofHtml +
      recHtml +
      unfHtml +
      '<div class="c3-sheet-sub">Прежняя игра завершена и хранится здесь. Только просмотр: твердыни, осады и налоги больше не идут.</div>' +
      '<ul class="c3-flist">' + row('Взято твердынь', '<b>' + cap + '</b>/' + total) + row('Сезон', String(sn)) + row('Трон', thr > 0 ? 'ступень ' + thr : 'не занят') +
      row('Поверенные Тьмы', bi ? (bi.defeated.length ? bi.defeated.length + '/' + bi.total + ': ' + e(bi.defeated.join(', ')) : 'не повержены (0/' + bi.total + ')') : '—') +
      row('Армия', units.length ? units.join(' · ') : 'распущена') + row('Монеты прежней казны', gold + ' 💰 (заморожены)') + '</ul>' +
      '<div class="c3-sheet-h2">🏺 Что перешло в Королевство</div>' + (lg ? '<ul class="c3-flist">' + lg + '</ul>' : '<div class="c3-sheet-sub">Бонусов наследия нет: прежняя игра не успела их накопить.</div>') +
      '<div class="c3-sheet-foot"><button type="button" class="demo-btn" data-c3="chron-close">Закрыть</button></div></div>';
  }
  function battleSfx(win) {
    try {
      var A = window.NDAudio;
      if (!A) return;
      if (typeof A.battleSfx === 'function') { A.battleSfx(win ? 'win' : 'lose'); return; }
      if (typeof A.tone !== 'function') return;
      if (win) {
        A.tone('siege', 220, 0.14, 'triangle', 0.14, 150);
        setTimeout(function() { A.tone('reward', 440, 0.16, 'triangle', 0.14); }, 70);
        setTimeout(function() { A.tone('reward', 554, 0.18, 'triangle', 0.14); }, 150);
        setTimeout(function() { A.tone('reward', 659, 0.28, 'triangle', 0.16); }, 230);
      } else {
        A.tone('siege', 170, 0.22, 'sawtooth', 0.13, 95);
        setTimeout(function() { A.tone('siege', 115, 0.30, 'triangle', 0.15, 70); }, 130);
      }
    } catch (err) {}
  }
  function battleHtml(res) {
    var n = D.NODES[res.node], sp = SPH[res.hero], stObj = D.STANCES[res.stance], ctObj = stObj ? D.TACTICS[stObj.counter] : null;
    var bgId = res.node === D.LAIR ? 'battle-lair' : ('battle-' + (n.sphere || sp));
    var bgImg = artImg(bgId, 'c3-bstage-bg');
    var heroFace = medalArt(HERO_IMG[sp], HERO_ART[sp], TONE[sp], 'c3-bface is-face');
    var enemyFace, enemyName;
    if (res.node === D.LAIR) {
      enemyFace = medalArt('c3-vice-lord', 'crowned-skull', 'iron', 'c3-bface is-face is-enemy');
      enemyName = 'Цитадель Пороков';
    } else if (res.faction >= 0) {
      var F = D.FACTIONS[res.faction];
      enemyFace = medalArt('c3-vice-' + F.id, VICE_ART[res.faction], 'iron', 'c3-bface is-face is-enemy');
      enemyName = F.name;
    } else {
      enemyFace = medalArt(nodeArtId(n), TYPE_ART[n.type] || 'watchtower', 'iron', 'c3-bface is-tok is-enemy');
      enemyName = n.name;
    }
    var cmpB = M.battleCompareMeta ? M.battleCompareMeta(res) : null, atkDisp = cmpB ? cmpB.atkLabel : String(res.atk), defDisp = cmpB ? cmpB.defLabel : String(res.def);
    var atkStr = 'Сила <b>' + res.baseAtk + '</b>';
    if (!res.countered && res.stance === 'ambush') atkStr += ' × Засада −' + (res.pact === 'duel' ? '15' : '10') + '%';
    if (res.tactic && res.tactic.kind === 'rush') atkStr += ' × Натиск +' + Math.round(res.effP * 100) + '%';
    if (res.atk !== res.baseAtk || (cmpB && cmpB.showFrac)) atkStr += ' = <b>' + atkDisp + '</b>';
    var defStr = (res.def !== res.baseDef || (cmpB && cmpB.showFrac)) ? ('обороны ' + res.baseDef + ' → <b>' + defDisp + '</b>') : ('обороны <b>' + defDisp + '</b>');
    var stNote = stObj ? (res.countered ? ' (стойка «' + e(stObj.name) + '» снята · ответ ×2)' : ' (стойка «' + e(stObj.name) + '» действовала)') : '';
    var tacNote = (res.tactic && res.tactic.kind === 'formation') ? ' · Строй −' + Math.min(90, Math.round(res.effP * 150)) + '% потерь' : '';
    if (res.raidUsed) tacNote += ' · Вылазка −20% потерь';
    var relParts = [];
    if (res.relicAtk > 0) relParts.push('+' + Math.round(res.relicAtk * 100) + '% сила');
    if (res.relicAttr > 0) relParts.push('−' + Math.round(res.relicAttr * 100) + '% потерь');
    if (res.relicTactic > 0) relParts.push('+' + Math.round(res.relicTactic * 100) + '% тактика');
    if (relParts.length) tacNote += ' · 🏺 Реликвии (' + relParts.join(', ') + ')';
    if (M.upgradeLvl) {
      var sNow = NDC3.getState();
      var uw = sNow ? M.upgradeLvl(sNow, 'wpn') : 0, ua = sNow ? M.upgradeLvl(sNow, 'arm') : 0;
      if (uw > 0 || ua > 0) {
        var up = [];
        if (uw > 0) up.push('+' + (uw * 6) + '% сила');
        if (ua > 0) up.push('−' + (ua * 8) + '% потерь');
        tacNote += ' · ⚒ Арсенал (' + up.join(', ') + ')';
      }
    }
    var mathLine = atkStr + ' против ' + defStr + stNote + tacNote;

    var lossParts = D.UNIT_KEYS.filter(function(k) { return res.losses && res.losses[k] > 0; }).map(function(k) {
      return '<span class="c3-upill">' + unitIcon(k) + ' −' + res.losses[k] + '</span>';
    });
    var lossLine = lossParts.length ? lossParts.join(' · ') + ' <span class="c3-bmuted">(' + Math.round(res.attritionPct * 100) + '%)</span>' : 'Без потерь';

    var extra = '';
    if (res.win) {
      var lootParts = [];
      if (res.loot && res.loot.g > 0) lootParts.push('+' + res.loot.g + ' 💰');
      if (res.loot && res.loot.r > 0 && res.loot.rKey) lootParts.push('+' + res.loot.r + ' ' + D.RES_ICON[res.loot.rKey] + ' ' + e(D.RES_NAME[res.loot.rKey]));
      if (lootParts.length) extra += '<div class="c3-bline"><b>Добыча:</b> ' + lootParts.join(' · ') + '</div>';
    } else {
      var diff = cmpB ? cmpB.deficit : Math.max(1, res.def - res.atk + 1), lack = cmpB ? cmpB.lackPct : (res.atk > 0 ? Math.max(1, Math.ceil(diff / res.atk * 100)) : 100);
      var tip = (cmpB && cmpB.showFrac && cmpB.fracBelow) ? ('Фактическая сила <b>' + cmpB.atkLabel + '</b> против <b>' + cmpB.defLabel + '</b>: не хватило <b>' + Math.abs(cmpB.rawGap).toFixed(1) + '</b> (нужно ≥ ' + cmpB.needAtk + ', ~' + lack + '%).')
        : (cmpB && cmpB.showFrac) ? ('После округления ничья (<b>' + cmpB.atkLabel + '→' + res.atk + '</b> vs <b>' + cmpB.defLabel + '→' + res.def + '</b>): для победы нужно > ' + res.def + ', не хватило <b>+' + diff + '</b> (~' + lack + '%).')
        : (cmpB && cmpB.isTie) ? ('Ничья по силе (<b>' + res.atk + '=' + res.def + '</b>): для победы нужен перевес (> ' + res.def + '), не хватило <b>+' + diff + '</b> (~' + lack + '%).')
        : ('Не хватило <b>+' + diff + '</b> силы (нужно ≥ ' + (res.def + 1) + (lack <= 100 ? (', ~' + lack + '%') : '') + ').');
      if (!res.countered && stObj && ctObj) {
        if (stObj.counter === 'formation') tip += ' Стойку «' + e(stObj.name) + '» гасит <b>' + ctObj.icon + ' ' + e(ctObj.name) + '</b> (режет потери, но силу не добавляет) — для победы добери армию.';
        else tip += ' Стойку «' + e(stObj.name) + '» бьёт <b>' + ctObj.icon + ' ' + e(ctObj.name) + ' (×2)</b>.';
      }
      else tip += ' Подкопи армию в городе или собери героев вместе.';
      extra += '<div class="c3-bline c3-bad">' + tip + '</div>';
    }
    if (res.effects && res.effects.length) extra += '<ul class="c3-beff">' + res.effects.map(function(x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul>';
    var majorWin = res.win && res.node === D.LAIR;
    var repairAuto = '';
    if (!res.win && !res.retreated && res.faction >= 0 && window.NDAI && typeof NDAI.isEnabled === 'function' && NDAI.isEnabled('forge')) {
      var sRep = NDC3.getState();
      if (sRep && M.facSum && M.facSum(sRep, res.faction) >= 2) {
        repairAuto = '<button type="button" class="demo-btn" data-c3="forge-repair" data-f="' + res.faction + '" data-n="' + res.node + '">⚒ Перековать привычку с ИИ</button>';
      }
    }
    return '<div class="c3-sheet-card c3-bcard' + (res.win ? ' is-win' : ' is-lose') + '" role="document">' +
      '<div class="c3-bstage">' + bgImg +
        '<div class="c3-bvs">' +
          '<div class="c3-bfighter">' + heroFace + '<span>' + e(D.HERO_NAME[sp]) + '</span></div>' +
          '<div class="c3-bmid">' + (res.win ? '⚔' : '🛡') + '</div>' +
          '<div class="c3-bfighter">' + enemyFace + '<span>' + e(enemyName) + '</span></div>' +
        '</div>' +
      '</div>' +
      (majorWin ? artImg('scene-victory', 'c3-scene-sm') : '') +
      '<div class="c3-sheet-h ' + (res.win ? 'c3-ok' : 'c3-bad') + '">' + (res.win ? '⚔ Победа' : '💢 Штурм отбит') + '</div>' +
      '<div class="c3-sheet-sub">' + e(n.name) + ' · ' + e(TYPE_NAME[n.type] || '') + '</div>' +
      (M.decisiveFactor ? '<div class="c3-bline c3-decisive"><b>Решающий фактор:</b> ' + e(M.decisiveFactor(res)) + '</div>' : '') +
      '<div class="c3-bline c3-bmath">' + mathLine + '</div>' +
      '<div class="c3-bline"><b>Потери:</b> ' + lossLine + '</div>' +
      extra +
      '<div class="c3-sheet-foot">' + repairAuto + '<button type="button" class="demo-btn primary" data-c3="battle-close">Дальше</button></div></div>';
  }
  function openBattle(res) {
    if (!res) { if (battleEl) { battleEl.remove(); battleEl = null; restoreSheetFocus('battle'); } return; }
    if (!battleEl) {
      saveSheetFocus('battle');
      battleEl = document.createElement('div'); battleEl.id = 'c3Battle'; battleEl.className = 'c3-sheet';
      battleEl.setAttribute('role', 'dialog'); battleEl.setAttribute('aria-modal', 'true'); battleEl.setAttribute('aria-label', 'Итог боя');
      battleEl.addEventListener('click', function(ev) {
        var rb = ev.target.closest('[data-c3="forge-repair"]');
        if (rb && window.NDAI && typeof NDAI.openForgeModal === 'function') {
          var fi = parseInt(rb.dataset.f, 10), nid = parseInt(rb.dataset.n, 10), spF = SPH[fi];
          var facNm = (D.FACTIONS[fi] && D.FACTIONS[fi].name) || '';
          var allCards = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []).filter(function(c) { return c && !c.trad; });
          var fCards = allCards.filter(function(c) { return D.SPHERE_OF_STAT[c.stat] === spF; });
          fCards.sort(function(a, b) { return (a.streak || 0) - (b.streak || 0); });
          var tgtC = fCards[0] || allCards[0] || null;
          if (!tgtC) { showToast('Кузня', 'В этой сфере нет карточек для правки', 'save'); return; }
          var openedF = NDAI.openForgeModal(tgtC.id, { mode: 'repair', battleCtx: 'Поражение у «' + ((D.NODES[nid] && D.NODES[nid].name) || '') + '» против «' + facNm + '»' });
          if (openedF !== false) openBattle(null);
          return;
        }
        if (ev.target === battleEl || ev.target.closest('[data-c3="battle-close"]')) openBattle(null);
      });
      document.body.appendChild(battleEl);
    }
    battleEl.innerHTML = battleHtml(res);
    var b = battleEl.querySelector('[data-c3="battle-close"]'); if (b) b.focus();
  }

  function fillTpl(str, sp) {
    if (!str) return '';
    if (!sp) return str;
    var rk = D.RES_KEY[sp], fi = SPH.indexOf(sp);
    return String(str)
      .replace(/\{SG\}/g, GEN[sp] || '')
      .replace(/\{S\}/g, D.SPHERE_NAME[sp] || '')
      .replace(/\{R\}/g, (D.RES_ICON[rk] || '') + ' ' + (D.RES_NAME[rk] || ''))
      .replace(/\{F\}/g, (fi >= 0 && D.FACTIONS[fi]) ? D.FACTIONS[fi].name : '');
  }
  function orderByKind(kind) {
    for (var i = 0; i < D.ORDERS.length; i++) if (D.ORDERS[i].id === kind) return D.ORDERS[i];
    return null;
  }
  function orderView(code) {
    var p = M.parseOrder(code), meta = orderByKind(p.kind), sp = p.sp >= 0 ? SPH[p.sp] : null;
    if (!meta) return null;
    return { code: code, kind: p.kind, sp: sp, goal: meta.goal, name: fillTpl(meta.name, sp), sub: fillTpl(meta.sub, sp), rew: fillTpl(meta.rew, sp) };
  }
  function orderHtml(s) {
    if (s.done || !D.ORDERS.length) return '';
    if (s.ord && s.ord.d === s.day && s.ord.k) {
      var ov = orderView(s.ord.k); if (!ov) return '';
      var prog = s.ord.f ? '<span class="c3-ok">✓ выполнено</span>' : ((ov.kind === 'raid' && s.ord.n >= 2) ? '<span class="c3-ok">⚔ готов к бою</span>' : ('<b>' + s.ord.n + '/' + ov.goal + '</b>'));
      return '<div class="c3-ord-bar" role="status">📜 <b>Приказ: ' + e(ov.name) + '</b> — ' + prog + ' <span class="c3-ord-rew">· ' + e(ov.rew) + '</span></div>';
    }
    var codes = M.offerOrders(s);
    var btns = codes.map(function(code, i) {
      var ov = orderView(code); if (!ov) return '';
      var ico = ov.sp ? artImg(HERO_IMG[ov.sp], 'c3-ord-ico') : '<span class="c3-ord-em" aria-hidden="true">📜</span>';
      return '<button type="button" class="c3-ord-btn" data-c3="ord" data-i="' + i + '" title="' + e(ov.sub + ' → ' + ov.rew) + '">' +
        '<span class="c3-ord-top">' + ico + '<b>' + e(ov.name) + '</b></span>' +
        '<span class="c3-ord-sub">' + e(ov.sub) + '</span>' +
        '<span class="c3-ord-rw">' + e(ov.rew) + '</span></button>';
    }).join('');
    return '<div class="c3-ord"><div class="c3-ord-h">📜 Приказ дня <span class="c3-ord-hint">выбери 1 из 3 · зачёт дел после выбора</span></div><div class="c3-ord-grid">' + btns + '</div></div>';
  }
  function effSummary(eff, sp, s) {
    if (!eff) return '';
    var out = [], rk = D.RES_KEY[sp];
    if (eff.g > 0) out.push('+' + eff.g + ' 💰');
    if (eff.r > 0) out.push('+' + eff.r + ' ' + D.RES_ICON[rk]);
    if (eff.u) D.UNIT_KEYS.forEach(function(k) { if (eff.u[k] > 0) out.push('+' + eff.u[k] + ' ' + D.UNITS[k].icon); });
    if (eff.xp > 0) out.push('+' + eff.xp + ' опыта');
    if (eff.sh > 0) out.push('−' + eff.sh + ' тень');
    if (eff.def > 0) out.push('+' + ((s && M.planFxDef) ? M.planFxDef(s) : eff.def) + ' обороны до пн');
    if (eff.rev > 0) out.push('открыть карту (r=' + eff.rev + ')');
    return out.join(', ');
  }
  function costSummary(cost, sp) {
    if (!cost) return '';
    var out = [], rk = D.RES_KEY[sp];
    if (cost.ap > 0) out.push('−' + cost.ap + ' ход');
    if (cost.g > 0) out.push('−' + cost.g + ' 💰');
    if (cost.r > 0) out.push('−' + cost.r + ' ' + D.RES_ICON[rk]);
    return out.join(', ');
  }
  function promiseHtml(s) {
    if (!s.evp) return '';
    var ev = (M.activePromiseEvent ? M.activePromiseEvent(s) : null) || D.EVENTS[s.evp.id];
    if (!ev) return '';
    var sp = SPH[s.evp.s];
    return '<div class="c3-prom">🤝 <b>Обещание («' + e(ev.title) + '»):</b> сделай дело сферы <b>«' + e(D.SPHERE_NAME[sp]) + '»</b> сегодня → ' + e(effSummary(ev.b && ev.b.eff, sp, s)) + '</div>';
  }
  function eventCardHtml(s, h, found) {
    var n = D.NODES[found.node], sp = n.sphere || SPH[h], ev = found.ev, pic = artImg(nodeArtId(n), 'c3-evimg') || artImg(HERO_IMG[sp], 'c3-evimg');
    function optBtn(ch, opt) {
      var r = M.canResolveEvent ? M.canResolveEvent(s, h, ch) : check(s, function(c) { return M.resolveEvent(c, h, ch, { dryRun: true }); });
      var cTxt = costSummary(opt.cost, sp), eTxt = effSummary(opt.eff, sp, s);
      var outTxt = (cTxt ? cTxt + ' → ' : '') + (opt.promise ? 'при деле ' + (GEN[sp] || D.SPHERE_NAME[sp]) + ': ' : '') + eTxt;
      var why = r.reason === 'ap' ? 'Не хватает ходов' : (r.reason === 'gold' ? 'Не хватает золота' : (r.reason === 'res' ? 'Не хватает ресурса' : ''));
      return '<button type="button" class="c3-evbtn" data-c3="ev" data-c="' + ch + '"' + (r.ok ? '' : ' disabled title="' + e(why) + '"') + '>' +
        '<span class="c3-evlbl">' + e(fillTpl(opt.label, sp)) + '</span>' +
        '<span class="c3-evout">' + e(outTxt) + '</span></button>';
    }
    var chainTag = ev.chainStep ? (' <span class="c3-evchain">⛓ ' + e(ev.chain || 'Цепочка') + ' · Гл. ' + (ev.chainStep === 3 ? 'III' : 'II') + '</span>') : '';
    return '<div class="c3-evcard"><div class="c3-evhead">' + pic + '<div><div class="c3-evtitle">✨ ' + e(ev.title) + chainTag + '</div><div class="c3-evtext">' + e(fillTpl(ev.text, sp)) + '</div></div></div>' +
      '<div class="c3-evopts">' + optBtn('a', ev.a) + optBtn('b', ev.b) + '</div>' +
      '<div class="c3-evfoot"><button type="button" class="c3-mini" data-c3="ev-later">Позже (до понедельника)</button></div></div>';
  }

  function relicsPanel() {
    var rb = (NDC3.relicBonuses ? NDC3.relicBonuses() : (M.getRelics ? M.getRelics() : null));
    if (!rb || !rb.activeCount) return '';
    var caps = D.RELIC_CAPS || {}, pct = function(v) { return Math.round(v * 100) + '%'; };
    var rows = [];
    if (rb.atk > 0) rows.push(row('⚔ Сила армий', '+' + pct(rb.atk) + ' <span class="c3-bmuted">(кап ' + pct(caps.atk) + ')</span>'));
    if (rb.attr > 0) rows.push(row('🛡 Потери в бою', '−' + pct(rb.attr) + ' <span class="c3-bmuted">(кап ' + pct(caps.attr) + ')</span>'));
    if (rb.def > 0) rows.push(row('🏰 Оборона узлов', '+' + pct(rb.def) + ' <span class="c3-bmuted">(кап ' + pct(caps.def) + ')</span>'));
    if (rb.income > 0) rows.push(row('💰 Доход городов', '+' + pct(rb.income) + ' <span class="c3-bmuted">(кап ' + pct(caps.income) + ')</span>'));
    if (rb.hire > 0) rows.push(row('🤝 Скидка найма', '−' + pct(rb.hire) + ' <span class="c3-bmuted">(кап ' + pct(caps.hire) + ')</span>'));
    if (rb.build > 0) rows.push(row('🏗 Скидка построек', '−' + pct(rb.build) + ' <span class="c3-bmuted">(кап ' + pct(caps.build) + ')</span>'));
    if (rb.shadow > 0) rows.push(row('🌑 Ослабление теней', '−' + pct(rb.shadow) + ' <span class="c3-bmuted">(кап ' + pct(caps.shadow) + ')</span>'));
    if (rb.loot > 0) rows.push(row('🪙 Добыча с узлов', '+' + pct(rb.loot) + ' <span class="c3-bmuted">(кап ' + pct(caps.loot) + ')</span>'));
    if (rb.tactic > 0) rows.push(row('🎯 Бонус тактик', '+' + pct(rb.tactic) + ' <span class="c3-bmuted">(кап ' + pct(caps.tactic) + ')</span>'));
    if (Array.isArray(rb.sets) && rb.sets.length && D.RELIC_SETS) {
      rb.sets.forEach(function(sid) {
        var sm = D.RELIC_SETS[sid];
        if (sm) rows.push(row(sm.icon + ' ' + e(sm.name), e(sm.desc)));
      });
    }
    var body = '<ul class="c3-flist">' + rows.join('') + '</ul>' +
      '<div class="c3-relic-foot"><span>Экипировано: ' + rb.eqCount + '/9 · трофеев боссов: ' + rb.bossCount + '/11 · 0 ОД</span>' +
      '<button type="button" class="c3-mini" data-action="switch-view" data-view="inv">→ К реликвиям</button></div>';
    return det('relics', '🏺 Реликвии и трофеи (' + rb.activeCount + ')', body, openK.relics);
  }

  function chronicle(open) {
    if (!open) { if (chronEl) { chronEl.remove(); chronEl = null; restoreSheetFocus('chron'); } return; }
    var s = NDC3.getState(); if (!s) return;
    if (!chronEl) {
      saveSheetFocus('chron');
      chronEl = document.createElement('div'); chronEl.id = 'c3Chronicle'; chronEl.className = 'c3-sheet';
      chronEl.setAttribute('role', 'dialog'); chronEl.setAttribute('aria-modal', 'true'); chronEl.setAttribute('aria-label', 'Летопись Твердынь');
      chronEl.addEventListener('click', function(ev) { if (ev.target === chronEl || ev.target.closest('[data-c3="chron-close"]')) chronicle(false); });
      document.body.appendChild(chronEl);
    }
    chronEl.innerHTML = chronicleHtml(s);
    var b = chronEl.querySelector('button');
    if (b) { try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } }
    var box = chronEl.querySelector('.c3-sheet-card'); if (box) box.scrollTop = 0;
  }

  var dosEl = null, dosHero = 0, dosTab = 'hero';
  function dossierHtml(s) {
    var h = (dosHero >= 0 && dosHero < 4) ? dosHero : 0, sp = SPH[h], hero = s.heroes[h];
    var hs = M.heroStats ? M.heroStats(s, h) : { atk: 2, def: 2, spwr: 1, lead: 2 };
    var hTabs = SPH.map(function(k, i) {
      var pend = M.pendingHeroChoices ? M.pendingHeroChoices(s, i) : 0;
      return '<button type="button" class="c3-dos-htab' + (i === h ? ' is-on' : '') + '" data-dos="hero" data-h="' + i + '" data-sphere="' + k + '" aria-pressed="' + (i === h ? 'true' : 'false') + '">' +
        e(D.HERO_NAME[k]) + (pend > 0 ? ' <span class="c3-dos-star">★' + pend + '</span>' : '') + '</button>';
    }).join('');
    var sTabs = [
      ['hero', '🎖 Полководец'],
      ['arsenal', '⚔ Арсенал'],
      ['grimoire', '✨ Гримуар']
    ].map(function(t) {
      return '<button type="button" role="tab" id="c3DosTab-' + t[0] + '" aria-selected="' + (dosTab === t[0] ? 'true' : 'false') + '" aria-controls="c3DosPanel" class="c3-dos-tab' + (dosTab === t[0] ? ' is-on' : '') + '" data-dos="tab" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    var body = '';
    if (dosTab === 'hero') {
      var xpNeed = (D.C.XP_PER_LVL || 10) * hero.lvl;
      var statsGrid = '<div class="c3-dos-stats">' +
        '<div class="c3-dos-st"><span>⚔ Атака</span><b>' + hs.atk + '</b></div>' +
        '<div class="c3-dos-st"><span>🛡 Защита</span><b>' + hs.def + '</b></div>' +
        '<div class="c3-dos-st"><span>🔮 Сила магии</span><b>' + hs.spwr + '</b></div>' +
        '<div class="c3-dos-st"><span>📖 Лидерство</span><b>' + hs.lead + '</b></div></div>';
      var perks = M.heroPerks ? M.heroPerks(s, h) : [];
      var offer = M.perkOffer ? M.perkOffer(s, h) : [];
      var perkPickedHtml = perks.length
        ? '<div class="c3-dos-list">' + perks.map(function(pk) {
            var pm = D.HERO_PERKS && D.HERO_PERKS[pk];
            return '<div class="c3-dos-item"><b>' + (pm ? pm.icon + ' ' + e(pm.name) : e(pk)) + '</b><span>' + e(pm ? pm.desc : '') + '</span></div>';
          }).join('') + '</div>'
        : '<div class="c3-bmuted">Навыки открываются на ур. 2, 4 и 6.</div>';
      var perkOfferHtml = (!s.done && offer.length)
        ? '<div class="c3-dos-pick"><div class="c3-twbox-h"><span>★ Выбери навык (0 ОД)</span>' +
          (offer.length >= 3 ? '<span class="c3-ok">✦ Озарение от дел</span>' : '<span class="c3-bmuted">дело сферы → 3-й выбор</span>') +
          '</div><div class="c3-choices">' + offer.map(function(pk) {
            var pm = D.HERO_PERKS && D.HERO_PERKS[pk];
            return '<button type="button" data-dos="pick-perk" data-pk="' + pk + '"><b>' + (pm ? pm.icon + ' ' + e(pm.name) : e(pk)) + '</b>' + e(pm ? pm.desc : '') + '</button>';
          }).join('') + '</div></div>'
        : '';
      var curSpec = M.heroSpec ? M.heroSpec(s, h) : null;
      var specPair = D.HERO_SPECS && D.HERO_SPECS[sp];
      var specHtml = '';
      if (curSpec && specPair && specPair[curSpec]) {
        var sm = specPair[curSpec];
        specHtml = '<div class="c3-dos-item"><b>🎓 Путь: ' + sm.icon + ' ' + e(sm.name) + '</b><span>' + e(sm.desc) + '</span></div>';
      } else if (!s.done && specPair && (hero.sk >= 1 || hero.lvl >= 2)) {
        specHtml = '<div class="c3-dos-pick"><div class="c3-twbox-h"><span>🎓 Выбор пути полководца (0 ОД)</span><span class="c3-bmuted">на карту</span></div><div class="c3-choices">' +
          '<button type="button" data-dos="choose-spec" data-br="a"><b>' + specPair.a.icon + ' ' + e(specPair.a.name) + '</b>' + e(specPair.a.desc) + '</button>' +
          '<button type="button" data-dos="choose-spec" data-br="b"><b>' + specPair.b.icon + ' ' + e(specPair.b.name) + '</b>' + e(specPair.b.desc) + '</button></div></div>';
      } else {
        specHtml = '<div class="c3-bmuted">Выбор пути полководца откроется на ур. 2 или после тайника.</div>';
      }
      var curUlt = M.heroUltEvo ? M.heroUltEvo(s, h) : null;
      var ultPair = D.HERO_ULT_EVOS && D.HERO_ULT_EVOS[sp];
      var baseAb = D.HERO_ABILITIES && D.HERO_ABILITIES[sp];
      var ultHtml = '';
      if (curUlt && ultPair && ultPair[curUlt]) {
        var um = ultPair[curUlt];
        ultHtml = '<div class="c3-dos-item"><b>⚡ Умение: ' + um.icon + ' ' + e(um.name) + '</b><span>' + e(um.desc) + '</span></div>';
      } else if (!s.done && ultPair && hero.lvl >= 4) {
        ultHtml = '<div class="c3-dos-pick"><div class="c3-twbox-h"><span>⚡ Эволюция умения (ур. 4+, 0 ОД)</span><span class="c3-bmuted">вместо базового</span></div><div class="c3-choices">' +
          '<button type="button" data-dos="ult-evo" data-br="a"><b>' + ultPair.a.icon + ' ' + e(ultPair.a.name) + '</b>' + e(ultPair.a.desc) + '</button>' +
          '<button type="button" data-dos="ult-evo" data-br="b"><b>' + ultPair.b.icon + ' ' + e(ultPair.b.name) + '</b>' + e(ultPair.b.desc) + '</button></div></div>';
      } else if (baseAb) {
        ultHtml = '<div class="c3-dos-item"><b>' + baseAb.icon + ' ' + e(baseAb.name) + '</b><span>' + e(baseAb.desc) + ' · эволюция на ур. 4</span></div>';
      }
      body = '<div class="c3-dos-head"><b>' + e(D.HERO_NAME[sp]) + '</b> · ур. ' + hero.lvl + ' (опыт ' + hero.xp + '/' + xpNeed + ') · сила ' + M.armyPower(s, h) + '</div>' +
        statsGrid + specHtml + perkOfferHtml + '<div class="c3-dos-sec">Навыки (' + perks.length + '/3)</div>' + perkPickedHtml +
        '<div class="c3-dos-sec">Боевое умение</div>' + ultHtml;
    } else if (dosTab === 'arsenal') {
      var rf = M.heroFieldRelics ? M.heroFieldRelics(s, h) : { slots: [null, null], sets: [], awakened: false };
      var isCapA = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, h));
      var bag = Array.isArray(s.bag) ? s.bag : [];
      var bagFull = bag.length >= 8;
      var awakeTxt = rf.awakened ? '<span class="c3-ok">✦ Пробуждено делом сферы</span>' : '<span class="c3-bmuted">Закрой дело сферы «' + e(D.SPHERE_NAME[sp]) + '» для пробуждения ✦</span>';
      var slotHtml = [0, 1].map(function(sl) {
        var rid = rf.slots[sl], rm = rid && D.FIELD_RELICS && D.FIELD_RELICS[rid];
        var slLbl = sl === 0 ? '⚔ Оружие / Знамя' : '💍 Талисман';
        if (!rm) return '<div class="c3-dos-slot"><div class="c3-bmuted">' + slLbl + ' — пусто</div></div>';
        var unDis = Boolean(s.done || isCapA || bagFull);
        var unWhy = s.done ? 'Карта завершена' : (isCapA ? 'Герой в плену' : (bagFull ? 'Обоз полон (8/8)' : ''));
        var xfers = [0, 1, 2, 3].filter(function(oh) { return oh !== h; }).map(function(oh) {
          var ohCap = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, oh));
          var xDis = Boolean(s.done || isCapA || ohCap);
          var xWhy = s.done ? 'Карта завершена' : ((isCapA || ohCap) ? 'Герой в плену' : '');
          return '<button type="button" class="c3-mini" data-dos="transfer" data-sl="' + sl + '" data-to="' + oh + '"' + (xDis ? ' disabled title="' + e(xWhy) + '"' : '') + '>→ ' + e(D.HERO_NAME[SPH[oh]]) + '</button>';
        }).join('');
        return '<div class="c3-dos-slot is-filled"><b>' + rm.icon + ' ' + e(rm.name) + '</b>' +
          '<div>' + e(rm.base) + '</div>' +
          '<div class="' + (rf.awakened ? 'c3-ok' : 'c3-bmuted') + '">✦ ' + e(rm.awake) + '</div>' +
          '<div class="c3-dos-acts"><button type="button" class="c3-mini" data-dos="unequip" data-sl="' + sl + '"' + (unDis ? ' disabled title="' + e(unWhy) + '"' : '') + '>Снять</button>' + xfers + '</div></div>';
      }).join('');
      var setsHtml = rf.sets.length ? rf.sets.map(function(sid) {
        var st = D.FIELD_RELIC_SETS && D.FIELD_RELIC_SETS[sid];
        return st ? '<div class="c3-dos-item is-set"><b>' + st.icon + ' ' + e(st.name) + '</b><span>' + e(st.desc) + '</span></div>' : '';
      }).join('') : '';
      var eqDis = Boolean(s.done || isCapA), eqWhy = s.done ? 'Карта завершена' : 'Герой в плену';
      var bagHtml = bag.length
        ? '<div class="c3-dos-list">' + bag.map(function(rid) {
            var rm = D.FIELD_RELICS && D.FIELD_RELICS[rid];
            if (!rm) return '';
            return '<div class="c3-dos-item"><b>' + rm.icon + ' ' + e(rm.name) + '</b><span>' + e(rm.base) + ' · ✦ ' + e(rm.awake) + '</span>' +
              '<button type="button" class="c3-mini" data-dos="equip" data-rid="' + rid + '"' + (eqDis ? ' disabled title="' + e(eqWhy) + '"' : '') + '>Надеть (' + (rm.slot === 0 ? '⚔' : '💍') + ')</button></div>';
          }).join('') + '</div>'
        : '<div class="c3-bmuted">Обоз пуст — трофеи падают с Тайников, Оплотов и Немезид.</div>';
      var liv = (M.getRelics && M.getRelics().living) || {};
      var livKeys = Object.keys(liv).filter(function(k) { return liv[k] && D.LIVING_RELIC_RULES && D.LIVING_RELIC_RULES[k]; });
      var livHtml = livKeys.length
        ? '<div class="c3-dos-list">' + livKeys.map(function(k) {
            var lr = D.LIVING_RELIC_RULES[k];
            return '<div class="c3-dos-item"><b>' + lr.icon + ' ' + e(lr.name) + '</b><span>' + e(lr.desc) + '</span></div>';
          }).join('') + '</div>'
        : '<div class="c3-bmuted">Надень артефакты во вкладке «Реликвии», чтобы открыть их боевые свойства.</div>';
      body = '<div class="c3-dos-head">' + awakeTxt + '</div><div class="c3-dos-slots">' + slotHtml + '</div>' + setsHtml +
        '<div class="c3-dos-sec">Обоз кампании (' + bag.length + '/8)</div>' + bagHtml +
        '<div class="c3-dos-sec">Живые артефакты Странника (' + livKeys.length + '/9)</div>' + livHtml;
    } else {
      var mp = M.mana ? M.mana(s) : 0, maxMp = M.manaMax ? M.manaMax(s) : (D.C.MANA_MAX || 4);
      var unlocked = M.unlockedBattleSpells ? M.unlockedBattleSpells(s) : ['stoneskin', 'blind'];
      var schoolsHtml = SPH.map(function(sk, si) {
        var res = M.spellResonance && M.spellResonance(s, si);
        var spIds = (D.BATTLE_SPELL_KEYS || []).filter(function(id) { return D.SPELLS && D.SPELLS[id] && D.SPELLS[id].school === sk; });
        var rows = spIds.map(function(id) {
          var sm = D.SPELLS[id], open = unlocked.indexOf(id) >= 0;
          return '<div class="c3-dos-item' + (open ? '' : ' is-locked') + '"><b>' + sm.icon + ' ' + e(sm.name) + ' (' + sm.cost + '✨)</b>' +
            '<span>' + (open ? e(sm.desc) : ('Откроется: Зал ур. 1, ' + e(D.HERO_NAME[sk]) + ' ур. 2 или свиток из тайника')) + '</span></div>';
        }).join('');
        return '<div class="c3-dos-sec">' + e(D.SPHERE_NAME[sk]) + (res ? ' · <span class="c3-ok">✦ Резонанс +25%</span>' : ' · <span class="c3-bmuted">дело сегодня → +25%</span>') + '</div>' +
          '<div class="c3-dos-list">' + rows + '</div>';
      }).join('');
      body = '<div class="c3-dos-head">✨ Мана Дисциплины: <b>' + mp + '/' + maxMp + '</b> · Сила магии ' + e(D.HERO_NAME[sp]) + ': <b>×' + (M.spellPotency ? M.spellPotency(s, h).toFixed(2) : '1.00') + '</b></div>' + schoolsHtml;
    }
    return '<div class="c3-sheet-card c3-dos-box" data-sphere="' + sp + '">' +
      '<div class="c3-sheet-h"><b>🛡 Досье полководца</b><button type="button" class="c3-mini" data-dos="close" aria-label="Закрыть">✕</button></div>' +
      '<div class="c3-dos-heroes" role="group" aria-label="Полководцы">' + hTabs + '</div>' +
      '<div class="c3-dos-tabs" role="tablist">' + sTabs + '</div>' +
      '<div class="c3-dos-body" id="c3DosPanel" role="tabpanel" aria-labelledby="c3DosTab-' + dosTab + '">' + body + '</div>' +
      '<div class="c3-sheet-foot"><button type="button" class="demo-btn" data-dos="close">Закрыть</button></div></div>';
  }
  function openDossier(open, h, tab) {
    if (!open) { if (dosEl) { dosEl.remove(); dosEl = null; restoreSheetFocus('dos'); } return; }
    var s = NDC3.getState(); if (!s) return;
    if (typeof h === 'number' && h >= 0 && h < 4) dosHero = h;
    if (tab === 'hero' || tab === 'arsenal' || tab === 'grimoire') dosTab = tab;
    var wasNew = !dosEl;
    if (!dosEl) {
      saveSheetFocus('dos');
      dosEl = document.createElement('div'); dosEl.id = 'c3Dossier'; dosEl.className = 'c3-sheet';
      dosEl.setAttribute('role', 'dialog'); dosEl.setAttribute('aria-modal', 'true'); dosEl.setAttribute('aria-label', 'Досье полководца');
      dosEl.addEventListener('click', function(ev) {
        if (ev.target === dosEl) { openDossier(false); return; }
        var btn = ev.target.closest('[data-dos]'); if (!btn) return;
        var a = btn.dataset.dos;
        if (a === 'close') { openDossier(false); return; }
        if (a === 'hero') { dosHero = parseInt(btn.dataset.h, 10) || 0; openDossier(true); return; }
        if (a === 'tab') { dosTab = btn.dataset.t || 'hero'; openDossier(true); return; }
        if (a === 'pick-perk') { var r1 = NDC3.act.pickPerk(dosHero, btn.dataset.pk); if (r1 && r1.ok) tapHaptic('success'); return; }
        if (a === 'choose-spec') { var r2 = NDC3.act.chooseSpec(dosHero, btn.dataset.br); if (r2 && r2.ok) tapHaptic('success'); return; }
        if (a === 'ult-evo') { var r3 = NDC3.act.chooseUltEvo(dosHero, btn.dataset.br); if (r3 && r3.ok) tapHaptic('success'); return; }
        if (a === 'equip') { var r4 = NDC3.act.equipFieldRelic(dosHero, btn.dataset.rid); if (r4 && r4.ok) tapHaptic('medium'); return; }
        if (a === 'unequip') { var r5 = NDC3.act.unequipFieldRelic(dosHero, parseInt(btn.dataset.sl, 10)); if (r5 && r5.ok) tapHaptic('light'); return; }
        if (a === 'transfer') { var r6 = NDC3.act.transferFieldRelic(dosHero, parseInt(btn.dataset.sl, 10), parseInt(btn.dataset.to, 10)); if (r6 && r6.ok) tapHaptic('medium'); return; }
      });
      document.body.appendChild(dosEl);
    }
    var prevBox = dosEl.querySelector('.c3-sheet-card'), prevTop = prevBox ? prevBox.scrollTop : 0;
    dosEl.innerHTML = dossierHtml(s);
    var newBox = dosEl.querySelector('.c3-sheet-card'); if (newBox) newBox.scrollTop = prevTop;
    if (wasNew) focusFirstIn(dosEl);
  }

  function weekLabel(s) {
    var w = s.victory ? s.victory.wk : (s.wk || 0) + 1;
    var maxW = M.seasonWeeks ? M.seasonWeeks(s) : D.C.SEASON_WEEKS;
    return w <= maxW ? ('нед. ' + w + '/' + maxW) : ('нед. ' + w + ' · после Срока');
  }
  function goMap() { if (typeof switchView === 'function') switchView('strongholds'); }
  function chrome(s) {
    var d = document, k = 5 - M.lairsLeft(s), mv = NDC3.moves(), el;
    if ((el = d.getElementById('progressVal'))) el.textContent = k + '/5';
    if ((el = d.getElementById('statStrongholdsLabel'))) el.textContent = 'Оплоты Королевства';
    if ((el = d.getElementById('statStrongholds'))) el.textContent = k + ' / 5';
    if ((el = d.getElementById('progressFill'))) el.style.width = (k * 20) + '%';
    if ((el = d.getElementById('progressSlider'))) el.setAttribute('aria-valuenow', String(k * 20));
    if ((el = d.getElementById('seasonChip'))) el.textContent = weekLabel(s);
    [].forEach.call(d.querySelectorAll('.tab[data-view="strongholds"], .bnav-btn[data-view="strongholds"]'), function(b) {
      var bd = b.querySelector('.c3-badge');
      if (mv.left > 0) {
        if (!bd) { bd = d.createElement('span'); bd.className = 'c3-badge'; b.appendChild(bd); }
        bd.textContent = mv.left; bd.title = 'Непотраченных ходов: ' + mv.left;
      } else if (bd) bd.remove();
    });
    var bar = d.getElementById('dashboardBar');
    if (bar && bar.parentNode) {
      var rowEl = d.getElementById('c3Moves');
      if (!rowEl) {
        rowEl = d.createElement('div'); rowEl.id = 'c3Moves'; rowEl.className = 'c3-moves';
        rowEl.addEventListener('click', function(ev) {
          var btn = ev.target.closest('[data-hero-map], [data-guide-map]');
          if (!btn) return;
          var i = Number(btn.dataset.heroMap || btn.dataset.guideMap);
          if (!SPH[i]) return;
          var goal = Number(btn.dataset.goal);
          selH = i; selN = goal >= 0 ? goal : null; tacOpen = null;
          goMap();
          var tab = d.querySelector('.c3-tab.is-active');
          if (tab) { tab.focus({ preventScroll:true }); tab.scrollIntoView({ block:'center' }); }
        });
        bar.parentNode.insertBefore(rowEl, bar.nextSibling);
      }
      rowEl.innerHTML = '<div class="c3-moves-t"><span class="c3-move-title">Ходы сегодня: </span>' + SPH.map(function(sp, i) {
        var label = D.HERO_NAME[sp] + ' · получено сегодня ' + mv.day[i] + ' из ' + D.C.AP_CAP_DAY +
          ' · осталось ' + s.ap[i] + ' ОД' + (M.isHeroCaptive(s, i) ? ' · в плену' : '') + ' · На карту';
        return '<button type="button" class="c3-mvsp" data-sphere="' + sp + '" data-hero-map="' + i + '" title="' + e(label) + '" aria-label="' + e(label) + '">' +
          artImg(HERO_IMG[sp], 'c3-mvimg') + '<span>' + e(D.SPHERE_NAME[sp]) + '</span> <b>' + mv.day[i] + '</b>' +
          '<progress aria-hidden="true" value="' + mv.day[i] + '" max="' + D.C.AP_CAP_DAY + '"></progress></button>';
      }).join('<span class="c3-mvsep" aria-hidden="true"> · </span>') + '</div>' +
        '<button type="button" class="c3-mini" data-action="switch-view" data-view="strongholds">На карту · ' + mv.left + ' ОД</button>' + campaignLink(s);
      var ordDeck = d.getElementById('c3OrderDeck'), ordStr = orderHtml(s) + promiseHtml(s);
      if (ordStr) {
        if (!ordDeck) {
          ordDeck = d.createElement('div'); ordDeck.id = 'c3OrderDeck'; ordDeck.className = 'c3-ord-deck';
          ordDeck.addEventListener('click', function(ev) {
            var b = ev.target.closest('[data-c3="ord"]');
            if (b && !b.disabled) NDC3.act.order(parseInt(b.dataset.i, 10));
          });
          rowEl.parentNode.insertBefore(ordDeck, rowEl.nextSibling);
        }
        ordDeck.innerHTML = ordStr;
      } else if (ordDeck) ordDeck.remove();
    }
    // Получатель и цена дела могут измениться при том же запасе золота и ходов.
    var quoteKey = [s.apDay.join(','), s.cap && s.cap.h, s.cap && s.cap.to, s.idle, s.deedsToday, s.done, s.rd, s.rdm, s.own,
      s.op && s.op.h, s.op && s.op.a, s.opd].join('|');
    if (lastChrome.g !== s.res.g || lastChrome.left !== mv.left || lastChrome.quote !== quoteKey) {
      lastChrome.g = s.res.g; lastChrome.left = mv.left; lastChrome.quote = quoteKey;
      try { if (typeof updateHeroUI === 'function') updateHeroUI(); if (typeof renderDashboard === 'function') renderDashboard(); if (typeof updateStrongholdProgress === 'function') updateStrongholdProgress(); } catch (err) {}
    }
  }
  function hook() {
    if (hooked) return; hooked = true;
    var w = window, toast0 = w.showToast, act = { label: 'На карту', fn: goMap };
    function flush() { if (!pendSig) return; var t = pendSig + NDC3.goldNote(true); pendSig = ''; toast0('🗺 Королевство', t, 'save', act); }
    w.ndC3Signal = function(text) { pendSig = String(text || ''); if (pendSig) setTimeout(flush, 0); };
    if (typeof toast0 === 'function') w.showToast = function(title, body, type, action) {
      if (pendSig && !action && /^✅/.test(String(title))) { body = (body ? body + '\n' : '') + pendSig + NDC3.goldNote(true); pendSig = ''; action = act; }
      return toast0(title, body, type, action);
    };
    w.showTreasuryBreakdown = function() {
      var s = NDC3.getState(); if (!s) return;
      var upk = (M.armyUpkeep && M.armyUpkeep(s)) || 0;
      w.showToast('💰 Казна Королевства', 'В казне ' + s.res.g + ' 💰. За дела и задания сегодня: ' + (s.gd || 0) + ' из ' + D.C.DEED_GOLD_CAP_DAY + '.' + (upk > 0 ? ' Жалование элите t3–t7: −' + upk + ' 💰/д.' : '') + ' Основной доход — города, торговые пути, шахты и добыча.', 'save');
    };
    var report0 = w.showWeeklyReport;
    if (typeof report0 === 'function') w.showWeeklyReport = function() {
      report0();
      var s = NDC3.getState(), body = document.querySelector('#weeklyReportModal .modal-body'); if (!s || !body) return;
      var tile = body.querySelector('.digest-tiles .digest-tile:nth-child(4)');
      if (tile) {
        var incW = 0;
        for (var tiW = 0; tiW < 4; tiW++) if (M.townOwned(s, tiW)) incW += M.townIncome(s, tiW);
        var numEl = tile.querySelector('.dt-num'), lblEl = tile.querySelector('.dt-label');
        if (numEl) numEl.textContent = '💰 ' + s.res.g;
        if (lblEl) { if (lblEl.textContent.indexOf('💰/день') < 0) lblEl.textContent = 'казна · +' + incW + ' 💰/день'; }
        else tile.innerHTML = '<div class="dt-num">💰 ' + s.res.g + '</div><div class="dt-label">казна · +' + incW + ' 💰/день</div>';
      }
      var line = body.querySelector('.digest-tiles + .dt-label'), fill = body.querySelector('.digest-kp-fill'), k = 5 - M.lairsLeft(s);
      if (line) line.textContent = '🗺 Королевство: логова ' + k + '/5 · ' + weekLabel(s) + ' · тени пороков ' + (Math.round(M.shadowSum(s) * 10) / 10);
      if (fill) fill.style.width = (k * 20) + '%';
      var wp = weekPlansHtml(); if (wp && !body.querySelector('.c3-wkplans')) body.insertAdjacentHTML('beforeend', wp);
      var rit = ritualHtml(s); if (rit && !body.querySelector('.c3-ritual')) body.insertAdjacentHTML('beforeend', rit);
      if (!s.done && !s.bp && M.BORDER_PAIRS && !body.querySelector('.c3-wk-bp')) {
        var bpQuick = '<div class="c3-wk-bp c3-twbox"><div class="c3-twbox-h"><span>🤝 Военный Совет: Пограничный Пакт (0 ОД)</span></div><div class="c3-stgrid" role="group" aria-label="Пограничный Пакт">' +
          M.BORDER_PAIRS.map(function(pr, idx) {
            return '<button type="button" class="c3-stbtn c3-bpbtn" data-c3-ritual="bp" data-pair="' + idx + '"><span>🤝 <b>' + e(D.SPHERE_NAME[SPH[pr[0]]]) + ' + ' + e(D.SPHERE_NAME[SPH[pr[1]]]) + '</b></span><span class="c3-stsub">рубеж 1 ОД, +12%, Ф1</span></button>';
          }).join('') + '</div></div>';
        body.insertAdjacentHTML('beforeend', bpQuick);
      }
      var tradList = (typeof NDC3.traditionCards === 'function') ? NDC3.traditionCards() : [];
      if (tradList.length && !body.querySelector('.c3-wk-trad')) {
        var tradHtml = '<div class="c3-wk-trad c3-twbox"><div class="c3-twbox-h"><span>🏛 Традиции держатся?</span><span class="c3-bmuted">+10 обороны города за каждую</span></div>' +
          tradList.map(function(tc) {
            return '<div class="c3-trad-row" data-trad-id="' + tc.id + '"><span class="c3-trad-lbl">🏛 ' + e(tc.name) + '</span>' +
              '<div class="c3-trad-btns"><button type="button" class="c3-mini c3-trad-btn" data-c3-ritual="trad-hold" data-id="' + tc.id + '">✓ Держится</button>' +
              '<button type="button" class="c3-mini c3-trad-btn" data-c3-ritual="trad-break" data-id="' + tc.id + '">↩ Сорвалась</button></div></div>';
          }).join('') + '</div>';
        body.insertAdjacentHTML('beforeend', tradHtml);
      }
      var modal = document.getElementById('weeklyReportModal');
      if (modal && !modal.dataset.c3RitualBound) {
        modal.dataset.c3RitualBound = '1';
        modal.addEventListener('click', function(ev) {
          var b = ev.target.closest('[data-c3-ritual]'); if (!b || b.disabled) return;
          var kind = b.dataset.c3Ritual;
          if (kind === 'fortify') {
            var fr = NDC3.act.fortify(parseInt(b.dataset.n, 10));
            if (fr && fr.ok) { b.disabled = true; b.textContent = '✓ Узел укреплён (+' + (b.dataset.gain || M.planFxDef(NDC3.getState())) + ' обороны)'; }
          } else if (kind === 'truce') {
            var tr = NDC3.act.truce(parseInt(b.dataset.f, 10), true);
            if (tr && tr.ok) { b.disabled = true; b.textContent = '✓ Обет перемирия принят на неделю'; }
          } else if (kind === 'bp') {
            var brp = NDC3.act.chooseBorderPact && NDC3.act.chooseBorderPact(parseInt(b.dataset.pair, 10));
            if (brp && brp.ok) { var box = b.closest('.c3-wk-bp'); if (box) box.innerHTML = '<div class="c3-dline c3-ok">✓ Пограничный Пакт скреплён на неделю!</div>'; }
          } else if (kind === 'trad-hold') {
            var rowH = b.closest('.c3-trad-row');
            if (rowH) rowH.querySelectorAll('button').forEach(function(btn) { btn.disabled = true; });
            b.textContent = '✓ Держится';
          } else if (kind === 'trad-break') {
            var tid = parseInt(b.dataset.id, 10);
            if (NDC3.breakTradition && NDC3.breakTradition(tid)) {
              var rowB = b.closest('.c3-trad-row');
              if (rowB) rowB.innerHTML = '<span class="c3-dline">↩ Возвращена в колоду (ранг A)</span>';
            }
          } else if (kind === 'map') {
            if (typeof w.closeWeeklyReportModal === 'function') w.closeWeeklyReportModal();
            else modal.classList.remove('show');
            goMap();
          }
        });
      }
    };
    var tick0 = w.bossProgressTick, queued = false;
    if (typeof tick0 === 'function') w.bossProgressTick = function(st) {
      var b0 = NDC3.bossDefeatedCount ? NDC3.bossDefeatedCount() : 0;
      var r = tick0(st);
      var b1 = NDC3.bossDefeatedCount ? NDC3.bossDefeatedCount() : 0;
      if (b1 > b0 && NDC3.act && NDC3.act.onBossDefeated) NDC3.act.onBossDefeated();
      if (!queued) { queued = true; setTimeout(function() { queued = false; if (document.getElementById('c3Root')) renderCampaign3(); }, 0); }
      return r;
    };
    document.addEventListener('keydown', function(ev) {
      if (ev.key === 'Escape') {
        if (ev.defaultPrevented || document.querySelector('#confirmOverlay.show')) return;
        if (document.querySelector('.ndai-modal.is-open')) return;
        if (promptEl) closePrompt();
        else if (window.NDC3BattleUI && NDC3BattleUI.isOpen()) {
          var xb = document.querySelector('#c3TwBattle [data-tw="x"]');
          if (xb) xb.click(); else NDC3BattleUI.close();
        } else if (battleEl) openBattle(null);
        else if (fsEl) openFocusSiege(false);
        else if (dosEl) openDossier(false);
        else if (townEl) openTown(null);
        else if (chronEl) chronicle(false);
      }
    });
    var d = document, el;
    if ((el = d.getElementById('progressSlider'))) el.setAttribute('aria-label', 'Взято логов пороков');
    if ((el = d.getElementById('seasonChip'))) el.title = 'Неделя сезона';
    if ((el = d.getElementById('statStrongholds')) && el.previousElementSibling) el.previousElementSibling.textContent = 'Твердынь (летопись)';
    [].forEach.call(d.querySelectorAll('.hero-hp-meta span'), function(sp) { if (sp.textContent.indexOf('Доход твердынь') >= 0) sp.textContent = 'Каждое дело даёт ход герою Королевства'; });
    if ((el = d.querySelector('[data-action="set-reminder-freq"][data-mode="sunday"]'))) el.textContent = '🌑 Перед ходом пороков';
  }

  function comebackHtml(s) {
    if (!s || (s.idle || 0) < D.C.COMEBACK_IDLE || s.deedsToday > 0) return '';
    return '<div class="c3-comeback" role="status">⚡ Возвращение: первое дело сегодня даст <b>×2 хода</b> · города <b>' + M.townsOwned(s) + '/4</b> целы</div>';
  }
  function briefingHtml(s) {
    if (!s || s.done) return '';
    var items = [];
    for (var f = 0; f < 4; f++) {
      var fc = FCS[f];
      if (fc && fc.out === 'pass' && mineOf(s, fc) && fc.node >= 0) {
        items.push('<li><span>🌑 <b>' + e(D.FACTIONS[f].name) + '</b> пробьёт «' + e(D.NODES[fc.node].name) + '»</span><button type="button" class="c3-brief-go" data-c3="pick" data-n="' + fc.node + '">К узлу</button></li>');
      }
    }
    for (var i = 0; i < 4; i++) {
      var w = M.heroWound ? M.heroWound(s, i) : null;
      if (w) items.push('<li><span>🩸 <b>' + e(D.HERO_NAME[SPH[i]]) + '</b>: ' + e(w.name) + ' (' + w.d + 'д)</span></li>');
      if (M.heroSupply && M.heroSupply(s, i) === 0) {
        items.push('<li><span>🍞 <b>' + e(D.HERO_NAME[SPH[i]]) + '</b>: голод обоза (−10 духа)</span></li>');
      }
    }
    var kc = M.bloodContract ? M.bloodContract(s) : null;
    if (kc && !kc.fail && kc.done < (D.C.BLOOD_CONTRACT_DAYS || 3) && D.FACTIONS[kc.f]) {
      items.push('<li><span>🩸 Контракт «' + e(D.FACTIONS[kc.f].name) + '»: <b>' + kc.done + '/' + (D.C.BLOOD_CONTRACT_DAYS || 3) + ' дн.</b></span></li>');
    }
    var po = M.regimentOath ? M.regimentOath(s) : null;
    if (po && po.miss > 0) {
      items.push('<li><span>💔 Срыв присяги «' + e(po.cname) + '» (−20 духа)</span></li>');
    }
    if (s.amb && !s.amb.brk && D.FACTIONS[s.amb.f]) {
      var wdnB = D.WD_NAMES || ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
      items.push('<li><span>🪞 Засада «' + e(D.FACTIONS[s.amb.f].name) + '» (' + wdnB[s.amb.wd] + '): закрой дело → −2 тени, +35💰</span></li>');
    } else if (s.dom && !s.dom.ok && D.FACTIONS[s.dom.f]) {
      items.push('<li><span>🛡 Домино «' + e(D.FACTIONS[s.dom.f].name) + '»: удержи строй сегодня → −1 тень, +15💰</span></li>');
    }
    var cueCards = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []).filter(function(c) { return c && !c.trad && c.cue && D.SPHERE_OF_STAT[c.stat] === SPH[selH]; });
    if (cueCards.length) {
      items.push('<li><span>⚓ Якорь «' + e(cueCards[0].name) + '»: ' + e(cueCards[0].cue) + '</span></li>');
    }
    if (!items.length) return '';
    var exp = Boolean(openK.brief) || items.length === 1;
    var shown = exp ? items.slice(0, 4) : items.slice(0, 1);
    var moreBtn = items.length > 1 ? ('<button type="button" class="c3-brief-more" data-c3="brief-toggle">' + (exp ? '▲' : ('+' + (items.length - 1))) + '</button>') : '';
    var dil = openK.brief ? threatDilemmaHtml(s) : '';
    return '<div class="c3-brief' + (exp ? '' : ' is-compact') + '" role="region" aria-label="Сводка штаба"><div class="c3-brief-h"><span>📋 Штаб (' + items.length + ')</span>' + moreBtn + '</div><ul>' + shown.join('') + '</ul>' + dil + '</div>';
  }
  function debtHtml(s) {
    if (!s || !(s.deb > 0)) return '';
    var upk = (M.armyUpkeep && M.armyUpkeep(s)) || 0;
    return '<div class="c3-debtbar" role="alert">💸 <b>Казна истощена (долг ' + s.deb + ' дн. · нужно ' + upk + ' 💰/д):</b> боевой дух −15; при 2+ дн. дезертирует элита!</div>';
  }
  function ftueHtml(s) {
    if (!s || s.done || s.nw || (s.mp || 1) > 1 || (s.wk || 0) > 0 || (s.bk || 0) > 0 || (s.bc || 0) > 0 || (s.log && s.log.length >= 2)) return '';
    var d1 = (s.deedsToday || 0) > 0 || (s.apWeek && s.apWeek.some(function(v) { return v > 0; })) || (s.dc && s.dc.some(function(v) { return v > 0; }));
    var d2 = s.heroes.some(function(h, i) { return h.node !== D.TOWNS[i]; }) || (s.own.split('1').length - 1) > 4;
    var d3 = !!(s.ord && s.ord.k);
    if (d1 && d2 && d3) return '';
    var step = function(done, label, actHtml) {
      return '<div class="c3-ftue-step' + (done ? ' is-done' : '') + '"><span>' + (done ? '✓' : '○') + ' ' + label + '</span>' + (!done && actHtml ? actHtml : '') + '</div>';
    };
    return '<div class="c3-ftue" role="region" aria-label="Первые шаги">' +
      '<div class="c3-ftue-h">🧭 Первые шаги (' + ((d1 ? 1 : 0) + (d2 ? 1 : 0) + (d3 ? 1 : 0)) + '/3)</div>' +
      '<div class="c3-ftue-list">' +
      step(d1, 'Закрой дело в Колоде → ход герою', '<button type="button" class="c3-mini" data-action="switch-view" data-view="deck">К Колоде</button>') +
      step(d2, 'Кликни узел на карте → сходи героем', '') +
      step(d3, 'Прими Приказ дня ниже', '') +
      '</div></div>';
  }
  function biomeHtml(s) {
    var bm = M.biomeMeta ? M.biomeMeta(s) : null;
    if (!bm) return '';
    return '<div class="c3-biomebar" role="status">' + bm.icon + ' <b>Биом: «' + e(bm.name) + '»</b> — ' + e(bm.desc) + '</div>';
  }
  function mirrorHtml(s) {
    if (!s || s.done) return '';
    var wdn = D.WD_NAMES || ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    if (s.amb && D.FACTIONS[s.amb.f]) {
      var fName = D.FACTIONS[s.amb.f].name, spName = D.SPHERE_NAME[SPH[s.amb.f]];
      if (s.amb.brk) return '<div class="c3-mirrorbar is-won" role="status">🪞 <b>Слом Проклятия (' + wdn[s.amb.wd] + ')!</b> Засада «' + e(fName) + '» разбита: −2 тени, +35 💰, +2 XP полкам!</div>';
      return '<div class="c3-mirrorbar" role="alert">🪞 <b>Засада «' + e(fName) + '» (' + wdn[s.amb.wd] + ' — твой слабый день):</b> закрой дело «' + e(spName) + '» → Контрзасада (−2 тени, +35 💰, +2 XP). Повторный срыв ×1,5!</div>';
    }
    if (s.dom && D.FACTIONS[s.dom.f]) {
      var dName = D.FACTIONS[s.dom.f].name, dSp = D.SPHERE_NAME[SPH[s.dom.f]];
      if (s.dom.ok) return '<div class="c3-mirrorbar is-won" role="status">🛡 <b>Линия удержана!</b> Охота на домино «' + e(dName) + '» сорвана (−1 тень, +15 💰).</div>';
      return '<div class="c3-mirrorbar" role="status">🩸 <b>Охота на домино («' + e(dName) + '»):</b> после вчерашнего срыва удержи «' + e(dSp) + '» сегодня → −1 тень, +15 💰!</div>';
    }
    return '';
  }
  function closePrompt() { promptCfg = null; if (promptEl) { promptEl.remove(); promptEl = null; restoreSheetFocus('prompt'); } }
  function openPrompt(cfg) {
    closePrompt(); saveSheetFocus('prompt'); promptCfg = cfg || {};
    var ms = promptCfg.mottos || [], pm = promptCfg.motto || ms[0] || '';
    promptEl = document.createElement('div'); promptEl.id = 'c3PromptSheet'; promptEl.className = 'c3-sheet';
    promptEl.setAttribute('role', 'dialog'); promptEl.setAttribute('aria-modal', 'true'); promptEl.setAttribute('aria-label', promptCfg.title || 'Ввод');
    var mh = ms.length ? ('<div class="c3-motto-row" role="group" aria-label="Девиз">' + ms.map(function(m) { return '<button type="button" class="c3-hchip' + (m === pm ? ' is-on' : '') + '" data-pr="motto" data-m="' + e(m) + '">' + e(m) + '</button>'; }).join('') + '</div>') : '';
    promptEl.innerHTML = '<div class="c3-sheet-card c3-promptcard" role="document"><div class="c3-sheet-h">' + e(promptCfg.title || '') + '</div>' + (promptCfg.sub ? '<div class="c3-dline">' + e(promptCfg.sub) + '</div>' : '') + '<input type="text" class="c3-prompt-in" id="c3PromptIn" value="' + e(promptCfg.value || '') + '" placeholder="' + e(promptCfg.placeholder || '') + '" maxlength="' + (promptCfg.max || 180) + '" autocomplete="off"' + (promptCfg.readonly ? ' readonly' : '') + ' />' + mh + '<div class="c3-dline c3-bad" id="c3PromptErr" hidden></div><div class="c3-sheet-foot"><button type="button" class="demo-btn" data-pr="cancel">' + e(promptCfg.cancelLbl || 'Отмена') + '</button><button type="button" class="demo-btn primary" data-pr="ok">' + e(promptCfg.okLbl || 'Принять') + '</button></div></div>';
    promptEl.addEventListener('click', function(ev) {
      if (ev.target === promptEl || ev.target.closest('[data-pr="cancel"]')) { closePrompt(); return; }
      var mb = ev.target.closest('[data-pr="motto"]');
      if (mb) { pm = mb.dataset.m || pm; [].forEach.call(promptEl.querySelectorAll('[data-pr="motto"]'), function(x) { x.classList.toggle('is-on', x === mb); }); return; }
      if (ev.target.closest('[data-pr="ok"]')) {
        var inp = promptEl.querySelector('#c3PromptIn'), errEl = promptEl.querySelector('#c3PromptErr');
        var finishPrompt = function(eMsg) {
          if (!promptEl) return;
          if (eMsg) { if (errEl) { errEl.textContent = eMsg; errEl.hidden = false; } if (inp) { inp.focus(); if (promptCfg && promptCfg.readonly && inp.select) inp.select(); } }
          else closePrompt();
        };
        var err = promptCfg.onSubmit ? promptCfg.onSubmit(inp ? inp.value.trim() : '', pm, inp, finishPrompt) : '';
        if (err !== false) finishPrompt(err);
      }
    });
    promptEl.addEventListener('keydown', function(ev) { if (ev.key === 'Enter' && promptEl && ev.target && ev.target.id === 'c3PromptIn') { ev.preventDefault(); var b = promptEl.querySelector('[data-pr="ok"]'); if (b) b.click(); } });
    document.body.appendChild(promptEl);
    var inp0 = promptEl.querySelector('#c3PromptIn'); if (inp0) { inp0.focus(); if (promptCfg.readonly && inp0.select) inp0.select(); }
  }
  function heraldStripHtml(s, docBar, ultBar, pactStr, pactIsBar, ironBar, ordStr, ordIsBar) {
    var items = [], add = function(chip, html) { if (html) items.push({ chip: chip, html: html }); };
    var bm = M.biomeMeta && M.biomeMeta(s), docId = M.activeDoctrine && M.activeDoctrine(s), docM = docId && D.DOCTRINES && D.DOCTRINES[docId];
    var ult = M.heroUltimatum && M.heroUltimatum(s), tz = M.triznaInfo && M.triznaInfo(s), bp = M.borderPactInfo && M.borderPactInfo(s);
    var bc = M.blackConvoyInfo && M.blackConvoyInfo(s), brgM = s.brg && D.BARGAINS && D.BARGAINS[s.brg.id];
    var cid = M.activeCrisis && M.activeCrisis(s), cm = cid && D.CRISES && D.CRISES[cid], cp = M.activePact && M.activePact(s), pm = cp && D.PACTS && D.PACTS[cp];
    add('🔥 Осада', focusSiegeBarHtml(s));
    add(ult ? ('💢 ' + D.HERO_NAME[SPH[ult.h]] + ' ' + ult.left + 'д') : '', ultBar);
    add(brgM ? ('😈 ' + brgM.name) : '', bargainStripHtml(s));
    add(bc ? ('🏴 Обоз ' + bc.left + 'д') : '', blackConvoyStripHtml(s));
    add(s.deb > 0 ? ('💸 Долг ' + s.deb + 'д') : '', debtHtml(s));
    add(cm ? (cm.icon + ' ' + cm.name) : '', crisisHtml(s));
    add('🪞 Зеркало', mirrorHtml(s));
    add(tz ? ('🕯 Тризна ' + tz.left + 'д') : '', triznaStripHtml(s));
    add('🤝 Обещание', promiseHtml(s));
    add('📜 Приказ', ordIsBar ? ordStr : '');
    add('📜 Глава 1', chapter1Html(s));
    add('⚡ ×2 ОД', comebackHtml(s));
    add('👤 Призрак', ghostHtml(s));
    add(bm ? (bm.icon + ' ' + bm.name) : '', biomeHtml(s));
    add(docM ? (docM.icon + ' ' + docM.name) : '', docBar);
    add(bp ? ('🤝 ' + (bp.active ? 'Братство' : 'Пакт')) : '', borderPactStripHtml(s));
    add(pm ? (pm.icon + ' ' + pm.name) : '', pactIsBar ? pactStr : '');
    add('☠ Обет', ironBar);
    add('📋 Штаб', briefingHtml(s));
    if (!items.length) return '';
    if (items.length <= 4 || openK.herald) {
      var cb = items.length > 4 ? '<div class="c3-herald-chips"><button type="button" class="c3-hchip is-on" data-c3="herald-toggle" aria-expanded="true">▲ Свернуть (' + items.length + ')</button></div>' : '';
      return '<div class="c3-herald-strip" role="region" aria-label="Вестник Короны">' + items.map(function(x) { return x.html; }).join('') + cb + '</div>';
    }
    var rest = items.slice(2);
    var chips = rest.map(function(x) { return '<button type="button" class="c3-hchip" data-c3="herald-toggle" aria-expanded="false">' + e(x.chip) + '</button>'; }).join('') + '<button type="button" class="c3-hchip is-more" data-c3="herald-toggle" aria-expanded="false">+' + rest.length + ' ▾</button>';
    return '<div class="c3-herald-strip is-compact" role="region" aria-label="Вестник Короны">' + items[0].html + items[1].html + '<div class="c3-herald-chips">' + chips + '</div></div>';
  }
  function ghostHtml(s) {
    var gp = M.ghostPace ? M.ghostPace(s) : null;
    if (!gp) return '';
    var paceTxt = gp.diff > 0 ? ('<span class="c3-ok">опережаешь на +' + gp.diff + '</span>') : (gp.diff < 0 ? ('<span class="c3-bad">отстаёшь на ' + Math.abs(gp.diff) + '</span>') : 'идёте вровень');
    var selCap = Boolean(M.isHeroCaptive && M.isHeroCaptive(s, selH));
    var duelDis = Boolean(s.done || selCap), duelWhy = s.done ? 'Карта завершена' : 'Герой в плену';
    var actBtn = gp.beaten
      ? '<span class="c3-ok">👑 Превзошёл себя ✓</span>'
      : '<button type="button" class="c3-mini" data-c3="ghost-duel"' + (duelDis ? ' disabled title="' + e(duelWhy) + '"' : '') + '>⚔ Дуэль Чести (0 ОД)</button>';
    return '<div class="c3-ghostbar" role="region" aria-label="Призрак Прошлого Себя">' +
      '<span>👤 <b>Призрак Карты ' + gp.mp + '</b> (сила ' + gp.pow + '): темп ' + gp.cur + ' vs ' + gp.ghost + ' · ' + paceTxt + '</span>' +
      '<span class="c3-fsbar-acts">' + actBtn + ' <button type="button" class="c3-mini" data-c3="ghost-copy" title="Скопировать код Печати Призрака">📋</button><button type="button" class="c3-mini" data-c3="ghost-paste"' + (duelDis ? ' disabled title="' + e(duelWhy) + '"' : ' title="Дуэль по Печати друга"') + '>⚔ Код</button></span></div>';
  }
  function triznaStripHtml(s) {
    var tz = M.triznaInfo ? M.triznaInfo(s) : null;
    if (!tz || s.done) return '';
    var linked = tz.cid && NDC3.forgedCards().find(function(c) { return c && !c.trad && c.id === tz.cid; });
    var need = linked ? '«' + e(linked.name) + '»' : 'дело сферы «' + e(D.SPHERE_NAME[SPH[tz.h]]) + '»';
    return '<div class="c3-pact-bar" role="status">🕯 <b>Тризна «' + e(tz.name) + '» (' + tz.left + ' дн.)</b> · Выполни ' + need + ', чтобы вернуть ветерана ★' + missionLink(tz.h, tz.cid) + '</div>';
  }
  function fmtFsTime(secs) {
    var s = Math.max(0, Math.ceil(Number(secs) || 0));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function focusSiegeBarHtml(s) {
    var fs = M.focusSiege ? M.focusSiege(s) : null;
    if (!fs) return '';
    var left = Math.max(0, Math.ceil((fs.end - Date.now()) / 1000));
    var pct = fs.dur > 0 ? Math.max(0, Math.min(100, Math.round((1 - left / fs.dur) * 100))) : 100;
    return '<div class="c3-fsbar" role="status">' +
      '<span>🔥 <b>Фокус-осада «' + e(D.NODES[fs.n].name) + '»</b> · <b class="c3-fst">' + fmtFsTime(left) + '</b> (<span class="c3-fspct">' + pct + '</span>%)</span>' +
      '<span class="c3-fsbar-acts">' +
        '<button type="button" class="c3-mini" data-c3="fs-open">Лагерь</button>' +
        '<button type="button" class="c3-mini" data-c3="fs-abort">🏳 Снять</button>' +
      '</span></div>';
  }
  function focusSiegeModalHtml(s) {
    var fs = M.focusSiege ? M.focusSiege(s) : null;
    if (!fs) return '';
    var n = D.NODES[fs.n], dur = fs.dur > 0 ? fs.dur : 1500, left = Math.max(0, Math.ceil((fs.end - Date.now()) / 1000));
    var pct = Math.max(0, Math.min(100, Math.round((1 - left / dur) * 100)));
    var wallPct = Math.max(0, 100 - pct);
    var pic = artImg(nodeArtId(n), 'c3-scene-sm');
    var claimedToday = s.fsd === s.day;
    var t20 = fmtFsTime(Math.round(dur * 0.20)), t60 = fmtFsTime(Math.round(dur * 0.60)), t100 = fmtFsTime(dur);
    var capNote = claimedToday ? '<div class="c3-dline c3-bmuted">ℹ Дневная награда осады уже получена сегодня — тренировочная фокус-сессия (пролом и прорыв снова откроются завтра).</div>' : '';
    return '<div class="c3-sheet-card c3-fscard" role="document">' +
      pic +
      '<div class="c3-sheet-h">🔥 Живая Фокус-осада: ' + e(n.name) + '</div>' +
      '<div class="c3-dline">' + e(D.HERO_NAME[SPH[fs.h]]) + ' держит осаду («' + e(fs.cname) + '»). Не бросай фокус — стены рушатся в реальном времени!</div>' +
      capNote +
      '<div class="c3-fstimer" data-fs-clock>' + fmtFsTime(left) + '</div>' +
      '<div class="c3-dline">Прочность стен врага: <b data-fs-wall>' + wallPct + '%</b> · прогресс осады: <b data-fs-pct>' + pct + '%</b></div>' +
      '<div class="c3-fswall"><div class="c3-fswall-fill" data-fs-bar style="width:' + pct + '%"></div></div>' +
      '<div class="c3-fsmiles">' +
        '<div class="c3-fsm' + (fs.brk >= 1 ? ' is-done' : '') + '">👁 ' + t20 + '<br>Разведка</div>' +
        '<div class="c3-fsm' + (fs.brk >= 2 ? ' is-done' : '') + '">💥 ' + t60 + '<br>' + (claimedToday ? 'Тренировка' : 'Пролом −8%') + '</div>' +
        '<div class="c3-fsm' + (pct >= 100 ? ' is-done' : '') + '">⚡ ' + t100 + '<br>' + (claimedToday ? 'Фокус завершён' : 'Прорыв +15 духа') + '</div>' +
      '</div>' +
      '<div class="c3-acts">' +
        '<button type="button" class="demo-btn primary" data-c3="fs-close">🗺 Свернуть на карту</button>' +
        '<button type="button" class="demo-btn" data-c3="fs-abort">🏳 Бросить осаду (+0,5 тени)</button>' +
      '</div></div>';
  }
  function updateFocusSiegeModalInPlace(s) {
    if (!fsEl || !s) return;
    var fs = M.focusSiege ? M.focusSiege(s) : null;
    if (!fs) { openFocusSiege(false); return; }
    var fsKey = String(fs.n) + ':' + String(fs.cid || '') + ':' + (s.fsd === s.day ? '1' : '0');
    var clockEl = fsEl.querySelector('[data-fs-clock]');
    if (!clockEl || (fsEl.dataset.fsKey && fsEl.dataset.fsKey !== fsKey)) {
      fsEl.dataset.fsKey = fsKey;
      fsEl.innerHTML = focusSiegeModalHtml(s);
      return;
    }
    fsEl.dataset.fsKey = fsKey;
    var left = Math.max(0, Math.ceil((fs.end - Date.now()) / 1000));
    var pct = fs.dur > 0 ? Math.max(0, Math.min(100, Math.round((1 - left / fs.dur) * 100))) : 100;
    clockEl.textContent = fmtFsTime(left);
    var wallEl = fsEl.querySelector('[data-fs-wall]');
    if (wallEl) wallEl.textContent = Math.max(0, 100 - pct) + '%';
    var pctEl = fsEl.querySelector('[data-fs-pct]');
    if (pctEl) pctEl.textContent = pct + '%';
    var barEl = fsEl.querySelector('[data-fs-bar]');
    if (barEl) barEl.style.width = pct + '%';
    var miles = fsEl.querySelectorAll('.c3-fsm');
    if (miles[0]) miles[0].classList.toggle('is-done', fs.brk >= 1);
    if (miles[1]) miles[1].classList.toggle('is-done', fs.brk >= 2);
    if (miles[2]) miles[2].classList.toggle('is-done', pct >= 100);
  }
  function openFocusSiege(open, scene) {
    if (!open) {
      if (fsEl) { fsEl.remove(); fsEl = null; restoreSheetFocus('fs'); if (window.NDAudio && NDAudio.setScene) NDAudio.setScene('camp'); }
      return;
    }
    var s = NDC3.getState(); var fs = (s && M.focusSiege) ? M.focusSiege(s) : null;
    if (!fs) { openFocusSiege(false); return; }
    var targetScene = (typeof scene === 'string' && scene) ? scene : 'battle';
    if (!fsEl) {
      saveSheetFocus('fs');
      fsEl = document.createElement('div'); fsEl.id = 'c3FocusSiege'; fsEl.className = 'c3-sheet';
      fsEl.setAttribute('role', 'dialog'); fsEl.setAttribute('aria-modal', 'true'); fsEl.setAttribute('aria-label', 'Живая Фокус-осада');
      fsEl.addEventListener('click', function(ev) {
        if (ev.target === fsEl || ev.target.closest('[data-c3="fs-close"]')) { openFocusSiege(false); return; }
        onClick(ev);
      });
      document.body.appendChild(fsEl);
      if (window.NDAudio && NDAudio.setScene) NDAudio.setScene(targetScene);
      fsEl.dataset.fsKey = String(fs.n) + ':' + String(fs.cid || '') + ':' + (s.fsd === s.day ? '1' : '0');
      fsEl.innerHTML = focusSiegeModalHtml(s);
      focusFirstIn(fsEl);
    } else {
      if (typeof scene === 'string' && scene && window.NDAudio && NDAudio.setScene) NDAudio.setScene(targetScene);
      updateFocusSiegeModalInPlace(s);
    }
  }
  function syncFocusSiegeTimer(s) {
    var active = !!(s && M.focusSiege && M.focusSiege(s));
    if (!active) {
      if (fsTimer) { clearInterval(fsTimer); fsTimer = null; }
      if (fsEl) openFocusSiege(false);
      return;
    }
    if (fsEl) updateFocusSiegeModalInPlace(s);
    if (!fsTimer) {
      fsTimer = setInterval(function() {
        var r = NDC3.act && NDC3.act.tickFocusSiege ? NDC3.act.tickFocusSiege(Date.now()) : { active: false };
        var curS = NDC3.getState();
        if (!r || !r.active) {
          if (fsTimer) { clearInterval(fsTimer); fsTimer = null; }
          if (fsEl) openFocusSiege(false);
          if (r && r.done && window.NDAudio && typeof NDAudio.battleSfx === 'function') NDAudio.battleSfx('siege');
          return;
        }
        if (fsEl && curS) updateFocusSiegeModalInPlace(curS);
        var tEl = document.querySelector('#c3Root .c3-fst');
        if (tEl) tEl.textContent = fmtFsTime(r.leftSecs);
        var pEl = document.querySelector('#c3Root .c3-fspct');
        if (pEl && curS && M.focusSiege) {
          var fsNow = M.focusSiege(curS);
          if (fsNow && fsNow.dur > 0) pEl.textContent = String(Math.max(0, Math.min(100, Math.round((1 - r.leftSecs / fsNow.dur) * 100))));
        }
      }, 1000);
    }
  }
  function ironVowHtml(s) {
    if (!s || (s.mp || 1) < 2) return { bar: '', btn: '' };
    if (!s.done && M.isIronVow && M.isIronVow(s)) return { bar: '<div class="c3-debtbar" role="status">☠ <b>Железный Обет активен:</b> без анти-спирали; падение последнего города = поражение карты</div>', btn: '' };
    if (!s.done && (s.wk || 0) === 0 && M.enableIronVow) return { bar: '', btn: '<div class="c3-acts"><button type="button" class="c3-mini" data-c3="iron-vow" title="Без анти-спирали; падение последнего города = поражение карты (карточки и Зал Славы целы)">☠ Принять Железный Обет (хардкор · нед. 1)</button></div>' };
    return { bar: '', btn: '' };
  }
  function pactHtml(s) {
    if (!s || (s.mp || 1) < 2 || !D.PACTS) return '';
    var cur = M.activePact(s);
    if (cur) {
      var p = D.PACTS[cur];
      return '<div class="c3-pact-bar" role="status">' + p.icon + ' <b>Пакт: ' + e(p.name) + '</b> — <span class="c3-pact-plus">' + e(p.plus) + '</span> · <span class="c3-pact-minus">' + e(p.minus) + '</span></div>';
    }
    if (s.done || (s.wk || 0) > 0) return '';
    var btns = (D.PACT_KEYS || []).map(function(id) {
      var p = D.PACTS[id];
      return '<button type="button" class="c3-pact-btn" data-c3="pact" data-p="' + id + '">' +
        '<span class="c3-pact-top">' + p.icon + ' <b>' + e(p.name) + '</b></span>' +
        '<span class="c3-pact-plus">' + e(p.plus) + '</span>' +
        '<span class="c3-pact-minus">' + e(p.minus) + '</span></button>';
    }).join('');
    return '<div class="c3-pact"><div class="c3-pact-h">⚡ Пакт Карты ' + s.mp + ' <span class="c3-ord-hint">выбери 1 из 3 на неделю 1 · по желанию</span></div><div class="c3-pact-grid">' + btns + '</div></div>';
  }
  function captiveHtml(s) {
    if (!M.captiveInfo) return '';
    var ci = M.captiveInfo(s);
    if (!ci) return '';
    var isSage = ci.h === 1, capNm = D.HERO_NAME[SPH[ci.h]], capTitle = isSage ? 'Плен Мудреца' : ('Плен: ' + capNm);
    var pick = M.captiveRescuer ? M.captiveRescuer(s) : null;
    var resH = selH !== ci.h ? selH : (pick ? pick.h : ci.to), rNm = D.HERO_NAME[SPH[resH]], toNm = D.HERO_NAME[SPH[ci.to]];
    var ic = M.canInterceptCaptive(s, resH), ec = check(s, function(c) { return M.exchangeCaptive(c); });
    var canonSage = isSage && (s.mp || 1) === 1;
    var posHint = (canonSage && resH === 0) ? 'Подведи «Воитель» к Обелиску / шахте Тела или вплотную к конвою' : ((canonSage && resH === 2) ? 'Подведи «Подвижник» к Топи / Святилищу Духа или вплотную к конвою' : ('Подведи «' + rNm + '» к рубежу или вплотную к конвою'));
    var iWhy = ic.ok ? '' : (ic.reason === 'pos' ? posHint : ('Нужно ' + ic.apCost + ' ОД героя «' + rNm + '»'));
    var eWhy = ec.ok ? '' : (ec.reason === 'diplo' ? 'Дипломатия фракции уже занята на неделе' : (ec.reason === 'res' ? ('Нужно ' + ci.exCost['in'] + ' 🤝 Влияния') : ('Нужно ' + ci.exCost.g + ' 💰')));
    var nxt = ci.nextNode !== null ? ('следующий шаг: <b>' + e(D.NODES[ci.nextNode].name) + '</b> (завтра)') : (ci.left > 1 ? 'конвой прибыл в Оплот' : ('завтра побег в ' + (isSage ? 'Академию' : 'город')));
    var rtStr = ci.route.map(function(nid) { return D.NODES[nid].name; }).join(' → ');
    var iSub = ic.ok ? (rNm + ' (' + ic.power + ' vs эскорт ' + ci.escort + ') · ' + ic.apCost + ' ОД · риск потерь') : (iWhy + ' · эскорт ' + ci.escort);
    var eSub = ec.ok ? ('0 ОД, без боя · дипломатия недели') : eWhy;
    var twBtn = (window.NDC3BattleUI && NDC3BattleUI.openConvoy)
      ? '<button type="button" class="c3-stbtn" data-c3="cap-tw" data-h="' + resH + '"' + (ic.ok ? '' : ' disabled title="' + e(iWhy) + '"') + '><span><b>🎯 Засада вручную (' + ic.apCost + ' ОД)</b></span><span class="c3-stsub">3-фланговый бой против конвоя</span></button>'
      : '';
    return '<div class="c3-twbox c3-capbox" role="region" aria-label="' + e(capTitle) + '">' +
      '<div class="c3-twbox-h"><span>⛓ ' + e(capTitle) + '</span><span class="c3-bad">осталось ' + ci.left + ' ' + pl(ci.left, 'день', 'дня', 'дней') + '</span></div>' +
      '<div class="c3-dline">Конвой: <b>' + e(D.NODES[ci.node].name) + '</b> · ' + nxt + '.</div>' +
      '<div class="c3-bsub">Маршрут: ' + e(rtStr) + '. Карточки «' + e(D.SPHERE_NAME[SPH[ci.h]]) + '» работают как обычно — их ОД сейчас получает <b>' + e(toNm) + '</b> (' + s.apDay[ci.to] + '/' + D.C.AP_CAP_DAY + ').</div>' +
      '<div class="c3-edgrid" role="group" aria-label="Освобождение пленника">' +
        '<button type="button" class="c3-stbtn" data-c3="cap-intercept" data-h="' + resH + '"' + (ic.ok ? '' : ' disabled title="' + e(iWhy) + '"') + '><span><b>⚔ Перехватить конвой (' + ic.apCost + ' ОД)</b></span><span class="c3-stsub">' + e(iSub) + '</span></button>' +
        twBtn +
        '<button type="button" class="c3-stbtn" data-c3="cap-exchange"' + (ec.ok ? '' : ' disabled title="' + e(eWhy) + '"') + '><span><b>' + (ci.h === 3 ? '🤝 Дипломатический выкуп' : '🤝 Обмен через Посла') + ' (' + ci.exCost['in'] + '🤝 ' + ci.exCost.g + '💰)</b></span><span class="c3-stsub">' + e(eSub) + '</span></button>' +
      '</div></div>';
  }
  var showRange = false;
  function rangeBar(s, costs) {
    if (s.done) return '';
    var h = selH, count = Object.keys(costs).length;
    var status = M.isHeroCaptive(s,h) ? 'Герой в плену' : M.heroStance(s,h) === 'camp' ? 'Сначала сними лагерь' :
      !s.ap[h] ? 'Нужны дела сферы «' + e(D.SPHERE_NAME[SPH[h]]) + '»' :
      count ? 'Цифры показывают цену перехода в ОД' : 'Нет открытых путей без боя';
    return '<div class="c3-range-bar"><span><b>' + e(D.HERO_NAME[SPH[h]]) + '</b> · ' + s.ap[h] + ' ОД</span>' +
      '<button type="button" class="c3-range-toggle" data-c3="range" aria-pressed="' + showRange + '">' +
      '<svg class="icn" aria-hidden="true"><use href="#i-strongholds"/></svg>' + (showRange ? 'Скрыть цены' : 'Куда дойду?') + '</button>' +
      (showRange ? '<div role="status" class="c3-range-info">' + status + '</div>' : '') + '</div>';
  }
  window.renderCampaign3 = function() {
    var root = document.getElementById('c3Root');
    if (!root) return;
    if (!window.NDC3 || !NDC3.enabled()) { root.innerHTML = ''; root.hidden = true; return; }
    var s = NDC3.ensure(); if (!s) return;
    NDC3.openFocusSiege = openFocusSiege;
    if (s.done && !s.imfail && window.NDHorizon2 && typeof NDHorizon2.onMapVictory === 'function') NDHorizon2.onMapVictory(s);
    hook();
    root.hidden = false;
    FCS = M.planForecasts(s);
    var hero = s.heroes[selH], sum = M.shadowSum(s);
    var reach = showRange ? M.reachableNodes(s, selH, function(i) { return visible(s, i); }) : {};
    var tabs = SPH.map(function(sp, i) {
      var capT = M.isHeroCaptive && M.isHeroCaptive(s, i);
      return '<button type="button" class="c3-tab' + (i === selH ? ' is-active' : '') + '" data-c3="hero" data-h="' + i + '" data-sphere="' + sp + '" aria-pressed="' + (i === selH) + '">' + medalArt(HERO_IMG[sp], HERO_ART[sp], TONE[sp], 'c3-tabicon is-face') + '<span class="c3-tabname">' + e(D.SPHERE_NAME[sp]) + '</span><span class="c3-tabap" title="' + (capT ? 'Герой в плену' : 'Ходы героя (очки движения)') + '">' + (capT ? '⛓ в плену' : (s.ap[i] + ' ' + pl(s.ap[i], 'ход', 'хода', 'ходов'))) + '</span></button>';
    }).join('');
    var heroPic = artImg(HERO_IMG[SPH[selH]], 'c3-hpic');
    var curSe = (M.currentSeason && M.currentSeason(s)) ? M.currentSeason(s).id : 'summer';
    var curCrs = (M.activeCrisis && M.activeCrisis(s)) ? M.activeCrisis(s) : '';
    var curBio = (M.activeBiome && M.activeBiome(s)) ? M.activeBiome(s) : '';
    var bioMeta = (M.biomeMeta && M.biomeMeta(s)) ? M.biomeMeta(s) : null;
    var dmHtml = (function() { try { return (window.NDAI && typeof NDAI.dmCardHtml === 'function') ? NDAI.dmCardHtml(s) : ''; } catch (err) { return ''; } })();
    var dmHasCap = dmHtml && dmHtml.indexOf('data-scene="cap_ambush"') >= 0;
    var advHtml = (window.NDAI && typeof NDAI.advisorCardHtml === 'function') ? NDAI.advisorCardHtml({ compact: Boolean(dmHtml) }) : '';
    var pactStr = pactHtml(s), pactIsBar = pactStr.indexOf('c3-pact-bar') >= 0, iron = ironVowHtml(s);
    var ordStr = orderHtml(s), ordIsBar = ordStr.indexOf('c3-ord-bar') >= 0;
    var docId = M.activeDoctrine ? M.activeDoctrine(s) : null, docMeta = docId && D.DOCTRINES && D.DOCTRINES[docId];
    var docBar = docMeta ? ('<div class="c3-pact-bar" role="status">' + docMeta.icon + ' <b>Доктрина: ' + e(docMeta.name) + '</b> — <span class="c3-pact-plus">' + e(docMeta.plus) + '</span> · <span class="c3-pact-minus">' + e(docMeta.minus) + '</span></div>') : '';
    var ult = M.heroUltimatum ? M.heroUltimatum(s) : null;
    var ultBar = ult ? ('<div class="c3-debtbar" role="alert">💢 <b>Ультиматум «' + e(D.HERO_NAME[SPH[ult.h]]) + '» (' + ult.left + ' дн.):</b> закрой дело «' + e(D.SPHERE_NAME[SPH[ult.h]]) + '», чтобы снять раскол' + missionLink(ult.h) + '</div>') : '';
    var heraldStrip = heraldStripHtml(s, docBar, ultBar, pactStr, pactIsBar, iron.bar, ordStr, ordIsBar);
    var councilHtml = dmHtml + advHtml + (dmHasCap || s.done ? '' : captiveHtml(s)) + rescueHtml(s);
    var fsBtn = (window.ndTgCanFullscreen && window.ndTgCanFullscreen()) ? ('<button type="button" class="c3-fs-btn" data-c3="tg-fs" aria-label="Полный экран" title="Полный экран">' + (window.ndTgIsFullscreen && window.ndTgIsFullscreen() ? '🗗' : '⛶') + '</button>') : '';
    var stg = M.chapterStage ? M.chapterStage(s) : { stage: 1, label: 'Глава I' };
    var unf = M.unfoldingTier ? M.unfoldingTier(s) : null;
    var recBtn = (!s.done && M.recommendedMove) ? ('<button type="button" class="c3-rec-btn" data-c3="rec-move" aria-label="Совет похода" title="' + e((unf ? unf.title : stg.label) + ' · Совет похода') + '">🎯</button>') : '';
    var html = '<section class="c3" aria-label="Королевство">' +
      introHtml(s) +
      '<div class="c3-head"><span class="c3-title">🗺 Карта ' + s.mp + (s.cyc ? ' (+' + Math.round(D.C.CYC_K * 100 * s.cyc) + '%)' : '') + (bioMeta ? ' · ' + bioMeta.icon : '') + '</span><span class="c3-head-r"><span class="c3-week">логова ' + (5 - M.lairsLeft(s)) + '/5 · ' + weekLabel(s) + '</span>' + recBtn + fsBtn + '</span></div>' +
      threatLine(s) +
      '<div class="c3-stage"><div class="c3-canvas">' +
      '<div class="c3-tabs" role="group" aria-label="Герои">' + tabs + '</div>' +
      (s.done ? '<div class="c3-done">' + (s.imfail ? '💀 Железный Обет нарушен — пал последний город. Карточки, ключи и Зал Славы целы!' : (artImg('scene-victory', 'c3-scene-sm') + '🏆 Все логова пали — карта пройдена! Дела всех четырёх сфер двигали армии.')) + '</div>' : '') +
      (M.seasonOver(s) ? '<div class="c3-done">' + (s.done && !s.imfail ? 'Следующая карта сложнее на ' + Math.round(D.C.CYC_K * 100 * ((s.cyc || 0) + 1)) + '%, часть силы перенесётся.' : (s.imfail ? 'Железный Обет не пройден — новая карта начнётся на прежней сложности.' : '👑 Срок Короны прошёл — война продолжается, победа всё ещё засчитается')) + ' <button type="button" class="c3-mini" data-c3="newmap">🗺 Новая карта</button></div>' : '') +
      expeditionHtml(s) + frontierHtml(s, selH) + rangeBar(s, reach) +
      '<div class="c3-mapwrap"><div class="c3-map" data-season="' + e(curSe) + '"' + (curCrs ? ' data-crisis="' + e(curCrs) + '"' : '') + (curBio ? ' data-biome="' + e(curBio) + '"' : '') + '>' + terrainHtml(s) + qnamesHtml() + D.NODES.map(function(n) { return nodeHtml(s, n, reach); }).join('') + '</div></div>' + legendHtml() +
      '</div><div class="c3-inspector">' + detailHtml(s) +
      spellBookHtml(s, selH, selN) +
      '<div class="c3-stats">' + resChips(s) + '</div>' +
      '<div class="c3-hline' + (heroPic ? ' has-art' : '') + '">' + heroPic + '<div class="c3-htxt"><b>' + e(D.HERO_NAME[SPH[selH]]) + '</b> ур. ' + hero.lvl + ' · сила <b>' + M.armyPower(s, selH) + '</b>' +
        (M.heroStats ? (function() { var hs0 = M.heroStats(s, selH), p0 = M.pendingHeroChoices ? M.pendingHeroChoices(s, selH) : 0; return ' · <span class="c3-hstats">⚔' + hs0.atk + ' 🛡' + hs0.def + ' 🔮' + hs0.spwr + ' 📖' + hs0.lead + '</span> <button type="button" class="c3-mini c3-dos-btn' + (p0 > 0 ? ' is-pend' : '') + '" data-c3="dossier">🛡 Досье' + (p0 > 0 ? ' ★' + p0 : '') + '</button>'; })() : '') +
        armoryChips(s) + traitChips(s, selH) + heroSupplyChip(s, selH) + heroSuppliesChips(s, selH) + heroRpgChips(s, selH) + ' · ' + armyLine(hero.army, s, selH) + ' · ходов сегодня +' + s.apDay[selH] + '/' + D.C.AP_CAP_DAY + '<br>' + skillLine(s, selH) + '</div></div>' +
      '</div></div>' +
      heraldStrip +
      (pactIsBar ? '' : pactStr) +
      iron.btn +
      (window.NDHorizon2 && typeof NDHorizon2.vowsPanelHtml === 'function' ? NDHorizon2.vowsPanelHtml(s) : '') +
      ftueHtml(s) +
      (ordIsBar ? '' : ordStr) +
      councilHtml +
      bossHtml(s) +
      questsHtml() +
      eotPanel(s) +
      restPanel(s) +
      facPanel(s) +
      (window.NDSocial && typeof NDSocial.panelHtml === 'function' ? NDSocial.panelHtml(s, openK.social) : '') +
      relicsPanel() +
      '<div class="c3-shadow">🌑 Тени пороков за 7 дней: <b>' + (Math.round(sum * 10) / 10) + '</b> → сила цитадели ×' + M.lairMult(s).toFixed(2) + '</div>' +
      (s.log.length ? det('log', '📖 Журнал (' + s.log.length + ')', '<ul class="c3-log">' + s.log.slice().reverse().map(function(l) { return '<li><i>' + e(l.d.slice(5)) + '</i> ' + e(l.t) + '</li>'; }).join('') + '</ul>', openK.log) : '') +
      det('note', '❔ Как это работает' + (unf ? (' · Ступень ' + unf.roman + '/IV') : ''), '<div class="c3-note">' + (unf ? ('<b>' + e(unf.title) + ':</b> ' + e(unf.focus) + '. Далее: ' + e(unf.next) + '.<br>') : '') + 'Ходы героя (очки движения, ОД) дают только дела его сферы (Тело: Сила/Стойкость/Ловкость · Разум: Интеллект · Дух: Воля · Связи: Харизма); задача идёт сфере, выбранной при создании. Срыв дела сферы усиливает ЕЁ фракцию порока: она ходит раз в неделю (понедельник) и берёт соседние узлы, а затем и города. Цель хода объявлена заранее — «Угрозы недели» вверху и стрелки на карте; сила растёт от срывов по дням. Ответы: укрепи узел, поставь на него героя или закрой дела сферы. Золото одно — казна Королевства: за дела и задания не больше ' + D.C.DEED_GOLD_CAP_DAY + ' 💰 в день, остальное дают города, шахты и добыча.</div>', openK.note) +
      '<div class="c3-foot"><button type="button" class="demo-btn" data-c3="chron">📜 Летопись Твердынь</button></div>' +
      '</section>';
    root.innerHTML = html;
    if (!root.dataset.bound) { root.dataset.bound = '1'; root.addEventListener('click', onClick); root.addEventListener('toggle', function(ev) { var k = ev.target.dataset && ev.target.dataset.k; if (k && ev.target.classList.contains('c3-facs')) openK[k] = ev.target.open; }, true); }
    if (townModal !== null && townEl) {
      if (M.townOwned(s, townModal)) {
        var prevTw = townEl.querySelector('.c3-towncard'), prevTwTop = prevTw ? prevTw.scrollTop : 0;
        townEl.innerHTML = townModalHtml(s, townModal);
        var nextTw = townEl.querySelector('.c3-towncard');
        if (nextTw) nextTw.scrollTop = prevTwTop;
      } else openTown(null);
    }
    if (dosEl) openDossier(true);
    syncFocusSiegeTimer(s);
    chrome(s);
    if (window.NDAI && typeof NDAI.isEnabled === 'function' && NDAI.isEnabled('advisor') && !NDAI.getCachedAdvisor()) {
      NDAI.requestAdvisor(false);
    }
    if (window.NDAI && typeof NDAI.requestDmScene === 'function') NDAI.requestDmScene(s, false);
  };

  function noMotion() {
    var P = window.NeuroDeckPerf || window.NDPerf;
    return (P && typeof P.isEco === 'function' && P.isEco()) ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function stopWalk() {
    if (walkT) { clearTimeout(walkT); walkT = null; }
    var r = document.getElementById('c3Root');
    if (!r) return;
    var w = r.querySelector('.c3-walker'); if (w) w.remove();
    var hd = r.querySelector('.c3-node.is-walking'); if (hd) hd.classList.remove('is-walking');
  }
  function walkHero(h, path) {
    stopWalk();
    if (noMotion() || !path || path.length < 2) return;
    var map = document.querySelector('#c3Root .c3-map'); if (!map) return;
    var endNode = map.querySelector('.c3-node[data-n="' + path[path.length - 1] + '"]');
    var stepMs = Math.min(240, Math.max(120, Math.floor(1100 / (path.length - 1))));
    var sp = SPH[h], w = document.createElement('div');
    w.className = 'c3-walker';
    w.style.setProperty('--step-ms', stepMs + 'ms');
    w.style.left = D.NODES[path[0]].x + '%'; w.style.top = D.NODES[path[0]].y + '%';
    w.innerHTML = medalArt(HERO_IMG[sp], HERO_ART[sp], TONE[sp], 'c3-hero is-face');
    if (endNode) endNode.classList.add('is-walking');
    map.appendChild(w);
    var idx = 1;
    function step() {
      if (!w.parentNode) { walkT = null; return; }
      var nd = D.NODES[path[idx]];
      w.style.left = nd.x + '%'; w.style.top = nd.y + '%';
      idx++;
      walkT = setTimeout(idx < path.length ? step : stopWalk, stepMs);
    }
    walkT = setTimeout(step, 20);
  }

  function execDmChoice(cid, s, ctx) {
    if (!s) return { ok: false };
    ctx = ctx || {};
    function openOwnedTown(pref, tab) {
      var t = M.townOwned(s, pref) ? pref : -1;
      if (t < 0) for (var j = 0; j < 4; j++) if (M.townOwned(s, j)) { t = j; break; }
      if (t < 0) {
        if (typeof showToast === 'function') showToast('🏰 Города заняты', 'Сначала освободи один из своих городов на карте', 'blood');
        return false;
      }
      if (tab) modalTownTab = tab;
      openTown(t);
      return true;
    }
    if (cid === 'act1_march') { selH = 0; selN = visible(s, 2) ? 2 : 1; return { ok: true }; }
    if (cid === 'act1_cautious') { selH = 1; selN = 8; return { ok: openOwnedTown(1) }; }
    if (cid === 'act1_vow') { var tr = NDC3.act.truce(1, true); return { ok: Boolean(tr && tr.ok) }; }
    if (cid === 'cap_intercept') {
      var pickI = M.captiveRescuer ? M.captiveRescuer(s) : null;
      var ciI = pickI ? pickI.ci : (M.captiveInfo ? M.captiveInfo(s) : null);
      var resH = pickI ? pickI.h : (ciI ? ciI.to : 0);
      var ic = pickI ? pickI.ic : M.canInterceptCaptive(s, resH);
      if (ic && ic.ok) {
        var cr = NDC3.act.interceptCaptive(resH);
        if (cr && cr.ok) { tapHaptic(cr.win ? 'heavy' : 'light'); battleSfx(cr.win); return cr.win ? { ok: true, resolvedCaptivity: true } : { ok: true, focusOnly: true, resolvedCaptivity: false }; }
        return { ok: false };
      }
      var resNm = D.HERO_NAME[SPH[resH]];
      selH = resH; selN = ciI && visible(s, ciI.node) ? ciI.node : (visible(s, 3) ? 3 : 1);
      var focusMsg = (ic && ic.reason === 'ap') ? ('Нужно ' + ic.apCost + ' ОД героя «' + resNm + '», затем нажми «Перехватить конвой»') : ('Подведи «' + resNm + '» к рубежу и нажми «Перехватить конвой»');
      if (typeof showToast === 'function') showToast('⚔ Курс на перехват', focusMsg, 'save');
      return { ok: true, focusOnly: true };
    }
    if (cid === 'cap_exchange') {
      var er = NDC3.act.exchangeCaptive();
      if (er && er.ok) { tapHaptic('success'); return { ok: true, resolvedCaptivity: true }; }
      return { ok: false };
    }
    if (cid === 'cap_wait') return { ok: true };
    if (cid === 'act2_press') {
      var best = -1, bp = -1;
      for (var i = 0; i < 4; i++) {
        if (M.isHeroCaptive && M.isHeroCaptive(s, i)) continue;
        var p = M.armyPower(s, i); if (p > bp) { bp = p; best = i; }
      }
      if (best < 0) return { ok: false };
      selH = best; selN = null; return { ok: true };
    }
    if (cid === 'act2_econ' || cid === 'wk_supply') { return { ok: openOwnedTown(selH, cid === 'wk_supply' ? 'armory' : null) }; }
    if (cid === 'act2_sabotage' || cid === 'wk_sabotage') {
      var canD = function(f) { return M.diploCanAct ? M.diploCanAct(s, f) : !M.diploState(s, f); };
      var tf = (cid === 'wk_sabotage' && ctx.nemObj && canD(ctx.nemObj.f)) ? ctx.nemObj.f : (cid === 'wk_sabotage' && ctx.worstF >= 0 && canD(ctx.worstF) ? ctx.worstF : -1);
      if (tf < 0) for (var f = 0; f < 4; f++) if (!s.fac[f].dead && canD(f)) { tf = f; break; }
      if (tf < 0) return { ok: false };
      var sr = NDC3.act.sabotage(tf); return { ok: Boolean(sr && sr.ok) };
    }
    if (cid === 'wk_provoke') { var pr = ctx.worstF >= 0 ? NDC3.act.provoke(ctx.worstF) : null; return { ok: Boolean(pr && pr.ok) }; }
    if (cid === 'wk_truce') {
      var curDm = (window.NDAI && typeof NDAI.resolveDmScene === 'function') ? NDAI.resolveDmScene(s) : null;
      var isMirScene = Boolean((curDm && curDm.id === 'wk_mirror') || (ctx.sh < 3 && ctx.mir));
      var tf2 = -1;
      if (isMirScene) {
        var amT = M.activeMirror ? M.activeMirror(s) : {};
        var mirF = (amT.amb && !amT.amb.brk) ? amT.amb.f : ((amT.dom && !amT.dom.ok) ? amT.dom.f : -1);
        if (mirF >= 0 && s.fac[mirF] && !s.fac[mirF].dead) tf2 = mirF;
      }
      if (tf2 < 0) tf2 = (ctx.worstF >= 0 && s.fac[ctx.worstF] && !s.fac[ctx.worstF].dead) ? ctx.worstF : -1;
      if (tf2 < 0) for (var fT = 0; fT < 4; fT++) if (s.fac[fT] && !s.fac[fT].dead) { tf2 = fT; break; }
      if (tf2 < 0) return { ok: false };
      var tr2 = NDC3.act.truce(tf2, true);
      return { ok: Boolean(tr2 && tr2.ok) };
    }
    if (cid === 'wk_nem_scout') { var scr = ctx.nemNode >= 0 ? NDC3.act.scout(ctx.nemNode) : null; return { ok: Boolean(scr && scr.ok) }; }
    if (cid === 'wk_nem_clash') { if (ctx.nemNode >= 0) selN = ctx.nemNode; return { ok: true }; }
    if (cid === 'wk_rest') {
      var tmr = nextDayKey(s.day, 1);
      var rr = tmr ? NDC3.act.declareRest(tmr) : null;
      return { ok: Boolean(rr && rr.ok) };
    }
    if (cid === 'wk_trade') {
      var open = Array.isArray(s.trd) ? s.trd : [];
      for (var ti = 0; ti < (D.TRADE_ROUTES || []).length; ti++) {
        var rti = D.TRADE_ROUTES[ti];
        if (open.indexOf(rti.id) < 0 && M.tradeConnected(s, rti.id)) { var trR = NDC3.act.openTrade(rti.id); return { ok: Boolean(trR && trR.ok) }; }
      }
      return { ok: false };
    }
    if (cid === 'wk_mirror_focus') {
      var am = M.activeMirror ? M.activeMirror(s) : {};
      var mf = (am.amb && !am.amb.brk) ? am.amb.f : ((am.dom && !am.dom.ok) ? am.dom.f : selH);
      if (M.isHeroCaptive && M.isHeroCaptive(s, mf)) {
        var freeH = -1;
        for (var fi = 0; fi < 4; fi++) if (!M.isHeroCaptive(s, fi)) { freeH = fi; break; }
        if (freeH < 0) return { ok: false };
        mf = freeH;
      }
      var host = D.NODES.filter(function(nd) { return visible(s, nd.id) && M.isHostile(s, nd.id); });
      var tgt = host.filter(function(nd) { return nd.sphere === SPH[mf]; })[0] || host[0];
      var cards = typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : [];
      var spCardsM = cards.filter(function(c) { return D.SPHERE_OF_STAT[c.stat] === SPH[mf]; });
      var card = spCardsM.filter(function(c) { return c.due; })[0] || spCardsM[0] || cards.filter(function(c) { return c.due; })[0] || cards[0] || null;
      if (!tgt) return { ok: false };
      var fsr = NDC3.act.startFocusSiege(mf, tgt.id, card);
      if (fsr && fsr.ok) { openFocusSiege(true); return { ok: true }; }
      return { ok: false };
    }
    if (cid === 'wk_focus_hero') {
      var am2 = M.activeMirror ? M.activeMirror(s) : {};
      selH = (am2.amb && !am2.amb.brk) ? am2.amb.f : ((am2.dom && !am2.dom.ok) ? am2.dom.f : selH);
      selN = null; return { ok: true };
    }
    if (cid === 'act3_siege' || cid === 'act3_blockade') { selN = D.LAIR; return { ok: true }; }
    if (cid === 'act3_buildup') { return { ok: openOwnedTown(selH) }; }
    if (cid === 'act4_seal') { if (typeof showToast === 'function') showToast('📜 Хроника запечатана', 'Итоги карты и эхо сохранены в Военной Летописи', 'save'); return { ok: true }; }
    return { ok: true };
  }
  function onClick(ev) {
    var aiBtn = ev.target.closest('[data-ndai]');
    if (aiBtn && !aiBtn.disabled && window.NDAI && typeof NDAI.handleAction === 'function') {
      if (aiBtn.dataset.ndai === 'dm-choose' && typeof NDAI.init === 'function') {
        NDAI.init({ dmExec: execDmChoice });
      }
      if (aiBtn.dataset.ndai === 'advisor-focus') {
        var sAi = NDC3.getState();
        if (sAi && M.focusSiege(sAi)) { openFocusSiege(true); return; }
        if (sAi && !M.focusSiege(sAi)) {
          var cidAi = parseInt(aiBtn.dataset.cid, 10);
          var fCardsAi = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []);
          var cardAi = fCardsAi.filter(function(c) { return c.id === cidAi; })[0];
          if (!cardAi) { if (typeof showToast === 'function') showToast('Дело недоступно', 'Обнови совет в штабе.', 'save'); return; }
          var spAi = cardAi && D.SPHERE_OF_STAT ? D.SPHERE_OF_STAT[cardAi.stat] : SPH[selH];
          var hIdx = Math.max(0, SPH.indexOf(spAi));
          if (M.isHeroCaptive && M.isHeroCaptive(sAi, hIdx)) {
            var ciAi = M.captiveInfo ? M.captiveInfo(sAi) : null;
            if (ciAi && ciAi.h === hIdx && !M.isHeroCaptive(sAi, ciAi.to)) {
              hIdx = ciAi.to;
            } else {
              var freeAi = -1;
              for (var fai = 0; fai < 4; fai++) if (!M.isHeroCaptive(sAi, fai)) { freeAi = fai; break; }
              if (freeAi < 0) return;
              hIdx = freeAi;
            }
          }
          var hostiles = D.NODES.filter(function(nd) { return visible(sAi, nd.id) && M.isHostile(sAi, nd.id); });
          var tgt = hostiles.filter(function(nd) { return nd.sphere === spAi; })[0] || hostiles[0];
          if (tgt) {
            var fsrAi = NDC3.act.startFocusSiege(hIdx, tgt.id, cardAi);
            if (fsrAi && fsrAi.ok) { tapHaptic('medium'); openFocusSiege(true); }
          }
        }
        return;
      }
      NDAI.handleAction(aiBtn.dataset.ndai, aiBtn);
      return;
    }
    var el = ev.target.closest('[data-c3]'); if (!el || el.disabled) return;
    var act = el.dataset.c3, n = parseInt(el.dataset.n, 10), s = NDC3.getState();
    if (!s && act !== 'chron' && act !== 'tg-fs') return;
    if (act === 'exp-target') {
      var p = M.expedition(s);
      if (p && p.known) { selH = p.h; selN = p.n; tacOpen = null; renderCampaign3(); }
      return;
    }
    if (act === 'exp-plan') {
      var plan = NDC3.act.planExpedition(selH, n, el.dataset.kind);
      if (plan && plan.ok) {
        tapHaptic('light');
        var exp = document.querySelector('#c3Root .is-exp');
        if (exp) exp.scrollIntoView({ block: 'center' });
      }
      return;
    }
    if (act === 'exp-cancel') {
      var old = s.op;
      var drop = function() { if (NDC3.getState() === s && s.op === old) NDC3.act.cancelExpedition(); };
      if (old && old.a && typeof dungeonConfirm === 'function') {
        dungeonConfirm('Отменить поход?', 'Подготовка к атаке пропадёт. Дела и ходы сохранятся.').then(function(ok) { if (ok) drop(); });
      } else drop();
      return;
    }
    if (act === 'build-front') {
      var region = Number(el.dataset.h), kind = el.dataset.kind;
      var build = function() {
        if (NDC3.getState() !== s) return;
        var r = NDC3.act.buildFrontier(region, kind);
        if (r && r.ok) tapHaptic('medium');
      };
      if (typeof dungeonConfirm === 'function') {
        dungeonConfirm((kind === 'road' ? 'Проложить тракт' : 'Выставить дозор') + ' · ' + D.SPHERE_NAME[SPH[region]] + '?',
          'До следующей карты заменить постройку нельзя. Потеря шахты временно отключит её.').then(function(ok) { if (ok) build(); });
      } else build();
      return;
    }
    if (act === 'range') {
      showRange = !showRange;
      renderCampaign3();
      var rtBtn = document.querySelector('#c3Root .c3-range-toggle');
      if (rtBtn) rtBtn.focus({ preventScroll: true });
      return;
    }
    if (act === 'hero') { selH = parseInt(el.dataset.h, 10) || 0; selN = null; tacOpen = null; renderCampaign3(); return; }
    if (act === 'intro') { NDC3.act.intro(); return; }
    if (act === 'adopt-doc') { if (NDC3.act.adoptDoctrine) { var adr = NDC3.act.adoptDoctrine(el.dataset.doc); if (adr && adr.ok) tapHaptic('heavy'); } return; }
    if (act === 'brief-toggle') { openK.brief = !openK.brief; renderCampaign3(); return; }
    if (act === 'herald-toggle') { openK.herald = !openK.herald; tapHaptic('light'); renderCampaign3(); return; }
    if (act === 'chron') { chronicle(true); return; }
    if (act === 'boss') {
      var br = NDC3.act.boss();
      if (br && !br.ok && typeof showToast === 'function') showToast('⚔ Вызов недоступен', br.reason === 'day' ? 'Один вызов в день — возвращайся завтра' : (br.reason === 'nokey' ? 'Нужен ключ вызова: возьми оплот порока или Цитадель' : 'Все Поверенные Тьмы повержены'), 'blood');
      return;
    }
    if (act === 'boss-duel') {
      var bNum = parseInt(el.dataset.bnum, 10) || 1;
      if (window.NDC3BattleUI && typeof NDC3BattleUI.openBossShowdown === 'function' && NDC3BattleUI.openBossShowdown(selH, bNum)) tapHaptic('medium');
      return;
    }
    if (act === 'crown-vow') {
      if (window.NDHorizon2 && typeof NDHorizon2.toggleVow === 'function') {
        var cv = NDHorizon2.toggleVow(s.mp, el.dataset.vow, s);
        if (cv && cv.ok) {
          tapHaptic('medium');
          if (NDC3.save) NDC3.save();
          else renderCampaign3();
        }
      }
      return;
    }
    if (act === 'select') { if (s && !visible(s, n)) return; stopWalk(); selN = (selN === n) ? null : n; tacOpen = null; evSnooze = null; renderCampaign3(); return; }
    if (act === 'go') {
      var fromN = s ? s.heroes[selH].node : -1;
      var tr = NDC3.act.travel(selH, n);
      if (tr && tr.stopped === 'camp') {
        selN = fromN; renderCampaign3();
        if (typeof showToast === 'function') showToast('🏕 Армия в лагере', 'Переключи стойку героя на «Поход», чтобы двинуться', 'save');
        return;
      }
      if (tr && tr.stopped === 'event' && tr.eventNode !== null) { selN = tr.eventNode; evSnooze = null; renderCampaign3(); }
      if (tr && tr.moved && tr.moved.length && fromN >= 0) { tapHaptic('light'); walkHero(selH, [fromN].concat(tr.moved)); }
      return;
    }
    if (act === 'tw-open') {
      tacOpen = null;
      if (window.NDC3BattleUI && NDC3BattleUI.open(selH, n, function(res) {
        tapHaptic(res.win ? (res.node === D.LAIR || res.faction >= 0 ? 'heavy' : 'success') : 'light');
        battleSfx(res.win); openBattle(res);
      })) tapHaptic('medium');
      return;
    }
    if (act === 'hero-st') { var hsr = NDC3.act.heroStance(selH, el.dataset.st); if (hsr && hsr.ok) tapHaptic('light'); return; }
    if (act === 'siege-on') { var sgr = NDC3.act.siegeStart(selH, n, el.dataset.eq || 'ram'); if (sgr && sgr.ok) tapHaptic('medium'); return; }
    if (act === 'siege-off') { var sgf = NDC3.act.siegeCancel(n); if (sgf && sgf.ok) tapHaptic('light'); return; }
    if (act === 'cit-seal') { var csr2 = NDC3.act.sealCitadel(selH); if (csr2 && csr2.ok) tapHaptic('medium'); return; }
    if (act === 'tg-fs') { if (window.ndTgToggleFullscreen) window.ndTgToggleFullscreen(); return; }
    if (act === 'cit-blast') { var cbr2 = NDC3.act.citadelBlast(selH); if (cbr2 && cbr2.ok) tapHaptic('heavy'); return; }
    if (act === 'mission') {
      var cardId = Number(el.dataset.id);
      if (!missionCard(-1, cardId)) { renderCampaign3(); return; }
      switchView('deck');
      var tries = 12;
      requestAnimationFrame(function locate() {
        var b = document.querySelector('#cardGrid [data-action="complete-card"][data-id="' + cardId + '"]');
        if (b) { b.focus({ preventScroll: true }); (b.closest('.card') || b).scrollIntoView({ block: 'center' }); }
        else if (--tries) requestAnimationFrame(locate);
      });
      return;
    }
    if (act === 'rescue') {
      var ci = M.captiveInfo(s), card = ci && missionCard(ci.h);
      if (!card || card.id !== Number(el.dataset.id)) { renderCampaign3(); return; }
      var fs = NDC3.act.startFocusSiege(ci.to, ci.bastion, card);
      if (fs && fs.ok) { tapHaptic('medium'); openFocusSiege(true); }
      return;
    }
    if (act === 'cap-intercept') {
      var ciR = NDC3.act.interceptCaptive(parseInt(el.dataset.h, 10));
      if (ciR && ciR.ok) { tapHaptic(ciR.win ? 'heavy' : 'light'); battleSfx(ciR.win); }
      return;
    }
    if (act === 'cap-tw') {
      if (window.NDC3BattleUI && NDC3BattleUI.openConvoy && NDC3BattleUI.openConvoy(parseInt(el.dataset.h, 10))) tapHaptic('medium');
      return;
    }
    if (act === 'cap-exchange') { var ceR = NDC3.act.exchangeCaptive(); if (ceR && ceR.ok) tapHaptic('success'); return; }
    if (act === 'brg-accept') { var bar = NDC3.act.acceptBargain && NDC3.act.acceptBargain(el.dataset.brg); if (bar && bar.ok) tapHaptic('heavy'); return; }
    if (act === 'brg-repay') { var bpr = NDC3.act.repayBargain && NDC3.act.repayBargain(); if (bpr && bpr.ok) tapHaptic('success'); return; }
    if (act === 'gar-ord') { var gor = NDC3.act.setGarrisonOrder && NDC3.act.setGarrisonOrder(parseInt(el.dataset.town, 10), el.dataset.ord); if (gor && gor.ok) tapHaptic('medium'); return; }
    if (act === 'bcv-int') { var bcr2 = NDC3.act.interceptBlackConvoy && NDC3.act.interceptBlackConvoy(Number(el.dataset.h)); if (bcr2 && bcr2.ok) tapHaptic('heavy'); return; }
    if (act === 'bp-pick') { var bpp = NDC3.act.chooseBorderPact && NDC3.act.chooseBorderPact(parseInt(el.dataset.pair, 10)); if (bpp && bpp.ok) tapHaptic('success'); return; }
    if (act === 'scout') { var scr = NDC3.act.scout(n); if (scr && scr.ok) tapHaptic('light'); return; }
    if (act === 'spell-map') {
      var spId = el.dataset.sp, spRes = NDC3.act.castSpell && NDC3.act.castSpell(selH, spId, spId === 'vision' ? n : undefined);
      if (spRes && spRes.ok) { tapHaptic('medium'); if (window.NDAudio && NDAudio.foley) NDAudio.foley('spell'); }
      return;
    }
    if (act === 'ch1-pick') {
      var c1r = NDC3.act.chooseChapter1 && NDC3.act.chooseChapter1(el.dataset.p);
      if (c1r && c1r.ok) tapHaptic('success');
      return;
    }
    if (act === 'relay') {
      var rlR = NDC3.act.relay && NDC3.act.relay(parseInt(el.dataset.from, 10), parseInt(el.dataset.to, 10));
      if (rlR && rlR.ok) tapHaptic('medium');
      return;
    }
    if (act === 'trade-open') { var trd = NDC3.act.openTrade(el.dataset.rt); if (trd && trd.ok) { tapHaptic('success'); townSfx('build'); } return; }
    if (act === 'merc-hire') { var mr = NDC3.act.hireMerc(selH); if (mr && mr.ok) { tapHaptic('medium'); townSfx('hire'); } return; }
    if (act === 'resupply') { var rsr = NDC3.act.resupply(selH); if (rsr && rsr.ok) tapHaptic('light'); return; }
    if (act === 'gar-in' || act === 'gar-out') {
      var gt = parseInt(el.dataset.t, 10), gtier = el.dataset.tier;
      var gres = NDC3.act.garrison(selH, gt, act === 'gar-in' ? 'toTown' : 'toHero', gtier, 1);
      if (gres && gres.ok) tapHaptic('light');
      return;
    }
    if (act === 'craft-sup') { var csr = NDC3.act.craftSupply(selH, el.dataset.sp); if (csr && csr.ok) { tapHaptic('success'); townSfx('build'); } return; }
    if (act === 'heal-wound') { var hwr = NDC3.act.healWound(selH); if (hwr && hwr.ok) tapHaptic('success'); return; }
    if (act === 'choose-spec') { var spr = NDC3.act.chooseSpec(selH, el.dataset.br); if (spr && spr.ok) { tapHaptic('success'); townSfx('build'); } return; }
    if (act === 'dossier') { openDossier(true, selH, 'hero'); tapHaptic('light'); return; }
    if (act === 'swear-oath') { var sor = NDC3.act.swearOath(selH, el.dataset.tier, parseInt(el.dataset.cid, 10), el.dataset.cname); if (sor && sor.ok) tapHaptic('medium'); return; }
    if (act === 'clear-oath') { var cor = NDC3.act.clearOath(); if (cor && cor.ok) tapHaptic('light'); return; }
    if (act === 'pomo-barrage') { var pbr = NDC3.act.pomoBarrage(n); if (pbr && pbr.ok) tapHaptic('heavy'); return; }
    if (act === 'blood-con') { var bcr = NDC3.act.bloodContract(parseInt(el.dataset.f, 10)); if (bcr && bcr.ok) tapHaptic('medium'); return; }
    if (act === 'fs-start') {
      var fCards = (typeof NDC3.forgedCards === 'function' ? NDC3.forgedCards() : []);
      var spCards = fCards.filter(function(c) { return D.SPHERE_OF_STAT[c.stat] === SPH[selH]; });
      var pickCard = spCards.filter(function(c) { return c.due; })[0] || spCards[0] || fCards.filter(function(c) { return c.due; })[0] || fCards[0] || null;
      var fsr = NDC3.act.startFocusSiege(selH, n, pickCard);
      if (fsr && fsr.ok) {
        tapHaptic('medium');
        if (window.NDAudio && typeof NDAudio.battleSfx === 'function') NDAudio.battleSfx('horn');
        openFocusSiege(true);
      }
      return;
    }
    if (act === 'fs-open') { openFocusSiege(true); return; }
    if (act === 'fs-close') { openFocusSiege(false); return; }
    if (act === 'fs-abort') {
      var far = NDC3.act.abortFocusSiege();
      if (far && far.ok) {
        tapHaptic('light');
        if (window.NDAudio && typeof NDAudio.battleSfx === 'function') NDAudio.battleSfx('rout');
        openFocusSiege(false);
      }
      return;
    }
    if (act === 'ghost-duel') {
      if (window.NDC3BattleUI && typeof NDC3BattleUI.openGhost === 'function' && NDC3BattleUI.openGhost(selH)) tapHaptic('medium');
      return;
    }
    if (act === 'ghost-copy') {
      if (!M.encodeGhostSeal || !s) return;
      var code = M.encodeGhostSeal(s); // Название личной привычки остаётся в локальной хронике.
      openPrompt({
        title: '📋 Печать Призрака',
        sub: 'Код для дуэли содержит состав армии и имена полков. Передавай его тем, кому доверяешь.',
        value: code,
        readonly: true,
        cancelLbl: 'Закрыть',
        okLbl: '📋 Скопировать',
        onSubmit: function(v, _m, inp, done) { copyPromptCode(v, inp, '📋 Скопировано', 'Код Печати Призрака в буфере', done); return false; }
      });
      return;
    }
    if (act === 'ghost-paste') {
      openPrompt({
        title: '⚔ Дуэль по Печати Призрака',
        sub: 'Вставь код Печати друга (NDG1.…) — бой 0 ОД и без потерь армии.',
        placeholder: 'NDG1.…',
        max: M.SEAL_MAX,
        okLbl: '⚔ В дуэль (0 ОД)',
        onSubmit: function(raw) {
          var seal = raw && M.decodeGhostSeal ? M.decodeGhostSeal(raw) : null;
          if (!seal) return '⚠ Неверная Печать: код повреждён или неполный';
          chronicle(false); openTown(null);
          if (window.NDC3BattleUI && typeof NDC3BattleUI.openGhost === 'function' && NDC3BattleUI.openGhost(selH, seal)) tapHaptic('medium');
          return '';
        }
      });
      return;
    }
    if (act === 'soc-claim') {
      var scrT = NDC3.act.socialClaimTier && NDC3.act.socialClaimTier(el.dataset.tier);
      if (scrT && scrT.ok) {
        tapHaptic('success');
        if (window.NDAudio && NDAudio.foley) NDAudio.foley('coin');
        if (typeof showToast === 'function') showToast('🎁 Награда Фронта', '+' + scrT.rewardG + ' 💰 в казну Королевства (0 ОД)', 'save');
      }
      return;
    }
    if (act === 'soc-issue') {
      var sir = NDC3.act.socialIssueAid && NDC3.act.socialIssueAid(el.dataset.recipe);
      if (!sir || !sir.ok) {
        var whyS = (sir && sir.reason === 'daily_cap') ? 'Одна посылка Подмоги в день' : ((sir && sir.reason === 'gold') ? 'Нужно 15 💰 в казне' : 'Не удалось снарядить Подмогу');
        if (typeof showToast === 'function') showToast('📦 Подмога', whyS, 'blood');
        return;
      }
      tapHaptic('medium');
      if (window.NDAudio && NDAudio.foley) NDAudio.foley('seal');
      openPrompt({
        title: '📦 Код Подмоги',
        sub: sir.recipe.nameRu + ' — передай код союзнику (действует 7 дней, 0 ОД).',
        value: sir.code,
        readonly: true,
        cancelLbl: 'Закрыть',
        okLbl: '📋 Скопировать',
        onSubmit: function(v, _m, inp, done) { copyPromptCode(v, inp, '📋 Код скопирован', 'Передай код Подмоги союзнику', done); return false; }
      });
      return;
    }
    if (act === 'soc-redeem') {
      openPrompt({
        title: '🤝 Принять Подмогу',
        sub: 'Вставь код союзника (NDS1.…) — до 3 посылок в неделю, без повтора типа (0 ОД).',
        placeholder: 'NDS1.…',
        max: 512,
        okLbl: '🤝 Принять (0 ОД)',
        onSubmit: function(raw) {
          var srr = NDC3.act.socialRedeemAid && NDC3.act.socialRedeemAid(raw, selH);
          if (!srr || !srr.ok) {
            var mapErr = { self: 'Свой код нельзя принять повторно', expired: 'Срок кода истёк (7 дней)', duplicate: 'Этот код уже принят', weekly_cap: 'Достигнут лимит недели (3/3)', recipe_cap: 'Такой тип Подмоги уже принят на этой неделе' };
            return '⚠ ' + ((srr && mapErr[srr.reason]) || 'Неверный или повреждённый код NDS1');
          }
          tapHaptic('success');
          if (window.NDAudio && NDAudio.foley) NDAudio.foley('coin');
          if (typeof showToast === 'function') showToast('🤝 Подмога принята', srr.recipe.nameRu + ' от ' + srr.packet.c, 'save');
          return '';
        }
      });
      return;
    }
    if (act === 'name-reg') {
      var tkNr = el.dataset.tier, defNm = 'Гвардия ' + (D.UNITS[tkNr] ? D.UNITS[tkNr].name : tkNr);
      var mottos = (D.NAMED_MOTTOS && D.NAMED_MOTTOS.length) ? D.NAMED_MOTTOS : ['Не отступим'];
      var defMotto = mottos[(s.nr ? s.nr.length : 0) % mottos.length];
      openPrompt({
        title: '🏅 Наречь именной полк',
        sub: 'Полк «' + (D.UNITS[tkNr] ? D.UNITS[tkNr].name : tkNr) + '» получит имя и девиз в боях, Летописи и Призраке (0 ОД).',
        value: defNm,
        placeholder: 'Название полка (до 24 симв.)',
        max: 24,
        mottos: mottos,
        motto: defMotto,
        okLbl: '🏅 Наречь',
        onSubmit: function(nmIn, pickedM) {
          if (!nmIn) return 'Введи название полка';
          var nrr = NDC3.act.nameRegiment && NDC3.act.nameRegiment(selH, tkNr, nmIn, pickedM || defMotto);
          if (!nrr || !nrr.ok) return 'Не удалось наречь полк';
          tapHaptic('success');
          return '';
        }
      });
      return;
    }
    if (act === 'iron-vow') {
      var ivr = NDC3.act.enableIronVow && NDC3.act.enableIronVow();
      if (ivr && ivr.ok) tapHaptic('heavy');
      return;
    }
    if (act === 'defend') {
      var df = parseInt(el.dataset.f, 10), dh = el.dataset.h !== undefined ? parseInt(el.dataset.h, 10) : selH;
      if (window.NDC3BattleUI && typeof NDC3BattleUI.openDefense === 'function' && NDC3BattleUI.openDefense(dh, df)) { tapHaptic('medium'); return; }
      var defR = NDC3.act.engageDefense(dh, df, null);
      if (defR && defR.ok) { tapHaptic(defR.win ? 'heavy' : 'light'); battleSfx(defR.win); }
      return;
    }
    if (act === 'edict') {
      var edVal = el.dataset.ed === 'none' ? null : el.dataset.ed;
      var edr = NDC3.act.edict(parseInt(el.dataset.r, 10), edVal);
      if (edr && edr.ok) tapHaptic('medium');
      return;
    }
    if (act === 'sabotage') { var sbr = NDC3.act.sabotage(parseInt(el.dataset.f, 10)); if (sbr && sbr.ok) tapHaptic('medium'); return; }
    if (act === 'provoke') { var pvr = NDC3.act.provoke(parseInt(el.dataset.f, 10)); if (pvr && pvr.ok) tapHaptic('medium'); return; }
    if (act === 'upgrade') { var ugr = NDC3.act.upgrade(el.dataset.ug); if (ugr && ugr.ok) { tapHaptic('success'); townSfx('build'); } return; }
    if (act === 'drill') { var drr = NDC3.act.drill(selH); if (drr && drr.ok) { tapHaptic('medium'); townSfx('hire'); } return; }
    if (act === 'hire') { var hr = NDC3.act.hire(selH, el.dataset.t, parseInt(el.dataset.k, 10) || 1); if (hr && hr.ok) { tapHaptic('medium'); townSfx('hire'); } return; }
    if (act === 'hire-all') { var ha = NDC3.act.hireAll(selH); if (ha && ha.ok) { tapHaptic('medium'); townSfx('hire'); } return; }
    if (act === 'town-open') { openTown(parseInt(el.dataset.town, 10)); return; }
    if (act === 'rec-move') {
      var stRec = NDC3.getState();
      var rm = (stRec && M.recommendedMove) ? M.recommendedMove(stRec) : null;
      if (!rm) return;
      if (typeof rm.hero === 'number' && rm.hero >= 0 && rm.hero < 4) selH = rm.hero;
      if (typeof rm.node === 'number' && rm.node >= 0) selN = rm.node;
      if (rm.action === 'open-town' && typeof rm.town === 'number') openTown(rm.town);
      else if (rm.action === 'open-focus') openFocusSiege(true);
      else if (rm.action === 'go-deck' && typeof switchView === 'function') switchView('deck');
      else renderCampaign3();
      if (typeof showToast === 'function') showToast('🎯 ' + rm.title, rm.text, 'save');
      tapHaptic('light');
      return;
    }
    if (act === 'town-close') { openTown(null); return; }
    if (act === 'town-tree') { townTreeOpen = !townTreeOpen; renderCampaign3(); return; }
    if (act === 'town-tab') {
      var tb = el.dataset.tab || 'army';
      if (el.dataset.scope === 'modal') modalTownTab = tb;
      else townTab = tb;
      tapHaptic('light'); renderCampaign3(); return;
    }
    if (act === 'tv-slot') {
      var stw = parseInt(el.dataset.town, 10), sid = el.dataset.slot;
      if (tvSlotTown === stw && tvSlot === sid) { tvSlot = null; tvSlotTown = null; } else { tvSlotTown = stw; tvSlot = sid; }
      renderCampaign3(); return;
    }
    if (act === 'tv-slot-close') { tvSlot = null; tvSlotTown = null; renderCampaign3(); return; }
    if (act === 'ord') { var or = NDC3.act.order(parseInt(el.dataset.i, 10)); if (or && or.ok) { tapHaptic('medium'); if (window.NDAudio && NDAudio.foley) NDAudio.foley('parchment'); } return; }
    if (act === 'pact') { var pr = NDC3.act.pact(el.dataset.p); if (pr && pr.ok) tapHaptic('success'); return; }
    if (act === 'ev') { var er = NDC3.act.event(selH, el.dataset.c); if (er && er.ok) { tapHaptic('medium'); if (window.NDAudio && NDAudio.foley) NDAudio.foley('parchment'); } return; }
    if (act === 'ev-later') { evSnooze = selN; renderCampaign3(); return; }
    if (act === 'ev-open') { evSnooze = null; renderCampaign3(); return; }
    if (act === 'dw') { var dr = NDC3.act.dwelling(selH, el.dataset.t); if (dr && dr.ok) tapHaptic('medium'); return; }
    if (act === 'hall') { var hlr = NDC3.act.hall(selH); if (hlr && hlr.ok) tapHaptic('medium'); return; }
    if (act === 'th') { var tw0 = parseInt(el.dataset.town, 10), r0 = NDC3.act.townHall(tw0); if (r0 && r0.ok) { tapHaptic('medium'); markBuilt(tw0, 'th'); renderCampaign3(); } return; }
    if (act === 'hall-at') { var tw1 = parseInt(el.dataset.town, 10), r1 = NDC3.act.hallAt(tw1); if (r1 && r1.ok) { tapHaptic('medium'); markBuilt(tw1, 'hall'); renderCampaign3(); } return; }
    if (act === 'dw-at') { var tw2 = parseInt(el.dataset.town, 10), tk = el.dataset.t, r2 = NDC3.act.dwellingAt(tw2, tk); if (r2 && r2.ok) { tapHaptic('medium'); markBuilt(tw2, tk); renderCampaign3(); } return; }
    if (act === 'truce') { var tru = NDC3.act.truce(parseInt(el.dataset.f, 10), el.dataset.on === '1'); if (tru && tru.ok) tapHaptic('medium'); return; }
    if (act === 'fx') { var fxr = NDC3.act.fortify(n); if (fxr && fxr.ok) tapHaptic('medium'); return; }
    if (act === 'plans') { openK.fac = true; renderCampaign3(); var pd = document.querySelector('#c3Root details[data-k="fac"]'); if (pd && pd.scrollIntoView) pd.scrollIntoView({ block: 'start', behavior: noMotion() ? 'instant' : 'smooth' }); return; }
    if (act === 'pick' || act === 'bcv-route') {
      if (act === 'bcv-route') selH = Number(el.dataset.h);
      selN = n; tacOpen = null; renderCampaign3();
      var mw = document.querySelector('#c3Root .c3-mapwrap');
      if (mw && mw.scrollIntoView) mw.scrollIntoView({ block: 'center', behavior: noMotion() ? 'instant' : 'smooth' });
      return;
    }
    if (act === 'eot') { NDC3.act.endTurn(); return; }
    if (act === 'rest-on') { var ro = NDC3.act.declareRest(nextDayKey(s.day, 1)); if (ro && ro.ok) tapHaptic('light'); return; }
    if (act === 'rest-off') { var rf = NDC3.act.cancelRest(nextDayKey(s.day, 1)); if (rf && rf.ok) tapHaptic('light'); return; }
    if (act === 'rest-day') {
      var dk = el.dataset.day, wasOn = el.dataset.on === '1';
      var rd = wasOn ? NDC3.act.cancelRest(dk) : NDC3.act.declareRest(dk);
      if (rd && rd.ok) tapHaptic('light');
      return;
    }
    if (act === 'lazaret') {
      var on = el.dataset.on === '1';
      if (!on || typeof dungeonConfirm !== 'function') { NDC3.act.lazaret(on); return; }
      dungeonConfirm('🏥 Объявить лазарет?', 'Тени не копятся, фракции пороков затаятся. Запас — ' + s.lz.left + ' дн. за сезон; дни тратятся, пока лазарет идёт. Только для болезни или отпуска.').then(function(ok) { if (ok) NDC3.act.lazaret(true); });
      return;
    }
    if (act === 'ob-on') { var ob1 = NDC3.act.obelisk(selH, false); if (ob1 && ob1.ok) tapHaptic('light'); return; }
    if (act === 'ob-claim') { var ob2 = NDC3.act.obelisk(selH, true); if (ob2 && ob2.ok) tapHaptic('success'); return; }
    if (act === 'newmap') {
      var go = function() { selN = null; tacOpen = null; NDC3.act.newMap(); };
      if (typeof dungeonConfirm === 'function') dungeonConfirm('🗺 Начать новую карту?', 'Текущая карта закончится. Перенесётся часть казны, залов, навыков и армии' + (s.done && !s.imfail ? ', пороки станут сильнее' : '') + '. Карточки и ранги не меняются.').then(function(ok) { if (ok) go(); }); else go();
      return;
    }
    if (act === 'gather') { NDC3.act.gather(parseInt(el.dataset.from, 10), selH); return; }
    if (act === 'atk') { tacOpen = (tacOpen === n) ? null : n; renderCampaign3(); return; }
    if (act === 'tac') {
      var offer = NDC3.act.offer(selH), pick = el.dataset.i === 'none' ? null : offer[parseInt(el.dataset.i, 10)];
      tacOpen = null;
      var res = NDC3.act.engage(selH, n, pick);
      if (res && res.ok) {
        tapHaptic(res.win ? (res.node === D.LAIR || res.faction >= 0 ? 'heavy' : 'success') : 'light');
        battleSfx(res.win); openBattle(res);
      }
      return;
    }
  }
})();
