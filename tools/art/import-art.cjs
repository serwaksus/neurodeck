#!/usr/bin/env node
// Конвейер импорта арта: art-inbox/ → assets/art/<id>.webp + assets/art/manifest.json + сводные листы docs/art/review/.
// Контракт: docs/plan/GAMEPLAY-3.5-SPEC.md, «Изображения: контракт подключения» (имя файла = id промта из prompts-data.cjs).
// Запуск: node tools/art/import-art.cjs [--inbox DIR] [--out DIR] [--review DIR] [--force] [--sheets] [--dry]
//   --force   перекодировать всё, даже если исходник не менялся
//   --sheets  пересобрать сводные листы, даже если картинки не менялись
//   --dry     только разбор входа и отчёт: ничего не пишет и не запускает браузер
// Декодирование и кодирование WebP — Chromium из установленного Playwright (новых зависимостей нет);
// уменьшение — собственный фильтр Ланцоша (3 лепестка), чтобы результат не зависел от масштабирования в браузере.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const DATA = require('./prompts-data.cjs');

const MANIFEST_V = 1;
const RECIPE_REV = 1;        // поднять, если меняется способ уменьшения или кодирования: всё перекодируется
const ASPECT_TOL = 0.03;     // допуск пропорций к холсту: генератор отдаёт 1264×848 вместо 1536×1024 (0,6 %); 4:3 или квадрат вместо 3:2 сюда не проходят
const NAME_RE = /\.(png|jpe?g|webp)$/i; // то же правило имён, что у build-prompts.cjs (HAVE)
const HEAD_BYTES = 131072;   // сколько начала файла держим в памяти для разбора заголовка; сам файл читается заново перед кодированием

// Качество WebP по категориям (подбор 12.11.2026 на 14 картинках, Chromium 151). Берётся наибольшее q от hi вниз, при котором файл
// укладывается в бюджет из CATS[cat].final, но не ниже lo: качество важнее веса, превышение бюджета идёт в замечания.
// Почему так высоко: сжатие с потерями в WebP стирает зерно, и на самых тёмных плавных градиентах (небо, дым за фигурой) ниже q≈90
// проступают ступени по блокам 16×16 (видны при усилении яркости ×3); на q95 их нет. Фоны вкладок — самый рискованный случай
// (очень тёмные, размытые, во весь экран), поэтому у них выше обе границы: перебор 12.11 на четырёх фонах — q97 укладывается
// в 50 КБ (43–50 КБ) и снижает признак ступеней с 2,0–2,2 до 1,8; q98 уже 55–60 КБ.
const QUALITY = {
    _: { hi: 95, lo: 86 },
    bg: { hi: 98, lo: 92 },
};
// Когда звать посмотреть глазами. Видимые ступени на тёмном — это сдвиг средней яркости целой площадки 16×16 (lfMax, уровни из 255).
// Калибровка 13.11 по key-port, где ступени видели при яркости ×3: q86 — 1,28 (видно), q90 — 1,18 (едва), q95 — 1,13 (чисто);
// фоны вкладок на q97 — 0,81–0,88. Отношение blk на очень гладких картинках раздувается от крошечного знаменателя (у фонов 1,8 при
// перепаде на границе блока 0,3 уровня — столько же, сколько у чистых на глаз портретов), поэтому само по себе оно не тревога.
const LF_WARN = 1.15;
const BLK_WARN = 1.25;       // ступени по сетке блоков (см. metrics) — тревога, только если вместе с ними площадки сдвинуты больше чем на 1 уровень
const NORM_REV = 1;          // ровный фон приводится к номиналу категории (normalizeBg); поднять при смене способа — перекодируются только такие картинки

// Правки отдельных исходников, которые нельзя исправить перегенерацией прямо сейчас (13.11, «все должно быть идеально»):
//   pad  — доля стороны: предмет уменьшается в кадре и отходит от краёв, поле — цвет фона;
//   fade — края растворяются в цвет фона: полоса шириной в долю стороны (t — сверху, r, b, l).
const FIX = {
    'relic-boss-01': { pad: 0.06 },                 // нижний конец посоха упирается в край кадра
    'relic-amuletFocus': { fade: { t: 0.16 } },     // цепочка уходит за верхний край: растворяется в темноте
    'stat-agi': { fade: { l: 0.16, b: 0.08 } },     // древки стрел и рукоять кинжала уходят за левый и нижний край
};

// ---------- разбор данных промтов ----------
const parseSize = s => { const m = /(\d+)\s*[×x]\s*(\d+)/.exec(String(s)); return m ? { w: +m[1], h: +m[2] } : null; };
const parseFinal = s => { const z = parseSize(s); if (!z) return null; const m = /≤\s*(\d+)\s*КБ/.exec(String(s)); return { w: z.w, h: z.h, kb: m ? +m[1] : null }; };
const flatBg = cat => { const m = /#([0-9a-f]{6})\b/i.exec((cat && cat.bg) || ''); return m ? '#' + m[1].toLowerCase() : null; };
const quality = cat => Object.assign({}, QUALITY._, QUALITY[cat] || {});
const sha = (buf, n) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, n || 16);
const kb = n => (n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',') + ' КБ';
const mb = n => (n / 1048576).toFixed(2).replace('.', ',') + ' МБ';
const files = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'файл' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'файла' : 'файлов');

// ---------- формат и размеры по содержимому файла (расширению не верим) ----------
function sniff(buf) {
    if (!buf || buf.length < 12) return { type: null };
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
        let i = 2;
        while (i + 9 < buf.length) {
            if (buf[i] !== 0xFF) { i++; continue; }
            const m = buf[i + 1];
            if (m === 0xFF) { i++; continue; }
            if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
            if (m === 0xD9 || m === 0xDA) break;
            if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { type: 'jpeg', w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), alpha: false };
            i += 2 + buf.readUInt16BE(i + 2);
        }
        return { type: 'jpeg', w: 0, h: 0, alpha: false };
    }
    if (buf.length >= 26 && buf.readUInt32BE(0) === 0x89504E47 && buf.readUInt32BE(4) === 0x0D0A1A0A) {
        const ct = buf[25];
        return { type: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), alpha: ct === 4 || ct === 6 };
    }
    if (buf.length >= 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
        const cc = buf.toString('latin1', 12, 16);
        if (cc === 'VP8 ' && buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) return { type: 'webp', w: buf.readUInt16LE(26) & 0x3FFF, h: buf.readUInt16LE(28) & 0x3FFF, alpha: false };
        if (cc === 'VP8L' && buf[20] === 0x2F) { const b = buf.readUInt32LE(21); return { type: 'webp', w: 1 + (b & 0x3FFF), h: 1 + ((b >>> 14) & 0x3FFF), alpha: !!((b >>> 28) & 1) }; }
        if (cc === 'VP8X') return { type: 'webp', w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), alpha: !!(buf[20] & 0x10) };
        return { type: 'webp', w: 0, h: 0, alpha: false };
    }
    if (buf.toString('latin1', 0, 4) === 'GIF8') return { type: 'gif', w: buf.readUInt16LE(6), h: buf.readUInt16LE(8), alpha: false };
    return { type: null };
}

// ---------- геометрия: без растягивания и без увеличения ----------
// Окно — наибольший центрированный прямоугольник исходника с пропорциями итогового размера. Если исходник крупнее итогового,
// окно уменьшается до него; если мельче — берётся как есть, пиксель в пиксель (short), увеличение ничего не добавляет.
function fit(sw, sh, fw, fh) {
    const fa = fw / fh;
    let cw = sw, ch = sw / fa;
    if (ch > sh) { ch = sh; cw = sh * fa; }
    if (cw + 1e-6 >= fw && ch + 1e-6 >= fh) return { tw: fw, th: fh, short: false, win: { x: (sw - cw) / 2, y: (sh - ch) / 2, w: cw, h: ch } };
    let tw = Math.floor(cw + 1e-6), th = Math.floor(ch + 1e-6);
    if ((sw - tw) % 2) tw--;
    if ((sh - th) % 2) th--;
    return { tw, th, short: true, win: { x: (sw - tw) / 2, y: (sh - th) / 2, w: tw, h: th } };
}

// ---------- разбор входной папки: что идёт в игру, что в отчёт ----------
// entries: [{ name, buf, dir, [hash], [path] }]: buf — файл целиком или его начало, если hash (sha256 всего файла) и path уже даны.
// Возвращает { items, skipped, extMismatch }.
function planInbox(entries, data) {
    data = data || DATA;
    const byId = new Map(data.ASSETS.map(a => [a.id, a]));
    const skipped = [], groups = new Map(), extMismatch = [];
    const skip = (file, code, reason) => skipped.push({ file, code, reason });
    entries.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).forEach(e => {
        if (e.name.startsWith('.')) return;                       // .DS_Store и прочее служебное
        if (e.dir) return skip(e.name, 'unknown', 'папка — вложенные папки не разбираются');
        if (!NAME_RE.test(e.name)) return skip(e.name, 'unknown', 'не картинка по имени (ждём .png, .jpg или .webp)');
        const id = e.name.replace(NAME_RE, '');
        if (!byId.has(id)) {
            const near = /^(.+?)(?:[ _-]?\(\d+\)|[ _-]copy|[ _-]копия|[ _-]v?\d+)$/i.exec(id);
            return skip(e.name, 'unknown', 'имени нет в ASSETS' + (near && byId.has(near[1].trim()) ? ' — похоже на дубль ' + near[1].trim() : ''));
        }
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(e);
    });
    const items = [];
    groups.forEach((list, id) => {
        const a = byId.get(id), cat = data.CATS[a.cat];
        if (data.REDO[id]) return list.forEach(e => skip(e.name, 'redo', 'в списке REDO: ' + data.REDO[id]));
        let e = list[0];
        if (list.length > 1) {
            const hashes = new Set(list.map(x => x.hash || sha(x.buf, 64)));
            if (hashes.size > 1) return list.forEach(x => skip(x.name, 'dup', 'несколько разных файлов на ' + id + ': ' + list.map(y => y.name).join(', ') + ' — оставь один'));
            list.slice(1).forEach(x => skip(x.name, 'dup', 'дубль ' + e.name + ' (содержимое то же) — взят ' + e.name));
        }
        const inf = sniff(e.buf);
        if (inf.type !== 'jpeg' && inf.type !== 'png' && inf.type !== 'webp') return skip(e.name, 'format', inf.type ? 'формат ' + inf.type + ' не поддерживается' : 'не изображение (по содержимому)');
        if (!inf.w || !inf.h) return skip(e.name, 'format', 'не удалось прочитать размеры из заголовка ' + inf.type);
        const canvas = parseSize(cat.canvas), fin = parseFinal(cat.final);
        if (!canvas || !fin) return skip(e.name, 'config', 'у категории ' + a.cat + ' не разобран canvas или final');
        const off = (inf.w / inf.h) / (canvas.w / canvas.h) - 1;
        if (Math.abs(off) > ASPECT_TOL) return skip(e.name, 'ratio', 'пропорции ' + inf.w + '×' + inf.h + ' не сходятся с холстом ' + canvas.w + '×' + canvas.h + ' (' + (off > 0 ? '+' : '−') + (Math.abs(off) * 100).toFixed(1).replace('.', ',') + ' %)');
        const ext = /\.([a-z]+)$/i.exec(e.name)[1].toLowerCase().replace('jpg', 'jpeg');
        if (ext !== inf.type) extMismatch.push({ file: e.name, ext, type: inf.type });
        const g = fit(inf.w, inf.h, fin.w, fin.h), q = quality(a.cat), flat = flatBg(cat);
        const srcHash = e.hash || sha(e.buf, 64);
        const fix = (data.FIX || FIX)[id] || null;
        const recipe = [RECIPE_REV, g.tw + 'x' + g.th, fin.kb, q.hi, q.lo, flat ? flat + '+n' + NORM_REV : '-'].concat(fix ? [JSON.stringify(fix)] : []).join('|');
        items.push({ id, cat: a.cat, name: e.name, buf: e.path ? null : e.buf, path: e.path || null, type: inf.type, sw: inf.w, sh: inf.h, alphaSrc: !!inf.alpha, srcHash,
            fw: fin.w, fh: fin.h, budget: fin.kb ? fin.kb * 1024 : 0, tw: g.tw, th: g.th, win: g.win, short: g.short, q, flat, fix, src: sha(srcHash + '|' + recipe) });
    });
    // одно и то же содержимое под двумя разными id — хотя бы одно имя неверно, в игру не идёт ни одно
    const byHash = new Map();
    items.forEach(it => { if (!byHash.has(it.srcHash)) byHash.set(it.srcHash, []); byHash.get(it.srcHash).push(it); });
    const twin = new Set();
    byHash.forEach(list => { if (list.length > 1) list.forEach(it => { twin.add(it.id); skip(it.name, 'dup', 'то же содержимое, что у ' + list.filter(x => x !== it).map(x => x.name).join(', ') + ' — одно из имён неверно'); }); });
    return { items: items.filter(it => !twin.has(it.id)).sort((a, b) => (a.id < b.id ? -1 : 1)), skipped, extMismatch };
}

// ---------- манифест ----------
const FIELDS = ['file', 'w', 'h', 'cat', 'bytes', 'bg', 'short', 'alpha', 'q', 'hash', 'src'];
function manifestText(items) {
    const ids = Object.keys(items).sort();
    const lines = ids.map(id => { const o = {}; FIELDS.forEach(k => { if (items[id][k] !== undefined && items[id][k] !== null) o[k] = items[id][k]; }); return '    ' + JSON.stringify(id) + ': ' + JSON.stringify(o); });
    return '{\n  "v": ' + MANIFEST_V + ',\n  "count": ' + ids.length + ',\n  "bytes": ' + ids.reduce((s, id) => s + items[id].bytes, 0) + ',\n  "items": {\n' + lines.join(',\n') + '\n  }\n}\n';
}
function readManifest(dir) {
    try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); return m && m.v === MANIFEST_V && m.items && typeof m.items === 'object' ? m.items : {}; } catch (e) { return {}; }
}
// Сверка готовой папки с данными промтов; возвращает список расхождений (пустой — всё сходится). Нужна тесту и самому конвейеру.
function checkManifest(dir, data) {
    data = data || DATA;
    const errs = [], file = path.join(dir, 'manifest.json');
    let raw, m;
    try { raw = fs.readFileSync(file, 'utf8'); m = JSON.parse(raw); } catch (e) { return ['manifest.json не читается: ' + e.message]; }
    if (m.v !== MANIFEST_V || !m.items) return ['manifest.json: неизвестная версия или нет items'];
    if (raw !== manifestText(m.items)) errs.push('manifest.json: порядок ключей или запись отличаются от канонических');
    const byId = new Map(data.ASSETS.map(a => [a.id, a]));
    Object.keys(m.items).forEach(id => {
        const it = m.items[id], a = byId.get(id), p = path.join(dir, String(it.file));
        if (!a) return errs.push(id + ': нет в ASSETS');
        if (data.REDO[id]) errs.push(id + ': в списке REDO, но лежит в манифесте');
        if (it.file !== id + '.webp') errs.push(id + ': файл ' + it.file + ', ждём ' + id + '.webp');
        if (it.cat !== a.cat) errs.push(id + ': категория ' + it.cat + ', в ASSETS ' + a.cat);
        if (!fs.existsSync(p)) return errs.push(id + ': файла ' + it.file + ' нет');
        const buf = fs.readFileSync(p), inf = sniff(buf), fin = parseFinal(data.CATS[a.cat].final);
        if (inf.type !== 'webp') errs.push(id + ': файл не WebP');
        if (inf.w !== it.w || inf.h !== it.h) errs.push(id + ': в файле ' + inf.w + '×' + inf.h + ', в манифесте ' + it.w + '×' + it.h);
        if (buf.length !== it.bytes) errs.push(id + ': вес ' + buf.length + ', в манифесте ' + it.bytes);
        if (sha(buf) !== it.hash) errs.push(id + ': хеш содержимого не сходится');
        if (it.short) {
            if (it.w > fin.w || it.h > fin.h || (it.w === fin.w && it.h === fin.h) || Math.abs((it.w / it.h) / (fin.w / fin.h) - 1) > 0.005) errs.push(id + ': short, но размер ' + it.w + '×' + it.h + ' не укладывается в ' + fin.w + '×' + fin.h);
        } else if (it.w !== fin.w || it.h !== fin.h) errs.push(id + ': размер ' + it.w + '×' + it.h + ', по CATS.' + a.cat + '.final ' + fin.w + '×' + fin.h);
        const flat = flatBg(data.CATS[a.cat]);
        if (flat && !/^#[0-9a-f]{6}$/.test(it.bg || '')) errs.push(id + ': категория на ровном фоне, а цвета фона в манифесте нет');
        if (!flat && it.bg !== undefined) errs.push(id + ': цвет фона записан у категории без ровного фона');
    });
    fs.readdirSync(dir).filter(f => /\.webp$/i.test(f) && !m.items[f.replace(/\.webp$/i, '')]).forEach(f => errs.push(f + ': лежит в папке, но не записан в манифест'));
    if (m.count !== Object.keys(m.items).length) errs.push('manifest.json: count не сходится');
    return errs;
}

// ---------- код, который выполняется на странице Chromium ----------
/* eslint-disable no-undef */
const PAGE_LIB = () => {
    const A = (window.__art = {});
    A.fromB64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    A.toB64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    A.decode = async bytes => {
        const bmp = await createImageBitmap(new Blob([bytes]));
        const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0); bmp.close();
        return g.getImageData(0, 0, c.width, c.height);
    };
    const lanczos3 = x => { if (x === 0) return 1; if (x <= -3 || x >= 3) return 0; const p = Math.PI * x; return 3 * Math.sin(p) * Math.sin(p / 3) / (p * p); };
    const taps = (dstN, off, len) => {
        const scale = len / dstN, f = Math.max(scale, 1), sup = 3 * f, out = new Array(dstN);
        for (let i = 0; i < dstN; i++) {
            const c = off + (i + 0.5) * scale - 0.5, lo = Math.ceil(c - sup), hi = Math.floor(c + sup), w = new Float64Array(hi - lo + 1);
            let sum = 0;
            for (let j = lo; j <= hi; j++) { const v = lanczos3((j - c) / f); w[j - lo] = v; sum += v; }
            for (let k = 0; k < w.length; k++) w[k] /= sum;
            out[i] = { lo, w };
        }
        return out;
    };
    // Уменьшение окна win исходника до tw×th: раздельный фильтр Ланцоша, в гамма-пространстве sRGB (как в ImageMagick и cwebp),
    // с предумножением на альфу, если она есть. Окно того же размера с целым сдвигом копируется пиксель в пиксель.
    A.resample = (img, win, tw, th, alpha) => {
        const sw = img.width, sh = img.height, s = img.data, out = new Uint8ClampedArray(tw * th * 4);
        if (win.w === tw && win.h === th && Number.isInteger(win.x) && Number.isInteger(win.y)) {
            for (let y = 0; y < th; y++) out.set(s.subarray(((y + win.y) * sw + win.x) * 4, ((y + win.y) * sw + win.x + tw) * 4), y * tw * 4);
            return out;
        }
        const tx = taps(tw, win.x, win.w), ty = taps(th, win.y, win.h);
        let r0 = sh, r1 = -1;
        ty.forEach(t => { r0 = Math.min(r0, t.lo); r1 = Math.max(r1, t.lo + t.w.length - 1); });
        r0 = Math.max(0, r0); r1 = Math.min(sh - 1, r1);
        const rows = r1 - r0 + 1, tmp = new Float32Array(rows * tw * 4);
        for (let y = 0; y < rows; y++) {
            const so = (y + r0) * sw * 4, to = y * tw * 4;
            for (let x = 0; x < tw; x++) {
                const t = tx[x], w = t.w;
                let r = 0, g = 0, b = 0, a = 0;
                for (let k = 0; k < w.length; k++) {
                    let j = t.lo + k; if (j < 0) j = 0; else if (j >= sw) j = sw - 1;
                    const p = so + j * 4, wk = w[k], m = alpha ? wk * s[p + 3] / 255 : wk;
                    r += s[p] * m; g += s[p + 1] * m; b += s[p + 2] * m; a += s[p + 3] * wk;
                }
                tmp[to + x * 4] = r; tmp[to + x * 4 + 1] = g; tmp[to + x * 4 + 2] = b; tmp[to + x * 4 + 3] = a;
            }
        }
        for (let y = 0; y < th; y++) {
            const t = ty[y], w = t.w;
            for (let x = 0; x < tw; x++) {
                let r = 0, g = 0, b = 0, a = 0;
                for (let k = 0; k < w.length; k++) {
                    let j = t.lo + k; if (j < r0) j = r0; else if (j > r1) j = r1;
                    const p = ((j - r0) * tw + x) * 4, wk = w[k];
                    r += tmp[p] * wk; g += tmp[p + 1] * wk; b += tmp[p + 2] * wk; a += tmp[p + 3] * wk;
                }
                const o = (y * tw + x) * 4;
                if (alpha) { const al = a / 255; if (al > 1e-4) { r /= al; g /= al; b /= al; } out[o + 3] = a; } else out[o + 3] = 255;
                out[o] = r; out[o + 1] = g; out[o + 2] = b;
            }
        }
        return out;
    };
    A.encode = async (pix, w, h, type, q) => {
        const c = new OffscreenCanvas(w, h);
        c.getContext('2d').putImageData(new ImageData(pix, w, h), 0, 0);
        const blob = await c.convertToBlob({ type, quality: q });
        if (blob.type !== type) throw new Error('кодировщик ' + type + ' недоступен: получен ' + blob.type);
        return new Uint8Array(await blob.arrayBuffer());
    };
    // Чем готовый файл отличается от образца до сжатия: PSNR по всем каналам, PSNR в тёмных местах (яркость образца < 64)
    // и «низкочастотная ошибка» — сдвиг средней яркости на площадке 16×16 в тёмных местах (99,9-й процентиль и максимум, в уровнях из 255).
    // Полосы и блоки на тёмных градиентах — это именно такой сдвиг на площадке; шумоподобная ошибка в нём усредняется в ноль.
    A.metrics = (ref, dec, w, h) => {
        const n = w * h, W1 = w + 1, sd = new Float64Array(W1 * (h + 1)), sy = new Float64Array(W1 * (h + 1));
        let se = 0, seD = 0, nD = 0;
        for (let y = 0; y < h; y++) {
            let rd = 0, ry = 0;
            for (let x = 0; x < w; x++) {
                const p = (y * w + x) * 4, dr = dec[p] - ref[p], dg = dec[p + 1] - ref[p + 1], db = dec[p + 2] - ref[p + 2];
                const yr = 0.299 * ref[p] + 0.587 * ref[p + 1] + 0.114 * ref[p + 2], e = dr * dr + dg * dg + db * db;
                se += e; if (yr < 64) { seD += e; nD++; }
                rd += 0.299 * dr + 0.587 * dg + 0.114 * db; ry += yr;
                const i = (y + 1) * W1 + x + 1;
                sd[i] = sd[i - W1] + rd; sy[i] = sy[i - W1] + ry;
            }
        }
        const B = 16, lf = [];
        for (let y = 0; y + B <= h; y += 4) for (let x = 0; x + B <= w; x += 4) {
            const a = y * W1 + x, b = a + B, c = (y + B) * W1 + x, d = c + B;
            if ((sy[d] - sy[b] - sy[c] + sy[a]) / (B * B) < 64) lf.push(Math.abs(sd[d] - sd[b] - sd[c] + sd[a]) / (B * B));
        }
        lf.sort((p, q) => p - q);
        // «ступени по сетке блоков»: во сколько раз перепад яркости на границах макроблоков 16×16 в тёмных местах больше, чем внутри них,
        // относительно того же отношения у образца (1 — границ не видно)
        const Y = d => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; return o; };
        const yr = Y(ref), yd = Y(dec), acc = [0, 0, 0, 0, 0, 0];
        for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) {
            const i = y * w + x; if (yr[i] >= 64) continue;
            if (x % 16 === 0) { acc[0] += Math.abs(yd[i] - yd[i - 1]); acc[1] += Math.abs(yr[i] - yr[i - 1]); acc[4]++; } else { acc[2] += Math.abs(yd[i] - yd[i - 1]); acc[3] += Math.abs(yr[i] - yr[i - 1]); acc[5]++; }
            if (y % 16 === 0) { acc[0] += Math.abs(yd[i] - yd[i - w]); acc[1] += Math.abs(yr[i] - yr[i - w]); acc[4]++; } else { acc[2] += Math.abs(yd[i] - yd[i - w]); acc[3] += Math.abs(yr[i] - yr[i - w]); acc[5]++; }
        }
        const blk = acc[4] && acc[5] && acc[1] && acc[2] && acc[3] ? +((acc[0] / acc[4]) / (acc[2] / acc[5]) / ((acc[1] / acc[4]) / (acc[3] / acc[5]))).toFixed(3) : 1;
        const psnr = e => (e > 0 ? 10 * Math.log10(255 * 255 / e) : 99);
        return { blk, psnr: +psnr(se / (n * 3)).toFixed(2), psnrDark: nD ? +psnr(seD / (nD * 3)).toFixed(2) : null, dark: +(nD / n).toFixed(3),
            lf999: lf.length ? +lf[Math.min(lf.length - 1, Math.floor(lf.length * 0.999))].toFixed(2) : 0, lfMax: lf.length ? +lf[lf.length - 1].toFixed(2) : 0 };
    };
    // Фон картинки на ровном фоне: медиана четырёх угловых площадок (6 % стороны); spread — насколько углы расходятся между собой;
    // edge — доля рамки (2 % стороны), где пиксель далёк от фона: объект дошёл до края кадра.
    A.probe = (d, w, h) => {
        const p = Math.max(3, Math.round(Math.min(w, h) * 0.06)), med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
        const all = [[], [], []], per = [];
        [[0, 0], [w - p, 0], [0, h - p], [w - p, h - p]].forEach(([x0, y0]) => {
            const ch = [[], [], []];
            for (let y = y0; y < y0 + p; y++) for (let x = x0; x < x0 + p; x++) for (let c = 0; c < 3; c++) { const v = d[(y * w + x) * 4 + c]; ch[c].push(v); all[c].push(v); }
            per.push(ch.map(med));
        });
        const bg = all.map(med);
        let spread = 0;
        per.forEach(c => c.forEach((v, i) => { spread = Math.max(spread, Math.abs(v - bg[i])); }));
        const t = Math.max(2, Math.round(Math.min(w, h) * 0.02));
        let far = 0, tot = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (x >= t && x < w - t && y >= t && y < h - t) { x = w - t - 1; continue; }
            const o = (y * w + x) * 4; tot++;
            if (Math.max(Math.abs(d[o] - bg[0]), Math.abs(d[o + 1] - bg[1]), Math.abs(d[o + 2] - bg[2])) > 28) far++;
        }
        return { bg: '#' + bg.map(v => v.toString(16).padStart(2, '0')).join(''), spread, edge: +(far / tot).toFixed(4) };
    };
    A.hasAlpha = d => { for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true; return false; };
    const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
    // Ровный фон → ровно номинал категории: сдвиг цвета на (номинал − фактический фон), полный для пикселей фона и плавно сходящий
    // на нет к пикселям, далёким от него (больше 48 уровней по любому каналу). Тени предмета, близкие к фону, сдвигаются вместе с ним.
    A.normalizeBg = (pix, w, h, nominal) => {
        const from = rgb(A.probe(pix, w, h).bg), to = rgb(nominal), d = to.map((v, i) => v - from[i]);
        if (!d.some(v => v)) return;
        for (let i = 0; i < pix.length; i += 4) {
            const k = smooth((48 - Math.max(Math.abs(pix[i] - from[0]), Math.abs(pix[i + 1] - from[1]), Math.abs(pix[i + 2] - from[2]))) / 38);
            if (k) { pix[i] += d[0] * k; pix[i + 1] += d[1] * k; pix[i + 2] += d[2] * k; }
        }
    };
    // Картинка iw×ih посередине кадра w×h на поле цвета color; шов размыт на 2 % стороны.
    A.place = (inner, iw, ih, w, h, color) => {
        const c = rgb(color), out = new Uint8ClampedArray(w * h * 4), ox = (w - iw) >> 1, oy = (h - ih) >> 1, f = Math.max(2, Math.round(Math.min(iw, ih) * 0.02));
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4, ix = x - ox, iy = y - oy;
            const k = ix >= 0 && iy >= 0 && ix < iw && iy < ih ? smooth((Math.min(ix, iy, iw - 1 - ix, ih - 1 - iy) + 0.5) / f) : 0, q = (iy * iw + ix) * 4;
            for (let ch = 0; ch < 3; ch++) out[o + ch] = k ? inner[q + ch] * k + c[ch] * (1 - k) : c[ch];
            out[o + 3] = 255;
        }
        return out;
    };
    // Края растворяются в цвет color: f = { t, r, b, l } — ширина полосы в долях стороны; у самого края — чистый цвет фона.
    A.fade = (pix, w, h, f, color) => {
        const c = rgb(color);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let k = 1;
            if (f.t) k *= smooth(y / (h * f.t)); if (f.b) k *= smooth((h - 1 - y) / (h * f.b));
            if (f.l) k *= smooth(x / (w * f.l)); if (f.r) k *= smooth((w - 1 - x) / (w * f.r));
            if (k < 1) { const o = (y * w + x) * 4; for (let ch = 0; ch < 3; ch++) pix[o + ch] = pix[o + ch] * k + c[ch] * (1 - k); }
        }
    };
    A.process = async job => {
        const img = await A.decode(A.fromB64(job.b64));
        if (img.width !== job.sw || img.height !== job.sh) return { error: 'декодер дал ' + img.width + '×' + img.height + ', в заголовке файла ' + job.sw + '×' + job.sh };
        const alpha = A.hasAlpha(img.data), fix = job.fix || {};
        let pix;
        if (fix.pad) {
            const iw = Math.round(job.tw * (1 - 2 * fix.pad)), ih = Math.round(job.th * (1 - 2 * fix.pad)), inner = A.resample(img, job.win, iw, ih, alpha);
            if (job.flat) A.normalizeBg(inner, iw, ih, job.flat);
            pix = A.place(inner, iw, ih, job.tw, job.th, job.flat || A.probe(inner, iw, ih).bg);
        } else {
            pix = A.resample(img, job.win, job.tw, job.th, alpha);
            if (job.flat) A.normalizeBg(pix, job.tw, job.th, job.flat);
        }
        if (fix.fade) A.fade(pix, job.tw, job.th, fix.fade, job.flat || A.probe(pix, job.tw, job.th).bg);
        // наибольшее q из [qLo, qHi], при котором файл влезает в бюджет; не влезает и на qLo — берётся qLo
        const at = async v => ({ q: v, bytes: await A.encode(pix, job.tw, job.th, 'image/webp', v / 100) });
        let cur = await at(job.qHi);
        if (job.budget && cur.bytes.length > job.budget && job.qLo < job.qHi) {
            cur = await at(job.qLo);
            if (cur.bytes.length <= job.budget) {
                let L = job.qLo + 1, H = job.qHi - 1;
                while (L <= H) { const m = (L + H) >> 1, r = await at(m); if (r.bytes.length <= job.budget) { cur = r; L = m + 1; } else H = m - 1; }
            }
        }
        const q = cur.q, bytes = cur.bytes;
        const dec = await A.decode(bytes);
        if (dec.width !== job.tw || dec.height !== job.th) return { error: 'после кодирования ' + dec.width + '×' + dec.height + ', ждали ' + job.tw + '×' + job.th };
        return Object.assign({ b64: A.toB64(bytes), q, alpha }, A.metrics(pix, dec.data, job.tw, job.th), job.flat ? A.probe(dec.data, job.tw, job.th) : {});
    };
    // Сводный лист: плитки готовых файлов с подписями. Рамка в 1 px вокруг плитки показывает, где кончается картинка.
    A.sheet = async spec => {
        const { cols, cw, ch, tiles } = spec, pad = 12, lab = 36, head = 44, rows = Math.ceil(tiles.length / cols);
        const W = pad + cols * (cw + pad), H = head + rows * (ch + lab + pad);
        const c = new OffscreenCanvas(W, H), g = c.getContext('2d'), info = [];
        g.fillStyle = '#0c0d11'; g.fillRect(0, 0, W, H);
        g.textBaseline = 'middle'; g.fillStyle = '#e4dccb'; g.font = '600 17px Menlo, Consolas, monospace'; g.fillText(spec.title, pad, head / 2);
        for (let i = 0; i < tiles.length; i++) {
            const t = tiles[i], x = pad + (i % cols) * (cw + pad), y = head + Math.floor(i / cols) * (ch + lab + pad);
            const img = await A.decode(A.fromB64(t.b64));
            if (spec.flat) info.push(Object.assign({ id: t.id }, A.probe(img.data, img.width, img.height)));
            const k = Math.min(cw / img.width, ch / img.height, 1), dw = Math.round(img.width * k), dh = Math.round(img.height * k), dx = x + ((cw - dw) >> 1), dy = y + ((ch - dh) >> 1);
            const pix = k === 1 ? img.data : A.resample(img, { x: 0, y: 0, w: img.width, h: img.height }, dw, dh, false);
            g.fillStyle = '#4a4e5a'; g.fillRect(dx - 1, dy - 1, dw + 2, dh + 2);
            g.putImageData(new ImageData(pix, dw, dh), dx, dy);
            g.fillStyle = '#e4dccb'; g.font = '600 13px Menlo, Consolas, monospace'; g.fillText(t.id, x, y + ch + 12);
            g.fillStyle = '#948f82'; g.font = '11px Menlo, Consolas, monospace'; g.fillText(t.sub, x, y + ch + 27);
        }
        const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
        return { b64: A.toB64(new Uint8Array(await blob.arrayBuffer())), info };
    };
};
/* eslint-enable no-undef */

function chromiumEncoder() {
    let browser = null, page = null;
    return {
        name: 'chromium',
        async open() {
            if (page) return;
            let chromium;
            try { ({ chromium } = require('playwright')); } catch (e) { throw new Error('нет пакета playwright — сначала npm ci'); }
            try { browser = await chromium.launch(); } catch (e) { throw new Error('Chromium из Playwright не запускается (npx playwright install chromium): ' + String(e.message).split('\n')[0]); }
            page = await browser.newPage();
            await page.goto('about:blank');
            await page.evaluate(PAGE_LIB);
            this.name = 'Chromium ' + browser.version();
        },
        async encode(job) {
            await this.open();
            const r = await page.evaluate(j => window.__art.process(j), job); // eslint-disable-line no-undef
            if (r.error) throw new Error(r.error);
            r.webp = Buffer.from(r.b64, 'base64'); delete r.b64;
            return r;
        },
        async sheet(spec) {
            await this.open();
            const r = await page.evaluate(s => window.__art.sheet(s), spec); // eslint-disable-line no-undef
            return { jpg: Buffer.from(r.b64, 'base64'), info: r.info };
        },
        async eval(fn, arg) { await this.open(); return page.evaluate(fn, arg); },
        async close() { if (browser) await browser.close(); browser = page = null; },
    };
}

// ---------- сводные листы и README к ним ----------
const SHEET_ORDER = ['key', 'hero', 'vice', 'evo', 'boss', 'unit', 'tactic', 'token', 'relic', 'seal', 'stat', 'town', 'bld', 'battle', 'scene', 'bg', 'map', 'icon'];
const sheetCats = (items, data) => { const have = new Set(Object.keys(items).map(id => items[id].cat)); return SHEET_ORDER.filter(c => have.has(c)).concat(Object.keys(data.CATS).filter(c => have.has(c) && !SHEET_ORDER.includes(c))); };
function sheetSpec(cat, items, out, data) {
    const ids = Object.keys(items).filter(id => items[id].cat === cat).sort(), fin = parseFinal(data.CATS[cat].final), r = fin.w / fin.h;
    const cw = r > 1.2 ? 400 : Math.min(256, fin.w), ch = Math.round(cw / r), cols = Math.min(r > 1.2 ? 4 : 6, Math.max(ids.length, 3));
    return { title: cat + ' · ' + data.CATS[cat].title + ' · ' + fin.w + '×' + fin.h + ' · ' + ids.length + ' шт. · ' + kb(ids.reduce((s, id) => s + items[id].bytes, 0)),
        flat: !!flatBg(data.CATS[cat]), cols, cw, ch,
        tiles: ids.map(id => ({ id, sub: items[id].w + '×' + items[id].h + ' · ' + kb(items[id].bytes) + ' · q' + items[id].q, b64: fs.readFileSync(path.join(out, items[id].file)).toString('base64') })) };
}
function remarks(id, it, data, probe) {
    const cat = data.CATS[it.cat], fin = parseFinal(cat.final), flat = flatBg(cat), r = [];
    if (it.short) r.push('меньше итогового ' + fin.w + '×' + fin.h + ': исходник мельче, без увеличения');
    if (fin.kb && it.bytes > fin.kb * 1024) r.push('тяжелее бюджета ' + fin.kb + ' КБ');
    if (flat && it.bg) {
        const d = Math.max.apply(null, [1, 3, 5].map(i => Math.abs(parseInt(it.bg.slice(i, i + 2), 16) - parseInt(flat.slice(i, i + 2), 16))));
        if (d > 8) r.push('фон ' + it.bg + ' отличается от номинала ' + flat + ' на ' + d);
    }
    if (probe) {
        if (probe.spread > 6) r.push('фон неровный: углы расходятся на ' + probe.spread);
        if (probe.edge > 0.015) r.push('объект доходит до края кадра (' + (probe.edge * 100).toFixed(1).replace('.', ',') + ' % рамки)');
    }
    return r;
}
function reviewReadme(items, data, probes, summary) {
    const ids = Object.keys(items).sort(), total = ids.reduce((s, id) => s + items[id].bytes, 0), L = [];
    L.push('# Арт в игре: сводные листы', '', 'Собрано `node tools/art/import-art.cjs` из `art-inbox/`. Здесь — уменьшенные плитки готовых файлов `assets/art/<id>.webp`, чтобы посмотреть глазами; сами файлы и `manifest.json` лежат в `assets/art/`.', '');
    L.push('- Файлов: **' + ids.length + '**, общий вес **' + mb(total) + '**.');
    L.push('- Самые тяжёлые: ' + ids.slice().sort((a, b) => items[b].bytes - items[a].bytes || (a < b ? -1 : 1)).slice(0, 5).map(id => '`' + id + '` ' + kb(items[id].bytes)).join(', ') + '.');
    if (summary.skipped.length) { L.push('- Не вошло в игру:'); summary.skipped.forEach(s => L.push('  - `' + s.file + '` — ' + s.reason)); }
    L.push('', 'Подписи под плитками: размер · вес · качество WebP. Тонкая рамка — граница картинки.', '');
    sheetCats(items, data).forEach(cat => {
        const list = ids.filter(id => items[id].cat === cat), fin = parseFinal(data.CATS[cat].final);
        L.push('## ' + data.CATS[cat].title + ' (`' + cat + '`)', '', '![' + cat + '](' + cat + '.jpg)', '');
        L.push('Итоговый размер ' + fin.w + '×' + fin.h + (fin.kb ? ', бюджет ' + fin.kb + ' КБ' : '') + '; файлов ' + list.length + ', вес ' + kb(list.reduce((s, id) => s + items[id].bytes, 0)) + '.', '');
        L.push('| id | размер | вес | q | фон | замечания |', '|---|---|---|---|---|---|');
        list.forEach(id => { const it = items[id]; L.push('| `' + id + '` | ' + it.w + '×' + it.h + ' | ' + kb(it.bytes) + ' | ' + it.q + ' | ' + (it.bg || '—') + ' | ' + (remarks(id, it, data, probes[id]).join('; ') || '—') + ' |'); });
        L.push('');
    });
    return L.join('\n');
}

// ---------- основной проход ----------
function writeIfChanged(file, content) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    if (fs.existsSync(file) && fs.readFileSync(file).equals(buf)) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', buf); fs.renameSync(file + '.tmp', file);
    return true;
}

async function run(opts) {
    opts = opts || {};
    const data = opts.data || DATA, inbox = opts.inbox || path.join(ROOT, 'art-inbox'), out = opts.out || path.join(ROOT, 'assets', 'art'), review = opts.review === undefined ? path.join(ROOT, 'docs', 'art', 'review') : opts.review;
    const encoder = opts.encoder || chromiumEncoder();
    // от каждого файла в памяти остаются хеш и начало с заголовком: сотня PNG по 2–3 МБ целиком — это сотни мегабайт
    const entries = fs.existsSync(inbox) ? fs.readdirSync(inbox, { withFileTypes: true }).map(d => {
        if (d.isDirectory()) return { name: d.name, dir: true, buf: null };
        const full = path.join(inbox, d.name), buf = fs.readFileSync(full), head = buf.subarray(0, HEAD_BYTES), inf = sniff(head);
        return { name: d.name, dir: false, path: full, hash: sha(buf, 64), buf: inf.type && !inf.w ? buf : Buffer.from(head) };   // заголовок не уместился в начало — оставляем файл целиком
    }) : [];
    const plan = planInbox(entries, data), old = readManifest(out), items = {}, byId = new Map(data.ASSETS.map(a => [a.id, a]));
    const S = { inbox: entries.filter(e => !e.name.startsWith('.')).length, added: [], updated: [], kept: [], noSource: [], removed: [], skipped: plan.skipped, extMismatch: plan.extMismatch, notes: [], metrics: {}, sheets: [], changed: false, dry: !!opts.dry, encoder: null };
    const note = (id, text) => S.notes.push({ id, text });
    const todo = [], planned = new Set(plan.items.map(it => it.id));

    plan.items.forEach(it => {
        const o = old[it.id], p = path.join(out, it.id + '.webp');
        if (!opts.force && o && o.src === it.src && fs.existsSync(p) && sha(fs.readFileSync(p)) === o.hash) { items[it.id] = o; S.kept.push(it.id); } else todo.push(it);
    });
    Object.keys(old).forEach(id => {
        if (planned.has(id)) return;
        if (!byId.has(id) || data.REDO[id]) { S.removed.push({ id, file: old[id].file, why: data.REDO[id] ? 'в списке REDO' : 'нет в ASSETS' }); return; }
        if (!fs.existsSync(path.join(out, String(old[id].file)))) { S.removed.push({ id, file: null, why: 'файл пропал, исходника нет' }); return; }
        items[id] = old[id]; S.kept.push(id); S.noSource.push(id);   // исходника в art-inbox нет (или он отбракован) — готовый файл остаётся как есть
    });

    try {
        if (!opts.dry) {
            for (const it of todo) {
                const r = await encoder.encode({ b64: (it.path ? fs.readFileSync(it.path) : it.buf).toString('base64'), sw: it.sw, sh: it.sh, win: it.win, tw: it.tw, th: it.th, qHi: it.q.hi, qLo: it.q.lo, budget: it.budget, flat: it.flat || null, fix: it.fix || null });
                if (sniff(r.webp).type !== 'webp') throw new Error(it.id + ': кодировщик вернул не WebP');
                writeIfChanged(path.join(out, it.id + '.webp'), r.webp);
                items[it.id] = { file: it.id + '.webp', w: it.tw, h: it.th, cat: it.cat, bytes: r.webp.length, bg: it.flat ? r.bg : undefined, short: it.short ? true : undefined, alpha: r.alpha ? true : undefined, q: r.q, hash: sha(r.webp), src: it.src };
                (old[it.id] ? S.updated : S.added).push(it.id);
                S.metrics[it.id] = { q: r.q, bytes: r.webp.length, psnr: r.psnr, psnrDark: r.psnrDark, lf999: r.lf999, lfMax: r.lfMax, blk: r.blk, spread: r.spread, edge: r.edge };
                if (r.lfMax > LF_WARN || (r.blk > BLK_WARN && r.lfMax > 1)) note(it.id, 'возможны ступени на тёмном градиенте (сдвиг площадки до ' + String(r.lfMax).replace('.', ',') + ' уровня при пороге ' + String(LF_WARN).replace('.', ',') + ', признак блоков ' + String(r.blk).replace('.', ',') + ', q' + r.q + ') — посмотреть глазами');
                const cx = Math.round(it.sw - it.win.w), cy = Math.round(it.sh - it.win.h);
                if (cx > 0 || cy > 0) { S.crop = Math.max(S.crop || 0, cx, cy); S.cropN = (S.cropN || 0) + 1; }
                remarks(it.id, items[it.id], data, it.flat ? r : null).forEach(t => note(it.id, t));
                if (opts.onItem) opts.onItem(it, r);
            }
            S.removed.forEach(r => { if (r.file) { const p = path.join(out, r.file); if (fs.existsSync(p)) fs.unlinkSync(p); } });
        } else todo.forEach(it => S.added.push(it.id));
        S.changed = todo.length > 0 || S.removed.length > 0;

        // листы и README — когда что-то поменялось, когда их нет или по --sheets; манифест пишется последним
        if (!opts.dry && review) {
            const cats = sheetCats(items, data), missing = cats.some(c => !fs.existsSync(path.join(review, c + '.jpg'))) || (cats.length && !fs.existsSync(path.join(review, 'README.md')));
            if (cats.length && (S.changed || missing || opts.sheets)) {
                const probes = {};
                for (const cat of cats) {
                    const r = await encoder.sheet(sheetSpec(cat, items, out, data));
                    (r.info || []).forEach(p => { probes[p.id] = p; });
                    if (writeIfChanged(path.join(review, cat + '.jpg'), r.jpg)) S.sheets.push(cat + '.jpg');
                }
                if (writeIfChanged(path.join(review, 'README.md'), reviewReadme(items, data, probes, S))) S.sheets.push('README.md');
            }
            if (fs.existsSync(review)) fs.readdirSync(review).filter(f => /\.jpg$/.test(f) && !cats.includes(f.replace(/\.jpg$/, ''))).forEach(f => { fs.unlinkSync(path.join(review, f)); S.sheets.push('−' + f); });
        }
        if (!opts.dry && (Object.keys(items).length || Object.keys(old).length) && writeIfChanged(path.join(out, 'manifest.json'), manifestText(items))) S.changed = true;
    } finally {
        S.encoder = encoder.name;
        if (!opts.encoder && encoder.close) await encoder.close();
    }
    S.items = items;
    S.total = Object.keys(items).reduce((s, id) => s + items[id].bytes, 0);
    S.top = Object.keys(items).sort((a, b) => items[b].bytes - items[a].bytes || (a < b ? -1 : 1)).slice(0, 5).map(id => ({ id, bytes: items[id].bytes }));
    return S;
}

function summaryText(S, rel) {
    const L = [], n = Object.keys(S.items).length, did = S.added.length + S.updated.length;
    if (S.dry) L.push('Пробный разбор (--dry): к импорту ' + S.added.length + ', уже на месте ' + S.kept.length + ', ничего не записано.');
    else if (!S.changed) L.push('Изменений нет: ' + files(n) + ' на месте, исходники те же (сверка по хешу).');
    else L.push('Импортировано: ' + did + ' (новых ' + S.added.length + ', обновлённых ' + S.updated.length + ') · без изменений: ' + S.kept.length + (S.removed.length ? ' · убрано: ' + S.removed.length : '') + ' · кодировщик: ' + S.encoder);
    L.push('Во входной папке: ' + S.inbox + ' · в игре: ' + n + ' · пропущено: ' + S.skipped.length);
    S.skipped.forEach(s => L.push('  пропущен ' + s.file + ' — ' + s.reason));
    S.removed.forEach(r => L.push('  убран ' + r.id + ' — ' + r.why));
    if (S.noSource.length) L.push('Без исходника в art-inbox (оставлены как есть): ' + S.noSource.length);
    if (S.extMismatch.length) { const k = {}; S.extMismatch.forEach(e => { const t = e.type.toUpperCase() + ' под расширением .' + e.ext.replace('jpeg', 'jpg'); k[t] = (k[t] || 0) + 1; }); L.push('Расширение не совпадает с содержимым: ' + Object.keys(k).map(t => t + ' — ' + k[t]).join('; ') + ' (формат взят по содержимому)'); }
    if (S.cropN) L.push('Подрезано по краям под пропорции итогового размера: ' + files(S.cropN) + ', не больше ' + S.crop + ' px суммарно по стороне');
    if (S.notes.length) { L.push('Замечания:'); S.notes.forEach(x => L.push('  ' + x.id + ' — ' + x.text)); }
    L.push('Общий вес: ' + mb(S.total) + ' (' + files(n) + ')' + (S.top.length ? ' · самые тяжёлые: ' + S.top.map(t => t.id + ' ' + kb(t.bytes)).join(', ') : ''));
    if (S.sheets.length) L.push('Сводные листы: ' + rel.review + ' (' + S.sheets.length + ' обновлено)');
    return L.join('\n');
}

async function main() {
    const argv = process.argv.slice(2), val = k => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : undefined; };
    const opts = { inbox: val('--inbox'), out: val('--out'), review: val('--review'), force: argv.includes('--force'), sheets: argv.includes('--sheets'), dry: argv.includes('--dry') };
    const S = await run(opts), relp = p => path.relative(ROOT, p) || '.';
    console.log(summaryText(S, { review: relp(opts.review || path.join(ROOT, 'docs', 'art', 'review')) + '/' }));
    const outDir = opts.out || path.join(ROOT, 'assets', 'art');
    if (!S.dry && fs.existsSync(path.join(outDir, 'manifest.json'))) { const errs = checkManifest(outDir); if (errs.length) { console.error('Сверка манифеста не прошла:\n  ' + errs.join('\n  ')); process.exitCode = 1; } }
}

module.exports = { run, planInbox, sniff, fit, parseSize, parseFinal, flatBg, quality, manifestText, readManifest, checkManifest, chromiumEncoder, summaryText, sheetSpec, remarks, sha, QUALITY, BLK_WARN, LF_WARN, FIX, NORM_REV, ASPECT_TOL, MANIFEST_V, PAGE_LIB };
if (require.main === module) main().catch(e => { console.error('Ошибка импорта: ' + (e && e.message ? e.message : e)); process.exit(1); });
