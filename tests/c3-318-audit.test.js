'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const G = require('../js/state-guards.js');
const S = require('../js/schedule.js');
const A = require('../js/ai-oracle.js');
const app = fs.readFileSync(require.resolve('../js/app.js'), 'utf8');
const mon = '2026-10-05', tue = '2026-10-06', wed = '2026-10-07', sun = '2026-10-11';
const at = day => Date.parse(day + 'T09:00:00Z');
const card = { id: 21, name: 'Чтение', stat: 'int', firstCompletedAt: at(mon), lastCompletedAt: at(mon), streak: 3, rank: 'A', mastery: 1, masteryThreshold: 5 };
function deck(forged, day = tue) {
    const noop = () => {};
    const ctx = {
        FORGED: forged, getThisMondayKey: () => S.mondayOf(ctx.day), day, getMSKDayKey: ts => ts ? S.mskDayFromTs(ts) : ctx.day,
        HERO: { cardHistory: {}, dailySkips: 0 }, STATS: { int: {name: 'Интеллект'} }, bloodOath: null,
        NeuroDeckSchedule: S, ndSched: () => S, findCard: id => forged.find(c => c.id === id),
        esc: s => String(s).replace(/</g,'&lt;'), ndT: noop, haptic: noop, showToast: noop,
        renderCards: noop, renderDashboard: noop, saveGameState: noop, getCardDaysActive: () => 70,
        NeuroDeckC3Data: D, NeuroDeckC3Model: M, ndC3Pend: noop
    };
    ctx.window = ctx;
    const fn = name => {
        const pos = app.indexOf('function ' + name + '(');
        assert.notEqual(pos, -1, name);
        const end = app.indexOf('\n}',pos);
        return app.slice(pos, end + 2);
    };
    vm.runInNewContext([app.match(/var ND_SPHERE_OF_STAT = [^;]+;/)[0],
        ...['ndTraditionSphereCount','ndTraditionsBySphere','ndSparkWeekCount','sparkCard','pickTodayCard','renderTodayPriority','ndCanCrownTradition'].map(fn)].join('\n'), ctx);
    return ctx;
}
test('Все 6 характеристик укрепляют свой город, три физических навыка делят лимит', () => {
    for (const [stat,sp] of Object.entries(D.SPHERE_OF_STAT)) {
        const ctx = deck([{...card,stat,trad:{s:mon}}]);
        const counts = Array.from(ctx.ndTraditionsBySphere());
        assert.deepEqual(counts, D.SPHERES.map(k => +(k===sp)),stat);
        const s = M.newState(tue);
        const before = D.TOWNS.map(id=>M.nodeDefense(s,id));
        M.setTraditions(s,counts);
        assert.deepEqual(D.TOWNS.map((id,i)=>M.nodeDefense(s,id)-before[i]),counts.map(n=>n*10));
    }
    const ctx = deck(['agi','end'].map(stat=>({stat,trad:{s:mon}})));
    assert.equal(ctx.ndTraditionSphereCount('str'),2);
    assert.equal(ctx.ndCanCrownTradition({...card,stat:'str',rank:'S'},tue),false);
});
test('Искра и полное дело в один день закрывают только одну дату недели', () => {
    const c = {...card, schedule:{type:'weekly',target:3},lastCompletedAt:at(tue),spk:{w:mon,n:1,d:tue}};
    const hist = {[mon]:{21:true},[tue]:{21:true}};
    assert.equal(S.isSilentMissOnDay(c,sun,hist),true);
    assert.equal(S.shouldBreakStreak(c,'2026-10-12',hist),true);
    c.spk.d = wed;
    assert.equal(S.isSilentMissOnDay(c,sun,hist),false);
    assert.equal(S.shouldBreakStreak(c,'2026-10-12',hist),false);
});
test('После двух Искр и перезагрузки защищены обе даты, реальный пропуск сохраняется', () => {
    const ctx = deck([{...card}]);
    ctx.sparkCard(null,21); ctx.day=wed; ctx.sparkCard(null,21);
    const c = G.sanitizeCard(ctx.FORGED[0]);
    assert.equal(c.spk.n,2);
    assert.equal(S.isSilentMissOnDay(c,tue,{}),false);
    assert.equal(S.isSilentMissOnDay(c,wed,{}),false);
    assert.equal(S.shouldBreakStreak(c,'2026-10-08',{}),false);
    assert.equal(S.shouldBreakStreak({...c,spk:{w:mon,n:1,d:wed}},'2026-10-08',{}),true);
    c.schedule = {type:'weekly',target:3};
    assert.equal(S.shouldBreakStreak(c,'2026-10-12',{}),false);
});
test('Искра недоступна на выходном, после явного пропуска и в архиве Традиций', () => {
    for (const extra of [{schedule:{type:'days',days:[1]}},{lastFailDay:tue},{trad:{s:mon}}]) {
        const ctx = deck([{...card,...extra}]); ctx.sparkCard(null,21);
        assert.equal(ctx.FORGED[0].spk,undefined);
    }
});
test('Гонец не публикует название полка и подсказывает условие Тризны', () => {
    const s = M.newState(mon);
    s.trzn={h:1,tier:'t2',left:2,name:'Личное имя',cid:21};
    let msg = M.buildBeaconLines(s).join(' ');
    assert.doesNotMatch(msg,/Личное имя|штурмуй/);
    assert.match(msg,/связанн/);
    s.trzn.cid=0;
    assert.match(M.buildBeaconLines(s).join(' '),/Разум/);
});
test('Сбой депеши допускает повтор, параллельные события не дублируют запрос', async t => {
    const old = [global.Telegram,global.localStorage];
    t.after(()=>{[global.Telegram,global.localStorage] = old;});
    const mem = new Map();
    global.Telegram = {WebApp:{initData:'user=1&auth_date=1'}};
    global.localStorage = {getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
    let calls=0;
    const opts = {config:{enabled:true,url:'https://mock.nd'},payload:{day:mon,lines:[]},now:1000000,fetch:async()=>({ok:++calls>1})};
    assert.equal((await A.maybeSendBeacon(opts)).ok,false);
    opts.now+=60000;
    const both = await Promise.all([A.maybeSendBeacon(opts),A.maybeSendBeacon(opts)]);
    assert.equal(both[0].ok,true);
    assert.equal(calls,2);
    assert.equal((await A.maybeSendBeacon(opts)).skipped,'throttled');
});
test('Приоритет не выдаёт пропуск за выполнение и не напоминает о потере замороженной серии', () => {
    const ctx = deck([{...card, lastFailDay:tue},{...card,id:22,spk:{w:mon,n:1,d:tue}}]);
    assert.equal(ctx.pickTodayCard(ctx.FORGED,tue,null,{}).card.id,22);
    assert.doesNotMatch(ctx.renderTodayPriority(),/под угрозой/);
    ctx.FORGED.pop();
    assert.doesNotMatch(ctx.renderTodayPriority(),/День закрыт|complete-card/);
    ctx.FORGED[0].trad={s:mon};
    assert.doesNotMatch(ctx.renderTodayPriority(),/все 1 карточек|complete-card/);
});
