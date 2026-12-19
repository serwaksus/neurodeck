'use strict';
// Верификатор UI-ассетов (дополнение к check:js): index.html + css/style.css.
// Использование: node tests/verify-ui-assets.cjs css/style.css index.html
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
let ok = true;
for (const rel of process.argv.slice(2)) {
    const abs = path.join(root, rel);
    const src = fs.readFileSync(abs, 'utf8');
    let fileOk = true;
    const checks = [];
    if (rel.endsWith('.css')) {
        const open = (src.match(/{/g) || []).length;
        const close = (src.match(/}/g) || []).length;
        fileOk = fileOk && open === close;
        checks.push('braces ' + open + '/' + close);
        for (const cls of ['.siege-alarm', '.totem-row', '.totem-opt', '.tower-card']) {
            const has = src.includes(cls);
            fileOk = fileOk && has;
            checks.push(cls + (has ? ' ok' : ' MISSING'));
        }
    } else if (rel.endsWith('.html')) {
        const pins = (src.match(/v=\d+/g) || []);
        fileOk = fileOk && pins.length === 23 && new Set(pins).size === 1 && !src.includes('?v=80'); // 3.24: icons.js + sync-merge.js + smart-habits.js
        checks.push('pins x' + pins.length + '/23 unique=' + new Set(pins).size);
        const totem = src.includes('id="totemCard"');
        fileOk = fileOk && totem;
        checks.push('totemCard ' + (totem ? 'ok' : 'MISSING'));
        const cal = src.indexOf('streakCalendar');
        const tot = src.indexOf('totemCard');
        fileOk = fileOk && cal > -1 && tot > cal;
        checks.push('order streak<totem ' + (cal > -1 && tot > cal ? 'ok' : 'BAD'));
    }
    ok = ok && fileOk;
    console.log('VERIFY ' + rel + ' [' + abs + ']: ' + (fileOk ? 'PASS' : 'FAIL') + ' (' + checks.join(', ') + ')');
}
// Проверяем существование всех локальных url(...) во всех css/*.css (ловит битые пути вроде ../assets/art/fog.webp)
const cssDir = path.join(root, 'css');
const missingCssUrls = [];
let cssUrlCount = 0;
for (const fname of fs.readdirSync(cssDir).filter((f) => f.endsWith('.css')).sort()) {
    const cssPath = path.join(cssDir, fname);
    const rawCss = fs.readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of rawCss.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)) {
        const ref = m[2].trim();
        if (!ref || ref.startsWith('#') || ref.startsWith('data:') || /^(?:https?:)?\/\//i.test(ref)) continue;
        cssUrlCount++;
        const cleanRef = ref.split(/[?#]/)[0];
        const resolved = path.resolve(cssDir, cleanRef);
        if (!fs.existsSync(resolved)) {
            missingCssUrls.push(`css/${fname}: ${ref} -> ${path.relative(root, resolved)}`);
        }
    }
}
const cssUrlsOk = missingCssUrls.length === 0;
ok = ok && cssUrlsOk;
console.log('VERIFY css/*.css url(...): ' + (cssUrlsOk ? 'PASS' : 'FAIL') + ' (' + cssUrlCount + ' checked' + (cssUrlsOk ? '' : ', missing: ' + missingCssUrls.join('; ')) + ')');
console.log('verified: css/style.css index.html -> ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
