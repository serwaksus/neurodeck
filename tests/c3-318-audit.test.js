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
        ...['ndTraditionSphereCount','ndTraditionsBySphere','ndSparkWeekCount','ndGuardDay','sparkCard','pickTodayCard','renderTodayPriority','ndCanCrownTradition'].map(fn)].join('\n'), ctx);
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

test('Показанные ходы совпадают с фактом для 6 статов, 12 рангов, лимита, возвращения и плена', () => {
    const base = M.newState(mon);
    let trials = 0;
    for (const [stat, sphere] of Object.entries(D.SPHERE_OF_STAT)) for (const rank of D.RANKS)
    for (const idle of [0,D.C.COMEBACK_IDLE]) for (const captive of [false,true]) for (let n=0;n<=D.C.AP_CAP_DAY;n++) {
        const s=structuredClone(base);
        const h=D.SPHERES.indexOf(sphere);
        s.idle=idle;
        if (captive) s.cap={h,n:12,rt:[12,15],left:2,st:0,to:(h+1)%4};
        const recipient=captive?(h+1)%4:h;
        s.apDay[recipient]=n;
        const deed={kind:'habit',sphere,rank,cardId:21};
        const before=M.stateHash(s), balance=s.ap.slice(), expected=M.previewDeed(s,deed);
        assert.equal(before,M.stateHash(s));
        assert.equal(expected.hero,recipient,stat);
        const gain=Math.min(6-n,(idle?2:1)*(1+M.rankBonus(rank)));
        assert.equal(expected.gained,gain);
        const result=M.applyDeed(s,deed);
        assert.equal(result.gained,expected.gained);
        balance[recipient]+=gain;
        assert.deepEqual(s.ap,balance);
        trials++;
    }
    assert.equal(trials,2016);
});
test('Атлас показывает только достижимые узлы, переход оплачивается ровно по подсказке', t => {
    let labels=0, trials=0;
    const base=M.newState(mon);
    for(const explored of [false,true]) for (let h=0;h<4;h++) for (const n of D.NODES) {
        const s=structuredClone(base);
        s.heroes[h].node=n.id;
        if (explored) { s.seen='1'.repeat(D.NODES.length); s.own=s.seen; }
        else M.markSeen(s);
        for (let ap=0;ap<=6;ap++) {
            s.ap[h]=ap;
            const before=M.stateHash(s), costs=M.reachableNodes(s,h);
            assert.equal(M.stateHash(s),before);
            trials++;
            for (const [key,cost] of Object.entries(costs)) {
                const dest=Number(key), x=structuredClone(s);
                const r=M.travel(x,h,dest);
                assert.ok(cost>0 && cost<=ap);
                assert.equal(x.heroes[h].node,dest);
                assert.equal(ap-x.ap[h],cost);
                assert.ok(r.moved.every(id=>s.seen[id]==='1'));
                assert.ok(['arrived','event'].includes(r.stopped));
                labels++;
            }
        }
    }
    t.diagnostic('Матрица карты · состояний '+trials+', подтверждённых переходов '+labels);
    assert.equal(trials,1848);
    assert.ok(labels>1000);
    base.ap[0]=6;
    assert.ok(Object.keys(M.reachableNodes(base,0)).length>0);
    assert.deepEqual(M.reachableNodes(base,0,()=>false),{});
    base.st=['camp','normal','normal','normal'];
    assert.deepEqual(M.reachableNodes(base,0),{});
    delete base.st;
    base.cap={h:0,n:12,rt:[12,15],left:2,st:0,to:1};
    assert.deepEqual(M.reachableNodes(base,0),{});
    delete base.cap; base.done=true;
    assert.deepEqual(M.reachableNodes(base,0),{});
});
test('Главная карточка показывает получателя и остаток лимита, якорь остаётся текстом', () => {
    const ctx=deck([{...card,cue:'<кофе>',rank:'SSS'}]);
    const s=M.newState(tue);
    s.cap={h:1,n:12,rt:[12,15],left:2,st:0,to:3};
    s.apDay[3]=5;
    ctx.NDC3={getState:()=>s};
    ctx.ndArtImg=(id)=>'<img src="'+id+'">';
    const before=M.stateHash(s), html=ctx.renderTodayPriority();
    assert.match(html,/Посол\s+\+1 ОД/);
    assert.match(html,/c3-hero-ties/);
    assert.doesNotMatch(html,/<кофе>|до повышения/);
    assert.match(html,/&lt;кофе/);
    assert.equal(before,M.stateHash(s));
    s.apDay[3]=6;
    assert.match(ctx.renderTodayPriority(),/лимит ОД/);
});
test('Искра в понедельник не стирает защиту субботы и воскресенья', () => {
    const ctx = deck([{...card,lastCompletedAt:at('2026-10-09')}]);
    for (const day of ['2026-10-10',sun,'2026-10-12']) {
        ctx.day=day; ctx.sparkCard(null,21);
    }
    const c=G.sanitizeCard(ctx.FORGED[0]);
    assert.deepEqual(c.guardDays.sort(),['2026-10-10',sun]);
    assert.equal(c.spk.n,1);
    assert.equal(S.shouldBreakStreak(c,'2026-10-13',{}),false);
    assert.equal(S.shouldBreakStreak(c,'2026-10-14',{}),true);
});
test('Щит переживает полночь, не создаёт выполнений и не заменяет другие обязанности', () => {
    const ctx = deck([{...card}]);
    Object.assign(ctx,{updateHeroUI(){},renderStatsView(){},onBloodOathSkip(){}});
    ctx.HERO.streakShields=1;
    vm.runInNewContext(app.slice(app.indexOf('function failCard('),app.indexOf('function undoSkip(')),ctx);
    ctx.failCard(null,21);
    assert.equal(ctx.HERO.streakShields,0);
    const c=G.sanitizeCard(ctx.FORGED[0]);
    assert.equal(S.shouldBreakStreak(c,wed,{}),false);
    assert.equal(S.shouldBreakStreak(c,'2026-10-08',{}),true);
    assert.equal(S.isDoneOnDay(c,tue,{}),false);
    c.schedule={type:'weekly',target:2};
    assert.equal(S.shouldBreakStreak(c,'2026-10-12',{}),false);
    assert.equal(S.weekDoneCount(c,tue,{}),1);
    assert.deepEqual(G.sanitizeCard({...c,guardDays:[{},null,tue,tue,'2026-02-31']}).guardDays,[tue]);
});
test('Досрочная коронация невозможна за счёт выходных или перевыполнения одной недели', () => {
    const c = {...card,rank:'S',schedule:{type:'days',days:[1]}};
    const ctx=deck([c],sun);
    const mark=days=>{ctx.HERO.cardHistory=Object.fromEntries(days.map(day=>[day,{21:true}]));};
    mark([tue,wed,'2026-10-08','2026-10-09']);
    assert.equal(ctx.ndCanCrownTradition(c,sun),false);
    mark([mon,'2026-09-28','2026-09-21','2026-09-14']);
    assert.equal(ctx.ndCanCrownTradition(c,sun),true);
    c.schedule={type:'weekly',target:1};
    mark([mon,tue,wed,sun]);
    assert.equal(ctx.ndCanCrownTradition(c,sun),false);
});
test('Срок Короны фиксируется при падении пятого логова, даже если новую карту открыли позже', () => {
    for (const final of [D.LAIR,D.FACTIONS[3].bastion]) for (const week of [12,13]) {
        const s=M.newState(sun);
        s.wk=week-1;
        s.lw=Array(s.wk).fill(4);
        for (const id of [D.LAIR,...D.FACTIONS.map(f=>f.bastion)]) {
            if (id!==final) s.own=s.own.slice(0,id)+'1'+s.own.slice(id+1);
        }
        s.heroes[0].node=final===D.LAIR?7:D.EDGES.flatMap(e=>e.includes(final)?e:[]).find(n=>n!==final && n!==D.LAIR);
        s.heroes[0].army={t1:2000,t3:0,t5:0};s.ap[0]=8;
        assert.equal(M.engage(s,0,final).win,true);
        assert.equal(s.done,true);
        const saved=G.sanitizeC3(JSON.parse(JSON.stringify(s)));
        M.dayEnd(saved,'2026-10-12',{});M.weekEnd(saved);
        const next=M.newMap(G.sanitizeC3(saved));
        assert.equal(next.hof[0].wk,week);
        assert.equal(next.hof[0].d,sun);
        assert.equal(next.hof[0].ct,week===12?1:undefined);
        assert.equal(next.day,'2026-10-12');
        assert.equal(next.victory,undefined);
        assert.ok(next.gh.lw.length<=D.C.SEASON_WEEKS);
    }
});
