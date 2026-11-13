// «Королевство» (кампания 3.0 + геймплей 3.5 Э1) — вкладка игры: 4 героя-сферы, карта из 33 узлов, города, бои, фракции пороков, задания дня,
// вызов Поверенных Тьмы, «Летопись Твердынь» (только просмотр). Здесь же обвязка вне вкладки: шапка, число ходов на кнопке вкладки, строка
// ходов на «Колоде», сигнал «дело → ход» в отклике дела. Рисует только при включённой кампании (nd_c3 ≠ 0). Логика — js/campaign3/*.
(function() {
    'use strict';
    var D = window.NeuroDeckC3Data, M = window.NeuroDeckC3Model;
    if (!D || !M) return;
    var selH = 0, selN = null, tacOpen = null;
    var openK = { fac: false, rest: false, log: false, note: false }; // раскрытые блоки — выбор игрока; по умолчанию свёрнуты (главное о фракциях — в заголовке блока)
    var hooked = false, pendSig = '', lastChrome = { g: null, left: null }, chronEl = null;
    var QUEST_TXT = { dq_assault: 'Штурмуй узел на карте' }; // формулировки заданий дня под «Королевство» (каталог DQ_POOL общий с 2.0)
    var SPH = D.SPHERES;
    var TONE = { body: 'steel', mind: 'arcane', spirit: 'gilded', ties: 'ec' };
    var HERO_ART = { body: 'broadsword', mind: 'book-pile', spirit: 'lotus', ties: 'trade' };
    var TOWN_ART = { body: 'anvil', mind: 'bookshelf', spirit: 'church', ties: 'coins-pile' };
    var TYPE_ART = { obelisk: 'magic-gate', mine: 'gold-mine', camp: 'watchtower', bastion: 'guarded-tower', cache: 'cut-diamond', swamp: 'swamp', lair: 'crowned-skull' };
    var TYPE_NAME = { town: 'Город', mine: 'Шахта', camp: 'Застава нейтралов', bastion: 'Оплот порока', cache: 'Тайник', swamp: 'Топь', lair: 'Цитадель пороков', path: 'Дорога', obelisk: 'Обелиск' };
    var FAC_LETTER = ['Л', 'Р', 'У', 'О'];
    var REASON = { away: 'Герой не в своём городе', pool: 'Пул недели исчерпан', gold: 'Не хватает золота', res: 'Не хватает ресурса', nodwelling: 'Нужно жилище', built: 'Уже построено', prereq: 'Сначала жилище Лучников', max: 'Максимальный уровень' };

    function e(t) { return (typeof esc === 'function') ? esc(String(t)) : String(t).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function adjSeen(s, i) { return s.heroes.some(function(h) { return h.node === i || M.ADJ[h.node].indexOf(i) >= 0; }); }
    function visible(s, i) { return s.seen.charAt(i) === '1' || adjSeen(s, i); }
    function medal(art, tone, cls) { return '<span class="nd-medal tone-' + tone + (cls ? ' ' + cls : '') + '" aria-hidden="true" style="--art:url(../img/gameicons/' + art + '.svg)"></span>'; }
    function armyLine(a) { return D.UNIT_KEYS.map(function(k) { return D.UNITS[k].icon + ' ' + (a[k] || 0); }).join(' · '); }
    function resChips(s) {
        return '<span class="c3-chip" title="Золото">💰 <b>' + s.res.g + '</b></span>' + SPH.map(function(sp) {
            var k = D.RES_KEY[sp]; return '<span class="c3-chip" title="' + e(D.RES_NAME[k]) + '">' + D.RES_ICON[k] + ' <b>' + s.res[k] + '</b></span>';
        }).join('');
    }
    function ratioTxt(r) { return isFinite(r) ? '×' + r.toFixed(2) : '∞ (без охраны)'; }
    function check(s, fn) { var c = JSON.parse(JSON.stringify(s)); return fn(c); } // «сухая» проверка действия на копии состояния

    function nodeHtml(s, n) {
        var vis = visible(s, n.id), owner = s.own.charAt(n.id), hostile = vis && M.isHostile(s, n.id);
        var here = []; s.heroes.forEach(function(h, i) { if (h.node === n.id) here.push(i); });
        var fo = M.facOf(owner), sieged = n.type === 'town' && s.sg[SPH.indexOf(n.sphere)] > 0;
        var cls = 'c3-node t-' + n.type + (fo >= 0 ? ' is-fac' : '') + (sieged ? ' is-siege' : '') + (owner === '1' ? ' is-own' : '') + (hostile ? ' is-hostile' : '') + (!vis ? ' is-fog' : '') + (selN === n.id ? ' is-sel' : '') + (here.indexOf(selH) >= 0 ? ' is-active' : '');
        var inner, label = vis ? n.name : 'Неизвестно';
        if (here.length) {
            var top = here.indexOf(selH) >= 0 ? selH : here[0];
            inner = medal(HERO_ART[SPH[top]], TONE[SPH[top]], 'c3-hero') + (here.length > 1 ? '<span class="c3-count">' + here.length + '</span>' : '');
            label += ' — ' + here.map(function(i) { return D.HERO_NAME[SPH[i]]; }).join(', ');
        } else if (vis && n.type === 'town') inner = medal(TOWN_ART[n.sphere], TONE[n.sphere]);
        else if (vis && n.type === 'mine') inner = medal(TYPE_ART.mine, TONE[n.sphere]);
        else if (vis && n.type === 'obelisk') inner = medal(TYPE_ART.obelisk, TONE[n.sphere], s.ob[SPH.indexOf(n.sphere)] === 2 ? 'c3-done-ob' : '');
        else if (vis && TYPE_ART[n.type]) inner = medal(TYPE_ART[n.type], hostile ? 'iron' : 'iron');
        else inner = '<span class="c3-dot" aria-hidden="true"></span>';
        if (vis && fo >= 0) { inner += '<span class="c3-fbadge" aria-hidden="true">' + FAC_LETTER[fo] + '</span>'; label += ' — под властью «' + D.FACTIONS[fo].name + '»'; }
        if (sieged) { inner += '<span class="c3-fbadge c3-sg" aria-hidden="true">' + s.sg[SPH.indexOf(n.sphere)] + '/' + D.C.SIEGE_WEEKS + '</span>'; label += ' — осада'; }
        var named = vis && (n.type === 'town' || n.type === 'lair' || here.length || selN === n.id || (n.type === 'bastion' && hostile));
        if (named) inner += '<span class="c3-nlabel" aria-hidden="true">' + e(n.type === 'lair' ? 'Цитадель' : n.name) + '</span>';
        return '<button type="button" class="' + cls + '" data-c3="select" data-n="' + n.id + '" style="left:' + n.x + '%;top:' + n.y + '%" aria-label="' + e(label) + '"' + (!vis ? ' aria-disabled="true"' : '') + '>' + inner + '</button>';
    }
    function terrainHtml(s) { // подложка карты: земли четырёх сфер, кольца вокруг цитадели, дороги и подсвеченный маршрут героя
        var out = '', q = [['body', 0, 50], ['mind', 0, 0], ['spirit', 50, 0], ['ties', 50, 50]];
        q.forEach(function(r) { out += '<rect class="c3-q c3-q-' + r[0] + '" x="' + r[1] + '" y="' + r[2] + '" width="50" height="50"/>'; });
        out += '<path class="c3-axis" d="M50 0 V100 M0 50 H100"/>';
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
        out += '<g class="c3-roadbg">' + cased + '</g>' + roads;
        if (selN !== null && visible(s, selN) && s.heroes[selH].node !== selN) {
            var rt = M.route(s, selH, selN);
            if (rt) {
                var pts = [s.heroes[selH].node].concat(rt.steps); if (rt.battleNode !== null) pts.push(rt.battleNode);
                if (pts.length > 1) out += '<polyline class="c3-route" points="' + pts.map(function(i) { return D.NODES[i].x + ',' + D.NODES[i].y; }).join(' ') + '"/>';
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
    function townHtml(s, h, t) {
        var town = s.towns[t], sp = SPH[t], key = D.RES_KEY[sp], hallInfo = D.HALL[sp], html = '', acts = '';
        if (s.sg[t] > 0) html += '<div class="c3-dline c3-bad">🏰 Под осадой: доход золота и прирост города −' + Math.round((1 - D.C.SIEGE_TOLL) * 100) + '%</div>';
        html += '<div class="c3-dline">Пул недели: ' + D.UNIT_KEYS.map(function(k) { return D.UNITS[k].icon + ' ' + town.pool[k] + (k !== 't1' && !town.dw[k] ? ' (нет жилища)' : ''); }).join(' · ') + '</div>';
        html += '<div class="c3-dline">' + e(hallInfo.name) + ' ' + town.hall + '/' + D.C.HALL_MAX + ': ' + e(hallInfo.desc) + '</div>';
        D.UNIT_KEYS.forEach(function(k) {
            var u = D.UNITS[k], n = k === 't1' ? Math.max(1, Math.min(5, town.pool.t1)) : 1;
            var r = check(s, function(c) { return M.hire(c, h, k, n); });
            var cost = M.hireGold(s, k, n), need = M.resNeed(u, n, t), extra = Object.keys(need).filter(function(x) { return need[x] > 0; }).map(function(x) { return need[x] + D.RES_ICON[x]; }).join(' ');
            acts += btn(u.icon + ' +' + n + ' (' + cost + '💰' + (extra ? ' ' + extra : '') + ')', { data: 'data-c3="hire" data-t="' + k + '" data-k="' + n + '"' }, r.ok, REASON[r.reason] || '');
        });
        ['t3', 't5'].forEach(function(k) {
            if (town.dw[k]) return;
            var r = check(s, function(c) { return M.buildDwelling(c, h, k); }), c = M.dwellingCost(s, t, k);
            var extra = Object.keys(c.need).filter(function(x) { return c.need[x] > 0; }).map(function(x) { return c.need[x] + D.RES_ICON[x]; }).join(' ');
            acts += btn('🏗 ' + D.UNITS[k].icon + ' (' + c.g + '💰 ' + extra + ')', { data: 'data-c3="dw" data-t="' + k + '"' }, r.ok, REASON[r.reason] || '');
        });
        var hr = check(s, function(c) { return M.buyHall(c, h); });
        acts += btn('🔨 ' + e(hallInfo.name) + (town.hall >= D.C.HALL_MAX ? '' : ' (' + M.hallCost(s, t) + D.RES_ICON[key] + ')'), { data: 'data-c3="hall"' }, hr.ok, REASON[hr.reason] || '');
        return html + '<div class="c3-acts">' + acts + '</div>';
    }
    function obeliskHtml(s, h, k) {
        var sp = SPH[k], st = s.ob[k], left = M.obeliskLeft(s, k), need = D.OBELISK.NEED, html = '<div class="c3-dline">🗿 Обелиск «' + e(D.SPHERE_NAME[sp]) + '»: ';
        if (st === 2) return html + '<span class="c3-ok">ответил — награда получена</span></div>';
        if (st === 0) return html + 'принять испытание — сегодня сделай <b>' + need + '</b> дела сферы «' + e(D.SPHERE_NAME[sp]) + '». Награда: +' + D.OBELISK.RES + ' ' + D.RES_ICON[D.RES_KEY[sp]] + ' и открытая карта.</div><div class="c3-acts">' + btn('🗿 Принять испытание', { primary: true, data: 'data-c3="ob-on"' }, true, '') + '</div>';
        return html + (left > 0 ? 'осталось дел сферы сегодня: <b>' + left + '</b> (испытание сгорит в полночь)' : '<span class="c3-ok">условие выполнено</span>') + '</div><div class="c3-acts">' + btn('🗿 Забрать награду', { primary: true, data: 'data-c3="ob-claim"' }, left === 0, 'Сделай ещё дела сферы') + '</div>';
    }
    function tacticsHtml(s, h, id) {
        var offer = NDC3.act.offer(h), base = M.forecast(s, h, id), cards = offer.map(function(t, i) {
            var T = D.TACTICS[t.kind], f = M.forecast(s, h, id, t), eff = Math.round(t.p * 100);
            var what = t.kind === 'formation' ? 'потери ≈ ' + Math.round(f.attritionPct * 100) + '%' : (f.win ? '<span class="c3-ok">победа ' + ratioTxt(f.ratio) + '</span>' : '<span class="c3-bad">' + ratioTxt(f.ratio) + '</span>');
            return '<button type="button" class="c3-tac" data-c3="tac" data-n="' + id + '" data-i="' + i + '"><span class="c3-tacname">' + T.icon + ' ' + e(T.name) + ' +' + eff + '%</span><span class="c3-tacsrc">' + (t.rank ? 'карточка ранга ' + e(t.rank) : 'нет карточки') + '</span><span class="c3-tacfx">' + what + '</span></button>';
        }).join('');
        return '<div class="c3-tactics"><div class="c3-dline">Выбери тактику (сила — от рангов твоих карточек сферы): без неё ' + (base.win ? '<span class="c3-ok">' + ratioTxt(base.ratio) + '</span>' : '<span class="c3-bad">' + ratioTxt(base.ratio) + '</span>') + '</div><div class="c3-tacrow">' + cards + '<button type="button" class="c3-tac" data-c3="tac" data-n="' + id + '" data-i="none"><span class="c3-tacname">Без тактики</span><span class="c3-tacsrc">прямой штурм</span></button></div></div>';
    }
    function detailHtml(s) {
        var h = selH, hero = s.heroes[h];
        if (selN === null || !visible(s, selN)) return '<div class="c3-detail c3-hint">Выбери узел на карте: путь, бой, найм в городе. Каждый герой ходит на свои очки движения.</div>';
        var n = D.NODES[selN], html = '<div class="c3-detail"><div class="c3-dname">' + e(n.name) + ' <span class="c3-dtype">' + e(TYPE_NAME[n.type] || '') + (n.sphere ? ' · ' + e(D.SPHERE_NAME[n.sphere]) : '') + '</span></div>', acts = '';
        var hereOthers = []; s.heroes.forEach(function(o, i) { if (i !== h && o.node === selN) hereOthers.push(i); });
        if (hero.node === selN) {
            html += '<div class="c3-dline">' + e(D.HERO_NAME[SPH[h]]) + ' здесь.</div>';
            var t = M.townAt(s, h);
            if (t >= 0) html += townHtml(s, h, t);
            var ok = M.obeliskAt(s, h);
            if (ok >= 0) html += obeliskHtml(s, h, ok);
        } else if (M.isHostile(s, selN)) {
            var f = M.forecast(s, h, selN), fo2 = M.facOf(s.own.charAt(selN));
            if (fo2 >= 0) html += '<div class="c3-dline c3-bad">Под властью «' + e(D.FACTIONS[fo2].name) + '»' + (n.type === 'town' ? ' — освободи город: он снова растит армию' : (selN === D.FACTIONS[fo2].bastion ? ' — разгром оплота обезвредит фракцию' : '')) + '.</div>';
            html += '<div class="c3-dline">Оборона <b>' + f.def + '</b> · сила ' + e(D.HERO_NAME[SPH[h]]) + ' <b>' + f.atk + '</b> · ' + (f.win ? '<span class="c3-ok">перевес ' + ratioTxt(f.ratio) + '</span>' : '<span class="c3-bad">слабее (' + ratioTxt(f.ratio) + ')</span>') + '</div>';
            if (selN === D.LAIR) html += '<div class="c3-dline">Сила цитадели растёт от срывов всех сфер: ×' + M.lairMult(s).toFixed(2) + '. Соберите армии героев в одном узле — штурм ведёт один герой. Победа — когда падут все 5 логов: 4 оплота фракций и цитадель.</div>';
            if (f.adjacent) {
                acts += btn(tacOpen === selN ? '✕ Отмена' : '⚔ Штурм (' + f.ap + ' ОД)', { primary: tacOpen !== selN, data: 'data-c3="atk" data-n="' + selN + '"' }, s.ap[h] >= f.ap, 'Не хватает очков движения');
                if (tacOpen === selN) html += tacticsHtml(s, h, selN);
            }
            else { var rt = M.route(s, h, selN); html += '<div class="c3-dline">Подойди ближе' + (rt ? ' — путь ' + rt.cost + ' ОД' : '') + '.</div>'; if (rt && rt.steps.length) acts += btn('➜ Идти (' + rt.cost + ' ОД)', { data: 'data-c3="go" data-n="' + selN + '"' }, s.ap[h] >= 1, 'Нет очков движения'); }
        } else {
            var r2 = M.route(s, h, selN);
            var tt = D.TOWNS.indexOf(selN), fl = tt >= 0 ? M.freedLeft(s, tt) : 0;
            html += '<div class="c3-dline">' + (s.own.charAt(selN) === '1' ? 'Твой узел. Оборона ' + M.nodeDefense(s, selN) + (fl > 0 ? ' — ослаблена после освобождения (−30%, ещё ' + fl + ' дн.)' : '') + '.' : 'Свободная земля.') + '</div>';
            if (r2 && r2.steps.length) acts += btn('➜ Идти (' + r2.cost + ' ОД)', { primary: true, data: 'data-c3="go" data-n="' + selN + '"' }, s.ap[h] >= 1, 'Нет очков движения');
            if (tt >= 0 && tt !== h) html += '<div class="c3-dline">' + e(D.HERO_NAME[SPH[tt]]) + ' живёт здесь; найм и постройки доступны любому герою в городе.</div>';
        }
        if (hero.node === selN && hereOthers.length) hereOthers.forEach(function(o) { acts += btn('🤝 Принять армию: ' + e(D.HERO_NAME[SPH[o]]) + ' (' + armyLine(s.heroes[o].army) + ')', { data: 'data-c3="gather" data-from="' + o + '"' }, true, ''); });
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
    function nextDayKey(day) { return new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10); }
    function eotPanel(s) { // «Закончить ход» (план §1): явное завершение действий на сегодня; сутки закрывает dayEnd на смене дня, не раньше
        var ap = s.ap[0] + s.ap[1] + s.ap[2] + s.ap[3], ended = M.turnEnded(s);
        var b = ended
            ? '<button type="button" class="c3-mini" data-c3="eot" disabled title="Сутки закроются в полночь; оставшиеся ОД сгорают на смене суток">Ход завершён ✓</button>'
            : '<button type="button" class="c3-mini" data-c3="eot" title="Героям без ОД ждать нечего — подведи итог дня. Найм и стройка в городах ОД не тратят">⏭ Закончить ход</button>';
        return '<div class="c3-lz">⏭ Сегодня: ходов осталось <b>' + ap + '</b> (сгорят в полночь) · дел ' + s.deedsToday + ' · ' + b + '</div>';
    }
    function restPanel(s) { // «объявленный отдых»: заранее обещанный день без теней (UI предлагает только завтра)
        var tm = nextDayKey(s.day), on = M.isRestDay(s, tm), left = M.restLeft(s, tm);
        var b = on
            ? '<button type="button" class="c3-mini" data-c3="rest-off" title="День снова обычный">✕ Отменить отдых на завтра</button>'
            : '<button type="button" class="c3-mini" data-c3="rest-on"' + (left > 0 ? '' : ' disabled title="Лимит недели: ' + D.C.REST_PER_WEEK + ' дня"') + '>🌙 Объявить отдых на завтра</button>';
        var lz = '<div class="c3-lz">🏥 Лазарет: ' + (s.lz.on ? '<b>идёт</b>, осталось ' + s.lz.left + ' дн.' : 'запас <b>' + s.lz.left + '</b> дн. за сезон') + ' <button type="button" class="c3-mini" data-c3="lazaret" data-on="' + (s.lz.on ? 0 : 1) + '"' + (!s.lz.on && s.lz.left <= 0 ? ' disabled' : '') + ' title="Болезнь или отпуск: тени не копятся, фракции не ходят">' + (s.lz.on ? 'Выйти' : 'Объявить') + '</button></div>';
        return det('rest', '🌙 Отдых и лазарет' + (s.lz.on ? ' · лазарет идёт' : (on ? ' · завтра отдых' : '')), '<div class="c3-lz">🌙 Отдых: объявлено <b>' + (D.C.REST_PER_WEEK - left) + '</b> из ' + D.C.REST_PER_WEEK + ' на этой неделе · ' + b + '</div>' + lz, openK.rest);
    }
    function facPanel(s) {
        var anyTruce = s.fac.some(function(f) { return f.truce; });
        var rows = D.FACTIONS.map(function(F, f) {
            var fs = s.fac[f], nodes = 0, code = M.facCode(f), i;
            for (i = 0; i < s.own.length; i++) if (s.own.charAt(i) === code) nodes++;
            var sum = M.facSum(s, f), state = fs.dead ? '<span class="c3-ok">разбита</span>' : (sum === 0 ? '<span class="c3-ok">затихла</span>' : '<span class="c3-bad">сила ' + M.facPower(s, f) + '</span>');
            var can = !fs.dead && !s.lz.on && (!anyTruce || fs.truce);
            var tbtn = fs.dead ? '' : '<button type="button" class="c3-mini" data-c3="truce" data-f="' + f + '" data-on="' + (fs.truce ? 0 : 1) + '"' + (can ? '' : ' disabled') + ' title="Обет: неделя без срывов в сфере «' + e(D.SPHERE_NAME[F.sphere]) + '». Соблюдёшь — фракция отступит, нарушишь — ударит сильнее.">' + (fs.truce ? '🕊 Обет дан ✕' : '🕊 Перемирие') + '</button>';
            return '<li class="c3-frow' + (fs.dead ? ' is-dead' : '') + '"><span class="c3-fname">' + FAC_LETTER[f] + ' ' + e(F.name) + ' <i>' + e(D.SPHERE_NAME[F.sphere]) + '</i></span><span class="c3-fstat">' + state + ' · тени ' + (Math.round(sum * 10) / 10) + ' · узлов ' + nodes + '</span>' + tbtn + '</li>';
        }).join('');
        var worst = -1, total = 0, alive = 0;
        s.fac.forEach(function(f, i) { if (f.dead) return; alive++; var v = M.facSum(s, i); total += v; if (v > 0 && (worst < 0 || v > M.facSum(s, worst))) worst = i; });
        var head = alive === 0 ? ' · все разбиты' : (worst < 0 ? ' · затихли' : ' · тени ' + (Math.round(total * 10) / 10) + ' · опаснее всех «' + e(D.FACTIONS[worst].name) + '» (сила ' + M.facPower(s, worst) + ')');
        return det('fac', '🌑 Фракции пороков' + head, '<ul class="c3-flist">' + rows + '</ul>', openK.fac);
    }

    // ---------- «Королевство» (3.5 Э1): карточки панели ----------
    function introHtml(s) { // один раз после перехода из 2.0 / кампании v6
        if (!s.nw) return '';
        return '<div class="c3-intro" role="note"><div class="c3-intro-t">🗺 Новая кампания</div>' +
            '<div class="c3-intro-b">Правила обновились: «Твердыни» ушли в летопись, игра теперь одна — «Королевство». Карта начата заново. Карточки, ранги и характеристики на месте' + (s.lg ? ', а заслуги прежней игры перешли бонусами наследия' : '') + '.</div>' +
            '<ul class="c3-intro-l"><li>Каждое дело даёт ход герою своей сферы.</li><li>Золото одно — казна Королевства: за дела и задания до ' + D.C.DEED_GOLD_CAP_DAY + ' 💰 в день.</li><li>Взятый оплот порока даёт ключ вызова Поверенного Тьмы.</li></ul>' +
            '<button type="button" class="demo-btn primary" data-c3="intro">Понятно, к карте</button></div>';
    }
    function bossHtml(s) { // вызов Поверенного Тьмы: активный босс — продолжение без ключа, новый — за ключ (взятый оплот или Цитадель)
        var bi = NDC3.bossInfo(); if (!bi) return '';
        var b = bi.active || ((s.bk || 0) > 0 ? bi.next : null);
        if (!b) return '';
        var phI = bi.active ? bi.phase : 0;
        var phases = b.phases.map(function(t, i) {
            return '<li class="c3-bph' + (i < phI ? ' is-done' : (i === phI ? ' is-now' : '')) + '">' + (i < phI ? '✅' : (i === phI ? '🎯' : '🔒')) + ' Фаза ' + (i + 1) + '/3: ' + e(t) + '</li>';
        }).join('');
        var foot;
        if (bi.accepted) foot = '<div class="c3-dline c3-ok">⚔ Вызов принят — фаза ' + (phI + 1) + '/3 в работе. Условие считается по делам сегодняшнего дня.</div>';
        else if (!bi.canToday) foot = '<div class="c3-dline">⚔ Попытка сегодня использована — возвращайся завтра.</div>';
        else foot = '<div class="c3-acts"><button type="button" class="demo-btn primary" data-c3="boss">⚔ ' + (bi.active ? 'Продолжить вызов' : 'Бросить вызов (−1 🗝)') + '</button></div>';
        return '<div class="c3-boss"><div class="c3-boss-h">👑 Поверенный Тьмы: ' + (bi.active ? e(b.name) : 'бросить вызов') + '</div>' +
            '<div class="c3-dline">' + (bi.active ? '' : e(b.icon) + ' <b>' + e(b.name) + '</b> · ') + 'ключей вызова: <b>' + (s.bk || 0) + '</b> 🗝 · повержено ' + bi.defeated.length + '/' + bi.total + (b.relic ? ' · реликвия: ' + e(b.relic) : '') + '</div>' +
            '<ul class="c3-bphs">' + phases + '</ul>' + foot + '</div>';
    }
    function questsToday() { // тот же розыгрыш трёх заданий, что был на вкладке «Твердыни» (js/ui/strongholds.js) — сейв и боссы видят одно и то же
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
            var text = e(QUEST_TXT[q.id] || q.text);
            if (dq.done && dq.done[q.id]) return '<div class="sh-quest done">✓ ' + text + ' (+' + q.reward + ' 💰)</div>';
            var p = (dq.progress || {})[q.counter] || 0;
            return '<div class="sh-quest" role="button" tabindex="0" data-action="sh-daily-quest" data-qid="' + e(q.id) + '" data-reward="' + q.reward + '">☐ ' + q.icon + ' ' + text + ' (' + Math.min(p, q.goal) + '/' + q.goal + ') → +' + q.reward + ' 💰</div>';
        }).join('') + '</div>';
    }
    // «Летопись Твердынь»: лист только для просмотра — итоги прежней игры (состояние 2.0 заморожено) и что из неё перешло наследием
    function chronicleHtml(s) {
        var cap = 0, total = 20, sn = 1, thr = 0, gold = 0, units = [], bi = NDC3.bossInfo();
        try { strongholds.forEach(function(x) { if (x && x.captured) cap++; }); total = STRONGHOLDS.length; } catch (err) {}
        try { if (season && season.num) sn = season.num; } catch (err) {}
        try { thr = Number(throne) || 0; } catch (err) {}
        try { gold = Math.max(0, Math.floor(HERO.gold || 0)); } catch (err) {}
        try { Object.keys(UNIT_TIERS).forEach(function(k) { var n = (army && army.units && army.units[k]) || 0; if (n > 0) units.push(UNIT_TIERS[k].icon + ' ' + e(UNIT_TIERS[k].name) + ' ' + n); }); } catch (err) {}
        var lg = legacyRows(s);
        return '<div class="c3-sheet-card" role="document"><div class="c3-sheet-h">📜 Летопись Твердынь</div>' +
            '<div class="c3-sheet-sub">Прежняя игра завершена и хранится здесь. Только просмотр: твердыни, осады и налоги больше не идут.</div>' +
            '<ul class="c3-flist">' + row('Взято твердынь', '<b>' + cap + '</b>/' + total) + row('Сезон', String(sn)) + row('Трон', thr > 0 ? 'ступень ' + thr : 'не занят') +
            row('Поверенные Тьмы', bi ? (bi.defeated.length ? bi.defeated.length + '/' + bi.total + ': ' + e(bi.defeated.join(', ')) : 'не повержены (0/' + bi.total + ')') : '—') +
            row('Армия', units.length ? units.join(' · ') : 'распущена') + row('Монеты прежней казны', gold + ' 💰 (заморожены)') + '</ul>' +
            '<div class="c3-sheet-h2">🏺 Что перешло в Королевство</div>' + (lg ? '<ul class="c3-flist">' + lg + '</ul>' : '<div class="c3-sheet-sub">Бонусов наследия нет: прежняя игра не успела их накопить.</div>') +
            '<div class="c3-sheet-foot"><button type="button" class="demo-btn" data-c3="chron-close">Закрыть</button></div></div>';
    }
    function chronicle(open) {
        if (!open) { if (chronEl) { chronEl.remove(); chronEl = null; } return; }
        var s = NDC3.getState(); if (!s) return;
        if (!chronEl) {
            chronEl = document.createElement('div'); chronEl.id = 'c3Chronicle'; chronEl.className = 'c3-sheet';
            chronEl.setAttribute('role', 'dialog'); chronEl.setAttribute('aria-modal', 'true'); chronEl.setAttribute('aria-label', 'Летопись Твердынь');
            chronEl.addEventListener('click', function(ev) { if (ev.target === chronEl || ev.target.closest('[data-c3="chron-close"]')) chronicle(false); });
            document.body.appendChild(chronEl);
        }
        chronEl.innerHTML = chronicleHtml(s);
        var b = chronEl.querySelector('button'); if (b) b.focus();
    }

    // ---------- обвязка вне вкладки: шапка, число ходов на кнопке вкладки, строка ходов на «Колоде» ----------
    function goMap() { if (typeof switchView === 'function') switchView('strongholds'); }
    function chrome(s) {
        var d = document, k = 5 - M.lairsLeft(s), mv = NDC3.moves(), el;
        if ((el = d.getElementById('progressVal'))) el.textContent = k + '/5';
        if ((el = d.getElementById('progressFill'))) el.style.width = (k * 20) + '%';
        if ((el = d.getElementById('progressSlider'))) el.setAttribute('aria-valuenow', String(k * 20));
        if ((el = d.getElementById('seasonChip'))) el.textContent = 'нед. ' + Math.min(s.wk + 1, D.C.SEASON_WEEKS) + '/' + D.C.SEASON_WEEKS;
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
            if (!rowEl) { rowEl = d.createElement('div'); rowEl.id = 'c3Moves'; rowEl.className = 'c3-moves'; bar.parentNode.insertBefore(rowEl, bar.nextSibling); }
            rowEl.innerHTML = '<span class="c3-moves-t">Ходы сегодня: ' + SPH.map(function(sp, i) { return e(D.SPHERE_NAME[sp]) + ' <b>' + mv.day[i] + '</b>'; }).join(' · ') + '</span>' +
                '<button type="button" class="c3-mini" data-action="switch-view" data-view="strongholds">→ На карту</button>';
        }
        if (lastChrome.g !== s.res.g || lastChrome.left !== mv.left) { // казна в шапке и плитка «Королевство» на панели «Сегодня» — их рисует app.js
            lastChrome.g = s.res.g; lastChrome.left = mv.left;
            try { if (typeof updateHeroUI === 'function') updateHeroUI(); if (typeof renderDashboard === 'function') renderDashboard(); } catch (err) {}
        }
    }
    // Один раз, при первой отрисовке (app.js к этому моменту выполнен): сигнал «дело → ход» дописывается к отклику дела, а не идёт вторым
    // тостом; разбивка казны и дайджест недели показывают казну Королевства; карточка босса обновляется после прохождения фазы.
    function hook() {
        if (hooked) return; hooked = true;
        var w = window, toast0 = w.showToast, act = { label: 'На карту', fn: goMap };
        function flush() { if (!pendSig) return; var t = pendSig + NDC3.goldNote(); pendSig = ''; toast0('🗺 Королевство', t, 'save', act); }
        w.ndC3Signal = function(text) { pendSig = String(text || ''); if (pendSig) setTimeout(flush, 0); };
        if (typeof toast0 === 'function') w.showToast = function(title, body, type, action) {
            if (pendSig && !action && /^✅/.test(String(title))) { body = (body ? body + '\n' : '') + pendSig + NDC3.goldNote(); pendSig = ''; action = act; } // отклик дела: «✅ Выполнено» / «✅ Сделано!»
            return toast0(title, body, type, action);
        };
        w.showTreasuryBreakdown = function() {
            var s = NDC3.getState(); if (!s) return;
            w.showToast('💰 Казна Королевства', 'В казне ' + s.res.g + ' 💰. За дела и задания сегодня: ' + (s.gd || 0) + ' из ' + D.C.DEED_GOLD_CAP_DAY + '. Остальное дают города (по ' + D.C.GOLD_TOWN_DAY + ' 💰 в день), шахты и добыча на карте.', 'save');
        };
        var report0 = w.showWeeklyReport;
        if (typeof report0 === 'function') w.showWeeklyReport = function() { // дайджест недели: карточки и стрики — как были, казна и строка кампании — из Королевства
            report0();
            var s = NDC3.getState(), body = document.querySelector('#weeklyReportModal .modal-body'); if (!s || !body) return;
            var tile = body.querySelector('.digest-tiles .digest-tile:nth-child(4)');
            if (tile) tile.innerHTML = '<div class="dt-num">💰 ' + s.res.g + '</div><div class="dt-label">казна Королевства</div>';
            var line = body.querySelector('.digest-tiles + .dt-label'), fill = body.querySelector('.digest-kp-fill'), k = 5 - M.lairsLeft(s);
            if (line) line.textContent = '🗺 Королевство: логова ' + k + '/5 · неделя ' + Math.min(s.wk + 1, D.C.SEASON_WEEKS) + '/' + D.C.SEASON_WEEKS + ' · тени пороков ' + (Math.round(M.shadowSum(s) * 10) / 10);
            if (fill) fill.style.width = (k * 20) + '%';
        };
        var tick0 = w.bossProgressTick, queued = false;
        if (typeof tick0 === 'function') w.bossProgressTick = function(st) {
            var r = tick0(st);
            if (!queued) { queued = true; setTimeout(function() { queued = false; if (document.getElementById('c3Root')) renderCampaign3(); }, 0); }
            return r;
        };
        document.addEventListener('keydown', function(ev) { if (ev.key === 'Escape' && chronEl) chronicle(false); });
        // подписи 2.0 вне вкладки, не нужные в первый кадр (ранние — в c3-loader.js)
        var d = document, el;
        if ((el = d.getElementById('progressSlider'))) el.setAttribute('aria-label', 'Взято логов пороков');
        if ((el = d.getElementById('seasonChip'))) el.title = 'Неделя сезона';
        if ((el = d.getElementById('statStrongholds')) && el.previousElementSibling) el.previousElementSibling.textContent = 'Твердынь (летопись)';
        [].forEach.call(d.querySelectorAll('.hero-hp-meta span'), function(sp) { if (sp.textContent.indexOf('Доход твердынь') >= 0) sp.textContent = 'Каждое дело даёт ход герою Королевства'; });
        if ((el = d.querySelector('[data-action="set-reminder-freq"][data-mode="sunday"]'))) el.textContent = '🌑 Перед ходом пороков';
    }

    window.renderCampaign3 = function() {
        var root = document.getElementById('c3Root');
        if (!root) return;
        if (!window.NDC3 || !NDC3.enabled()) { root.innerHTML = ''; root.hidden = true; return; }
        var s = NDC3.ensure(); if (!s) return;
        hook();
        root.hidden = false;
        var wrapOld = root.querySelector('.c3-mapwrap'), sl = wrapOld ? wrapOld.scrollLeft : null, st = wrapOld ? wrapOld.scrollTop : null;
        var hero = s.heroes[selH], sum = M.shadowSum(s);
        var tabs = SPH.map(function(sp, i) {
            return '<button type="button" class="c3-tab' + (i === selH ? ' is-active' : '') + '" data-c3="hero" data-h="' + i + '" aria-pressed="' + (i === selH) + '">' + medal(HERO_ART[sp], TONE[sp], 'c3-tabicon') + '<span class="c3-tabname">' + e(D.SPHERE_NAME[sp]) + '</span><span class="c3-tabap" title="Ходы героя (очки движения)">' + s.ap[i] + ' ' + pl(s.ap[i], 'ход', 'хода', 'ходов') + '</span></button>';
        }).join('');
        var html = '<section class="c3" aria-label="Королевство">' +
            introHtml(s) +
            '<div class="c3-head"><span class="c3-title">🗺 Карта ' + s.mp + (s.cyc ? ' (+' + Math.round(D.C.CYC_K * 100 * s.cyc) + '%)' : '') + '</span><span class="c3-week">логова ' + (5 - M.lairsLeft(s)) + '/5 · нед. ' + (s.wk + 1) + '/' + D.C.SEASON_WEEKS + '</span></div>' +
            '<div class="c3-tabs" role="group" aria-label="Герои">' + tabs + '</div>' +
            (s.done ? '<div class="c3-done">🏆 Все логова пали — карта пройдена! Дела всех четырёх сфер двигали армии.</div>' : '') +
            (M.seasonOver(s) ? '<div class="c3-done">' + (s.done ? 'Следующая карта сложнее на ' + Math.round(D.C.CYC_K * 100 * ((s.cyc || 0) + 1)) + '%, часть силы перенесётся.' : 'Сезон (' + D.C.SEASON_WEEKS + ' недель) закончился.') + ' <button type="button" class="c3-mini" data-c3="newmap">🗺 Новая карта</button></div>' : '') +
            '<div class="c3-mapwrap"><div class="c3-map">' + terrainHtml(s) + qnamesHtml() + D.NODES.map(function(n) { return nodeHtml(s, n); }).join('') + '</div></div>' + legendHtml() +
            detailHtml(s) +
            '<div class="c3-stats">' + resChips(s) + '</div>' +
            '<div class="c3-hline"><b>' + e(D.HERO_NAME[SPH[selH]]) + '</b> ур. ' + hero.lvl + ' · сила <b>' + M.armyPower(s, selH) + '</b> · ' + armyLine(hero.army) + ' · ходов сегодня +' + s.apDay[selH] + '/' + D.C.AP_CAP_DAY + '<br>' + skillLine(s, selH) + '</div>' +
            bossHtml(s) +
            questsHtml() +
            eotPanel(s) +
            restPanel(s) +
            facPanel(s) +
            '<div class="c3-shadow">🌑 Тени пороков за 7 дней: <b>' + (Math.round(sum * 10) / 10) + '</b> → сила цитадели ×' + M.lairMult(s).toFixed(2) + '</div>' +
            (s.log.length ? det('log', '📖 Журнал (' + s.log.length + ')', '<ul class="c3-log">' + s.log.slice().reverse().map(function(l) { return '<li><i>' + e(l.d.slice(5)) + '</i> ' + e(l.t) + '</li>'; }).join('') + '</ul>', openK.log) : '') +
            det('note', '❔ Как это работает', '<div class="c3-note">Ходы героя (очки движения, ОД) дают только дела его сферы (Тело: Сила/Стойкость/Ловкость · Разум: Интеллект · Дух: Воля · Связи: Харизма); задача идёт сфере, выбранной при создании. Срыв дела сферы усиливает ЕЁ фракцию порока: она ходит раз в неделю (понедельник) и берёт соседние узлы, а затем и города. Золото одно — казна Королевства: за дела и задания не больше ' + D.C.DEED_GOLD_CAP_DAY + ' 💰 в день, остальное дают города, шахты и добыча.</div>', openK.note) +
            '<div class="c3-foot"><button type="button" class="demo-btn" data-c3="chron">📜 Летопись Твердынь</button></div>' +
            '</section>';
        root.innerHTML = html;
        var wrap = root.querySelector('.c3-mapwrap');
        if (wrap) {
            if (sl !== null) { wrap.scrollLeft = sl; wrap.scrollTop = st; }
            else { var m = wrap.firstElementChild, hn = D.NODES[hero.node]; wrap.scrollLeft = Math.max(0, m.offsetWidth * hn.x / 100 - wrap.clientWidth / 2); wrap.scrollTop = Math.max(0, m.offsetHeight * hn.y / 100 - wrap.clientHeight / 2); }
        }
        if (!root.dataset.bound) { root.dataset.bound = '1'; root.addEventListener('click', onClick); root.addEventListener('toggle', function(ev) { var k = ev.target.dataset && ev.target.dataset.k; if (k && ev.target.classList.contains('c3-facs')) openK[k] = ev.target.open; }, true); }
        chrome(s);
    };

    function onClick(ev) {
        var el = ev.target.closest('[data-c3]'); if (!el || el.disabled) return;
        var act = el.dataset.c3, n = parseInt(el.dataset.n, 10), s = NDC3.getState();
        if (act === 'hero') { selH = parseInt(el.dataset.h, 10) || 0; selN = null; tacOpen = null; renderCampaign3(); return; }
        if (act === 'intro') { NDC3.act.intro(); return; }
        if (act === 'chron') { chronicle(true); return; }
        if (act === 'boss') {
            var br = NDC3.act.boss();
            if (br && !br.ok && typeof showToast === 'function') showToast('⚔ Вызов недоступен', br.reason === 'day' ? 'Один вызов в день — возвращайся завтра' : (br.reason === 'nokey' ? 'Нужен ключ вызова: возьми оплот порока или Цитадель' : 'Все Поверенные Тьмы повержены'), 'blood');
            return;
        }
        if (act === 'select') { if (s && !visible(s, n)) return; selN = (selN === n) ? null : n; tacOpen = null; renderCampaign3(); return; }
        if (act === 'go') { NDC3.act.travel(selH, n); return; }
        if (act === 'hire') { NDC3.act.hire(selH, el.dataset.t, parseInt(el.dataset.k, 10) || 1); return; }
        if (act === 'dw') { NDC3.act.dwelling(selH, el.dataset.t); return; }
        if (act === 'hall') { NDC3.act.hall(selH); return; }
        if (act === 'truce') { NDC3.act.truce(parseInt(el.dataset.f, 10), el.dataset.on === '1'); return; }
        if (act === 'eot') { NDC3.act.endTurn(); return; }
        if (act === 'rest-on') { NDC3.act.declareRest(nextDayKey(s.day)); return; }
        if (act === 'rest-off') { NDC3.act.cancelRest(nextDayKey(s.day)); return; }
        if (act === 'lazaret') {
            var on = el.dataset.on === '1';
            if (!on || typeof dungeonConfirm !== 'function') { NDC3.act.lazaret(on); return; }
            dungeonConfirm('🏥 Объявить лазарет?', 'Тени не копятся, фракции пороков затаятся. Запас — ' + s.lz.left + ' дн. за сезон; дни тратятся, пока лазарет идёт. Только для болезни или отпуска.').then(function(ok) { if (ok) NDC3.act.lazaret(true); });
            return;
        }
        if (act === 'ob-on') { NDC3.act.obelisk(selH, false); return; }
        if (act === 'ob-claim') { NDC3.act.obelisk(selH, true); return; }
        if (act === 'newmap') {
            var go = function() { selN = null; tacOpen = null; NDC3.act.newMap(); };
            if (typeof dungeonConfirm === 'function') dungeonConfirm('🗺 Начать новую карту?', 'Текущая карта закончится. Перенесётся часть казны, залов, навыков и армии' + (s.done ? '; пороки станут сильнее' : '') + '. Карточки и ранги не меняются.').then(function(ok) { if (ok) go(); }); else go();
            return;
        }
        if (act === 'gather') { NDC3.act.gather(parseInt(el.dataset.from, 10), selH); return; }
        if (act === 'atk') { tacOpen = (tacOpen === n) ? null : n; renderCampaign3(); return; }
        if (act === 'tac') {
            var offer = NDC3.act.offer(selH), pick = el.dataset.i === 'none' ? null : offer[parseInt(el.dataset.i, 10)];
            tacOpen = null; NDC3.act.engage(selH, n, pick); return;
        }
    }
})();
