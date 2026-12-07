// Конвейер импорта арта (tools/art/import-art.cjs): art-inbox/ → assets/art/<id>.webp + manifest.json.
// Контракт — docs/plan/GAMEPLAY-3.5-SPEC.md, «Изображения: контракт подключения».
// Браузер здесь не запускается: разбор входа и геометрия — чистые функции, проход целиком идёт с подставным кодировщиком,
// готовая папка assets/art (если она есть) сверяется с ASSETS и CATS[*].final по заголовкам самих файлов.
// Настоящий кодировщик (Chromium из Playwright) проверяется отдельно: ND_ART_CHROMIUM=1 node --test tests/art-import.test.js
// Другую папку вместо assets/art можно сверить так: ND_ART_DIR=<папка> node --test tests/art-import.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const I = require(path.join(ROOT, 'tools', 'art', 'import-art.cjs'));
const DATA = require(path.join(ROOT, 'tools', 'art', 'prompts-data.cjs'));
const { CATS, ASSETS, REDO } = DATA;
const BY_ID = new Map(ASSETS.map((a) => [a.id, a]));
const idOf = (cat) => ASSETS.find((a) => a.cat === cat && !REDO[a.id]).id;
// свой список брака для проверок: настоящий REDO бывает пустым
const REDO_ID = ASSETS.find((a) => a.cat === 'map').id;
const WITH_REDO = { CATS, ASSETS, REDO: Object.assign({}, REDO, { [REDO_ID]: 'проверочный брак' }) };

// --- заготовки файлов: настоящие заголовки, по которым конвейер узнаёт формат и размер ---
function jpegStub(w, h, salt) {
    const sof = Buffer.from([0xFF, 0xC0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
    return Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'), sof, Buffer.from('salt:' + (salt || ''))]);
}
function pngStub(w, h, salt) {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 2;
    return Buffer.concat([b, Buffer.from('salt:' + (salt || ''))]);
}
function webpStub(w, h, payload) {
    const head = Buffer.alloc(30);
    head.write('RIFF', 0, 'latin1'); head.write('WEBP', 8, 'latin1'); head.write('VP8X', 12, 'latin1'); head.writeUInt32LE(10, 16);
    head.writeUIntLE(w - 1, 24, 3); head.writeUIntLE(h - 1, 27, 3);
    const out = Buffer.concat([head, Buffer.from(payload || '')]);
    out.writeUInt32LE(out.length - 8, 4);
    return out;
}
// настоящий PNG (для проверки с Chromium): pixel(x, y) → [r, g, b]
function realPng(w, h, pixel) {
    const raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = pixel(x, y), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = p[0]; raw[o + 1] = p[1]; raw[o + 2] = p[2]; }
    const chunk = (type, data) => { const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'latin1'), data]); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// подставной кодировщик: «кодирует» в заготовку WebP нужного размера, считает вызовы
function fakeEncoder() {
    return {
        name: 'подставной', calls: [], sheets: 0,
        async encode(job) { this.calls.push(job); return { webp: webpStub(job.tw, job.th, 'q' + job.qHi + ':' + job.b64.length + ':' + job.b64.slice(-24)), q: job.qHi, alpha: false, psnr: 45, psnrDark: 45, lf999: 0.5, lfMax: 0.6, blk: 1, bg: job.flat ? '#1f2026' : undefined, spread: 0, edge: 0 }; },
        async sheet(spec) { this.sheets++; return { jpg: Buffer.from('лист ' + spec.title + ' ' + spec.tiles.map((t) => t.id).join(',')), info: spec.flat ? spec.tiles.map((t) => ({ id: t.id, bg: '#1f2026', spread: 0, edge: 0 })) : [] }; },
    };
}
function sandbox(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-art-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const p = { inbox: path.join(dir, 'art-inbox'), out: path.join(dir, 'assets', 'art'), review: path.join(dir, 'review') };
    fs.mkdirSync(p.inbox, { recursive: true });
    return p;
}
const srcSize = (cat) => { const c = I.parseSize(CATS[cat].canvas); return c.w === c.h ? [1024, 1024] : c.w > c.h ? [1264, 848] : [848, 1264]; }; // размеры, которые на деле отдаёт генератор
const stubFor = (id, salt) => { const s = srcSize(BY_ID.get(id).cat); return jpegStub(s[0], s[1], id + (salt || '')); };

test('ART1: у каждой категории разбираются холст и итоговый размер; ровный фон — только у жетонов, реликвий и печатей', () => {
    Object.keys(CATS).forEach((k) => {
        const c = I.parseSize(CATS[k].canvas), f = I.parseFinal(CATS[k].final);
        assert.ok(c && c.w > 0 && c.h > 0, k + ': холст');
        assert.ok(f && f.w > 0 && f.h > 0, k + ': итоговый размер');
        assert.ok(Math.abs((c.w / c.h) / (f.w / f.h) - 1) < 0.001, k + ': пропорции холста и итогового размера совпадают');
        const q = I.quality(k);
        assert.ok(q.lo >= 80 && q.hi <= 99 && q.lo <= q.hi, k + ': качество в разумных пределах и не «без потерь»');
    });
    assert.deepEqual(I.parseFinal(CATS.token.final), { w: 256, h: 256, kb: 25 });
    assert.deepEqual(I.parseFinal(CATS.town.final), { w: 1200, h: 800, kb: 140 });
    assert.equal(I.parseFinal(CATS.icon.final).kb, null);
    assert.deepEqual(Object.keys(CATS).filter((k) => I.flatBg(CATS[k])).sort(), ['relic', 'seal', 'token']);
    assert.equal(I.flatBg(CATS.token), '#1f2026');
    assert.equal(new Set(ASSETS.map((a) => a.id)).size, ASSETS.length, 'id в ASSETS не повторяются');
});

test('ART2: формат и размер берутся из содержимого файла, а не из расширения', () => {
    assert.deepEqual(I.sniff(jpegStub(1264, 848)), { type: 'jpeg', w: 1264, h: 848, alpha: false });
    assert.deepEqual(I.sniff(pngStub(1024, 1536)), { type: 'png', w: 1024, h: 1536, alpha: false });
    assert.deepEqual(I.sniff(webpStub(512, 768)), { type: 'webp', w: 512, h: 768, alpha: false });
    assert.equal(I.sniff(Buffer.from('это не картинка, а текст с расширением png')).type, null);
    assert.equal(I.sniff(Buffer.from('GIF89a\x10\0\x10\0 и хвост', 'latin1')).type, 'gif');
    assert.equal(I.sniff(Buffer.alloc(3)).type, null);
    const real = I.sniff(realPng(40, 30, () => [1, 2, 3]));
    assert.deepEqual([real.type, real.w, real.h], ['png', 40, 30]);
});

test('ART3: геометрия — без растягивания и без увеличения', () => {
    const sources = [[1024, 1024], [1264, 848], [848, 1264], [1536, 1024], [1024, 1536], [2048, 2048]];
    Object.keys(CATS).forEach((k) => {
        const c = I.parseSize(CATS[k].canvas), f = I.parseFinal(CATS[k].final);
        sources.filter((s) => Math.abs((s[0] / s[1]) / (c.w / c.h) - 1) <= I.ASPECT_TOL).forEach(([sw, sh]) => {
            const g = I.fit(sw, sh, f.w, f.h), tag = k + ' ' + sw + '×' + sh + ' → ' + g.tw + '×' + g.th;
            assert.ok(g.win.x >= 0 && g.win.y >= 0 && g.win.x + g.win.w <= sw + 1e-6 && g.win.y + g.win.h <= sh + 1e-6, tag + ': окно внутри исходника');
            assert.ok(Math.abs(g.win.x * 2 + g.win.w - sw) < 1e-6 && Math.abs(g.win.y * 2 + g.win.h - sh) < 1e-6, tag + ': окно по центру');
            assert.ok(Math.abs((g.win.w / g.win.h) / (g.tw / g.th) - 1) < 1e-9, tag + ': пропорции окна и результата равны (нет растягивания)');
            assert.ok(g.tw <= g.win.w + 1e-6 && g.th <= g.win.h + 1e-6, tag + ': результат не крупнее окна (нет увеличения)');
            if (g.short) {
                assert.ok(g.tw < f.w || g.th < f.h, tag + ': short только когда исходник мельче итогового');
                assert.ok(Number.isInteger(g.win.x) && Number.isInteger(g.win.y) && g.win.w === g.tw && g.win.h === g.th, tag + ': мелкий исходник берётся пиксель в пиксель');
            } else assert.deepEqual([g.tw, g.th], [f.w, f.h], tag + ': итоговый размер из CATS');
            assert.ok(Math.min(g.win.w / sw, g.win.h / sh) > 1 - I.ASPECT_TOL - 0.001, tag + ': срезается не больше допуска пропорций');
        });
    });
    assert.deepEqual(I.fit(1024, 1024, 256, 256), { tw: 256, th: 256, short: false, win: { x: 0, y: 0, w: 1024, h: 1024 } });
    const key = I.fit(1264, 848, 1536, 1024);
    assert.deepEqual([key.tw, key.th, key.short, key.win.y], [1264, 842, true, 3]);
});

test('ART4: разбор входной папки — что идёт в игру, а что только в отчёт', () => {
    const hero = idOf('hero'), token = idOf('token'), town = idOf('town'), unit = idOf('unit'), relic = idOf('relic'), scene = idOf('scene'), redo = REDO_ID;
    const entries = [
        { name: hero + '.png', buf: stubFor(hero) },                               // JPEG под именем .png — берётся
        { name: token + '.webp', buf: webpStub(1024, 1024, 'жетон') },             // WebP на входе — берётся
        { name: redo + '.png', buf: stubFor(redo) },                               // брак из REDO
        { name: 'my-cool-art.png', buf: jpegStub(1024, 1024, 'x') },               // неизвестное имя
        { name: hero + ' (1).png', buf: stubFor(hero, 'копия') },                  // дубль с суффиксом
        { name: 'notes.txt', buf: Buffer.from('заметки') },                        // не картинка по имени
        { name: '.DS_Store', buf: Buffer.from('служебный') },                      // молча
        { name: 'старое', dir: true, buf: null },                                  // папка
        { name: town + '.png', buf: jpegStub(1024, 1024, 'квадрат') },             // квадрат на холст 3:2
        { name: unit + '.png', buf: Buffer.from('<html>ошибка загрузки</html> и ещё немного текста') }, // не изображение
        { name: relic + '.png', buf: pngStub(1024, 1024, 'a') }, { name: relic + '.jpg', buf: jpegStub(1024, 1024, 'b') }, // два разных файла на один id
        { name: scene + '.png', buf: stubFor(scene) }, { name: scene + '.jpeg', buf: stubFor(scene) },                   // два одинаковых
    ];
    const plan = I.planInbox(entries, WITH_REDO);
    assert.deepEqual(plan.items.map((x) => x.id).sort(), [hero, scene, token].sort(), 'в игру идут только три');
    assert.ok(I.planInbox(entries, { CATS, ASSETS, REDO: {} }).items.some((x) => x.id === redo), 'без записи в REDO тот же файл идёт в игру');
    const why = (file) => plan.skipped.filter((s) => s.file === file).map((s) => s.code).join(',');
    assert.equal(why(redo + '.png'), 'redo');
    assert.match(plan.skipped.find((s) => s.file === redo + '.png').reason, /REDO/);
    assert.equal(why('my-cool-art.png'), 'unknown');
    assert.equal(why(hero + ' (1).png'), 'unknown');
    assert.match(plan.skipped.find((s) => s.file === hero + ' (1).png').reason, new RegExp('похоже на дубль ' + hero));
    assert.equal(why('notes.txt'), 'unknown');
    assert.equal(why('старое'), 'unknown');
    assert.equal(why('.DS_Store'), '', 'служебные файлы в отчёт не попадают');
    assert.equal(why(town + '.png'), 'ratio');
    assert.equal(why(unit + '.png'), 'format');
    assert.equal(why(relic + '.png'), 'dup'); assert.equal(why(relic + '.jpg'), 'dup');
    assert.equal(why(scene + '.png'), 'dup', 'одинаковый дубль в отчёте');
    assert.equal(why(scene + '.jpeg'), '', 'но один из одинаковых взят — первый по алфавиту');
    const h = plan.items.find((x) => x.id === hero), f = I.parseFinal(CATS.hero.final);
    assert.deepEqual([h.type, h.tw, h.th, h.cat, h.budget], ['jpeg', f.w, f.h, 'hero', f.kb * 1024]);
    assert.deepEqual(plan.extMismatch.map((x) => x.file), [hero + '.png'], 'JPEG под .png замечен; WebP под .webp и JPEG под .jpeg — нет');
    assert.equal(plan.items.find((x) => x.id === token).flat, '#1f2026');

    // одно и то же содержимое под двумя разными id — в игру не идёт ни одно
    const a = ASSETS.filter((x) => x.cat === 'token' && !REDO[x.id]).slice(0, 2).map((x) => x.id), same = jpegStub(1024, 1024, 'одно и то же');
    const twin = I.planInbox([{ name: a[0] + '.png', buf: same }, { name: a[1] + '.png', buf: same }]);
    assert.equal(twin.items.length, 0);
    assert.deepEqual(twin.skipped.map((s) => s.code), ['dup', 'dup']);
});

test('ART5: проход целиком — манифест, повторный запуск без изменений, обновление, брак, пустая входная папка', async (t) => {
    const p = sandbox(t), enc = fakeEncoder();
    const ids = ['hero', 'token', 'relic', 'town', 'scene', 'key'].map(idOf), redo = REDO_ID;
    ids.forEach((id) => fs.writeFileSync(path.join(p.inbox, id + '.png'), stubFor(id)));
    fs.writeFileSync(path.join(p.inbox, redo + '.png'), stubFor(redo));
    fs.writeFileSync(path.join(p.inbox, 'unknown-thing.png'), jpegStub(1024, 1024, 'u'));
    const opts = () => ({ inbox: p.inbox, out: p.out, review: p.review, encoder: enc, data: WITH_REDO });

    const dry = await I.run(Object.assign(opts(), { dry: true }));
    assert.equal(dry.added.length, ids.length);
    assert.ok(!fs.existsSync(p.out) && !fs.existsSync(p.review) && enc.calls.length === 0, 'пробный разбор ничего не пишет и не кодирует');

    const r1 = await I.run(opts());
    assert.deepEqual(r1.added.slice().sort(), ids.slice().sort());
    assert.equal(r1.changed, true);
    assert.deepEqual(r1.skipped.map((s) => s.code).sort(), ['redo', 'unknown']);
    assert.deepEqual(I.checkManifest(p.out, WITH_REDO), [], 'готовая папка сходится с ASSETS и CATS');
    const raw1 = fs.readFileSync(path.join(p.out, 'manifest.json'), 'utf8'), m1 = JSON.parse(raw1);
    assert.deepEqual(Object.keys(m1.items), ids.slice().sort(), 'ключи манифеста по алфавиту, без брака и неизвестных');
    assert.equal(m1.count, ids.length);
    assert.equal(m1.bytes, ids.reduce((s, id) => s + fs.statSync(path.join(p.out, id + '.webp')).size, 0));
    ids.forEach((id) => {
        const it = m1.items[id], cat = BY_ID.get(id).cat, f = I.parseFinal(CATS[cat].final);
        assert.deepEqual(Object.keys(it), ['file', 'w', 'h', 'cat', 'bytes', 'bg', 'short', 'alpha', 'q', 'hash', 'src'].filter((k) => k in it), id + ': порядок полей');
        assert.equal(it.file, id + '.webp'); assert.equal(it.cat, cat);
        if (cat === 'key') assert.deepEqual([it.w, it.h, it.short], [1264, 842, true], 'ключевой арт: исходник мельче итогового, без увеличения');
        else assert.deepEqual([it.w, it.h, it.short], [f.w, f.h, undefined], id + ': размер из CATS.' + cat + '.final');
        assert.equal(!!it.bg, !!I.flatBg(CATS[cat]), id + ': цвет фона записан только у категорий на ровном фоне');
        assert.match(it.hash, /^[0-9a-f]{16}$/); assert.match(it.src, /^[0-9a-f]{16}$/);
    });
    const cats = [...new Set(ids.map((id) => BY_ID.get(id).cat))];
    assert.deepEqual(fs.readdirSync(p.review).sort(), cats.map((c) => c + '.jpg').concat('README.md').sort(), 'лист на каждую категорию и README');
    const readme = fs.readFileSync(path.join(p.review, 'README.md'), 'utf8');
    ids.forEach((id) => assert.ok(readme.includes('`' + id + '`'), 'README: ' + id));
    assert.ok(readme.includes(redo + '.png') && readme.includes('unknown-thing.png'), 'README называет то, что не вошло');

    // повторный запуск без изменений во входе ничего не меняет
    const stamp = () => fs.readdirSync(p.out).concat(fs.readdirSync(p.review)).map((f) => { const full = fs.existsSync(path.join(p.out, f)) ? path.join(p.out, f) : path.join(p.review, f); return f + ':' + fs.statSync(full).mtimeMs + ':' + fs.statSync(full).size; }).join('|');
    const before = stamp(), n1 = enc.calls.length, s1 = enc.sheets;
    await new Promise((r) => setTimeout(r, 20));
    const r2 = await I.run(opts());
    assert.equal(r2.changed, false);
    assert.deepEqual([r2.added.length, r2.updated.length, r2.kept.length, r2.removed.length], [0, 0, ids.length, 0]);
    assert.equal(enc.calls.length, n1, 'ничего не кодировалось'); assert.equal(enc.sheets, s1, 'листы не пересобирались');
    assert.equal(stamp(), before, 'ни один файл не тронут');
    assert.match(I.summaryText(r2, { review: 'review/' }), /^Изменений нет/);

    // изменился один исходник — перекодируется только он
    fs.writeFileSync(path.join(p.inbox, ids[0] + '.png'), stubFor(ids[0], ' новая версия'));
    const r3 = await I.run(opts());
    assert.deepEqual([r3.added, r3.updated, r3.kept.length], [[], [ids[0]], ids.length - 1]);
    assert.equal(enc.calls.length, n1 + 1);
    assert.notEqual(JSON.parse(fs.readFileSync(path.join(p.out, 'manifest.json'), 'utf8')).items[ids[0]].src, m1.items[ids[0]].src);
    assert.deepEqual(I.checkManifest(p.out), []);

    // готовый файл испорчен руками — восстанавливается
    fs.writeFileSync(path.join(p.out, ids[1] + '.webp'), webpStub(10, 10, 'порча'));
    const r4 = await I.run(opts());
    assert.deepEqual(r4.updated, [ids[1]]);
    assert.deepEqual(I.checkManifest(p.out), []);

    // id попал в REDO — картинка уходит из игры
    const data2 = { CATS, ASSETS, REDO: Object.assign({}, WITH_REDO.REDO, { [ids[2]]: 'проверка' }) };
    const r5 = await I.run(Object.assign(opts(), { data: data2 }));
    assert.deepEqual(r5.removed.map((x) => x.id), [ids[2]]);
    assert.ok(!fs.existsSync(path.join(p.out, ids[2] + '.webp')));
    assert.deepEqual(I.checkManifest(p.out, data2), []);
    assert.ok(!fs.existsSync(path.join(p.review, 'relic.jpg')), 'лист опустевшей категории убран');

    // входной папки нет (свежая копия репозитория: art-inbox в .gitignore) — готовое остаётся как есть
    fs.rmSync(p.inbox, { recursive: true });
    const snap = fs.readFileSync(path.join(p.out, 'manifest.json'), 'utf8');
    const r6 = await I.run(Object.assign(opts(), { data: data2 }));
    assert.equal(r6.changed, false);
    assert.equal(r6.noSource.length, ids.length - 1);
    assert.equal(fs.readFileSync(path.join(p.out, 'manifest.json'), 'utf8'), snap);
});

test('ART6: сверка готовой папки ловит расхождения', async (t) => {
    const p = sandbox(t), enc = fakeEncoder(), ids = ['hero', 'token'].map(idOf);
    ids.forEach((id) => fs.writeFileSync(path.join(p.inbox, id + '.png'), stubFor(id)));
    await I.run({ inbox: p.inbox, out: p.out, review: null, encoder: enc });
    assert.deepEqual(I.checkManifest(p.out), []);
    const file = path.join(p.out, 'manifest.json'), m = JSON.parse(fs.readFileSync(file, 'utf8')), save = (items) => fs.writeFileSync(file, I.manifestText(items));
    const has = (re) => assert.ok(I.checkManifest(p.out).some((e) => re.test(e)), String(re) + ' не найдено в: ' + I.checkManifest(p.out).join(' | '));
    save(Object.assign({}, m.items, { 'no-such-id': m.items[ids[0]] })); has(/no-such-id: нет в ASSETS/);
    save(Object.assign({}, m.items, { [ids[0]]: Object.assign({}, m.items[ids[0]], { w: 300 }) })); has(/в манифесте 300×/);
    save(m.items); fs.writeFileSync(path.join(p.out, 'stray.webp'), webpStub(8, 8)); has(/stray\.webp: лежит в папке/);
    fs.unlinkSync(path.join(p.out, 'stray.webp'));
    fs.writeFileSync(path.join(p.out, ids[1] + '.webp'), webpStub(100, 100, 'не тот размер')); has(/хеш содержимого не сходится/); has(new RegExp(ids[1] + ': в файле 100×100'));
    fs.writeFileSync(file, JSON.stringify(m)); has(/порядок ключей или запись/);
});

// --- готовая папка в репозитории ---
const ART_DIR = process.env.ND_ART_DIR ? path.resolve(process.env.ND_ART_DIR) : path.join(ROOT, 'assets', 'art');
const HAS_ART = fs.existsSync(path.join(ART_DIR, 'manifest.json'));
test('ART7: assets/art — манифест сходится с ASSETS, размеры файлов — с CATS[*].final', { skip: HAS_ART ? false : 'папки с готовым артом пока нет' }, () => {
    assert.deepEqual(I.checkManifest(ART_DIR), [], 'сверка конвейера');
    const raw = fs.readFileSync(path.join(ART_DIR, 'manifest.json'), 'utf8'), m = JSON.parse(raw), ids = Object.keys(m.items);
    assert.equal(m.v, I.MANIFEST_V);
    assert.ok(ids.length > 0, 'манифест не пуст');
    assert.deepEqual(ids, ids.slice().sort(), 'ключи по алфавиту');
    assert.deepEqual(fs.readdirSync(ART_DIR).filter((f) => !f.startsWith('.')).sort(), ids.map((id) => id + '.webp').concat('manifest.json').sort(), 'в папке только файлы из манифеста');
    let total = 0;
    ids.forEach((id) => {
        const it = m.items[id], a = BY_ID.get(id);
        assert.ok(a, id + ': есть в ASSETS');
        assert.ok(!REDO[id], id + ': брак из REDO в игру не попал');
        const buf = fs.readFileSync(path.join(ART_DIR, id + '.webp')), inf = I.sniff(buf), f = I.parseFinal(CATS[a.cat].final);
        assert.equal(inf.type, 'webp', id + ': настоящий WebP');
        if (it.short) assert.ok(inf.w <= f.w && inf.h <= f.h && Math.abs((inf.w / inf.h) / (f.w / f.h) - 1) < 0.005, id + ': мельче итогового, пропорции те же');
        else assert.deepEqual([inf.w, inf.h], [f.w, f.h], id + ': размер по CATS.' + a.cat + '.final');
        assert.deepEqual([it.w, it.h, it.bytes, it.cat], [inf.w, inf.h, buf.length, a.cat], id + ': запись манифеста');
        assert.ok(it.q >= I.quality(a.cat).lo && it.q <= I.quality(a.cat).hi, id + ': качество в пределах категории');
        if (I.flatBg(CATS[a.cat])) assert.match(it.bg, /^#[0-9a-f]{6}$/, id + ': цвет фона');
        total += buf.length;
    });
    assert.equal(m.bytes, total); assert.equal(m.count, ids.length);
});
const INBOX = path.join(ROOT, 'art-inbox');
test('ART8: всё, что сборщик промтов считает готовым (art-inbox без REDO), лежит в манифесте', { skip: HAS_ART && fs.existsSync(INBOX) ? false : 'нет готового арта или входной папки (она в .gitignore)' }, () => {
    const have = new Set(fs.readdirSync(INBOX).map((f) => f.replace(/\.(png|jpe?g|webp)$/i, '')));       // как HAVE в build-prompts.cjs
    const done = ASSETS.filter((a) => have.has(a.id) && !REDO[a.id]).map((a) => a.id).sort();             // как isDone
    const m = JSON.parse(fs.readFileSync(path.join(ART_DIR, 'manifest.json'), 'utf8'));
    const missing = done.filter((id) => !m.items[id]);
    assert.deepEqual(missing, [], 'готовые картинки, не дошедшие до игры (запусти node tools/art/import-art.cjs)');
});

test('ART9: настоящий кодировщик — Chromium даёт WebP нужного размера, ровный фон остаётся ровным', { skip: process.env.ND_ART_CHROMIUM ? false : 'запуск с браузером: ND_ART_CHROMIUM=1' }, async (t) => {
    const p = sandbox(t), token = idOf('token'), hero = idOf('hero'), key = idOf('key');
    // жетон: ровный фон #1f2026 и яркий круг; герой: плавный тёмный градиент; ключевой арт: мельче итогового
    fs.writeFileSync(path.join(p.inbox, token + '.png'), realPng(1024, 1024, (x, y) => (Math.hypot(x - 512, y - 512) < 300 ? [200, 160, 60] : [0x1f, 0x20, 0x26])));
    fs.writeFileSync(path.join(p.inbox, hero + '.png'), realPng(848, 1264, (x, y) => { const v = 8 + Math.round(40 * y / 1263); return [v, v, v + 4]; }));
    fs.writeFileSync(path.join(p.inbox, key + '.png'), realPng(1264, 848, (x, y) => [(x * 7) & 63, (y * 5) & 63, 40]));
    const r = await I.run({ inbox: p.inbox, out: p.out, review: p.review });
    assert.equal(r.added.length, 3);
    assert.deepEqual(I.checkManifest(p.out), []);
    const m = JSON.parse(fs.readFileSync(path.join(p.out, 'manifest.json'), 'utf8')).items;
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    rgb(m[token].bg).forEach((v, i) => assert.ok(Math.abs(v - [0x1f, 0x20, 0x26][i]) <= 2, 'фон жетона ' + m[token].bg + ' в пределах 2 уровней от #1f2026'));
    assert.ok(r.metrics[token].spread <= 2, 'углы жетона одного цвета');
    assert.ok(r.metrics[hero].psnr > 40, 'градиент героя сохранён: PSNR ' + r.metrics[hero].psnr);
    assert.ok(r.metrics[hero].lfMax < 1.5, 'нет сдвига яркости площадками: ' + r.metrics[hero].lfMax);
    assert.deepEqual([m[key].w, m[key].h, m[key].short], [1264, 842, true]);
    assert.equal(I.sniff(fs.readFileSync(path.join(p.review, 'token.jpg'))).type, 'jpeg', 'сводный лист — настоящий JPEG');
    const r2 = await I.run({ inbox: p.inbox, out: p.out, review: p.review });
    assert.equal(r2.changed, false);
});
