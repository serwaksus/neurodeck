const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const R = require('../js/campaign3/c3-runtime.js');
const G = require('../js/state-guards.js');
const S = require('../js/schedule.js');
const AI = require('../js/ai-oracle.js');
const fresh = () => M.newState('2026-10-12', null, { mp: 2 });
const deed = (s, sphere, cardId) => M.applyDeed(s, { kind: 'habit', sphere, rank: 'D', cardId });
function runtime(s, overrides) {
    const rt = R.create({
        getFlag: () => true,
        dayKey: () => s.day,
        sanitize: G.sanitizeC3,
        cardsBySphere: () => [0, 0, 0, 0],
        save() {},
        render() {},
        toast() {},
        ...overrides
    });
    assert.ok(rt.load(s));
    return rt;
}
function veteran(s, n = 1) {
    s.heroes[0].army = { t1: 20, t4: n };
    M.grantUnitXp(s, 0, 4);
    M.nameRegiment(s, 0, 't4', 'Север', 'Держим строй');
    M.swearRegimentOath(s, 0, 't4', 42, 'Бег');
}
test('Пакт требует оба дела за один день, действует до понедельника только для пары', () => {
    let s = fresh();
    M.chooseBorderPact(s, 0);
    deed(s, 'body');
    M.dayEnd(s, '2026-10-13');
    s = G.sanitizeC3(s);
    deed(s, 'mind');
    assert.equal(M.borderPactInfo(s).active, false);
    assert.equal(deed(s, 'body').borderPactOn, true);
    assert.equal(M.nodeCost(s, 5, 0), 1);
    assert.equal(M.nodeCost(s, 13, 2), M.nodeCost({ ...s, bp: null }, 13, 2));
    M.dayEnd(s, '2026-10-14');
    assert.equal(M.borderPactInfo(s).active, true);
    deed(s, 'body');
    deed(s, 'mind');
    assert.equal(M.heroTrust(s, 1), 1);
    M.weekEnd(s);
    assert.equal(M.borderPactInfo(s), null);
});
test('Железный Обет: поражение важнее плена, Призрак не получает ложные 5/5', () => {
    const s = fresh();
    s.im = s.imfail = 1;
    s.done = true;
    s.wk = 5;
    s.lw = [0, 1, 1, 2, 2];
    s.cap = { h: 0, rt: [4, 7], left: 2, to: 1 };
    const sc = AI.resolveDmScene(s);
    assert.equal(sc.id, 'act4_defeat');
    assert.equal(
        sc.choices.some((c) => c.id === 'act4_seal'),
        false
    );
    const next = M.newMap(s);
    assert.equal(next.cyc, s.cyc);
    assert.deepEqual(next.gh.lw, s.lw);
    delete s.imfail;
    assert.equal(AI.resolveDmScene(s).id, 'act4_victory');
});
test('Догонка по календарю: понедельник выполнен, вторник свободен, в среду одно молчание', () => {
    const s = fresh();
    s.pend.s = [1, 0, 0, 0]; // app.js передаёт вчерашнюю среду при открытии в четверг
    const c = {
        id: 5,
        stat: 'str',
        schedule: { type: 'days', days: [1, 3] },
        firstCompletedAt: Date.parse(s.day),
        lastCompletedAt: Date.parse(s.day)
    };
    const rt = runtime(s, {
        cardsBySphere: () => [1, 0, 0, 0],
        silentByDay: (day) => [Number(S.isSilentMissOnDay(c, day, {})), 0, 0, 0]
    });
    rt.dayEnd('2026-10-15');
    assert.deepEqual(rt.getState().fac[0].sh.slice(-3), [0, 0, 1]);
});
test('Плен: перехват списывает припас, гибель снимает Присягу и даёт Тризну', () => {
    const s = fresh();
    veteran(s);
    s.cap = { h: 1, rt: [10, 12, 15], st: 0, left: 3, to: 0 };
    s.heroes[0].node = 10;
    s.ap[0] = 3;
    s.ws = [['bolts'], [], [], []];
    const r = M.resolveCaptiveBattle(s, 0, {
        win: false,
        attritionPct: 0.4,
        usedSupply: 'bolts',
        regLoss: { t4: 1 }
    });
    assert.ok(r.ok && !r.win);
    assert.deepEqual(M.heroSupplies(s, 0), []);
    assert.equal(s.po, undefined);
    assert.equal(M.unitXp(s, 0, 't4'), 0);
    assert.equal(M.triznaInfo(s).cid, 42);
    assert.equal(M.namedRegiments(s).length, 0);
    assert.equal(M.fallenWall(s)[0].node, 10);
    const clean = G.sanitizeC3(s);
    assert.equal(deed(clean, 'body', 42).triznaDone.name, 'Север');
    assert.equal(M.namedRegimentOf(clean, 0, 't4').motto, 'Держим строй');
    assert.equal(deed(clean, 'body', 42).triznaDone, null);
});
test('Оборона: потеря ветерана очищает опыт и присягу и записывает место гибели', () => {
    const s = fresh();
    veteran(s);
    s.heroes[0].node = 0;
    s.ap[0] = 5;
    s.fac[0].sh = [1, 1, 1, 1, 1, 1, 1];
    s.fac[0].pl = [M.PLAN.ATK, 0];
    assert.ok(M.engageDefense(s, 0, 0, { win: true, attritionPct: 0.1, regLoss: { t4: 1 } }).ok);
    assert.equal(M.unitXp(s, 0, 't4'), 0);
    assert.equal(M.regimentOath(s), null);
    assert.equal(M.fallenWall(s)[0].node, 0);
});
test('Фокус-осада: плен у чужой фракции снимает только удар по оплоту пленителей', () => {
    const s = fresh();
    s.cap = { h: 0, n: 12, rt: [12, 15], st: 0, left: 3, to: 1 };
    const focus = (id) => {
        assert.ok(M.startFocusSiege(s, 1, id, { id: 2, name: 'Бег' }, 1000, 1500).ok);
        return M.tickFocusSiege(s, 1501000);
    };
    assert.equal(focus(7).freedCaptive, false);
    const was = s.gar[15];
    const r = focus(15);
    assert.ok(r.freedCaptive);
    assert.equal(r.drop, was - s.gar[15]);
    assert.ok(!M.tickFocusSiege(s, 1502000).done);
});
test('Длинная печать с кириллицей и четырьмя полками помещается в поле импорта', () => {
    const s = fresh();
    s.heroes[0].army = { t1: 80, t2: 50, t3: 24, t4: 10 };
    M.grantUnitXp(s, 0, 5);
    for (const k of Object.keys(s.heroes[0].army)) M.nameRegiment(s, 0, k, 'Стражи северной границы', 'За короля');
    const code = M.encodeGhostSeal(s, 'Долгая зимняя тренировка');
    assert.ok(code.length > 240 && code.length <= M.SEAL_MAX, String(code.length));
    assert.deepEqual(M.decodeGhostSeal(code).nr, M.buildGhostSnapshot(s).nr);
    assert.equal(M.decodeGhostSeal(code + '!'), null);
});
test('Перехват обоза: путь не скрывает бой, стоимость включает перехват, резерв на захват остаётся', () => {
    const s = fresh();
    s.bcv = { f: 0, rt: [7, 4, 32], st: 0, left: 2 };
    s.seen = '1'.repeat(33);
    s.heroes[0].node = 3;
    s.ap[0] = 3;
    const before = M.stateHash(s);
    const plan = M.convoyPlan(s, 0);
    assert.deepEqual(plan, { h: 0, node: 5, cost: 4, need: 1 });
    assert.equal(M.stateHash(s), before);
    s.ap[0] = 4;
    assert.equal(M.convoyPlan(s, 0).need, 0);
    assert.equal(M.travel(s, 0, plan.node).stopped, 'arrived');
    assert.equal(s.ap[0], 1);
    assert.equal(M.interceptBlackConvoy(s, 0).ok, true);
    assert.equal(s.ap[0], 0);
    assert.equal(M.convoyPlan(s, 0), null);
});
test('Обоз: доступный союзник важнее пленного и выбранного героя без ОД', () => {
    const s = fresh();
    s.bcv = { f: 0, rt: [7, 4, 32], st: 0, left: 2 };
    s.heroes[1].node = 5;
    s.heroes[2].node = 4;
    s.heroes[3].node = 7;
    s.cap = { h: 1, rt: [5, 7], st: 0, left: 3, to: 2 };
    s.ap = [0, 5, 0, 1];
    const plan = M.convoyPlan(s, 2);
    assert.equal(plan.h, 3);
    assert.equal(plan.cost, 1);
    const g = s.res.g;
    assert.ok(M.interceptBlackConvoy(s, plan.h).ok);
    assert.equal(M.interceptBlackConvoy(s, plan.h).ok, false);
    assert.equal(s.res.g, g + 45);
});
test('Отмена пропуска возвращает последнего ветерана, опыт и присягу ровно один раз', () => {
    const s = fresh();
    veteran(s);
    s.po.miss = 1;
    const rt = runtime(s),
        st = rt.getState();
    rt.onHonestSkip('str');
    rt.onCardMiss(42);
    assert.equal(st.po, undefined);
    assert.equal(st.heroes[0].army.t4, 0);
    rt.onUndoSkip({ stat: 'str', cardId: 42 });
    assert.equal(st.po.miss, 1);
    assert.equal(st.pend.h[0], 0);
    assert.equal(M.unitXp(st, 0, 't4'), 4);
    rt.onUndoSkip({ stat: 'str', cardId: 42 });
    assert.equal(st.heroes[0].army.t4, 1);
});
test('Удаление привязанной привычки оставляет доступную Тризну своей сферы', () => {
    const s = fresh();
    veteran(s);
    s.heroes[0].node = 5;
    s.ap[0] = 3;
    M.engageManual(s, 0, 7, null, { win: false, attritionPct: 0.31, regLoss: { t4: 1 } });
    const rt = runtime(s);
    rt.onCardDelete(42);
    assert.equal(rt.onDeed({ kind: 'habit', stat: 'int', cardId: 61 }).triznaDone, null);
    assert.equal(rt.onDeed({ kind: 'habit', stat: 'str', cardId: 62 }).triznaDone.name, 'Север');
});
test('Чужая фракция: ручной бой, дипломатия и срок плена используют фракцию пленителей', () => {
    const B = require('../js/campaign3/c3-battle.js');
    const s = fresh();
    s.cap = { h: 0, n: 12, rt: [12, 15], left: 1, st: 1, to: 1 };
    const saved = G.sanitizeC3(s);
    assert.equal(M.captiveInfo(saved).f, 1);
    assert.equal(B.createBattle(saved, 1, 15, null, [], { mode: 'convoy' }).faction, 1);
    s.res.in = 5;
    s.res.g = 250;
    s.dp = { 0: 'sabotage' };
    assert.ok(M.exchangeCaptive(s).ok);
    assert.deepEqual(s.dp, { 0: 'sabotage', 1: 'exchange' });
    M.dayEnd(saved, '2026-10-13');
    assert.equal(M.facSum(saved, 1), 0.5);
    assert.equal(M.facSum(saved, 0), 0);
});
test('Фокус: цифра урона сохраняется после перезапуска, порог ослабления не лечит гарнизон', () => {
    const s = fresh();
    const before = s.gar[7];
    M.startFocusSiege(s, 0, 7, null, 1000, 1500);
    M.tickFocusSiege(s, 1000000);
    const resumed = G.sanitizeC3(s);
    assert.equal(M.tickFocusSiege(resumed, 1501000).drop, before - resumed.gar[7]);
    s.gar[15] = 1;
    delete s.fs;
    M.startFocusSiege(s, 0, 15, null, 1000, 1500);
    assert.equal(M.tickFocusSiege(s, 1501000).drop, 0);
    assert.equal(s.gar[15], 1);
});
test('Плен: передаются только ходы, серия и контракт остаются у исходной сферы', () => {
    const s = fresh();
    s.cap = { h: 0, rt: [4, 7], left: 3, to: 1, st: 0 };
    M.signBloodContract(s, 0);
    deed(s, 'body', 42);
    assert.ok(s.ap[1] > 0);
    assert.ok(M.heroMotivated(s, 0));
    assert.equal(M.heroMotivated(s, 1), false);
    M.dayEnd(s, '2026-10-13');
    assert.deepEqual(s.stk, [1, 0, 0, 0]);
    assert.equal(s.kcon.done, 1);
});
test('Уныние списывает три боя, включая оборону и бой за пленного', () => {
    const s = fresh();
    s.brg = { id: 'gloom', left: 3 };
    s.heroes[0].node = 0;
    s.ap[0] = 6;
    s.fac[0].sh.fill(1);
    s.fac[0].pl = [M.PLAN.ATK, 0];
    assert.ok(M.engageDefense(s, 0, 0, { win: true, attritionPct: 0.1 }).ok);
    assert.equal(s.brg.left, 2);
    s.cap = { h: 1, n: 4, rt: [4, 7], left: 2, st: 0, to: 0 };
    s.heroes[0].node = 4;
    assert.ok(M.resolveCaptiveBattle(s, 0, { win: true, attritionPct: 0.1 }).ok);
    assert.equal(s.brg.left, 1);
    assert.ok(M.engage(s, 0, 7).ok);
    assert.equal(s.brg, undefined);
});
test('Цена бреши применяется к фактическим потерям каждого полка ровно один раз', () => {
    const s = fresh();
    s.heroes[0].node = 5;
    s.ap[0] = 4;
    s.heroes[0].army = { t1: 10, t4: 10 };
    const details = { win: false, lastStand: 'ls_breach', attritionPct: 0.2, regLoss: { t1: 0.2, t4: 0.1 } };
    const r = M.engageManual(s, 0, 7, null, details);
    assert.equal(r.attritionPct, 0.3);
    assert.equal(r.losses.t1, 3);
    assert.equal(r.losses.t4, 2);
    assert.deepEqual(details.regLoss, { t1: 0.2, t4: 0.1 });
});
test('Завершение осады снимает старый приказ о сожжении арсенала', () => {
    const s = fresh();
    s.sg[0] = 1;
    M.setGarrisonOrder(s, 0, 'burn');
    M.weekEnd(s);
    assert.equal(s.sg[0], 0);
    assert.equal(M.garrisonOrder(s, 0), 'hold');
});

test('Карта и колода: актуальные дела, безопасный текст, переход без отметки, спасение за 25 минут', () => {
    let clicked,
        viewed,
        focused = false,
        centered = false;
    const root = {
        dataset: {},
        addEventListener(k, fn) {
            if (k === 'click') clicked = fn;
        }
    };
    const el = () => ({
        dataset: {},
        style: {},
        classList: { add() {}, remove() {} },
        addEventListener() {},
        setAttribute() {},
        querySelector() {
            return null;
        },
        remove() {}
    });
    const ctx = {
        NeuroDeckC3Data: D,
        NeuroDeckC3Model: M,
        NeuroDeckSchedule: S,
        STATE_GUARDS: G,
        getMSKDayKey: (ts) => (ts ? new Date(ts).toISOString().slice(0, 10) : '2026-10-12'),
        setTimeout: () => 0,
        setInterval: () => 1,
        clearTimeout() {},
        clearInterval() {},
        requestAnimationFrame: (cb) => cb(),
        switchView(v) {
            viewed = v;
        },
        showToast() {},
        localStorage: {
            getItem() {
                return '1';
            },
            setItem() {}
        },
        document: {
            getElementById(id) {
                return id === 'c3Root' ? root : null;
            },
            createElement: el,
            querySelectorAll: () => [],
            addEventListener() {},
            body: {
                appendChild() {},
                classList: {
                    add() {},
                    contains() {
                        return false;
                    }
                }
            },
            querySelector(sel) {
                return sel.includes('complete-card')
                    ? {
                          focus() {
                              focused = sel;
                          },
                          closest() {
                              return null;
                          },
                          scrollIntoView() {
                              centered = true;
                          }
                      }
                    : null;
            }
        },
        FORGED: [
            { id: 1, name: 'Бег', stat: 'str', streak: 1 },
            { id: 2, name: 'Чтение <15>', stat: 'int', streak: 1 },
            { id: 3, name: 'Уже сделано', stat: 'int', streak: 0, lastCompletedAt: Date.parse('2026-10-12') },
            { id: 4, name: 'Вторник', stat: 'str', streak: 0, schedule: { type: 'days', days: [2] } }
        ],
        HERO: { cardHistory: {} }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(__dirname + '/../js/campaign3/c3-runtime.js', 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(__dirname + '/../js/ui/campaign3.js', 'utf8'), ctx);
    const rt = ctx.NDC3;
    const s = rt.ensure();
    M.chooseBorderPact(s, 0);
    ctx.renderCampaign3();
    function click(dataset) {
        clicked({
            target: {
                closest(sel) {
                    return sel === '[data-c3]' ? { dataset } : null;
                }
            }
        });
    }
    assert.match(root.innerHTML, /В колоду · Чтение &lt;15&gt;/);
    assert.match(root.innerHTML, /В колоду · Бег/);
    assert.doesNotMatch(root.innerHTML, /В колоду · (Вторник|Уже сделано)/);
    const before = M.stateHash(s);
    click({ c3: 'mission', id: '2' });
    assert.equal(viewed, 'deck');
    assert.ok(centered && focused.includes('data-id="2"'));
    assert.equal(M.stateHash(s), before);
    s.cap = { h: 0, n: 12, rt: [12, 15], left: 2, st: 0, to: 1 };
    ctx.renderCampaign3();
    assert.match(root.innerHTML, /data-c3="rescue" data-id="1"/);
    click({ c3: 'rescue', id: '1' });
    assert.equal(s.fs.h, 1);
    assert.equal(s.fs.cid, 1);
    assert.equal(s.fs.n, 15);
    assert.equal(s.fs.dur, 1500);
    assert.deepEqual(Array.from(s.ap), [0, 0, 0, 0]);
    assert.equal(s.deedsToday, 0);
    assert.ok(rt.act.tickFocusSiege(s.fs.end).freedCaptive);
    assert.equal(s.cap, undefined);
    assert.equal(s.deedsToday, 0);
});

test('Подготовка Цитадели ниже 50% сохраняется после победы над боссом и артобстрела', () => {
    const s = fresh();
    const low = Math.round(D.NODES[D.LAIR].gar * 0.35);
    s.gar[D.LAIR] = low;
    s.crs = { id: 'famine_year', left: 2 };
    const victory = M.onBossDefeated(s);
    assert.ok(victory.curseLifted);
    assert.equal(victory.citadelDrop, 0);
    assert.equal(s.gar[D.LAIR], low);
    s.pb = 1;
    assert.equal(M.usePomodoroBarrage(s, D.LAIR).drop, 0);
    assert.equal(s.gar[D.LAIR], low);
});

test('Совет по плену Мудреца учитывает оставшийся срок', (t) => {
    const old = globalThis.NeuroDeckC3Model;
    t.after(() => {
        if (old === undefined) delete globalThis.NeuroDeckC3Model;
        else globalThis.NeuroDeckC3Model = old;
    });
    globalThis.NeuroDeckC3Model = M;
    const s = M.newState('2026-10-12');
    s.cap = { h: 1, n: 15, rt: [10, 12, 15], left: 1, st: 2, to: 0 };
    const scene = AI.resolveDmScene(s);
    assert.match(scene.choices.find(c => c.id === 'cap_wait').label, /1 дн/);
    assert.ok(!JSON.stringify(scene.voices).includes('три дня'));
});

test('План обоза исполним за заявленную цену во всех 1848 комбинациях позиции, фазы, фракции и ОД', () => {
    let interceptions = 0, states = 0;
    for (let f = 0; f < 4; f++) for (let st = 0; st < 2; st++) {
        const h = (f + 1) % 4;
        for (let i = 0; i < D.NODES.length; i++) for (let ap = 0; ap <= 6; ap++) {
            const s = fresh();
            s.heroes[h].node = i;
            s.ap[h] = ap;
            s.seen = '1'.repeat(D.NODES.length);
            s.bcv = { f, rt: [7 + 8 * f, 4 + 8 * f, D.LAIR], st, left: 2 - st };
            const hash = M.stateHash(s), p = M.convoyPlan(s, h);
            assert.equal(M.stateHash(s), hash);
            states++;
            if (!p) continue;
            assert.equal(p.need, Math.max(0, p.cost - s.ap[p.h]));
            if (p.need > 0) continue;
            const before = s.ap[p.h];
            if (p.cost > 1) assert.equal(M.travel(s, p.h, p.node).stopped, 'arrived');
            assert.ok(M.interceptBlackConvoy(s, p.h).ok);
            assert.equal(s.ap[p.h], before - p.cost);
            assert.ok(!M.interceptBlackConvoy(s, p.h).ok);
            interceptions++;
        }
    }
    assert.equal(states, 1848);
    assert.ok(interceptions > 0 && interceptions < states);
});

test('Каждого из четырёх героев можно спасти только в нужном оплоте, в том числе после двух загрузок', () => {
    for (let h = 0; h < 4; h++) for (let f = 0; f < 4; f++) for (const id of [7, 15, 23, 31]) {
        let s = fresh();
        s.cap = { h, n: 4 + 8 * f, rt: [4 + 8 * f, 7 + 8 * f], st: 0, left: 3, to: (h + 1) % 4 };
        assert.ok(M.startFocusSiege(s, s.cap.to, id, { id: 5, name: 'Тест', stat: ['str', 'int', 'wil', 'cha'][h] }, 1000, 1500).ok);
        const before = s.gar[id];
        for (const ms of [301000, 901000]) {
            M.tickFocusSiege(s, ms);
            s = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
        }
        const result = M.tickFocusSiege(s, 1501000);
        assert.equal(result.freedCaptive, id === 7 + 8 * f);
        assert.equal(result.drop, before - s.gar[id]);
        assert.equal(s.deedsToday, 0);
    }
});

test('Длинная кампания с кириллицей сохраняет все полки и летопись в общем бюджете 8 КиБ', () => {
    const s = M.newState('2026-10-12', null, { mp: 9, cyc: 8 });
    for (let h = 0; h < 4; h++) {
        s.heroes[h].army.t4 = 10;
        M.grantUnitXp(s, h, 4);
        assert.ok(M.nameRegiment(s, h, 't4', 'Северные пограничники ' + h, 'Держим строй до рассвета', 120 + h).ok);
    }
    s.wf = Array.from({ length: 6 }, (_, i) => ({ name: 'Дружина северного края ' + i, tier: 't4', node: 7, day: s.day, cid: 110 + i }));
    s.hof = Array.from({ length: 8 }, (_, i) => ({ mp: 1 + i, wk: 16, cyc: i, d: s.day, ti: 'Страж рубежа' }));
    s.log = s.wf.map(r => ({ d: s.day, t: '🕯 На Стене Павших: полк «' + r.name + '» пал у Оплота Рассеянности · Тризна 3 дн.' }));
    const saved = M.ensurePlans(G.sanitizeC3(s));
    const json = JSON.stringify(saved);
    assert.ok(Buffer.byteLength(json, 'utf8') <= 8192);
    assert.deepEqual([saved.nr.length, saved.wf.length, saved.hof.length, saved.log.length], [4, 6, 8, 6]);
    assert.deepEqual(G.sanitizeC3(JSON.parse(json)), saved);
});

test('Обычная осада Оплота с чужой карточкой или без дела наносит урон, но не освобождает пленного', () => {
    for (const card of [null, { id: 1, stat: 'int' }, { id: 2, stat: 'str', due: false }, { id: 3, stat: 'str', due: true }]) {
        const s = fresh();
        s.cap = { h: 0, n: 12, rt: [12, 15], left: 2, st: 0, to: 1 };
        M.startFocusSiege(s, 1, 15, card, 1000, 1500);
        const resumed = G.sanitizeC3(JSON.parse(JSON.stringify(s)));
        const result = M.tickFocusSiege(resumed, 1501000);
        assert.ok(result.drop > 0);
        assert.equal(result.freedCaptive, card?.id === 3);
        assert.equal(resumed.deedsToday, 0);
    }
});
