#!/usr/bin/env node
'use strict';
// ============================================================
// NeuroDeck — симулятор Кампании 3.0, Фаза 6 (4 героя-сферы, 33 узла, 4 ИИ-фракции, потеря городов, тактики, навыки, святилища, наследие, обелиски, новые карты).
// Чистая Node-симуляция на РЕАЛЬНОЙ модели js/campaign3/c3-model.js: профили дисциплины × 5 сидов × 365 дней,
// бот-игрок с простой политикой (зачистка своего региона → помощь отставшему региону → сбор армий → штурм Цитадели: победа = пали все 5 логов).
// Гейты — рельсы против катастрофического дисбаланса, не тонкая настройка:
//  C4 без дел очки движения не появляются, герои стоят в городах;
//  C7 детерминизм: тот же сид и профиль → тот же хеш состояния;
//  C6 размер сейва ≤ 4 КБ (общий кап c3 ≤ 8 КБ);
//  C5 действий игрока ≤ 15 в день (10–15 минут в стратегии);
//  C9 сфера не качается чужими делами: без дел Духа герой Духа не выходит из города и армия мира слабее;
//  C1 дисциплина 70 %: карта пройдена (пали все 5 логов) за 11–18 недель на каждом сиде;
//  C2 дисциплина 40 %: карта проходима ≤ 30 недель, под контролем ≥ 20 % карты;
//  C8 дисциплина окупается (медианы недель победы монотонны);
//  C3 дисциплина 10 %: игра не «умирает» — хотя бы один город цел (последний не падает), армии живы, герои выходят за город; при 40 % остаётся ≥ 3 городов;
//  C13 каждая следующая карта сложнее (монотонно), но проходима;
//  C12 наследие твердынь 2.0 ускоряет умеренно (не раньше 5-й недели);
//  C11 тактики ускоряют карту умеренно (не позже, чем без них, и не более чем на 4 недели);
//  C10 фракции отвечают на срывы СВОЕЙ сферы: без дел Духа Уныние занимает заметно больше узлов остальных;
//  C14 единая казна (3.5 Э1): золото из дел и квестов ≤ 10 в день на каждом дне каждого прогона, без дел — 0;
//  C15 план честен (3.5 Э2): каждое действие фракций в понедельник совпадает с планом, объявленным до хода (или это «план сорван» / отступление);
//  C16 ответ окупается (3.5 Э2): бот, который защищает цель плана («Укрепить узел»), при 40 % теряет узлов по медиане меньше, чем бот без защиты;
//  C18 приказы и события (3.5 Э4): без дел прогон с приказами и событиями даёт тот же хеш, что без них; при 70 % ускоряют победу по медиане ≤ 2 недель;
//  C19 две политики стройки (3.5 Э6): «сначала доход» (Ратуша) и «сначала армия» (жилища) обе проходят в окне C1 (11–18), разница медиан ≤ 2 нед.;
//  C20 дерево даёт выбор (3.5 Э6): при 70 % к дню победы полностью отстроено ≤ 1 города.
// Бот получает золото из дел: +1 за каждое сделанное дело, а в день с ≥ 3 делами добирает до потолка (верхняя оценка наград квестов).
// Выход 1 при провале любого гейта.
// ============================================================
const path = require('path');
const ROOT = path.join(__dirname, '..');
const D = require(ROOT + '/js/campaign3/c3-data.js');
const M = require(ROOT + '/js/campaign3/c3-model.js');
const B = require(ROOT + '/js/campaign3/c3-battle.js');

// JSON.length считает кодовые единицы UTF-16. Размер русской хроники измеряем в байтах UTF-8.
const saveBytes = (state) => Buffer.byteLength(JSON.stringify(state), 'utf8');
const DAYS = 365; // плановый горизонт (аудит 2026-10-03: возвращён с 182)
const SEEDS = [11, 23, 47, 13, 17]; // расширено 3 → 5 сидов (аудит 2026-12-06: защита от переобучения на 3 сида)
const PROFILES = [0.9, 0.7, 0.4, 0.1];
const CARDS = { body: 2, mind: 1, spirit: 1, ties: 1 }; // привычек в день по сферам
const TASKS_PER_DAY = 1;
const START = Date.UTC(2026, 9, 5); // понедельник
const dayKey = (i) => new Date(START + i * 86400000).toISOString().slice(0, 10);
const SPH = D.SPHERES;

// ---------- бот ----------
// лучшая тактика из 3 предложенных (по прогнозу соотношения сил, при равенстве — по меньшим потерям); карточки профиля — ранг B
function bestTactic(s, h, id) {
  let best = null, bestScore = -Infinity;
  M.offerTactics(s, h, ['B', 'B', 'B']).forEach((t) => {
    const f = M.forecast(s, h, id, t), score = (isFinite(f.ratio) ? f.ratio : 99) - f.attritionPct * 0.01;
    if (score > bestScore) { bestScore = score; best = t; }
  });
  return best;
}
const BUILD_SEQ = {
  army:   ['hall', 't2', 't3', 'th', 't4', 'hall', 't5', 'th', 't6', 'hall', 'th', 't7'], // «сначала армия» (жилища вперёд)
  income: ['th', 'hall', 't2', 't3', 'th', 't4', 'hall', 't5', 'th', 't6', 'hall', 't7']  // «сначала доход» (Ратуша вперёд)
};
function buildTown(s, t, policy) { // 3.5 Э6 (Д6): 1 стройка в день на город издалека
  if (!M.townOwned(s, t) || M.townBuiltToday(s, t)) return 0;
  const seq = BUILD_SEQ[policy] || BUILD_SEQ.army;
  for (const id of seq) {
    const r = id === 'hall' ? M.buyHallAt(s, t) : (id === 'th' ? M.buildTownHall(s, t) : M.buildDwellingAt(s, t, id));
    if (r.ok) return 1;
  }
  return 0;
}
function econ(s, h, policy) {
  let a = buildTown(s, h, policy);
  if (M.townAt(s, h) >= 0 && M.hireAll(s, h).ok) a++;
  return a;
}
const OPTS = { tactics: true, helpLast: true, defend: false, orders: true, events: true, policy: 'army' }; // helpLast: зачищенный герой помогает взять оплот отставшего региона; defend: C16; orders/events: Э4; policy: Э6 C19
// 3.5 Э2: защита цели плана — «Укрепить узел» (+20 обороны до понедельника за 3 ресурса сферы), когда натиск уже проходит или пройдёт от ещё одной тени
function defend(s) {
  let a = 0;
  const fcs = M.planForecasts(s);
  for (let f = 0; f < 4; f++) {
    const fc = fcs[f];
    if (!fc || fc.fx !== 1 || fc.why || !(fc.out === 'pass' || fc.thr <= fc.T + 1)) continue;
    if (M.fortifyNode(s, fc.node).ok) a++;
  }
  return a;
}
function goTo(s, h, target) {
  let a = 0;
  for (let g = 0; g < 12; g++) {
    if (s.heroes[h].node === target) break;
    const r = M.route(s, h, target);
    if (!r) break;
    if (r.battleNode === null) {
      const t = M.travel(s, h, target); if (t.moved.length) a++;
      if (t.stopped === 'event') {
        if (OPTS.events) { if (!M.resolveEvent(s, h, 'b').ok) M.resolveEvent(s, h, 'a'); a++; }
        continue;
      }
      break;
    }
    if (r.steps.length) {
      const t = M.travel(s, h, target); if (t.moved.length) a++;
      if (t.stopped === 'event') {
        if (OPTS.events) { if (!M.resolveEvent(s, h, 'b').ok) M.resolveEvent(s, h, 'a'); a++; }
        continue;
      }
    }
    const tac = OPTS.tactics ? bestTactic(s, h, r.battleNode) : null;
    const f = M.forecast(s, h, r.battleNode, tac);
    if (!f.adjacent || f.ratio < 1.3 || s.ap[h] < f.ap) break;
    const e = M.engage(s, h, r.battleNode, tac); a++;
    if (!e.ok || !e.win) break;
  }
  return a;
}
// цели героя в своём регионе: потерянный город, шахта, заставы, захваченные фракцией узлы, оплот
function regionTargets(s, h) {
  const k = h * 8, out = [];
  [0, 2, 4, 6, 1, 3, 5, 7].forEach((j) => {
    const id = k + j, o = s.own.charAt(id);
    if (o === '1') return;
    if ([0, 2, 4, 6, 7].includes(j) || M.isHostile(s, id)) out.push(id);
  });
  return out;
}
function bot(s, policy, orders) {
  let actions = 0;
  if (OPTS.defend) actions += defend(s); // сначала защита угрожаемого рубежа, затем стройка и найм на остаток ресурсов
  for (let h = 0; h < 4; h++) actions += econ(s, h, policy || OPTS.policy);
  const forts = [7, 15, 23, 31];
  const doneH = [0, 1, 2, 3].filter((h) => s.own.charAt(forts[h]) === '1' || s.fac[h].dead); // регион зачищен: оплот взят
  const rallyPower = doneH.reduce((x, h) => x + M.armyPower(s, h), 0);
  const lairDef = M.nodeDefense(s, D.LAIR);
  const rally = doneH.length === 4 && rallyPower >= lairDef * 1.35;
  const rallyNode = 7;
  for (let h = 0; h < 4; h++) {
    if (s.done) break;
    if (rally && doneH.includes(h) && h > 0) { actions += goTo(s, h, rallyNode); if (s.heroes[h].node === rallyNode) { M.transferAll(s, h, 0); actions++; } continue; }
    if (rally && h === 0) continue;
    const t = regionTargets(s, h)[0];
    if (t === undefined) { // регион зачищен: сильнейший такой герой помогает взять оплот отставшего региона (победа — все 5 логов), остальные — домой нанимать
        const stuck = [0, 1, 2, 3].filter((u) => !doneH.includes(u));
        let lead = doneH.slice().sort((x, y) => M.armyPower(s, y) - M.armyPower(s, x) || x - y)[0];
        const fort = stuck.map((u) => forts[u]).sort((x, y) => M.nodeDefense(s, x) - M.nodeDefense(s, y))[0];
        // Контрольный опыт. Новая покупка дома не должна отзывать героя на полпути.
        if (orders && fort !== undefined) {
          if (orders.target === fort && doneH.includes(orders.h) &&
              !M.isHeroCaptive(s,orders.h) && M.armyPower(s,orders.h) >= M.nodeDefense(s,fort)*1.3) lead = orders.h;
          orders.target = fort;
          orders.h = lead;
        }
        if (OPTS.helpLast && h === lead && fort !== undefined && M.armyPower(s, h) >= M.nodeDefense(s, fort) * 1.3) { actions += goTo(s, h, fort); continue; }
        if (M.townAt(s, h) < 0 && s.ap[h] > 0) actions += goTo(s, h, D.TOWNS[h]); continue;
    }
    const rt = M.route(s, h, t);
    const hostile = rt && rt.battleNode !== null ? rt.battleNode : (rt && rt.steps.length === 0 ? t : null);
    const def = M.nodeDefense(s, hostile !== null ? hostile : t);
    if (M.armyPower(s, h) >= def * 1.3) actions += goTo(s, h, t);
    else if (M.townAt(s, h) < 0) {
      if (s.ap[h] > 0) actions += goTo(s, h, D.TOWNS[h]); // слабы — домой докупать армию
      const home = M.route(s, h, D.TOWNS[h]);
      if (home && home.battleNode !== null && M.townAt(s, h) < 0) { // дорога домой перерезана фракцией — на помощь идёт самый сильный другой герой
        const need = M.nodeDefense(s, home.battleNode) * 1.3;
        const cost = (a) => { const r = M.route(s, a, home.battleNode); return r ? r.total : Infinity; };
        const ally = [0, 1, 2, 3].filter((a) => a !== h && M.armyPower(s, a) >= need).sort((x, y) => cost(x) - cost(y) || x - y)[0]; // ближайший достаточно сильный
        if (ally !== undefined) actions += goTo(s, ally, home.battleNode);
      }
    }
  }
  if (rally) {
    actions += goTo(s, 0, rallyNode);
    if (s.heroes[0].node === rallyNode) {
      for (let h = 1; h < 4; h++) if (s.heroes[h].node === rallyNode) M.transferAll(s, h, 0);
      const tacL = OPTS.tactics ? bestTactic(s, 0, D.LAIR) : null;
      const f = M.forecast(s, 0, D.LAIR, tacL);
      if (f.adjacent && f.ratio >= 1.15 && s.ap[0] >= f.ap) { M.engage(s, 0, D.LAIR, tacL); actions++; }
    }
  }
  return actions;
}

// C15: действие фракции объявлено заранее — совпадает с планом, снятым до хода (натиск/занятие/осада/отбит — по цели плана; укрепление — план «укрепиться»),
// либо это исход плана: «план сорван» по его цели, отступление (0 теней или соблюдённый обет)
function declared(e, pl, bastion) {
  if (e.kind === 'retreat') return true;
  if (!pl) return false;
  if (e.kind === 'take' || e.kind === 'siege' || e.kind === 'fall' || e.kind === 'repelled' || e.kind === 'broken') return (pl[0] === 0 || pl[0] === 1) && e.node === pl[1];
  if (e.kind === 'fortify') return pl[0] === 2 && (e.node === pl[1] || e.node === bastion);
  return false;
}

function run(p, seed, opts) {
  opts = opts || {};
  const rng = M.mulberry32(seed * 7919 + Math.round(p * 100));
  const orders = opts.keepLead ? {} : null;
  const initOpts = {};
  if (opts.cyc) initOpts.cyc = opts.cyc;
  if (opts.mp) initOpts.mp = opts.mp;
  if (opts.pact) initOpts.pact = opts.pact;
  const s = opts.startState ? opts.startState : M.newState(dayKey(0), opts.legacy ? M.legacyFromV14(opts.legacy) : null, initOpts);
  const out = { doneWeek: null, fullTownsAtWin: 0, maxActions: 0, apGained: [0, 0, 0, 0], maxFar: [0, 0, 0, 0], falls: 0, takes: 0, deedGold: 0, deedGoldMaxDay: 0, deedGoldAsked: 0, deedGoldAskedMaxDay: 0, facActs: 0, facDeclared: 0, lostNodes: 0, broken: 0 };
  // золото из дел меряется по фактическому приросту казны, а не по счётчику модели — гейт C14 независим от gd
  const credit = (n) => { const before = s.res.g; M.addDeedGold(s, n); return s.res.g - before; };
  for (let i = 0; i < DAYS; i++) {
    const missedBy = [0, 0, 0, 0], overdue = [0, 0, 0, 0];
    let deeds = 0, goldDay = 0, askedDay = 0, ordAct = 0;
    if (OPTS.orders && !s.done && M.chooseOrder(s, 0).ok) ordAct = 1;
    if (opts.bargains && !s.done) {
      if (s.brg && s.brg.id === 'estrange' && s.res.g >= (s.brg.due || 100)) M.repayBargain(s);
      if (!s.brg && !s.brgd && M.availableBargain(s)) M.acceptBargain(s);
    }
    if (opts.borderPactAndDoc && i === 0 && !s.done) {
      s.dst = [3, 0, 0]; M.adoptDoctrine(s, 'iron'); M.chooseBorderPact(s, 0);
    }
    const mode = opts.frontier;
    if ((mode === 'breach' || mode === 'raid' || mode === 'mixed') && !s.done && !M.expedition(s)) {
      for (let j=0; j<4; j++) {
        const h = (j+i)%4;
        const n = regionTargets(s,h).find(id=>s.seen[id]==='1' && M.isHostile(s,id));
        if (n !== undefined && M.planExpedition(s,h,n,mode==='mixed' ? 'breach' : mode).ok) break;
      }
    }
    if (opts.noDeeds !== true) {
      SPH.forEach((sp, k) => {
        if (opts.skipSphere === sp) { missedBy[k] += CARDS[sp]; return; }
        for (let c = 0; c < CARDS[sp]; c++) {
          if (rng() < p) { const r = M.applyDeed(s, { kind: 'habit', sphere: sp, rank: 'B' }); out.apGained[k] += r.gained; deeds++; askedDay += 1; goldDay += credit(1); }
          else missedBy[k]++;
        }
      });
      for (let t = 0; t < TASKS_PER_DAY; t++) {
        const k = Math.floor(rng() * 4), sp = SPH[k];
        if (rng() < p && opts.skipSphere !== sp) { const r = M.applyDeed(s, { kind: 'task', sphere: sp }); out.apGained[k] += r.gained; deeds++; askedDay += 1; goldDay += credit(1); }
        else if (rng() < 0.3) overdue[k]++;
      }
      if (deeds >= 3) { askedDay += D.C.DEED_GOLD_CAP_DAY; goldDay += credit(D.C.DEED_GOLD_CAP_DAY); } // квесты и цель дня: верхняя оценка — до потолка
    }
    if (s.opd) out.prepared = (out.prepared || 0) + 1;
    if (mode === 'road' || mode === 'watch' || mode === 'mixed') {
      SPH.forEach((sp,h) => {
        if (M.frontier(s,h).ready) M.buildFrontier(s,h,mode === 'mixed' ? (h%2 ? 'watch' : 'road') : mode);
      });
    }
    out.deedGold += goldDay; out.deedGoldMaxDay = Math.max(out.deedGoldMaxDay, goldDay);
    out.deedGoldAsked += askedDay; out.deedGoldAskedMaxDay = Math.max(out.deedGoldAskedMaxDay, askedDay);
    const a = opts.noDeeds === true ? 0 : (ordAct + bot(s, opts.policy, orders));
    if (opts.noDeeds === true && OPTS.events) for (let eh = 0; eh < 4; eh++) M.resolveEvent(s, eh, 'a');
    out.maxActions = Math.max(out.maxActions, a);
    if (opts.milestones) {
      // Первое владение после действий бота и до ответа фракций.
      const ownsType = type => D.NODES.some(n => n.type === type && s.own.charAt(n.id) === '1');
      if (!out.firstMine && ownsType('mine')) out.firstMine = i+1;
      if (!out.firstFort && ownsType('bastion')) out.firstFort = i+1;
    }
    for (let h = 0; h < 4; h++) { const far = M.shortestPath(D.TOWNS[h], s.heroes[h].node); out.maxFar[h] = Math.max(out.maxFar[h], far ? far.cost : 0); }
    const honest = missedBy.map((m) => Math.round(m * 0.2)), silent = missedBy.map((m, k) => Math.min(3, m - honest[k]));
    M.dayEnd(s, dayKey(i + 1), { silent, honest, overdue });
    if (i % 7 === 6) {
      const plans = s.fac.map((f) => (f.pl ? f.pl.slice() : null)), ownBefore = s.own;
      const w = M.weekEnd(s);
      w.events.forEach((e) => {
        if (e.kind === 'fall') out.falls++; if (e.kind === 'take') out.takes++; if (e.kind === 'broken') out.broken++;
        out.facActs++; if (declared(e, plans[e.f], D.FACTIONS[e.f].bastion)) out.facDeclared++;
      });
      for (let n = 0; n < ownBefore.length; n++) if (ownBefore.charAt(n) === '1' && M.facOf(s.own.charAt(n)) >= 0) out.lostNodes++; // узлы и города, отнятые фракциями у игрока
    }
    if (s.done && out.doneWeek === null) {
      out.doneWeek = Math.floor(i / 7) + 1;
      out.fullTownsAtWin = [0, 1, 2, 3].filter((t) => M.townFullyBuilt(s, t)).length;
    }
  }
  out.state = s; out.hash = M.stateHash(s); out.bytes = saveBytes(s);
  out.towns = M.townsOwned(s); out.facNodes = [0, 1, 2, 3].map((f) => (s.own.split(M.facCode(f)).length - 1));
  out.armyPower = [0, 1, 2, 3].reduce((x, h) => x + M.armyPower(s, h), 0);
  return out;
}

// Карты с одинаковым потоком дел. Бот меняет только одну политику.
// В отдельных боях перебираем расстановки, приказы держим неизменными.
if (process.argv.includes('--expeditions')) {
  const seeds = Array.from({length:31}, (_, i) => 101 + i);
  const median = xs => xs.slice().sort((a,b) => a-b)[Math.floor(xs.length / 2)];
  for (const p of [0.7, 0.4]) {
    let base;
    for (const mode of ['base', 'road', 'watch', 'watchCommit', 'breach', 'raid', 'mixed']) {
      const runs = seeds.map(seed => {
        const r = run(p, seed, mode === 'watchCommit' ? {frontier:'watch',keepLead:true} : {frontier:mode});
        return {week:r.doneWeek ?? Infinity, lost:r.lostNodes, projects:(r.state.rd || []).filter(x=>x>=3).length,
          plans:r.prepared || 0, bytes:r.bytes};
      });
      if (!base) base = runs;
      const diff = (field,sign) => runs.filter((r,i) => Math.sign(r[field]-base[i][field]) === sign).length;
      console.log(JSON.stringify({p,mode,n:runs.length,finished:runs.filter(r=>Number.isFinite(r.week)).length,
        weeks:median(runs.map(r=>r.week)), faster:diff('week',-1), slower:diff('week',1),
        lost:median(runs.map(r=>r.lost)), saved:diff('lost',-1), worse:diff('lost',1),
        projects:median(runs.map(r=>r.projects)), plans:median(runs.map(r=>r.plans)), maxBytes:Math.max(...runs.map(r=>r.bytes))}));
    }
  }
  const tally = {fights:0, wingMatters:0, winFromLoss:0, lossFromWin:0, forecasts:0, mismatches:0};
  for (let h=0;h<4;h++) for (const preset of B.PRESETS) for (let k=1;k<=12;k++) {
    const s=M.newState(dayKey(k)), id=h*8+4;
    s.heroes[h].node=id-2;
    s.heroes[h].army={t1:4+k, t2:1+Math.floor(k/3), t3:1+Math.floor(k/4)};
    M.applyDeed(s,{kind:'habit',sphere:SPH[h],rank:'B'});
    M.markSeen(s);
    const origin=B.createBattle(s,h,id,null,[]);
    B.applyPreset(origin,preset.id);
    B.startBattle(origin);
    const results=[];
    for (const wing of [-1,0,1,2]) {
      const bt=structuredClone(origin);
      if (!B.planWing(bt,wing)) continue;
      while (bt.phase<4) {
        const id=B.ORDERS[bt.phase][0].id;
        const pr=B.previewOrder(bt,id);
        const hpLost=rs=>rs.reduce((sum,r)=>sum+r.maxHp-r.hp,0);
        const p=hpLost(bt.pRegs),e=hpLost(bt.eRegs);
        const r=B.stepPhase(bt,id,B.volleyTarget(bt));
        if (!r.ok) throw Error('Order rejected');
        tally.forecasts++;
        if (!pr || pr.player.hp!==hpLost(bt.pRegs)-p || pr.enemy.hp!==hpLost(bt.eRegs)-e ||
            JSON.stringify(pr.outcome)!==JSON.stringify(r.outcome || null)) tally.mismatches++;
      }
      results.push(bt.outcome);
    }
    tally.fights++;
    if (new Set(results.map(r=>r.win)).size>1) tally.wingMatters++;
    if (!results[0].win && results.some(r=>r.win)) tally.winFromLoss++;
    if (results[0].win && results.some(r=>!r.win)) tally.lossFromWin++;
  }
  console.log(JSON.stringify(tally));
  if (tally.mismatches || !tally.wingMatters) process.exitCode=1;
  return;
}

// Эксперимент вне порогов CI. На каждом seed меняется одно решение.
// Каждая пара использует ту же последовательность выполнений. Проигрыш или
// незавершённая за 365 дней карта получает Infinity при расчёте медианы.
if (process.argv.includes('--compare')) {
  const seeds = Array.from({length:31}, (_, i) => 101 + i);
  const median = xs => xs.slice().sort((a,b) => a-b)[Math.floor(xs.length / 2)];
  const compare = (base, alt, field) => {
    const score = {better:0, same:0, worse:0};
    alt.forEach((v,i) => {
      const x=v[field], y=base[i][field];
      score[x<y ? 'better' : x===y ? 'same' : 'worse']++;
    });
    return score;
  };
  const profiles = [
    {p:0.7, name:'base70'}, {p:0.7, name:'noTactics', tactics:false},
    {p:0.7, name:'allDeals', bargains:true}, {p:0.7, name:'incomeFirst', policy:'income'},
    {p:0.7, name:'defend70', defend:true}, {p:0.4, name:'base40'},
    {p:0.4, name:'defend40', defend:true}
  ];
  const base = {};
  for (const profile of profiles) {
    OPTS.defend = !!profile.defend;
    OPTS.tactics = profile.tactics !== false;
    const runs = seeds.map(seed => {
      const r = run(profile.p, seed, {policy:profile.policy, bargains:profile.bargains, milestones:true});
      return {seed, week:r.doneWeek ?? Infinity, lost:r.lostNodes, mine:r.firstMine ?? Infinity, fort:r.firstFort ?? Infinity};
    });
    const ref = base[profile.p] || (base[profile.p]=runs);
    const summary = {variant:profile.name, n:runs.length, finished:runs.filter(r=>Number.isFinite(r.week)).length,
      medianWeek:median(runs.map(r=>r.week)), medianLost:median(runs.map(r=>r.lost)),
      medianFirstMineDay:median(runs.map(r=>r.mine)), medianFirstFortDay:median(runs.map(r=>r.fort)),
      firstWeekFort:runs.filter(r=>r.fort<=7).length, time:compare(ref,runs,'week'), losses:compare(ref,runs,'lost')};
    console.log(JSON.stringify(process.argv.includes('--raw') ? {summary,runs} : summary, (_,v)=>v===Infinity ? null : v));
  }
  return;
}

let failed = 0;
function gate(id, ok, msg) { console.log((ok ? 'OK   ' : 'FAIL ') + id + ' ' + msg); if (!ok) failed++; }

console.log('профиль/сид: победа (нед.) | макс. действий/день | дальность героев от домов | потеряно городов/узлов | города | узлы фракций | ОД по сферам | байт | сила армий');
const res = {};
PROFILES.forEach((p) => {
  res[p] = SEEDS.map((seed) => run(p, seed));
  res[p].forEach((r, i) => console.log(' ' + Math.round(p * 100) + '%/' + SEEDS[i] + ': ' + (r.doneWeek === null ? ' —' : String(r.doneWeek).padStart(2)) + ' | ' + String(r.maxActions).padStart(2) + ' | ' + r.maxFar.join('/') + ' | ' + r.falls + '/' + r.takes + ' | ' + r.towns + ' | ' + r.facNodes.join('/') + ' | ' + r.apGained.join('/') + ' | ' + r.bytes + ' | ' + r.armyPower));
});

// C4: без дел — ничего
const dead = run(0.7, 11, { noDeeds: true });
gate('C4', dead.apGained.every((v) => v === 0) && dead.maxFar.every((v) => v === 0) && !dead.state.done && dead.state.heroes.every((h, i) => h.node === D.TOWNS[i]), 'без дел ОД = 0, герои в городах, победы нет');
// C7: детерминизм
const a1 = run(0.7, 11), a2 = run(0.7, 11);
gate('C7', a1.hash === a2.hash, 'тот же сид → тот же хеш (' + a1.hash + ')');
// C6: размер
const maxBytes = Math.max(...PROFILES.flatMap((p) => res[p].map((r) => r.bytes)));
gate('C6', maxBytes <= 4096, 'сейв ≤ 4096 байт (макс. ' + maxBytes + ')');
// C5: действия
const maxAct = Math.max(...PROFILES.flatMap((p) => res[p].map((r) => r.maxActions)));
gate('C5', maxAct <= 15, 'действий в день ≤ 15 (макс. ' + maxAct + ')');
// C9: сфера не качается чужими делами
const noSpirit = run(0.7, 11, { skipSphere: 'spirit' });
console.log(' без дел Духа (70 %): победа на неделе ' + (noSpirit.doneWeek === null ? '—' : noSpirit.doneWeek) + ', сила армий ' + noSpirit.armyPower + ' (с Духом ' + a1.armyPower + ')');
gate('C9', noSpirit.apGained[2] === 0 && noSpirit.maxFar[2] === 0 && noSpirit.state.heroes[2].node === D.TOWNS[2] && noSpirit.apGained[0] > 0, 'без дел Духа герой Духа стоит в городе, остальные играют (ОД ' + noSpirit.apGained.join('/') + ')');
const medOf = (v) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
// C1/C2/C3/C8 (3.8 Хардкор: 70% автобой-бот 11–18 нед., 40% ≤ 30 нед., 10% никогда не выигрывает!)
const wk = (p) => res[p].map((r) => r.doneWeek);
gate('C1', wk(0.7).every((w) => w !== null && w >= 11 && w <= 18), 'дисциплина 70 % (хардкор 3.8): все 5 логов падают за 11–18 недель (' + wk(0.7).join(', ') + ')');
gate('C2', wk(0.4).every((w) => w !== null && w <= 30) && res[0.4].every((r) => M.playerShare(r.state) >= 0.2), 'дисциплина 40 % (хардкор 3.8): карта проходима ≤ 30 недель и игрок держит ≥ 20 % карты (' + wk(0.4).join(', ') + '; доля ' + res[0.4].map((r) => Math.round(M.playerShare(r.state) * 100) + '%').join(', ') + ')');
const med = (p) => medOf(res[p].map((r) => r.doneWeek === null ? Infinity : r.doneWeek));
gate('C8', med(0.9) < med(0.7) && med(0.7) < med(0.4) && med(0.4) <= med(0.1), 'дисциплина окупается: медианы недель победы 90/70/40/10 % = ' + [0.9, 0.7, 0.4, 0.1].map(med).join(' < '));
const low = res[0.1], mid = res[0.4];
gate('C3', low.every((r) => r.towns >= 1 && r.armyPower > 0 && r.maxFar.some((v) => v >= 2)) && mid.every((r) => r.towns >= 3), 'дисциплина 10 %: ≥ 1 города, армии живы, герои выходят за город (города ' + low.map((r) => r.towns).join(', ') + '); 40 %: ≥ 3 городов (' + mid.map((r) => r.towns).join(', ') + ')');
// C10: фракция сферы, которую запустили, занимает больше всех
OPTS.helpLast = false; // C10 меряет отклик самой фракции, а не умение бота её сломать помощью соседа
const gloom = run(0.9, 11, { skipSphere: 'spirit' });
OPTS.helpLast = true;
const others = Math.max(gloom.facNodes[0], gloom.facNodes[1], gloom.facNodes[3]);
gate('C10', gloom.facNodes[2] >= others + 2 && gloom.facNodes[2] >= 4, 'без дел Духа Уныние сильнее остальных: узлы фракций ' + gloom.facNodes.join('/'));

// C11: тактики помогают, а не ломают баланс: с тактиками победа не позже, чем без них, и не раньше чем на 4 недели (медиана 70 %)
OPTS.tactics = false;
const noTac = medOf(SEEDS.map((seed) => { const r = run(0.7, seed); return r.doneWeek === null ? Infinity : r.doneWeek; }));
OPTS.tactics = true;
const withTac = med(0.7);
gate('C11', withTac <= noTac && noTac - withTac <= 4, 'тактики: медиана победы при 70 % — с тактиками ' + withTac + ' нед., без ' + noTac + ' нед. (выигрыш 0…4)');

// C12: наследие 2.0 помогает, но не заменяет дела: при максимальном наследии победа при 70 % не раньше 5-й недели и не позже, чем без наследия
const MAX_LEGACY = { captured: 20, seasonNum: 99, throne: 5, ascension: 9, bosses: 11, units: { t7: 999 }, stats: { str: { value: 99 }, end: { value: 99 }, agi: { value: 99 }, int: { value: 99 }, wil: { value: 99 }, cha: { value: 99 } } };
const legWeeks = medOf(SEEDS.map((seed) => { const r = run(0.7, seed, { legacy: MAX_LEGACY }); return r.doneWeek === null ? Infinity : r.doneWeek; }));
gate('C12', legWeeks >= 5 && legWeeks <= med(0.7), 'наследие: медиана победы при 70 % — с максимальным наследием ' + legWeeks + ' нед., без ' + med(0.7) + ' нед. (≥ 5 и не позже)');

// C13: каждая следующая карта сложнее, но проходима: при 70 % медиана победы не убывает с ростом сложности, а после 3 пройденных карт укладывается в 26 недель
const cycMed = (c) => medOf(SEEDS.map((seed) => { const r = run(0.7, seed, { cyc: c, mp: c + 1 }); return r.doneWeek === null ? Infinity : r.doneWeek; }));
const c0 = cycMed(0), c1 = cycMed(1), c3 = cycMed(3);
gate('C13', c0 <= c1 && c1 <= c3 && c3 <= 26, 'сложность карт: медиана победы при 70 % — карта 1: ' + c0 + ', 2: ' + c1 + ', 4: ' + c3 + ' нед. (монотонно, ≤ 26)');

// C14: единая казна — золото из дел и квестов ≤ 10 в день на каждом дне каждого прогона (при том, что бот просит больше), без дел — 0
const allRuns = PROFILES.flatMap((p) => res[p]);
const goldMaxDay = Math.max(...allRuns.map((r) => r.deedGoldMaxDay)), askedMaxDay = Math.max(...allRuns.map((r) => r.deedGoldAskedMaxDay));
gate('C14', goldMaxDay <= D.C.DEED_GOLD_CAP_DAY && askedMaxDay > D.C.DEED_GOLD_CAP_DAY && allRuns.every((r) => r.deedGold <= r.deedGoldAsked) && dead.deedGold === 0 && dead.deedGoldAsked === 0,
  'золото из дел ≤ ' + D.C.DEED_GOLD_CAP_DAY + ' в день: максимум за день ' + goldMaxDay + ' при запросе до ' + askedMaxDay + ' (' + allRuns.length + ' прогонов × ' + DAYS + ' дн.); без дел — ' + dead.deedGold);

// C15: план честен — 100 % действий фракций во всех прогонах объявлены заранее
const planRuns = allRuns.concat([dead, noSpirit, gloom]);
const acts = planRuns.reduce((x, r) => x + r.facActs, 0), decl = planRuns.reduce((x, r) => x + r.facDeclared, 0);
gate('C15', acts > 0 && decl === acts, 'план честен: объявлено заранее ' + decl + ' из ' + acts + ' действий фракций (' + planRuns.length + ' прогонов; из них «план сорван» ' + planRuns.reduce((x, r) => x + r.broken, 0) + ')');

// C16: ответ окупается — при 40 % бот, защищающий цель плана, теряет узлов по медиане меньше, чем бот без защиты
const lostNo = res[0.4].map((r) => r.lostNodes);
OPTS.defend = true;
const defRuns = SEEDS.map((seed) => run(0.4, seed)), lostDef = defRuns.map((r) => r.lostNodes);
const def70 = SEEDS.map((seed) => run(0.7, seed));
OPTS.defend = false;
gate('C16', medOf(lostDef) < medOf(lostNo), 'ответ окупается: при 40 % потеряно узлов (медиана) с защитой ' + medOf(lostDef) + ' (' + lostDef.join('/') + '), без защиты ' + medOf(lostNo) + ' (' + lostNo.join('/') + ')');
console.log(' бот с защитой: 40 % — победа ' + defRuns.map((r) => r.doneWeek === null ? '—' : r.doneWeek).join('/') + ' нед., макс. действий ' + Math.max(...defRuns.map((r) => r.maxActions)) + '; 70 % — победа ' + def70.map((r) => r.doneWeek === null ? '—' : r.doneWeek).join('/') + ' нед., макс. действий ' + Math.max(...def70.map((r) => r.maxActions)));

// C18: приказы дня и события узлов (3.5 Э4) — без дел тот же хеш, что без них; при 70 % ускоряют победу по медиане ≤ 2 недель
OPTS.orders = false; OPTS.events = false;
const deadNoOE = run(0.7, 11, { noDeeds: true });
const noOE70 = SEEDS.map((seed) => run(0.7, seed).doneWeek === null ? Infinity : run(0.7, seed).doneWeek);
OPTS.orders = true; OPTS.events = true;
const medNoOE = medOf(noOE70), medWithOE = medOf(res[0.7].map((r) => r.doneWeek === null ? Infinity : r.doneWeek));
gate('C18', dead.hash === deadNoOE.hash && medWithOE <= medNoOE && medNoOE - medWithOE <= 2,
  'приказы и события: без дел хеш совпал (' + dead.hash + '); при 70 % медиана с ними ' + medWithOE + ' нед., без ' + medNoOE + ' нед. (ускорение 0…2)');

// C19: две политики стройки (3.5 Э6 + 3.8 Хардкор) — «сначала доход» и «сначала армия» обе в окне C1 (11–18), разница медиан ≤ 2 нед.
const inc70 = SEEDS.map((seed) => run(0.7, seed, { policy: 'income' }));
const incW = inc70.map((r) => r.doneWeek), armW = res[0.7].map((r) => r.doneWeek);
const medInc = medOf(incW.map((w) => w === null ? Infinity : w)), medArm = medOf(armW.map((w) => w === null ? Infinity : w));
gate('C19', incW.every((w) => w !== null && w >= 11 && w <= 18) && armW.every((w) => w !== null && w >= 11 && w <= 18) && Math.abs(medInc - medArm) <= 2,
  'обе политики в окне C1 (11–18): армия ' + armW.join('/') + ' (мед. ' + medArm + '), доход ' + incW.join('/') + ' (мед. ' + medInc + '), разница ≤ 2');

// C20: дерево даёт выбор (3.5 Э6) — при 70 % к дню победы полностью отстроено ≤ 1 города
const maxFull = Math.max(...res[0.7].map((r) => r.fullTownsAtWin), ...inc70.map((r) => r.fullTownsAtWin));
gate('C20', maxFull <= 1, 'дерево даёт выбор: при 70 % к дню победы полностью отстроено ≤ 1 города (макс. ' + maxFull + ')');

// C21 (Ф7): цепочка Карт 1 → 2 → 4 через newMap + carryLegacy и Сезонные Пакты (0 ОД без дел, проходимость ≤ 26, Карта 2 ≥ 5 нед.)
const chainM2 = [], chainM4 = [];
SEEDS.forEach((seed, idx) => {
  const m1 = res[0.7][idx].state;
  const m2 = run(0.7, seed + 100, { startState: M.newMap(m1) });
  const m3 = run(0.7, seed + 200, { startState: M.newMap(m2.state) });
  const m4 = run(0.7, seed + 300, { startState: M.newMap(m3.state) });
  chainM2.push(m2.doneWeek === null ? Infinity : m2.doneWeek);
  chainM4.push(m4.doneWeek === null ? Infinity : m4.doneWeek);
});
const pactRes = D.PACT_KEYS.map((pid) => {
  const m2p = run(0.7, 11, { cyc: 1, mp: 2, pact: pid });
  const deadP = run(0.7, 11, { cyc: 1, mp: 2, pact: pid, noDeeds: true });
  return { id: pid, w: m2p.doneWeek, bytes: m2p.bytes, ap0: deadP.apGained.every((v) => v === 0) && !deadP.state.done };
});
gate('C21', medOf(chainM2) >= 5 && medOf(chainM2) <= 26 && medOf(chainM4) <= 26 && pactRes.every((x) => x.w !== null && x.w <= 26 && x.bytes <= 4096 && x.ap0),
  'цепочка Карт 1→2→4 (carryLegacy): Карта 2 мед. ' + medOf(chainM2) + ' нед., Карта 4 мед. ' + medOf(chainM4) + ' нед.; пакты: ' + pactRes.map((x) => x.id + '=' + x.w + 'н').join(', '));

// C22 (3.6 Т1): фазовый бой Total War детерминирован, вознаграждает тактику на пограничных боях и тратит ровно столько же ОД
const twS1 = M.newState('2026-10-05');
twS1.heroes[0].node = 5; twS1.ap[0] = 3; twS1.heroes[0].army = { t1: 14, t2: 8, t3: 5, t4: 2, t5: 1 };
const twOff = M.offerTactics(twS1, 0, ['A', 'B', 'C']);
const twA = B.createBattle(twS1, 0, 7, twOff[0], twOff), twB = B.createBattle(twS1, 0, 7, twOff[0], twOff);
B.startBattle(twA); B.startBattle(twB);
['outflank', 'anvil', 'allout'].forEach((o) => { if (twA.phase <= 3) B.stepPhase(twA, o, 0); if (twB.phase <= 3) B.stepPhase(twB, o, 0); });
const twSame = JSON.stringify(twA.outcome) === JSON.stringify(twB.outcome);
const twCommit = M.engageManual(twS1, 0, 7, twOff[0], twA.outcome);
gate('C22', twSame && twCommit.ok && twCommit.win && twS1.ap[0] === 2 && twA.outcome.attritionPct <= 0.42,
  'Total War фазовый бой: детерминизм OK, победа (потери ' + Math.round(twA.outcome.attritionPct * 100) + '%), ОД списано ровно 1');

// C23 (3.6 Т3–Т4): при 0 дел стойки/указы/дипломатия не создают ОД и не двигают героев (инвариант C4)
const twDead = M.newState('2026-10-05');
twDead.res.g = 200; twDead.res['in'] = 10;
M.setHeroStance(twDead, 0, 'camp');
M.diploSabotage(twDead, 0);
M.diploProvoke(twDead, 1);
for (let dd = 1; dd <= 7; dd++) {
  const dk = dayKey(dd);
  M.dayEnd(twDead, dk, { silent: [0, 0, 0, 0], honest: [0, 0, 0, 0], overdue: [0, 0, 0, 0] });
}
gate('C23', twDead.ap.every((v) => v === 0) && twDead.heroes.every((h, i) => h.node === D.TOWNS[i]),
  'Total War 0 дел: стойки и дипломатия за 7 дн. дают строго 0 ОД, герои в городах');

// C24 (3.6 Т3–Т4): сейв с активными стойками, осадками, указами и дипломатией ≤ 4096 Б (C6)
const twFull = M.newState('2026-10-05');
twFull.heroes[0].node = 5; twFull.ap[0] = 2; twFull.res.g = 200; twFull.res['in'] = 10;
twFull.own = twFull.own.slice(0, 2) + '1' + twFull.own.slice(3);
M.setHeroStance(twFull, 0, 'raid'); M.setHeroStance(twFull, 1, 'camp');
M.startSiege(twFull, 0, 7); M.setEdict(twFull, 0, 'guard'); M.diploSabotage(twFull, 0); M.diploProvoke(twFull, 1);
const twBytes = saveBytes(twFull);
gate('C24', twBytes <= 4096, 'сейв с активными Total War полями (st/bs/ed/dp) ≤ 4096 Б (' + twBytes + ' Б)');

// C25 (3.6 Т6): Арсенал войск за 💰 — строго 0 ОД, реально усиливает армию и снижает потери, сейв ≤ 4096 Б
const twUpg = M.newState('2026-10-05');
twUpg.res.g = 2000;
const pU0 = M.armyPower(twUpg, 0), bpU0 = M.battleParams(twUpg, 0, 2, null);
M.buyUpgrade(twUpg, 'wpn'); M.buyUpgrade(twUpg, 'arm'); M.buyUpgrade(twUpg, 'rng'); M.buyUpgrade(twUpg, 'bnr');
const pU1 = M.armyPower(twUpg, 0), bpU1 = M.battleParams(twUpg, 0, 2, null);
const twUpgBytes = saveBytes(twUpg);
gate('C25', twUpg.ap.every((v) => v === 0) && pU1 > pU0 && bpU1.attrMult < bpU0.attrMult && twUpgBytes <= 4096,
  'Арсенал войск (wpn/arm/rng/bnr): 0 ОД, сила ' + pU0 + '→' + pU1 + ', потери ×' + bpU1.attrMult.toFixed(2) + ', сейв ' + twUpgBytes + ' Б');

// C26 (3.6 Т7): Ветераны и опыт войск (★/★★/★★★) + Муштра — строго 0 ОД, честный прирост силы и сейв ≤ 4096 Б
const twVet = M.newState('2026-10-05');
twVet.res.g = 400;
const pV0 = M.armyPower(twVet, 0);
M.drillArmy(twVet, 0); M.dayEnd(twVet, '2026-10-06'); M.drillArmy(twVet, 0); // 4 XP → ★
const pV1 = M.armyPower(twVet, 0), vet1 = M.unitVet(twVet, 0, 't1');
const twVetBytes = saveBytes(twVet);
gate('C26', twVet.ap.every((v) => v === 0) && vet1.rank === 1 && pV1 > pV0 && twVetBytes <= 4096,
  'Ветераны войск (★): 0 ОД, сила ' + pV0 + '→' + pV1 + ' (' + vet1.name + ' ' + vet1.stars + '), сейв ' + twVetBytes + ' Б');

// C27 (3.7 Т8+Т14): Подкрепления, способности полководцев, знамёна трофеев и Боевой настрой дня — детерминизм и 0 лишних ОД
const twG1 = M.newState('2026-10-05');
M.applyDeed(twG1, { kind: 'habit', sphere: 'body', rank: 'B' });
const apAfterDeed = twG1.ap[0];
twG1.heroes[0].node = 5; twG1.heroes[0].army = { t1: 12, t2: 6, t3: 4 };
twG1.heroes[1].node = 6; twG1.heroes[1].army = { t1: 12, t4: 3 };
const btG1 = B.createBattle(twG1, 0, 7, null, [], { bossCount: 4 });
const btG2 = B.createBattle(twG1, 0, 7, null, [], { bossCount: 4 });
B.assignBanner(btG1, 'p0', 'fury'); B.assignBanner(btG2, 'p0', 'fury');
B.startBattle(btG1); B.startBattle(btG2);
B.useAbility(btG1); B.useAbility(btG2);
['charge', 'breakthrough', 'allout'].forEach((o) => { if (btG1.phase <= 3) B.stepPhase(btG1, o); if (btG2.phase <= 3) B.stepPhase(btG2, o); });
gate('C27', JSON.stringify(btG1.outcome) === JSON.stringify(btG2.outcome) && btG1.motivated && btG1.bannersUnlocked.length === 3 && btG1.abilityUsed && twG1.ap[0] === apAfterDeed,
  'Grand Campaign Т8+Т14 (подкрепления/способность/знамёна/настрой): детерминизм OK, 0 лишних ОД');

// C28 (3.7 Т9+Т10): Перехват авангарда (1 ОД, −2 тени, +35 💰, срыв плана) + Командирские черты (0 ОД)
const twDef = M.newState('2026-10-05');
twDef.fac[0].sh = [0, 0, 0, 0, 0, 1, 2];
const defPl = M.planForecast(twDef, 0);
twDef.heroes[0].node = defPl.node; twDef.heroes[0].army = { t1: 30, t3: 6 }; twDef.ap[0] = 2;
const defR = M.engageDefense(twDef, 0, 0, null);
gate('C28', defR.ok && defR.win && twDef.ap[0] === 1 && defR.removed === 2 && M.hasTrait(twDef, 0, 'guardian') && twDef.fac[0].pl[0] === M.PLAN.HOLD,
  'Перехват Т9 + Черта Т10: списан 1 ОД, −' + defR.removed + ' теней, +' + defR.gold + ' 💰, черта «Страж рубежа»');

// C29 (3.7 Т11+Т12): Осадные проекты (sap/tower), разведка (10 💰, 0 ОД) и 4 сезона года
const twSeas = M.newState('2026-10-05');
twSeas.res.g = 200; twSeas.heroes[0].node = 5; twSeas.ap[0] = 2;
const scOk = M.scoutNode(twSeas, 7).ok && M.isScouted(twSeas, 7);
const sgOk = M.startSiege(twSeas, 0, 7, 'sap').ok && M.siegeAt(twSeas, 7).eq === 'sap';
const sSum = M.hireGold(twSeas, 't3', 2, 0);
twSeas.wk = 3; const sAut = M.hireGold(twSeas, 't3', 2, 0);
twSeas.wk = 6; const sWinCost = M.nodeCost(twSeas, 5);
twSeas.wk = 9; const sSprId = M.currentSeason(twSeas).id;
gate('C29', scOk && sgOk && sAut < sSum && sWinCost === 1 && sSprId === 'spring',
  'Т11+Т12 (разведка/подкоп/сезоны): Осень найм ' + sSum + '→' + sAut + ' 💰, Зима топь=' + sWinCost + ' ОД, Весна OK');

// C30 (3.7 Т13+C4+C6): Торговые пути, полевые наёмники и полный сейв 3.7 ≤ 4096 Б при строго 0 ОД без дел
const twEco = M.newState('2026-10-05');
twEco.res.g = 500;
const trPath = M.shortestPath(D.TOWNS[0], D.TOWNS[1]).path;
[D.TOWNS[0]].concat(trPath).forEach((nid) => { twEco.own = twEco.own.slice(0, nid) + '1' + twEco.own.slice(nid + 1); });
const trdOk = M.openTradeRoute(twEco, '0-1').ok;
M.weekEnd(twEco); // спавн полевых наёмников
const mcNode = twEco.mc ? twEco.mc.n : -1;
if (mcNode >= 0) { twEco.heroes[0].node = mcNode; M.hireMerc(twEco, 0); }
M.awardTrait(twEco, 0, 'unbroken'); M.awardTrait(twEco, 0, 'frugal'); M.scoutNode(twEco, 7);
const twEcoBytes = saveBytes(twEco);
gate('C30', trdOk && mcNode >= 0 && twEco.ap.every((v) => v === 0) && twEcoBytes <= 4096,
  'Т13 Торговля + Наёмники + сейв 3.7: 0 ОД без дел, размер сейва ' + twEcoBytes + ' Б (≤ 4096)');

// C31 (3.8 Хардкор): умный ИИ врага (фазовые приказы) и способность командира Оплота в Фазе 2 (детерминированно)
const hcB = M.newState('2026-10-05');
hcB.heroes[0].node = 5; hcB.heroes[0].army = { t1: 18, t2: 8, t3: 5, t4: 3 };
const btH1 = B.createBattle(hcB, 0, 7, null, []), btH2 = B.createBattle(hcB, 0, 7, null, []);
B.startBattle(btH1); B.startBattle(btH2);
B.stepPhase(btH1, 'shieldwall'); B.stepPhase(btH2, 'shieldwall');
const eOrd1 = btH1.lastEnemyOrder && btH1.lastEnemyOrder.id;
const eOrd1b = btH2.lastEnemyOrder && btH2.lastEnemyOrder.id;
if (btH1.phase === 2) { B.stepPhase(btH1, 'hold'); B.stepPhase(btH2, 'hold'); }
gate('C31', !!eOrd1 && eOrd1 === eOrd1b && btH1.lastEnemyOrder.id === btH2.lastEnemyOrder.id && btH1.bossAbilityUsed === true,
  'Хардкор ИИ боя: фазовые приказы врага (' + eOrd1 + '→' + btH1.lastEnemyOrder.id + ') + способность Оплота «' + (btH1.bossAbility && btH1.bossAbility.name) + '» детерминированы');

// C32 (3.8 Хардкор): реальная смертность одиночных элит t5–t7 при поражении/тяжёлых потерях (без «бессмертного 1 юнита»)
const hcM = M.newState('2026-10-05');
hcM.heroes[0].node = 5; hcM.ap[0] = 2; hcM.heroes[0].army = { t1: 4, t5: 1 };
const mRes = M.engage(hcM, 0, 7, null);
gate('C32', mRes.ok && !mRes.win && hcM.heroes[0].army.t5 === 0 && hcM.heroes[0].army.t1 >= 1,
  'Реальная смертность 3.8: одиночный Всадник Пепла пал при разгроме (t5: 1→0), анти-софтлок t1≥1 сохранён');

// C33 (3.8 Хардкор): содержание армии (Upkeep) — стартовая армия 0 💰/д, элита платит жалование, банкротство → долг и дезертирство (0 ОД)
const hcU = M.newState('2026-10-05');
const upk0 = M.armyUpkeep(hcU);
hcU.heroes[0].army = { t1: 8, t5: 4, t6: 2 }; // 4*2.5 + 2*6 = 22 💰/д
const upk1 = M.armyUpkeep(hcU);
hcU.res.g = 0;
hcU.own = '0'.repeat(33); // 0 доходов, чтобы гарантированно проверить долг и дезертирство
M.dayEnd(hcU, '2026-10-06');
const deb1 = hcU.deb || 0;
M.dayEnd(hcU, '2026-10-07');
const deserted = hcU.heroes[0].army.t6 === 1;
gate('C33', upk0 === 0 && upk1 === 22 && deb1 === 1 && hcU.deb === 2 && deserted && hcU.ap.every((v) => v === 0),
  'Жалование армии (Upkeep): старт 0 💰/д, элита ' + upk1 + ' 💰/д, банкротство → долг 2 дн. и дезертирство t6 (0 ОД)');

// C34 (3.8 Хардкор): на 10% дисциплины 0/5 халявных побед, и полный хардкор-сейв ≤ 4096 Б
const lowWins = res[0.1].filter((r) => r.doneWeek !== null).length;
gate('C34', lowWins === 0 && saveBytes(hcU) <= 4096,
  'Хардкор-порог 10% дисциплины: ' + lowWins + '/5 побед (халявы нет), сейв с долгом ' + saveBytes(hcU) + ' Б (≤ 4096)');

// C35 (3.9): Тактический Резерв + Манёвр Фазы 2 — детерминизм, резерв цел в Фазе 1 и выходит в Фазе 2 (+15% урона)
const t39r = M.newState('2026-10-05');
t39r.heroes[0].node = 5; t39r.heroes[0].army = { t1: 14, t2: 6, t3: 4, t4: 2 };
const bRes = B.createBattle(t39r, 0, 7, null, []);
const rPick = bRes.pRegs[0].id;
const rSetOk = B.setReserve(bRes, rPick) && bRes.reserve && bRes.reserve.id === rPick;
B.startBattle(bRes); B.stepPhase(bRes, 'shieldwall');
const rDepOk = bRes.phase === 2 ? B.deployReserve(bRes, 0).ok && bRes.reserveDeployed === true : true;
gate('C35', rSetOk && rDepOk && t39r.ap.every((v) => v === 0),
  '3.9 Тактический Резерв: скрыт в Фазе 1, вывод в Фазе 2 (' + (bRes.reserveDeployed ? 'выведен' : 'победа в Ф1') + '), 0 ОД');

// C36 (3.9): Линии снабжения и Обоз — 3→0 без дорог, голод снижает силу, Лагерь+15 💰 пополняет (0 ОД)
const t39s = M.newState('2026-10-05');
t39s.heroes[0].node = 5; t39s.res.g = 40;
M.dayEnd(t39s, '2026-10-06'); M.dayEnd(t39s, '2026-10-07'); M.dayEnd(t39s, '2026-10-08');
const starved = M.heroSupply(t39s, 0) === 0;
M.setHeroStance(t39s, 0, 'camp');
const resup = M.resupplyHero(t39s, 0);
gate('C36', starved && resup.ok && M.heroSupply(t39s, 0) === 3 && t39s.ap.every((v) => v === 0),
  '3.9 Линии снабжения: в отрыве 3→0 (голод), экстренный обоз 15 💰 → 3/3 (строго 0 ОД)');

// C37 (3.9): Гарнизон города (−50% жалования, +60% стен) и интерактивная «Оборона стен» (1 ОД)
const t39g = M.newState('2026-10-05');
t39g.heroes[0].army = { t1: 8, t5: 2 };
const uBefore = M.armyUpkeep(t39g);
const gMoved = M.transferGarrison(t39g, 0, 0, 'toTown', 't5', 2).ok;
const uAfter = M.armyUpkeep(t39g);
t39g.fac[0].pl = [M.PLAN.ATK, 0]; t39g.fac[0].sh = [0, 0, 0, 0, 0, 1, 2]; t39g.ap[0] = 2;
const btW = B.createBattle(t39g, 0, 0, null, [], { mode: 'defense', defenseFac: 0 });
B.startBattle(btW); while (btW.phase >= 1 && btW.phase <= 3) B.stepPhase(btW, B.ORDERS[btW.phase][0].id);
const wRes = M.engageDefense(t39g, 0, 0, btW.outcome);
gate('C37', gMoved && uAfter < uBefore && btW.playerWalls === true && wRes.ok && wRes.wallDefense === true && t39g.ap[0] === 1,
  '3.9 Гарнизон + Оборона стен: жалование ' + uBefore + '→' + uAfter + ' 💰/д, стены игрока OK, списан 1 ОД');

// C38 (3.9): Полевые припасы (крафт 0 ОД, Контрразведка срывает способность Оплота) + полный сейв 3.9 ≤ 4096 Б
const t39w = M.newState('2026-10-05');
t39w.res.g = 120; t39w.res.kn = 8; t39w.res.wl = 8; t39w.heroes[0].army = { t1: 12, t2: 6, t3: 4, t4: 1 };
const cr1 = M.craftSupply(t39w, 0, 'counter').ok && M.craftSupply(t39w, 0, 'aegis').ok;
t39w.heroes[0].node = 5; t39w.ap[0] = 2;
const btC = B.createBattle(t39w, 0, 7, null, []);
const pSupOk = B.pickSupply(btC, 'counter');
B.startBattle(btC); B.stepPhase(btC, 'shieldwall');
if (btC.phase === 2) B.stepPhase(btC, 'hold');
const nullified = btC.log.some((l) => l.indexOf('контрразведки сорвал') >= 0);
while (btC.phase >= 1 && btC.phase <= 3) B.stepPhase(btC, B.ORDERS[btC.phase][0].id);
M.engageManual(t39w, 0, 7, null, btC.outcome);
M.transferGarrison(t39g, 0, 0, 'toHero', 't5', 1); // оставим 1 в гарнизоне и проверим размер сейва 3.9
t39w.sup = [1, 2, 3, 3]; t39w.tg = [{ t5: 1 }, null, null, null];
const s39Bytes = saveBytes(t39w);
gate('C38', cr1 && pSupOk && nullified && M.heroSupplies(t39w, 0).length === 1 && s39Bytes <= 4096,
  '3.9 Полевые припасы: Контрразведка сорвала Оцепенение, расход 2→1, сейв 3.9 = ' + s39Bytes + ' Б (≤ 4096)');

// C39 (3.10): Ранения (лечение 2 делами и лекарем 40 💰) и ветки специализации полководцев (0 ОД)
const t40w = M.newState('2026-10-05');
t40w.heroes[0].node = 5; t40w.ap[0] = 2; t40w.heroes[0].army = { t1: 4 };
M.engage(t40w, 0, 7, null);
const gotWound = !!M.heroWound(t40w, 0);
M.applyDeed(t40w, { kind: 'habit', sphere: 'body', rank: 'C' });
M.applyDeed(t40w, { kind: 'habit', sphere: 'body', rank: 'C' });
const healedByDeeds = !M.heroWound(t40w, 0);
t40w.heroes[0].sk = 2;
const specOk = M.chooseSpec(t40w, 0, 'b').ok && M.heroSpec(t40w, 0) === 'b';
gate('C39', gotWound && healedByDeeds && specOk,
  '3.10 Ранения + Ветки: разгром → ранение → 2 дела исцелили; ветка «Маршал» выбрана (0 ОД)');

// C40 (3.10): Немезиды (уязвимость от серии 3+ дн.) и детерминированный Кризис середины кампании (нед. 6)
const t40n = M.newState('2026-10-05');
t40n.heroes[0].node = 5; t40n.ap[0] = 2; t40n.heroes[0].army = { t1: 4 };
M.engage(t40n, 0, 7, null);
const hasNem = !!M.nemesisAt(t40n, 7);
t40n.stk[0] = 3;
const nemExp = M.nemesisExposed(t40n, 7);
t40n.wk = 5; M.weekEnd(t40n);
const crsId = M.activeCrisis(t40n);
gate('C40', hasNem && nemExp && !!crsId,
  '3.10 Немезида + Кризис: Капитан на Оплоте (уязвим при серии 3 дн.), нед. 6 → Кризис «' + (crsId ? D.CRISES[crsId].name : '—') + '»');

// C41 (3.10): Присяга ветеранского полка к карточке (+10% силы, −50% жалования, срыв → штраф, 0 ОД)
const t40o = M.newState('2026-10-05');
t40o.heroes[0].army = { t1: 8, t5: 2 }; t40o.ux = [{ t5: 6 }, {}, {}, {}];
const p0 = M.armyPower(t40o, 0), u0 = M.armyUpkeep(t40o);
const swOk = M.swearRegimentOath(t40o, 0, 't5', 55, 'Спорт').ok;
const p1 = M.armyPower(t40o, 0), u1 = M.armyUpkeep(t40o);
M.onOathCardMiss(t40o, 55);
gate('C41', swOk && p1 > p0 && u1 < u0 && M.regimentOath(t40o).miss === 1 && t40o.ap.every((v) => v === 0),
  '3.10 Присяга полка: сила ' + p0 + '→' + p1 + ', жалование ' + u0 + '→' + u1 + ' 💰/д, срыв → miss=1 (0 ОД)');

// C42 (3.10): Помодоро-залп + Кровавый контракт + полный сейв 3.10 ≤ 4096 Б (строго 0 ОД)
const t40p = M.newState('2026-10-05');
const pm = M.applyPomodoro(t40p, 'body');
const gb = t40p.gar[7];
const brOk = M.usePomodoroBarrage(t40p, 7).ok && t40p.gar[7] < gb;
const kcOk = M.signBloodContract(t40p, 0).ok;
t40p.wn = [{ id: 'concuss', d: 2, need: 1 }, null, null, null];
t40p.sp = ['a', 'b', 'a', 'b']; t40p.sc2 = ['bane', null, null, null];
t40p.nem = { '7': { f: 0, mut: 'iron', lvl: 2, gold: 60 } };
t40p.crs = { id: 'black_winter', left: 2 }; t40p.crsd = 1;
t40p.po = { h: 0, tier: 't5', cid: 55, cname: 'Спорт', miss: 0 };
const s40Bytes = saveBytes(t40p);
gate('C42', pm.barrage && brOk && kcOk && t40p.ap.every((v) => v === 0) && s40Bytes <= 4096,
  '3.10 Помодоро-залп + Кровавый контракт + сейв 3.10 = ' + s40Bytes + ' Б (≤ 4096, 0 ОД)');

// C43 (3.12): Кузница Реликвий (payReforge 30💰+3⚒, 0 ОД) и 3 сета экипировки строго в потолках RELIC_CAPS
const t43 = M.newState('2026-10-05');
t43.res.g = 60; t43.res.st = 5;
const rfOk = M.payReforge(t43).ok && t43.res.g === 30 && t43.res.st === 2 && t43.ap.every((v) => v === 0);
const rbSet = M.calcRelicBonuses({
  weapon: { id: 'swordDiscipline', rank: 'A' }, shield: { id: 'shieldWill', rank: 'A' },
  chest: { id: 'chestVirtue', rank: 'A' }, head: { id: 'crownArchon', rank: 'S' },
  amulet: { id: 'amuletFocus', rank: 'S' }, cape: { id: 'capeShadows', rank: 'A' }, boots: { id: 'bootsWanderer', rank: 'B' }
});
const capsOk = rbSet.atk <= D.RELIC_CAPS.atk && rbSet.def <= D.RELIC_CAPS.def && rbSet.tactic <= D.RELIC_CAPS.tactic;
gate('C43', rfOk && rbSet.sets.length === 3 && rbSet.siegeBonus === 0.15 && rbSet.upkeepCut === 0.15 && rbSet.moraleBonus === 6 && capsOk,
  '3.12 Реликвии + Сеты: перековка 0 ОД, 3 сета активны (siege+15%, upkeep−15%, mor+6) в потолках RELIC_CAPS');

// C44 (3.12): Гранд-штурм Цитадели (node=32) — 2 союзных подкрепления (Ф2 и Ф3) + 3 боевые фазы Владыки
const t44 = M.newState('2026-10-05');
t44.heroes[0].node = 7; t44.heroes[0].army = { t1: 12, t5: 3 };
t44.heroes[1].node = 15; t44.heroes[1].army = { t1: 10, t5: 2 };
t44.heroes[2].node = 23; t44.heroes[2].army = { t1: 10, t4: 2 };
const rList = M.alliedReinforcements(t44, 0, D.LAIR);
const btCit = B.createBattle(t44, 0, D.LAIR, null, []);
B.startBattle(btCit);
B.stepPhase(btCit, 'shieldwall');
if (btCit.phase === 2) B.stepPhase(btCit, 'hold');
if (btCit.phase === 3) B.stepPhase(btCit, 'secure');
const hasCitPh = btCit.log.some((l) => l.indexOf('Стена Бездны') >= 0);
gate('C44', rList.length === 2 && btCit.isCitadel && !!btCit.reinforce && !!btCit.reinforce2 && hasCitPh,
  '3.12 Гранд-штурм Цитадели: 2 подкрепления (Ф2=' + (btCit.reinforce ? btCit.reinforce.name : '—') + ', Ф3=' + (btCit.reinforce2 ? btCit.reinforce2.name : '—') + ') + ауры Владыки');

// C45 (3.12): Уникальные Биомы Карт 2–4 (frost_march / shattered / iron_bastion), детерминизм и 0 ОД
const b1 = M.newState('2026-10-05'); b1.done = true;
const b2 = M.newMap(b1); b2.done = true;
const b3 = M.newMap(b2); b3.done = true;
const b4 = M.newMap(b3);
b2.wk = 4; // в frost_march wk 4 = Зима (обычно Осень)
const bioChainOk = !b1.bio && b2.bio === 'frost_march' && M.currentSeason(b2).id === 'winter' &&
  b3.bio === 'shattered' && Object.keys(b3.nem || {}).length === 2 &&
  b4.bio === 'iron_bastion' && b4.gar[7] > b1.gar[7];
gate('C45', bioChainOk && b2.ap.every((v) => v === 0) && b3.ap.every((v) => v === 0) && b4.ap.every((v) => v === 0),
  '3.12 Биомы Карт 2–4: Карта 1 без биома, К2=' + b2.bio + ', К3=' + b3.bio + ' (2 Немезиды), К4=' + b4.bio + ' (0 ОД)');

// C46 (3.12): Полный сейв 3.12 (с bio + nemk + все поля 3.10) ≤ 4096 Б
t40p.mp = 3; t40p.bio = 'shattered'; t40p.nemk = 4;
const s46Bytes = saveBytes(t40p);
gate('C46', s46Bytes <= 4096,
  '3.12 Полный сейв с биомом и счётчиком Немезид = ' + s46Bytes + ' Б (≤ 4096)');

// C47 (3.13): Зеркало Порока — учёт слабого дня недели → Засада Порока → Слом Проклятия (−2 тени, +35💰, +2 XP) + Домино (0 ОД)
const t47 = M.newState('2026-10-08'); // 2026-10-08 = четверг (wd=4)
M.dayEnd(t47, '2026-10-09', { silent: [2, 0, 0, 0] }); // четверг Тела получил 2 тени → завтра Домино Разума
const hasDom = !!(t47.dom && t47.dom.f === 1);
t47.day = '2026-10-14'; // среда, закрываем в четверг 2026-10-15 → срабатывает Засада в слабый день (Чт)!
M.dayEnd(t47, '2026-10-15', {});
const hasAmb = !!(t47.amb && t47.amb.f === 0 && t47.amb.wd === 4);
const gPreA = t47.res.g;
const deedA = M.applyDeed(t47, { kind: 'habit', sphere: 'body', rank: 'A' });
gate('C47', hasDom && hasAmb && deedA.mirrorBonus && deedA.mirrorBonus.kind === 'ambush' && t47.res.g === gPreA + 35 && !!(t47.mww & (1 << 4)),
  '3.13 Зеркало Порока: Домино + Засада слабого дня (Чт) → Слом Проклятия (+35💰, −2 тени, отвоёван Чт)');

// C48 (3.13): Живая Фокус-осада 25 мин — этапы 5/15/25 мин, прорыв узла (s.fsb, +15 духа в бою) и штраф бегства (строго 0 ОД)
const t48 = M.newState('2026-10-05');
const t0 = 1760000000000;
const gStart48 = t48.gar[7];
M.startFocusSiege(t48, 0, 7, { id: 101, name: 'Фокус' }, t0, 1500);
const m1 = M.tickFocusSiege(t48, t0 + 360 * 1000); // 6 мин → разведка
const m2 = M.tickFocusSiege(t48, t0 + 960 * 1000); // 16 мин → пролом
const m3 = M.tickFocusSiege(t48, t0 + 1501 * 1000); // 25 мин → прорыв!
const btFs = B.createBattle(t48, 0, 7, null, []);
M.startFocusSiege(t48, 0, 15, { id: 102, name: 'Срыв' }, t0, 1500);
const ab48 = M.abortFocusSiege(t48);
gate('C48', m1.milestone === 1 && m2.milestone === 2 && m3.done && t48.gar[7] < gStart48 && t48.fsb === 7 && btFs.focusBreach && ab48.ok && ab48.shadow === 0.5 && t48.ap.every((v) => v === 0),
  '3.13 Живая Фокус-осада: 5/15/25 мин → прорыв (' + gStart48 + '→' + t48.gar[7] + ', +15 духа), бегство → +0.5 тени (0 ОД)');

// C49 (3.13): Призрак Прошлого Себя — снимок прошлой кампании, гонка темпа на Карте 2 и 3-фланговая Дуэль Чести (0 ОД)
const t49a = M.newState('2026-10-05');
t49a.heroes[0].army = { t1: 20, t5: 3 }; t49a.done = true; M.weekEnd(t49a);
const t49b = M.newMap(t49a, undefined, 'Утренний бег');
const gp49 = M.ghostPace(t49b);
t49b.heroes[0].army = { t1: 80, t5: 8 };
const btGh = B.createBattle(t49b, 0, 0, null, [], { mode: 'ghost' });
B.startBattle(btGh);
while (btGh.phase >= 1 && btGh.phase <= 3) B.stepPhase(btGh, B.ORDERS[btGh.phase][0].id);
const resGh = M.resolveGhostDuel(t49b, 0, btGh.outcome);
gate('C49', !!t49b.gh && !!gp49 && btGh.mode === 'ghost' && resGh.ok && resGh.win && t49b.gh.beaten === 1 && t49b.ghw === 1 && t49b.ap.every((v) => v === 0),
  '3.13 Призрак Прошлого Себя: снимок К1 (сила ' + (t49b.gh ? t49b.gh.pow : 0) + ') → 3-фланговая Дуэль Чести выиграна (0 ОД)');

// C50 (3.13): Полный сейв 3.13 (с mw, amb, mww, fs, fsb, lw, gh, ghw + все поля 3.12) ≤ 4096 Б
t40p.mw = [[2, 0, 1, 0, 3, 0, 0], [0, 1, 0, 0, 0, 2, 0], [0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0]];
t40p.amb = { f: 0, wd: 4, brk: 0 }; t40p.mww = 16; t40p.fsb = 7;
t40p.fs = { n: 7, h: 0, cid: 101, cname: 'Утренний бег', end: 1760001500000, dur: 1500, brk: 1 };
t40p.lw = [0, 1, 1, 2, 3, 4]; t40p.gh = t49b.gh; t40p.ghw = 1;
const s50Bytes = saveBytes(t40p);
gate('C50', s50Bytes <= 4096,
  '3.13 Полный сейв со всеми 3 фишками (Зеркало + Фокус-осада + Призрак) = ' + s50Bytes + ' Б (≤ 4096)');

// C51 (3.15–3.17): злоупотребление Сделками — бот всегда принимает доступную Сделку и гасит заём → окна C1 и C8 держатся
const brgRes = {};
PROFILES.forEach((p) => { brgRes[p] = SEEDS.map((seed) => run(p, seed, { bargains: true })); });
const brgWk = (p) => brgRes[p].map((r) => r.doneWeek);
const brgMed = (p) => medOf(brgRes[p].map((r) => r.doneWeek === null ? Infinity : r.doneWeek));
const c51C1Ok = brgWk(0.7).every((w) => w !== null && w >= 11 && w <= 18);
const c51C8Ok = brgMed(0.9) < brgMed(0.7) && brgMed(0.7) < brgMed(0.4) && brgMed(0.4) <= brgMed(0.1);
gate('C51', c51C1Ok && c51C8Ok,
  '3.16 Сделки (бот берёт каждую и гасит заём): 70% = [' + brgWk(0.7).join(', ') + '] (окно 11–18), медианы 90/70/40/10 = ' + [0.9, 0.7, 0.4, 0.1].map(brgMed).join(' < '));

// C52 (3.15–3.16): Пограничный Пакт + Доктрина дают 0 ОД без закрытых дел
const c52 = run(0.7, 11, { noDeeds: true, borderPactAndDoc: true });
gate('C52', c52.apGained.every((v) => v === 0) && c52.maxFar.every((v) => v === 0) && !c52.state.done && c52.state.heroes.every((h, i) => h.node === D.TOWNS[i]),
  '3.16 Пограничный Пакт + Доктрина без дел: ОД = 0, герои в городах');

// C53 (3.15): Раскол доверия (≤ −2) и Ультиматум — все 4 героя применяют штрафы без крашей
const t53Base = M.newState('2026-10-05');
t53Base.heroes[0].node = 15; t53Base.heroes[0].army = { t1: 10, t5: 2 };
t53Base.heroes[1].node = 14; t53Base.heroes[1].army = { t1: 10 };
const t53Rift = M.newState('2026-10-05');
t53Rift.heroes[0].node = 15; t53Rift.heroes[0].army = { t1: 10, t5: 2 };
t53Rift.heroes[1].node = 14; t53Rift.heroes[1].army = { t1: 10 };
t53Rift.own = t53Rift.own.slice(0, D.MINES[2]) + '1' + t53Rift.own.slice(D.MINES[2] + 1);
M.adjustHeroTrust(t53Rift, { 0: -2, 1: -2, 2: -2, 3: -2 });
const ultObj53 = M.heroUltimatum(t53Rift);
const ultsOk = [0, 1, 2, 3].every((h) => M.heroTrustState(t53Rift, h) === 'rift') && !!ultObj53;
const reinfNoRift = M.alliedReinforcements(t53Base, 1, 15).some((r) => r.hero === 0);
const reinfRift = M.alliedReinforcements(t53Rift, 1, 15).some((r) => r.hero === 0);
const edictLock = M.setEdict(t53Rift, 2, 'guard');
const upBase = M.armyUpkeep(t53Base), upRift = M.armyUpkeep(t53Rift);
const btRift2 = B.createBattle(t53Rift, 2, 17, null, []);
const btBase2 = B.createBattle(t53Base, 2, 17, null, []);
const morBase2 = btBase2.pRegs[0] ? btBase2.pRegs[0].morale : 0;
const morRift2 = btRift2.pRegs[0] ? btRift2.pRegs[0].morale : 0;
const deedHealUlt = M.applyDeed(t53Rift, { kind: 'habit', sphere: D.SPHERES[ultObj53.h], rank: 'A' });
gate('C53', ultsOk && reinfNoRift && !reinfRift && edictLock && !edictLock.ok && edictLock.reason === 'rift' && upRift > upBase && morRift2 < morBase2 && !!(deedHealUlt && deedHealUlt.ultimatumDone),
  '3.15 Раскол (trust ≤ −2) + Ультиматум: штрафы 4 героев (подкрепление ' + reinfNoRift + '→' + reinfRift + ', указ=' + edictLock.reason + ', жалование ' + upBase + '→' + upRift + ', дух ' + morBase2 + '→' + morRift2 + '), дело снимает ультиматум');

// C54 (3.17): цепочка Карт 2→4 с Железным Обетом и Личностями Пороков (вкл. imfail сохраняет Призрака и не растит сложность)
const m54_1 = M.newState('2026-10-05');
m54_1.heroes[0].army = { t1: 40, t5: 6 }; m54_1.done = true; M.weekEnd(m54_1);
const m54_2 = M.newMap(m54_1, undefined, 'Бег');
const ivOk = M.enableIronVow(m54_2).ok && M.isIronVow(m54_2);
const persOk = [0, 1, 2, 3].every((f) => !!M.vicePersonality(m54_2, f));
const ghPowBefore = m54_2.gh ? m54_2.gh.pow : 0;
m54_2.heroes[0].node = 10; m54_2.heroes[0].army = { t1: 1 };
m54_2.own = '1' + M.facCode(0).repeat(m54_2.own.length - 1);
m54_2.sg = [2, 0, 0, 0];
m54_2.fac[0].sh[m54_2.fac[0].sh.length - 1] = 20;
m54_2.fac[0].pl = [0, 0];
m54_2.wk = 5; M.weekEnd(m54_2);
const imFailOk = m54_2.done === true && m54_2.imfail === 1;
const m54_retry = M.newMap(m54_2);
const retryOk = m54_retry.cyc === m54_2.cyc && (m54_retry.gh ? m54_retry.gh.pow : 0) === ghPowBefore;
const m54_w2 = M.newMap(m54_1); m54_w2.done = true;
const m54_3 = M.newMap(m54_w2); m54_3.done = true;
const m54_4 = M.newMap(m54_3);
gate('C54', ivOk && persOk && imFailOk && retryOk && m54_3.mp === 3 && m54_4.mp === 4 && [0, 1, 2, 3].every((f) => !!M.vicePersonality(m54_4, f)),
  '3.17 Карты 2→4 + Железный Обет + Личности: imfail сохранил Призрака (' + ghPowBefore + ') и cyc=' + m54_retry.cyc + ', К3/К4 ок');

// C55 (3.17): тяжёлый сейв 3.17 (brg, bp, nr, cap, bcv, im, dtr, dst, wf, trzn) ≤ 4096 Б + раундтрип sanitizeC3 байт-стабилен
const SG = require(ROOT + '/js/state-guards.js');
const h55 = JSON.parse(JSON.stringify(t40p));
h55.mp = 2; h55.im = 1;
h55.dtr = [2, -1, 1, 3]; h55.dst = [3, 1, 2]; h55.doc = 'iron'; h55.sf = 'i';
h55.ult = { h: 1, left: 2 };
h55.brg = { id: 'estrange', left: 3, due: 100 }; h55.brgd = 1;
h55.bp = { pair: 0, d0: 1, d1: 1, act: 1 };
h55.nr = [{ h: 0, tier: 't5', name: 'Гвардия Тела', motto: 'Не отступим', b: 4 }];
h55.wf = [{ h: 1, tier: 't3', name: 'Искатели', motto: 'Заря', b: 2, cid: 55 }];
h55.trzn = { h: 1, cid: 55, name: 'Искатели', motto: 'Заря', left: 2, done: 1 };
h55.cap = { h: 1, n: 10, rt: [10, 12, 15], st: 1, left: 2, to: 0 };
h55.bcv = { f: 0, rt: [7, 15, 32], st: 0, left: 2, pow: 45, g: 30 };
const san1 = SG.sanitizeC3(h55);
const san2 = SG.sanitizeC3(JSON.parse(JSON.stringify(san1)));
const s55Str1 = JSON.stringify(san1), s55Str2 = JSON.stringify(san2);
const s55Bytes = Buffer.byteLength(s55Str1, 'utf8');
gate('C55', s55Bytes <= 4096 && s55Str1 === s55Str2,
  '3.17 Тяжёлый сейв (brg+bp+nr+cap+bcv+im+dtr+dst+wf+trzn): ' + s55Bytes + ' Б (≤ 4096), раундтрип sanitizeC3 байт-стабилен');

// C56 (3.19): Гримуар похода — 0 дел = 0 маны и 0 ОД; 2+ сферы → +1 мана; Попутный ветер / Орлиный глаз / Ослепление — строго 0 лишних ОД
const c56NoDeeds = run(0.7, 11, { noDeeds: true });
const s56 = M.newState('2026-10-05');
M.applyDeed(s56, { kind: 'habit', sphere: 'body', rank: 'B' });
M.applyDeed(s56, { kind: 'habit', sphere: 'mind', rank: 'B' });
const m56After2 = M.mana(s56);
M.applyPomodoro(s56, 'body'); M.applyCombo(s56, 'blades');
const ap56Before = s56.ap.slice();
const h56 = M.castMapSpell(s56, 0, 'haste');
const v56 = M.castMapSpell(s56, 0, 'vision', 7);
s56.heroes[0].node = 5; s56.heroes[0].army = { t1: 12, t3: 4 };
const bt56 = B.createBattle(s56, 0, 7, null, []);
B.startBattle(bt56);
const sp56 = B.castBattleSpell(bt56, 'stoneskin');
while (bt56.phase >= 1 && bt56.phase <= 3) B.stepPhase(bt56, B.ORDERS[bt56.phase][0].id);
gate('C56', M.mana(c56NoDeeds.state) === 0 && m56After2 === 1 && h56.ok && v56.ok && sp56.ok && s56.ap.every((v, i) => v === ap56Before[i]),
  '3.19 Гримуар похода: 0 дел → 0 ✨, 2 сферы → +1 ✨, Ветер/Глаз/Каменная кожа OK (строго 0 ОД)');

// C57 (3.19): Первая глава (hold & push) завершается с 0 ОД и не ломает окна C1/C8
const s57 = M.newState('2026-10-05');
s57.heroes[0].node = 1; s57.heroes[0].army = { t1: 40 }; s57.ap[0] = 3;
M.engage(s57, 0, 2, null);
const c57Pick = M.chooseChapter1(s57, 'push');
const ap57Pre = s57.ap[0];
M.engage(s57, 0, 4, null);
const c57Info = M.chapter1Info(s57);
gate('C57', c57Pick.ok && c57Info && c57Info.done && c57Info.inTime && s57.ap[0] === ap57Pre - 1,
  '3.19 Первая глава (Прорыв): закрыта в срок с наградой (+35💰, +1✨, +2 XP ★), строго 0 бесплатных ОД');

// C58 (3.19): Цена тактики, Решающий фактор и Оборона/Поход — чистый read-only (stateHash неизменен)
const s58 = M.newState('2026-10-05');
s58.own = s58.own.slice(0, 4) + '1' + s58.own.slice(5);
s58.fac[0].pl = [M.PLAN.ATK, 4]; s58.pend.s[0] = 2;
s58.heroes[0].node = 5; s58.heroes[0].army = { t1: 8, t4: 1 }; s58.ux = [{ t4: 6 }, {}, {}, {}];
const h58Before = M.stateHash(s58);
const rep58 = M.tacticLossReport(s58, 0, 7, null);
const dil58 = M.topThreatDilemma(s58);
const df58 = M.decisiveFactor({ win: true, countered: true, stance: 'wall', tactic: { kind: 'cunning' }, ratio: 1.2 });
gate('C58', M.stateHash(s58) === h58Before && rep58.vetRisks.length > 0 && !!dil58 && df58.length > 10,
  '3.19 Цена тактики + Оборона/Поход + Решающий фактор: read-only stateHash OK');

// C59 (3.19): HoMM3 Эстафета полков — блок без дела, 1×/день с делом, бережёт ≥1 юнита и Присягу (0 ОД)
const s59 = M.newState('2026-10-05');
s59.heroes[0].node = 1; s59.heroes[1].node = 3; s59.heroes[0].army = { t1: 8, t3: 1 }; s59.ux = [{ t3: 6 }, {}, {}, {}];
M.swearRegimentOath(s59, 0, 't3', 10, 'Спорт');
const r59NoDeed = M.relayTransfer(s59, 0, 1);
M.applyDeed(s59, { kind: 'habit', sphere: 'body', rank: 'C' });
const ap59Pre = s59.ap.slice();
const r59Ok = M.relayTransfer(s59, 0, 1);
const r59Twice = M.relayTransfer(s59, 0, 1);
gate('C59', r59NoDeed.reason === 'deed' && r59Ok.ok && r59Twice.reason === 'used' && s59.heroes[0].army.t3 === 1 && s59.ap.every((v, i) => v === ap59Pre[i]),
  '3.19 Эстафета полков: блок без дела → 1×/день с делом, Присяга цела, 0 ОД');

// C60 (3.19): Полный сейв 3.19 (mpw+mpd+hst+ch1+rly+rec + все поля 3.17) ≤ 4096 Б и байт-стабилен
const h60 = JSON.parse(JSON.stringify(san1));
h60.mpw = 4; h60.mpd = h60.day; h60.hst = 5;
h60.ch1 = { sp: 0, st: 2, p: 'push' }; h60.rly = 3; h60.rec = { m1: 1, b1: 4 };
const san60a = SG.sanitizeC3(h60);
const san60b = SG.sanitizeC3(JSON.parse(JSON.stringify(san60a)));
const s60Str1 = JSON.stringify(san60a), s60Str2 = JSON.stringify(san60b);
const s60Bytes = Buffer.byteLength(s60Str1, 'utf8');
gate('C60', s60Bytes <= 4096 && s60Str1 === s60Str2,
  '3.19 Полный сейв (mpw+mpd+hst+ch1+rly+rec + 3.17): ' + s60Bytes + ' Б UTF-8 (≤ 4096), байт-стабилен');

// C61 (3.21): Прокачка полководцев (статы, перки + Озарение, ранний путь, эволюция ульт, строго 0 ОД)
const s61 = M.newState('2026-12-13', 1);
s61.heroes[0].lvl = 4; s61.dc[0] = 1;
const ap61Pre = s61.ap.slice();
const off61 = M.perkOffer(s61, 0);
const pk61 = M.pickPerk(s61, 0, off61[0]);
const sp61 = M.chooseSpec(s61, 0, 'a');
const ue61 = M.chooseUltEvo(s61, 0, 'a');
gate('C61', off61.length === 3 && pk61.ok && sp61.ok && ue61.ok && s61.ap.every((v, i) => v === ap61Pre[i]),
  '3.21 Прокачка полководцев: Озарение (3 перка), ранний путь, эволюция ульты — строго 0 ОД');

// C62 (3.21): Полевые реликвии (2 слота, сет Авангарда, пробуждение от дела, передача, 0 ОД)
const s62 = M.newState('2026-12-13', 1);
s62.bag = ['std', 'horn']; s62.dc[0] = 1;
const eq62a = M.equipFieldRelic(s62, 0, 'std'), eq62b = M.equipFieldRelic(s62, 0, 'horn');
const rf62 = M.heroFieldRelics(s62, 0);
const tr62 = M.transferFieldRelic(s62, 0, 0, 1);
gate('C62', eq62a.ok && eq62b.ok && rf62.sets.indexOf('assault') >= 0 && rf62.awakened && tr62.ok && M.heroFieldRelics(s62, 1).slots[0] === 'std',
  '3.21 Полевые реликвии: 2 слота, сет Авангарда, пробуждение ✦ и передача герою OK');

// C63 (3.21): Боевая магия 2.0 (8 заклинаний, выбор фланга, 1/фазу, 0 расхождений previewOrder)
const s63 = M.newState('2026-12-13', 1);
for (let i63 = 0; i63 < 4; i63++) { s63.heroes[i63].lvl = 2; s63.dc[i63] = 1; }
s63.heroes[0].node = 5; s63.heroes[0].army = { t1: 16, t2: 6, t4: 2 }; s63.ap[0] = 4; s63.mpw = 4;
let c63Ok = M.unlockedBattleSpells(s63).length === 8, c63Mis = 0;
for (const sp63 of D.BATTLE_SPELL_KEYS) {
  const bt63 = B.createBattle(s63, 0, 7, null, []);
  B.startBattle(bt63);
  B.setSpellTarget(bt63, 0);
  const r63 = B.castBattleSpell(bt63, sp63);
  if (!r63.ok || bt63.spellFlank !== 0) c63Ok = false;
  if (!r63.done) {
    const pr63 = B.previewOrder(bt63, 'charge');
    const bp63 = bt63.pRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0);
    const be63 = bt63.eRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0);
    B.stepPhase(bt63, 'charge', B.volleyTarget(bt63));
    if (bt63.pRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0) - bp63 !== pr63.player.hp ||
        bt63.eRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0) - be63 !== pr63.enemy.hp) c63Mis++;
  }
}
gate('C63', c63Ok && c63Mis === 0, '3.21 Боевая магия 2.0: все 8 заклинаний по флангу OK, расхождений прогноза = ' + c63Mis);

// C64 (3.21): Живые артефакты Странника (Корона → 5 маны, Кольцо Прозрения → Совет, Щит Воли → спасение)
const rb64 = M.calcRelicBonuses({ head: { id: 'crownArchon', rank: 'S' }, shield: { id: 'shieldWill', rank: 'A' }, ring2: { id: 'ringInsight', rank: 'A' } }, null, null, { str: 20 });
M.setRelics(rb64);
const s64 = M.newState('2026-12-13', 1);
s64.heroes[0].node = 5; s64.heroes[0].army = { t1: 10, t4: 1 }; s64.ap[0] = 4;
const bt64 = B.createBattle(s64, 0, 7, null, []);
B.startBattle(bt64);
bt64.pRegs.forEach((r) => { r.hp = 1; });
B.stepPhase(bt64, 'charge', 1);
gate('C64', M.manaMax(s64) === 5 && bt64.council === true && bt64.shieldWillUsed === true,
  '3.21 Живые артефакты Странника: Корона (5✨), Прозрение (Совет) и Щит Воли (спас-удар) OK');
M.setRelics(null);

// C65 (3.21): Полный тяжёлый сейв 3.21 (hp+ue+eq+bag+scr+hpd + 3.19 + 3.17) ≤ 4096 Б UTF-8 и байт-стабилен
const h65 = JSON.parse(JSON.stringify(san60a));
h65.heroes.forEach((hh) => { hh.lvl = 6; });
h65.hp = [['log', 'med', 'arc'], ['sgm', 'ldr'], ['flk', 'vgr'], ['sup']];
h65.ue = ['a', 'b', 'a', 'b'];
h65.eq = [['std', 'horn'], ['scep', 'orb'], ['aeg', 'seal'], ['axe', 'chal']];
h65.bag = ['bow', 'fang', 'lens', 'bell'];
h65.scr = 7; h65.hpd = 3;
const san65a = SG.sanitizeC3(h65);
const san65b = SG.sanitizeC3(JSON.parse(JSON.stringify(san65a)));
const s65Str1 = JSON.stringify(san65a), s65Str2 = JSON.stringify(san65b);
const s65Bytes = Buffer.byteLength(s65Str1, 'utf8');
gate('C65', s65Bytes <= 4096 && s65Str1 === s65Str2,
  '3.21 Полный тяжёлый сейв (hp+ue+eq+bag+scr+hpd + 3.19 + 3.17): ' + s65Bytes + ' Б UTF-8 (≤ 4096), байт-стабилен');

console.log(failed ? '\nГЕЙТЫ КАМПАНИИ 3.0: ПРОВАЛ (' + failed + ')' : '\nИТОГО: гейты кампании 3.0 пройдены');
process.exit(failed ? 1 : 0);
