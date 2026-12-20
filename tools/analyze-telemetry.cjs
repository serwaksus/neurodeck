#!/usr/bin/env node
'use strict';
// NeuroDeck 14-Day Playtest Telemetry Analyzer (Wave AAA-15, P6.5)
// Reads nd-config telemetry.jsonl (+ rotated .1/.2) and outputs privacy-safe retention & balance KPIs.
const fs = require('node:fs');
const path = require('node:path');

function readJsonlFiles(basePath) {
  const candidates = [basePath + '.2', basePath + '.1', basePath].filter((p) => fs.existsSync(p));
  const records = [];
  for (const file of candidates) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const s = line.trim();
      if (!s) continue;
      try {
        const obj = JSON.parse(s);
        if (obj && typeof obj === 'object') records.push(obj);
      } catch (_) {}
    }
  }
  return records;
}

function analyzeRecords(records) {
  const sessions = new Map();
  let deedsTotal = 0, deedsPlanned = 0;
  let battlesTotal = 0, battlesWin = 0, battlesRetreat = 0;
  let vowsActive = 0, vowsChecked = 0;
  const mapWeeks = [];
  const goldBalances = [];

  for (const rec of records) {
    const p = (rec && rec.payload && typeof rec.payload === 'object') ? rec.payload : rec;
    if (!p || typeof p !== 'object') continue;
    const cid = String(p.cohortId || p.sessionId || p.clientHash || 'anon');
    const dayIdx = Number.isFinite(Number(p.dayIndex)) ? Math.max(0, Math.floor(Number(p.dayIndex))) : 0;
    if (!sessions.has(cid)) sessions.set(cid, new Set());
    sessions.get(cid).add(dayIdx);

    if (Number.isFinite(Number(p.deedsDone))) deedsTotal += Math.max(0, Number(p.deedsDone));
    if (Number.isFinite(Number(p.deedsPlanned))) deedsPlanned += Math.max(0, Number(p.deedsPlanned));
    if (Number.isFinite(Number(p.battles))) battlesTotal += Math.max(0, Number(p.battles));
    if (Number.isFinite(Number(p.wins))) battlesWin += Math.max(0, Number(p.wins));
    if (Number.isFinite(Number(p.retreats))) battlesRetreat += Math.max(0, Number(p.retreats));
    if (Number.isFinite(Number(p.mapClearWeeks)) && Number(p.mapClearWeeks) > 0) mapWeeks.push(Number(p.mapClearWeeks));
    if (Number.isFinite(Number(p.gold))) goldBalances.push(Number(p.gold));
    if (typeof p.vowsCount === 'number') {
      vowsChecked++;
      if (p.vowsCount > 0) vowsActive++;
    }
  }

  const totalCohorts = sessions.size;
  const retention = { d1: 0, d3: 0, d7: 0, d14: 0 };
  const dropOffDay = {};
  for (const days of sessions.values()) {
    const maxDay = Math.max(...days);
    if (days.has(1) || maxDay >= 1) retention.d1++;
    if (maxDay >= 3) retention.d3++;
    if (maxDay >= 7) retention.d7++;
    if (maxDay >= 14) retention.d14++;
    dropOffDay[maxDay] = (dropOffDay[maxDay] || 0) + 1;
  }
  const pct = (n, d) => (d > 0 ? Math.round((n * 1000) / d) / 10 : 0);
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 0);

  const report = {
    records: records.length,
    cohorts: totalCohorts,
    retentionPct: {
      D1: pct(retention.d1, totalCohorts),
      D3: pct(retention.d3, totalCohorts),
      D7: pct(retention.d7, totalCohorts),
      D14: pct(retention.d14, totalCohorts)
    },
    deedCompletionPct: pct(deedsTotal, deedsPlanned),
    battleWinPct: pct(battlesWin, battlesTotal),
    battleRetreatPct: pct(battlesRetreat, battlesTotal),
    avgMapClearWeeks: avg(mapWeeks),
    avgGold: avg(goldBalances),
    vowsAdoptionPct: pct(vowsActive, vowsChecked),
    dropOffDay,
    alerts: []
  };

  if (totalCohorts >= 5 && report.retentionPct.D7 < 35) report.alerts.push('LOW_D7_RETENTION');
  if (battlesTotal >= 10 && report.battleWinPct < 55) report.alerts.push('HIGH_DEFEAT_RATE');
  if (goldBalances.length >= 5 && report.avgGold > 350) report.alerts.push('GOLD_INFLATION');
  return report;
}

function formatMarkdown(r) {
  return [
    '# NeuroDeck Playtest Telemetry Report',
    `- Records: **${r.records}** · Cohorts: **${r.cohorts}**`,
    `- Retention: **D1 ${r.retentionPct.D1}%** · **D3 ${r.retentionPct.D3}%** · **D7 ${r.retentionPct.D7}%** · **D14 ${r.retentionPct.D14}%**`,
    `- Deeds Completion: **${r.deedCompletionPct}%** · Battle Win Rate: **${r.battleWinPct}%** (Retreat ${r.battleRetreatPct}%)`,
    `- Avg Map Clear: **${r.avgMapClearWeeks} wks** · Avg Gold: **${r.avgGold}** · Crown Vows Adoption: **${r.vowsAdoptionPct}%**`,
    `- Balance Alerts: ${r.alerts.length ? r.alerts.join(', ') : 'None (healthy)'}`
  ].join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--input');
  const inputPath = idx >= 0 && args[idx + 1] ? path.resolve(args[idx + 1]) : '/var/lib/neurodeck-config/telemetry.jsonl';
  const asJson = args.includes('--json');
  const records = readJsonlFiles(inputPath);
  const rep = analyzeRecords(records);
  console.log(asJson ? JSON.stringify(rep, null, 2) : formatMarkdown(rep));
}

module.exports = { readJsonlFiles, analyzeRecords, formatMarkdown };
