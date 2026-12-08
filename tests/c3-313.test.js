const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh(day) {
    const s = M.newState(day || '2026-10-08'); // 2026-10-08 = четверг (wd=4)
    s.seen = '1'.repeat(s.seen.length);
    return s;
}

test('3.13 Пиллар 1 «Зеркало Порока»: слабый день недели → Засада Порока → Слом Проклятия (0 ОД) и Домино-охота', () => {
    const s = fresh('2026-10-08'); // Чт
    assert.equal(M.weekdayOf('2026-10-08'), 4);
    assert.equal(s.mw, undefined, 'на чистом старте матрица mw не создаётся');

    // Срыв 2 теней в Чт → завтра (Пт) появляется Охота на домино на следующей сфере (Разум)
    M.dayEnd(s, '2026-10-09', { silent: [2, 0, 0, 0] });
    assert.ok(s.mw && s.mw[0][4] === 2);
    assert.ok(s.dom && s.dom.f === 1 && s.dom.ok === 0, 'Охота на домино нацелена на соседнюю сферу');

    // Удержание строя в домино-день даёт −1 тень и +15 💰
    const gBeforeDom = s.res.g;
    const dr = M.applyDeed(s, { kind: 'habit', sphere: 'mind', rank: 'B' });
    assert.equal(dr.mirrorBonus.kind, 'domino');
    assert.equal(s.res.g, gBeforeDom + D.C.MIRROR_DOMINO_GOLD);
    assert.equal(s.dom.ok, 1);

    // Через неделю, в канун следующего Чт → запускается Засада Порока (Чт — слабый день Тела)
    s.day = '2026-10-14';
    M.dayEnd(s, '2026-10-15', {});
    assert.ok(s.amb && s.amb.f === 0 && s.amb.wd === 4 && s.amb.brk === 0);

    // Повторный срыв в слабый день усиливается ×1.5!
    const sFail = JSON.parse(JSON.stringify(s));
    M.dayEnd(sFail, '2026-10-16', { silent: [2, 0, 0, 0] });
    assert.equal(sFail.fac[0].sh[sFail.fac[0].sh.length - 1], 3, 'Засада усилила тени в слабый день ×1.5 (2 → 3)');

    // Слом Проклятия: реальное дело сферы Тело в Чт → −2 тени, +35 💰, +2 XP полкам, Чт отвоёван!
    const gPre = s.res.g;
    const br = M.applyDeed(s, { kind: 'habit', sphere: 'body', rank: 'A' });
    assert.equal(br.mirrorBonus.kind, 'ambush');
    assert.equal(s.res.g, gPre + D.C.MIRROR_AMBUSH_GOLD);
    assert.equal(s.amb.brk, 1);
    assert.ok(s.mww & (1 << 4), 'четверг записан в отвоёванные дни mww');
});

test('3.13 Пиллар 2 «Живая Фокус-осада»: этапы 5/15/25 мин, боевой прорыв (+15 духа, пролом стен) и штраф бегства (0 ОД)', () => {
    const s = fresh();
    const t0 = 1760000000000;
    const gar0 = s.gar[7];
    const st = M.startFocusSiege(s, 0, 7, { id: 101, name: 'Глубокая работа' }, t0, 1500);
    assert.equal(st.ok, true);
    assert.equal(M.startFocusSiege(s, 0, 15, null, t0, 1500).reason, 'active', 'вторая осада одновременно запрещена');

    // Этап 1 (5:00+): авторазведка узла
    const r1 = M.tickFocusSiege(s, t0 + 330 * 1000);
    assert.equal(r1.milestone, 1);
    assert.equal(M.isScouted(s, 7), true);

    // Этап 2 (15:00+): таран снимает −8% гарнизона
    const r2 = M.tickFocusSiege(s, t0 + 950 * 1000);
    assert.equal(r2.milestone, 2);
    assert.ok(s.gar[7] < gar0);

    // Этап 3 (25:00): полный боевой прорыв → s.fsb = 7, +15 духа и пробитые стены в бою, строго 0 ОД
    const r3 = M.tickFocusSiege(s, t0 + 1505 * 1000);
    assert.equal(r3.done, true);
    assert.equal(s.fs, undefined);
    assert.equal(s.fsb, 7);
    assert.deepEqual(s.ap, [0, 0, 0, 0], 'Фокус-осада не даёт фейковых ОД');
    const bt = B.createBattle(s, 0, 7, null, []);
    assert.equal(bt.focusBreach, true);
    assert.equal(bt.hasRam, true);

    // Досрочное бегство с осады → +0.5 тени врагу
    M.startFocusSiege(s, 1, 15, { id: 102, name: 'Чтение' }, t0, 1500);
    const shBefore = M.facSum(s, 1);
    const ab = M.abortFocusSiege(s);
    assert.equal(ab.ok, true);
    assert.equal(s.fs, undefined);
    assert.ok(M.facSum(s, 1) >= shBefore + 0.5, 'бегство даёт +0.5 тени');
});

test('3.13 Пиллар 3 «Призрак Прошлого Себя» + ленивый sanitizeC3', () => {
    const m1 = fresh();
    m1.heroes[0].army = { t1: 18, t5: 3 };
    m1.done = true;
    M.weekEnd(m1);
    const m2 = M.newMap(m1, undefined, 'Утренний бег');
    assert.ok(m2.gh && m2.gh.mp === 1 && m2.gh.pillar === 'Утренний бег' && m2.gh.beaten === 0);
    assert.ok(M.ghostPace(m2), 'на Карте 2 работает гонка темпа с Призраком');

    // 3-фланговая Дуэль Чести с собственной армией прошлого (0 ОД, 0 гибели полков)
    m2.heroes[0].army = { t1: 80, t5: 8 };
    const bt = B.createBattle(m2, 0, 0, null, [], { mode: 'ghost' });
    assert.equal(bt.mode, 'ghost');
    assert.ok(bt.eRegs.every((r) => r.name.startsWith('Призрак:')));
    B.startBattle(bt);
    while (bt.phase >= 1 && bt.phase <= 3) B.stepPhase(bt, B.ORDERS[bt.phase][0].id);
    const gBefore = m2.res.g;
    const res = M.resolveGhostDuel(m2, 0, bt.outcome);
    assert.equal(res.ok, true);
    assert.equal(res.win, true);
    assert.equal(m2.gh.beaten, 1);
    assert.equal(m2.ghw, 1);
    assert.equal(m2.res.g, gBefore + D.C.GHOST_DUEL_GOLD);
    assert.deepEqual(m2.ap, [0, 0, 0, 0], 'Дуэль Чести строго 0 ОД');

    // sanitizeC3: ленивые поля 3.13 переживают roundtrip, чистый сейв не обрастает полями
    m2.mw = [[2, 0, 0, 0, 3, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    m2.amb = { f: 0, wd: 4, brk: 0 }; m2.mww = 16; m2.fsb = 7;
    const clean = G.sanitizeC3(m2, '2026-10-08');
    assert.equal(clean.mw[0][4], 3);
    assert.equal(clean.amb.wd, 4);
    assert.equal(clean.mww, 16);
    assert.equal(clean.fsb, 7);
    assert.equal(clean.gh.pillar, 'Утренний бег');
    assert.equal(clean.ghw, 1);
    const freshClean = G.sanitizeC3(M.newState('2026-10-08'), '2026-10-08');
    assert.equal(freshClean.mw, undefined);
    assert.equal(freshClean.gh, undefined);
    assert.equal(freshClean.fs, undefined);
});
