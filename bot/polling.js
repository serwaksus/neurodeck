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
const crypto = require('crypto');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const API_HOST = 'api.telegram.org';
const PROXY = process.env.TELEGRAM_PROXY || 'socks5h://127.0.0.1:1080'; // xray SOCKS5 (VPS в РФ: прямой выход к TG заблокирован)
const SOCKS_PORT = (() => {
  try { return parseInt(new URL(PROXY).port, 10) || 1080; } catch (_) { return 1080; }
})();
const DATA_DIR = process.env.ND_BOT_DATA_DIR || path.join(__dirname, 'data'); // QA-6: песочница для юнит-тестов (контракт draft-теста)
const CHATS_FILE = path.join(DATA_DIR, 'chats.json');
const OFFSET_FILE = path.join(DATA_DIR, 'offset.json');
const WEBAPP_URL = process.env.NEURODECK_WEBAPP_URL || 'https://serwaksus.github.io/neurodeck/';
// Прямая ссылка на Mini App после BotFather /newapp (https://t.me/<bot>/<app>):
// тогда напоминание получает вторую кнопку с контекстом (startapp=strongholds).
const TG_LINK = process.env.NEURODECK_TG_LINK || '';
const BEACON_URL = (process.env.ND_BEACON_URL || '').replace(/\/+$/, '');
const BEACON_SECRET = process.env.ND_AI_BEACON_SECRET || '';
const REMIND_HOUR = 21, REMIND_MIN = 30; // дефолт, МСК
const FIRE_WINDOW_MIN = 5;    // штатное окно срабатывания
const CATCHUP_MIN = 120;      // бот молчал ≤2 ч — догоняем пропущенное
const MAX_SEND_ATTEMPTS_DAY = 5;

if (!TOKEN) {
  console.error('[bot] TELEGRAM_BOT_TOKEN не задан. Запуск: TELEGRAM_BOT_TOKEN=xxx node polling.js');
  process.exit(1);
}

let lastGoodChats = null;
let lastCorruptHash = '';
let botUsername = '';
let shuttingDown = false;
let globalRetryAfterUntil = 0;
const sendRetryState = new Map();

// --- chats.json v2: { "<chatId>": { mode, hour, minute, lastFire } } ---
// Легаси v1 читается на лету: true → daily 21:30, false → off.
function loadChats() {
  let raw;
  try {
    raw = fs.readFileSync(CHATS_FILE, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return {}; // файла нет — подписчиков нет
    console.error('[bot] loadChats FS error:', e && e.code, e && e.message);
    if (lastGoodChats) return JSON.parse(JSON.stringify(lastGoodChats));
    throw e;
  }
  try {
    const db = JSON.parse(raw);
    if (db && typeof db === 'object' && !Array.isArray(db)) {
      lastCorruptHash = '';
      lastGoodChats = JSON.parse(JSON.stringify(db));
      return db;
    }
    throw new Error('chats.json не объект');
  } catch (e) {
    // Битый файл не считаем пустым: иначе следующая запись молча сотрёт все подписки.
    // Сохраняем улику рядом (с дедупликацией по хешу содержимого) и пробуем последнюю хорошую копию.
    console.error('[bot] chats.json повреждён:', e.message);
    const rawHash = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
    if (rawHash !== lastCorruptHash) {
      lastCorruptHash = rawHash;
      try { fs.writeFileSync(CHATS_FILE + '.corrupt-' + Date.now(), raw, { encoding: 'utf8', mode: 0o600 }); } catch (e2) {}
    }
    try {
      const bak = JSON.parse(fs.readFileSync(CHATS_FILE + '.bak', 'utf8'));
      if (bak && typeof bak === 'object' && !Array.isArray(bak)) { console.error('[bot] восстановлено из chats.json.bak'); return bak; }
    } catch (e3) {}
    if (lastGoodChats) return JSON.parse(JSON.stringify(lastGoodChats));
    return {};
  }
}
// Атомарная запись: tmp + rename — падение посреди записи не оставляет битый chats.json.
// Перед заменой текущий файл попадает в .bak ТОЛЬКО если он парсится как валидный JSON-объект.
function saveChats(db) {
  const tmp = CHATS_FILE + '.tmp-' + process.pid;
  const bakTmp = CHATS_FILE + '.bak.tmp-' + process.pid;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(db), { encoding: 'utf8', mode: 0o600 });
    try {
      const existingRaw = fs.readFileSync(CHATS_FILE, 'utf8');
      const parsedExisting = JSON.parse(existingRaw);
      if (parsedExisting && typeof parsedExisting === 'object' && !Array.isArray(parsedExisting)) {
        fs.writeFileSync(bakTmp, existingRaw, { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(bakTmp, CHATS_FILE + '.bak');
        fs.chmodSync(CHATS_FILE + '.bak', 0o600);
      }
    } catch (e) {
      try { fs.unlinkSync(bakTmp); } catch (_) {}
    }
    fs.renameSync(tmp, CHATS_FILE);
    lastGoodChats = JSON.parse(JSON.stringify(db));
    lastCorruptHash = '';
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) {}
    try { fs.unlinkSync(bakTmp); } catch (e3) {}
    console.error('[bot] saveChats:', e.message);
  }
}
function loadOffset() {
  try {
    const parsed = JSON.parse(fs.readFileSync(OFFSET_FILE, 'utf8'));
    if (parsed && Number.isInteger(parsed.offset) && parsed.offset >= 0) return parsed.offset;
  } catch (e) {}
  return 0;
}
function saveOffset(offset) {
  if (!Number.isInteger(offset) || offset < 0) return;
  const tmp = OFFSET_FILE + '.tmp-' + process.pid;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify({ offset }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, OFFSET_FILE);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
  }
}
function clampInt(v, lo, hi, dflt) {
  if (v === null || v === undefined || typeof v === 'boolean') return dflt;
  if (typeof v === 'string' && v.trim() === '') return dflt;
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
    if (v.tzOffsetMin !== undefined && v.tzOffsetMin !== null) {
      const tz = clampInt(v.tzOffsetMin, -720, 840, 180);
      if (tz !== 180) out.tzOffsetMin = tz;
    }
    if (v.lang === 'en') out.lang = 'en';
    if (v.frontDigest === true) out.frontDigest = true;
    return out;
  }
  if (v === true) return { mode: 'daily', hour: REMIND_HOUR, minute: REMIND_MIN, lastFire: '' };
  return { mode: 'off', hour: REMIND_HOUR, minute: REMIND_MIN, lastFire: '' };
}
function parseTzArg(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'msk' || s === 'мск') return 180;
  if (s === 'utc' || s === 'gmt' || s === '0') return 0;
  const m = /^(?:utc|gmt)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const hh = parseInt(m[2], 10);
  const mm = m[3] ? parseInt(m[3], 10) : 0;
  if (hh > 14 || mm > 59) return null;
  const total = sign * (hh * 60 + mm);
  return (total >= -720 && total <= 840) ? total : null;
}
function formatTzLabel(tzOffsetMin, lang) {
  const off = (typeof tzOffsetMin === 'number' && Number.isFinite(tzOffsetMin)) ? tzOffsetMin : 180;
  if (off === 180) return lang === 'en' ? 'UTC+3 (MSK)' : 'МСК';
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const hh = Math.floor(abs / 60), mm = abs % 60;
  return 'UTC' + sign + hh + (mm ? (':' + String(mm).padStart(2, '0')) : '');
}
function partsInOffset(now, tzOffsetMin) {
  const off = (typeof tzOffsetMin === 'number' && Number.isFinite(tzOffsetMin)) ? tzOffsetMin : 180;
  if (off === 180) return mskParts(now);
  const shifted = new Date(now + off * 60000);
  const y = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return {
    key: `${y}-${mo}-${d}`,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    dow: dows[shifted.getUTCDay()]
  };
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
    const proxyHost = (u.hostname || '127.0.0.1').replace(/^\[|\]$/g, '');
    const sock = net.connect({ host: proxyHost, port: parseInt(u.port, 10) || SOCKS_PORT });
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
        try {
          const json = JSON.parse(data);
          if (json.ok) done(null, json.result);
          else {
            const err = new Error(method + ': ' + (json.description || res.statusCode));
            err.errorCode = Number(json.error_code) || res.statusCode || 0;
            const ra = json.parameters && Number(json.parameters.retry_after);
            if (Number.isFinite(ra) && ra > 0) err.retryAfter = Math.ceil(ra);
            done(err);
          }
        } catch (e) {
          const err = new Error(method + ': плохой ответ ' + res.statusCode);
          err.errorCode = res.statusCode || 0;
          done(err);
        }
      });
    });
    req.on('error', (e) => done(e));
    // Без таймаута «молчащий» прокси вешает pollLoop навсегда, а systemd видит живой процесс.
    req.setTimeout(timeoutMs, () => req.destroy(new Error(method + ': http timeout')));
    req.end(payload);
  });
};
const defaultApi = api;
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

function isGroupChat(chatOrId) {
  if (chatOrId && typeof chatOrId === 'object') {
    if (chatOrId.type && chatOrId.type !== 'private') return true;
    if (chatOrId.id != null) return /^-\d+$/.test(String(chatOrId.id).trim());
    return false;
  }
  return /^-\d+$/.test(String(chatOrId || '').trim());
}
function webAppButton(isGroup) {
  if (isGroup) return { text: '⚔ Открыть NeuroDeck', url: TG_LINK || WEBAPP_URL };
  return { text: '⚔ Открыть NeuroDeck', web_app: { url: WEBAPP_URL } };
}
function keyboard(ctx, isGroup) {
  const rows = [[webAppButton(isGroup)]];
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
    let req = null;
    let hardTimer = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
      resolve(v);
    };
    hardTimer = setTimeout(() => {
      try { if (req && !req.destroyed) req.destroy(); } catch (_) {}
      finish(null);
    }, 2500);
    try {
      req = mod.get(target, { headers, timeout: 1500 }, (res) => {
        if (res.statusCode !== 200) {
          if (res.statusCode === 401 || res.statusCode === 403 || res.statusCode >= 500) {
            console.warn('[bot] fetchBeacon HTTP ' + res.statusCode + ' (проверь ND_AI_BEACON_SECRET / nd-ai-proxy)');
          }
          res.resume();
          return finish(null);
        }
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

let fetchSocialFront = function defaultFetchSocialFront() {
  return new Promise((resolve) => {
    const base = String(process.env.NEURODECK_AI_URL || 'http://127.0.0.1:8096').replace(/\/+$/, '');
    const target = base + '/v1/social/front';
    const mod = target.startsWith('https:') ? https : http;
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    try {
      const req = mod.get(target, { timeout: 1500 }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return finish(null); }
        const chunks = [];
        let bytes = 0;
        res.on('data', (c) => { bytes += c.length; if (bytes > 8192) { req.destroy(); return finish(null); } chunks.push(c); });
        res.on('error', () => finish(null));
        res.on('end', () => { try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (_) { finish(null); } });
      });
      req.on('timeout', () => { req.destroy(); finish(null); });
      req.on('error', () => finish(null));
    } catch (_) { finish(null); }
  });
};
function setSocialFrontFetcherForTests(fn) { fetchSocialFront = fn; }

async function sendReminder(chatId, mode, c3Sunday, opts) {
  const siege = mode === 'sunday';
  const groupChat = isGroupChat(chatId);
  const en = Boolean(opts && opts.lang === 'en');
  const wantFront = Boolean(opts && opts.frontDigest);
  let beacon = null;
  try { beacon = await fetchBeacon(chatId); } catch (e) { beacon = null; }
  const c3Tail = c3Sunday ? (en ? '\n\n🕯 Vice shadows grow on misses: complete deeds or mark an honest skip (✕) to soften Monday\'s march.' : C3_TEXT) : '';
  let frontTail = '';
  if (wantFront) {
    try {
      const fr = await fetchSocialFront();
      if (fr && fr.goal && typeof fr.goal.current === 'number' && typeof fr.goal.target === 'number') {
        const title = en ? (fr.titleEn || 'Shared Front') : (fr.titleRu || 'Общий фронт');
        frontTail = en
          ? `\n🤝 ${title}: ${fr.goal.current}/${fr.goal.target} (${fr.goal.participants || 0} wardens)`
          : `\n🤝 ${title}: ${fr.goal.current}/${fr.goal.target} (стражей: ${fr.goal.participants || 0})`;
      }
    } catch (_) {}
  }
  const baseDef = en
    ? (siege ? '🌑 NeuroDeck: Vices march tomorrow! Check your Kingdom defenses and close today\'s deeds.' : '⚔ NeuroDeck · Time to seal today\'s deeds and spend hero moves in the Kingdom.')
    : (siege ? SIEGE_TEXT : REMINDER_TEXT);
  let text = baseDef + c3Tail + frontTail;
  let ctx = siege ? { label: en ? '🗺 Open Kingdom' : '🗺 В Королевство', startapp: 'strongholds' } : null;
  if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines.length > 0) {
    const cleanLines = beacon.lines.slice(0, 2)
      .map((s) => String(s || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90))
      .filter(Boolean);
    if (cleanLines.length > 0) {
      const head = en
        ? (siege ? '🌑 NeuroDeck: Vices march tomorrow!' : '🗺 NeuroDeck · Crown Dispatch')
        : (siege ? '🌑 NeuroDeck: завтра ходят пороки!' : '🗺 NeuroDeck · Депеша Короны');
      text = head + '\n' + cleanLines.join('\n') + c3Tail + frontTail;
      ctx = { label: en ? '🗺 Open Kingdom' : '🗺 В Королевство', startapp: 'strongholds' };
    }
  } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
    const head = en
      ? (siege ? '🌑 NeuroDeck: Vices march tomorrow!' : '🗺 NeuroDeck')
      : (siege ? '🌑 NeuroDeck: завтра ходят пороки!' : '🗺 NeuroDeck');
    text = head + (en ? '\n⚡ Return bonus: your first deed today grants ×2 hero moves.' : '\n⚡ Возвращение: первое дело сегодня даст ×2 хода герою — города ждут приказа.') + c3Tail + frontTail;
    ctx = { label: en ? '⚔ Return to Deck' : '⚔ Вернуться в строй', startapp: 'deck' };
  }
  await api('sendMessage', {
    chat_id: chatId,
    text,
    reply_markup: keyboard(ctx, groupChat)
  });
}

function _resetForTests() {
  lastGoodChats = null;
  lastCorruptHash = '';
  botUsername = '';
  shuttingDown = false;
  globalRetryAfterUntil = 0;
  sendRetryState.clear();
}
function setBotUsernameForTests(name) { botUsername = String(name || '').trim(); }

// Постоянный отказ доставки: пользователь заблокировал бота / чат удалён / группа не поддерживает отправку — повторять бессмысленно.
// Решаем только по описанию ошибки из JSON-ответа Telegram: голый HTTP 403 без JSON (заглушка прокси,
// блокировка) — сбой канала, а не отказ пользователя; иначе один такой тик выключил бы напоминания всем.
function isPermanentSendError(err) {
  return /forbidden: bot was blocked|forbidden: user is deactivated|forbidden: bot was kicked|forbidden: bot can't initiate|chat not found|button_type_invalid|bot is not a member|group chat was deleted|upgraded to a supergroup|have no rights to send a message|not enough rights to send/i.test(String(err && err.message || err));
}

let tickRunning = false; // setInterval не должен запускать второй тик поверх идущего (дубли рассылки)
async function schedulerTick(now = Date.now()) {
  if (tickRunning || shuttingDown) return;
  if (globalRetryAfterUntil && now < globalRetryAfterUntil) return;
  tickRunning = true;
  try {
    const p = mskParts(now);
    const minutesNow = p.hour * 60 + p.minute;
    let initialDb;
    try { initialDb = loadChats(); } catch (e) { return; }
    const ids = Object.keys(initialDb);
    let sent = 0;
    for (const id of ids) {
      if (shuttingDown) break;
      if (globalRetryAfterUntil && now < globalRetryAfterUntil) break;
      // Свежая запись на КАЖДЫЙ чат: /stop, пришедший во время предыдущих отправок, обязан сработать.
      let db0;
      try { db0 = loadChats(); } catch (e) { break; }
      if (!Object.prototype.hasOwnProperty.call(db0, id)) continue;
      const e = normEntry(db0[id]);
      if (e.mode === 'off') continue;
      const uP = partsInOffset(now, e.tzOffsetMin);
      const uMinNow = uP.hour * 60 + uP.minute;
      const target = e.hour * 60 + e.minute;
      const diffMin = (uMinNow - target + 1440) % 1440;
      const wrappedPrevDay = uMinNow < target && diffMin < CATCHUP_MIN;
      const fireDayKey = wrappedPrevDay ? partsInOffset(now - diffMin * 60000, e.tzOffsetMin).key : uP.key;
      const fireDow = wrappedPrevDay ? partsInOffset(now - diffMin * 60000, e.tzOffsetMin).dow : uP.dow;
      if (e.mode === 'sunday' && fireDow !== 'Sun') continue;
      const inWindow = diffMin >= 0 && diffMin < FIRE_WINDOW_MIN;
      const catchup = diffMin >= FIRE_WINDOW_MIN && diffMin < CATCHUP_MIN; // бот был мёртв в окне (включая переход через полночь)
      if ((!inWindow && !catchup) || e.lastFire === fireDayKey) continue;
      const rs = sendRetryState.get(id);
      if (rs && rs.day === fireDayKey) {
        if (rs.attempts >= MAX_SEND_ATTEMPTS_DAY || now < rs.nextRetryAt) continue;
      }
      if (sent > 0 && api === defaultApi) {
        await new Promise((r) => setTimeout(r, 40));
      }
      try {
        await sendReminder(id, e.mode, e.c3 === true && fireDow === 'Sun', {
          lang: e.lang || 'ru',
          frontDigest: e.frontDigest === true && fireDow === 'Sun'
        });
        sendRetryState.delete(id);
        // Пишем ТОЛЬКО если пользователь не поменял режим/время во время отправки (защита от гонки /start ЧЧ:ММ).
        const db1 = loadChats();
        if (Object.prototype.hasOwnProperty.call(db1, id)) {
          const cur = normEntry(db1[id]);
          if (cur.mode === e.mode && cur.hour === e.hour && cur.minute === e.minute) {
            cur.lastFire = fireDayKey;
            db1[id] = cur;
            saveChats(db1);
          }
        }
        sent++;
      } catch (err) {
        console.error('[bot] reminder ->', id, err.message);
        if (isPermanentSendError(err)) {
          sendRetryState.delete(id);
          const db2 = loadChats();
          if (Object.prototype.hasOwnProperty.call(db2, id)) { const cur = normEntry(db2[id]); cur.mode = 'off'; db2[id] = cur; saveChats(db2); }
          console.error('[bot] чат', id, 'недоступен — напоминания выключены');
        } else if (err && Number.isFinite(err.retryAfter) && err.retryAfter > 0) {
          globalRetryAfterUntil = Math.max(globalRetryAfterUntil, now + Math.min(300, err.retryAfter) * 1000);
          break;
        } else {
          const prevAttempts = (rs && rs.day === fireDayKey) ? rs.attempts : 0;
          const nextAttempts = prevAttempts + 1;
          const backoffMs = Math.min(30 * 60 * 1000, Math.pow(2, nextAttempts) * 60 * 1000);
          sendRetryState.set(id, { day: fireDayKey, attempts: nextAttempts, nextRetryAt: now + backoffMs });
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
  '/tz +3 | -5 | msk — часовой пояс напоминаний',
  '/lang ru | en — язык бота (RU / EN)',
  '/front on | off — воскресная строка «Общего фронта»',
  '/beta3 on | off — воскресная строка-подсказка про тени пороков'
].join('\n');
const HELP_TEXT_EN = [
  '🗺 NeuroDeck — Reminders & Dispatches.',
  '/start — daily reminder at 21:30',
  '/start daily | sunday | off — daily / Sunday before vices march / off',
  '/start HH:MM — set reminder time (e.g. /start 20:00)',
  '/tz +3 | -5 | UTC+2 | msk — set your timezone',
  '/lang ru | en — switch bot language',
  '/front on | off — optional Sunday Shared Front digest',
  '/today · /week · /kingdom · /status · /stop'
].join('\n');

function normalizeCommand(rawText, knownUser) {
  const t = String(rawText || '').trim();
  // Telegram appends @BotUsername to menu/group commands: "/today@NeuroDeckBot" -> "/today"
  // Если имя бота известно (getMe), чужие команды @OtherBot не перехватываем.
  const m = /^(\/[a-z0-9_]+)@([a-z0-9_]{3,64})(?=\s|$)/i.exec(t);
  if (!m) return t;
  const expected = String(knownUser !== undefined ? knownUser : botUsername || '').trim().toLowerCase();
  if (expected && m[2].toLowerCase() !== expected) return t;
  return m[1] + t.slice(m[0].length);
}

function cleanBeaconLines(lines, limit) {
  if (!Array.isArray(lines)) return [];
  return lines.slice(0, limit || 2)
    .map((s) => String(s || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90))
    .filter(Boolean);
}

async function saveAndReply(chatId, prevHad, prevVal, db, msgPayload) {
  saveChats(db);
  try {
    await api('sendMessage', msgPayload);
  } catch (err) {
    if (isPermanentSendError(err)) {
      try {
        const curDb = loadChats();
        if (prevHad) curDb[chatId] = prevVal;
        else delete curDb[chatId];
        saveChats(curDb);
      } catch (_) {}
    }
    throw err;
  }
}

async function handleMessage(msg) {
  if (!msg || !msg.chat || msg.chat.id == null) return;
  const chatId = String(msg.chat.id);
  const groupChat = isGroupChat(msg.chat);
  const text = normalizeCommand(msg.text);
  const kb = { inline_keyboard: [[webAppButton(groupChat)]] };
  if (text === '/start' || text.startsWith('/start ')) {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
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
      const modeLbl = cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день';
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: '🔔 Напоминание: ' + modeLbl + ' в ' + hhmm(cur) + ' МСК.', reply_markup: kb });
    } else if (arg === 'daily' || arg === 'sunday' || arg === 'off') {
      cur.mode = arg;
      cur.lastFire = ''; // смена режима — разрешаем немедленное подтверждение доставки по новому режиму
      db[chatId] = cur;
      const says = {
        daily: '🔔 Напоминание каждый день в ' + hhmm(cur) + ' МСК включено.',
        sunday: '🌑 Буду писать только по воскресеньям — перед ходом пороков, в ' + hhmm(cur) + ' МСК.',
        off: '🔕 Напоминания выключены. /start — включить обратно.'
      };
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: says[arg], reply_markup: kb });
    } else if (parseHHMM(arg)) {
      const t = parseHHMM(arg);
      cur.hour = t.h;
      cur.minute = t.m;
      if (cur.mode === 'off') cur.mode = 'daily';
      cur.lastFire = '';
      db[chatId] = cur;
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: '⏰ Время напоминания: ' + hhmm(cur) + ' МСК (режим: ' + (cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день') + ').', reply_markup: kb });
    } else if (!arg) {
      cur.mode = 'daily';
      cur.lastFire = '';
      db[chatId] = cur;
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: '🔔 Подписка включена: напоминание каждый день в ' + hhmm(cur) + ' МСК.\n\n' + HELP_TEXT, reply_markup: kb });
    } else {
      await api('sendMessage', { chat_id: chatId, text: 'Неверный формат аргументов /start. Пример: /start 20:00, /start sunday 19:30, /start off.\n\n' + HELP_TEXT, reply_markup: kb });
    }
  } else if (text === '/stop') {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
    const cur = normEntry(db[chatId]);
    cur.mode = 'off';
    db[chatId] = cur;
    await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: '🔕 Напоминания выключены. /start — включить обратно.', reply_markup: kb });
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
      await api('sendMessage', { chat_id: chatId, text: out, reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' }, groupChat) });
    } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Возвращение\n⚡ Перерыв ' + Math.round(Number(beacon.idleDays)) + ' дн.: первое дело сегодня даст ×2 хода герою — города ждут приказа.',
        reply_markup: keyboard({ label: '⚔ Вернуться в строй', startapp: 'deck' }, groupChat)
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
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' }, groupChat)
      });
    } else if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines.length > 0) {
      const lines = cleanBeaconLines(beacon.lines, 2);
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Королевство\n' + lines.join('\n'),
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' }, groupChat)
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🗺 NeuroDeck · Королевство\nСвежей сводки карты пока нет — открой NeuroDeck, чтобы обновить депешу Королевства.',
        reply_markup: keyboard({ label: '🗺 В Королевство', startapp: 'strongholds' }, groupChat)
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
        reply_markup: keyboard(isIdle ? { label: '⚔ Вернуться в строй', startapp: 'deck' } : { label: '📊 Открыть статистику', startapp: 'stats' }, groupChat)
      });
    } else if (beacon && !beacon.fresh && Number(beacon.idleDays) >= 3) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '📊 NeuroDeck · Итоги 7 дней\n⚡ Перерыв ' + Math.round(Number(beacon.idleDays)) + ' дн.: первое дело сегодня даст ×2 хода герою.',
        reply_markup: keyboard({ label: '⚔ Вернуться в строй', startapp: 'deck' }, groupChat)
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: '📊 NeuroDeck · Итоги 7 дней\nОткрой NeuroDeck, чтобы синхронизировать статистику недели и увидеть 30-дневную матрицу паттернов.',
        reply_markup: keyboard({ label: '📊 Открыть статистику', startapp: 'stats' }, groupChat)
      });
    }
  } else if (text === '/status') {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    const en = cur.lang === 'en';
    const tzLbl = formatTzLabel(cur.tzOffsetMin, cur.lang);
    const state = cur.mode === 'off'
      ? (en ? '🔕 OFF' : '🔕 ВЫКЛ')
      : (en
        ? ('🔔 ON (' + (cur.mode === 'sunday' ? 'Sundays' : 'daily') + ', ' + hhmm(cur) + ' ' + tzLbl + ')')
        : ('🔔 ВКЛ (' + (cur.mode === 'sunday' ? 'по воскресеньям' : 'каждый день') + ', ' + hhmm(cur) + ' ' + tzLbl + ')'));
    let extra = '';
    try {
      const beacon = await fetchBeacon(chatId);
      if (beacon && beacon.fresh && Array.isArray(beacon.lines) && beacon.lines[0]) {
        const line0 = String(beacon.lines[0] || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (line0) extra = '\n🗺 ' + line0;
      }
    } catch (e) {}
    const statusTxt = en
      ? ('Reminders: ' + state + '. /today — dispatch, /help — all commands.' + extra)
      : ('Напоминания: ' + state + '. /today — сводка дня, /help — все команды.' + extra);
    await api('sendMessage', { chat_id: chatId, text: statusTxt, reply_markup: kb });
  } else if (text === '/tz' || text.startsWith('/tz ')) {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
    const cur = normEntry(db[chatId]);
    const en = cur.lang === 'en';
    const arg = text.slice(3).trim();
    if (!arg) {
      const lbl = formatTzLabel(cur.tzOffsetMin, cur.lang);
      await api('sendMessage', { chat_id: chatId, text: en ? `🌐 Timezone: ${lbl}. Example: /tz +2, /tz -5, /tz msk.` : `🌐 Часовой пояс: ${lbl}. Пример: /tz +2, /tz -5, /tz msk.`, reply_markup: kb });
    } else {
      const parsedTz = parseTzArg(arg);
      if (parsedTz === null) {
        await api('sendMessage', { chat_id: chatId, text: en ? 'Invalid timezone. Use /tz +2, /tz -5, /tz UTC+5:30 or /tz msk.' : 'Неверный формат. Используй /tz +2, /tz -5, /tz UTC+5:30 или /tz msk.', reply_markup: kb });
      } else {
        if (parsedTz === 180) delete cur.tzOffsetMin; else cur.tzOffsetMin = parsedTz;
        cur.lastFire = '';
        db[chatId] = cur;
        const lbl = formatTzLabel(cur.tzOffsetMin, cur.lang);
        await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: en ? `🌐 Timezone set to ${lbl} (${hhmm(cur)}).` : `🌐 Часовой пояс установлен: ${lbl} (${hhmm(cur)}).`, reply_markup: kb });
      }
    }
  } else if (text === '/lang' || text.startsWith('/lang ')) {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
    const cur = normEntry(db[chatId]);
    const arg = text.slice(5).trim().toLowerCase();
    if (arg === 'en' || arg === 'ru') {
      if (arg === 'en') cur.lang = 'en'; else delete cur.lang;
      db[chatId] = cur;
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: arg === 'en' ? '🌐 Language switched to English.' : '🌐 Язык переключён на русский.', reply_markup: kb });
    } else {
      await api('sendMessage', { chat_id: chatId, text: '🌐 /lang ru | /lang en', reply_markup: kb });
    }
  } else if (text === '/front' || text === '/front on' || text === '/front off') {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
    const cur = normEntry(db[chatId]);
    const en = cur.lang === 'en';
    if (text === '/front on' || text === '/front off') {
      const on = text === '/front on';
      if (on) cur.frontDigest = true; else delete cur.frontDigest;
      db[chatId] = cur;
      await saveAndReply(chatId, prevHad, prevVal, db, { chat_id: chatId, text: en ? `🤝 Sunday Shared Front digest: ${on ? 'ON' : 'OFF'}.` : `🤝 Воскресная строка «Общего фронта»: ${on ? 'ВКЛ' : 'ВЫКЛ'}.`, reply_markup: kb });
    } else {
      await api('sendMessage', { chat_id: chatId, text: en ? `🤝 Shared Front digest is ${cur.frontDigest ? 'ON' : 'OFF'}. /front on | off` : `🤝 «Общий фронт» в воскресенье: ${cur.frontDigest ? 'ВКЛ' : 'ВЫКЛ'}. /front on | off`, reply_markup: kb });
    }
  } else if (text === '/beta3 on' || text === '/beta3 off' || text === '/beta3') {
    const db = loadChats();
    const prevHad = Object.prototype.hasOwnProperty.call(db, chatId);
    const prevVal = prevHad ? db[chatId] : undefined;
    const cur = normEntry(db[chatId]);
    const replyPayload = { chat_id: chatId, text: 'Воскресная строка про тени пороков ' + ((text === '/beta3 on' ? true : (text === '/beta3 off' ? false : cur.c3)) ? 'включена' : 'выключена') + '. /beta3 on | off.', reply_markup: kb };
    if (text === '/beta3 on' || text === '/beta3 off') {
      if (text === '/beta3 on') cur.c3 = true; else delete cur.c3;
      db[chatId] = cur;
      await saveAndReply(chatId, prevHad, prevVal, db, replyPayload);
    } else {
      await api('sendMessage', replyPayload);
    }
  } else if (text === '/help') {
    const db = loadChats();
    const cur = normEntry(db[chatId]);
    await api('sendMessage', { chat_id: chatId, text: cur.lang === 'en' ? HELP_TEXT_EN : HELP_TEXT, reply_markup: kb });
  }
  // прочие сообщения и неизвестные команды — молча (контракт QA-теста)
}

async function pollOnce(offset, opts) {
  const sleepMs = (opts && opts.sleepMs) || 5000;
  const persistOffset = !(opts && opts.persistOffset === false);
  for (;;) {
    if (shuttingDown) return offset;
    try {
      const updates = await api('getUpdates', { offset, timeout: 50, limit: 50, allowed_updates: ['message'] });
      let advanced = false;
      if (Array.isArray(updates)) {
        for (const u of updates) {
          if (!u || !Number.isInteger(u.update_id) || u.update_id < 0) continue;
          if (u.update_id + 1 > offset) {
            offset = u.update_id + 1;
            advanced = true;
          }
          if (u.message && u.message.text) await handleMessage(u.message).catch((e) => console.error('[bot] msg:', e.message));
        }
      }
      if (advanced && persistOffset) saveOffset(offset);
      return offset;
    } catch (e) {
      console.error('[bot] poll:', e.message);
      if (shuttingDown) return offset;
      const waitMs = (e && Number.isFinite(e.retryAfter) && e.retryAfter > 0)
        ? Math.min(300000, Math.ceil(e.retryAfter * 1000))
        : sleepMs;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}
async function pollLoop(initialOffset) {
  let offset = Number.isInteger(initialOffset) && initialOffset >= 0 ? initialOffset : loadOffset();
  while (!shuttingDown) offset = await pollOnce(offset);
  saveOffset(offset);
}

async function main() {
  const me = await api('getMe');
  botUsername = String((me && me.username) || '').trim();
  console.log('[bot] запущен как @' + botUsername + ' | режимы: daily/sunday/off, время настраивается /start ЧЧ:МСК | webapp: ' + WEBAPP_URL + (TG_LINK ? '' : ' | hint: задай NEURODECK_TG_LINK после BotFather /newapp для контекстных кнопок'));
  const tickTimer = setInterval(() => schedulerTick().catch((e) => console.error('[bot] tick:', e.message)), 30 * 1000);
  const shutdown = (sig) => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(tickTimer);
    console.log('[bot] остановка по сигналу ' + sig);
    const force = setTimeout(() => process.exit(0), 3000);
    if (typeof force.unref === 'function') force.unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  await pollLoop(loadOffset());
  process.exit(0);
}
if (require.main === module) {
  main().catch((e) => { console.error('[bot] fatal:', e.message); process.exit(1); });
}
module.exports = { loadChats, saveChats, loadOffset, saveOffset, isPermanentSendError, isGroupChat, mskParts, partsInOffset, parseTzArg, formatTzLabel, schedulerTick, handleMessage, normalizeCommand, setBotUsernameForTests, pollOnce, setApiForTests, setBeaconFetcherForTests, setSocialFrontFetcherForTests, fetchBeacon, socks5Connect, _resetForTests, normEntry, parseHHMM, REMIND_HOUR, REMIND_MIN };
