'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHandler } = require('../service/nd-ai-proxy/server.cjs');

function loadVpsSync(fetchFn) {
    const store = new Map();
    const sandbox = {
        localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k)
        },
        fetch: fetchFn,
        Date, JSON, Object, Array, String, Number, Boolean, Error, Promise
    };
    sandbox.globalThis = sandbox;
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'vps-sync.js'), 'utf8');
    vm.runInNewContext(src, sandbox);
    return { api: sandbox.NDVpsSync, store };
}

test('NDVpsSync client: pair -> claim -> CloudStorage chunked PUT/GET/DELETE round-trip against live handler', async () => {
    const handler = createHandler({ pin: 'test-pin-123456' });
    const server = http.createServer(handler);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const baseUrl = 'http://127.0.0.1:' + server.address().port;
    try {
        const devA = loadVpsSync(globalThis.fetch);
        devA.store.set('nd_vps_sync_url', baseUrl);
        devA.store.set('nd_ai_cfg_v1', JSON.stringify({ pin: 'test-pin-123456' }));

        assert.equal(devA.api.isLinked(), false);
        assert.equal(devA.api.getCloudStorage(), null);

        const paired = await devA.api.createPairCode();
        assert.match(paired.code, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
        assert.equal(devA.api.isLinked(), true);

        const csA = devA.api.getCloudStorage();
        assert.ok(csA);

        // Stage 2 chunks and commit meta (matching pushCloudChunks protocol)
        await new Promise((res, rej) => csA.setItem('nd_v1_0', '{"v":10,', (e) => (e ? rej(e) : res())));
        await new Promise((res, rej) => csA.setItem('nd_v1_1', '"gold":999}', (e) => (e ? rej(e) : res())));
        const metaStr = JSON.stringify({ n: 2, t: 1797260000000, c: 'chk1', id: 's1', sz: 19, p: 'nd_v1_' });
        await new Promise((res, rej) => csA.setItem('nd_meta', metaStr, (e) => (e ? rej(e) : res())));

        // Device B claims code and reads exact meta + both chunks via CloudStorage interface
        const devB = loadVpsSync(globalThis.fetch);
        devB.store.set('nd_vps_sync_url', baseUrl);
        await devB.api.claimPairCode(paired.code);
        assert.equal(devB.api.isLinked(), true);

        const csB = devB.api.getCloudStorage();
        const gotMeta = await new Promise((res, rej) => csB.getItem('nd_meta', (e, v) => (e ? rej(e) : res(v))));
        assert.equal(gotMeta, metaStr);
        const c0 = await new Promise((res, rej) => csB.getItem('nd_v1_0', (e, v) => (e ? rej(e) : res(v))));
        const c1 = await new Promise((res, rej) => csB.getItem('nd_v1_1', (e, v) => (e ? rej(e) : res(v))));
        assert.equal(c0 + c1, '{"v":10,"gold":999}');

        // Delete clears vault
        await new Promise((res, rej) => csB.removeItem('nd_meta', (e) => (e ? rej(e) : res())));
        const emptyMeta = await new Promise((res, rej) => csA.getItem('nd_meta', (e, v) => (e ? rej(e) : res(v))));
        assert.equal(emptyMeta, '');
    } finally {
        await new Promise((r) => server.close(r));
    }
});
