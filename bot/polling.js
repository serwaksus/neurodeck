#!/usr/bin/env node
'use strict';
// NeuroDeck polling bot v2: подписка, режимы (daily/sunday/off), время напоминания,
// персист lastFire в chats.json (без дублей при рестарте), догоняющая отправка после
// простоя (≤2 ч). Без зависимостей: node >= 18 (global fetch). Токен — в env.

const fs = require('fs');
const path = require('path');
const net = require('net');
const tls = require('tls');
const http = require('http');
const https = require('https');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const API_HOST = 'api.telegram.org';
const PROXY = process.env.TELEGRAM_PROXY || 'socks5h://127.0.0.1:1080'; // xray SOCKS5 (VPS в РФ: прямой выход к TG заблокирован)
const SOCKS_PORT = parseInt((process.env.TELEGRAM_PROXY || 'socks5h://127.0.0.1:1080').split(':')[2], 10) || 1080;
const DATA_DIR = process.env.ND_BOT_DATA_DIR || path.join(__dirname, 'data'); // QA-6: песочница для юнит-тестов (контракт draft-теста)
const CHATS_FILE = path.join(DATA_DIR, 'chats.json');
const WEBAPP_URL = process.env.NEURODECK_WEBAPP_URL || 'https://serwaksus.github.io/neurodeck/';
// Прямая ссылка на Mini App после BotFather /newapp (https://t.me/<bot>/<app>):
// тогда напоминание получает вторую кнопку с контекстом (startapp=strongholds).
const TG_LINK = process.env.NEURODECK_TG_LINK || '';
const BEACON_URL = (process.env.ND_BEACON_URL || '').replace(/\/+$/, '');
const BEACON_SECRET = process.env.ND_AI_BEACON_SECRET || '';
const REMIND_HOUR = 21, REMIND_MIN = 30; // дефолт, МСК
const FIRE_WINDOW_MIN = 5;    // штатное окно срабатывания
const CATCHUP_MIN = 120;      // бот молчал ≤2 ч — догоняем пропущенное

if (!TOKEN) {
  console.error('[bot] TELEGRAM_BOT_TOKEN не задан. Запуск: TELEGRAM_BOT_TOKEN=xxx node polling.js');
  process.exit(1);
}

// --- chats.json v2: { "<chatId>": { mode, hour, minute, lastFire } } ---
// Легаси v1 читается на лету: true → daily 21:30, false → off.
function loadChats() {
  let raw;
  try { raw = fs.readFileSync(CHATS_FILE, 'utf8'); } catch (e) { return {}; } // файла нет — подписчиков нет
  try {
    const db = JSON.parse(raw);
    if (db && typeof db === 'object' && !Array.isArray(db)) return db;
    throw new Error('chats.json не объект');
  } catch (e) {
    // Битый файл не считаем пустым: иначе следующая запись молча сотрёт все подписки.
    // Сохраняем улику рядом и пробуем последнюю хорошую копию.
    console.error('[bot] chats.json повреждён:', e.message);
    try { fs.writeFileSync(CHATS_FILE + '.corrupt-' + Date.now(), raw, { encoding: 'utf8', mode: 0o600 }); } catch (e2) {}
    try {
      const bak = JSON.parse(fs.readFileSync(CHATS_FILE + '.bak', 'utf8'));
      if (bak && typeof bak === 'object' && !Array.isArray(bak)) { console.error('[bot] восстановлено из chats.json.bak'); return bak; }
    } catch (e3) {}
    return {};
  }
}
// Атомарная запись: tmp + rename — падение посреди записи не оставляет битый chats.json.
// Перед заменой текущий (заведомо валидный) файл остаётся как .bak.
function saveChats(db) {
  const tmp = CHATS_FILE + '.tmp-' + process.pid;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(db), { encoding: 'utf8', mode: 0o600 });
    try {
      fs.copyFileSync(CHATS_FILE, CHATS_FILE + '.bak');
      fs.chmodSync(CHATS_FILE + '.bak', 0o600);
    } catch (e) {}
    fs.renameSync(tmp, CHATS_FILE);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) {}
    console.error('[bot] saveChats:', e.message);
  }
}
function clampInt(v, lo, hi, dflt) {
  const n = Math.round(Number(v));
  return (Number.isFinite(n) && n >= lo && n <= hi) ? n : dflt;
}
function normEntry(v) {
  if (v && typeof v === 'object') {
    const out = {
      mode: ['daily', 'sunday', 'off'].indexOf(v.mode) >= 0 ? v.mode : 'daily',
      hour: clampInt(v.hour, 0, 23, REMIND_HOUR),
      minute: clampInt(v.minute, 0, 59, REMIND_MIN),
      lastFire: typeof v.lastFire === 'string' ? v.lastFire : ''
    };
    if (v.c3 === true) out.c3 = true; // бета «Кампания 3.0»: лениво — записи без неё байт-стабильны
    return out;
  }
  if (v === true) return { mode: 'daily', hour: REMIND_HOUR, minute: REMIND_MIN, lastFire: '' };
  return { mode: 'off', hour: REMIND_HOUR, minute: REMIND_MIN, lastFire: '' };
}
function parseHHMM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const h = parseInt(m[1], 10), min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return { h, m: min };
}
function hhmm(e) { return String(e.hour).padStart(2, '0') + ':' + String(e.minute).padStart(2, '0'); }

// --- RFC 1928 SOCKS5 CONNECT без зависимостей (socks5h, multi-chunk safe) ---
function socks5Connect(targetHost, targetPort, timeoutMs, proxyOverride) {
  return new Promise((resolve, reject) => {
    const u = new URL(proxyOverride || PROXY);
    const host = Buffer.from(String(targetHost || ''), 'ascii');
    const portNum = Number(targetPort);
    if (!host.length || host.length > 255) return reject(new Error('socks: некорректный хост'));
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return reject(new Error('socks: некорректный порт'));
    const sock = net.connect({ host: u.hostname || '127.0.0.1', port: parseInt(u.port, 10) || SOCKS_PORT });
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
    const onClose = () => fail(new Error('socks: соединение закрыто'));
    const timer = setTimeout(() => fail(new Error('socks timeout')), timeoutMs || 15000);
    sock.once('error', fail);
    sock.once('close', onClose);
    sock.once('connect', () => {
      sock.write(Buffer.from([0x05, 0x01, 0x00])); // приветствие: v5, метод "без авторизации"
    });
    function onData(chunk) {
      if (settled) return;
      buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk);
      if (buf.length > 4096) return fail(new Error('socks: переполнение буфера ответа'));
      if (stage === 0) {
        if (buf.length < 2) return;
        if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(new Error('socks handshake отказ: ' + buf.subarray(0, 2).toString('hex')));
        buf = buf.subarray(2);
        stage = 1;
        const req = Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, host.length]), host, Buffer.from([(targetPort >> 8) & 0xff, targetPort & 0xff])]);
        sock.write(req);
        if (!buf.length) return;
      }
      if (stage === 1) {
        if (buf.length < 4) return;
        if (buf[0] !== 0x05 || buf[1] !== 0x00) return fail(new Error('socks CONNECT отказ, код: ' + buf[1]));
        const atyp = buf[3];
        let need = 0;
        if (atyp === 0x01) need = 10;
        else if (atyp === 0x03) {
          if (buf.length < 5) return;
          need = 4 + 1 + buf[4] + 2;
        } else if (atyp === 0x04) need = 22;
        else return fail(new Error('socks: неизвестный ATYP ' + atyp));
        if (buf.length < need) return;
        settled = true;
        cleanup();
        const leftover = buf.subarray(need);
        sock.pause();
        if (leftover.length) sock.unshift(leftover);
        resolve(sock); // сырой туннель, TLS — сверху
      }
    }
    sock.on('data', onData);
  });
}

// API-запрос через SOCKS-туннель + TLS. let + сеттер: юнит-тесты подменяют транспорт (setApiForTests), прод не трогает.
let api = async function (method, body) {
  const payload = JSON.stringify(body || {});
  const timeoutMs = method === 'getUpdates' ? 70000 : 15000;
  const sock = await socks5Connect(API_HOST, 443, timeoutMs);
  return new Promise((resolve, reject) => {
    let settled = false;
    let tlsSock = null;
    let req = null;
    let hardTimer = null;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
      try { if (tlsSock && !tlsSock.destroyed) tlsSock.destroy(); } catch (_) {}
      try { if (!sock.destroyed) sock.destroy(); } catch (_) {}
      if (err) reject(err); else resolve(val);
    };
    hardTimer = setTimeout(() => {
      try { if (req && !req.destroyed) req.destroy(new Error(method + ': http timeout')); } catch (_) {}
      done(new Error(method + ': http timeout'));
    }, timeoutMs + 2000);
    req = https.request({
      host: API_HOST, path: '/bot' + TOKEN + '/' + method, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      createConnection: () => { tlsSock = tls.connect({ servername: API_HOST, socket: sock }); return tlsSock; }
    }, (res) => {
      const chunks = [];
      let bytes = 0;
      res.on('data', (d) => {
        const b = Buffer.isBuffer(d) ? d : Buffer.from(d);
        bytes += b.length;
        if (bytes > 2 * 1024 * 1024) {
          req.destroy(new Error(method + ': response too large'));
          return done(new Error(method + ': response too large'));
        }
        chunks.push(b);
      });
      res.on('error', (e) => done(e));
      res.on('aborted', () => done(new Error(method + ': response aborted')));
      res.on('close', () => { if (!res.complete) done(new Error(method + ': response closed prematurely')); });
      res.on('end', () => {
        const data = Buffer.concat(chunks).toString('utf8');
        try { const json = JSON.parse(data); if (json.ok) done(null, json.result); else done(new Error(method + ': ' + (json.description || res.statusCode))); }
        catch (e) { done(new Error(method + ': плохой ответ ' + res.statusCode)); }
      });
    });
    req.on('error', (e) => done(e));
    // Без таймаута «молчащий» прокси вешает pollLoop навсегда, а systemd видит живой процесс.
    req.setTimeout(timeoutMs, () => req.destroy(new Error(method + ': http timeout')));
    req.end(payload);
  });
};
function setApiForTests(fn) { api = fn; }

function mskParts(ts) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow', hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date(ts || Date.now()));
  const g = (t) => parseInt(p.find((x) => x.type === t).value, 10);
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Moscow', weekday: 'short' }).format(new Date(ts || Date.now()));
  return { key: `${g('year')}-${g('month')}-${g('day')}`, hour: g('hour') % 24, minute: g('minute'), dow: wd };
}

// Геймплей 3.5 Э1: игра одна — «Королевство» (твердыни 2.0 ушли в «Летопись»), тексты напоминаний — про ходы героев и ход пороков в понедельник.
const REMINDER_TEXT = '🗺 NeuroDeck\nГерои Королевства ждут ходов: каждое отмеченное дело даёт ход герою своей сферы. Заходи закрыть день с достоинством.\nКарта ждёт, Владыка.';
const SIEGE_TEXT = '🌑 NeuroDeck: завтра ходят пороки!\nВ понедельник фракции пороков делают ход по карте Королевства. Закрой дела недели и проверь армии героев — фронт держит тот, кто в строю.';

function webAppButton() {
  return { text: '⚔ Открыть NeuroDeck', web_app: { url: WEBAPP_URL } };
}
function keyboard(ctx) {
  const rows = [[webAppButton()]];
  // Контекстная кнопка появляется, только если задана прямая ссылка на Mini App
  // (BotFather /newapp, env NEURODECK_TG_LINK) — иначе startapp не работает.
  if (TG_LINK && ctx) rows.push([{ text: ctx.label, url: TG_LINK + (TG_LINK.indexOf('?') >= 0 ? '&' : '?') + 'startapp=' + ctx.startapp }]);
  return { inline_keyboard: rows };
}

let fetchBeacon = async function (chatId) {
  if (!BEACON_URL || !/^\d{1,20}$/.test(String(chatId))) return null;
  const target = BEACON_URL + '/v1/beacon/' + chatId;
  const mod = target.startsWith('https:') ? https : http;
  const headers = BEACON_SECRET ? { 'X-ND-Beacon-Secret': BEACON_SECRET } : {};
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const req = mod.get(target, { headers, timeout: 1500 }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return finish(null); }
        const chunks = [];
        let bytes = 0;
        res.on('data', (c) => {
          const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
          bytes += b.length;
          if (bytes > 4096) { req.destroy(); return finish(null); }
          chunks.push(b);
        });
        res.on('error', () => finish(null));
        res.on('aborted', () => finish(null));
        res.on('close', () => { if (!res.complete) finish(null); });
        res.on('end', () => {
          try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { finish(null); }
        });
      });
      req.on('timeout', () => { req.destroy(); finish(null); });
      req.on('error', () => finish(null));
    } catch (e) { finish(null); }
  });
};
function setBeaconFetcherForTests(fn) { fetchBeacon = fn; }

async function sendReminder(chatId, mode, c3Sunday) {
  const siege = mode === 'sunday';
  let beacon = null;
  try { beacon = await fetchBeacon(chatId); } catch (e) { beacon = null; }
  let text = (siege ? SIEGE_TEXT : REMINDER_TEXT) + (c3Sunday ? C3_TEXT : '');
  let ctx = siege ? { label: '🗺 В Королевство', startapp: 'strongholds' } : null;
  if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines.length > 0) {
    const cleanLines = beacon.lines.slice(0, 2)
      .map((s) => String(s || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90))
      .filter(Boolean);
    if (cleanLines.length > 0) {
      const head = siege ? '🌑 NeuroDeck: завтра ходят пороки!' : '🗺 NeuroDeck · Депеша Короны';
      text = head + '\n' + cleanLines.join('\n') + (c3Sunday ? C3_TEXT : '');
      ctx = { label: '🗺 В Королевство', startapp: 'strongholds' };
    }
  } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
    const head = siege ? '🌑 NeuroDeck: завтра ходят пороки!' : '🗺 NeuroDeck';
    text = head + '\n⚡ Возвращение: первое дело сегодня даст ×2 хода герою — города ждут приказа.' + (c3Sunday ? C3_TEXT : '');
    ctx = { label: '⚔ Вернуться в строй', startapp: 'deck' };
  }
  await api('sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: keyboard(ctx)
  });
}

function _resetForTests() { /* lastFire теперь персистится в chats.json — сброс через фикстуру */ }

// Постоянный отказ доставки: пользователь заблокировал бота / чат удалён — повторять бессмысленно.
// Решаем только по описанию ошибки из JSON-ответа Telegram: голый HTTP 403 без JSON (заглушка прокси,
// блокировка) — сбой канала, а не отказ пользователя; иначе один такой тик выключил бы напоминания всем.
function isPermanentSendError(err) {
  return /forbidden: bot was blocked|forbidden: user is deactivated|forbidden: bot was kicked|forbidden: bot can't initiate|chat not found/i.test(String(err && err.message || err));
}

let tickRunning = false; // setInterval не должен запускать второй тик поверх идущего (дубли рассылки)
async function schedulerTick(now = Date.now()) {
  if (tickRunning) return;
  tickRunning = true;
  try {
    const p = mskParts(now);
    const minutesNow = p.hour * 60 + p.minute;
    const ids = Object.keys(loadChats());
    let sent = 0;
    for (const id of ids) {
      // Свежая запись на КАЖДЫЙ чат: /stop, пришедший во время предыдущих отправок, обязан сработать.
      const db0 = loadChats();
      if (!Object.prototype.hasOwnProperty.call(db0, id)) continue;
      const e = normEntry(db0[id]);
      if (e.mode === 'off') continue;
      const target = e.hour * 60 + e.minute;
      const diffMin = (minutesNow - target + 1440) % 1440;
      const wrappedPrevDay = minutesNow < target && diffMin < CATCHUP_MIN;
      const fireDayKey = wrappedPrevDay ? mskParts(now - diffMin * 60000).key : p.key;
      const fireDow = wrappedPrevDay ? mskParts(now - diffMin * 60000).dow : p.dow;
      if (e.mode === 'sunday' && fireDow !== 'Sun') continue;
      const inWindow = diffMin >= 0 && diffMin < FIRE_WINDOW_MIN;
      const catchup = diffMin >= FIRE_WINDOW_MIN && diffMin < CATCHUP_MIN; // бот был мёртв в окне (включая переход через полночь)
      if ((!inWindow && !catchup) || e.lastFire === fireDayKey) continue;
      try {
        await sendReminder(id, e.mode, e.c3 === true && fireDow === 'Sun');
        // Пишем ТОЛЬКО эту запись поверх свежего файла и сразу — рестарт не дублирует, чужие правки не затираются.
        const db1 = loadChats();
        if (Object.prototype.hasOwnProperty.call(db1, id)) {
          const cur = normEntry(db1[id]);
          cur.lastFire = fireDayKey;
          db1[id] = cur;
          saveChats(db1);
        }
        sent++;
      } catch (err) {
        console.error('[bot] reminder ->', id, err.message);
        if (isPermanentSendError(err)) {
          const db2 = loadChats();
          if (Object.prototype.hasOwnProperty.call(db2, id)) { const cur = normEntry(db2[id]); cur.mode = 'off'; db2[id] = cur; saveChats(db2); }
          console.error('[bot] чат', id, 'недоступен — напоминания выключены');
        }
      }
    }
    if (sent > 0) console.log('[bot] reminder', p.key, 'sent:', sent);
  } finally { tickRunning = false; }
}

const C3_TEXT = '\n\n🕯 Тени пороков растут от срывов: отметь дела сфер или честно пропусти (✕) — удар в понедельник будет слабее. Лазарет и обет перемирия — на вкладке «Королевство».';
const HELP_TEXT = [
  '🗺 NeuroDeck — напоминания и сводка.',
  '/start — напоминание каждый день в 21:30 МСК',
  '/start daily | sunday | off — режим: каждый день / только по воскресеньям, перед ходом пороков / выключить',
  '/start ЧЧ:ММ — время напоминания в МСК, например /start 20:00',
  '/today — живая сводка дня из Королевства',
  '/week — итоги дисциплины за 7 дней и стрик',
  '/kingdom — обстановка в Королевстве (города, логова, армия, казна)',
  '/stop — выключить, /status — текущие настройки, /help — это меню',
  '/beta3 on | off — воскресная строка-подсказка про тени пороков'
].join('\n');

function normalizeCommand(rawText) {
  const t = String(rawText || '').trim();
  // Telegram appends @BotUsername to menu/group commands: "/today@NeuroDeckBot" -> "/today"
  return t.replace(/^(\/[a-z0-9_]+)@[a-z0-9_]{3,64}(?=\s|$)/i, '$1');
}

function cleanBeaconLines(lines, limit) {
  if (!Array.isArray(lines)) return [];
  return lines.slice(0, limit || 2)
    .map((s) => String(s || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90))
    .filter(Boolean);
}

async function handleMessage(msg) {
  if (!msg || !msg.chat || msg.chat.id == null) return;
  const chatId = String(msg.chat.id);
  const text = normalizeCommand(msg.text);
  const kb = { inline_keyboard: [[webAppButton()]] };
  if (text === '/start' || text.startsWith('/start ')) {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    const arg = text.slice(6).trim();
    const parts = arg ? arg.split(/\s+/) : [];
    const comboMode = parts.length === 2 && (parts[0] === 'daily' || parts[0] === 'sunday') ? parts[0] : null;
    const comboTime = comboMode ? parseHHMM(parts[1]) : null;
    if (comboMode && comboTime) {
      cur.mode = comboMode;
      cur.hour = comboTime.h;
      cur.minute = comboTime.m;
      cur.lastFire = '';
      db[chatId] = cur;
      saveChats(db);
      const modeLbl = cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день';
      await api('sendMessage', { chat_id: chatId, text: '🔔 Напоминание: ' + modeLbl + ' в ' + hhmm(cur) + ' МСК.', reply_markup: kb });
    } else if (arg === 'daily' || arg === 'sunday' || arg === 'off') {
      cur.mode = arg;
      cur.lastFire = ''; // смена режима — разрешаем немедленное подтверждение доставки по новому режиму
      db[chatId] = cur;
      saveChats(db);
      const says = {
        daily: '🔔 Напоминание каждый день в ' + hhmm(cur) + ' МСК включено.',
        sunday: '🌑 Буду писать только по воскресеньям — перед ходом пороков, в ' + hhmm(cur) + ' МСК.',
        off: '🔕 Напоминания выключены. /start — включить обратно.'
      };
      await api('sendMessage', { chat_id: chatId, text: says[arg], reply_markup: kb });
    } else if (parseHHMM(arg)) {
      const t = parseHHMM(arg);
      cur.hour = t.h;
      cur.minute = t.m;
      if (cur.mode === 'off') cur.mode = 'daily';
      cur.lastFire = '';
      db[chatId] = cur;
      saveChats(db);
      await api('sendMessage', { chat_id: chatId, text: '⏰ Время напоминания: ' + hhmm(cur) + ' МСК (режим: ' + (cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день') + ').', reply_markup: kb });
    } else {
      cur.mode = 'daily';
      cur.lastFire = '';
      db[chatId] = cur;
      saveChats(db);
      await api('sendMessage', { chat_id: chatId, text: '🔔 Подписка включена: напоминание каждый день в ' + hhmm(cur) + ' МСК.\n\n' + HELP_TEXT, reply_markup: kb });
    }
  } else if (text === '/stop') {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    cur.mode = 'off';
    db[chatId] = cur;
    saveChats(db);
    await api('sendMessage', { chat_id: chatId, text: '🔕 Напоминания выключены. /start — включить обратно.', reply_markup: kb });
  } else if (text === '/today') {
    let beacon = null;
    try { beacon = await fetchBeacon(chatId); } catch (e) { beacon = null; }
    const m = beacon && beacon.meta && typeof beacon.meta === 'object' ? beacon.meta : null;
    const metaParts = [];
    if (m && typeof m.plannedToday === 'number' && m.plannedToday > 0) metaParts.push('📋 Сегодня: ' + (Number(m.doneToday) || 0) + '/' + m.plannedToday);
    if (m && Number(m.streak) > 0) metaParts.push('🔥 ' + m.streak + ' дн.');
    if (m && typeof m.ap === 'number') metaParts.push('👣 ' + m.ap + ' ОД');
    const metaLine = metaParts.length > 0 ? metaParts.join(' · ') : '';
    if (beacon && beacon.fresh && ((Array.isArray(beacon.lines) && beacon.lines.length > 0) || metaLine)) {
      const cleanLines = cleanBeaconLines(beacon.lines, 3);
      if (metaLine) cleanLines.push(metaLine);
      const out = cleanLines.length > 0
        ? ('🗺 NeuroDeck · Сводка дня\n' + cleanLines.join('\n'))
        : '🗺 NeuroDeck · Сводка дня\nОткрой приложение, чтобы отметить дела и сделать ход в Королевстве.';
      await api('sendMessage', { chat_id: chatId, text: out, reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' }) });
    } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Возвращение\n⚡ Перерыв ' + Math.round(Number(beacon.idleDays)) + ' дн.: первое дело сегодня даст ×2 хода герою — города ждут приказа.',
        reply_markup: keyboard({ label: '⚔ Вернуться в строй', startapp: 'deck' })
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Сводка дня\nСвежей депеши пока нет — открой NeuroDeck, чтобы синхронизировать прогресс дня.',
        reply_markup: kb
      });
    }
  } else if (text === '/kingdom') {
    let beacon = null;
    try { beacon = await fetchBeacon(chatId); } catch (e) { beacon = null; }
    const m = beacon && beacon.meta && typeof beacon.meta === 'object' ? beacon.meta : null;
    if (m && typeof m.mp === 'number') {
      const stale = !beacon.fresh && Number(beacon.idleDays) > 0 ? (' · данные ' + Math.round(Number(beacon.idleDays)) + ' дн. назад') : '';
      const wkDisp = Math.max(1, Number(m.wk) || 1);
      const rows = [
        '🗺 NeuroDeck · Королевство (Карта ' + m.mp + ' · Неделя ' + wkDisp + stale + ')',
        '🏰 Города: ' + (Number(m.towns) || 0) + '/4 · 🏴 Логова: ' + (Number(m.lairs) || 0) + '/5',
        '⚔ Армия: ' + (Number(m.pow) || 0) + ' · 💰 Казна: ' + (Number(m.g) || 0) + ' · 👣 Ходы: ' + (Number(m.ap) || 0)
      ];
      if (Number(m.dtw) >= 1) rows.push('🌑 До хода пороков: ' + m.dtw + ' дн.');
      if (beacon.fresh) {
        const lines = cleanBeaconLines(beacon.lines, 2);
        lines.forEach((l) => rows.push(l));
      }
      await api('sendMessage', {
        chat_id: chatId,
        text: rows.join('\n'),
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' })
      });
    } else if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines.length > 0) {
      const lines = cleanBeaconLines(beacon.lines, 2);
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Королевство\n' + lines.join('\n'),
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' })
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Королевство\nСвежей сводки карты пока нет — открой NeuroDeck, чтобы обновить депешу Королевства.',
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' })
      });
    }
  } else if (text === '/week') {
    let beacon = null;
    try { beacon = await fetchBeacon(chatId); } catch (e) { beacon = null; }
    const m = beacon && beacon.meta && typeof beacon.meta === 'object' ? beacon.meta : null;
    if (m && (typeof m.wkDeeds === 'number' || typeof m.streak === 'number' || typeof m.doneToday === 'number')) {
      const stale = !beacon.fresh && Number(beacon.idleDays) > 0 ? (' · ' + Math.round(Number(beacon.idleDays)) + ' дн. назад') : '';
      const rows = ['📊 NeuroDeck · Итоги 7 дней' + stale];
      const todayPart = typeof m.plannedToday === 'number' && m.plannedToday > 0
        ? (' · Сегодня: ' + (Number(m.doneToday) || 0) + '/' + m.plannedToday)
        : '';
      rows.push('✅ Дел за 7 дней: ' + (Number(m.wkDeeds) || 0) + todayPart);
      const chainPart = Number(m.chains) > 0 ? (' · ⛓ Цепочек: ' + m.chains) : '';
      rows.push('🔥 Серия: ' + (Number(m.streak) || 0) + ' дн.' + chainPart);
      if (typeof m.mp === 'number') {
        rows.push('🏴 Карта ' + m.mp + ' · Логова ' + (Number(m.lairs) || 0) + '/5' + (Number(m.dtw) >= 1 ? (' · до хода пороков ' + m.dtw + ' дн.') : ''));
      }
      const isIdle = !beacon.fresh && Number(beacon.idleDays) >= 3;
      if (isIdle) rows.push('⚡ Возвращение: первое дело сегодня даст ×2 хода герою.');
      await api('sendMessage', {
        chat_id: chatId,
        text: rows.join('\n'),
        reply_markup: keyboard(isIdle ? { label: '⚔ Вернуться в строй', startapp: 'deck' } : { label: '📊 Открыть статистику', startapp: 'stats' })
      });
    } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '📊 NeuroDeck · Итоги 7 дней\n⚡ Перерыв ' + Math.round(Number(beacon.idleDays)) + ' дн.: первое дело сегодня даст ×2 хода герою.',
        reply_markup: keyboard({ label: '⚔ Вернуться в строй', startapp: 'deck' })
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: '📊 NeuroDeck · Итоги 7 дней\nОткрой NeuroDeck, чтобы синхронизировать статистику недели и увидеть 30-дневную матрицу паттернов.',
        reply_markup: keyboard({ label: '📊 Открыть статистику', startapp: 'stats' })
      });
    }
  } else if (text === '/status') {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    const state = cur.mode === 'off' ? '🔕 ВЫКЛ' : '🔔 ВКЛ (' + (cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день') + ', ' + hhmm(cur) + ' МСК)';
    let extra = '';
    try {
      const beacon = await fetchBeacon(chatId);
      if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines[0]) {
        const line0 = String(beacon.lines[0] || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (line0) extra = '\n🗺 ' + line0;
      }
    } catch (e) {}
    await api('sendMessage', { chat_id: chatId, text: 'Напоминания: ' + state + '. /today — сводка дня, /help — все команды.' + extra, reply_markup: kb });
  } else if (text === '/beta3 on' || text === '/beta3 off' || text === '/beta3') {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    if (text === '/beta3 on' || text === '/beta3 off') {
      if (text === '/beta3 on') cur.c3 = true; else delete cur.c3;
      db[chatId] = cur;
      saveChats(db);
    }
    await api('sendMessage', { chat_id: chatId, text: 'Воскресная строка про тени пороков ' + (cur.c3 ? 'включена' : 'выключена') + '. /beta3 on | off.', reply_markup: kb });
  } else if (text === '/help') {
    await api('sendMessage', { chat_id: chatId, text: HELP_TEXT, reply_markup: kb });
  }
  // прочие сообщения и неизвестные команды — молча (контракт QA-теста)
}

async function pollOnce(offset, opts) {
  const sleepMs = (opts && opts.sleepMs) || 5000;
  for (;;) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 50 });
      if (Array.isArray(updates)) {
        for (const u of updates) {
          if (!u || typeof u.update_id !== 'number') continue;
          offset = u.update_id + 1;
          if (u.message && u.message.text) await handleMessage(u.message).catch((e) => console.error('[bot] msg:', e.message));
        }
      }
      return offset;
    } catch (e) {
      console.error('[bot] poll:', e.message);
      await new Promise((r) => setTimeout(r, sleepMs));
    }
  }
}
async function pollLoop() {
  let offset = 0;
  for (;;) offset = await pollOnce(offset);
}

async function main() {
  const me = await api('getMe');
  console.log('[bot] запущен как @' + me.username + ' | режимы: daily/sunday/off, время настраивается /start ЧЧ:МСК | webapp: ' + WEBAPP_URL + (TG_LINK ? '' : ' | hint: задай NEURODECK_TG_LINK после BotFather /newapp для контекстных кнопок'));
  setInterval(() => schedulerTick().catch((e) => console.error('[bot] tick:', e.message)), 30 * 1000);
  pollLoop();
}
if (require.main === module) {
  main().catch((e) => { console.error('[bot] fatal:', e.message); process.exit(1); });
}
module.exports = { loadChats, saveChats, isPermanentSendError, mskParts, schedulerTick, handleMessage, normalizeCommand, pollOnce, setApiForTests, setBeaconFetcherForTests, fetchBeacon, socks5Connect, _resetForTests, normEntry, parseHHMM, REMIND_HOUR, REMIND_MIN };
