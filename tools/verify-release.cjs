#!/usr/bin/env node
'use strict';
// Deterministic AAA Release Packaging Verifier (Wave AAA-5)
// Checks: version parity, SW cache pin uniformity, PWA manifest store fields,
// precache shell file existence, social-front.v1.json checksum, and app.js budget.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const errs = [];
const ok = [];

function check(cond, msg) {
  if (cond) ok.push(msg);
  else errs.push(msg);
}

function cmpSemver(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

// 1. Version triple-sync
const cargo = read('src-tauri/Cargo.toml');
const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
const nb = read('js/native-bridge.js');
const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
const nbVer = (nb.match(/liveCur\s*\|\|\s*'([^']+)'/) || [])[1];
check(Boolean(cargoVer) && cmpSemver(cargoVer, '3.58.0') >= 0, `Cargo.toml version ${cargoVer} >= 3.58.0`);
check(tauri.version === cargoVer, `tauri.conf.json version (${tauri.version}) === Cargo.toml (${cargoVer})`);
check(nbVer === cargoVer, `native-bridge.js version (${nbVer}) === Cargo.toml (${cargoVer})`);
check(
  tauri.app && Array.isArray(tauri.app.windows) && tauri.app.windows[0] &&
  tauri.app.windows[0].minWidth >= 360 && tauri.app.windows[0].minHeight >= 640,
  'tauri.conf.json Desktop War Room minWidth/minHeight configured'
);

// 2. Uniform SW cache pin & 23 HTML pins
const html = read('index.html');
const sw = read('sw.js');
const htmlPins = [...html.matchAll(/(?:src|href)="[^"?]+\?v=(\d+)"/g)].map((m) => Number(m[1]));
const swPin = Number((sw.match(/const VERSION = 'nd-shell-v(\d+)';/) || sw.match(/nd-shell-v(\d+)/) || [])[1]);
const swUrlPins = [...sw.matchAll(/\?v=(\d+)/g)].map((m) => Number(m[1]));
check(htmlPins.length === 23 && new Set(htmlPins).size === 1, `index.html pins x${htmlPins.length}/23 uniform`);
check(Number.isInteger(swPin) && swPin >= 259, `sw.js VERSION pin (${swPin}) >= 259`);
check(swUrlPins.length >= 20 && new Set(swUrlPins).size === 1 && swUrlPins[0] === swPin, `sw.js SHELL pins uniform (${swUrlPins[0]}) === VERSION (${swPin})`);
check(htmlPins.length > 0 && htmlPins[0] === swPin, `index.html pin (v=${htmlPins[0]}) === sw.js (v=${swPin})`);

// 3. PWA manifest.json store readiness
const manifest = JSON.parse(read('manifest.json'));
check(Array.isArray(manifest.display_override) && manifest.display_override.includes('standalone'), 'manifest.json display_override configured');
check(Array.isArray(manifest.categories) && manifest.categories.includes('games'), 'manifest.json categories configured');
check(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3, `manifest.json shortcuts (${(manifest.shortcuts || []).length} >= 3)`);
for (const ic of (manifest.icons || [])) {
  check(fs.existsSync(path.join(ROOT, ic.src)), `manifest icon exists: ${ic.src}`);
}

// 4. SW SHELL precache files exist on disk
const shellBlock = (sw.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
const shellEntries = [...shellBlock.matchAll(/'([^']+)'/g)].map((m) => m[1].split('?')[0]);
const missingShell = shellEntries.filter((u) => u !== './' && !fs.existsSync(path.join(ROOT, u)));
check(shellBlock.length > 0 && shellEntries.length >= 20, `sw.js SHELL array parsed (${shellEntries.length} entries >= 20)`);
check(missingShell.length === 0, `sw.js SHELL files on disk (${shellEntries.length} checked, missing=${missingShell.length})`);
check(shellEntries.includes('js/social.js') && shellEntries.includes('js/i18n.js') && shellEntries.includes('js/aaa-horizon2.js') && shellEntries.includes('js/aaa-horizon3.js') && shellEntries.includes('config/social-front.v1.json'), 'sw.js SHELL includes Wave AAA-5..15 modules');

// 5. Social Front artifact checksum & schema validation
const NDSocial = require('../js/social.js');
const frontDoc = JSON.parse(read('config/social-front.v1.json'));
const validFront = NDSocial.validateArtifact(frontDoc, Date.now());
check(Boolean(validFront), `config/social-front.v1.json valid (week=${frontDoc.week}, checksum=${frontDoc.checksum})`);

// 5b. Lazy EN Content Pack (Wave AAA-14)
const enPackRaw = read('config/i18n-en-content.v1.json');
const enPack = JSON.parse(enPackRaw);
check(enPack && enPack.events && Object.keys(enPack.events).length === 80 && enPack.bosses && Object.keys(enPack.bosses).length === 11 && !/[А-Яа-яЁё]/.test(enPackRaw), 'config/i18n-en-content.v1.json valid (80 events, 11 bosses, 0 Cyrillic)');

// 6. Raw app.js budget
const appBytes = fs.statSync(path.join(ROOT, 'js', 'app.js')).size;
check(appBytes < 330 * 1024, `raw js/app.js (${(appBytes / 1024).toFixed(2)} KiB) < 330 KiB`);

if (errs.length) {
  console.error('RELEASE CHECK FAILED (' + errs.length + ' issues):');
  for (const e of errs) console.error('  ✗ ' + e);
  process.exit(1);
}
console.log(`RELEASE READY v${cargoVer} (pin ${swPin}) — ${ok.length}/${ok.length} gates PASS`);
