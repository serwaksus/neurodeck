'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const R = require('../js/campaign3/c3-runtime.js');
const SG = require('../js/state-guards.js');

const day = '2026-10-05';
const fresh = () => M.newState(day);
const work = (s,h=0,kind='habit') => M.applyDeed(s,{kind,sphere:D.SPHERES[h],rank:'B',cardId:100+h});
function own(s,n,code='1') {
  s.own = s.own.slice(0,n) + code + s.own.slice(n+1);
  s.gar[n] = code === '1' ? 0 : 55;
  M.markSeen(s);
}
function aim(s,h=0) {
  s.heroes[h].node = D.TOWNS[h]+1;
  s.heroes[h].army.t1 = 36;
  s.ap[h] = 3;
  M.markSeen(s);
}
function twoDays(s,hs) {
  for (const h of hs) { own(s,h*8+2); work(s,h); }
  M.dayEnd(s,'2026-10-06');
  for (const h of hs) work(s,h);
}

test('3.20 · дело до захвата шахты считается один раз, пропуски и сохранение не обнуляют его', () => {
  const s=fresh();
  work(s); work(s);
  assert.equal(s.rd,undefined);
  aim(s);
  assert.equal(M.engage(s,0,2).win,true);
  assert.equal(M.frontier(s,0).days,1);
  work(s); work(s,0,'task');
  const copy=SG.sanitizeC3(JSON.parse(JSON.stringify(s)));
  assert.equal(copy.rdm,1);
  work(copy);
  assert.equal(copy.rd[0],1);
  assert.equal(M.buildFrontier(copy,0,'road').ok,false);
  M.dayEnd(copy,'2026-10-06');
  M.dayEnd(copy,'2026-10-07');
  assert.equal(M.frontier(copy,0).today,false);
  work(copy,1); work(copy,0,'spark'); M.applyPomodoro(copy,'body');
  assert.equal(copy.rd[0],1);
  copy.apDay[0]=D.C.AP_CAP_DAY;
  const before=copy.ap.slice();
  assert.equal(work(copy).gained,0);
  assert.ok(M.frontier(copy,0).ready);
  assert.equal(M.buildFrontier(copy,0,'x').ok,false);
  assert.ok(M.buildFrontier(copy,0,'road').ok);
  assert.equal(M.buildFrontier(copy,0,'watch').ok,false);
  assert.deepEqual(copy.ap,before);
});

test('3.20 · тракт и межгород меняют только путь героя, земля, туман и ОД сохраняют правила', () => {
  const s=fresh(), graph=JSON.stringify(M.ADJ);
  twoDays(s,[0,1]); own(s,4);
  s.ev=[];
  const base=M.shortestPath(0,4,s).cost;
  assert.equal(base,3);
  assert.equal(M.buildFrontier(s,0,'road').ok,true);
  assert.equal(M.buildFrontier(s,1,'road').ok,true);
  assert.equal(M.shortestPath(0,4,s).cost,base);
  assert.equal(M.route(s,0,4).total,1);
  assert.equal(M.travelPreview(s,0,8).clickCost,1);
  assert.equal(M.reachableNodes(s,0)[4],1);
  const old=s.ap[0];
  assert.deepEqual(M.travel(s,0,4).moved,[4]);
  assert.equal(s.ap[0],old-1);
  s.ap[0]=2;
  assert.deepEqual(M.travel(s,0,8).moved,[0,8]);
  assert.equal(s.ap[0],0);
  assert.deepEqual(M.travel(s,0,0).moved,[]);
  M.dayEnd(s,'2026-10-07');
  assert.ok(M.route(s,0,0).total>1);
  work(s,0);
  assert.ok(M.route(s,0,0).total>1);
  work(s,1,'task');
  assert.equal(M.route(s,0,0).total,1);
  own(s,2,'2');
  assert.equal(M.route(s,0,0).total>1,true);
  assert.deepEqual(M.royalRoads(s),[[8,10]]);
  own(s,2); own(s,4,'2');
  assert.ok(!M.royalRoads(s).some(r=>r.includes(4)));
  s.heroes[0].node=0; s.ap[0]=3;
  assert.equal(M.engage(s,0,4).reason,'far');
  s.ev=[[2,0]];
  assert.equal(M.travel(s,0,2).stopped,'event');
  assert.equal(JSON.stringify(M.ADJ),graph);
});

test('3.20 · действие дозора ограничено своими владениями в одной области', () => {
  const s=fresh();
  twoDays(s,[0]); own(s,4); own(s,10);
  const def=()=>[0,2,4,7,10].map(n=>M.nodeDefense(s,n));
  const before=def();
  assert.equal(M.buildFrontier(s,0,'watch').ok,true);
  assert.deepEqual(def().map((n,i)=>n-before[i]),[25,25,25,0,0]);
  assert.deepEqual(M.royalRoads(s),[]);
  own(s,2,'2');
  assert.equal(def()[2],before[2]);
  own(s,2);
  assert.equal(def()[2],before[2]+25);
  const map=M.newMap(s);
  assert.equal(map.rd,undefined);
  assert.equal(map.rdm,undefined);
});

test('3.20 · готовится одна цель на одно следующее дело, только тем героем, который её выбрал', () => {
  const s=fresh();
  assert.equal(M.planExpedition(s,0,2,'raid').ok,false,'неразведанная цель');
  aim(s); work(s);
  for(const args of [[0,0,'raid'],[0,1,'raid'],[4,2,'raid'],[0,2.1,'raid'],[0,2,'fake']])
    assert.equal(M.planExpedition(s,...args).ok,false);
  const base=M.battleParams(s,0,2,null), ap=s.ap.slice();
  assert.ok(M.planExpedition(s,0,2,'breach').ok);
  assert.equal(M.expedition(s).ready,false,'прошлое дело не засчитывается');
  assert.equal(M.planExpedition(s,0,2,'raid').ok,false);
  assert.deepEqual(s.ap,ap);
  work(s,1); work(s,0,'spark');
  assert.equal(M.expedition(s).ready,false);
  s.apDay[0]=D.C.AP_CAP_DAY;
  work(s,0,'task');
  assert.ok(M.expedition(s).ready);
  assert.equal(M.battleParams(s,0,2,null).def,Math.round(base.rawDef*0.85));
  const plain=structuredClone(s);
  M.cancelExpedition(plain);
  assert.deepEqual(M.battleParams(s,1,2,null),M.battleParams(plain,1,2,null));
  assert.deepEqual(M.battleParams(s,0,4,null),M.battleParams(plain,0,4,null));
  const bt=B.createBattle(s,0,2,null,[]);
  assert.equal(bt.battleParams.def,M.forecast(s,0,2,null).def);
  assert.equal(M.engage(s,0,4).reason,'far');
  assert.ok(M.expedition(s).ready);
  M.dayEnd(s,'2026-10-06');
  assert.ok(M.expedition(s).ready);
  s.ap[0]=1;
  assert.equal(M.engageManual(s,0,2,null,{win:false,retreated:true,attritionPct:0.14}).ok,true);
  assert.equal(M.expedition(s),null);
  assert.equal(s.ap[0],0);
});

test('3.20 · отмена не дублирует подготовку, трофеи даёт только победа, на карте нет бесплатных ходов', () => {
  const s=fresh(); aim(s);
  M.planExpedition(s,0,2,'breach'); work(s);
  assert.ok(M.cancelExpedition(s).ok);
  M.planExpedition(s,0,2,'raid'); work(s);
  assert.equal(M.expedition(s).ready,false);
  M.dayEnd(s,'2026-10-06'); work(s);
  assert.equal(M.expedition(s).ready,true);
  const no=structuredClone(s); M.cancelExpedition(no);
  const a=M.engage(s,0,2), b=M.engage(no,0,2);
  assert.ok(a.win && b.win);
  assert.equal(a.loot.g-b.loot.g,20);
  assert.equal(s.res.g-no.res.g,20);
  assert.equal(s.gd,no.gd);
  assert.deepEqual(s.ap,no.ap);
  assert.equal(M.expedition(s),null);
  assert.equal(M.engage(s,0,2).ok,false);
});

test('3.20 · старое сохранение, битые поля, повторное чтение и карта после победы', () => {
  const s=fresh(), clean=o=>SG.sanitizeC3(JSON.parse(JSON.stringify(o)));
  assert.equal(clean(s).rd,undefined);
  s.rd=[999,3.8,'3',null];s.rdm=255;s.op={h:0,n:100,k:'breach',a:1};s.opd='1';
  const empty=clean(s);
  for (const key of ['rd','rdm','op','opd']) assert.equal(empty[key],undefined);
  const a=fresh(); twoDays(a,[0,1,2,3]); M.buildFrontier(a,1,'road'); M.buildFrontier(a,2,'watch');
  assert.ok(M.planExpedition(a,0,4,'raid').ok); work(a);
  const c=clean(a);
  assert.deepEqual(c.rd,[2,3,4,2]);
  assert.equal(c.rdm,9);
  assert.ok(M.expedition(c).ready);
  assert.equal(c.opd,1);
  assert.equal(JSON.stringify(c),JSON.stringify(clean(c)));
  assert.ok(Buffer.byteLength(JSON.stringify(c))<4096);
  a.done=1;
  assert.equal(M.buildFrontier(a,3,'road').ok,false);
  assert.equal(M.newMap(a).op,undefined);
});

function start(h=1,k=8,preset='line',deed=true,opts={}) {
  const s=M.newState('2026-12-13'), id=h*8+4;
  s.heroes[h].node=id-2;
  s.heroes[h].army={t1:4+k, t2:1+Math.floor(k/3),t3:1+Math.floor(k/4)};
  M.markSeen(s);
  if(deed) work(s,h);
  const b=B.createBattle(s,h,id,null,[],opts);
  B.applyPreset(b,preset);
  B.startBattle(b);
  return b;
}
test('3.20 · совет требует дела командира, скрыт в дуэли, отказ от прорыва ничего не расходует', () => {
  for(const b of [start(1,8,'line',false),start(1,8,'line',true,{mode:'ghost',externalGhost:{pow:60}})]) {
    assert.equal(B.previewOrder(b,'charge'),null);
    assert.equal(B.planWing(b,1),false);
  }
  const b=start();
  assert.ok(B.planWing(b,1));
  assert.equal(B.stepPhase(b,'invalid').ok,false);
  assert.equal(b.pressUsed,false);
  assert.ok(B.planWing(b,-1));
  B.stepPhase(b,'shieldwall');
  assert.equal(b.pressUsed,false);
  assert.equal(B.planWing(b,3),false);
  assert.equal(B.planWing(b,0.5),false);
});

test('3.20 · прогноз не меняет фазу, мораль, подкрепления или заклинания. Сравнение с исполнением', () => {
  const b=start();
  b.manaAvail=4;
  assert.ok(B.castBattleSpell(b,'blind').ok);
  const snap=structuredClone(b);
  for (const order of B.ORDERS[1]) {
    const preview=B.previewOrder(b,order.id);
    assert.ok(preview);
    assert.deepEqual(b,snap);
    const copy=structuredClone(b);
    const loss=rs=>rs.reduce((sum,r)=>sum+r.maxHp-r.hp,0);
    const e=loss(copy.eRegs),p=loss(copy.pRegs);
    const result=B.stepPhase(copy,order.id,B.volleyTarget(copy));
    assert.equal(preview.player.hp,loss(copy.pRegs)-p);
    assert.equal(preview.enemy.hp,loss(copy.eRegs)-e);
    assert.deepEqual(preview.outcome,result.outcome||null);
  }
});

test('3.20 · при тех же приказах направление прорыва способно спасти или проиграть бой', () => {
  function resolve(b,f) {
    assert.ok(B.planWing(b,f));
    while(b.phase<4) {
      const o=B.ORDERS[b.phase][0].id, p=B.previewOrder(b,o);
      const r=B.stepPhase(b,o,B.volleyTarget(b));
      assert.ok(r.ok);
      assert.deepEqual(p.outcome,r.outcome||null);
      if(f>=0) {assert.ok(b.pressUsed);assert.equal(B.planWing(b,1),false);}
    }
    return b.outcome.win;
  }
  assert.equal(resolve(start(),-1),false);
  assert.equal(resolve(start(),1),true);
  assert.equal(resolve(start(0,4,'wedge'),-1),true);
  assert.equal(resolve(start(0,4,'wedge'),0),false);
});

test('3.20 · интерфейс кампании сохраняет выбор и сообщает о готовности', () => {
  let saves=0;
  const rt=R.create({getFlag:()=>true,dayKey:()=>day,sanitize:SG.sanitizeC3,
    save:()=>{ saves++; },render:()=>{},toast:()=>{}});
  const s=rt.ensure();
  aim(s);
  const n=saves;
  assert.ok(rt.act.planExpedition(0,2,'breach').ok);
  assert.equal(saves,n+1);
  const r=rt.onDeed({kind:'habit',rank:'C',stat:'str',cardId:101});
  assert.ok(r.expeditionReady);
  assert.ok(rt.signalText(r).includes('Поход готов'));
  assert.ok(rt.act.cancelExpedition().ok);
  own(s,2); s.rd=[2,0,0,0];
  assert.ok(rt.act.buildFrontier(0,'road').ok);
  const after=saves;
  assert.equal(rt.act.buildFrontier(0,'watch').ok,false);
  assert.equal(saves,after);
});

test('3.20 · помощь союзнику идёт через пограничье, а не через вражескую Цитадель', () => {
  const s=fresh();
  s.own='111111111011111111111111105155556';
  s.gar=s.own.split('').map((o,i)=>o==='5'?55:i===32?2600:0);
  s.heroes[0].node=7; s.ev=[]; M.markSeen(s);
  assert.ok(!M.shortestPath(7,31,s,0).path.includes(32));
  assert.equal(M.route(s,0,31).battleNode,28);
  assert.equal(M.route(s,0,32).battleNode,32);
  own(s,32);
  assert.deepEqual(M.shortestPath(7,31,s,0).path,[32,31]);
});

test('3.20 · чужая фракция захватила ранее взятый оплот. Разгром оккупанта завершает карту', () => {
  const s=fresh();
  for(const i of [0,1,2]) {s.fac[i].dead=1; own(s,D.FACTIONS[i].bastion);}
  own(s,32); own(s,23,M.facCode(3));
  s.heroes[0].node=28; s.ap[0]=1;
  assert.equal(M.lairsLeft(s),2);
  assert.ok(M.engageManual(s,0,31,null,{win:true,attritionPct:0.1}).ok);
  assert.equal(s.own[23],'1');
  assert.equal(M.lairsLeft(s),0);
  assert.equal(s.done,true);
  assert.equal(s.bk,1);
});

test('3.20 · исправление старой карты при загрузке не выдаёт повторных ключей и не отбирает оплот у захватчика', () => {
  const s=fresh();
  for(const i of [0,1,2,3]) {s.fac[i].dead=1; own(s,D.FACTIONS[i].bastion);}
  own(s,32); own(s,23,'0'); s.gar[23]=0;
  const rt=R.create({getFlag:()=>true,dayKey:()=>day,sanitize:SG.sanitizeC3,
    save:()=>{},render:()=>{},toast:()=>{}});
  assert.ok(rt.load(s));
  assert.equal(rt.getState().done,true);
  assert.equal(rt.getState().bk,0);
  assert.deepEqual(rt.getState().victory,{wk:1,d:day});
  const old=JSON.stringify(rt.serialize());
  rt.load(JSON.parse(old));
  assert.equal(JSON.stringify(rt.serialize()),old);
  own(s,23,'5'); s.fac[3].dead=0; own(s,31,'5');
  rt.load(s);
  assert.equal(rt.getState().done,false);
  assert.equal(rt.getState().own[23],'5');
});

test('3.20 · пустое владение после отступления можно занять без добычи, но с расходом ОД', () => {
  for (const [from,to] of [[1,0],[1,2],[2,4]]) {
    const s=fresh(); s.ev=[]; s.heroes[0].node=from;
    own(s,to,'0'); s.gar[to]=0;
    assert.equal(M.travel(s,0,to).stopped,'ap');
    assert.equal(s.own[to],'0');
    s.ap[0]=1;
    const before=[s.res.g,s.heroes[0].xp];
    assert.equal(M.travel(s,0,to).stopped,'arrived');
    assert.equal(s.own[to],'1');
    assert.equal(s.ap[0],0);
    assert.deepEqual([s.res.g,s.heroes[0].xp],before);
    if(to===2) assert.equal(s.ch1.sp,0);
  }
});

test('3.20 · разбор прорыва сравнивает один и тот же приказ и учитывает подкрепление', () => {
  const b=start();
  b.bpEarlyReinf=true;
  b.reinforce={name:'Воитель',unitName:'Гвардия',power:14,role:'inf',tier:'t1',arrived:false};
  B.planWing(b,1);
  const snap=structuredClone(b);
  const delta=B.pressImpact(b,'charge');
  const normal=B.previewOrder(b,'charge',true);
  assert.deepEqual(b,snap);
  B.stepPhase(b,'charge',B.volleyTarget(b));
  const dmg=rs=>rs.reduce((total,r)=>total+r.maxHp-r.hp,0);
  assert.equal(delta.player,dmg(b.pRegs)-normal.player.hp);
  assert.equal(delta.enemy,dmg(b.eRegs)-normal.enemy.hp);
  assert.ok(b.reinforce.arrived);
  assert.equal(B.pressImpact(b,'charge'),null);
});

test('3.20 · обещанная защита рубежа меняет результат понедельника, просмотр не мутирует планы', () => {
  const s=M.newState('2026-10-11');
  own(s,2); own(s,4); s.rd=[2,0,0,0];
  s.fac[0].pl=[0,4]; s.fac[0].sh=[0,0,0,0,0,0,1];
  delete s.fac[1].pl;
  const before=structuredClone(s);
  assert.deepEqual(M.frontierPreview(s,0),{dest:4,current:3,after:1,saves:[4]});
  assert.deepEqual(s,before);
  const road=structuredClone(s);
  assert.ok(M.buildFrontier(road,0,'road').ok);
  assert.equal(M.route(road,0,4).total,1);
  assert.ok(M.buildFrontier(s,0,'watch').ok);
  assert.equal(M.weekEnd(road).events[0].kind,'take');
  assert.equal(M.weekEnd(s).events[0].kind,'repelled');
  assert.equal(s.own[4],'1');
  assert.equal(road.own[4],M.facCode(0));
});
