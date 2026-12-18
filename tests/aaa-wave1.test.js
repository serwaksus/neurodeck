'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const c3Data = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
const NDSmart = require(path.join(ROOT, 'js/smart-habits.js'));
const NDSched = require(path.join(ROOT, 'js/schedule.js'));

function extractFn(src, name) {
    const start = src.indexOf('function ' + name + '(');
    assert.ok(start >= 0, 'function ' + name + ' not found');
    let depth = 0, i = src.indexOf('{', start);
    for (; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error('unclosed ' + name);
}

test('AAA-1.1: STARTER_DECK has 4 cards covering all 4 Kingdom spheres (body, mind, spirit, ties)', () => {
    const m = appSrc.match(/const STARTER_DECK\s*=\s*(\[[\s\S]*?\]);/);
    assert.ok(m, 'STARTER_DECK found');
    const deck = new Function('return ' + m[1])();
    assert.equal(deck.length, 4, 'STARTER_DECK must have 4 cards');
    const spheres = new Set(deck.map((c) => c3Data.SPHERE_OF_STAT[c.stat]));
    assert.deepEqual([...spheres].sort(), ['body', 'mind', 'spirit', 'ties'], 'all 4 spheres covered');
});

test('AAA-1.2: bottom-nav has exactly 4 primary tabs and segmented .nd-subnav exists in deck/quests/hero/inv', () => {
    const navMatch = html.match(/<footer class="bottom-nav">([\s\S]*?)<\/footer>/);
    assert.ok(navMatch, 'bottom-nav found');
    const views = [...navMatch[1].matchAll(/data-view="([^"]+)"/g)].map((x) => x[1]);
    assert.deepEqual(views, ['deck', 'strongholds', 'hero', 'stats'], '4 primary bottom tabs');
    for (const id of ['view-deck', 'view-quests', 'view-hero', 'view-inv']) {
        const idx = html.indexOf('id="' + id + '"');
        assert.ok(idx > -1, id + ' exists');
        const slice = html.slice(idx, idx + 700);
        assert.ok(slice.includes('class="nd-subnav"'), id + ' contains .nd-subnav');
    }
    assert.match(css, /\.nd-subtab\s*\{[^}]*min-height:\s*44px/, '.nd-subtab min-height >= 44px');
});

test('AAA-1.3: Campaign 1.0/2.0 anachronisms removed or wrapped in ndT()', () => {
    assert.ok(!appSrc.includes("'Добро пожаловать в подземелье.'") || appSrc.includes("ndT('Добро пожаловать в подземелье.'"), 'dungeon greeting wrapped in ndT');
    assert.ok(appSrc.includes("ndT('✅ За ранг-ап: карточка растёт, +1 очко атрибута, +1 к побегу', 'hlp_rank')"), 'help tooltip wrapped in ndT');
    assert.ok(html.includes('id="statStrongholdsLabel"'), 'Hero summary strongholds label has id for Kingdom override');
});

test('AAA-1.4: getMSKDate/getMSKDayKey, NDSmart and NDSchedule support default MSK, local TZ, and rolloverHour 0..5', () => {
    const getMSKDateSrc = extractFn(appSrc, 'getMSKDate');
    const getMSKDayKeySrc = extractFn(appSrc, 'getMSKDayKey');
    const runAppDay = (ts, cfg) => {
        const ls = cfg ? { getItem: (k) => (k === 'neurodeck_tz_cfg' ? JSON.stringify(cfg) : null) } : undefined;
        return new Function('localStorage', getMSKDateSrc + '\n' + getMSKDayKeySrc + '\nreturn getMSKDayKey(' + ts + ');')(ls);
    };

    // 2026-12-18T00:30:00Z = 03:30 MSK (+3)
    const tsEarly = Date.UTC(2026, 11, 18, 0, 30, 0);
    // 1) Default (no localStorage) -> UTC+3, rollover 0 => 2026-12-18
    assert.equal(runAppDay(tsEarly, null), '2026-12-18');
    // 2) MSK with rolloverHour 4: 03:30 MSK < 04:00 => still 2026-12-17
    assert.equal(runAppDay(tsEarly, { mode: 'msk', rolloverHour: 4 }), '2026-12-17');
    // 3) MSK with rolloverHour 4 at 04:30 MSK (01:30 UTC) => 2026-12-18
    const tsAfterRoll = Date.UTC(2026, 11, 18, 1, 30, 0);
    assert.equal(runAppDay(tsAfterRoll, { mode: 'msk', rolloverHour: 4 }), '2026-12-18');

    // Verify NDSmart and NDSchedule with mocked global localStorage
    const prevLs = global.localStorage;
    try {
        global.localStorage = { getItem: (k) => (k === 'neurodeck_tz_cfg' ? JSON.stringify({ mode: 'msk', rolloverHour: 4 }) : null) };
        assert.equal(NDSmart.mskDayKey(tsEarly), '2026-12-17');
        assert.equal(NDSmart.mskDayKey(tsAfterRoll), '2026-12-18');
        assert.equal(NDSched.mskDayFromTs(tsEarly), '2026-12-17');
        assert.equal(NDSched.mskDayFromTs(tsAfterRoll), '2026-12-18');
        // getTimeSlot uses clock time WITHOUT rollover subtraction: 06:30 MSK (03:30 UTC) is 'morning' even with rolloverHour=4
        const tsMorning = Date.UTC(2026, 11, 18, 3, 30, 0);
        assert.equal(NDSmart.getTimeSlot(tsMorning), 'morning');
    } finally {
        if (prevLs === undefined) delete global.localStorage;
        else global.localStorage = prevLs;
    }
});
