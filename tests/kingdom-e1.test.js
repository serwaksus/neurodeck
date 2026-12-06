'use strict';
// Геймплей 3.5, Э1 «Королевство» — приёмка П1.3 (единая казна с потолком), П1.4 (заморозка 2.0 при смене суток), П1.6 (чистый старт v6 → v7),
// а также ключи вызова Поверенных Тьмы и сигнал «дело → ход». Спецификация: docs/plan/GAMEPLAY-3.5-SPEC.md, раздел Э1.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const SG = require('../js/state-guards.js');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const R = require('../js/campaign3/c3-runtime.js');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const DAY = '2026-11-09'; // понедельник
const fresh = () => M.newState(DAY);

function env(over) {
    const calls = { save: 0, render: 0, toasts: [], signals: [], backups: [], quests: [], weekly: 0 };
    const e = Object.assign({
        getFlag: () => true, dayKey: () => DAY, cardsBySphere: () => [1, 1, 1, 1], sphereRanks: () => [],
        sanitize: (raw) => SG.sanitizeC3(raw), save: () => { calls.save++; }, render: () => { calls.render++; }, toast: (t, b) => calls.toasts.push(t + ' | ' + b),
        signal: (t) => calls.signals.push(t), backup: (raw) => calls.backups.push(JSON.parse(JSON.stringify(raw))), quest: (c, n) => calls.quests.push(c + ':' + n), weekly: () => { calls.weekly++; },
    }, over || {});
    return { e, calls };
}

// ---------------------------------------------------------------- П1.3: единая казна
test('П1.3 казна: 11-е золото дня из дел не зачисляется, dayEnd обнуляет счётчик', () => {
    const s = fresh(), g0 = s.res.g;
    assert.equal(D.C.DEED_GOLD_CAP_DAY, 10);
    for (let i = 0; i < 10; i++) assert.equal(M.addDeedGold(s, 1), 1, 'золото №' + (i + 1));
    assert.equal(M.addDeedGold(s, 1), 0, '11-е золото дня не зачисляется');
    assert.equal(M.addDeedGold(s, 25), 0, 'награда квеста сверх потолка не зачисляется');
    assert.equal(s.res.g, g0 + 10); assert.equal(s.gd, 10); assert.equal(M.deedGoldLeft(s), 0);
    M.dayEnd(s, '2026-11-10', { silent: [0, 0, 0, 0], honest: [0, 0, 0, 0], overdue: [0, 0, 0, 0] });
    assert.equal(s.gd, 0, 'dayEnd обнуляет gd');
    assert.equal(M.addDeedGold(s, 25), 10, 'на новый день потолок снова 10: крупная награда режется до остатка');
    assert.equal(s.gd, 10);
});

test('П1.3 казна: частичное зачисление, мусор и отрицательные суммы', () => {
    const s = fresh(), g0 = s.res.g;
    assert.equal(M.addDeedGold(s, 7), 7);
    assert.equal(M.addDeedGold(s, 7), 3, 'добирает только до потолка');
    [0, -5, NaN, 'x', null, undefined, 0.4].forEach((v) => assert.equal(M.addDeedGold(s, v), 0, String(v)));
    assert.equal(s.res.g, g0 + 10);
});

test('П1.3 казна: списание не уводит казну ниже 0 и не трогает потолок дня', () => {
    const s = fresh(); s.res.g = 30;
    assert.equal(M.spendGold(s, 50), 30, 'переролл события за 50 при казне 30 забирает всё, что есть');
    assert.equal(s.res.g, 0);
    assert.equal(M.spendGold(s, 1), 0, 'штраф при пустой казне');
    assert.equal(s.res.g, 0);
    [0, -3, NaN, 'x'].forEach((v) => assert.equal(M.spendGold(s, v), 0, String(v)));
    assert.equal(s.gd, 0, 'списания не едят потолок дел');
});

test('П1.3 рантайм: onGold / onSpend ведут казну кампании; золото не даёт ходов (инвариант C4)', () => {
    const { e } = env(); const c3 = R.create(e);
    const s = c3.ensure(), g0 = s.res.g, ap0 = s.ap.slice();
    assert.equal(c3.onGold(4), 4); assert.equal(c3.onGold(20), 6); assert.equal(c3.onGold(1), 0);
    assert.equal(s.res.g, g0 + 10);
    assert.equal(c3.onSpend(3), 3); assert.equal(s.res.g, g0 + 7);
    assert.equal(c3.onSpend(1e6), g0 + 7); assert.equal(s.res.g, 0);
    assert.deepEqual(s.ap, ap0, 'ходы дают только дела');
});

test('П1.3 app.js: золото и штрафы идут через единую казну, а не в HERO.gold', () => {
    const fn = (name) => { const i = app.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return app.slice(i, app.indexOf('\nfunction ', i + 10)); };
    assert.ok(/if \(ndC3On\(\)\) ndGold\(n\); else \{/.test(fn('goldGain')), 'goldGain → казна кампании');
    assert.ok(fn('goldGain').includes("dqProgress('gold', n)"), 'счётчик квестов считает номинал');
    ['applySilentMisses', 'failCard', 'expireGhostTasks', 'checkGoalDeadlines', 'rerollDailyEvent', 'checkDailyGoldGoal'].forEach((name) => {
        assert.ok(/ndGold\(/.test(fn(name)), name + ' работает с единой казной');
    });
    assert.ok(/function ndGold\(d\) \{ if \(ndC3On\(\)\) ndC3Pend\(d > 0 \? 'onGold' : 'onSpend', Math\.abs\(d\)\); else HERO\.gold = Math\.max\(0, \(HERO\.gold \|\| 0\) \+ d\); \}/.test(app), 'ndGold: режим «Королевство» не меняет HERO.gold');
});

// ---------------------------------------------------------------- П1.4: заморозка 2.0 при смене суток и понедельника
function extractFn(name) {
    const start = app.indexOf('function ' + name + '(');
    assert.ok(start >= 0, 'нет функции ' + name);
    let depth = 0, end = -1;
    for (let i = app.indexOf('{', start); i < app.length; i++) {
        if (app[i] === '{') depth++;
        else if (app[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    return app.slice(start, end + 1);
}
// Прогоняет настоящий checkDailyReset в песочнице: всё, чего нет в scope, — шпион (считает вызовы, возвращает нейтральное значение).
function runDailyReset(kingdom) {
    const calls = {};
    const state20 = { // состояние «Твердынь 2.0», которое смена суток в «Королевстве» менять не должна
        siege: { week: 7, wkSkips: 2, wkHonest: 1, wkTaskFails: 3, assaultDay: '2026-11-08', approach: 'sap', retriedThisWeek: true, lastResult: null },
        season: { num: 2, start: '2026-08-01' }, TECH_ACTIVES: { rush: 1 },
        HERO: { gold: 321, scouts: { ready: '2026-01-01' }, dailyCompletions: 2, dailySkips: 0, consecutivePerfectDays: 1, streakShields: 0 },
    };
    const snap = () => JSON.stringify({ siege: state20.siege, season: state20.season, TECH_ACTIVES: state20.TECH_ACTIVES, gold: state20.HERO.gold, scouts: state20.HERO.scouts }); // дневные счётчики героя — не 2.0
    const before = snap();
    const vars = Object.assign({
        lastDayReset: '2026-11-08', lastWeekReset: '2026-11-02', dailyEvent: null, FORGED: [], TASKS: [], GOALS: [], STATS: { wil: { value: 10 } }, STREAK_MILESTONES: [],
        window: { innerWidth: 390, innerHeight: 844 },
        ndC3On: () => kingdom,
        getMSKDayKey: (ts) => (ts === undefined ? DAY : '2026-11-08'), getThisMondayKey: () => DAY,
        daysBetween: () => 1, rollDailyEvent: () => ({ id: 'quiet', icon: '🌙', name: 'Тихий день', text: '' }),
        strongholdsDailyTick: () => { calls.strongholdsDailyTick = (calls.strongholdsDailyTick || 0) + 1; return { income: 5, upkeep: 1, paid: true, ruined: [] }; },
        techDailyTick: () => { calls.techDailyTick = (calls.techDailyTick || 0) + 1; return { pts: 0 }; },
        checkRevolts: () => { calls.checkRevolts = (calls.checkRevolts || 0) + 1; return null; },
        scoutFresh: () => null, seasonEndDate: () => '2026-12-31', techWrathWeekReduction: () => 0,
    }, state20);
    const spy = (name) => function() { calls[name] = (calls[name] || 0) + 1; return undefined; };
    const scope = new Proxy(vars, {
        has: (t, k) => typeof k === 'string' && !(k in globalThis),
        get: (t, k) => { if (k === Symbol.unscopables) return undefined; if (!(k in t)) t[k] = spy(k); return t[k]; },
        set: (t, k, v) => { t[k] = v; return true; },
    });
    new Function('scope', 'with (scope) { ' + extractFn('checkDailyReset') + '\ncheckDailyReset(); }')(scope);
    return { calls, changed: snap() !== before, state20, vars };
}
const TICKS_20 = ['strongholdsDailyTick', 'resolveProvinceOrder', 'techDailyTick', 'checkRevolts', 'ensureSeason', 'checkStorm', 'recalcHirePool', 'runWeeklySiege'];

test('П1.4 «Королевство»: смена суток и понедельника не вызывает тики 2.0 и не меняет её состояние', () => {
    const r = runDailyReset(true);
    TICKS_20.forEach((name) => assert.equal(r.calls[name] || 0, 0, name + ' не должен вызываться в режиме «Королевство»'));
    assert.equal(r.changed, false, 'осада, сезон, приказы, казна 2.0 и разведка — как были: ' + JSON.stringify(r.state20));
    assert.equal(r.vars.lastDayReset, DAY, 'сутки всё равно закрыты');
    assert.equal(r.vars.lastWeekReset, DAY, 'неделя всё равно сменилась');
    assert.ok(r.calls.applySilentMisses >= 1, 'итоги вчерашнего дня (молчание → тени пороков) считаются');
    assert.ok(r.calls.expireGhostTasks >= 1, 'просроченные задачи считаются');
});

test('П1.4 режим наследия (nd_c3=0): та же смена суток ведёт 2.0 как раньше — харнесс действительно видит тики', () => {
    const r = runDailyReset(false);
    TICKS_20.forEach((name) => assert.ok((r.calls[name] || 0) >= 1, name + ' должен вызываться в режиме наследия'));
    assert.equal(r.changed, true);
    assert.equal(r.state20.siege.assaultDay, null, 'новый день — новый штурм');
    assert.equal(r.state20.siege.wkSkips, 0, 'понедельник обнуляет гнев недели');
    assert.equal(r.state20.siege.approach, 'assault');
    assert.equal(r.state20.HERO.scouts, null, 'истёкшая тень разведки сброшена');
});

test('П1.4 интерфейс: вкладка 2.0 не рисуется, шапка 2.0 не обновляется', () => {
    const sh = fs.readFileSync(path.join(root, 'js', 'ui', 'strongholds.js'), 'utf8');
    const head = sh.slice(sh.indexOf('function renderStrongholds() {'), sh.indexOf('ensureStrongholdState();', sh.indexOf('function renderStrongholds() {')));
    assert.ok(/ndC3On\(\)\) \{ if \(typeof renderCampaign3 === 'function'\) renderCampaign3\(\); return; \}/.test(head), 'renderStrongholds выходит до работы с состоянием 2.0');
    const prog = extractFn('updateStrongholdProgress');
    assert.ok(prog.indexOf('if (ndC3On()) return;') < prog.indexOf("getElementById('siegePill')"), 'осадная плашка и сезон 2.0 в шапке не трогаются');
    const css = fs.readFileSync(path.join(root, 'css', 'campaign3.css'), 'utf8');
    assert.ok(/html\.nd-kingdom #strongholdsRoot, html\.nd-kingdom #siegePill \{ display: none !important; \}/.test(css));
    assert.ok(app.indexOf("shardEl.textContent = '💰 ' + ndGoldNow();") > 0, 'рюкзак показывает казну, а не HERO.gold');
    assert.ok(app.indexOf('if (!ndC3On()) weatherMorningBrief();') > 0, 'утренний тост «Погода недели» 2.0 в «Королевстве» не показывается');
    assert.ok(extractFn('completeTask').indexOf("if (!_ok && !ndC3On()) { showToast('🔥 Мятеж ещё бушует'") > 0, 'старая задача «Восстание» в «Королевстве» закрывается как обычная (строить в 2.0 уже нельзя)');
    assert.ok(!/c3Section|c3ToggleBtn|toggle-c3/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8') + app), 'переключатель «Кампания 3.0 (бета)» убран');
});

// ---------------------------------------------------------------- П1.6: чистый старт v6 → v7
function sampleV6() { // образец состояния кампании до Э1: та же форма, но v: 6 и без полей gd / bk
    const s = JSON.parse(JSON.stringify(fresh()));
    s.v = 6; delete s.gd; delete s.bk;
    s.res.g = 480; s.wk = 5; s.mp = 2; s.heroes[0].lvl = 4; s.heroes[0].army.t1 = 60; s.own = s.own.slice(0, 1) + '1' + s.own.slice(2); s.towns[0].hall = 2;
    return s;
}

test('П1.6 sanitizeC3: принимает только v7 (+ gd, bk, ленивый nw), v6 отвергает', () => {
    assert.equal(SG.sanitizeC3(sampleV6()), null);
    const s = fresh(); s.gd = 99; s.bk = 99; s.nw = 1;
    const o = SG.sanitizeC3(JSON.parse(JSON.stringify(s)));
    assert.equal(o.v, 7); assert.equal(o.gd, 10); assert.equal(o.bk, 11); assert.equal(o.nw, 1);
    const plain = SG.sanitizeC3(JSON.parse(JSON.stringify(fresh())));
    assert.equal('nw' in plain, false, 'nw — ленивое поле: без него раундтрип байт-стабилен');
    assert.equal(JSON.stringify(plain), JSON.stringify(fresh()));
    assert.equal(SG.sanitizeC3(Object.assign(JSON.parse(JSON.stringify(fresh())), { nw: 'да' })).nw, undefined);
});

test('П1.6 миграция: сейв с c3.v = 6 даёт свежую карту v7 с бонусами наследия, копия v6 записана один раз', () => {
    const legacy = { stats: { str: { value: 40 }, int: { value: 40 }, wil: { value: 40 }, cha: { value: 40 } }, captured: 12, units: { t1: 50, t3: 10 }, bosses: 2, seasonNum: 3, throne: 1, ascension: 0 };
    const { e, calls } = env({ legacySource: () => legacy });
    const c3 = R.create(e);
    const old = sampleV6(), oldJson = JSON.stringify(old);
    assert.equal(c3.load(old), false, 'v6 не загружается как есть');
    assert.equal(JSON.stringify(old), oldJson, 'образец не мутируется');
    assert.equal(calls.backups.length, 1); assert.equal(JSON.stringify(calls.backups[0]), oldJson, 'в копии — состояние v6 целиком');
    assert.equal(c3.getState(), null, 'прежняя карта не перенесена');
    const s = c3.ensure();
    assert.equal(s.v, 7); assert.equal(s.gd, 0); assert.equal(s.bk, 0); assert.equal(s.wk, 0); assert.equal(s.mp, 1);
    assert.equal(s.nw, 1, 'один раз показать «Новая кампания»');
    const lg = M.legacyFromV14(legacy);
    assert.deepEqual(s.lg, lg, 'бонусы наследия 2.0 начислены заново (§9 Д1)');
    assert.equal(JSON.stringify(Object.assign({}, s, { nw: undefined })), JSON.stringify(M.newState(DAY, lg)), 'это ровно newState с наследием');
    assert.notEqual(s.res.g, 480, 'казна прежней кампании не перенесена');
    assert.ok(SG.sanitizeC3(JSON.parse(JSON.stringify(s))), 'новое состояние проходит санитайзер');
    c3.act.intro();
    assert.equal('nw' in c3.getState(), false, 'карточка закрыта — флаг снят');
    assert.equal(c3.load(JSON.parse(JSON.stringify(c3.getState()))), true, 'v7 дальше грузится обычным путём');
    assert.equal(calls.backups.length, 1, 'повторной копии нет');
});

test('П1.6 boot: отложенный сейв v6 → свежая карта сохраняется сразу; вчерашние срывы на неё не переносятся', () => {
    let stash = sampleV6();
    const early = [['onSilentMisses', [2, 0, 0, 0]], ['onTaskOverdue', [0, 1, 0, 0]], ['onSpend', 3], ['onGold', 4]];
    const { e, calls } = env({ takeStash: () => { const r = stash; stash = undefined; return r; }, takeEarly: () => early });
    const c3 = R.create(e);
    c3.boot();
    const s = c3.getState();
    assert.equal(s.v, 7); assert.equal(calls.backups.length, 1);
    assert.deepEqual(s.pend, { s: [0, 0, 0, 0], h: [0, 0, 0, 0], o: [0, 0, 0, 0] }, 'молчание и просрочки прошлой карты не дают теней новой');
    assert.equal(s.res.g, M.newState(DAY).res.g + 4, 'утреннее золото зачислено, штраф прошлой карты — нет');
    assert.ok(calls.save >= 1, 'свежая карта сразу в сейве');
    assert.ok(calls.render >= 1);
});

test('П1.6 boot: сейв v7 продолжается как был — срывы суток и золото утра применяются', () => {
    const saved = JSON.parse(JSON.stringify(M.newState('2026-11-08'))); saved.res.g = 50; saved.gd = 9;
    let stash = saved;
    const { e, calls } = env({ takeStash: () => { const r = stash; stash = undefined; return r; }, takeEarly: () => [['onSilentMisses', [1, 0, 0, 0]], ['onSpend', 2], ['onGold', 3]] });
    const c3 = R.create(e);
    c3.boot();
    const s = c3.getState();
    assert.equal(calls.backups.length, 0); assert.equal('nw' in s, false);
    assert.equal(s.day, DAY, 'сутки закрыты до сегодня');
    assert.equal(s.gd, 3, 'потолок обнулён на смене суток, утреннее золото легло в новый день');
    assert.ok(s.fac[0].sh.some((v) => v > 0), 'вчерашнее молчание сферы «Тело» стало тенью её фракции');
});

test('П1.6 browserEnv.backup: ключ nd_c3_backup_v6 пишется один раз и не перезаписывается', () => {
    const store = {};
    const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }, location: { search: '' } };
    const be = R.browserEnv(w);
    assert.equal(R.BACKUP_KEY, 'nd_c3_backup_v6');
    be.backup({ v: 6, res: { g: 1 } });
    be.backup({ v: 6, res: { g: 2 } });
    assert.equal(JSON.parse(store.nd_c3_backup_v6).res.g, 1, 'первая копия цела');
    const broken = R.browserEnv({ localStorage: { getItem: () => { throw new Error('quota'); }, setItem: () => { throw new Error('quota'); } }, location: { search: '' } });
    assert.doesNotThrow(() => broken.backup({ v: 6 }), 'недоступное хранилище не роняет загрузку');
});

// ---------------------------------------------------------------- Боссы у логов и сигнал «дело → ход»
test('ключ вызова: оплот фракции и Цитадель дают по ключу, застава — нет; ключи переходят на новую карту', () => {
    const s = fresh();
    const bastion = D.FACTIONS[0].bastion, start = s.heroes[0].node;
    const near = M.ADJ[bastion][0];
    s.heroes[0].node = near; s.heroes[0].army = { t1: 5000, t3: 500, t5: 100 }; s.ap[0] = 6;
    s.seen = '1'.repeat(s.seen.length);
    const r = M.engage(s, 0, bastion, null);
    assert.equal(r.ok && r.win, true, JSON.stringify(r));
    assert.equal(s.bk, 1, 'взятый оплот даёт ключ');
    const camp = D.NODES.find((n) => n.type === 'camp' && M.isHostile(s, n.id));
    if (camp) { s.heroes[1].node = M.ADJ[camp.id][0]; s.heroes[1].army = { t1: 5000, t3: 500, t5: 100 }; s.ap[1] = 6; const rc = M.engage(s, 1, camp.id, null); if (rc.ok && rc.win) assert.equal(s.bk, 1, 'застава нейтралов ключа не даёт'); }
    assert.deepEqual(M.bossKeyUse(s), { ok: true, left: 0 });
    assert.deepEqual(M.bossKeyUse(s), { ok: false, reason: 'nokey' });
    s.bk = 3; s.gd = 4;
    const n = M.newMap(s);
    assert.equal(n.bk, 3, 'ключи переносятся на новую карту');
    assert.ok(start >= 0);
});

test('вызов Поверенного: без ключа вызова нет; ключ тратится только на нового босса; активный продолжается бесплатно', () => {
    const boss = { active: null, next: { num: 1, name: 'Сборщик' }, phase: 0, canToday: true, accepted: false, defeated: [], total: 11 };
    const started = [];
    const { e, calls } = env({ bossInfo: () => boss, bossStart: (num) => { started.push(num); boss.active = { num, name: 'Сборщик' }; boss.canToday = false; boss.accepted = true; return { name: 'Сборщик', label: 'Выполнить 3 карт. за день' }; } });
    const c3 = R.create(e); const s = c3.ensure();
    assert.deepEqual(c3.act.boss(), { ok: false, reason: 'nokey' }, 'без ключа вызова нет');
    assert.deepEqual(started, []);
    s.bk = 2;
    assert.deepEqual(c3.act.boss(), { ok: true, num: 1, key: true });
    assert.equal(s.bk, 1, 'новый босс стоит один ключ');
    assert.ok(calls.toasts.some((t) => /Вызов принят/.test(t)));
    assert.deepEqual(c3.act.boss(), { ok: false, reason: 'day' }, 'один вызов в сутки');
    boss.canToday = true; boss.accepted = false; // следующий день, босс всё ещё активен
    assert.deepEqual(c3.act.boss(), { ok: true, num: 1, key: false });
    assert.equal(s.bk, 1, 'продолжение активного босса ключ не тратит');
    boss.active = null; boss.next = null; boss.canToday = true;
    assert.deepEqual(c3.act.boss(), { ok: false, reason: 'none' }, 'все повержены — ключ не сгорает');
    assert.equal(s.bk, 1);
});

test('сигнал «дело → ход»: герой, счёт ходов и ресурс; предел — отдельным текстом; одна строка на дело', () => {
    const { e, calls } = env(); const c3 = R.create(e); c3.ensure();
    c3.onDeed({ kind: 'habit', stat: 'str', rank: 'C' });
    assert.equal(calls.signals.length, 1);
    assert.match(calls.signals[0], /^⚔ Воитель: \+\d ход(а|ов)? \(\d\/6 сегодня\) · \+1 ⚒ Сталь$/);
    assert.equal(calls.toasts.length, 0, 'отдельного тоста кампании на дело нет');
    for (let i = 0; i < 8; i++) c3.onDeed({ kind: 'habit', stat: 'str', rank: 'C' });
    assert.equal(calls.signals[calls.signals.length - 1], 'Воитель: предел ходов на сегодня (6/6)');
    assert.equal(c3.getState().apDay[0], 6);
    const mv = c3.moves();
    assert.deepEqual(mv.day, [6, 0, 0, 0]); assert.equal(mv.left, 6);
    for (let i = 0; i < 6; i++) c3.onDeed({ kind: 'task', sphere: 'mind' });
    assert.equal(calls.signals[calls.signals.length - 1], 'Задачи: предел ходов на сегодня (5/5)');
    assert.match(c3.txt('tile'), /Королевство<\/span><b>\d+<\/b><em>ход(а|ов)?<\/em>/);
    assert.match(c3.txt('ret'), /^💰 Казна: \d+ · 🗺 Логова: 0\/5$/);
});

test('сигнал: хвост про потолок казны появляется, только когда потолок срезал золото дела', () => {
    const { e } = env(); const c3 = R.create(e); c3.ensure();
    c3.onDeed({ kind: 'habit', stat: 'int', rank: 'C' }); c3.onGold(1);
    assert.equal(c3.goldNote(), '');
    c3.onGold(9);
    c3.onDeed({ kind: 'habit', stat: 'int', rank: 'C' }); c3.onGold(2);
    assert.equal(c3.goldNote(), ' · в казну +0 из 2 💰 (предел дня 10)');
});

test('задания дня: найм, стройка и штурм кампании двигают счётчики квестов', () => {
    const { e, calls } = env(); const c3 = R.create(e); const s = c3.ensure();
    s.res.g = 5000; s.res.st = 500; s.res.kn = 500; s.res.wl = 500; s.res.in = 500;
    const r = c3.act.hire(0, 't1', 2);
    if (r.ok) assert.ok(calls.quests.includes('hire:2'));
    const h = c3.act.hall(0);
    if (h.ok) assert.ok(calls.quests.includes('build:1'));
    assert.ok(r.ok || h.ok, 'хотя бы одно действие в родном городе доступно: ' + JSON.stringify([r, h]));
});

// ---------------------------------------------------------------- Аудит 2026-12-06: регрессионные проверки Э1 + storage.js
test('аудит: storage.js не теряет __ndC3Raw при saveGameState/экспорте до NDC3.boot()', () => {
    const st = fs.readFileSync(path.join(root, 'js', 'storage.js'), 'utf8');
    const hits = st.match(/NDC3\.serialize\(\)\)\s*\|\|\s*window\.__ndC3Raw/g) || [];
    assert.equal(hits.length, 2, 'оба пути сериализации (saveGameState и экспорт) откатываются на window.__ndC3Raw, если NDC3.serialize() ещё undefined');
});

test('аудит: в Королевстве события дня 2.0 (caravan/wanderer/reroll 50💰) не сжигают дневной кап и не тратят казну; дельта недели использует ndGoldNow()', () => {
    const r = runDailyReset(true);
    assert.equal(r.vars.dailyEvent, null, 'в режиме Королевства dailyEvent 2.0 не выкатывается');
    assert.ok(/function rerollDailyEvent\([\s\S]*?if \(ndC3On\(\) \|\| !dailyEvent\) return;/.test(app), 'rerollDailyEvent заблокирован в Королевстве');
    assert.ok(/if \(dailyEvent && !ndC3On\(\)\)/.test(app), 'чип и кнопка реролла 2.0 скрыты на дашборде в Королевстве');
    assert.ok(/function ndDeedGoldLeft\(\)/.test(app) && /function ndGoldCredit\(/.test(app), 'хелперы честного показа остатка капа золота на месте');
    assert.ok(/предела дня|предел дня/.test(extractFn('claimTaskChest')) && /предел дня/.test(extractFn('completeDailyQuest')), 'сундук задачи и квест дня честно сообщают о срезе капом 10/день');
    assert.ok(/typeof ndGoldNow === 'function'/.test(extractFn('weeklyDeltaHtml')) && /typeof ndGoldNow === 'function'/.test(extractFn('saveWeeklySnapshot')), 'дельта дайджеста недели опирается на ndGoldNow()');
});
