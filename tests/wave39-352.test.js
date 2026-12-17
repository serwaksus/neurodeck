'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const vpsSyncSrc = fs.readFileSync(path.join(ROOT, 'js/vps-sync.js'), 'utf8');
const storageSrc = fs.readFileSync(path.join(ROOT, 'js/storage.js'), 'utf8');

function loadVpsSync(opts) {
  const store = Object.assign({}, (opts && opts.ls) || {});
  const localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const ctx = {
    localStorage,
    fetch: (opts && opts.fetch) || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
    AbortController,
    setTimeout,
    clearTimeout,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Error,
    Promise,
    JSON,
    parseInt,
    Uint8Array,
    TextEncoder,
    TextDecoder,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    crypto: (opts && opts.crypto !== undefined) ? opts.crypto : null
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(vpsSyncSrc, ctx);
  return { api: ctx.NDVpsSync, store };
}

test('W39.1 vps-sync: createPairCode with same token preserves cache/staged & rejects invalid syncToken', async () => {
  const validTok = 'a'.repeat(64);
  let mode = 'info';
  const { api, store } = loadVpsSync({
    ls: { nd_vps_sync_token: validTok },
    fetch: async (url) => {
      if (url.endsWith('/v1/sync/info')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, exists: true, bytes: 4200, updatedAt: 1700000000000, encrypted: true }) };
      }
      if (url.endsWith('/v1/sync/pair') && mode === 'same') {
        return { ok: true, status: 200, json: async () => ({ ok: true, code: 'ABC234', syncToken: validTok, expiresIn: 600 }) };
      }
      if (url.endsWith('/v1/sync/pair') && mode === 'bad') {
        return { ok: true, status: 200, json: async () => ({ ok: true, code: 'XYZ789', syncToken: 'not-64-hex', expiresIn: 600 }) };
      }
      if (url.endsWith('/v1/sync/claim')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, syncToken: 'short-bad' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
  });

  // Populate cache.bytes & cache.updatedAt via fetchSyncInfo and hydrate a chunk via setItem
  await api.fetchSyncInfo();
  const cs = api.getCloudStorage();
  await new Promise((res, rej) => cs.setItem('nd_0', '{"v":14}', (e) => (e ? rej(e) : res())));

  // Re-generating pair code with same token must NOT wipe staged chunk or token
  mode = 'same';
  const paired = await api.createPairCode();
  assert.equal(paired.code, 'ABC-234');
  // Calling setItem(nd_meta) right after createPairCode must still find staged nd_0!
  await new Promise((res, rej) => cs.setItem('nd_meta', JSON.stringify({ n: 1, p: 'nd_', t: 1700000000100 }), (e) => (e ? rej(e) : res())));
  const gotChunk = await new Promise((res) => cs.getItem('nd_0', (_e, v) => res(v)));
  assert.equal(gotChunk, '{"v":14}', 'Repeated createPairCode with same token preserved staged chunk');

  // Invalid syncToken from broken server must reject in both createPairCode and claimPairCode
  mode = 'bad';
  await assert.rejects(() => api.createPairCode(), /bad_pair_response/);
  store.nd_cloud_base = '{"id":"keep"}';
  await assert.rejects(() => api.claimPairCode('ABC-234'), /bad_claim_response/);
  assert.equal(store.nd_cloud_base, '{"id":"keep"}', 'Rejected claimPairCode must not wipe nd_cloud_base');
});

test('W39.2 vps-sync: setItem PUT completion does not clobber newer concurrently staged chunks', async () => {
  const validTok = 'b'.repeat(64);
  let resolvePut, onPutStarted;
  const putStarted = new Promise((r) => { onPutStarted = r; });
  let putCalls = 0;
  const { api } = loadVpsSync({
    ls: { nd_vps_sync_token: validTok },
    fetch: (url, opts) => {
      if (url.endsWith('/v1/sync') && opts.method === 'PUT') {
        putCalls++;
        if (putCalls === 1) {
          return new Promise((r) => {
            resolvePut = () => r({ ok: true, status: 200, json: async () => ({ ok: true, updatedAt: 1000, bytes: 50 }) });
            onPutStarted();
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, updatedAt: 2000, bytes: 60 }) });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
    }
  });

  const cs = api.getCloudStorage();
  // Save #1 stages nd_a_0 and starts PUT (in-flight)
  await new Promise((r) => cs.setItem('nd_a_0', 'save1', r));
  const put1Done = new Promise((res, rej) => cs.setItem('nd_meta', JSON.stringify({ n: 1, p: 'nd_a_', t: 1000 }), (e) => (e ? rej(e) : res())));
  await putStarted;

  // While PUT #1 is in flight, Save #2 stages nd_b_0 (newer prefix)
  await new Promise((r) => cs.setItem('nd_b_0', 'save2', r));

  // Complete PUT #1
  resolvePut();
  await put1Done;

  // Now Save #2 commits nd_meta — its staged nd_b_0 must STILL be intact (not wiped by PUT #1!)
  await new Promise((res, rej) => cs.setItem('nd_meta', JSON.stringify({ n: 1, p: 'nd_b_', t: 2000 }), (e) => (e ? rej(e) : res())));
  const got2 = await new Promise((res) => cs.getItem('nd_b_0', (_e, v) => res(v)));
  assert.equal(got2, 'save2', 'Concurrent newer staged chunk survived earlier PUT completion');
});

test('W39.3 vps-sync: getBaseUrl rejects unsafe schemes (javascript:/http://evil) and allows https + localhost', () => {
  const bad1 = loadVpsSync({ ls: { nd_vps_sync_url: 'javascript:alert(1)' } });
  assert.equal(bad1.api.getBaseUrl(), 'https://mail.finance-uchet.ru/nd-ai');

  const bad2 = loadVpsSync({ ls: { nd_vps_sync_url: 'http://evil.example/nd-ai' } });
  assert.equal(bad2.api.getBaseUrl(), 'https://mail.finance-uchet.ru/nd-ai');

  const okLocal = loadVpsSync({ ls: { nd_vps_sync_url: 'http://127.0.0.1:8096/' } });
  assert.equal(okLocal.api.getBaseUrl(), 'http://127.0.0.1:8096');

  const okHttps = loadVpsSync({ ls: { nd_vps_sync_url: 'https://custom.example.ru/nd-ai/' } });
  assert.equal(okHttps.api.getBaseUrl(), 'https://custom.example.ru/nd-ai');
});

test('W39.4 storage.js: smartCloudSync, syncAfterVpsClaim & IDB recovery abort cleanly when applySyncData returns false (SAVE_FROM_FUTURE)', () => {
  const scStart = storageSrc.indexOf('function smartCloudSync(');
  const scEnd = storageSrc.indexOf('function syncAfterVpsClaim(');
  const scBody = storageSrc.slice(scStart, scEnd);
  assert.match(scBody, /if \(applySyncData\(mg\.merged\) === false\) return;/, 'smartCloudSync 3-way merge guards applySyncData === false before forceCloudSave');

  const vcEnd = storageSrc.indexOf('function updateSyncBadge(');
  const vcBody = storageSrc.slice(scEnd, vcEnd);
  assert.match(vcBody, /if \(applySyncData\(mgClaim\.merged\) === false\) return;/, 'syncAfterVpsClaim 3-way merge guards applySyncData === false before forceCloudSave');

  const lgStart = storageSrc.indexOf('function loadGameState(');
  const lgEnd = storageSrc.indexOf('function tryCloudRecovery(');
  const lgBody = storageSrc.slice(lgStart, lgEnd);
  assert.match(lgBody, /if \(applySyncData\(result\.data\) === false\) return;/, 'IndexedDB recovery guards applySyncData === false before saveGameState');
});

test('W39.5 Version v3.52.0 & SW pin >= 246 contracts', () => {
  const bridge = fs.readFileSync(path.join(ROOT, 'js/native-bridge.js'), 'utf8');
  const cargo = fs.readFileSync(path.join(ROOT, 'src-tauri/Cargo.toml'), 'utf8');
  const tauri = JSON.parse(fs.readFileSync(path.join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const verMatch = bridge.match(/liveCur\s*\|\|\s*'(\d+\.\d+\.\d+)'/);
  assert.ok(verMatch);
  const cmpVer = (a, b) => {
    const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return 0;
  };
  assert.ok(cmpVer(verMatch[1], '3.52.0') >= 0, `APP_VERSION >= 3.52.0 (got ${verMatch[1]})`);
  assert.equal(tauri.version, verMatch[1]);
  assert.ok(cargo.includes(`version = "${verMatch[1]}"`));

  const swPin = Number((sw.match(/nd-shell-v(\d+)/) || [])[1]);
  const htmlPin = Number((html.match(/app\.js\?v=(\d+)/) || [])[1]);
  assert.ok(swPin >= 246, `SW pin >= 246 (got ${swPin})`);
  assert.equal(swPin, htmlPin);
});
