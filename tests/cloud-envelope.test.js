'use strict';
// Фаза 0 «Trust»: envelope v2 облачного сохранения.
// Контракт: чанки nd_<i> пишутся первыми, nd_meta — ПОСЛЕДНИМ как commit-pointer
// {n, t, c, id, sz}. Отпечаток c (2×FNV-1a → 64-bit hex) отсекает смешанное
// поколение чанков (обрыв пуша поверх старых данных) и повреждение.
// Легаси-meta без c читается как раньше — старые пользователи не теряют доступ.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const storage = fs.readFileSync(path.join(root, 'js', 'storage.js'), 'utf8');

function extractBlock(src, anchor) {
    const start = src.indexOf(anchor);
    assert.ok(start > -1, 'anchor not found: ' + anchor);
    let depth = 0, end = -1;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > -1, 'unbalanced braces after: ' + anchor);
    return src.slice(start, end + 1);
}
const extractStorageFn = (name) => extractBlock(storage, 'function ' + name + '(');
const mkChecksum = () => new Function(extractBlock(storage, 'function ndSnapshotChecksum(') + '; return ndSnapshotChecksum;')();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkPushRun(cs, json, onDone) {
    const run = new Function('cs', 'json', 'onDone', 'CLOUD_MAX_CHUNK', 'CLOUD_META_KEY', 'CLOUD_DATA_PREFIX',
        'updateSyncBadge', 'showToast', 'getCloudStorage', 'clearSurplusChunks', 'ndClosingGuard', 'ndSnapshotChecksum',
        extractStorageFn('pushCloudChunks') + '; return pushCloudChunks;')(
        cs, json, onDone, 4096, 'nd_meta', 'nd_', () => {}, () => {}, () => null, () => {}, () => {}, mkChecksum());
    return run;
}

function mkLoadRun(cs) {
    return new Function('meta', 'onDone', 'timeoutMs', 'getCloudStorage', 'CLOUD_DATA_PREFIX', 'ndSnapshotChecksum',
        extractStorageFn('loadCloudChunks') + '; return loadCloudChunks;')(
        undefined, undefined, undefined, () => cs, 'nd_', mkChecksum());
}

test('pushCloudChunks: nd_meta — commit-pointer c отпечатком, id поколения, префиксом и размером, записан последним', async () => {
    const writes = [];
    const cs = { setItem(key, val, cb) { writes.push([key, val]); cb(null); } };
    const json = '{"savedAt":1727500000000,"hero":{"level":3},"forged":[1,2,3]}';
    const run = mkPushRun(cs, json, () => {});
    run(cs, json, () => {});
    await sleep(10);
    const metaIdx = writes.findIndex(([k]) => k === 'nd_meta');
    assert.ok(metaIdx > -1, 'метаданные записаны');
    assert.equal(metaIdx, writes.length - 1, 'meta — строго последняя запись (commit-pointer)');
    const meta = JSON.parse(writes[metaIdx][1]);
    assert.match(meta.p, /^nd_[a-z0-9]+_$/, 'уникальный copy-on-write префикс поколения');
    assert.deepEqual(writes.slice(0, metaIdx).map(([k]) => k), [meta.p + '0'], 'чанки нового поколения — до meta');
    assert.equal(meta.t, 1727500000000, 't = savedAt снапшота (анти-воскрешение, легаси-контракт)');
    assert.equal(meta.n, 1, 'n = число чанков (легаси-контракт)');
    assert.equal(meta.sz, json.length, 'sz = размер снапшота');
    assert.ok(typeof meta.id === 'string' && meta.id.length >= 5, 'id поколения сохранён');
    assert.match(meta.c, /^[0-9a-f]{16}$/, 'отпечаток — 64-bit hex');
});

test('pushCloudChunks → loadCloudChunks: roundtrip и отсечение подменённого чанка', async () => {
    const store = {};
    const cs = {
        setItem(k, v, cb) { store[k] = String(v); cb(null); },
        getItem(k, cb) { cb(null, (k in store) ? store[k] : null); },
    };
    const json = JSON.stringify({ savedAt: 1727500000000, pad: 'x'.repeat(5000), forged: [1, 2, 3] });
    mkPushRun(cs, json, () => {})(cs, json, () => {});
    await sleep(10);
    const meta = JSON.parse(store.nd_meta);
    assert.equal(meta.n, 2, 'json > 4096 → 2 чанка');

    await new Promise((resolve) => mkLoadRun(cs)(meta, (err, data) => {
        assert.equal(err, null, 'валидный envelope читается без ошибки');
        assert.deepEqual(data, JSON.parse(json), 'данные совпадают байт-в-байт после склейки');
        resolve();
    }, 5000));

    const k0 = meta.p + '0';
    store[k0] = store[k0].slice(0, 100) + (store[k0][100] === 'a' ? 'b' : 'a') + store[k0].slice(101); // подмена одного символа
    await new Promise((resolve) => mkLoadRun(cs)(meta, (err, data) => {
        assert.ok(err, 'повреждённый чанк отсечён');
        assert.match(String(err && err.message), /контрольная сумма/, 'ошибка — именно про отпечаток');
        assert.equal(data, null);
        resolve();
    }, 5000));
});

test('loadCloudChunks: легаси-meta без c читается как раньше (обратная совместимость)', async () => {
    const store = { nd_0: '{"a":1,"forged":[1,2,3]}' };
    const cs = { getItem: (k, cb) => cb(null, (k in store) ? store[k] : null) };
    const legacyMeta = { n: 1, t: 1700000000000 }; // старый формат до фазы 0
    await new Promise((resolve) => mkLoadRun(cs)(legacyMeta, (err, data) => {
        assert.equal(err, null, 'легаси читается без ошибки');
        assert.equal(data.a, 1);
        resolve();
    }, 5000));
});

test('loadCloudChunks: отсутствующий чанк → ошибка (commit-pointer указывает на неполные данные)', async () => {
    const store = { nd_0: '{"a":1}' }; // nd_1 отсутствует
    const cs = { getItem: (k, cb) => cb(null, (k in store) ? store[k] : null) };
    await new Promise((resolve) => mkLoadRun(cs)({ n: 2, t: 1, c: mkChecksum()('{"a":1}') }, (err) => {
        assert.ok(err, 'чанк отсутствует → ошибка');
        assert.match(String(err && err.message), /отсутствует/);
        resolve();
    }, 5000));
});

test('pushCloudChunks: ошибка записи чанка → meta НЕ перезаписывается, и предыдущая многочанковая копия открывается целиком (аудит 2026-12-07 P1)', async () => {
    const store = {};
    let failSecondChunk = false;
    const writes = [];
    const cs = {
        getItem(k, cb) { cb(null, (k in store) ? store[k] : null); },
        setItem(key, val, cb) {
            writes.push([key, val]);
            if (failSecondChunk && /_1$/.test(key)) { cb(new Error('cloud down mid-write')); return; }
            store[key] = String(val);
            cb(null);
        },
    };
    // 1. Записываем валидное сохранение v1 (3 чанка)
    const v1 = JSON.stringify({ savedAt: 1727500000000, tag: 'v1-good', pad: 'a'.repeat(9000), forged: [1, 2] });
    await new Promise((resolve) => mkPushRun(cs, v1, () => {})(cs, v1, resolve));
    const meta1 = JSON.parse(store.nd_meta);
    assert.equal(meta1.n, 3);

    // 2. Пытаемся записать v2 (3 чанка), но запись рвётся на 2-м чанке ПОСЛЕ записи 1-го чанка
    failSecondChunk = true;
    const writesBefore = writes.length;
    const v2 = JSON.stringify({ savedAt: 1727600000000, tag: 'v2-partial', pad: 'b'.repeat(9000), forged: [1, 2, 3] });
    await new Promise((resolve) => mkPushRun(cs, v2, () => {})(cs, v2, resolve));
    const v2Writes = writes.slice(writesBefore);
    assert.equal(v2Writes.filter(([k]) => k === 'nd_meta').length, 0, 'commit-pointer не сдвинут при ошибке чанка');
    assert.ok(v2Writes.some(([k]) => /_0$/.test(k) && k !== meta1.p + '0'), 'новый чанк 0 записан в свой префикс, не затирая v1');

    // 3. Предыдущая облачная копия v1 обязана открываться без ошибки и без порчи данных
    const currentMeta = JSON.parse(store.nd_meta);
    assert.equal(currentMeta.id, meta1.id, 'nd_meta всё ещё указывает на v1');
    await new Promise((resolve) => mkLoadRun(cs)(currentMeta, (err, data) => {
        assert.equal(err, null, 'старая облачная копия v1 открывается без ошибки: ' + (err && err.message));
        assert.equal(data.tag, 'v1-good', 'данные v1 целы байт-в-байт');
        assert.equal(data.pad.length, 9000);
        resolve();
    }, 5000));
});

test('pushCloudChunks: обрыв записи поверх легаси-копии (nd_0/nd_1 без meta.p) не портит легаси-копию', async () => {
    const legacyJson = JSON.stringify({ savedAt: 1700000000000, tag: 'legacy-ok', pad: 'z'.repeat(5000) });
    const store = {
        nd_0: legacyJson.slice(0, 4096),
        nd_1: legacyJson.slice(4096),
        nd_meta: JSON.stringify({ n: 2, t: 1700000000000, c: mkChecksum()(legacyJson) }),
    };
    const cs = {
        getItem(k, cb) { cb(null, (k in store) ? store[k] : null); },
        setItem(key, val, cb) {
            if (/_1$/.test(key)) { cb(new Error('network reset')); return; }
            store[key] = String(val);
            cb(null);
        },
    };
    const v2 = JSON.stringify({ savedAt: 1727600000000, tag: 'v2-fail', pad: 'q'.repeat(5000) });
    await new Promise((resolve) => mkPushRun(cs, v2, () => {})(cs, v2, resolve));
    await new Promise((resolve) => mkLoadRun(cs)(JSON.parse(store.nd_meta), (err, data) => {
        assert.equal(err, null, 'легаси-копия открывается без ошибки');
        assert.equal(data.tag, 'legacy-ok');
        resolve();
    }, 5000));
});

test('clearSurplusChunks: после коммита нового поколения вычищает старые ключи через getKeys или prevMeta', () => {
    const removed = [];
    const csWithKeys = {
        getKeys(cb) { cb(null, ['nd_meta', 'nd_0', 'nd_1', 'nd_old_0', 'nd_new_0', 'nd_new_1', 'other_key']); },
        removeItems(keys, cb) { removed.push(...keys); cb(null); },
    };
    const runClear = (cs) => new Function('n', 'activePrefix', 'prevMeta', 'getCloudStorage', 'CLOUD_DATA_PREFIX', 'CLOUD_META_KEY',
        extractStorageFn('clearSurplusChunks') + '; return clearSurplusChunks;')(
        undefined, undefined, undefined, () => cs, 'nd_', 'nd_meta');
    runClear(csWithKeys)(2, 'nd_new_', null);
    assert.deepEqual(removed.sort(), ['nd_0', 'nd_1', 'nd_old_0'], 'удалены только чужие nd_*-ключи; nd_meta, nd_new_0/1 и other_key не тронуты');

    const removedFallback = [];
    const csNoKeys = { removeItem(k, cb) { removedFallback.push(k); cb(null); } };
    runClear(csNoKeys)(1, 'nd_new_', { n: 2, p: 'nd_old_' });
    assert.deepEqual(removedFallback.sort(), ['nd_old_0', 'nd_old_1'], 'без getKeys вычищает предыдущий префикс по prevMeta');
});

test('saveToCloud: обрыв ручного сохранения в облако не портит предыдущую облачную копию', async () => {
    const store = {};
    let failChunk1 = false;
    const cs = {
        getItem(k, cb) { cb(null, (k in store) ? store[k] : null); },
        setItem(k, v, cb) {
            if (failChunk1 && /_1$/.test(k)) { cb(new Error('manual cloud drop')); return; }
            store[k] = String(v);
            cb(null);
        },
        removeItem(k, cb) { delete store[k]; cb(null); },
    };
    const mkSaveToCloud = (dataObj) => new Function(
        'getCloudStorage', 'ndClosingGuard', 'document', 'showToast', 'buildSyncData', 'ndSnapshotChecksum',
        'CLOUD_MAX_CHUNK', 'CLOUD_META_KEY', 'CLOUD_DATA_PREFIX', 'ndCloudBaseSet', 'clearSurplusChunks',
        'updateCloudStatus', 'ndSyncHaptic', 'spiritSay', 'updateSyncBadge',
        extractStorageFn('saveToCloud') + '; return saveToCloud;'
    )(
        () => cs, () => {}, { getElementById: () => null }, () => {}, () => dataObj, mkChecksum(),
        4096, 'nd_meta', 'nd_', () => {}, () => {}, () => {}, () => {}, () => {}, () => {}
    );
    const v1 = { savedAt: 1727500000000, tag: 'manual-v1', pad: 'm'.repeat(5000) };
    mkSaveToCloud(v1)();
    await sleep(20);
    const meta1 = JSON.parse(store.nd_meta);
    assert.equal(meta1.n, 2);

    failChunk1 = true;
    const v2 = { savedAt: 1727600000000, tag: 'manual-v2-broken', pad: 'n'.repeat(5000) };
    mkSaveToCloud(v2)();
    await sleep(20);

    const currentMeta = JSON.parse(store.nd_meta);
    assert.equal(currentMeta.id, meta1.id, 'nd_meta осталась на v1');
    await new Promise((resolve) => mkLoadRun(cs)(currentMeta, (err, data) => {
        assert.equal(err, null, 'v1 открывается без ошибок после обрыва ручного saveToCloud');
        assert.equal(data.tag, 'manual-v1');
        resolve();
    }, 5000));
});

test('ndSnapshotChecksum: детерминирован и чувствителен к одному символу', () => {
    const f = mkChecksum();
    assert.equal(f('abc'), f('abc'), 'детерминирован');
    assert.notEqual(f('abc'), f('abd'), 'чувствителен к замене символа');
    assert.notEqual(f('abc'), f('abcd'), 'чувствителен к длине');
    assert.match(f('приватность ✓ 123'), /^[0-9a-f]{16}$/, 'UTF-16 строка → 16 hex');
});
