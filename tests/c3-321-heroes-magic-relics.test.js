'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const B = require('../js/campaign3/c3-battle.js');
const G = require('../js/state-guards.js');

function fresh(day = '2026-12-13') {
  M.setRelics(null);
  return M.newState(day, 1);
}

describe('NeuroDeck 3.21 «Орден и Арсенал»: герои, перки, ульты, реликвии и магия 2.0', () => {
  it('4 характеристики HoMM3 растут с уровнем, статами Странника и Короной Архонта (+1 к лимиту маны)', () => {
    const s = fresh();
    const h0 = M.heroStats(s, 0);
    assert.deepEqual({ atk: h0.atk, def: h0.def, spwr: h0.spwr, lead: h0.lead }, { atk: 3, def: 2, spwr: 1, lead: 2 });
    assert.equal(h0.bonusAtk, 0);
    assert.equal(M.manaMax(s), 4);

    s.heroes[0].lvl = 4;
    const h4 = M.heroStats(s, 0);
    assert.ok(h4.atk > h0.atk && h4.def > h0.def && h4.lead > h0.lead);

    const rb = M.calcRelicBonuses({ head: { id: 'crownArchon', rank: 'S' } }, null, null, { str: 20, end: 15, int: 25, cha: 10 });
    M.setRelics(rb);
    assert.equal(M.manaMax(s), 5, 'Корона Архонта поднимает потолок Маны 4 → 5');
    const hCrown = M.heroStats(s, 0);
    assert.equal(hCrown.bonusAtk, 3, '2 от Силы Странника + 1 от Короны');
    assert.equal(hCrown.bonusDef, 2, '1 от Стойкости + 1 от Короны');
    assert.equal(hCrown.bonusSpwr, 3, '2 от Интеллекта + 1 от Короны');
    assert.equal(hCrown.bonusLead, 2, '1 от Харизмы + 1 от Короны');
    M.setRelics(null);
  });

  it('перки (ур. 2/4/6), Озарение от дела (2 → 3 выбора), ранний путь на ур. 2 и Логистика без бесплатных ОД', () => {
    const s = fresh();
    assert.equal(M.perkOffer(s, 0).length, 0, 'на ур. 1 слотов перков нет');
    assert.equal(M.chooseSpec(s, 0, 'a').reason, 'skill', 'на ур. 1 и sk=0 путь закрыт');

    s.heroes[0].lvl = 2;
    assert.equal(M.perkOffer(s, 0).length, 2, 'без дела сегодня — 2 перка на выбор');
    s.dc[0] = 1;
    const offer3 = M.perkOffer(s, 0);
    assert.equal(offer3.length, 3, 'с делом сферы сегодня открывается 3-й слот Озарения');
    assert.ok(M.pickPerk(s, 0, offer3[0]).ok);
    assert.equal(M.heroPerks(s, 0).length, 1);
    assert.equal(M.perkOffer(s, 0).length, 0, 'слот ур. 2 занят');
    assert.ok(M.chooseSpec(s, 0, 'a').ok, 'ранний выбор пути доступен с ур. 2');

    // Логистика: 0 бесплатных ОД, но 1-й трудный шаг в день (cost >= 2) дешевле на 1 ОД
    const sLog = fresh();
    sLog.heroes[0].lvl = 2;
    sLog.hp = [['log'], [], [], []];
    sLog.heroes[0].node = 2;
    const swamp = D.NODES.findIndex((n) => n.type === 'swamp');
    assert.ok(swamp >= 0);
    assert.equal(M.nodeCost(sLog, swamp, 0), 1, 'первый трудный переход стоит 1 вместо 2 ОД');
    sLog.hpd = 1;
    assert.equal(M.nodeCost(sLog, swamp, 0), 2, 'после использования дневной скидки цена снова 2 ОД');
    M.dayEnd(sLog, '2026-12-14', {});
    assert.equal(sLog.hpd, undefined, 'dayEnd сбрасывает hpd');
  });

  it('эволюция ульты на ур. 4+ (все 4×2 веток работают в бою)', () => {
    for (let h = 0; h < 4; h++) {
      for (const br of ['a', 'b']) {
        const s = fresh();
        s.heroes[h].lvl = 3;
        assert.equal(M.chooseUltEvo(s, h, br).reason, 'level');
        s.heroes[h].lvl = 4;
        assert.ok(M.chooseUltEvo(s, h, br).ok);
        assert.equal(M.chooseUltEvo(s, h, br === 'a' ? 'b' : 'a').reason, 'chosen');
        s.heroes[h].node = 5; s.heroes[h].army = { t1: 14, t2: 6, t4: 2 }; s.ap[h] = 4; s.dc[h] = 1; s.mpw = 2;
        const bt = B.createBattle(s, h, 7, null, []);
        B.startBattle(bt);
        assert.equal(bt.ultEvo, br);
        const abRes = B.useAbility(bt, 1);
        assert.ok(abRes.ok, `ульта героя ${h} ветка ${br} должна срабатывать`);
      }
    }
  });

  it('полевые реликвии (2 слота), пробуждение от дела, 4 мини-сета и передача между героями', () => {
    const s = fresh();
    s.bag = ['std', 'horn', 'scep', 'orb'];
    assert.ok(M.equipFieldRelic(s, 0, 'std').ok);
    assert.ok(M.equipFieldRelic(s, 0, 'horn').ok);
    const rf0 = M.heroFieldRelics(s, 0);
    assert.deepEqual(rf0.slots, ['std', 'horn']);
    assert.deepEqual(rf0.sets, ['assault'], 'Комплект Авангарда активирован');
    assert.equal(rf0.awakened, false);
    s.dc[0] = 1;
    assert.equal(M.heroFieldRelics(s, 0).awakened, true, 'дело сферы пробуждает реликвии');

    // Рог Братства ✦ сохраняет +1 ОД при переносе на завтра (без создания бесплатных ОД)
    s.ap[0] = 5;
    M.dayEnd(s, '2026-12-14', {});
    assert.equal(s.ap[0], D.C.AP_CARRY + 1);

    // Передача реликвии другому герою и снятие
    assert.ok(M.transferFieldRelic(s, 0, 0, 1).ok);
    assert.equal(M.heroFieldRelics(s, 1).slots[0], 'std');
    assert.equal(M.heroFieldRelics(s, 0).slots[0], null);
    assert.ok(M.unequipFieldRelic(s, 1, 0).ok);
    assert.ok(s.bag.includes('std'));
  });

  it('все 9 Живых артефактов Странника: Щит Воли, Кольцо Прозрения, Меч Дисциплины и Амулет Фокуса', () => {
    const s = fresh();
    const rb = M.calcRelicBonuses({
      weapon: { id: 'swordDiscipline', rank: 'A' },
      shield: { id: 'shieldWill', rank: 'A' },
      amulet: { id: 'amuletFocus', rank: 'S' },
      ring2: { id: 'ringInsight', rank: 'A' },
      head: { id: 'crownArchon', rank: 'S' }
    }, null, null, null);
    M.setRelics(rb);

    // Кольцо Прозрения открывает Военный совет даже при s.dc[0] === 0
    s.heroes[0].node = 5; s.heroes[0].army = { t1: 10, t4: 1 }; s.ap[0] = 4; s.mpw = 4;
    const bt = B.createBattle(s, 0, 7, null, []);
    B.startBattle(bt);
    assert.equal(bt.council, true, 'Кольцо Прозрения открывает Военный совет без дела сферы');
    assert.equal(B.effectiveSpellCost(bt, 'blind'), 1, 'Амулет Фокуса удешевляет первое 2✨ заклинание до 1✨');
    assert.ok(B.castBattleSpell(bt, 'blind', 1).ok);
    assert.equal(bt.spellCost, 1);

    // Щит Воли 1×/бой спасает полк от гибели при летальном уроне
    const btSave = B.createBattle(s, 0, 7, null, []);
    B.startBattle(btSave);
    btSave.pRegs.forEach((r) => { r.hp = 1; });
    B.stepPhase(btSave, 'charge', 1);
    assert.equal(btSave.shieldWillUsed, true, 'Щит Воли сработал при летальном уроне');
    M.setRelics(null);
  });

  it('Боевая магия 2.0: 8 заклинаний, выбор фланга, Резонанс, 1 каст/фазу и 100% точность previewOrder', () => {
    const s = fresh();
    for (let i = 0; i < 4; i++) { s.heroes[i].lvl = 2; s.dc[i] = 1; }
    s.heroes[0].node = 5; s.heroes[0].army = { t1: 16, t2: 6, t4: 2 }; s.ap[0] = 4; s.mpw = 4;
    assert.equal(M.unlockedBattleSpells(s).length, 8, 'все 8 боевых заклинаний открыты на ур. 2');

    // Проверяем каждое из 8 боевых заклинаний + точное совпадение previewOrder с реальным stepPhase
    for (const spId of D.BATTLE_SPELL_KEYS) {
      const bt = B.createBattle(s, 0, 7, null, []);
      B.startBattle(bt);
      B.setSpellTarget(bt, 0);
      assert.ok(B.previewSpell(bt, spId, 0).length > 4);
      const res = B.castBattleSpell(bt, spId);
      assert.ok(res.ok, `заклинание ${spId} должно применяться`);
      assert.equal(bt.spellFlank, 0, `заклинание ${spId} бьёт по выбранному левому флангу`);
      assert.equal(B.castBattleSpell(bt, 'bloodlust').reason, 'used', 'второй каст в той же фазе запрещён');
      if (!res.done) {
        const pred = B.previewOrder(bt, 'charge');
        assert.ok(pred, 'Военный совет строит прогноз после каста');
        const beforeP = bt.pRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0);
        const beforeE = bt.eRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0);
        B.stepPhase(bt, 'charge', B.volleyTarget(bt));
        const afterP = bt.pRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0) - beforeP;
        const afterE = bt.eRegs.reduce((a, r) => a + (r.maxHp - r.hp), 0) - beforeE;
        assert.equal(afterP, pred.player.hp, `прогноз потерь игрока совпал после ${spId}`);
        assert.equal(afterE, pred.enemy.hp, `прогноз потерь врага совпал после ${spId}`);
      }
    }

    // Многофазовый каст: Ф1 Цепная молния → шаг → Ф2 Воскрешение
    const bt2 = B.createBattle(s, 0, 7, null, []);
    B.startBattle(bt2);
    assert.ok(B.castBattleSpell(bt2, 'chain', 1).ok);
    const st1 = B.stepPhase(bt2, 'shieldwall', 1);
    if (!st1.done) {
      assert.ok(B.castBattleSpell(bt2, 'resurrect', 1).ok, 'в Фазе 2 снова можно колдовать при наличии маны');
      assert.equal(bt2.spellsCast.length, 2);
      assert.equal(bt2.spellCost, 4);
    }
  });

  it('sanitizeC3: ленивые поля 3.21 = 0 Б на чистом сейве и байт-стабильный раундтрип на заполненном', () => {
    const clean = fresh();
    const s1 = G.sanitizeC3(clean);
    assert.equal(JSON.stringify(s1), JSON.stringify(clean));
    assert.equal(s1.hp, undefined);
    assert.equal(s1.ue, undefined);
    assert.equal(s1.eq, undefined);
    assert.equal(s1.bag, undefined);
    assert.equal(s1.scr, undefined);
    assert.equal(s1.hpd, undefined);

    clean.heroes[0].lvl = 4;
    clean.hp = [['log', 'med'], [], [], []];
    clean.ue = ['a', null, null, null];
    clean.eq = [['std', 'horn'], [null, null], [null, null], [null, null]];
    clean.bag = ['axe', 'orb'];
    clean.scr = 7;
    clean.hpd = 1;
    const r1 = G.sanitizeC3(clean);
    const r2 = G.sanitizeC3(JSON.parse(JSON.stringify(r1)));
    assert.equal(JSON.stringify(r2), JSON.stringify(r1), 'раундтрип 3.21 байт-стабилен');
  });
});
