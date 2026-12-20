'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NDHorizon3 = require('../js/aaa-horizon3.js');
const { readJsonlFiles, analyzeRecords, formatMarkdown } = require('../tools/analyze-telemetry.cjs');

test('AAA-15.1: Armory Showcase 2.0 Hall of 11 Boss Trophies & 4-Hero Warband HTML', () => {
  const hall = NDHorizon3.buildHallOfTrophiesHtml({ defeated: [1, 3, 11], rewardChoice: { 1: 'artifact', 3: 'tribute', 11: 'insight' } });
  assert.ok(hall.includes('3/11'), 'shows 3/11 defeated count');
  assert.ok(hall.includes('🏆') && hall.includes('💰') && hall.includes('🎖'), 'shows all 3 spoil icons');
  assert.equal((hall.match(/class="nd-trophy-cell/g) || []).length, 11, 'renders all 11 crests');

  const wb = NDHorizon3.buildWarbandHtml({
    h: [{ lv: 4, st: 'shield', w: 0 }, { lv: 2, st: 'march', w: 1 }, { lv: 1, st: 'march', w: 0 }, { lv: 3, st: 'scout', w: 0 }],
    ap: [2, 1, 0, 3],
    dm: { trust: [2, -1, 0, 1] }
  }, 1);
  assert.ok(wb.includes('Ур. 2') && wb.includes('Ходы (ОД): 1') && wb.includes('Доверие: -1') && wb.includes('Ранен (1)'));
});

test('AAA-15.2: Zero-dep Byte-mode QR v2 (25x25) matrix, 3 finder patterns, valid SVG & #pair= parser', () => {
  const mat = NDHorizon3.qrMatrix('#pair=ABC-123');
  assert.equal(mat.length, 25);
  assert.equal(mat[0].length, 25);
  // Check top-left, top-right, bottom-left 7x7 finder outer corners + center dark modules
  assert.equal(mat[0][0], 1);
  assert.equal(mat[3][3], 1);
  assert.equal(mat[0][24], 1);
  assert.equal(mat[3][21], 1);
  assert.equal(mat[24][0], 1);
  assert.equal(mat[21][3], 1);
  // Timing pattern at row 6
  assert.equal(mat[6][8], 1);
  assert.equal(mat[6][9], 0);

  const svg = NDHorizon3.qrSvg('#pair=ABC-123');
  assert.ok(svg.startsWith('<svg class="nd-qr-svg" viewBox="0 0 29 29"'), 'valid 29x29 viewBox with quiet zone');
  assert.ok(svg.includes('<rect x="2" y="2"'), 'dark modules rendered');
  assert.equal(NDHorizon3.parsePairHash('#pair=abc123'), 'ABC-123');
  assert.equal(NDHorizon3.parsePairHash('#pair=XY9-7Z2'), 'XY9-7Z2');
  assert.equal(NDHorizon3.parsePairHash('#other'), '');
});

test('AAA-15.3: 14-day playtest telemetry analyzer computes D1/D3/D7/D14 retention & balance alerts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-tel-'));
  const base = path.join(tmp, 'telemetry.jsonl');
  try {
    const lines = [
      { payload: { cohortId: 'u1', dayIndex: 0, deedsDone: 4, deedsPlanned: 5, battles: 4, wins: 3, retreats: 1, gold: 120, vowsCount: 1 } },
      { payload: { cohortId: 'u1', dayIndex: 7, deedsDone: 5, deedsPlanned: 5, battles: 4, wins: 3, retreats: 0, mapClearWeeks: 11, gold: 140, vowsCount: 2 } },
      { payload: { cohortId: 'u1', dayIndex: 14, deedsDone: 4, deedsPlanned: 4, battles: 4, wins: 3, retreats: 0, gold: 160, vowsCount: 2 } },
      { payload: { cohortId: 'u2', dayIndex: 0, deedsDone: 2, deedsPlanned: 5, battles: 2, wins: 1, retreats: 0, gold: 80, vowsCount: 0 } },
      { payload: { cohortId: 'u2', dayIndex: 3, deedsDone: 3, deedsPlanned: 5, battles: 2, wins: 1, retreats: 0, gold: 90, vowsCount: 0 } }
    ];
    fs.writeFileSync(base, lines.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');
    const recs = readJsonlFiles(base);
    assert.equal(recs.length, 5);
    const rep = analyzeRecords(recs);
    assert.equal(rep.cohorts, 2);
    assert.equal(rep.retentionPct.D1, 100);
    assert.equal(rep.retentionPct.D3, 100);
    assert.equal(rep.retentionPct.D7, 50);
    assert.equal(rep.retentionPct.D14, 50);
    assert.equal(rep.avgMapClearWeeks, 11);
    assert.equal(rep.vowsAdoptionPct, 60);
    const md = formatMarkdown(rep);
    assert.ok(md.includes('D1 100%') && md.includes('D14 50%'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
