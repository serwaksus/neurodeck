/* NeuroDeck • character assembly. Coordinates are in the base figure's atlas space.
   Inventory, thumbnails and portraits share one set of anchors. No game state here. */
(function(root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.NDArmory = api;
})(typeof window !== 'undefined' ? window : this, function() {
    'use strict';
    var urls = ['img/armory/hero.webp', 'img/armory/royal.webp'];
    var slots = ['head', 'amulet', 'chest', 'cape', 'weapon', 'shield', 'ring1', 'ring2', 'boots'];
    // Atlas number, x, y, width, height. Tight crops prevent bleeding across items.
    var crop = {
        body: [0, 27, 4, 414, 1010],
        chestVirtue: [0, 496, 4, 537, 471], chestWyrm: [0, 503, 480, 539, 538],
        shieldWill: [0, 1124, 0, 313, 415], swordDiscipline: [0, 1080, 372, 168, 641],
        swordGlacier: [0, 1273, 346, 248, 670],
        capeShadows: [1, 4, 6, 732, 1011], chestRanger: [1, 646, 8, 464, 485],
        leftBoot: [1, 737, 497, 163, 495], rightBoot: [1, 931, 497, 170, 495],
        crownArchon: [1, 1146, 1, 344, 194], amuletFocus: [1, 1196, 199, 244, 270],
        axeMoon: [1, 1172, 451, 291, 566]
    };
    var focus = {
        head: [109,-19,248,278], amulet: [52,-19,362,406], cape: [-85,4,636,1012], chest: [-22,-12,510,612],
        weapon: [-135,311,452,715], shield: [180,240,430,635],
        ring1: [-52,319,263,372], ring2: [268,319,263,372], boots: [-14,551,496,487]
    };
    function frame(slot) { return (slot && Object.prototype.hasOwnProperty.call(focus, slot) && focus[slot]) || [-137,-20,740,1060]; }
    function key(eq) { return snapshot(eq).join('|'); }
    function isRing(s) { return s === 'ring1' || s === 'ring2'; }
    function target(eq, item, preferred) {
        if (!isRing(item.slot)) return item.slot;
        if (isRing(preferred)) return preferred;
        var other = item.slot === 'ring1' ? 'ring2' : 'ring1';
        return eq[item.slot] && !eq[other] ? other : item.slot;
    }
    function preview(eq, item, preferred) {
        var next = Object.assign({}, eq);
        if (item) {
            var slot = target(eq, item, preferred);
            next[slot] = Object.assign({}, item, { slot: slot });
        }
        return next;
    }
    // The snapshots contain IDs only. Resolve every ID and check the whole
    // loadout before touching inventory. A discarded item cannot be resurrected.
    function snapshot(eq) { return slots.map(function(s) { return eq[s] ? eq[s].id : null; }); }
    function plan(inv, ids, catalog, allowed) {
        if (!Array.isArray(ids) || ids.length !== slots.length) return { error: 'Комплект пуст' };
        var rest = inv.backpack.concat(Object.values(inv.equipped).filter(Boolean));
        var eq = {};
        for (var i = 0; i < slots.length; i++) {
            var s = slots[i], id = ids[i];
            eq[s] = null;
            if (id === null) continue;
            var index = rest.findIndex(function(it) { return it.id === id; });
            var a = typeof id === 'string' && Object.prototype.hasOwnProperty.call(catalog,id) && catalog[id];
            if (index < 0 || !a || (a.slot !== s && !(isRing(s) && isRing(a.slot))))
                return { error: 'Нет предмета «' + (a && a.name || 'Неизвестный') + '»' };
            if (!allowed(a)) return { error: 'Ранг карт слишком низок для «' + a.name + '»' };
            eq[s] = Object.assign({},rest.splice(index,1)[0],{ slot:s });
        }
        if (rest.length > inv.maxSlots) return { error: 'В рюкзаке не хватит места' };
        return { equipped: eq, backpack: rest.map(function(it) {
            return Object.assign({},it,{ slot:(catalog[it.id] && catalog[it.id].slot) || it.slot });
        }) };
    }
    function delta(previous, next) {
        var out = {};
        [previous, next].forEach(function(it, i) {
            if (it && Array.isArray(it.bonuses)) it.bonuses.forEach(function(b) {
                out[b.stat] = (out[b.stat] || 0) + (i ? b.value : -b.value);
            });
        });
        return out;
    }
    // A layer is an atlas rectangle, a destination, a rotation (around its top
    // left), and optionally a polygon in local destination coordinates.
    function layer(id, x, y, w, h, angle, clip) {
        return { id: id, src: crop[id], dest: [x,y,w,h], angle: angle || 0, clip: clip };
    }
    function rig(eq) {
        var layers = [], chest = eq.chest && eq.chest.id, weapon = eq.weapon && eq.weapon.id;
        function add() { layers.push(layer.apply(null, arguments)); }
        if (eq.cape) add('capeShadows', -72, 131, 609, 857, 0, [0,0,519,0,519,440,609,857,0,857]);
        var tucked = [0,0,414,0,414,634,316,634,309,743,84,743,94,634,0,634];
        add('body',27,4,414,1010,0,eq.boots ? tucked : null);
        if (eq.boots) {
            add('leftBoot',80,625,138,391,0.091);
            add('rightBoot',252,636,145,392,-0.092);
        }
        // Open collars. The original neck remains visible.
        if (chest === 'chestRanger') add(chest,49,121,368,369,0,
            [0,0,137,0,144,26,184,45,222,25,232,0,368,0,368,369,0,369]);
        if (chest === 'chestVirtue') add(chest,32,115,399,355,0,
            [0,0,149,0,158,37,202,62,244,36,250,0,399,0,399,355,0,355]);
        if (chest === 'chestWyrm') add(chest,23,114,418,416,0,
            [0,0,161,0,169,32,209,59,248,32,259,0,418,0,418,416,0,416]);
        if (eq.amulet) add('amuletFocus',178,147,111,113,0,[0,0,111,0,111,96,60,113,51,113,0,96]);
        if (eq.head) add('crownArchon',180,-9,106,65);
        // Keep the grip under the knuckles on every weapon. Translate the
        // grip's anchor to the fist before rotating the entire attachment.
        function held(id, w, h, grip, angle, clip) {
            var x = 62 - w/2 * Math.cos(angle) + grip * Math.sin(angle);
            var y = 503 - w/2 * Math.sin(angle) - grip * Math.cos(angle);
            add(id, x,y,w,h,angle,clip);
        }
        if (weapon === 'swordDiscipline') held(weapon,134,524,67,0.252,[0,0,108,0,134,47,134,524,0,524]);
        if (weapon === 'swordGlacier') held(weapon,196,533,79,0.269,[75,0,196,0,196,533,0,533,0,68,46,68]);
        if (weapon === 'axeMoon') held(weapon,225,467,350,Math.PI+0.29,[0,0,79,0,112,21,145,0,225,0,225,467,0,467]);
        if (weapon) add('body',27,4,414,1010,0,[4,467,40,461,64,480,69,498,61,527,5,534]);
        // Place both gems on the knuckles, never on a hidden hand.
        if (eq.shield) add('shieldWill',408,364,199,294,0.087,[0,0,199,0,199,196,104,294,91,294,0,196]);
        ['ring1','ring2'].forEach(function(slot, i) {
            var item = eq[slot];
            if (!item) return;
            var charm = layer(item.id, i ? 390 : 46,503,15,17, i ? -0.22 : 0.13);
            charm.src = item.id === 'ringInsight' ? [1,1240,284,156,147] : [0,750,596,53,55];
            layers.push(charm);
        });
        return layers;
    }
    // Local file and PWA both use one decoded image per atlas. A late load
    // must not overwrite a newer selection or a recycled portrait.
    var images;
    function loadSheets() {
        if (!images) images = Promise.all(urls.map(function(url) {
            return new Promise(function(resolve, reject) {
                var img = new Image();
                img.onload = function() { resolve(img); };
                img.onerror = reject;
                img.src = url;
            });
        })).catch(function(e) { images = null; throw e; });
        return images;
    }
    function draw(ctx, sheets, list, box, width, height) {
        ctx.clearRect(0,0,width,height);
        ctx.save();
        ctx.scale(width / box[2],height / box[3]);
        ctx.translate(-box[0],-box[1]);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        list.forEach(function(l) {
            var d = l.dest, s = l.src;
            ctx.save();
            ctx.translate(d[0], d[1]);
            if (l.angle) ctx.rotate(l.angle);
            if (l.clip) {
                ctx.beginPath();
                for (var i = 0; i < l.clip.length; i+=2) ctx.lineTo(l.clip[i],l.clip[i+1]);
                ctx.closePath();
                ctx.clip();
            }
            ctx.drawImage(sheets[s[0]],s[1],s[2],s[3],s[4],0,0,d[2],d[3]);
            ctx.restore();
        });
        ctx.restore();
    }
    function paint(canvas, name, list, box, height) {
        if (!canvas || canvas.dataset.look === name || typeof Image === 'undefined') return;
        canvas.dataset.look = name;
        loadSheets().then(function(sheets) {
            if (canvas.dataset.look !== name) return;
            if (canvas.isConnected === false) {
                if (typeof canvas.removeAttribute === 'function') canvas.removeAttribute('data-look');
                else delete canvas.dataset.look;
                return;
            }
            canvas.height = height;
            canvas.width = Math.round(height * box[2] / box[3]);
            draw(canvas.getContext('2d'), sheets, list, box, canvas.width, canvas.height);
            canvas.dataset.ready = 'true';
        }).catch(function() {
            if (canvas.dataset.look !== name) return;
            if (typeof canvas.removeAttribute === 'function') canvas.removeAttribute('data-look');
            else delete canvas.dataset.look;
            canvas.width = canvas.width;
            canvas.dataset.ready = 'error';
        });
    }
    function figure(canvas, eq, slot) {
        var box = slot === 'portrait' ? [76,-16,314,314] : frame(slot);
        paint(canvas, (slot || 'full') + ':' + key(eq), rig(eq), box, slot === 'portrait' ? 314 : 1060);
    }
    function thumbs(host) {
        if (!host) return;
        host.querySelectorAll('canvas[data-sprite]').forEach(function(c) {
            var id = c.dataset.sprite, src = (id && Object.prototype.hasOwnProperty.call(crop, id)) ? crop[id] : null;
            if (!src) return;
            var size = Math.max(src[3],src[4]) * 1.09;
            var l = layer(id, -src[3]/2,-src[4]/2,src[3],src[4]);
            if (id === 'axeMoon' || id === 'swordGlacier' || id === 'chestRanger') {
                var set = rig(id === 'chestRanger' ? {chest:{id:id}} : {weapon:{id:id}});
                var base = set.find(function(el) { return el.id === id; });
                l.dest = [-base.dest[2]/2,-base.dest[3]/2,base.dest[2],base.dest[3]];
                l.clip = base.clip;
                size = Math.max(l.dest[2],l.dest[3]) * 1.09;
            }
            paint(c, id, [l], [-size/2,-size/2,size,size], 212);
        });
    }
    return {slots: slots, key: key, plan: plan, snapshot: snapshot, target: target, preview: preview, isRing: isRing, delta: delta,
        frame: frame, rig: rig, draw: draw, figure: figure, thumbs: thumbs};
});
