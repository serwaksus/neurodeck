const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function mkMockDoc() {
    function mkNode(nodeType, tagName, text) {
        const node = {
            nodeType,
            tagName: tagName ? tagName.toUpperCase() : undefined,
            nodeValue: nodeType === 3 ? text : null,
            childNodes: [],
            parentNode: null,
            attrs: {},
            className: '',
            ownerDocument: null,
            setAttribute(k, v) {
                this.attrs[k] = String(v);
                if (k === 'class') this.className = String(v);
            },
            getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
            appendChild(ch) {
                if (ch.nodeType === 11) {
                    const kids = ch.childNodes.slice();
                    kids.forEach((k) => this.appendChild(k));
                    ch.childNodes.length = 0;
                    return ch;
                }
                ch.parentNode = this;
                this.childNodes.push(ch);
                return ch;
            },
            replaceChild(newNode, oldNode) {
                const idx = this.childNodes.indexOf(oldNode);
                assert.ok(idx >= 0, 'oldNode must be a child');
                oldNode.parentNode = null;
                if (newNode.nodeType === 11) {
                    const kids = newNode.childNodes.slice();
                    kids.forEach((k) => { k.parentNode = this; });
                    this.childNodes.splice(idx, 1, ...kids);
                    newNode.childNodes.length = 0;
                } else {
                    newNode.parentNode = this;
                    this.childNodes.splice(idx, 1, newNode);
                }
                return oldNode;
            },
            get textContent() {
                if (this.nodeType === 3) return this.nodeValue || '';
                return this.childNodes.map((c) => c.textContent).join('');
            },
            set textContent(v) {
                this.childNodes.length = 0;
                const tn = doc.createTextNode(String(v));
                this.appendChild(tn);
            },
            get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
        };
        node.ownerDocument = doc;
        return node;
    }
    const doc = {
        createElement: (tag) => mkNode(1, tag, null),
        createElementNS: (_ns, tag) => mkNode(1, tag, null),
        createTextNode: (t) => mkNode(3, null, String(t)),
        createDocumentFragment: () => mkNode(11, null, null)
    };
    return doc;
}

test('AAA-3.1: every NDIcons.EMOJI_MAP symbol exists in index.html #ndSprite', () => {
    const html = read('index.html');
    assert.ok(html.includes('id="ndSprite"'), 'index.html exposes #ndSprite');
    const iconsMod = require('../js/icons.js');
    const NDIcons = iconsMod.NDIcons;
    assert.ok(NDIcons && typeof NDIcons.upgradeDom === 'function', 'NDIcons exposed non-enumerably');
    assert.equal(Object.keys(iconsMod).includes('NDIcons'), false, 'NDIcons is non-enumerable on ND_ICON_PATHS');

    const symbols = new Set([...html.matchAll(/<symbol id="i-([^"]+)"/g)].map((m) => m[1]));
    assert.ok(symbols.size >= 70, 'expected >= 70 Dark Steel symbols in #ndSprite, got ' + symbols.size);
    for (const [emoji, [symId, tone]] of Object.entries(NDIcons.EMOJI_MAP)) {
        assert.ok(symbols.has(symId), `missing <symbol id="i-${symId}"> for emoji ${emoji}`);
        assert.ok(['gilt', 'ember', 'arcane', 'blood', 'fern', 'steel'].includes(tone), `valid tone for ${emoji}: ${tone}`);
    }
});

test('AAA-3.2: NDIcons.upgradeDom replaces emojis with SVG badges, preserves textContent, is idempotent, and skips protected tags', () => {
    const { NDIcons } = require('../js/icons.js');
    const doc = mkMockDoc();
    const box = doc.createElement('div');

    const btn = doc.createElement('button');
    btn.appendChild(doc.createTextNode('📋 Подвести итог дня · +20 💰 · ⚔️ Бой'));
    box.appendChild(btn);

    const cardName = doc.createElement('div');
    cardName.className = 'card-name';
    cardName.appendChild(doc.createTextNode('Зарядка 🔥'));
    box.appendChild(cardName);

    const opt = doc.createElement('option');
    opt.appendChild(doc.createTextNode('💰 Золото'));
    box.appendChild(opt);

    const rawEl = doc.createElement('span');
    rawEl.setAttribute('data-raw-emoji', '1');
    rawEl.appendChild(doc.createTextNode('👑 Сырой'));
    box.appendChild(rawEl);

    const upgraded = NDIcons.upgradeDom(box);
    assert.equal(upgraded, 3, 'upgraded 3 emojis inside button only');
    assert.equal(btn.textContent, '📋 Подвести итог дня · +20 💰 · ⚔️ Бой', 'textContent preserved bit-for-bit');
    assert.equal(cardName.childNodes.length, 1, '.card-name skipped');
    assert.equal(opt.childNodes.length, 1, '<option> skipped');
    assert.equal(rawEl.childNodes.length, 1, '[data-raw-emoji] skipped');

    const badges = btn.childNodes.filter((n) => n.nodeType === 1 && n.className === 'nd-em');
    assert.equal(badges.length, 3, '3 .nd-em SVG badges created');
    assert.equal(badges[0].getAttribute('data-tone'), 'steel');
    assert.equal(badges[1].getAttribute('data-tone'), 'gilt');
    assert.equal(badges[2].getAttribute('data-tone'), 'steel');

    const secondPass = NDIcons.upgradeDom(box);
    assert.equal(secondPass, 0, 'upgradeDom is strictly idempotent');
    assert.equal(btn.textContent, '📋 Подвести итог дня · +20 💰 · ⚔️ Бой');
});

test('AAA-3.3: Total War battle choreography (hitstop -> lunge -> impact, VFX & floating deltas) with reduced-motion guards', () => {
    const js = read('js/ui/c3-battle-ui.js');
    const css = read('css/c3-battle.css');
    for (const sym of ['snapshotBattle', 'startChoreo', 'flankVfxHtml', 'getChoreo', "stage: 'hitstop'", "data-stage', 'lunge'", "data-stage', 'impact'", 'data-delta']) {
        assert.ok(js.includes(sym), 'c3-battle-ui.js contains ' + sym);
    }
    for (const sel of ['.c3tw-field::before', '.c3tw-field[data-stage="hitstop"]', '.c3tw-vfx', '.c3tw-reg[data-delta]::after', ':root.perf-eco .c3tw-field::before', '@media (prefers-reduced-motion: reduce)']) {
        assert.ok(css.includes(sel), 'c3-battle.css contains ' + sel);
    }
});

test('AAA-3.4: Living Kingdom Map atmosphere with eco & reduced-motion guards', () => {
    const css = read('css/campaign3.css');
    const battleCss = read('css/c3-battle.css');
    for (const tok of ['.c3-map::before', 'fog.webp', 'c3MapMist', 'c3LairPulse', 'c3RouteMarch', ':root.perf-eco .c3-map::before']) {
        assert.ok(css.includes(tok), 'campaign3.css contains ' + tok);
    }
    const cssDir = path.join(root, 'css');
    let fogChecks = 0;
    for (const [name, src] of [['campaign3.css', css], ['c3-battle.css', battleCss]]) {
        for (const m of src.matchAll(/url\(\s*(['"]?)([^)'"]*fog\.webp[^)'"]*)\1\s*\)/g)) {
            const ref = m[2].split(/[?#]/)[0];
            const resolved = path.resolve(cssDir, ref);
            assert.ok(fs.existsSync(resolved), `${name}: fog.webp reference "${ref}" must exist on disk (${path.relative(root, resolved)})`);
            fogChecks++;
        }
    }
    assert.ok(fogChecks >= 2, 'verified fog.webp asset paths in campaign3.css and c3-battle.css');
});
