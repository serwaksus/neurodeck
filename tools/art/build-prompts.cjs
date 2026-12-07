// Сборка арт-пакета: tools/art/prompts-data.cjs → docs/art/{GPT-PROMPTS.md, prompts.html, prompts.jsonl}
// и сверка покрытия с данными игры (герои, фракции, узлы, существа, тактики, боссы, реликвии, характеристики).
// Запуск: node tools/art/build-prompts.cjs   (код возврата 1, если какая-то сущность игры осталась без промта)
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const { STYLES, NEGATIVE, ACCENT, CATS, ASSETS, REDO } = require('./prompts-data.cjs');
const OUT = path.join(ROOT, 'docs', 'art');
const INBOX = path.join(ROOT, 'art-inbox'); // сюда кладутся готовые картинки; по именам файлов сборщик понимает, что уже сделано
const HAVE = new Set(fs.existsSync(INBOX) ? fs.readdirSync(INBOX).map(f => f.replace(/\.(png|jpe?g|webp)$/i, '')) : []);
const isDone = a => HAVE.has(a.id) && !REDO[a.id];

const WAVES = [
    { n: 0, title: 'Волна 0 — якоря стиля', note: 'Четыре картинки, по которым утверждается стиль. Они же потом прикладываются как образец ко всем остальным и входят в игру.' },
    { n: 1, title: 'Волна 1 — Кампания 3.0', note: 'Герои, пороки, карта, узлы, существа, тактики. Нужны при любом решении по геймплею.' },
    { n: 2, title: 'Волна 2 — моменты, города, бой, рост героя', note: 'Виды городов и задники боя понадобятся, если появятся экран города и сцена боя; стадии героя и церемонии — в любом случае.' },
    { n: 3, title: 'Волна 3 — глубина', note: 'Боссы и их трофеи, остальные существа, реликвии, тотемы, эмблемы, печати рангов, фоны.' },
    { n: 4, title: 'Волна 4 — по желанию', note: 'Постройки города для этапа Э6 «Экономика»: без них плитки построек останутся значками.' },
    { n: 5, title: 'Не нужно', note: 'Провинции «Твердынь 2.0»: по решению 12.11 «Твердыни 2.0» уходят в «Летопись», генерировать не надо.' },
];
const NEEDED = a => a.wave <= 3;      // обязательный набор
const OPTIONAL = a => a.wave === 4;
const GROUP_ORDER = ['map', 'scene', 'icon', 'boss', 'unit', 'relic', 'stat', 'seal', 'bg', 'key', 'hero', 'vice', 'token', 'tactic', 'town', 'battle', 'evo'];
const INTRO = 'You are the illustrator for NeuroDeck, a dark fantasy strategy game. I will send one image brief per message. For each brief generate exactly one image that follows the brief literally: the subject, the camera angle, the direction the character faces, the background type and the aspect ratio. Keep one consistent rendering style across all images in this chat. When I attach reference images, match their rendering, palette and lighting, but never copy their subject or composition. Never add text, letters, numbers, logos, watermarks, borders or interface elements. Do not ask clarifying questions: if something is ambiguous, choose the simpler and more readable option.';
const REF = 'Use the attached image(s) only as a style reference: same rendering, brushwork, palette and lighting. The subject and the composition are new and are described below.';
const FIXES = [
    ['Появились буквы или знаки', 'Same image, but remove all text, letters and symbols.'],
    ['Мелко и неразборчиво в малом размере', 'Same image, but make the silhouette simpler and bolder, with fewer small details.'],
    ['Слишком ярко или пёстро', 'Same image, but darker and less saturated; keep only the accent glow.'],
    ['Фон не ровный (градиент, пол, тень)', 'Same image, but on a plain flat uniform dark slate background (#1f2026), no gradient, no floor, no shadow.'],
    ['Персонаж смотрит не в ту сторону', 'Same image, but mirrored horizontally.'],
    ['Другой стиль, чем у якорей', 'Same subject and composition, but rendered exactly in the style of the attached reference images.'],
];
const CHECK = [
    'Нет букв, цифр, подписей, рамок и водяных знаков.',
    'Стиль и палитра совпадают с якорями: тёмный фон, один акцентный цвет.',
    'Герои и существа смотрят вправо, пороки и боссы — влево.',
    'Токены и иконки: фон ровный тёмно-серый без градиента и пола, объект целиком в кадре, силуэт читается в 64 px (уменьши и посмотри).',
    'Портреты: лицо в верхней половине, круглая обрезка вокруг головы ничего не срезает.',
    'Виды городов, церемонии и фоны: нижняя часть спокойная и тёмная — туда ляжет интерфейс.',
    'Нет обрезанных рук, оружия, лишних пальцев и «двойных» предметов.',
];

function prompt(a, styleKey) {
    const cat = CATS[a.cat];
    const acc = ACCENT[a.accent || cat.accent || 'gold'];
    const head = cat.t(a.subject, acc);
    const cut = cat.cut ? '\nThe style below applies to the object only; the background must stay fully transparent.' : ''; // стиль говорит про тёмные тени — без этой строки фон закрашивается
    return head + '\nAccent colour: ' + acc + '.' + cut + '\n' + STYLES[styleKey].text + '\n' + NEGATIVE;
}

// ---------- один промт на много картинок: общий стиль один раз, по группе — шаблон, по картинке — строка ----------
function batchText(list, optList) {
    const total = list.length + (optList ? optList.length : 0);
    const L = [];
    L.push('NEURODECK — ' + total + ' IMAGES TO GENERATE', '');
    L.push('You are the illustrator for NeuroDeck, a dark fantasy strategy game. Below are ' + total + ' numbered image briefs, arranged in groups. Generate EVERY brief as its own SEPARATE image: never combine several briefs in one picture, no collages, no sprite sheets, no contact sheets. Give each image exactly the file name written in its brief. Work through all of them in order without asking questions; if something is ambiguous, choose the simpler and more readable option.');
    L.push('This series continues images that already exist (hero portraits, map tokens, battle backdrops, town views): keep exactly the same rendering, brushwork, palette and lighting. If images from the series are attached, use them as a style reference only, never for subject or composition.', '');
    L.push('STYLE FOR EVERY IMAGE', STYLES.A.text.replace('(named above)', '(given in each brief)'), NEGATIVE, '');
    L.push('HOW TO READ THE BRIEFS', 'Each group has a TEMPLATE that contains {SUBJECT} and {ACCENT}. Every numbered line has the form "file name | accent colour | subject". Insert the subject and the accent colour into the template of the group to get the complete brief for that image.', '');
    let n = 0;
    const groups = (items, prefix) => GROUP_ORDER.forEach(k => {
        const g = items.filter(a => a.cat === k);
        if (!g.length) return;
        const cat = CATS[k];
        L.push('=== ' + prefix + 'GROUP: ' + cat.en + ' — ' + g.length + ' image' + (g.length > 1 ? 's' : '') + ' ===');
        L.push('TEMPLATE: ' + cat.t('{SUBJECT}', '{ACCENT}'));
        g.forEach(a => { n++; L.push(n + '. ' + a.id + '.png | ' + ACCENT[a.accent || cat.accent || 'gold'] + ' | ' + a.subject); });
        L.push('');
    });
    groups(list, '');
    if (optList && optList.length) groups(optList, 'OPTIONAL ');
    L.push('Finish only when all ' + total + ' images exist, each as a separate file with its exact file name.');
    return L.join('\n');
}

// ---------- сверка с данными игры ----------
function expectedKeys() {
    const C3 = require(path.join(ROOT, 'js/campaign3/c3-data.js'));
    const SH = require(path.join(ROOT, 'js/stronghold-data.js'));
    const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const exp = [];
    C3.SPHERES.forEach(s => exp.push('hero:' + s, 'town:' + s, 'mine:' + s, 'bastion:' + s, 'townview:' + s, 'battle:' + s));
    C3.FACTIONS.forEach(f => exp.push('fac:' + f.id));
    exp.push('lair', 'map', 'battle:lair');
    const types = Array.from(new Set(C3.NODES.map(n => n.type))).filter(t => ['town', 'mine', 'bastion', 'path'].indexOf(t) < 0); // path — точка в CSS, токен не нужен
    types.forEach(t => exp.push('type:' + t));
    C3.UNIT_KEYS.forEach(k => exp.push('unit:' + k));
    Object.keys(SH.UNIT_TIERS).forEach(k => exp.push('unit:' + k));
    C3.TACTIC_KEYS.forEach(k => exp.push('tactic:' + k));
    SH.BOSSES.forEach(b => exp.push('boss:' + b.num, 'bossart:' + b.num));
    Object.keys(SH.PROVINCES).forEach(k => exp.push('prov:' + k));
    Object.keys(C3.SPHERE_OF_STAT).forEach(k => exp.push('stat:' + k));
    const block = app.slice(app.indexOf('const ARTIFACTS = {'), app.indexOf('const ICON_PATHS'));
    (block.match(/^\w+(?=: \{ id: ')/gm) || []).forEach(id => exp.push('art:' + id));
    ['wolf', 'owl', 'bear'].forEach(t => exp.push('totem:' + t));
    ['iron', 'steel', 'arcane', 'gilded'].forEach(m => exp.push('seal:' + m));
    [1, 2, 3, 4, 5].forEach(n => exp.push('evo:' + n));
    return Array.from(new Set(exp));
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function meta(a) {
    const c = CATS[a.cat];
    return (REDO[a.id] ? '**переделать** · ' : isDone(a) ? '✓ есть · ' : '') + 'файл `' + a.id + '.png` · холст ' + c.canvas + ' · в игре ' + c.final + (a.ref ? ' · приложить `' + a.ref + '.png` как образец лица' : '');
}

function buildMd() {
    const L = [];
    const cnt = n => ASSETS.filter(a => a.wave === n).length;
    L.push('# Арт-пакет NeuroDeck: промты для GPT', '');
    L.push('Файл собран скриптом `node tools/art/build-prompts.cjs` из `tools/art/prompts-data.cjs` — правки вносятся там. Удобная версия с кнопками «Копировать» и переключателем стиля: [prompts.html](prompts.html).', '');
    L.push('Всего изображений: **' + ASSETS.length + '** — ' + WAVES.map(w => w.title.split(' — ')[0].toLowerCase() + ' ' + cnt(w.n)).join(', ') + '. Каждый промт самодостаточен: сюжет, ракурс, фон, формат, стиль и запреты уже внутри.', '');
    const left = ASSETS.filter(a => NEEDED(a) && !isDone(a)).length;
    L.push('Готово ' + ASSETS.filter(a => isDone(a)).length + ', осталось **' + left + '** обязательных и ' + ASSETS.filter(a => OPTIONAL(a) && !isDone(a)).length + ' по желанию — они собраны одним текстом в [REMAINING.md](REMAINING.md) и в `remaining-prompt.txt`.', '');
    L.push('## Порядок работы', '');
    L.push('1. В ChatGPT заведи отдельный проект или чат «NeuroDeck art» и первым сообщением отправь «Вступление для чата» (ниже).');
    L.push('2. Сгенерируй волну 0 — четыре якоря, по 2–3 варианта каждого. Если хочется сравнить стили, те же четыре промта в стиле B есть в prompts.html (переключатель сверху). Выбери по одному лучшему — это образцы стиля.');
    L.push('3. Дальше к каждому промту прикладывай 1–2 якоря той же природы (портрет к портретам, токен к токенам) и перед промтом вставляй «Фразу-образец». Так серия не расползётся по стилю.');
    L.push('4. Стадии героя (evo-2 … evo-5): сначала evo-1, затем прикладывай его к остальным — это один и тот же человек.');
    L.push('5. Проверяй каждую картинку по «Чек-листу приёмки»; мелочи правятся короткой репликой из таблицы «Быстрые правки».');
    L.push('6. Сохраняй PNG под именем из промта (`c3-hero-body.png`) в папку `art-inbox/` в корне проекта. Размеры, WebP и вставку в игру сделаю я.', '');
    L.push('Пол, возраст и детали героев меняются одной фразой в сюжете — стиль и ракурс при этом не трогай.', '');
    L.push('## Вступление для чата', '', '```text', INTRO, '```', '');
    L.push('## Фраза-образец (перед промтом, когда приложены якоря)', '', '```text', REF, '```', '');
    L.push('## Стиль', '');
    L.push('Стиль вшит в каждый промт последним абзацем. По умолчанию — A.', '');
    Object.keys(STYLES).forEach(k => L.push('**' + k + '. ' + STYLES[k].name + '**', '', '```text', STYLES[k].text, '```', ''));
    L.push('Цвета сфер (из интерфейса игры): Тело — стальной синий, Разум — фиолетовый, Дух — свечное золото, Связи — изумрудный; угроза и пороки — кроваво-красный.', '');
    L.push('## Чек-лист приёмки', '');
    CHECK.forEach(c => L.push('- ' + c));
    L.push('', '## Быстрые правки', '', '| Что не так | Реплика |', '|---|---|');
    FIXES.forEach(f => L.push('| ' + f[0] + ' | `' + f[1] + '` |'));
    L.push('', '## Форматы', '', '| Категория | Холст в GPT | Фон | В игре |', '|---|---|---|---|');
    Object.keys(CATS).forEach(k => { if (ASSETS.some(a => a.cat === k)) L.push('| ' + CATS[k].title + ' | ' + CATS[k].canvas + ' | ' + CATS[k].bg + ' | ' + CATS[k].final + ' |'); });
    L.push('', 'Прозрачный фон не нужен: токены и иконки рисуются на ровном тёмно-сером фоне #1f2026 (так вышли первые токены), в игре он сливается с тёмной подложкой или срезается маской.', '');
    WAVES.forEach(w => {
        L.push('## ' + w.title + ' (' + cnt(w.n) + ')', '', w.note, '');
        Object.keys(CATS).forEach(k => {
            const list = ASSETS.filter(a => a.wave === w.n && a.cat === k);
            if (!list.length) return;
            L.push('### ' + CATS[k].title, '');
            list.forEach(a => L.push('#### ' + a.id + ' — ' + a.ru, '', meta(a), '', '```text', prompt(a, 'A'), '```', ''));
        });
    });
    return L.join('\n');
}

function buildHtml() {
    const items = ASSETS.map(a => ({ id: a.id, w: a.wave, c: CATS[a.cat].title, ru: a.ru, m: meta(a).replace(/[`*]/g, ''), h: isDone(a) ? 1 : 0, A: prompt(a, 'A'), B: prompt(a, 'B') }));
    const rem = ASSETS.filter(a => NEEDED(a) && !isDone(a)), opt = ASSETS.filter(a => OPTIONAL(a) && !isDone(a));
    const groupBlocks = GROUP_ORDER.filter(k => rem.concat(opt).some(a => a.cat === k)).map(k => {
        const g = rem.filter(a => a.cat === k), go = opt.filter(a => a.cat === k), all = g.concat(go);
        return '<div class="card"><div class="hd"><b>' + esc(CATS[k].title) + '</b> <span class="note">' + all.length + ' шт.' + (go.length && !g.length ? ' · по желанию' : '') + '</span></div><pre class="hid" id="b-' + k + '">' + esc(batchText(all)) + '</pre><button data-copy="b-' + k + '">Копировать пакет</button></div>';
    }).join('');
    return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NeuroDeck — промты для GPT</title><style>' +
        'body{margin:0;background:#0c0c14;color:#e8e4dc;font:15px/1.5 Georgia,serif}main{max-width:860px;margin:0 auto;padding:16px}' +
        'h1{font-size:22px;margin:8px 0}h2{font-size:18px;margin:28px 0 4px;color:#fbbf24}h3{font-size:13px;margin:18px 0 6px;color:#a8a294;text-transform:uppercase;letter-spacing:.08em}' +
        '.bar{position:sticky;top:0;background:#07070b;border-bottom:1px solid #3a3320;padding:8px 16px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;z-index:2}' +
        'button{font:inherit;background:#1a1a28;color:#e8e4dc;border:1px solid #5b4a22;border-radius:6px;padding:6px 12px;cursor:pointer}button.on{background:#5b4a22}button.ok{border-color:#34d399;color:#34d399}' +
        '.card{border:1px solid #232336;border-radius:8px;padding:12px;margin:10px 0;background:#12121c}.card.done{opacity:.45}.hd{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.hd b{font-size:16px}.id{color:#60a5fa;font-family:monospace}' +
        '.m{color:#a8a294;font-size:13px;margin:4px 0 8px}pre{white-space:pre-wrap;word-break:break-word;background:#07070b;border-radius:6px;padding:10px;margin:0 0 8px;font:13px/1.45 ui-monospace,monospace;color:#c9cdd4}' +
        'label{color:#a8a294;font-size:13px}.note{color:#a8a294}.hid{display:none}.have{color:#34d399;font-size:13px}' +
        '</style></head><body><div class="bar"><b>Стиль:</b><button data-s="A" class="on">A · тёмное масло</button><button data-s="B">B · гравюра</button><b>Волна:</b>' +
        WAVES.map(w => '<button data-w="' + w.n + '">' + (w.n === 5 ? 'не нужно' : w.n) + '</button>').join('') + '<button data-w="all" class="on">все</button><button id="onlyrem" class="on">только оставшиеся</button><span class="note" id="cnt"></span></div><main>' +
        '<h1>NeuroDeck — промты для GPT</h1><p class="note">Порядок работы, чек-лист и быстрые правки — в GPT-PROMPTS.md. Сохраняй картинку под именем из карточки в папку art-inbox/. Галочка «готово» запоминается в этом браузере.</p>' +
        '<div class="card"><div class="hd"><b>Вступление для чата</b></div><pre id="p-intro">' + esc(INTRO) + '</pre><button data-copy="p-intro">Копировать</button></div>' +
        '<div class="card"><div class="hd"><b>Фраза-образец</b> <span class="note">перед промтом, когда приложены якоря</span></div><pre id="p-ref">' + esc(REF) + '</pre><button data-copy="p-ref">Копировать</button></div>' +
        '<h2>Один промт на всё оставшееся</h2><p class="note">Осталось ' + rem.length + ' обязательных и ' + opt.length + ' по желанию. Стиль и запреты в тексте один раз, дальше — шаблон группы и по строке на картинку. Если генератор не берёт всё разом, копируй пакетами по группам ниже.</p>' +
        '<div class="card"><div class="hd"><b>Все ' + rem.length + ' обязательных</b></div><pre class="hid" id="b-all">' + esc(batchText(rem)) + '</pre><button data-copy="b-all">Копировать весь промт</button> <button data-show="b-all">Показать текст</button></div>' +
        '<div class="card"><div class="hd"><b>Обязательные + постройки по желанию (' + (rem.length + opt.length) + ')</b></div><pre class="hid" id="b-allopt">' + esc(batchText(rem, opt)) + '</pre><button data-copy="b-allopt">Копировать весь промт</button></div>' +
        '<h3>Пакетами по группам</h3>' + groupBlocks + '<h2>По одной картинке</h2>' +
        '<div id="list"></div></main><script>' +
        'var D=' + JSON.stringify(items).replace(/</g, '\\u003c') + ',W=' + JSON.stringify(WAVES) + ',st="A",wv="all",only=true,done=JSON.parse(localStorage.getItem("ndArtDone")||"{}");' +
        'function h(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;")}' +
        'function draw(){var o="",n=0;W.forEach(function(w){if(wv!=="all"&&String(w.n)!==wv)return;if(only&&w.n===5)return;o+="<h2>"+w.title+"</h2><p class=note>"+w.note+"</p>";var lc="";D.forEach(function(a){if(a.w!==w.n)return;if(only&&(a.h||done[a.id]||a.w===5))return;n++;if(a.c!==lc){o+="<h3>"+a.c+"</h3>";lc=a.c}' +
        'o+="<div class=\\"card"+(done[a.id]?" done":"")+"\\"><div class=hd><span class=id>"+a.id+"</span><b>"+h(a.ru)+"</b>"+(a.h?" <span class=have>✓ есть в art-inbox</span>":"")+"</div><div class=m>"+h(a.m)+"</div><pre id=\\"p-"+a.id+"\\">"+h(a[st])+"</pre><button data-copy=\\"p-"+a.id+"\\">Копировать</button> <label><input type=checkbox data-done=\\""+a.id+"\\""+(done[a.id]?" checked":"")+"> готово</label></div>"})});' +
        'document.getElementById("list").innerHTML=o;document.getElementById("cnt").textContent="показано "+n+" из "+D.length+", готово "+Object.keys(done).filter(function(k){return done[k]}).length}' +
        'document.addEventListener("click",function(e){var t=e.target;if(t.dataset.s){st=t.dataset.s;document.querySelectorAll("[data-s]").forEach(function(b){b.classList.toggle("on",b===t)});draw()}' +
        'else if(t.dataset.w){wv=t.dataset.w;document.querySelectorAll("[data-w]").forEach(function(b){b.classList.toggle("on",b===t)});draw()}' +
        'else if(t.id==="onlyrem"){only=!only;t.classList.toggle("on",only);draw()}else if(t.dataset.show){var pe=document.getElementById(t.dataset.show);pe.classList.toggle("hid");t.textContent=pe.classList.contains("hid")?"Показать текст":"Скрыть текст"}else if(t.dataset.copy){var el=document.getElementById(t.dataset.copy),tx=el.textContent;var fin=function(){t.classList.add("ok");t.textContent="Скопировано";setTimeout(function(){t.classList.remove("ok");t.textContent="Копировать"},1200)};' +
        'var sel=function(){el.classList.remove("hid");var r=document.createRange();r.selectNodeContents(el);var s=getSelection();s.removeAllRanges();s.addRange(r);try{document.execCommand("copy");fin()}catch(x){}};' +
        'if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(tx).then(fin,sel);else sel()}});' +
        'document.addEventListener("change",function(e){var t=e.target;if(t.dataset.done){done[t.dataset.done]=t.checked;localStorage.setItem("ndArtDone",JSON.stringify(done));t.closest(".card").classList.toggle("done",t.checked);draw()}});draw();' +
        '</script></body></html>\n';
}

// ---------- запуск ----------
const problems = [];
const ids = new Set();
ASSETS.forEach(a => {
    if (ids.has(a.id)) problems.push('дубль id: ' + a.id);
    ids.add(a.id);
    if (!CATS[a.cat]) problems.push(a.id + ': нет категории ' + a.cat);
    if (a.accent && !ACCENT[a.accent]) problems.push(a.id + ': нет акцента ' + a.accent);
    if (a.ref && !ASSETS.some(b => b.id === a.ref)) problems.push(a.id + ': образец ' + a.ref + ' не найден');
    if (!/^[a-zA-Z0-9-]+$/.test(a.id)) problems.push(a.id + ': имя файла');
});
const exp = expectedKeys();
const have = new Set(ASSETS.map(a => a.gameKey).filter(Boolean));
const missing = exp.filter(k => !have.has(k));
const extra = Array.from(have).filter(k => exp.indexOf(k) < 0);
const words = ASSETS.map(a => prompt(a, 'A').split(/\s+/).length);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'GPT-PROMPTS.md'), buildMd() + '\n');
fs.writeFileSync(path.join(OUT, 'prompts.html'), buildHtml());
fs.writeFileSync(path.join(OUT, 'prompts.jsonl'), ASSETS.map(a => JSON.stringify({ id: a.id, wave: a.wave, category: a.cat, file: a.id + '.png', canvas: CATS[a.cat].canvas, background: CATS[a.cat].bg, ref: a.ref || null, prompt: prompt(a, 'A') })).join('\n') + '\n');

const REM = ASSETS.filter(a => NEEDED(a) && !isDone(a)), OPT = ASSETS.filter(a => OPTIONAL(a) && !isDone(a));
fs.writeFileSync(path.join(OUT, 'remaining-prompt.txt'), batchText(REM) + '\n');
fs.writeFileSync(path.join(OUT, 'remaining-optional-prompt.txt'), batchText(OPT) + '\n');
(function() {
    const L = ['# NeuroDeck: что осталось сгенерировать', '', 'Собрано `node tools/art/build-prompts.cjs` по содержимому `art-inbox/`.', ''];
    L.push('- Готово: **' + ASSETS.filter(isDone).length + '** из ' + ASSETS.filter(NEEDED).length + ' обязательных.');
    L.push('- Осталось обязательных: **' + REM.length + '**' + (Object.keys(REDO).length ? ', из них переделать: ' + Object.keys(REDO).map(k => '`' + k + '` (' + REDO[k] + ')').join('; ') : '') + '.');
    L.push('- По желанию: ' + OPT.length + ' (постройки города). Не нужно: ' + ASSETS.filter(a => a.wave === 5).map(a => '`' + a.id + '`').join(', ') + '.', '');
    L.push('Весь остаток одним текстом — файл [remaining-prompt.txt](remaining-prompt.txt) (он же ниже). Постройки отдельно — [remaining-optional-prompt.txt](remaining-optional-prompt.txt).', '');
    L.push('| Группа | Шт. | Файлы |', '|---|---|---|');
    GROUP_ORDER.forEach(k => { const g = REM.filter(a => a.cat === k); if (g.length) L.push('| ' + CATS[k].title + ' | ' + g.length + ' | ' + g.map(a => a.id).join(', ') + ' |'); });
    L.push('', '## Промт', '', '```text', batchText(REM), '```', '');
    fs.writeFileSync(path.join(OUT, 'REMAINING.md'), L.join('\n'));
})();
console.log('В art-inbox: ' + HAVE.size + ' · готово: ' + ASSETS.filter(isDone).length + ' · осталось обязательных: ' + REM.length + ' · по желанию: ' + OPT.length + ' · переделать: ' + Object.keys(REDO).join(', '));
console.log('Общий промт на остаток: ' + batchText(REM).split(/\s+/).length + ' слов');
const stray = Array.from(HAVE).filter(id => !ids.has(id));
if (stray.length) console.log('Файлы в art-inbox без промта: ' + stray.join(', '));
console.log('Изображений: ' + ASSETS.length + ' · по волнам: ' + WAVES.map(w => w.n + ':' + ASSETS.filter(a => a.wave === w.n).length).join(' '));
console.log('По категориям: ' + Object.keys(CATS).map(k => k + ':' + ASSETS.filter(a => a.cat === k).length).join(' '));
console.log('Длина промта, слов: мин ' + Math.min.apply(null, words) + ', макс ' + Math.max.apply(null, words));
console.log('Сущностей игры к покрытию: ' + exp.length + ' · покрыто: ' + (exp.length - missing.length) + ' · без промта: ' + (missing.length ? missing.join(', ') : 'нет'));
if (extra.length) console.log('Ключи без пары в данных игры: ' + extra.join(', '));
if (problems.length) console.log('Проблемы: ' + problems.join('; '));
process.exit(missing.length || problems.length || extra.length ? 1 : 0);
