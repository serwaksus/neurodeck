'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const A = require('../js/armory.js');
const G = require('../js/state-guards.js');
const M = require('../js/campaign3/c3-model.js');
const D = require('../js/campaign3/c3-data.js');

const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const src = read('js/app.js');
const start = src.indexOf('const ARTIFACTS = {');
const catalog = JSON.parse(vm.runInNewContext(src.slice(start,src.indexOf('const ICON_PATHS =',start)) +
    '\nJSON.stringify(ARTIFACTS)'));
const sample = () => G.sanitizeInventory({
    equipped: { chest:{id:'chestVirtue'}, weapon:{id:'swordDiscipline'}, ring1:{id:'ringInsight'} },
    backpack: [{id:'swordGlacier'}, {id:'chestWyrm'}, {id:'ringCharisma'}, {id:'axeMoon'}, {id:'chestRanger'}]
},catalog,5);
const ok = () => true;

test('Armory: every slot and every artifact changes geometry and has a valid atlas region', () => {
    assert.deepEqual(A.slots, G.EQUIP_SLOTS);
    const bare = A.rig({});
    assert.deepEqual(bare.map(l=>l.id),['body']);
    const looks = new Set();
    for (const a of Object.values(catalog)) {
        const eq = A.preview({},a);
        const layers = A.rig(eq);
        assert.ok(layers.length > 1, a.id);
        assert.ok(D.RELIC_EFFECTS[a.id]);
        for (const l of layers) {
            const [sheet,x,y,w,h] = l.src;
            assert.ok([0,1].includes(sheet) && x>=0 && y>=0 && w>0 && h>0 && x+w<=1536 && y+h<=1024, a.id);
            assert.ok(l.dest.every(Number.isFinite));
        }
        looks.add(JSON.stringify(layers.map(l=>[l.src,l.dest])));
    }
    assert.equal(looks.size,13);
    for (const id of ['hero','royal','hall']) {
        const url='img/armory/'+id+'.webp', buf=fs.readFileSync(path.join(__dirname,'..',url));
        assert.equal(buf.toString('ascii',8,12),'WEBP');
        assert.ok(read('sw.js').includes(url));
        if (id !== 'hall') {
            assert.equal(buf.toString('ascii',12,16),'VP8X');
            assert.ok(buf[20] & 16);
            assert.equal(buf.readUIntLE(24,3)+1,1536);
            assert.equal(buf.readUIntLE(27,3)+1,1024);
        }
    }
});

test('Armory: all nine combinations of torso and weapon are distinct, with cloak behind body', () => {
    const shapes = new Set();
    for (const weapon of Object.values(catalog).filter(a=>a.slot==='weapon')) {
        for (const chest of Object.values(catalog).filter(a=>a.slot==='chest')) {
            const eq = {weapon,chest,cape:catalog.capeShadows,shield:catalog.shieldWill};
            const rig = A.rig(eq);
            assert.equal(rig[0].id,'capeShadows');
            assert.equal(rig[1].id,'body');
            assert.ok(rig.some(l=>l.id===weapon.id) && rig.some(l=>l.id===chest.id));
            shapes.add(JSON.stringify(rig.map(l=>[l.src,l.dest])));
        }
    }
    assert.equal(shapes.size,9);
});

test('Armory: fitting and comparing gear do not alter stats, active relics, AP or the save', () => {
    const inv = sample(), st=M.newState('2026-12-14');
    const before = JSON.stringify([inv,st,M.getRelics()]);
    const eq = A.preview(inv.equipped, catalog.chestWyrm);
    assert.deepEqual(A.delta(inv.equipped.chest,eq.chest),{end:-2,str:4});
    assert.equal(M.calcRelicBonuses(eq).shadow,.09);
    assert.equal(M.calcRelicBonuses(inv.equipped).def,.06);
    const basic=M.calcRelicBonuses({weapon:catalog.axeMoon,chest:catalog.chestRanger,head:catalog.crownArchon});
    assert.equal(basic.loot,.02);
    assert.equal(basic.attr,.01);
    assert.deepEqual(basic.sets,[]);
    const glacier=M.calcRelicBonuses({weapon:catalog.swordGlacier,amulet:catalog.amuletFocus});
    assert.equal(glacier.tactic,D.RELIC_CAPS.tactic);
    assert.equal(glacier.living.swordDiscipline,undefined);
    assert.equal(JSON.stringify([inv,st,M.getRelics()]),before);
});

test('Armory: two rings swap hands and invalid slot assignments go to the backpack', () => {
    const inv = G.sanitizeInventory({equipped:{head:{id:'swordGlacier'},ring2:{id:'ringCharisma'}},
        backpack:[{id:'ringInsight',slot:'shield'}]},catalog,30);
    assert.equal(inv.equipped.head,null);
    assert.equal(inv.equipped.ring2.slot,'ring2');
    assert.deepEqual(inv.backpack.map(a=>a.slot),['ring2','weapon']);
    assert.equal(A.target(inv.equipped,inv.backpack[0]),'ring1');
    assert.equal(A.target(inv.equipped,inv.backpack[0],'ring2'),'ring2');
    assert.equal(A.target(inv.equipped,inv.backpack[1],'ring2'),'weapon');
    const eq = A.preview(inv.equipped,inv.backpack[0]);
    assert.deepEqual(G.sanitizeInventory({equipped:eq},catalog,30).equipped,eq);
});

test('Armory: applying a saved loadout atomically exchanges gear with a full backpack', () => {
    const inv=sample(), previous=A.snapshot(inv.equipped), old=JSON.stringify(inv);
    const ids=A.snapshot({chest:catalog.chestWyrm,weapon:catalog.swordGlacier,ring2:catalog.ringInsight});
    const plan=A.plan(inv,ids,catalog,ok);
    assert.equal(plan.backpack.length,5);
    assert.deepEqual(A.snapshot(plan.equipped),ids);
    assert.equal(plan.equipped.ring2.uid,inv.equipped.ring1.uid);
    assert.equal(plan.backpack.find(a=>a.id==='chestVirtue').uid,inv.equipped.chest.uid);
    assert.equal(JSON.stringify(inv),old);
    const restored=G.sanitizeInventory({...plan,loadouts:[previous,ids]},catalog,5);
    assert.deepEqual(restored.loadouts,[previous,ids]);
    assert.deepEqual(A.plan(restored,restored.loadouts[0],catalog,ok).equipped,inv.equipped);
});

test('Armory: missing, locked, over-capacity and corrupt outfits cannot grant gear or partially apply', () => {
    const inv=sample(), old=JSON.stringify(inv);
    const forbidden=A.snapshot({weapon:catalog.swordGlacier,chest:catalog.chestWyrm});
    const dup=A.snapshot({ring1:catalog.ringInsight,ring2:catalog.ringInsight});
    const invalid=A.snapshot({chest:{id:'__proto__'}});
    assert.ok(A.plan(inv,forbidden,catalog,a=>a.rank!=='S').error);
    assert.ok(A.plan(inv,A.snapshot({head:catalog.crownArchon}),catalog,ok).error);
    assert.ok(A.plan(inv,A.snapshot({}),catalog,ok).error);
    assert.ok(A.plan(inv,dup,catalog,ok).error);
    assert.ok(A.plan(inv,A.snapshot({shield:catalog.swordGlacier}),catalog,ok).error);
    assert.deepEqual(G.sanitizeInventory({loadouts:[invalid,dup,forbidden]},catalog).loadouts,[null,null]);
    assert.equal(JSON.stringify(inv),old);
});

test('Armory: a slow atlas load cannot paint an outdated selection', async () => {
    const pending=[], trace=[];
    const fake={Image:class {set src(url){pending.push(this);}}};
    vm.runInNewContext(read('js/armory.js'),fake);
    const ctx=new Proxy({drawImage(...p){trace.push(p.slice(1,5));}},{get(o,k){return o[k]||(()=>{});}});
    const cv={dataset:{},isConnected:true,getContext(){return ctx;}};
    fake.NDArmory.figure(cv,{chest:catalog.chestVirtue});
    fake.NDArmory.figure(cv,{weapon:catalog.swordGlacier});
    assert.equal(pending.length,2);
    pending.reverse().forEach(img=>img.onload());
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(cv.dataset.ready,'true');
    assert.deepEqual(trace,A.rig({weapon:catalog.swordGlacier}).map(l=>l.src.slice(1)));
});
