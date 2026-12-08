'use strict';
// Юнит-тесты загрузчика арта js/art.js (Э2.5, контракт SPEC §3):
// — до загрузки манифеста art(id) возвращает '' (безопасный фолбэк);
// — после setManifest возвращает URL с ?h=<hash>, art.img рендерит <img>, art.ready зовёт слушателей;
// — все id, на которые ссылаются js/app.js и js/ui/campaign3.js, реально есть в assets/art/manifest.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const art = require('../js/art.js');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'art', 'manifest.json'), 'utf8'));

test('js/art.js: до загрузки манифеста и после сброса (null) возвращает пустой фолбэк', () => {
    art.setManifest(null);
    assert.equal(art.loaded(), false);
    assert.equal(art('c3-hero-body'), '');
    assert.equal(art.has('c3-hero-body'), false);
    assert.equal(art.meta('c3-hero-body'), null);
    assert.equal(art.img('c3-hero-body', 'cls'), '');
    assert.equal(art.bgUrl('bg-deck'), 'none');
});

test('js/art.js: setManifest включает URL с хешем, art.img экранирует атрибуты, art.ready срабатывает', () => {
    art.setManifest(null);
    let fired = 0;
    art.ready(() => { fired++; });
    assert.equal(fired, 0);

    const ok = art.setManifest(manifest);
    assert.equal(ok, true);
    assert.equal(art.loaded(), true);
    assert.equal(fired, 1);

    // повторная подписка после загрузки срабатывает сразу
    art.ready(() => { fired++; });
    assert.equal(fired, 2);

    const u = art('c3-map');
    assert.match(u, /^assets\/art\/c3-map\.webp\?h=[a-f0-9]+$/);
    assert.equal(art.has('c3-map'), true);
    assert.equal(art.has('nonexistent-id'), false);
    assert.equal(art('nonexistent-id'), '');

    const img = art.img('c3-hero-body', 'c3-hpic', 'Воитель <"1">');
    assert.ok(img.includes('class="nd-art-img c3-hpic"'));
    assert.ok(img.includes('src="' + art('c3-hero-body') + '"'));
    assert.ok(img.includes('alt="Воитель &lt;&quot;1&quot;&gt;"'));
    assert.ok(!img.includes('aria-hidden="true"'));

    const deco = art.img('c3-hero-body', 'c3-hpic');
    assert.ok(deco.includes('alt="" aria-hidden="true"'));
    assert.ok(art.bgUrl('bg-deck').startsWith('url("assets/art/bg-deck.webp?h='));

    art.setManifest(null);
});

test('assets/art/manifest.json: все 148 артов и все ключи, подключённые в UI (app.js + campaign3.js), присутствуют на диске', () => {
    const items = manifest.items || {};
    assert.equal(Object.keys(items).length, 148, 'в манифесте должно быть 148 WebP-артов');
    const required = [
        'bg-deck', 'bg-hero', 'bg-map', 'bg-diary', 'c3-map',
        'evo-1', 'evo-2', 'evo-3', 'evo-4', 'evo-5',
        'stat-str', 'stat-end', 'stat-agi', 'stat-int', 'stat-wil', 'stat-cha',
        'totem-wolf', 'totem-owl', 'totem-bear',
        'relic-swordDiscipline', 'relic-shieldWill', 'relic-amuletFocus', 'relic-ringCharisma',
        'relic-bootsWanderer', 'relic-crownArchon', 'relic-capeShadows', 'relic-chestVirtue', 'relic-ringInsight',
        'c3-hero-body', 'c3-hero-mind', 'c3-hero-spirit', 'c3-hero-ties',
        'c3-vice-sloth', 'c3-vice-distract', 'c3-vice-gloom', 'c3-vice-estrange', 'c3-vice-lord',
        'c3-town-body', 'c3-town-mind', 'c3-town-spirit', 'c3-town-ties',
        'c3-mine-body', 'c3-mine-mind', 'c3-mine-spirit', 'c3-mine-ties',
        'c3-bastion-body', 'c3-bastion-mind', 'c3-bastion-spirit', 'c3-bastion-ties',
        'c3-lair', 'c3-node-obelisk', 'c3-node-camp', 'c3-node-swamp', 'c3-node-shrine',
        'town-view-body', 'town-view-mind', 'town-view-spirit', 'town-view-ties',
        'town-base-body', 'town-base-mind', 'town-base-spirit', 'town-base-ties',
        'unit-t1', 'unit-t2', 'unit-t3', 'unit-t4', 'unit-t5', 'unit-t6', 'unit-t7',
        'tactic-rush', 'tactic-formation', 'tactic-cunning',
        'scene-newmap', 'scene-victory', 'scene-week', 'scene-emptydeck', 'scene-comeback', 'scene-rest', 'scene-lazaret'
    ];
    for (const sp of ['body', 'mind', 'spirit', 'ties']) {
        for (const b of ['th', 'hall', 't2', 't3', 't4', 't5', 't6', 't7']) required.push('town-bld-' + sp + '-' + b);
    }
    for (let i = 1; i <= 11; i++) {
        const p = (i < 10 ? '0' : '') + i;
        required.push('boss-' + p, 'relic-boss-' + p);
    }
    for (const id of required) {
        assert.ok(items[id] && items[id].file, 'отсутствует обязательный арт в manifest.json: ' + id);
        const abs = path.join(root, 'assets', 'art', items[id].file);
        assert.ok(fs.existsSync(abs), 'файл арта не найден на диске: ' + abs);
    }
});
