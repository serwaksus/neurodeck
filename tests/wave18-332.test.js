'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const NDSmart = require(path.join(ROOT, 'js/smart-habits.js'));
const S = require(path.join(ROOT, 'js/schedule.js'));
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const c3UiSrc = fs.readFileSync(path.join(ROOT, 'js/ui/campaign3.js'), 'utf8');

test('W18.1 buildCardHeatmapHtml: skip/miss не рисуются как ✓, а spark из history рисуется как ⚡', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');
  const cards = [
    { id: 1, name: 'Медитация', stat: 'wil' },
    { id: 2, name: 'Традиция', stat: 'str', trad: { s: '2026-10-01' } }
  ];
  const hero = {
    cardHistory: {
      '2026-12-15': { 1: 'done' },
      '2026-12-14': { 1: true },
      '2026-12-13': { 1: 'spark' },
      '2026-12-12': { 1: 'skip' },
      '2026-12-11': { 1: 'miss' }
    }
  };
  const html = NDSmart.buildCardHeatmapHtml(cards, hero, (x) => String(x), now);
  assert.ok(!html.includes('Традиция'), 'Традиции скрыты в матрице 4 недель');
  assert.equal((html.match(/class="hm-cell is-done">✓<\/td>/g) || []).length, 2, 'Ровно 2 реальных выполнения (true и done)');
  assert.equal((html.match(/class="hm-cell">⚡<\/td>/g) || []).length, 1, 'Искра из cardHistory рисуется как ⚡, а не ✓');
});

test('W18.2 buildInsightsHtml, buildPatternMatrix и sortCardsForNow честно обрабатывают skip/miss и spark из history', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');
  const cards = [
    { id: 1, name: 'Чтение', stat: 'int', meta: '🧠 20 мин · вечер', firstCompletedAt: now - 14 * 86400000, totalCompletions: 8, streak: 4 },
    { id: 2, name: 'Бег', stat: 'str', meta: '⚔ 20 мин · утро', firstCompletedAt: now - 14 * 86400000, totalCompletions: 1, streak: 0 }
  ];
  const hist = {};
  for (let i = 0; i < 10; i++) {
    const dk = S.shiftDayKey('2026-12-15', -i);
    // Карта 1 реально выполнена 8/10, карта 2 — только 1/10 (остальные 9 дней = skip/miss!)
    hist[dk] = {
      1: i < 8 ? true : 'skip',
      2: i === 0 ? 'done' : (i % 2 === 0 ? 'skip' : 'miss')
    };
  }
  const html = NDSmart.buildInsightsHtml(cards, { cardHistory: hist }, S, (x) => String(x), false, now);
  assert.ok(html.includes('Лучше всего идёт <b class="ins-good">Чтение</b> — 80%'), 'Чтение = 80%, skip не завышает: ' + html);
  assert.ok(html.includes('Хуже всего <b class="ins-bad">Бег</b> — 10%'), 'Бег = 10%, 9 skip/miss не считаются выполнением: ' + html);

  // buildPatternMatrix: unstarted card with only 'skip' on past days isn't flagged as active
  const pm = NDSmart.buildPatternMatrix(
    [{ id: 9, name: 'Новая', stat: 'str', meta: '⚔ 10 мин · утро' }],
    { cardHistory: { '2026-12-10': { 9: 'skip' }, '2026-12-11': { 9: 'miss' } } },
    now,
    S
  );
  assert.equal(pm.totalEntries, 0, 'Нестартовавшая карта с одними skip/miss в прошлом не искажает матрицу');

  // sortCardsForNow: spark in cardHistory moves card below pending cards
  const cPending = { id: 20, name: 'Ожидает', meta: '⚔ 10 мин · вечер' };
  const cSparkedHist = { id: 10, name: 'С Искрой', meta: '⚔ 10 мин · утро' };
  const sorted = NDSmart.sortCardsForNow([cSparkedHist, cPending], 'morning', '2026-12-15', () => '', null, { '2026-12-15': { 10: 'spark' } });
  assert.equal(sorted[0].id, 20, 'Невыполненная карта выше карты с Искрой из cardHistory');
  assert.equal(sorted[1].id, 10, 'Карта с Искрой из cardHistory уходит вниз');
});

test('W18.3 Вынесенные графики XP и стриков (buildXpAreaChartHtml, buildStreakHeatmapHtml) и делегация в app.js', () => {
  const days = [
    { date: '2026-12-09', xp: 0 }, { date: '2026-12-10', xp: 30 }, { date: '2026-12-11', xp: 60 },
    { date: '2026-12-12', xp: 0 }, { date: '2026-12-13', xp: 100 }, { date: '2026-12-14', xp: 45 },
    { date: '2026-12-15', xp: 15 }
  ];
  const svg = NDSmart.buildXpAreaChartHtml(days, 100);
  assert.ok(svg.startsWith('<svg class="st-chart"') && svg.includes('stBarGrad'), 'SVG-график XP корректен');
  assert.equal((svg.match(/<rect class="st-bar"/g) || []).length, 7, 'Ровно 7 столбиков XP');

  const hm = NDSmart.buildStreakHeatmapHtml(
    [{ date: '2026-12-15', xp: 120 }, { date: '2026-12-14', xp: 25 }],
    null,
    Date.parse('2026-12-15T10:00:00Z')
  );
  assert.ok(hm.includes('<div class="hm-grid">') && hm.includes('<div class="hm-legend">'), 'Тепловая карта стриков имеет сетку и легенду');
  assert.equal((hm.match(/<div class="hm-cell l[0-4]"/g) || []).length, 56, 'Ровно 56 дней (8 недель)');
  assert.ok(hm.includes('l4" title="2026-12-15: 120 XP"'), 'Уровень l4 для 120 XP');
  assert.ok(appSrc.includes('NDSmart.buildXpAreaChartHtml(days, maxXp)'), 'app.js делегирует stAreaChart в NDSmart');
  assert.ok(appSrc.includes('NDSmart.buildStreakHeatmapHtml(xpHistory'), 'app.js делегирует buildStreakHeatmap в NDSmart');
  assert.ok(Buffer.byteLength(appSrc, 'utf8') < 330 * 1024, 'js/app.js уверенно ниже потолка 330 KiB');
});

test('W18.4 app.js: фикс бага repeat() в prestigeCard, защита Помодоро от Традиций и очистка таймеров при сбросе', () => {
  assert.ok(appSrc.includes("' возродилась! (' + '⭐'.repeat(card.prestige) + ')'"), 'prestigeCard повторяет только ⭐, а не всю фразу');
  assert.ok(!appSrc.includes("' возродилась! (⭐'.repeat("), 'Старый баг приоритета .repeat() удалён');
  assert.ok(appSrc.includes('if (!card || card.trad || card.rank !== \'SSS\') return;'), 'prestigeCard запрещён для Традиций');
  assert.ok(appSrc.includes('if (!ok || card.trad || card.rank !== \'SSS\' || (card.prestige || 0) >= 3) return;'), 'prestigeCard защищён от двойного подтверждения');
  assert.ok(appSrc.includes('if (!card || card.trad) return;'), 'togglePomodoro/sweepExpiredPomodoros защищены от Традиций');
  assert.ok(appSrc.includes('clearNotifTimers();'), 'fullWipeAll/newGameKeepCards чистят таймеры уведомлений и целей');
});

test('W18.5 campaign3.js: гварды forge-repair, D.FACTIONS и пленных героев в DM-действиях', () => {
  const repairIdx = c3UiSrc.indexOf('data-c3="forge-repair"');
  assert.ok(repairIdx > 0);
  const openBattleStart = c3UiSrc.indexOf('function openBattle(', repairIdx);
  const openBattleBlock = c3UiSrc.slice(openBattleStart, openBattleStart + 1000);
  assert.ok(openBattleBlock.includes('(D.FACTIONS[fi] && D.FACTIONS[fi].name)'), 'openBattle forge-repair защищён от невалидного fi');
  assert.ok(openBattleBlock.includes('!c.trad'), 'openBattle forge-repair исключает Традиции');

  const act2Idx = c3UiSrc.indexOf("if (cid === 'act2_press')");
  const act2Block = c3UiSrc.slice(act2Idx, act2Idx + 320);
  assert.ok(act2Block.includes('isHeroCaptive(s, i)'), 'act2_press пропускает пленных героев');

  const mirIdx = c3UiSrc.indexOf("if (cid === 'wk_mirror_focus')");
  const mirBlock = c3UiSrc.slice(mirIdx, mirIdx + 500);
  assert.ok(mirBlock.includes('isHeroCaptive(s, mf)'), 'wk_mirror_focus переключается на свободного героя, если целевой в плену');
});
