#!/usr/bin/env node
'use strict';
// NeuroDeck AI Oracle Proxy (Королевство 3.14 «Разум Твердыни»).
// Изолированный zero-dependency прокси к NVIDIA NIM API (nemotron-3.5-lightning-30b-a3b / bolt-e4b).
// Ключи NVIDIA и TELEGRAM_BOT_TOKEN живут ТОЛЬКО в /etc/neurodeck-ai/env (chmod 600) — никогда не попадают в браузер или репо.
// Авторизация: либо HMAC-SHA256 подпись Telegram.WebApp.initData (+ whitelist user_id), либо личный PIN (timing-safe).

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const VERSION = 1;
const MAX_BODY_BYTES = 24 * 1024;
const SYNC_MAX_BODY = 256 * 1024;
const SYNC_MAX_PAYLOAD_BYTES = 240 * 1024;
const SYNC_MAX_VAULTS = 64;
const SYNC_PAIR_TTL_MS = 10 * 60 * 1000;
const SYNC_PAIR_MAX_CODES = 64;
const SYNC_PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SYNC_TOKEN_RE = /^[a-f0-9]{64}$/;
const RATE_MAP_MAX = 2048;
const DEFAULT_TOTAL_TIMEOUT_MS = 22000;
const BEACON_MAX_BODY = 1024;
const BEACON_LINES_TTL_MS = 48 * 3600 * 1000;
const BEACON_RECORD_TTL_MS = 14 * 24 * 3600 * 1000;
const BEACON_MAX_USERS = 2000;
const BEACON_RATE_PER_HOUR = 6;
const DEFAULT_SMART_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const DEFAULT_FAST_MODEL = 'nvidia/nemotron-3.5-bolt-e4b';
const NVIDIA_HOST = 'integrate.api.nvidia.com';
const NVIDIA_PATH = '/v1/chat/completions';

const LEGAL_ORDERS = {
    1: ['e_volley', 'e_flank', 'e_charge', 'e_phalanx'],
    2: ['e_rally', 'e_crush', 'e_pinch', 'e_brace'],
    3: ['e_frenzy', 'e_iron']
};
const VALID_TIMES = ['утро', 'день', 'вечер', 'любое'];

function sha256Buf(s) {
    return crypto.createHash('sha256').update(String(s || ''), 'utf8').digest();
}

function timingSafeStrEq(a, b) {
    if (!a || !b) return false;
    return crypto.timingSafeEqual(sha256Buf(a), sha256Buf(b));
}

function verifyPin(pin, expectedPin) {
    if (!expectedPin || String(expectedPin).trim().length < 6) return false;
    if (!pin || typeof pin !== 'string') return false;
    return timingSafeStrEq(pin.trim(), String(expectedPin).trim());
}

// Официальная проверка Telegram WebApp initData (HMAC-SHA256 с ключом HMAC("WebAppData", botToken)).
function verifyTelegramInitData(initData, botToken, opts) {
    const o = opts || {};
    const maxAgeSec = o.maxAgeSec || 86400;
    const nowSec = o.nowSec || Math.floor(Date.now() / 1000);
    if (!initData || typeof initData !== 'string' || !botToken) return { ok: false, reason: 'missing' };
    let params;
    try { params = new URLSearchParams(initData); } catch (e) { return { ok: false, reason: 'parse' }; }
    const hash = params.get('hash');
    if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return { ok: false, reason: 'bad_hash' };
    const pairs = [];
    for (const [k, v] of params.entries()) {
        if (k === 'hash') continue;
        pairs.push([k, v]);
    }
    pairs.sort((a, b) => (a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0)));
    const dataCheck = pairs.map(([k, v]) => k + '=' + v).join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(String(botToken), 'utf8').digest();
    const expected = crypto.createHmac('sha256', secretKey).update(dataCheck, 'utf8').digest('hex');
    const match = crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(hash.toLowerCase(), 'hex'));
    if (!match) return { ok: false, reason: 'sig_mismatch' };
    const authDate = parseInt(params.get('auth_date') || '0', 10);
    if (!authDate || Math.abs(nowSec - authDate) > maxAgeSec) return { ok: false, reason: 'expired' };
    let user = null;
    try { user = JSON.parse(params.get('user') || 'null'); } catch (e) { user = null; }
    const userId = user && user.id != null ? String(user.id) : '';
    if (!userId) return { ok: false, reason: 'no_user' };
    return { ok: true, userId, username: (user && user.username) || '' };
}

function isOriginAllowed(origin, extraOrigins) {
    if (!origin) return false;
    const o = String(origin).trim();
    if (o === 'https://serwaksus.github.io') return true;
    if (o === 'https://tauri.localhost' || o === 'http://tauri.localhost' || o === 'tauri://localhost') return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return true;
    if (Array.isArray(extraOrigins) && extraOrigins.includes(o)) return true;
    return false;
}

function clipStr(v, maxLen) {
    if (typeof v !== 'string') return '';
    return v.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeBeaconLines(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length && out.length < 2; i++) {
        if (typeof raw[i] !== 'string') continue;
        const clean = raw[i].replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (clean) out.push(clean);
    }
    return out;
}

const BEACON_META_BOUNDS = {
    mp: [1, 99], wk: [0, 999], lairs: [0, 5], towns: [0, 4],
    g: [0, 999999], pow: [0, 999999], ap: [0, 24], apDay: [0, 24], dtw: [1, 7],
    streak: [0, 9999], doneToday: [0, 99], plannedToday: [0, 99], wkDeeds: [0, 999], chains: [0, 99]
};
function sanitizeBeaconMeta(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    let count = 0;
    for (const k of Object.keys(BEACON_META_BOUNDS)) {
        if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
        const n = Number(raw[k]);
        if (!Number.isFinite(n)) continue;
        const [lo, hi] = BEACON_META_BOUNDS[k];
        out[k] = Math.max(lo, Math.min(hi, Math.round(n)));
        count++;
    }
    return count > 0 ? out : null;
}

function isTrustedProxyAddr(rawAddr) {
    let addr = String(rawAddr || '').trim().toLowerCase();
    if (!addr) return false;
    if (addr.startsWith('::ffff:')) addr = addr.slice(7);
    if (addr === '127.0.0.1' || addr === '::1') return true;
    if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
    const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(addr);
    if (m172) {
        const oct = Number(m172[1]);
        if (oct >= 16 && oct <= 31) return true;
    }
    if (/^(fc|fd)[0-9a-f]{2}:/.test(addr) || /^fe[89ab][0-9a-f]:/.test(addr)) return true;
    return false;
}

function isLoopbackReq(req) {
    if (!req || req.headers['x-forwarded-for'] || req.headers['x-real-ip']) return false;
    const addr = String((req.socket && req.socket.remoteAddress) || '').trim();
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function extractJsonObject(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim();
    // Снимаем markdown-ограду ```json ... ```
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
    try {
        const parsed = JSON.parse(s);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (e) {}
    let pos = 0;
    let attempts = 0;
    while (pos < s.length && attempts++ < 32) {
        const start = s.indexOf('{', pos);
        if (start < 0) return null;
        let depth = 0, inStr = false, esc = false, matched = false;
        for (let i = start; i < s.length; i++) {
            const ch = s[i];
            if (esc) { esc = false; continue; }
            if (ch === '\\') { esc = true; continue; }
            if (ch === '"') { inStr = !inStr; continue; }
            if (inStr) continue;
            if (ch === '{') depth++;
            else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    matched = true;
                    try {
                        const obj = JSON.parse(s.slice(start, i + 1));
                        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
                    } catch (e2) {}
                    pos = i + 1;
                    break;
                }
            }
        }
        if (!matched) pos = start + 1;
    }
    return null;
}

// --- Промпты и строгая валидация 4 игровых ролей ---
function buildRolePrompt(role, payload) {
    const p = (payload && typeof payload === 'object') ? payload : {};
    const isEn = p.lang === 'en';
    const enHint = isEn ? ' IMPORTANT: Respond strictly in concise Dark Steel English while keeping the exact JSON keys and valid IDs.' : '';
    const snap = JSON.stringify(p).slice(0, 4500);

    if (role === 'advisor') {
        return {
            tier: 'smart',
            maxTokens: 320,
            temperature: 0.55,
            messages: [
                {
                    role: 'system',
                    content:
                        'Ты Верховный Военный Советник мрачной стратегии привычек NeuroDeck (стиль «Тёмная сталь»: кратко, точно, по-военному, на русском, без воды и эмодзи-спама). ' +
                        'Ты НИКОГДА не выдумываешь несуществующие механики или бесплатные ОД — все ходы только за реальные дела. ' +
                        'Если в снимке есть patterns (30-дневная статистика слабых дней недели и времени суток), обязательно опирайся на weakestDow/weakestSlot в habitAction. ' +
                        'Верни СТРОГО один JSON-объект без пояснений: ' +
                        '{"verdict":"диагноз дня до 16 слов","habitAction":"1 конкретный анти-срыв шаг на сегодня с точным названием реальной карточки из снимка, до 24 слов","mapMove":"1 конкретный тактический ход на карте/в штабе, до 22 слов","weekOrder":"личный боевой девиз недели до 12 слов","focusCardName":"точное название 1 самой важной карточки для 25-мин фокус-осады или пустая строка"}.' + enHint
                },
                { role: 'user', content: 'Срез кампании и привычек игрока: ' + snap }
            ]
        };
    }

    if (role === 'commander') {
        return {
            tier: 'smart',
            maxTokens: 260,
            temperature: 0.65,
            messages: [
                {
                    role: 'system',
                    content:
                        'Ты ИИ-Полководец Пороков (или Немезида) в тактической битве Total War игры NeuroDeck. Стиль: мрачный, умный, проницательный русский (без мата). ' +
                        'Проанализируй построение игрока, его слабые фланги, раны, историю срывов (Зеркало Порока) и прошлые сюжетные решения (storyFacts/sageFate, если есть). Выбери по ОДНОМУ легальному приказу на фазы 1, 2 и 3 СТРОГО из разрешённых ID:\n' +
                        '- Фаза 1: e_volley | e_flank | e_charge | e_phalanx\n' +
                        '- Фаза 2: e_rally | e_crush | e_pinch | e_brace\n' +
                        '- Фаза 3: e_frenzy | e_iron\n' +
                        'Верни СТРОГО JSON: {"taunt":"персональная реплика командира/Немезиды про реальную привычку или слабость игрока, до 18 слов","orders":{"1":"...","2":"...","3":"..."},"reason":"короткий разбор замысла врага для финала боя, до 18 слов"}.'
                },
                { role: 'user', content: 'Тактическая сводка боя: ' + snap }
            ]
        };
    }

    if (role === 'forge') {
        const card = (p.card && typeof p.card === 'object') ? p.card : {};
        const history = Array.isArray(p.history) ? p.history.slice(-8) : [];
        const mode = p.mode === 'evolve' ? 'evolve' : 'repair';
        const battleCtx = clipStr(p.battleCtx, 180);
        const sys = mode === 'evolve'
            ? ('Ты Мастер Кузни Эволюции в NeuroDeck (стиль «Тёмная сталь»: жёсткий, но справедливый наставник, русский язык). ' +
                'Карточка привычки игрока ТОЛЬКО ЧТО ПОВЫСИЛА РАНГ — он её стабильно закрывает. ' +
                'Помоги закалить и усложнить привычку на новом ранге (поднять качество, глубину или время +20..30%, но реалистично, без срыва). ' +
                'Если история пуста — кратко похвали прогресс и предложи 1 конкретный вопрос или сразу вариант эволюции. ' +
                'Как только направление ясно (или игрок просит предложить сразу) — ставь ready:true и заполни proposal. ' +
                'Верни СТРОГО JSON: {"reply":"ответ наставника до 40 слов","ready":true/false,"proposal":null или {"name":"короткое название до 36 символов","duration":число_минут_от_5_до_90,"timeOfDay":"утро"|"день"|"вечер"|"любое","cue":"после чего делать (до 40 симв., опционально)","triggerRule":"Правило нового уровня (до 20 слов)","why":"почему это закрепит новый ранг (до 20 слов)"}}.')
            : ('Ты Мастер Кузни Привычек в NeuroDeck (стиль «Тёмная сталь»: жёсткий, но справедливый наставник, русский язык). ' +
                'Игрок приносит карточку привычки, которая срывается' + (battleCtx ? (' (контекст поражения на карте: ' + battleCtx + ')') : '') + '. ' +
                'Если игрок ещё не объяснил причину срыва (история пуста) — задай 1 короткий диагностический вопрос (ready:false, proposal:null). ' +
                'Как только причина понятна (или игрок просит перековать) — предложи реалистичную перековку карточки (меньше трения, чёткий микро-шаг и триггер «Если X → то Y»), ставь ready:true и заполни proposal. ' +
                'Верни СТРОГО JSON: {"reply":"ответ наставника до 40 слов","ready":true/false,"proposal":null или {"name":"короткое название до 36 символов","duration":число_минут_от_3_до_60,"timeOfDay":"утро"|"день"|"вечер"|"любое","triggerRule":"Если ..., то ... (до 20 слов)","why":"почему это сломает срывы (до 20 слов)"}}.');
        const msgs = [
            { role: 'system', content: sys },
            { role: 'user', content: (mode === 'evolve' ? 'Карточка после ранг-апа: ' : 'Карточка и история срывов: ') + JSON.stringify({ card, mode, mirror: p.mirror || null, battleCtx: battleCtx || null }).slice(0, 1500) }
        ];
        for (const turn of history) {
            if (!turn || typeof turn.text !== 'string') continue;
            const r = turn.role === 'assistant' ? 'assistant' : 'user';
            msgs.push({ role: r, content: turn.text.slice(0, 450) });
        }
        return { tier: 'smart', maxTokens: 320, temperature: 0.6, messages: msgs };
    }

    if (role === 'spirit') {
        return {
            tier: 'fast',
            maxTokens: 110,
            temperature: 0.72,
            messages: [
                {
                    role: 'system',
                    content:
                        'Ты Дух Подземелья и Летописец NeuroDeck (стиль Dark Souls / «Тёмная сталь»: лаконичный, веский русский, без смайликов). ' +
                        'Дай ровно ОДНУ атмосферную фразу (8–18 слов) по конкретному событию игрока; если в снимке есть storyFacts/sageFate, можешь тонко перекликнуться с ними. ' +
                        'Верни СТРОГО JSON: {"line":"..."}.'
                },
                { role: 'user', content: 'Событие: ' + snap }
            ]
        };
    }

    if (role === 'dm') {
        return {
            tier: 'smart',
            maxTokens: 420,
            temperature: 0.7,
            messages: [
                {
                    role: 'system',
                    content:
                        'Ты Данжн Мастер и Хронист мрачной стратегии привычек NeuroDeck (стиль «Тёмная сталь» как Frostpunk / King of Dragon Pass: кратко, веско, живой русский без воды и эмодзи-спама). ' +
                        'Герои: 0=Воитель (прямолинейный, за удар первым), 1=Мудрец (тактик, за расчёт и обход), 2=Подвижник (хранитель обета и строя), 3=Посол (дипломат, за сделки без крови). ' +
                        'Учитывай heroTrust (−3..+3: при ≤ −1 герой спорит с уколом/скепсисом, при ≥ 2 поддерживает как верный соратник), biome, storyFacts и sageFate. ' +
                        'НИКОГДА не выдумывай новые механики, бесплатные ОД, золото или новые кнопки — опирайся только на факты снимка и legalChoiceIds. ' +
                        'Если в снимке указан captiveHero, этот герой сейчас в плену и НЕ участвует в споре. ' +
                        'Верни СТРОГО JSON: {"title":"заголовок сцены до 52 символов","narration":"3–4 сочные строчки от Мастера (до 340 символов), вплетая историю кампании, биом и реальные привычки игрока языком мира","voices":[{"h":0,"text":"острая реплика героя в споре до 130 символов"},{"h":3,"text":"возражение другого героя до 130 символов"}],"choiceNotes":{"<choiceId>":"короткая лор-подводка к ставке до 90 символов"},"memoryLine":"1 краткая запись в летопись до 110 символов"}.'
                },
                { role: 'user', content: 'Сцена и память кампании: ' + snap }
            ]
        };
    }

    if (role === 'dm_reply') {
        const speech = clipStr(p.speech, 140);
        return {
            tier: 'smart',
            maxTokens: 240,
            temperature: 0.72,
            messages: [
                {
                    role: 'system',
                    content:
                        'Ты Данжн Мастер NeuroDeck («Тёмная сталь»). Правитель только что бросил короткую реплику Совету героев (0=Воитель, 1=Мудрец, 2=Подвижник, 3=Посол). ' +
                        'Отыграй живую реакцию 2 героев прямо на слова игрока с учётом heroTrust и storyFacts (пленный captiveHero не говорит). НИКОГДА не начисляй ОД, золото или бонусы. ' +
                        'Оцени сдвиг доверия trustDelta (не более 2 героев, значения строго -1, 0 или 1) в зависимости от тона реплики. ' +
                        'Верни СТРОГО JSON: {"voices":[{"h":0,"text":"реакция героя до 120 символов"},{"h":3,"text":"ответ другого героя до 120 символов"}],"trustDelta":{"0":1,"3":-1},"memoryLine":"1 строка в летопись до 110 символов"}.'
                },
                { role: 'user', content: 'Реплика правителя: «' + speech + '». Контекст: ' + snap }
            ]
        };
    }

    return null;
}

function sanitizeRoleOutput(role, obj, rawText, payload) {
    if (role === 'advisor') {
        if (!obj) return null;
        const verdict = clipStr(obj.verdict, 180);
        const habitAction = clipStr(obj.habitAction, 240);
        const mapMove = clipStr(obj.mapMove, 220);
        if (!verdict && !habitAction && !mapMove) return null;
        return {
            verdict: verdict || (payload && payload.lang === 'en' ? 'The frontier demands a steady hand.' : 'Фронт требует твёрдой руки.'),
            habitAction: habitAction || (payload && payload.lang === 'en' ? 'Close one key habit today to keep shadows from rising.' : 'Закрой одну ключевую привычку сегодня, чтобы не дать тени вырасти.'),
            mapMove: mapMove || (payload && payload.lang === 'en' ? 'Reinforce the weakest border and guard reserves.' : 'Укрепи слабый рубеж и береги резервы.'),
            weekOrder: clipStr(obj.weekOrder, 120),
            focusCardName: clipStr(obj.focusCardName, 60)
        };
    }
    if (role === 'commander') {
        if (!obj) return null;
        const rawOrd = (obj.orders && typeof obj.orders === 'object') ? obj.orders : {};
        const orders = {};
        [1, 2, 3].forEach((ph) => {
            const pick = String(rawOrd[ph] || rawOrd[String(ph)] || '').trim();
            if (LEGAL_ORDERS[ph].includes(pick)) orders[ph] = pick;
        });
        const taunt = clipStr(obj.taunt, 180);
        const reason = clipStr(obj.reason, 200);
        if (!taunt && !Object.keys(orders).length) return null;
        return { taunt, orders, reason };
    }
    if (role === 'forge') {
        if (!obj) {
            const fallback = clipStr(rawText, 240);
            return fallback ? { reply: fallback, ready: false, proposal: null } : null;
        }
        const reply = clipStr(obj.reply, 320);
        let proposal = null;
        if (obj.proposal && typeof obj.proposal === 'object') {
            const name = clipStr(obj.proposal.name, 40);
            const dur = Math.max(3, Math.min(90, Math.round(Number(obj.proposal.duration) || 10)));
            const tod = VALID_TIMES.includes(obj.proposal.timeOfDay) ? obj.proposal.timeOfDay : 'утро';
            if (name && /[a-zA-Zа-яА-ЯёЁ0-9]/.test(name)) {
                proposal = {
                    name,
                    duration: dur,
                    timeOfDay: tod,
                    triggerRule: clipStr(obj.proposal.triggerRule, 180),
                    why: clipStr(obj.proposal.why, 180)
                };
                const cue = clipStr(String(obj.proposal.cue || '').replace(/[<>]/g, ''), 40);
                if (cue) proposal.cue = cue;
            }
        }
        return { reply: reply || 'Назови главный момент, в который эта привычка ломается.', ready: Boolean(obj.ready && proposal), proposal };
    }
    if (role === 'spirit') {
        let line = obj ? clipStr(obj.line, 180) : clipStr(rawText, 180);
        line = line.replace(/^[«"'`]+|[»"'`]+$/g, '').trim();
        if (!line) return null;
        return { line };
    }
    if (role === 'dm') {
        if (!obj) return null;
        const p = (payload && typeof payload === 'object') ? payload : {};
        const title = clipStr(obj.title, 80);
        const narration = clipStr(obj.narration, 460);
        if (!narration) return null;
        const capH = (typeof p.captiveHero === 'number') ? p.captiveHero : -1;
        const seenH = new Set();
        const voices = [];
        if (Array.isArray(obj.voices)) {
            for (const v of obj.voices) {
                if (!v || typeof v !== 'object') continue;
                const h = Number(v.h);
                if (!Number.isInteger(h) || h < 0 || h > 3 || h === capH || seenH.has(h)) continue;
                const text = clipStr(v.text, 180).replace(/^[«"'`]+|[»"'`]+$/g, '').trim();
                if (!text) continue;
                seenH.add(h);
                voices.push({ h, text });
                if (voices.length >= 3) break;
            }
        }
        const allowedChoices = Array.isArray(p.legalChoiceIds) ? new Set(p.legalChoiceIds.map(String)) : null;
        const choiceNotes = {};
        if (obj.choiceNotes && typeof obj.choiceNotes === 'object' && !Array.isArray(obj.choiceNotes)) {
            for (const [cid, note] of Object.entries(obj.choiceNotes)) {
                const k = String(cid).trim();
                if (!/^[a-z0-9_-]{1,32}$/i.test(k)) continue;
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                if (allowedChoices && !allowedChoices.has(k)) continue;
                const val = clipStr(note, 120);
                if (val) choiceNotes[k] = val;
            }
        }
        return {
            title: title || 'Слово Мастера',
            narration,
            voices,
            choiceNotes,
            memoryLine: clipStr(obj.memoryLine, 140)
        };
    }
    if (role === 'dm_reply') {
        if (!obj) return null;
        const p = (payload && typeof payload === 'object') ? payload : {};
        const capH = (typeof p.captiveHero === 'number') ? p.captiveHero : -1;
        const seenH = new Set();
        const voices = [];
        if (Array.isArray(obj.voices)) {
            for (const v of obj.voices) {
                if (!v || typeof v !== 'object') continue;
                const h = Number(v.h);
                if (!Number.isInteger(h) || h < 0 || h > 3 || h === capH || seenH.has(h)) continue;
                const text = clipStr(v.text, 160).replace(/^[«"'`]+|[»"'`]+$/g, '').trim();
                if (!text) continue;
                seenH.add(h);
                voices.push({ h, text });
                if (voices.length >= 2) break;
            }
        }
        const memoryLine = clipStr(obj.memoryLine, 140);
        const trustDelta = {};
        if (obj.trustDelta && typeof obj.trustDelta === 'object') {
            let tdCnt = 0;
            for (const k of ['0', '1', '2', '3']) {
                const h = Number(k);
                if (h === capH || tdCnt >= 2) continue;
                const d = Math.max(-1, Math.min(1, Math.round(Number(obj.trustDelta[k]) || 0)));
                if (d !== 0) { trustDelta[k] = d; tdCnt++; }
            }
        }
        if (!voices.length && !memoryLine) return null;
        return Object.keys(trustDelta).length ? { voices, trustDelta, memoryLine } : { voices, memoryLine };
    }
    return null;
}

// --- RFC 1928 SOCKS5 CONNECT (socks5h, multi-chunk safe) + HTTPS POST к NVIDIA NIM ---
function socks5Connect(socksUrl, targetHost, targetPort, timeoutMs) {
    return new Promise((resolve, reject) => {
        const u = new URL(socksUrl);
        const hb = Buffer.from(String(targetHost || ''), 'ascii');
        const portNum = Number(targetPort);
        if (!hb.length || hb.length > 255) return reject(new Error('socks_bad_host'));
        if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return reject(new Error('socks_bad_port'));
        const sock = net.connect({ host: (u.hostname || '127.0.0.1').replace(/^\[|\]$/g, ''), port: parseInt(u.port, 10) || 1080 });
        let settled = false;
        let stage = 0;
        let buf = Buffer.alloc(0);
        const cleanup = () => {
            clearTimeout(timer);
            sock.removeListener('data', onData);
            sock.removeListener('error', fail);
            sock.removeListener('close', onClose);
        };
        const fail = (e) => {
            if (settled) return;
            settled = true;
            cleanup();
            sock.destroy();
            reject(e);
        };
        const onClose = () => fail(new Error('socks_closed'));
        const timer = setTimeout(() => fail(new Error('socks_timeout')), timeoutMs || 15000);
        sock.once('error', fail);
        sock.once('close', onClose);
        sock.once('connect', () => sock.write(Buffer.from([0x05, 0x01, 0x00])));
        function onData(chunk) {
            if (settled) return;
            buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
            if (buf.length > 4096) return fail(new Error('socks_reply_overflow'));
            if (stage === 0) {
                if (buf.length < 2) return;
                if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(new Error('socks_handshake_fail'));
                buf = buf.subarray(2);
                stage = 1;
                const req = Buffer.concat([
                    Buffer.from([0x05, 0x01, 0x00, 0x03, hb.length]),
                    hb,
                    Buffer.from([(targetPort >> 8) & 0xff, targetPort & 0xff])
                ]);
                sock.write(req);
                if (!buf.length) return;
            }
            if (stage === 1) {
                if (buf.length < 4) return;
                if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(new Error('socks_connect_fail'));
                const atyp = buf[3];
                let need = 0;
                if (atyp === 0x01) need = 10;
                else if (atyp === 0x03) {
                    if (buf.length < 5) return;
                    need = 4 + 1 + buf[4] + 2;
                } else if (atyp === 0x04) need = 22;
                else return fail(new Error('socks_bad_atyp'));
                if (buf.length < need) return;
                settled = true;
                cleanup();
                const leftover = buf.subarray(need);
                sock.pause();
                if (leftover.length) sock.unshift(leftover);
                resolve(sock);
            }
        }
        sock.on('data', onData);
    });
}

function httpsPostJson(hostname, reqPath, headers, bodyObj, opts) {
    const o = opts || {};
    const timeoutMs = o.timeoutMs || 16000;
    const bodyBuf = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    const allHeaders = Object.assign({
        'Host': hostname,
        'Content-Type': 'application/json',
        'Content-Length': String(bodyBuf.length),
        'Accept': 'application/json',
        'Connection': 'close'
    }, headers || {});

    const sendWithAgent = (socket) => new Promise((resolve, reject) => {
        let settled = false;
        let tlsSock = null;
        let req = null;
        let hardTimer = null;
        const cleanup = () => {
            if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
            try { if (tlsSock && !tlsSock.destroyed) tlsSock.destroy(); } catch (_) {}
            try { if (socket && !socket.destroyed) socket.destroy(); } catch (_) {}
        };
        const done = (err, val) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (err) reject(err);
            else resolve(val);
        };
        hardTimer = setTimeout(() => {
            try { if (req && !req.destroyed) req.destroy(new Error('upstream_timeout')); } catch (_) {}
            done(new Error('upstream_timeout'));
        }, timeoutMs + 2000);
        if (typeof o.onAbortRegister === 'function') {
            o.onAbortRegister(() => {
                try { if (req && !req.destroyed) req.destroy(new Error('client_aborted')); } catch (_) {}
                done(new Error('client_aborted'));
            });
        }
        const reqOpts = {
            hostname,
            port: 443,
            path: reqPath,
            method: 'POST',
            headers: allHeaders,
            timeout: timeoutMs
        };
        if (socket) {
            reqOpts.createConnection = () => {
                tlsSock = tls.connect({ socket, servername: hostname });
                return tlsSock;
            };
        }
        try {
            req = https.request(reqOpts, (res) => {
                const chunks = [];
                let total = 0;
                let ended = false;
                res.on('data', (c) => {
                    total += c.length;
                    if (total > 512 * 1024) {
                        req.destroy(new Error('upstream_too_large'));
                        return done(new Error('upstream_too_large'));
                    }
                    chunks.push(c);
                });
                res.on('error', (err) => done(err));
                res.on('aborted', () => done(new Error('upstream_aborted')));
                res.on('close', () => {
                    if (!ended) done(new Error('upstream_closed'));
                });
                res.on('end', () => {
                    ended = true;
                    const text = Buffer.concat(chunks).toString('utf8');
                    done(null, { status: res.statusCode || 0, body: text });
                });
            });
        } catch (err) {
            return done(err);
        }
        req.on('timeout', () => { req.destroy(new Error('upstream_timeout')); });
        req.on('error', (err) => done(err));
        req.write(bodyBuf);
        req.end();
    });

    if (o.socksProxy) {
        return socks5Connect(o.socksProxy, hostname, 443, Math.min(timeoutMs, 8000))
            .then((sock) => sendWithAgent(sock));
    }
    return sendWithAgent(null);
}

async function callNvidia(cfg, spec, callOpts) {
    const opts = callOpts || {};
    const keys = [cfg.nvidiaKey, cfg.nvidiaKey2].filter(Boolean);
    if (!keys.length) throw new Error('no_nvidia_key');
    const primaryModel = spec.tier === 'fast' ? cfg.fastModel : cfg.smartModel;
    const fallbackModel = spec.tier === 'fast' ? cfg.smartModel : cfg.fastModel;
    const models = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];
    const totalBudgetMs = Math.max(cfg.upstreamTimeoutMs || 16000, cfg.totalTimeoutMs || DEFAULT_TOTAL_TIMEOUT_MS);
    const deadlineMs = Date.now() + totalBudgetMs;

    let lastErr = null;
    for (const model of models) {
        for (const key of keys) {
            if (opts.isAborted && opts.isAborted()) {
                throw new Error('client_aborted');
            }
            const remMs = deadlineMs - Date.now();
            if (remMs < 1500) {
                throw lastErr || new Error('upstream_deadline');
            }
            const payload = {
                model,
                messages: spec.messages,
                max_tokens: spec.maxTokens,
                temperature: spec.temperature
            };
            if (model.includes('lightning')) {
                payload.chat_template_kwargs = { enable_thinking: false };
            }
            try {
                const res = await httpsPostJson(
                    NVIDIA_HOST,
                    NVIDIA_PATH,
                    { Authorization: 'Bearer ' + key },
                    payload,
                    {
                        socksProxy: cfg.socksProxy,
                        timeoutMs: Math.min(cfg.upstreamTimeoutMs || 16000, remMs),
                        onAbortRegister: opts.onAbortRegister
                    }
                );
                if (res.status >= 200 && res.status < 300) {
                    const data = JSON.parse(res.body);
                    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
                    const content = (msg && typeof msg.content === 'string') ? msg.content.trim() : '';
                    if (content) return { model, content };
                    lastErr = new Error('empty_content');
                } else {
                    lastErr = new Error('upstream_http_' + res.status);
                    if (res.status === 400 || res.status === 404) break; // модель не приняла запрос — пробуем следующую модель
                }
            } catch (e) {
                lastErr = e;
                const msg = String((e && e.message) || '');
                if (msg === 'client_aborted' || msg.startsWith('socks_') || (e && e.code === 'ECONNREFUSED')) {
                    throw e;
                }
            }
        }
    }
    throw lastErr || new Error('upstream_failed');
}

function setBoundedMap(map, key, val) {
    if (map.has(key)) map.delete(key);
    else while (map.size >= RATE_MAP_MAX) {
        const oldest = map.keys().next().value;
        if (oldest === undefined) break;
        map.delete(oldest);
    }
    map.set(key, val);
}

function createRateLimiter(perMin, perDay, perIpMin, perIpDay) {
    let minBucket = { ts: 0, count: 0 };
    let dayBucket = { day: '', count: 0 };
    const ipMin = new Map();
    const ipDay = new Map();
    return {
        take(ip, nowMs) {
            const now = nowMs || Date.now();
            const minKey = Math.floor(now / 60000);
            const dayKey = new Date(now).toISOString().slice(0, 10);
            if (minBucket.ts !== minKey) { minBucket = { ts: minKey, count: 0 }; ipMin.clear(); }
            if (dayBucket.day !== dayKey) { dayBucket = { day: dayKey, count: 0 }; ipDay.clear(); }
            if (minBucket.count >= perMin) return { ok: false, reason: 'rate_min', remainingDay: Math.max(0, perDay - dayBucket.count) };
            if (dayBucket.count >= perDay) return { ok: false, reason: 'rate_day', remainingDay: 0 };
            if (ip) {
                const im = ipMin.get(ip) || 0;
                const id = ipDay.get(ip) || 0;
                if (perIpMin && im >= perIpMin) return { ok: false, reason: 'rate_ip_min', remainingDay: Math.max(0, perDay - dayBucket.count) };
                if (perIpDay && id >= perIpDay) return { ok: false, reason: 'rate_ip_day', remainingDay: Math.max(0, perDay - dayBucket.count) };
                setBoundedMap(ipMin, ip, im + 1);
                setBoundedMap(ipDay, ip, id + 1);
            }
            minBucket.count++;
            dayBucket.count++;
            return { ok: true, remainingDay: Math.max(0, perDay - dayBucket.count) };
        },
        remainingDay(nowMs) {
            const dayKey = new Date(nowMs || Date.now()).toISOString().slice(0, 10);
            if (dayBucket.day !== dayKey) return perDay;
            return Math.max(0, perDay - dayBucket.count);
        }
    };
}

function createHandler(userCfg) {
    const cfg = Object.assign({
        nvidiaKey: process.env.NVIDIA_API_KEY || '',
        nvidiaKey2: process.env.NVIDIA2_API_KEY || '',
        botToken: process.env.TELEGRAM_BOT_TOKEN || '',
        pin: process.env.ND_AI_PIN || '',
        nativeOpen: process.env.ND_AI_NATIVE_OPEN === '1',
        allowedTgIds: (process.env.ND_AI_ALLOWED_TG_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
        allowedOrigins: (process.env.ND_AI_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
        socksProxy: process.env.ND_AI_SOCKS_PROXY || '',
        smartModel: process.env.ND_AI_SMART_MODEL || DEFAULT_SMART_MODEL,
        fastModel: process.env.ND_AI_FAST_MODEL || DEFAULT_FAST_MODEL,
        ratePerMin: parseInt(process.env.ND_AI_RATE_PER_MIN || '15', 10) || 15,
        ratePerDay: parseInt(process.env.ND_AI_RATE_PER_DAY || '150', 10) || 150,
        rateIpMin: parseInt(process.env.ND_AI_RATE_IP_MIN || '10', 10) || 10,
        rateIpDay: parseInt(process.env.ND_AI_RATE_IP_DAY || '60', 10) || 60,
        upstreamTimeoutMs: parseInt(process.env.ND_AI_TIMEOUT_MS || '16000', 10) || 16000,
        totalTimeoutMs: parseInt(process.env.ND_AI_TOTAL_TIMEOUT_MS || String(DEFAULT_TOTAL_TIMEOUT_MS), 10) || DEFAULT_TOTAL_TIMEOUT_MS,
        beaconFile: process.env.ND_AI_BEACON_FILE || '',
        beaconSecret: process.env.ND_AI_BEACON_SECRET || '',
        requireBeaconSecret: process.env.ND_AI_REQUIRE_BEACON_SECRET === '1',
        beaconMaxUsers: parseInt(process.env.ND_AI_BEACON_MAX_USERS || String(BEACON_MAX_USERS), 10) || BEACON_MAX_USERS,
        syncDir: process.env.ND_SYNC_DIR || '',
        syncMaxBytes: parseInt(process.env.ND_SYNC_MAX_BYTES || String(SYNC_MAX_BODY), 10) || SYNC_MAX_BODY,
        syncMaxPayloadBytes: parseInt(process.env.ND_SYNC_MAX_PAYLOAD_BYTES || '0', 10) || 0,
        nowFn: null,
        llmCall: null // тест-хук для подмены вызова NVIDIA в юнит-тестах
    }, userCfg || {});

    const effectiveSyncPayloadLimit = cfg.syncMaxPayloadBytes > 0
        ? cfg.syncMaxPayloadBytes
        : (cfg.syncMaxBytes > SYNC_MAX_BODY ? Math.max(SYNC_MAX_PAYLOAD_BYTES, cfg.syncMaxBytes - 32 * 1024) : SYNC_MAX_PAYLOAD_BYTES);

    const limiter = createRateLimiter(cfg.ratePerMin, cfg.ratePerDay, cfg.rateIpMin, cfg.rateIpDay);
    const beaconStore = new Map();
    const beaconRate = new Map();
    const syncMemStore = new Map();
    const syncIssuedTokens = new Set();
    const syncPairCodes = new Map();
    const syncPairRate = new Map();
    const syncClaimRate = new Map();
    const syncVaultRate = new Map();
    const authFailRate = new Map();
    const pingRate = new Map();
    let warnedNoBeaconSecret = false;
    const nowMs = () => (typeof cfg.nowFn === 'function' ? cfg.nowFn() : Date.now());
    function syncTokenHash(tok) {
        return crypto.createHash('sha256').update(String(tok)).digest('hex');
    }
    function syncFilePath(hash) {
        return cfg.syncDir ? path.join(cfg.syncDir, hash + '.json') : '';
    }
    function rememberSyncToken(hash) {
        if (!hash) return;
        if (syncIssuedTokens.has(hash)) syncIssuedTokens.delete(hash);
        syncIssuedTokens.add(hash);
        while (syncIssuedTokens.size > SYNC_MAX_VAULTS * 4) {
            const oldest = syncIssuedTokens.values().next().value;
            if (oldest === undefined) break;
            syncIssuedTokens.delete(oldest);
        }
    }
    function isKnownSyncToken(tok) {
        if (!SYNC_TOKEN_RE.test(tok)) return false;
        const h = syncTokenHash(tok);
        if (syncIssuedTokens.has(h) || syncMemStore.has(h)) return true;
        const fp = syncFilePath(h);
        if (fp && fs.existsSync(fp)) {
            rememberSyncToken(h);
            return true;
        }
        return false;
    }
    function evictSyncMem() {
        while (syncMemStore.size > SYNC_MAX_VAULTS) {
            const oldest = syncMemStore.keys().next().value;
            if (oldest === undefined) break;
            syncMemStore.delete(oldest);
        }
    }
    function countSyncDiskVaults() {
        if (!cfg.syncDir) return 0;
        try {
            return fs.readdirSync(cfg.syncDir).filter((f) => /^[a-f0-9]{64}\.json$/.test(f)).length;
        } catch (e) { return 0; }
    }
    function readSyncVault(tok) {
        const h = syncTokenHash(tok);
        if (syncMemStore.has(h)) {
            const hit = syncMemStore.get(h);
            syncMemStore.delete(h);
            syncMemStore.set(h, hit);
            return hit;
        }
        const fp = syncFilePath(h);
        if (!fp) return null;
        try {
            const raw = fs.readFileSync(fp, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && typeof parsed.meta === 'string' && Array.isArray(parsed.chunks)) {
                rememberSyncToken(h);
                syncMemStore.set(h, parsed);
                evictSyncMem();
                return parsed;
            }
        } catch (e) {}
        return null;
    }
    function writeSyncVault(tok, rec) {
        const h = syncTokenHash(tok);
        const fp = syncFilePath(h);
        const isExisting = syncMemStore.has(h) || (fp && fs.existsSync(fp));
        if (!isExisting && Math.max(syncMemStore.size, countSyncDiskVaults()) >= SYNC_MAX_VAULTS) {
            const err = new Error('sync_vault_limit');
            err.status = 507;
            throw err;
        }
        if (fp) {
            fs.mkdirSync(cfg.syncDir, { recursive: true, mode: 0o700 });
            const tmp = fp + '.tmp.' + process.pid + '.' + crypto.randomBytes(4).toString('hex');
            try {
                fs.writeFileSync(tmp, JSON.stringify(rec), { encoding: 'utf8', mode: 0o600 });
                fs.renameSync(tmp, fp);
            } catch (e) {
                try { fs.unlinkSync(tmp); } catch (_) {}
                throw e;
            }
        }
        rememberSyncToken(h);
        if (syncMemStore.has(h)) syncMemStore.delete(h);
        syncMemStore.set(h, rec);
        evictSyncMem();
    }
    function deleteSyncVault(tok) {
        const h = syncTokenHash(tok);
        syncMemStore.delete(h);
        const fp = syncFilePath(h);
        if (!fp) return;
        try { fs.unlinkSync(fp); } catch (e) {}
    }
    function takeWindowRate(map, key, limit, windowMs, now) {
        if (!key) return true;
        const win = Math.floor(now / windowMs);
        if (map.size > 512 && map._lastPruneWin !== win) {
            map._lastPruneWin = win;
            for (const [k, v] of map.entries()) {
                if (!v || v.w !== win) map.delete(k);
            }
        }
        const cur = map.get(key);
        if (!cur || cur.w !== win) {
            setBoundedMap(map, key, { w: win, n: 1 });
            return true;
        }
        if (cur.n >= limit) return false;
        cur.n++;
        return true;
    }
    function genPairCode() {
        const bytes = crypto.randomBytes(6);
        let out = '';
        for (let i = 0; i < 6; i++) out += SYNC_PAIR_ALPHABET[bytes[i] % SYNC_PAIR_ALPHABET.length];
        return out;
    }
    function prunePairCodes(now) {
        for (const [k, v] of syncPairCodes.entries()) {
            if (!v || now > v.exp) syncPairCodes.delete(k);
        }
        while (syncPairCodes.size >= SYNC_PAIR_MAX_CODES) {
            const first = syncPairCodes.keys().next().value;
            if (first === undefined) break;
            syncPairCodes.delete(first);
        }
    }
    if (cfg.beaconFile) {
        try {
            const loaded = JSON.parse(fs.readFileSync(cfg.beaconFile, 'utf8'));
            if (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) {
                Object.keys(loaded).forEach((k) => {
                    const r = loaded[k];
                    if (/^\d{1,20}$/.test(k) && r && typeof r === 'object' && Number.isFinite(r.at)) {
                        const meta = sanitizeBeaconMeta(r.meta);
                        const rec = { lines: sanitizeBeaconLines(r.lines), day: typeof r.day === 'string' ? r.day : '', at: r.at };
                        if (meta) rec.meta = meta;
                        beaconStore.set(k, rec);
                    }
                });
            }
        } catch (e) {}
    }
    function pruneBeacons(now) {
        for (const [k, rec] of beaconStore.entries()) {
            if (!rec || (now - rec.at) > BEACON_RECORD_TTL_MS) beaconStore.delete(k);
        }
        while (beaconStore.size > cfg.beaconMaxUsers) {
            const firstKey = beaconStore.keys().next().value;
            if (firstKey === undefined) break;
            beaconStore.delete(firstKey);
        }
    }
    function persistBeacons() {
        if (!cfg.beaconFile) return;
        let tmp = '';
        try {
            fs.mkdirSync(path.dirname(cfg.beaconFile), { recursive: true, mode: 0o700 });
            const obj = {};
            for (const [k, rec] of beaconStore.entries()) obj[k] = rec;
            tmp = cfg.beaconFile + '.tmp.' + process.pid + '.' + crypto.randomBytes(4).toString('hex');
            fs.writeFileSync(tmp, JSON.stringify(obj), { encoding: 'utf8', mode: 0o600 });
            fs.renameSync(tmp, cfg.beaconFile);
        } catch (e) {
            if (tmp) { try { fs.unlinkSync(tmp); } catch (_) {} }
        }
    }
    function takeBeaconRate(userId, now) {
        const hourKey = Math.floor(now / 3600000);
        if (beaconRate.size > 512 && beaconRate._lastPruneHour !== hourKey) {
            beaconRate._lastPruneHour = hourKey;
            for (const [k, v] of beaconRate.entries()) {
                if (!v || v.h !== hourKey) beaconRate.delete(k);
            }
        }
        const prev = beaconRate.get(userId);
        if (!prev || prev.h !== hourKey) {
            setBoundedMap(beaconRate, userId, { h: hourKey, n: 1 });
            return true;
        }
        if (prev.n >= BEACON_RATE_PER_HOUR) return false;
        prev.n++;
        return true;
    }

    function clientIp(req) {
        const remote = String((req && req.socket && req.socket.remoteAddress) || '').trim();
        if (isTrustedProxyAddr(remote)) {
            const xri = req.headers['x-real-ip'];
            if (xri && typeof xri === 'string') return xri.trim().slice(0, 64);
            const xff = req.headers['x-forwarded-for'];
            if (xff && typeof xff === 'string') return xff.split(',')[0].trim().slice(0, 64);
        }
        return remote.slice(0, 64);
    }

    function setCors(req, res) {
        const origin = req.headers.origin;
        if (origin && isOriginAllowed(origin, cfg.allowedOrigins)) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Vary', 'Origin');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-ND-AI-Pin, X-TG-Init-Data, X-ND-Sync-Token');
            res.setHeader('Access-Control-Max-Age', '86400');
        }
    }

    function sendJson(res, status, obj, closeConn, req) {
        if (res.writableEnded) return;
        const body = JSON.stringify(obj);
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (closeConn) {
            res.setHeader('Connection', 'close');
            if (req && req.socket && typeof req.socket.destroy === 'function' && typeof res.once === 'function') {
                res.once('finish', () => { try { req.socket.destroy(); } catch (_) {} });
            }
        }
        res.end(body);
    }

    function authenticate(req) {
        const origin = String(req.headers.origin || '').trim();
        const tgInit = req.headers['x-tg-init-data'];
        const pin = req.headers['x-nd-ai-pin'];
        const pinOk = verifyPin(String(pin || ''), cfg.pin);
        const hasTgWhitelist = cfg.allowedTgIds.length > 0;
        let tgCheck = null;
        if (tgInit && cfg.botToken) {
            tgCheck = verifyTelegramInitData(String(tgInit), cfg.botToken, { nowSec: Math.floor(nowMs() / 1000) });
            if (tgCheck.ok) {
                if (hasTgWhitelist && cfg.allowedTgIds.includes(tgCheck.userId)) {
                    return { ok: true, method: 'telegram', tgUserId: tgCheck.userId };
                }
                if (!hasTgWhitelist && cfg.nativeOpen && origin === 'https://serwaksus.github.io') {
                    return { ok: true, method: 'telegram-native', tgUserId: tgCheck.userId };
                }
                if (pinOk) {
                    return { ok: true, method: 'tg+pin', tgUserId: tgCheck.userId };
                }
            }
            // Поддельная/просроченная подпись Telegram (или чужой user_id при allowedTgIds / nativeOpen=0) без валидного PIN отклоняется
            if (!pinOk) return { ok: false };
        }
        if (pinOk) {
            return { ok: true, method: 'pin', tgUserId: (tgCheck && tgCheck.ok) ? tgCheck.userId : null };
        }
        if (!hasTgWhitelist && cfg.nativeOpen && (origin === 'https://serwaksus.github.io' || origin === 'https://tauri.localhost')) {
            return { ok: true, method: 'native', tgUserId: null };
        }
        return { ok: false };
    }

    function readBody(req, maxBytes) {
        const limit = maxBytes || MAX_BODY_BYTES;
        return new Promise((resolve, reject) => {
            let settled = false;
            const done = (err, val) => {
                if (settled) return;
                settled = true;
                if (err) reject(err); else resolve(val);
            };
            const cl = parseInt(req.headers['content-length'] || '0', 10);
            if (cl > limit) {
                req.resume();
                return done(Object.assign(new Error('too_large'), { status: 413 }));
            }
            const chunks = [];
            let size = 0;
            let ended = false;
            req.on('data', (c) => {
                if (settled) return;
                size += c.length;
                if (size > limit) {
                    req.resume();
                    return done(Object.assign(new Error('too_large'), { status: 413 }));
                }
                chunks.push(c);
            });
            req.on('end', () => {
                ended = true;
                done(null, Buffer.concat(chunks).toString('utf8'));
            });
            req.on('aborted', () => done(new Error('aborted')));
            req.on('close', () => {
                if (!ended) done(new Error('aborted'));
            });
            req.on('error', (err) => done(err));
        });
    }

    // --- Wave AAA-13: Live Cooperative Shared Front (strictly opt-in, zero PvP/chat/PII) ---
    const socialFrontReadRate = new Map();
    const socialFrontWriteRate = new Map();
    const SOCIAL_THEMES = [
        { ru: 'Рубеж Пепельных Врат', en: 'Ashen Gate Frontier', metric: 'deeds', target: 1200 },
        { ru: 'Осада Чёрной Цитадели', en: 'Siege of the Black Citadel', metric: 'deeds', target: 1400 },
        { ru: 'Дозор Северных Костров', en: 'Watch of the Northern Beacons', metric: 'deeds', target: 1200 },
        { ru: 'Переправа Железной Реки', en: 'Crossing of the Iron River', metric: 'deeds', target: 1500 },
        { ru: 'Щит Четырёх Сфер', en: 'Shield of the Four Spheres', metric: 'deeds', target: 1300 },
        { ru: 'Марш Рассветного Полка', en: 'March of the Dawn Regiment', metric: 'deeds', target: 1400 },
        { ru: 'Очищение Туманных Топей', en: 'Purge of the Mist Marshes', metric: 'deeds', target: 1250 },
        { ru: 'Клятва Железной Короны', en: 'Vow of the Iron Crown', metric: 'deeds', target: 1600 }
    ];
    function socialFnv1a4(str) {
        let h = 2166136261 >>> 0;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return (h & 0xffff).toString(16).padStart(4, '0');
    }
    function socialIsoWeekInfo(ts) {
        const d = new Date(ts);
        const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        const dayNum = utc.getUTCDay() || 7;
        utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
        const week = utc.getUTCFullYear() + '-W' + String(weekNo).padStart(2, '0');
        // End of ISO week (Sunday 23:59:59Z)
        const sun = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (7 - dayNum), 23, 59, 59));
        return { week, weekNo, expires: sun.toISOString(), dayKey: new Date(ts).toISOString().slice(0, 10) };
    }
    function computeSocialChecksum(doc) {
        const g = doc.goal || {};
        const tiers = (doc.tiers || []).map((t) => `${t.id}:${Number(t.at)}:${Number(t.rewardG)}`);
        const chron = (doc.chronicle || []).map((c) => String(c.id));
        const canon = [Number(doc.schema || 0), String(doc.week || ''), String(doc.expires || ''), String(doc.titleRu || ''), String(doc.titleEn || ''), String(g.metric || ''), Number(g.target || 0), Number(g.current || 0), Number(g.participants || 0), tiers, chron];
        return socialFnv1a4('NDF1|' + JSON.stringify(canon));
    }
    const socialFrontPath = cfg.socialFrontFile || (cfg.syncDir ? path.join(path.dirname(cfg.syncDir), 'social-front.json') : '');
    let socialFrontMem = null;
    function freshSocialState(now) {
        const info = socialIsoWeekInfo(now);
        const theme = SOCIAL_THEMES[(info.weekNo - 1) % SOCIAL_THEMES.length];
        const t1 = Math.round(theme.target * 0.25);
        const t2 = Math.round(theme.target * 0.6);
        const t3 = theme.target;
        return {
            week: info.week,
            expires: info.expires,
            titleRu: theme.ru,
            titleEn: theme.en,
            metric: theme.metric,
            target: theme.target,
            current: 0,
            participantsMap: {},
            dailyCaps: {},
            tiers: [
                { id: 't1', at: t1, rewardG: 15, labelRu: 'Авангард рубежа', labelEn: 'Frontier Vanguard' },
                { id: 't2', at: t2, rewardG: 25, labelRu: 'Слом линии теней', labelEn: 'Shadow Line Broken' },
                { id: 't3', at: t3, rewardG: 40, labelRu: 'Общая победа недели', labelEn: 'Weekly Shared Victory' }
            ]
        };
    }
    function loadSocialState(now) {
        const info = socialIsoWeekInfo(now);
        if (!socialFrontMem && socialFrontPath) {
            try {
                const raw = fs.readFileSync(socialFrontPath, 'utf8');
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && parsed.week === info.week) socialFrontMem = parsed;
            } catch (_) {}
        }
        if (!socialFrontMem || socialFrontMem.week !== info.week) {
            socialFrontMem = freshSocialState(now);
        }
        return socialFrontMem;
    }
    function persistSocialState(st) {
        if (!socialFrontPath) return;
        try {
            const dir = path.dirname(socialFrontPath);
            fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
            const tmp = socialFrontPath + '.tmp.' + process.pid + '.' + crypto.randomBytes(4).toString('hex');
            fs.writeFileSync(tmp, JSON.stringify(st), { encoding: 'utf8', mode: 0o600 });
            fs.renameSync(tmp, socialFrontPath);
        } catch (_) {}
    }
    function buildPublicSocialArtifact(st) {
        const partCount = Object.keys(st.participantsMap || {}).length;
        const pct = st.target > 0 ? Math.min(100, Math.round((st.current * 100) / st.target)) : 0;
        const doc = {
            schema: 1,
            week: st.week,
            expires: st.expires,
            titleRu: st.titleRu,
            titleEn: st.titleEn,
            goal: {
                metric: st.metric || 'deeds',
                target: st.target,
                current: st.current,
                participants: partCount
            },
            tiers: st.tiers,
            chronicle: [
                {
                    id: 'c1',
                    ru: `Общий фронт ${st.week}: ${st.current}/${st.target} (${pct}%) · стражей на рубеже: ${partCount}.`,
                    en: `Shared Front ${st.week}: ${st.current}/${st.target} (${pct}%) · wardens on watch: ${partCount}.`
                }
            ]
        };
        doc.checksum = computeSocialChecksum(doc);
        return doc;
    }

    return async function handler(req, res) {
        const t0 = Date.now();
        try {
            setCors(req, res);

            if (req.method === 'OPTIONS') {
                res.statusCode = 204;
                res.end();
                return;
            }

            const urlPath = (req.url || '/').split('?')[0].replace(/^\/nd-ai(?=\/|$)/, '') || '/';

            if (req.method === 'GET' && urlPath === '/healthz') {
                return sendJson(res, 200, {
                    ok: true,
                    service: 'nd-ai-proxy',
                    version: VERSION,
                    models: { smart: cfg.smartModel, fast: cfg.fastModel }
                });
            }

            if (req.method === 'GET' && urlPath === '/v1/social/front') {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(socialFrontReadRate, ip, 60, 60 * 1000, now)) {
                    return sendJson(res, 429, { error: 'rate_limit' });
                }
                const st = loadSocialState(now);
                res.setHeader('Cache-Control', 'public, max-age=60');
                return sendJson(res, 200, buildPublicSocialArtifact(st));
            }

            if (req.method === 'POST' && urlPath === '/v1/social/contribute') {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(socialFrontWriteRate, ip, 20, 10 * 60 * 1000, now)) {
                    return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                }
                let sBody;
                try {
                    const rawSoc = await readBody(req, 1024);
                    sBody = rawSoc ? JSON.parse(rawSoc) : {};
                    if (!sBody || typeof sBody !== 'object' || Array.isArray(sBody)) throw new Error('bad_json');
                } catch (e) {
                    const is413 = Boolean(e && e.status === 413);
                    return sendJson(res, is413 ? 413 : 400, { ok: false, error: is413 ? 'payload_too_large' : 'invalid_json' }, is413, req);
                }
                const delta = Math.floor(Number(sBody.delta) || 0);
                if (!Number.isFinite(delta) || delta < 1 || delta > 15) {
                    return sendJson(res, 400, { ok: false, error: 'invalid_delta' });
                }
                const kind = ['deed', 'lair', 'boss'].includes(sBody.kind) ? sBody.kind : 'deed';
                const rawKey = typeof sBody.anonKey === 'string' && /^[a-f0-9]{16,64}$/i.test(sBody.anonKey) ? sBody.anonKey.toLowerCase() : '';
                const actorHash = crypto.createHash('sha256').update(rawKey || ('ip:' + ip)).digest('hex').slice(0, 16);
                const st = loadSocialState(now);
                const info = socialIsoWeekInfo(now);
                const capKey = info.dayKey + ':' + actorHash;
                const prevDayTotal = Number(st.dailyCaps[capKey] || 0);
                const allowed = Math.max(0, Math.min(delta, 15 - prevDayTotal));
                if (allowed > 0) {
                    st.dailyCaps[capKey] = prevDayTotal + allowed;
                    st.current = Math.min(1000000, (Number(st.current) || 0) + allowed);
                    st.participantsMap[actorHash] = 1;
                    // Prune old day caps (> 2000 keys)
                    const capKeys = Object.keys(st.dailyCaps);
                    if (capKeys.length > 2000) {
                        for (const k of capKeys) {
                            if (!k.startsWith(info.dayKey + ':')) delete st.dailyCaps[k];
                        }
                    }
                    persistSocialState(st);
                }
                return sendJson(res, 200, { ok: true, applied: allowed, kind, front: buildPublicSocialArtifact(st) });
            }

            if (req.method === 'POST' && urlPath === '/v1/beacon') {
                const now = nowMs();
                const ip = clientIp(req);
                const tgInit = req.headers['x-tg-init-data'];
                const tgCheck = (tgInit && cfg.botToken)
                    ? verifyTelegramInitData(String(tgInit), cfg.botToken, { nowSec: Math.floor(now / 1000) })
                    : { ok: false };
                if (!tgCheck.ok || !/^\d{1,20}$/.test(tgCheck.userId)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { error: 'telegram_auth_required' });
                }
                if (cfg.allowedTgIds.length > 0 && !cfg.allowedTgIds.includes(tgCheck.userId)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { error: 'unauthorized' });
                }
                if (!takeBeaconRate(tgCheck.userId, now)) {
                    return sendJson(res, 429, { error: 'beacon_rate_limit' });
                }
                let bBody;
                try {
                    const rawB = await readBody(req, BEACON_MAX_BODY);
                    bBody = rawB ? JSON.parse(rawB) : {};
                    if (!bBody || typeof bBody !== 'object' || Array.isArray(bBody)) throw new Error('bad_json');
                } catch (e) {
                    const is413 = Boolean(e && e.status === 413);
                    return sendJson(res, is413 ? 413 : 400, { error: is413 ? 'payload_too_large' : 'invalid_json' }, is413, req);
                }
                const lines = sanitizeBeaconLines(bBody.lines);
                const day = (typeof bBody.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bBody.day)) ? bBody.day : '';
                const meta = sanitizeBeaconMeta(bBody.meta);
                const rec = { lines, day, at: now };
                if (meta) rec.meta = meta;
                if (beaconStore.has(tgCheck.userId)) beaconStore.delete(tgCheck.userId);
                beaconStore.set(tgCheck.userId, rec);
                pruneBeacons(now);
                persistBeacons();
                return sendJson(res, 200, { ok: true, stored: lines.length, hasMeta: Boolean(meta), ttlHours: 48 });
            }

            const mBeacon = req.method === 'GET' ? urlPath.match(/^\/v1\/beacon\/(\d{1,20})$/) : null;
            if (mBeacon) {
                if (!isLoopbackReq(req)) {
                    return sendJson(res, 403, { error: 'loopback_only' });
                }
                if (cfg.beaconSecret) {
                    if (!timingSafeStrEq(String(req.headers['x-nd-beacon-secret'] || ''), cfg.beaconSecret)) {
                        const nowB = nowMs();
                        if (!takeWindowRate(authFailRate, clientIp(req), 30, 10 * 60 * 1000, nowB)) {
                            return sendJson(res, 429, { error: 'rate_limit' });
                        }
                        return sendJson(res, 401, { error: 'unauthorized' });
                    }
                } else if (cfg.requireBeaconSecret) {
                    return sendJson(res, 503, { error: 'beacon_secret_required' });
                } else if (!warnedNoBeaconSecret) {
                    warnedNoBeaconSecret = true;
                    console.warn('[nd-ai] WARN: GET /v1/beacon served without ND_AI_BEACON_SECRET (loopback-only)');
                }
                const now = nowMs();
                const uid = mBeacon[1];
                const rec = beaconStore.get(uid);
                if (!rec || (now - rec.at) > BEACON_RECORD_TTL_MS) {
                    if (rec) beaconStore.delete(uid);
                    return sendJson(res, 404, { ok: false, error: 'not_found' });
                }
                const ageMs = Math.max(0, now - rec.at);
                const fresh = ageMs <= BEACON_LINES_TTL_MS;
                const idleDays = Math.floor(ageMs / 86400000);
                return sendJson(res, 200, {
                    ok: true,
                    lines: fresh ? rec.lines.slice() : [],
                    meta: rec.meta || null,
                    fresh,
                    idleDays,
                    at: rec.at,
                    day: rec.day || ''
                });
            }

            if (req.method === 'POST' && urlPath === '/v1/sync/pair') {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(syncPairRate, ip, 12, 10 * 60 * 1000, now)) {
                    return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                }
                const hdrTok = String(req.headers['x-nd-sync-token'] || '').trim();
                const hasValidTok = isKnownSyncToken(hdrTok);
                if (hdrTok && SYNC_TOKEN_RE.test(hdrTok) && !hasValidTok) {
                    let rotate = false;
                    const hasBody = (parseInt(req.headers['content-length'] || '0', 10) > 0) || Boolean(req.headers['transfer-encoding']);
                    if (hasBody) {
                        try {
                            const rawP = await readBody(req, 1024);
                            const pBody = rawP ? JSON.parse(rawP) : null;
                            rotate = Boolean(pBody && typeof pBody === 'object' && !Array.isArray(pBody) && pBody.rotate === true);
                        } catch (e) {
                            if (e && e.status === 413) {
                                return sendJson(res, 413, { ok: false, error: 'payload_too_large' }, true, req);
                            }
                            rotate = false;
                        }
                    }
                    if (!rotate) {
                        if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                            return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                        }
                        return sendJson(res, 401, { ok: false, error: 'unknown_sync_token' });
                    }
                }
                if (!hasValidTok) {
                    const pairAuth = authenticate(req);
                    const hasPinCfg = Boolean(cfg.pin && String(cfg.pin).trim().length >= 6);
                    const originOnlyBlocked = pairAuth.method === 'native' && (cfg.allowedTgIds.length > 0 || hasPinCfg);
                    if (!pairAuth.ok || originOnlyBlocked) {
                        if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                            return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                        }
                        return sendJson(res, 401, { ok: false, error: 'unauthorized' });
                    }
                }
                const syncToken = hasValidTok ? hdrTok : crypto.randomBytes(32).toString('hex');
                rememberSyncToken(syncTokenHash(syncToken));
                prunePairCodes(now);
                let code = genPairCode();
                for (let i = 0; i < 8 && syncPairCodes.has(code); i++) code = genPairCode();
                syncPairCodes.set(code, { token: syncToken, exp: now + SYNC_PAIR_TTL_MS });
                return sendJson(res, 200, { ok: true, code, syncToken, expiresIn: Math.floor(SYNC_PAIR_TTL_MS / 1000) });
            }

            if (req.method === 'POST' && urlPath === '/v1/sync/claim') {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(syncClaimRate, ip, 10, 10 * 60 * 1000, now)) {
                    return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                }
                let cBody;
                try {
                    const rawC = await readBody(req, 1024);
                    cBody = rawC ? JSON.parse(rawC) : {};
                    if (!cBody || typeof cBody !== 'object' || Array.isArray(cBody)) throw new Error('bad_json');
                } catch (e) {
                    const is413 = Boolean(e && e.status === 413);
                    return sendJson(res, is413 ? 413 : 400, { ok: false, error: is413 ? 'payload_too_large' : 'invalid_json' }, is413, req);
                }
                const code = String(cBody.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                prunePairCodes(now);
                const entry = code.length === 6 ? syncPairCodes.get(code) : null;
                if (!entry || now > entry.exp) {
                    if (entry) syncPairCodes.delete(code);
                    return sendJson(res, 404, { ok: false, error: 'invalid_or_expired' });
                }
                syncPairCodes.delete(code);
                return sendJson(res, 200, { ok: true, syncToken: entry.token });
            }

            if (urlPath === '/v1/sync/info' && req.method === 'GET') {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(syncVaultRate, ip, 120, 60 * 1000, now)) {
                    return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                }
                const tok = String(req.headers['x-nd-sync-token'] || '').trim();
                if (!SYNC_TOKEN_RE.test(tok)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { ok: false, error: 'invalid_sync_token' });
                }
                if (!isKnownSyncToken(tok)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { ok: false, error: 'unknown_sync_token' });
                }
                const rec = readSyncVault(tok);
                if (!rec) {
                    return sendJson(res, 200, { ok: true, exists: false, bytes: 0, chunks: 0, updatedAt: 0, encrypted: false });
                }
                const chunksArr = Array.isArray(rec.chunks) ? rec.chunks : [];
                let payloadBytes = Buffer.byteLength(String(rec.meta || ''), 'utf8');
                for (let i = 0; i < chunksArr.length; i++) payloadBytes += Buffer.byteLength(String(chunksArr[i] || ''), 'utf8');
                let metaE2ee = false;
                if (typeof rec.meta === 'string') {
                    try {
                        const parsedMeta = JSON.parse(rec.meta);
                        metaE2ee = Boolean(parsedMeta && typeof parsedMeta === 'object' && parsedMeta.e2ee === 1);
                    } catch (_) {}
                }
                const isEnc = Boolean(
                    metaE2ee ||
                    (chunksArr[0] && String(chunksArr[0]).indexOf('e2ee_v1:') === 0)
                );
                return sendJson(res, 200, {
                    ok: true,
                    exists: true,
                    bytes: payloadBytes,
                    chunks: chunksArr.length,
                    updatedAt: rec.updatedAt || 0,
                    encrypted: isEnc
                });
            }

            if (urlPath === '/v1/sync' && (req.method === 'GET' || req.method === 'PUT' || req.method === 'DELETE')) {
                const now = nowMs();
                const ip = clientIp(req);
                if (!takeWindowRate(syncVaultRate, ip, 120, 60 * 1000, now)) {
                    return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                }
                const tok = String(req.headers['x-nd-sync-token'] || '').trim();
                if (!SYNC_TOKEN_RE.test(tok)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { ok: false, error: 'invalid_sync_token' });
                }
                if (!isKnownSyncToken(tok)) {
                    if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                        return sendJson(res, 429, { ok: false, error: 'rate_limit' });
                    }
                    return sendJson(res, 401, { ok: false, error: 'unknown_sync_token' });
                }
                if (req.method === 'GET') {
                    const rec = readSyncVault(tok);
                    if (!rec) return sendJson(res, 200, { ok: true, meta: null, chunks: [], updatedAt: 0, bytes: 0 });
                    const getChunks = Array.isArray(rec.chunks) ? rec.chunks : [];
                    let getBytes = Buffer.byteLength(String(rec.meta || ''), 'utf8');
                    for (let gi = 0; gi < getChunks.length; gi++) getBytes += Buffer.byteLength(String(getChunks[gi] || ''), 'utf8');
                    return sendJson(res, 200, { ok: true, meta: rec.meta, chunks: rec.chunks, updatedAt: rec.updatedAt || 0, bytes: getBytes });
                }
                if (req.method === 'DELETE') {
                    deleteSyncVault(tok);
                    return sendJson(res, 200, { ok: true });
                }
                let sBody;
                try {
                    const rawS = await readBody(req, cfg.syncMaxBytes);
                    sBody = rawS ? JSON.parse(rawS) : {};
                    if (!sBody || typeof sBody !== 'object' || Array.isArray(sBody)) throw new Error('bad_json');
                } catch (e) {
                    const is413 = Boolean(e && e.status === 413);
                    return sendJson(res, is413 ? 413 : 400, { ok: false, error: is413 ? 'payload_too_large' : 'invalid_json' }, is413, req);
                }
                if (typeof sBody.meta !== 'string' || sBody.meta.length === 0 || sBody.meta.length > 4096 || !Array.isArray(sBody.chunks) || sBody.chunks.length === 0 || sBody.chunks.length > 200) {
                    return sendJson(res, 400, { ok: false, error: 'invalid_sync_payload' });
                }
                let totalBytes = Buffer.byteLength(sBody.meta, 'utf8');
                const cleanChunks = [];
                for (let i = 0; i < sBody.chunks.length; i++) {
                    if (typeof sBody.chunks[i] !== 'string') return sendJson(res, 400, { ok: false, error: 'invalid_chunk' });
                    totalBytes += Buffer.byteLength(sBody.chunks[i], 'utf8');
                    if (totalBytes > effectiveSyncPayloadLimit) return sendJson(res, 413, { ok: false, error: 'payload_too_large' }, true, req);
                    cleanChunks.push(sBody.chunks[i]);
                }
                if (sBody.expectedUpdatedAt !== undefined && sBody.expectedUpdatedAt !== null) {
                    if (typeof sBody.expectedUpdatedAt !== 'number' || !Number.isFinite(sBody.expectedUpdatedAt) || sBody.expectedUpdatedAt < 0) {
                        return sendJson(res, 400, { ok: false, error: 'invalid_expected_updated_at' });
                    }
                    const curRec = readSyncVault(tok);
                    const curTs = curRec ? (curRec.updatedAt || 0) : 0;
                    if (curTs !== sBody.expectedUpdatedAt) {
                        return sendJson(res, 409, { ok: false, error: 'sync_conflict', updatedAt: curTs });
                    }
                }
                const updatedAt = nowMs();
                const payloadBytes = totalBytes;
                try {
                    writeSyncVault(tok, { meta: sBody.meta, chunks: cleanChunks, updatedAt });
                } catch (e) {
                    return sendJson(res, e && e.status === 507 ? 507 : 500, { ok: false, error: e && e.status === 507 ? 'sync_vault_limit' : 'sync_write_failed' });
                }
                return sendJson(res, 200, { ok: true, updatedAt, bytes: payloadBytes });
            }

            if (req.method !== 'POST' || urlPath !== '/v1/oracle') {
                return sendJson(res, 404, { error: 'not_found' });
            }

            const ip = clientIp(req);
            const now = nowMs();
            const auth = authenticate(req);
            if (!auth.ok) {
                if (!takeWindowRate(authFailRate, ip, 30, 10 * 60 * 1000, now)) {
                    return sendJson(res, 429, { error: 'rate_limit' });
                }
                return sendJson(res, 401, { error: 'unauthorized' });
            }

            let body;
            try {
                const raw = await readBody(req);
                body = raw ? JSON.parse(raw) : {};
                if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad_json');
            } catch (e) {
                const is413 = Boolean(e && e.status === 413);
                return sendJson(res, is413 ? 413 : 400, { error: is413 ? 'payload_too_large' : 'invalid_json' }, is413, req);
            }

            const role = String(body.role || '').trim();
            if (role === 'ping') {
                if (!takeWindowRate(pingRate, ip, 30, 60 * 1000, now)) {
                    return sendJson(res, 429, { error: 'rate_limit', remainingDay: limiter.remainingDay(now) });
                }
                return sendJson(res, 200, {
                    ok: true,
                    auth: auth.method,
                    tgUserId: auth.tgUserId,
                    models: { smart: cfg.smartModel, fast: cfg.fastModel },
                    remainingDay: limiter.remainingDay(now)
                });
            }

            const spec = buildRolePrompt(role, body.payload);
            if (!spec) {
                return sendJson(res, 400, { error: 'invalid_role' });
            }

            const rl = limiter.take(auth.method === 'native' || auth.method === 'telegram-native' ? ip : '', now);
            if (!rl.ok) {
                return sendJson(res, 429, { error: rl.reason, remainingDay: rl.remainingDay });
            }

            let clientClosed = false;
            let activeAbort = null;
            if (typeof res.on === 'function') {
                res.on('close', () => {
                    if (!res.writableEnded) {
                        clientClosed = true;
                        if (typeof activeAbort === 'function') {
                            try { activeAbort(); } catch (_) {}
                        }
                    }
                });
            }

            try {
                const llm = cfg.llmCall
                    ? await cfg.llmCall(spec, role)
                    : await callNvidia(cfg, spec, {
                        isAborted: () => clientClosed,
                        onAbortRegister: (fn) => { activeAbort = fn; }
                    });
                if (clientClosed || res.writableEnded) return;
                const parsed = extractJsonObject(llm.content);
                const data = sanitizeRoleOutput(role, parsed, llm.content, body.payload);
                if (!data) {
                    console.error('[nd-ai] role=' + role + ' model=' + llm.model + ' status=502 bad_output ms=' + (Date.now() - t0));
                    return sendJson(res, 502, { error: 'bad_model_output' });
                }
                console.log('[nd-ai] role=' + role + ' auth=' + auth.method + ' model=' + llm.model + ' status=200 ms=' + (Date.now() - t0));
                return sendJson(res, 200, {
                    ok: true,
                    role,
                    model: llm.model,
                    remainingDay: rl.remainingDay,
                    data
                });
            } catch (e) {
                if (clientClosed || res.writableEnded) return;
                console.error('[nd-ai] role=' + role + ' status=502 err=' + (e && e.message ? e.message : 'err') + ' ms=' + (Date.now() - t0));
                return sendJson(res, 502, { error: 'upstream_error' });
            }
        } catch (err) {
            console.error('[nd-ai] unhandled error:', err && err.message ? err.message : err);
            if (!res.headersSent && !res.writableEnded) {
                try { sendJson(res, 500, { error: 'internal_error' }); } catch (_) {}
            }
        }
    };
}

function start() {
    const port = parseInt(process.env.ND_AI_PORT || '8096', 10) || 8096;
    const hosts = [process.env.ND_AI_HOST || '127.0.0.1'];
    if (process.env.ND_AI_EXTRA_HOST) {
        process.env.ND_AI_EXTRA_HOST.split(',').map((s) => s.trim()).filter(Boolean).forEach((h) => {
            if (!hosts.includes(h)) hosts.push(h);
        });
    }
    if (!process.env.ND_AI_BEACON_SECRET) {
        console.warn('[nd-ai] WARN: ND_AI_BEACON_SECRET is unset; GET /v1/beacon/:uid relies on loopback-only guard');
    }
    const handler = createHandler();
    const servers = hosts.map((host) => {
        const srv = http.createServer(handler);
        srv.requestTimeout = 30000;
        srv.headersTimeout = 10000;
        srv.keepAliveTimeout = 5000;
        srv.on('error', (err) => {
            console.error('[nd-ai] server error on ' + host + ':' + port + ':', err && err.message ? err.message : err);
            process.exitCode = 1;
        });
        srv.listen(port, host, () => {
            console.log('[nd-ai] listening http://' + host + ':' + port);
        });
        return srv;
    });
    let stopping = false;
    const stop = (sig) => {
        if (stopping) return;
        stopping = true;
        console.log('[nd-ai] shutting down (' + sig + ')');
        let pending = servers.length;
        if (!pending) return process.exit(0);
        const forceTimer = setTimeout(() => process.exit(0), 3000);
        if (typeof forceTimer.unref === 'function') forceTimer.unref();
        servers.forEach((s) => {
            try {
                s.close(() => {
                    pending--;
                    if (pending <= 0) { clearTimeout(forceTimer); process.exit(0); }
                });
            } catch (e) {
                pending--;
                if (pending <= 0) { clearTimeout(forceTimer); process.exit(0); }
            }
        });
    };
    process.on('SIGTERM', () => stop('SIGTERM'));
    process.on('SIGINT', () => stop('SIGINT'));
}

module.exports = {
    createHandler,
    verifyPin,
    verifyTelegramInitData,
    isOriginAllowed,
    extractJsonObject,
    buildRolePrompt,
    sanitizeRoleOutput,
    sanitizeBeaconLines,
    sanitizeBeaconMeta,
    socks5Connect,
    httpsPostJson,
    LEGAL_ORDERS
};

if (require.main === module) start();
