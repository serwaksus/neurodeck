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
    var _uiCtx = null;
    function bindUI(getter) { _uiCtx = typeof getter === 'function' ? getter : null; }
    function ctx() { return _uiCtx ? _uiCtx() : null; }
    var ui = {
        armArt: function(item, cls) {
            var c = ctx();
            if (['swordGlacier','chestWyrm','chestRanger','axeMoon'].includes(item.id))
                return '<canvas class="arm-icon ' + cls + '" data-sprite="' + item.id + '" width="212" height="212" aria-hidden="true"></canvas>';
            return c.ndArtImg('relic-' + item.id, cls);
        },
        armDeltas: function(ch) {
            var c = ctx(), diff = delta(ch.old, ch.item);
            return Object.keys(diff).filter(function(k) { return diff[k] && c.STATS[k]; }).map(function(k) {
                return '<span class="' + (diff[k] > 0 ? 'arm-gain' : 'arm-loss') + '">' +
                    c.STATS[k].name + ' ' + (diff[k] > 0 ? '+' : '−') + Math.abs(diff[k]) + '</span>';
            }).join('');
        },
        armKingdomDelta: function(ch) {
            var c = ctx(), M = window.NeuroDeckC3Model, D = window.NeuroDeckC3Data;
            if (ch.worn || !M || !D || !c.ndC3On()) return '';
            function calc(eq) { return M.calcRelicBonuses(eq, c.HERO.bosses, c.HERO.totem && c.HERO.totem.id, c.STATS); }
            var now = calc(c.INVENTORY.equipped), next = calc(preview(c.INVENTORY.equipped, ch.item, ch.slot));
            var fields = { atk:'Сила армий', attr:'Снижение потерь', def:'Оборона', income:'Доход',
                hire:'Скидка на найм', build:'Скидка на стройку', shadow:'Ослабление теней', loot:'Добыча', tactic:'Тактики' };
            var lines = Object.keys(fields).filter(function(k) { return now[k] !== next[k]; }).map(function(k) {
                return '<span class="' + (next[k] > now[k] ? 'arm-gain' : 'arm-loss') + '">' + fields[k] + ' ' +
                    Math.round(now[k]*100) + '% → ' + Math.round(next[k]*100) + '%</span>';
            });
            Object.keys(D.RELIC_SETS || {}).forEach(function(k) {
                var was = now.sets.includes(k), after = next.sets.includes(k);
                if (was !== after) lines.push('<span class="' + (after ? 'arm-gain' : 'arm-loss') + '">' +
                    (after ? '+ ' : '− ') + c.esc(D.RELIC_SETS[k].name) + '</span>');
            });
            if (ch.old && now.living[ch.old.id]) lines.push('<span class="arm-loss">Уйдёт особый эффект «' + c.esc(ch.old.name) + '»</span>');
            return '<div class="arm-result">Итог в Королевстве' + (lines.join('') || '<span>Процентные бонусы сохранятся</span>') + '</div>';
        },
        armSaveSet: function(index) {
            var c = ctx();
            if (index !== 0 && index !== 1) return;
            if (!Object.values(c.INVENTORY.equipped).some(Boolean)) return;
            var ids = snapshot(c.INVENTORY.equipped);
            function save() {
                c.INVENTORY.loadouts[index] = ids;
                c.saveGameState(); ui.armRenderSets(); c.showToast('Комплект ' + (index + 1), 'Запомнил надетые вещи');
            }
            if (c.INVENTORY.loadouts[index]) c.dungeonConfirm('Обновить комплект?', 'Сохранить вещи, которые надеты сейчас?').then(function(ok) { if (ok) save(); });
            else save();
        },
        armWearSet: function(index) {
            var c = ctx();
            if (index !== 0 && index !== 1) return;
            var pl = plan(c.INVENTORY, c.INVENTORY.loadouts[index], c.ARTIFACTS, function(a) {
                var rr = c.getArtifactReqRank(a.rank);
                return !rr || c.countCardsAtRankOrHigher(rr) >= 2;
            });
            if (pl.error) { c.showToast('Комплект не надет', pl.error, 'blood'); return; }
            c.INVENTORY.equipped = pl.equipped;
            c.INVENTORY.backpack = pl.backpack;
            c.armChoose(null); c.ndC3SyncRelics(true);
            c.updateTotalBonuses(); c.renderStats(); ui.updateHeroAvatarSprites();
            c.saveGameState(); c.sfxEquip(); c.haptic('medium');
            c.showToast('Комплект ' + (index + 1), 'Снаряжение заменено');
        },
        armRenderSets: function() {
            var c = ctx(), box = document.getElementById('armSets');
            if (!box) return;
            var current = snapshot(c.INVENTORY.equipped), empty = !current.some(Boolean);
            box.innerHTML = [0,1].map(function(i) {
                var ids = c.INVENTORY.loadouts[i], same = ids && ids.join('|') === current.join('|');
                var label = ids && ids.map(function(id) { return c.ARTIFACTS[id]; }).filter(Boolean).map(function(a) { return a.name; });
                var desc = ids ? ids.filter(Boolean).length + '/9 · ' +
                    (ids[4] && c.ARTIFACTS[ids[4]] && c.ARTIFACTS[ids[4]].name || ids[2] && c.ARTIFACTS[ids[2]] && c.ARTIFACTS[ids[2]].name || 'Без оружия') : 'Пусто';
                return '<div class="arm-set"><span title="' + (label ? c.esc(label.join(', ')) : '') + '"><b>Комплект ' + (i+1) +
                    '</b> ' + desc + '</span>' +
                    (ids ? '<button class="arm-control" data-action="arm-wear" data-index="' + i + '"' + (same ? ' disabled>Надет' : '>Надеть') + '</button>' : '') +
                    '<button class="arm-control" data-action="arm-save" data-index="' + i + '"' + (empty || same ? ' disabled' : '') + '>' + (ids ? 'Обновить' : 'Запомнить') + '</button></div>';
            }).join('');
        },
        armAction: function(ch) {
            if (ch.sample) return '<span class="arm-lock">Ещё не добыто</span>';
            var item = ch.item;
            if (ch.worn) return '<button class="item-btn danger" data-action="unequip-item" data-slot="' + ch.slot + '">Снять</button>';
            if (ch.locked) return '<span class="arm-lock">Карты ' + ch.required + '+ · ' + ch.count + ' из 2</span>';
            return '<button class="item-btn arm-equip" data-action="equip-item" data-uid="' + item.uid + '">' + (ch.old ? 'Заменить' : 'Надеть') + '</button>';
        },
        renderPaperdollFigure: function() {
            var c = ctx(), canvas = document.getElementById('armModel');
            if (!canvas) return;
            var ch = c.armChoice(), eq = c.INVENTORY.equipped;
            if (!ch) c.armView.current = false;
            var trying = ch && !ch.worn && !c.armView.current;
            var display = trying ? preview(eq, ch.item, ch.slot) : eq;
            var fcs = c.armView.zoom ? (ch ? ch.slot : 'chest') : '';
            var stage = document.getElementById('armStage');
            stage.dataset.path = c.heroFigureKind();
            stage.dataset.tier = c.heroTierKey();
            stage.classList.toggle('is-trying', !!trying);
            stage.classList.toggle('is-close', !!fcs);
            var zoom = document.getElementById('armZoom');
            zoom.textContent = fcs ? 'Во весь рост' : 'Приблизить';
            zoom.setAttribute('aria-pressed', String(!!fcs));
            var total = Object.values(eq).filter(Boolean).length;
            document.getElementById('armIdentity').textContent = c.HERO.name + ' · ур. ' + c.HERO.level;
            if (window.NDHorizon2 && window.NDHorizon2.syncArmoryCrownBadge) window.NDHorizon2.syncArmoryCrownBadge();
            if (window.NDHorizon3 && window.NDHorizon3.syncArmoryShowcase) window.NDHorizon3.syncArmoryShowcase();
            document.getElementById('armStatus').textContent = trying ? 'Примерка' : 'Надето ' + total + ' / 9';
            canvas.setAttribute('aria-label', (trying ? 'Примерка. ' : 'Надето. ') +
                (Object.values(display).filter(Boolean).map(function(it) { return it.name; }).join(', ') || 'Без снаряжения'));
            figure(canvas, display, fcs);
            ['weapon','chest'].forEach(function(slot, i) {
                var list = c.armOptions(slot);
                var idx = list.findIndex(function(it) { return display[slot] && it.id === display[slot].id; });
                document.getElementById(i ? 'armArmor' : 'armWeapon').textContent = (idx + 1) + ' / ' + list.length;
            });
            var detail = document.getElementById('armSelection');
            if (!ch) {
                detail.innerHTML = '<div class="arm-help">Выбери вещь в рюкзаке или нажми на слот, чтобы примерить её.</div>';
                document.getElementById('itemPanelContent').innerHTML = '<div class="arm-intro"><strong>Примерочная</strong>' +
                    'Посмотри, как сидят доспехи. Кнопки «Броня» и «Оружие» покажут и те вещи, которые ещё предстоит найти.</div>';
                return;
            }
            var ring = !ch.worn && isRing(ch.slot) ? '<button class="arm-control" data-action="arm-hand">Кольцо ' + (ch.slot === 'ring1' ? '1 → 2' : '2 → 1') + '</button>' : '';
            var name = c.armView.current ? 'Сейчас · ' + (ch.old ? ch.old.name : 'Пустой слот') : ch.item.name;
            detail.innerHTML = '<div class="arm-picked"><strong>' + c.esc(name) + '</strong>' +
                (ch.worn ? '<span>На герое</span>' : c.armView.current ? '' : ui.armDeltas(ch)) + '</div>' +
                '<div class="arm-actions">' + (c.armView.current ? '' : ui.armAction(ch) + ring) +
                (ch.worn ? '' : '<button class="arm-control" data-action="arm-compare" aria-pressed="' + c.armView.current + '">' + (c.armView.current ? 'Примерить' : 'Сравнить') + '</button>') +
                '<button class="arm-control" data-action="arm-cancel" aria-label="Закрыть примерку">✕</button></div>';
            ui.renderItemPanel(ch.item, ch.worn ? 'equipped' : 'backpack', ch);
        },
        armPortrait: function(host, eq) {
            if (!host) return;
            var cv = host.querySelector('.arm-portrait');
            if (!cv) {
                cv = document.createElement('canvas');
                cv.className = 'arm-portrait';
                cv.setAttribute('aria-hidden', 'true');
                host.insertBefore(cv, host.firstChild);
            }
            figure(cv, eq, 'portrait');
        },
        renderItemPanel: function(item, source, choice) {
            var c = ctx(), rc = c.getRankColorInfo(item.rank), panel = document.getElementById('itemPanel');
            panel.style.setProperty('--panel-glow', rc.glow.replace('0.5', '0.2').replace('0.7', '0.25'));
            panel.style.setProperty('--item-color', rc.color);
            panel.style.setProperty('--item-bg', rc.bg);
            panel.style.setProperty('--item-glow', rc.glow);
            var slotLabels = { head: 'Голова', amulet: 'Амулет', chest: 'Торс', cape: 'Плащ', weapon: 'Оружие', shield: 'Щит', ring1: 'Кольцо 1', ring2: 'Кольцо 2', boots: 'Обувь' };
            var isEquipped = source === 'equipped', before = choice.old;
            var rules = window.NeuroDeckC3Data && window.NeuroDeckC3Data.LIVING_RELIC_RULES, live = rules && rules[item.id];
            var panelContent = document.getElementById('itemPanelContent');
            panelContent.innerHTML =
                '<div class="item-preview rank-' + item.rank + '" style="--item-color:' + rc.color + '; --item-bg:' + rc.bg + '; --item-glow:' + rc.glow + ';">' +
                (ui.armArt(item, 'item-art-img') || c.artIconHtml(c.ART_ICON[item.id]) || item.icon) +
                '<div class="item-preview-rank" style="background:' + rc.color + '">' + item.rank + '</div></div>' +
                '<div class="item-name" style="color:' + rc.color + '">' + item.name + '</div>' +
                '<div class="item-type">' + item.type + ' · Слот: ' + (slotLabels[choice.slot] || '—') + '</div>' +
                '<div class="item-lore">' + item.lore + '</div>' +
                (choice.sample ? '<div class="arm-note">Образец из коллекции. Найди предмет в награде за карту' + (item.rank === 'S' ? ' или перекуй три реликвии A' : '') + '.</div>' : '') +
                (!isEquipped && before ? '<div class="arm-note">Заменит «' + c.esc(before.name) + '»</div>' : '') +
                ui.armKingdomDelta(choice) +
                '<div class="item-bonuses"><div class="item-bonuses-title">Свойства</div>' +
                item.bonuses.map(function(b) { return '<div class="item-bonus"><span class="item-bonus-name">' + b.label + '</span><span class="item-bonus-val">+' + b.value + '</span></div>'; }).join('') +
                (item.special ? '<div class="item-bonus special"><span class="item-bonus-name">★ Особое</span><span class="item-bonus-val">' + item.special + '</span></div>' : '') +
                (c.ndC3On() && c.ndC3RelicDesc(item.id) ? '<div class="item-bonus kingdom"><span class="item-bonus-name">🗺 Королевство</span><span class="item-bonus-val">' + c.esc(c.ndC3RelicDesc(item.id)) + '</span></div>' : '') +
                (c.ndC3On() && live ? '<div class="arm-living">' + c.esc(live.desc) + '</div>' : '') + '</div>' +
                (!isEquipped && choice.required ? '<div class="arm-note">Нужно 2 карты ' + choice.required + '+ · есть ' + choice.count + '</div>' : '') +
                '<div class="item-actions">' + ui.armAction(choice) +
                (!isEquipped && !choice.sample ? '<button class="item-btn danger" data-action="discard-item" data-uid="' + item.uid + '">Выбросить</button>' : '') + '</div>';
            thumbs(panelContent);
        },
        renderBackpack: function() {
            var c = ctx(), grid = document.getElementById('backpackGrid');
            if (!grid) return;
            grid.innerHTML = '';
            var filtered = c.currentFilter !== 'all' ? c.INVENTORY.backpack.filter(function(i) { return i.category === c.currentFilter; }) : c.INVENTORY.backpack;
            document.getElementById('bpCount').textContent = c.INVENTORY.backpack.length;
            document.getElementById('bpMax').textContent = c.INVENTORY.maxSlots;
            var bpHead = document.querySelector('.backpack-header');
            if (bpHead && !document.getElementById('bpShards')) {
                var sd = document.createElement('div');
                sd.className = 'backpack-info'; sd.id = 'bpShards'; bpHead.appendChild(sd);
            }
            var shardEl = document.getElementById('bpShards');
            if (shardEl) shardEl.textContent = '💰 ' + c.ndGoldNow();
            filtered.forEach(function(item) {
                var rc = c.getRankColorInfo(item.rank), cell = document.createElement('button');
                cell.type = 'button';
                cell.setAttribute('aria-label', item.name + ', ранг ' + item.rank);
                cell.setAttribute('aria-pressed', String(c.selectedItemId === item.uid));
                cell.className = 'bp-cell has-item rank-' + item.rank;
                cell.style.setProperty('--item-color', rc.color);
                cell.style.setProperty('--item-bg', rc.bg);
                cell.style.setProperty('--item-glow', rc.glow);
                if (c.selectedItemId === item.uid) cell.classList.add('selected');
                cell.innerHTML = (ui.armArt(item, 'bp-art-img') || c.artIconHtml(c.ART_ICON[item.id], 'bp-icon') || '<span class="bp-icon">' + item.icon + '</span>') + '<span class="bp-rank">' + item.rank + '</span>';
                cell.addEventListener('click', function(e) {
                    c.selectItem(item.uid);
                    var stage = document.getElementById('armStage'), panel = document.querySelector('.content');
                    if (stage && panel && stage.getBoundingClientRect().top < panel.getBoundingClientRect().top) stage.scrollIntoView({ block: 'start', behavior: 'instant' });
                    if (e.detail === 0) { var act = document.querySelector('#armSelection button'); if (act) act.focus({ preventScroll: true }); }
                });
                cell.addEventListener('mouseenter', function(e) { c.showTooltip(e, item); });
                cell.addEventListener('mousemove', function(e) { c.moveTooltip(e); });
                cell.addEventListener('mouseleave', c.hideTooltip);
                grid.appendChild(cell);
            });
            thumbs(grid);
            var hint = document.getElementById('armHint');
            if (hint) hint.textContent = filtered.length ? '' : c.INVENTORY.backpack.length ? 'В этой категории пока пусто.' : 'Артефакты выпадают за выполненные карты. Надетые вещи можно снять через слоты.';
            var rfBox = document.getElementById('bpReforge');
            var rfBtns = ['C', 'B', 'A'].map(function(rk) {
                var need = rk === 'A' ? 3 : 2, cnt = c.INVENTORY.backpack.filter(function(i) { return i.rank === rk; }).length, nxt = { C: 'B', B: 'A', A: 'S' }[rk];
                if (cnt < need || !Object.values(c.ARTIFACTS).some(function(a) { return a.rank === nxt && !c.armOwned(a.id); })) return '';
                return '<button type="button" class="c3-reforge-btn" data-action="reforge-relics" data-rank="' + rk + '">⚒ ' + need + '×' + rk + ' → ' + nxt + ' (30💰 3⚒)</button>';
            }).filter(Boolean);
            if (rfBtns.length && grid.parentNode) {
                if (!rfBox) { rfBox = document.createElement('div'); rfBox.id = 'bpReforge'; rfBox.className = 'c3-reforge-bar'; grid.parentNode.insertBefore(rfBox, grid.nextSibling); }
                rfBox.innerHTML = '<div class="c3-reforge-h">⚒ Кузница реликвий (0 ОД)</div><div class="c3-reforge-acts">' + rfBtns.join('') + '</div>';
            } else if (rfBox) rfBox.remove();
        },
        reforgeRelics: function(rank) {
            var c = ctx(), nextRank = { C: 'B', B: 'A', A: 'S' }[rank], need = rank === 'A' ? 3 : 2;
            if (!nextRank) return;
            var same = c.INVENTORY.backpack.filter(function(i) { return i.rank === rank; });
            if (same.length < need) return;
            var picked = Object.values(c.ARTIFACTS).find(function(a) { return a.rank === nextRank && !c.armOwned(a.id); });
            if (!picked) { c.showToast('Коллекция полна', 'Все предметы ранга ' + nextRank + ' уже собраны.'); return; }
            if (!window.NDC3 || !window.NDC3.act || typeof window.NDC3.act.payReforge !== 'function') { c.showToast('⚒ Подожди секунду', 'Королевство ещё загружается', 'save'); return; }
            var pr = window.NDC3.act.payReforge();
            if (!pr || !pr.ok) { c.showToast('⚒ Не хватает ресурсов', pr && pr.reason === 'steel' ? 'Нужно 3 ⚒ стали Королевства' : 'Нужно 30 💰 золота Королевства', 'blood'); c.sfxError(); c.haptic('warning'); return; }
            var drop = same.slice(0, need);
            c.INVENTORY.backpack = c.INVENTORY.backpack.filter(function(it) { return !drop.includes(it); });
            var forged = Object.assign({}, picked, { uid: c.armUid() });
            c.INVENTORY.backpack.push(forged);
            c.sfxForge(); c.haptic('heavy');
            c.showToast('⚒ Перековано → ' + nextRank, forged.icon + ' ' + forged.name, 'save');
            c.armChoose(forged); c.updateTotalBonuses(); c.saveGameState();
        },
        updateHeroAvatarSprites: function() {
            var c = ctx(), tier = c.heroTierKey(), lvl = c.HERO.level || 1;
            var evoId = 'evo-' + (lvl >= 15 ? 5 : lvl >= 10 ? 4 : lvl >= 6 ? 3 : lvl >= 3 ? 2 : 1);
            var evoUrl = typeof c.art === 'function' ? c.art(evoId) : '';
            var av = document.getElementById('heroAvatar');
            if (av) {
                var old = av.querySelector('.hero-avatar-img'); if (old) old.remove();
                var svg = av.querySelector('.champion'), evoImg = av.querySelector('.hero-evo-img'), kind = c.heroFigureKind();
                if (evoUrl) {
                    if (svg) svg.remove();
                    if (!evoImg) av.insertAdjacentHTML('afterbegin', c.ndArtImg(evoId, 'hero-evo-img'));
                    else if (evoImg.getAttribute('src') !== evoUrl) evoImg.setAttribute('src', evoUrl);
                } else {
                    if (evoImg) evoImg.remove();
                    if (!svg) av.insertAdjacentHTML('afterbegin', c.championSvg(tier, kind));
                    else if (svg.getAttribute('data-hf') !== kind + '-' + tier) svg.outerHTML = c.championSvg(tier, kind);
                }
            }
            var mini = document.getElementById('heroAvatarMini') || document.querySelector('.hero-avatar-mini');
            if (mini) {
                var mImg = mini.querySelector('.hero-evo-mini');
                if (evoUrl) {
                    mini.classList.add('has-evo');
                    if (!mImg) mini.insertAdjacentHTML('afterbegin', c.ndArtImg(evoId, 'hero-evo-mini'));
                    else if (mImg.getAttribute('src') !== evoUrl) mImg.setAttribute('src', evoUrl);
                } else {
                    mini.classList.remove('has-evo');
                    if (mImg) mImg.remove();
                    if (mini.id === 'heroAvatarMini' && !mini.querySelector('.icn')) mini.innerHTML = '<svg class="icn icn-18" aria-hidden="true"><use href="#i-hero"/></svg>';
                }
            }
            if (evoUrl) { ui.armPortrait(av, c.INVENTORY.equipped); ui.armPortrait(mini, c.INVENTORY.equipped); }
            else { var ap = av && av.querySelector('.arm-portrait'); if (ap) ap.remove(); var mp = mini && mini.querySelector('.arm-portrait'); if (mp) mp.remove(); }
        }
    };
    return {slots: slots, key: key, plan: plan, snapshot: snapshot, target: target, preview: preview, isRing: isRing, delta: delta,
        frame: frame, rig: rig, draw: draw, figure: figure, thumbs: thumbs, bindUI: bindUI, ui: ui};
});
