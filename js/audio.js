(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else { root.NeuroDeckAudio = factory(); root.NDAudio = root.NeuroDeckAudio; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';

    // P21 + AAA Wave 2: камерный аудио-движок «Тёмная сталь».
    // Категории master/music/ui/siege/reward; громкости и мьюты живут в localStorage (LS_KEY, {v:1,<cat>:{vol,muted}}) — ВНЕ сейва.
    // Правило 20: никакого автозапуска до первого взаимодействия — AudioContext создаётся ТОЛЬКО внутри unlock()
    // (одноразовые слушатели click/keydown/touchstart), tone()/foley()/music до unlock молчат;
    // музыка по умолчанию выключена (muted), при мьюте или сворачивании вкладки 0 осцилляторов и 0 таймеров.
    var LS_KEY = 'neurodeck_audio';
    var LS_VER = 1;
    var CATS = ['master', 'music', 'ui', 'siege', 'reward'];
    var SCENES = ['camp', 'town', 'battle', 'hearth'];
    var DEFAULTS = {
        master: { vol: 0.5, muted: false },
        music:  { vol: 0.5, muted: true  }, // правило 20: музыка выключена по умолчанию
        ui:     { vol: 0.5, muted: false },
        siege:  { vol: 0.5, muted: false },
        reward: { vol: 0.6, muted: false }
    };
    var VOL_STEPS = 20;

    function quant(v) { return Math.round(Math.max(0, Math.min(1, v)) * VOL_STEPS) / VOL_STEPS; }
    function sanitize(raw) {
        var src = raw && typeof raw === 'object' ? raw : {};
        var out = {};
        for (var i = 0; i < CATS.length; i++) {
            var c = CATS[i], d = DEFAULTS[c], r = src[c] && typeof src[c] === 'object' ? src[c] : null;
            out[c] = {
                vol: r && isFinite(+r.vol) ? quant(+r.vol) : d.vol,
                muted: r && typeof r.muted === 'boolean' ? r.muted : d.muted
            };
        }
        return out;
    }

    // Детерминированный PRNG для импульса реверберации и шумовых буферов (без Math.random)
    function mulberry32(seed) {
        var a = seed >>> 0;
        return function() {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    var state = sanitize(null);
    var _unlocked = false;      // было ли первое взаимодействие (правило 20)
    var _unlockBound = false;
    var _ctx = null;            // AudioContext (лениво, только из unlock/тона после unlock)
    var _masterGain = null;
    var _catGain = {};          // cat → GainNode → _masterGain → destination
    var _catRevGain = {};       // cat → GainNode (post-fader wet bus) → _reverbNode → _reverbGain → _masterGain
    var _reverbNode = null;     // ConvolverNode (каменный свод 0.75с)
    var _reverbGain = null;
    var _noiseBuf = null;       // Кэшированный буфер шума для Foley и ветра

    // Адаптивный Dark-Ambient на канале 'music'
    var _scene = 'camp';
    var _musicOn = false;
    var _musicNodes = null;     // { gain, filter, oscA, oscB, oscSub, lfo, lfoGain, windSrc, windGain }
    var _musicTimer = null;
    var _musicStep = 0;

    function ls() {
        try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
    }

    function load() {
        var box = ls();
        if (box) {
            try { state = sanitize(JSON.parse(box.getItem(LS_KEY) || 'null')); }
            catch (e) { state = sanitize(null); }
        }
        applyGains();
        return state;
    }

    function save() {
        var box = ls();
        if (!box) return;
        var dump = { v: LS_VER };
        for (var i = 0; i < CATS.length; i++) dump[CATS[i]] = state[CATS[i]];
        try { box.setItem(LS_KEY, JSON.stringify(dump)); } catch (e) {}
    }

    function buildChamberReverb(ctx) {
        if (_reverbNode || !ctx || typeof ctx.createConvolver !== 'function' || typeof ctx.createBuffer !== 'function') return null;
        try {
            var rate = ctx.sampleRate || 44100;
            var len = Math.max(256, Math.floor(rate * 0.75));
            var buf = ctx.createBuffer(2, len, rate);
            var rnd = mulberry32(0x4E443356);
            for (var ch = 0; ch < 2; ch++) {
                var data = buf.getChannelData(ch);
                var prev = 0;
                for (var i = 0; i < len; i++) {
                    var decay = Math.pow(1 - i / len, 2.8);
                    var white = (rnd() * 2 - 1) * decay;
                    prev = prev * 0.62 + white * 0.38; // мягкий срез ВЧ каменного зала
                    data[i] = prev;
                }
            }
            var conv = ctx.createConvolver();
            conv.buffer = buf;
            var rg = ctx.createGain();
            rg.gain.value = 0.24;
            conv.connect(rg);
            rg.connect(_masterGain);
            _reverbNode = conv;
            _reverbGain = rg;
        } catch (e) { _reverbNode = null; _reverbGain = null; }
        return _reverbNode;
    }

    function getNoiseBuf(ctx) {
        if (_noiseBuf || !ctx || typeof ctx.createBuffer !== 'function') return _noiseBuf;
        try {
            var rate = ctx.sampleRate || 44100;
            var len = Math.max(256, Math.floor(rate * 0.6));
            var buf = ctx.createBuffer(1, len, rate);
            var data = buf.getChannelData(0);
            var rnd = mulberry32(0x4E44464F);
            var b0 = 0, b1 = 0, b2 = 0;
            for (var i = 0; i < len; i++) {
                var w = rnd() * 2 - 1;
                b0 = 0.997 * b0 + w * 0.029;
                b1 = 0.985 * b1 + w * 0.032;
                b2 = 0.950 * b2 + w * 0.048;
                data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.4));
            }
            _noiseBuf = buf;
        } catch (e) { _noiseBuf = null; }
        return _noiseBuf;
    }

    function ensureCtx() {
        if (_ctx) return _ctx;
        try {
            var AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
            if (!AC) return null;
            _ctx = new AC();
            _masterGain = _ctx.createGain();
            _masterGain.gain.value = state.master.muted ? 0 : state.master.vol;
            _masterGain.connect(_ctx.destination);
            buildChamberReverb(_ctx);
            applyGainNodes();
        } catch (e) { _ctx = null; }
        return _ctx;
    }

    function catNode(ctx, cat) {
        if (_catGain[cat]) return _catGain[cat];
        var g = ctx.createGain();
        g.gain.value = state[cat] && !state[cat].muted ? state[cat].vol : 0;
        g.connect(_masterGain);
        _catGain[cat] = g;
        return g;
    }

    function catRevNode(ctx, cat) {
        if (!_reverbNode || !ctx) return null;
        if (_catRevGain[cat]) return _catRevGain[cat];
        var g = ctx.createGain();
        g.gain.value = state[cat] && !state[cat].muted ? state[cat].vol : 0;
        g.connect(_reverbNode);
        _catRevGain[cat] = g;
        return g;
    }

    function hasCat(cat) {
        return typeof cat === 'string' && Object.prototype.hasOwnProperty.call(state, cat);
    }

    // Эффективный множитель категории (чистая функция от state — тестится без WebAudio).
    function mix(cat) {
        if (!hasCat(cat) || !state.master) return 0;
        if (state[cat].muted || state.master.muted) return 0;
        return state[cat].vol * state.master.vol;
    }

    function isDocHidden() {
        return typeof document !== 'undefined' && !!document.hidden;
    }

    function stopMusic(immediate) {
        if (_musicTimer) { clearInterval(_musicTimer); _musicTimer = null; }
        var n = _musicNodes;
        _musicNodes = null;
        _musicOn = false;
        if (!n) return;
        try {
            if (_ctx && n.gain && n.gain.gain && !immediate && typeof n.gain.gain.linearRampToValueAtTime === 'function') {
                var t = _ctx.currentTime || 0;
                n.gain.gain.cancelScheduledValues(t);
                n.gain.gain.setValueAtTime(n.gain.gain.value || 0.001, t);
                n.gain.gain.linearRampToValueAtTime(0.0001, t + 0.14);
            }
        } catch (e) {}
        var cleanup = function() {
            ['oscA', 'oscB', 'oscSub', 'lfo', 'windSrc'].forEach(function(k) {
                try { if (n[k] && typeof n[k].stop === 'function') n[k].stop(); } catch (e) {}
                try { if (n[k] && typeof n[k].disconnect === 'function') n[k].disconnect(); } catch (e) {}
            });
            ['filter', 'lfoGain', 'windGain', 'gain', 'revSend'].forEach(function(k) {
                try { if (n[k] && typeof n[k].disconnect === 'function') n[k].disconnect(); } catch (e) {}
            });
        };
        if (immediate || typeof setTimeout !== 'function') cleanup();
        else setTimeout(cleanup, 160);
    }

    var SCENE_CFG = {
        camp:   { fA: 73.42, fB: 110.0, fSub: 36.71, cut: 270, lfoHz: 0.11, wind: 0.025, tickMs: 3200, notes: [293.66, 349.23, 392.0, 440.0, 523.25, 220.0] },
        town:   { fA: 73.42, fB: 110.0, fSub: 146.83, cut: 350, lfoHz: 0.08, wind: 0.015, tickMs: 3800, notes: [587.33, 440.0, 392.0, 523.25] },
        battle: { fA: 73.42, fB: 103.83, fSub: 36.71, cut: 420, lfoHz: 0.22, wind: 0.030, tickMs: 1760, notes: [88.0, 73.42] },
        hearth: { fA: 110.0, fB: 164.81, fSub: 55.0, cut: 340, lfoHz: 0.09, wind: 0.018, tickMs: 3600, notes: [220.0, 261.63, 293.66, 329.63, 246.94] }
    };

    function rampParam(param, target, endTime, now) {
        if (!param || typeof param.linearRampToValueAtTime !== 'function') return;
        if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
        if (typeof param.setValueAtTime === 'function') param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(target, endTime);
    }

    function playAmbientPulse() {
        if (!_musicOn || !_unlocked || !_ctx || mix('music') <= 0 || isDocHidden()) return;
        if (_ctx.state && _ctx.state !== 'running') return;
        var cfg = SCENE_CFG[_scene] || SCENE_CFG.camp;
        var t = _ctx.currentTime || 0;
        var out = catNode(_ctx, 'music');
        var revOut = catRevNode(_ctx, 'music');
        try {
            if (_scene === 'battle') {
                // Ритуальный боевой барабан (глухой том)
                var drum = _ctx.createOscillator();
                var dg = _ctx.createGain();
                drum.type = 'triangle';
                drum.frequency.setValueAtTime(92, t);
                drum.frequency.exponentialRampToValueAtTime(42, t + 0.24);
                dg.gain.setValueAtTime(0.001, t);
                dg.gain.linearRampToValueAtTime(0.11, t + 0.012);
                dg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
                drum.connect(dg);
                dg.connect(out);
                if (revOut) dg.connect(revOut);
                drum.onended = function() { try { drum.disconnect(); dg.disconnect(); } catch (e2) {} };
                drum.start(t);
                drum.stop(t + 0.30);
            } else {
                // Камерный щипок лютни / монастырский колокол
                var freq = cfg.notes[_musicStep % cfg.notes.length];
                _musicStep++;
                var osc = _ctx.createOscillator();
                var g = _ctx.createGain();
                osc.type = _scene === 'town' ? 'sine' : 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                var dur = _scene === 'town' ? 1.15 : 0.75;
                g.gain.setValueAtTime(0.0005, t);
                g.gain.linearRampToValueAtTime(_scene === 'town' ? 0.032 : 0.028, t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
                osc.connect(g);
                g.connect(out);
                if (revOut) g.connect(revOut);
                osc.onended = function() { try { osc.disconnect(); g.disconnect(); } catch (e2) {} };
                osc.start(t);
                osc.stop(t + dur + 0.02);
            }
        } catch (e) {}
    }

    function retuneMusic() {
        if (!_musicOn || !_musicNodes || !_ctx) return;
        var cfg = SCENE_CFG[_scene] || SCENE_CFG.camp;
        var t = _ctx.currentTime || 0;
        try {
            if (_musicNodes.oscA && _musicNodes.oscA.frequency) rampParam(_musicNodes.oscA.frequency, cfg.fA, t + 0.45, t);
            if (_musicNodes.oscB && _musicNodes.oscB.frequency) rampParam(_musicNodes.oscB.frequency, cfg.fB, t + 0.45, t);
            if (_musicNodes.oscSub && _musicNodes.oscSub.frequency) rampParam(_musicNodes.oscSub.frequency, cfg.fSub, t + 0.45, t);
            if (_musicNodes.filter && _musicNodes.filter.frequency) rampParam(_musicNodes.filter.frequency, cfg.cut, t + 0.45, t);
            if (_musicNodes.lfo && _musicNodes.lfo.frequency) {
                if (typeof _musicNodes.lfo.frequency.cancelScheduledValues === 'function') _musicNodes.lfo.frequency.cancelScheduledValues(t);
                _musicNodes.lfo.frequency.setValueAtTime(cfg.lfoHz, t);
            }
            if (_musicNodes.windGain && _musicNodes.windGain.gain) rampParam(_musicNodes.windGain.gain, cfg.wind, t + 0.45, t);
        } catch (e) {}
        if (_musicTimer) { clearInterval(_musicTimer); _musicTimer = null; }
        _musicTimer = setInterval(playAmbientPulse, cfg.tickMs);
    }

    function startMusic() {
        if (_musicOn || !_unlocked || mix('music') <= 0 || isDocHidden()) return false;
        var ctx = ensureCtx();
        if (!ctx) return false;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            try {
                var rp = ctx.resume();
                if (rp && typeof rp.then === 'function') {
                    rp.then(function() { if (!isDocHidden()) syncMusic(); }, function() {});
                }
            } catch (e) {}
        }
        if (ctx.state && ctx.state !== 'running') return false;
        _musicOn = true;
        var nodes = {};
        _musicNodes = nodes;
        try {
            var cfg = SCENE_CFG[_scene] || SCENE_CFG.camp;
            var t = ctx.currentTime || 0;
            var out = catNode(ctx, 'music');
            var revOut = catRevNode(ctx, 'music');
            var g = ctx.createGain();
            nodes.gain = g;
            g.gain.setValueAtTime(0.0005, t);
            g.gain.linearRampToValueAtTime(0.085, t + 0.9);
            var flt = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
            nodes.filter = flt;
            if (flt) {
                flt.type = 'lowpass';
                flt.frequency.setValueAtTime(cfg.cut, t);
                flt.Q.setValueAtTime(1.1, t);
                flt.connect(g);
            }
            g.connect(out);
            var revSend = null;
            if (revOut) {
                revSend = ctx.createGain();
                nodes.revSend = revSend;
                revSend.gain.value = 0.36;
                g.connect(revSend);
                revSend.connect(revOut);
            }
            var dest = flt || g;
            var oscA = ctx.createOscillator();
            nodes.oscA = oscA;
            var oscB = ctx.createOscillator();
            nodes.oscB = oscB;
            var oscSub = ctx.createOscillator();
            nodes.oscSub = oscSub;
            oscA.type = 'sawtooth'; oscA.frequency.setValueAtTime(cfg.fA, t);
            oscB.type = 'triangle'; oscB.frequency.setValueAtTime(cfg.fB, t);
            oscSub.type = 'sine'; oscSub.frequency.setValueAtTime(cfg.fSub, t);
            oscA.connect(dest); oscB.connect(dest); oscSub.connect(dest);
            var lfo = null, lfoGain = null;
            if (flt) {
                lfo = ctx.createOscillator();
                nodes.lfo = lfo;
                lfoGain = ctx.createGain();
                nodes.lfoGain = lfoGain;
                lfo.type = 'sine';
                lfo.frequency.setValueAtTime(cfg.lfoHz, t);
                lfoGain.gain.setValueAtTime(65, t);
                lfo.connect(lfoGain);
                lfoGain.connect(flt.frequency);
                lfo.start(t);
            }
            var windSrc = null, windGain = null;
            var nb = getNoiseBuf(ctx);
            if (nb && typeof ctx.createBufferSource === 'function') {
                windSrc = ctx.createBufferSource();
                nodes.windSrc = windSrc;
                windSrc.buffer = nb;
                windSrc.loop = true;
                windGain = ctx.createGain();
                nodes.windGain = windGain;
                windGain.gain.setValueAtTime(cfg.wind, t);
                windSrc.connect(windGain);
                windGain.connect(dest);
                windSrc.start(t);
            }
            oscA.start(t); oscB.start(t); oscSub.start(t);
            if (_musicTimer) { clearInterval(_musicTimer); _musicTimer = null; }
            _musicTimer = setInterval(playAmbientPulse, cfg.tickMs);
            return true;
        } catch (e) {
            stopMusic(true);
            return false;
        }
    }

    function syncMusic() {
        if (!_unlocked || mix('music') <= 0 || isDocHidden()) {
            if (_musicOn) stopMusic(false);
        } else if (!_musicOn) {
            startMusic();
        }
    }

    function setGainSmooth(node, target) {
        if (!node || !node.gain) return;
        var p = node.gain;
        if (_ctx && typeof p.setTargetAtTime === 'function') {
            var t = _ctx.currentTime || 0;
            try {
                if (typeof p.cancelScheduledValues === 'function') p.cancelScheduledValues(t);
                if (typeof p.setValueAtTime === 'function') p.setValueAtTime(p.value, t);
                p.setTargetAtTime(target, t, 0.015);
                return;
            } catch (e) {}
        }
        p.value = target;
    }

    // Громкости узлов синхронны с state (setVol/setMuted меняют и state, и живые GainNode).
    function applyGainNodes() {
        if (_masterGain && _ctx) {
            setGainSmooth(_masterGain, state.master.muted ? 0 : state.master.vol);
            for (var cat in _catGain) {
                if (!_catGain.hasOwnProperty(cat) || !state[cat]) continue;
                setGainSmooth(_catGain[cat], state[cat].muted ? 0 : state[cat].vol);
            }
            for (var rcat in _catRevGain) {
                if (!_catRevGain.hasOwnProperty(rcat) || !state[rcat]) continue;
                setGainSmooth(_catRevGain[rcat], state[rcat].muted ? 0 : state[rcat].vol);
            }
        }
    }

    function applyGains() {
        applyGainNodes();
        syncMusic();
    }

    function bindUnlockEvents() {
        if (_unlocked || typeof document === 'undefined' || !document.addEventListener) return;
        ['click', 'keydown', 'touchstart'].forEach(function(ev) {
            try { if (document.removeEventListener) document.removeEventListener(ev, unlock, true); } catch (e) {}
            try { document.addEventListener(ev, unlock, { once: true, passive: true, capture: true }); } catch (e) {}
        });
        try { if (document.removeEventListener) document.removeEventListener('touchend', unlock, true); } catch (e) {}
        try { document.addEventListener('touchend', unlock, { once: true, passive: true, capture: true }); } catch (e) {}
    }

    function unlock() {
        var ctx = ensureCtx();
        if (!ctx) {
            _unlocked = true;
            syncMusic();
            return;
        }
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            try {
                var up = ctx.resume();
                if (ctx.state === 'running') {
                    _unlocked = true;
                    syncMusic();
                    return;
                }
                if (up && typeof up.then === 'function') {
                    up.then(function() {
                        if (_ctx && _ctx.state === 'running') {
                            _unlocked = true;
                            syncMusic();
                        } else if (!_unlocked) {
                            bindUnlockEvents();
                        }
                    }, function() {
                        if (!_unlocked) bindUnlockEvents();
                    });
                    return;
                }
            } catch (e) {
                if (!_unlocked) bindUnlockEvents();
                return;
            }
        }
        if (!ctx.state || ctx.state === 'running') {
            _unlocked = true;
            syncMusic();
        } else if (!_unlocked) {
            bindUnlockEvents();
        }
    }

    function attachUnlock() {
        if (_unlockBound || typeof document === 'undefined' || !document.addEventListener) return;
        _unlockBound = true;
        bindUnlockEvents();
        try {
            document.addEventListener('visibilitychange', function() {
                if (document.hidden) {
                    if (_musicOn) stopMusic(true);
                    if (_ctx && typeof _ctx.suspend === 'function' && _ctx.state === 'running') {
                        try { var sp = _ctx.suspend(); if (sp && typeof sp.catch === 'function') sp.catch(function() {}); } catch (e) {}
                    }
                } else if (_unlocked && _ctx) {
                    if (_ctx.state === 'suspended' || _ctx.state === 'interrupted') {
                        try {
                            var p = _ctx.resume();
                            if (p && typeof p.then === 'function') {
                                p.then(function() { if (!isDocHidden()) syncMusic(); }, function() {});
                            }
                        } catch (e) {}
                    }
                    syncMusic();
                }
            });
        } catch (e) {}
    }

    function noiseBurst(cat, duration, filterType, freqStart, freqEnd, q, vol, sendRev) {
        if (!_unlocked || isDocHidden()) return;
        if (!hasCat(cat)) cat = 'ui';
        if (mix(cat) <= 0) return;
        var ctx = ensureCtx();
        if (!ctx) return;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            try { var rp = ctx.resume(); if (rp && typeof rp.catch === 'function') rp.catch(function() {}); } catch (e) {}
        }
        if (ctx.state && ctx.state !== 'running') return;
        var nb = getNoiseBuf(ctx);
        if (!nb || typeof ctx.createBufferSource !== 'function') return;
        try {
            var t = ctx.currentTime || 0;
            var src = ctx.createBufferSource();
            src.buffer = nb;
            var flt = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
            var g = ctx.createGain();
            if (flt) {
                flt.type = filterType || 'bandpass';
                flt.frequency.setValueAtTime(freqStart || 1600, t);
                if (freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), t + duration);
                flt.Q.setValueAtTime(q || 1.4, t);
                src.connect(flt);
                flt.connect(g);
            } else {
                src.connect(g);
            }
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(vol || 0.10, t + Math.min(0.01, duration * 0.25));
            g.gain.exponentialRampToValueAtTime(0.0008, t + duration);
            g.connect(catNode(ctx, cat));
            var revOut = sendRev ? catRevNode(ctx, cat) : null;
            if (revOut) g.connect(revOut);
            src.onended = function() { try { src.disconnect(); if (flt) flt.disconnect(); g.disconnect(); } catch (e2) {} };
            src.start(t);
            src.stop(t + duration + 0.01);
        } catch (e) {}
    }

    function tone(cat, freq, duration, type, vol, slide) {
        if (!_unlocked) return; // правило 20: тишина до первого взаимодействия
        if (isDocHidden()) return;
        if (!hasCat(cat)) cat = 'ui';
        if (mix(cat) <= 0) return; // мьют/нулевая громкость — даже не строим граф
        var ctx = ensureCtx();
        if (!ctx) return;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            try { var rp = ctx.resume(); if (rp && typeof rp.catch === 'function') rp.catch(function() {}); } catch (e) {}
        }
        if (ctx.state && ctx.state !== 'running') return;
        try {
            var t = ctx.currentTime || 0;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            var rawType = type || 'triangle';
            // Смягчаем резкий 8-битный square/sawtooth через lowpass-фильтр каменного зала
            osc.type = rawType === 'square' ? 'triangle' : rawType;
            osc.frequency.setValueAtTime(freq, t);
            if (slide) osc.frequency.linearRampToValueAtTime(slide, t + duration);
            var peak = vol || 0.15;
            var atk = Math.min(0.008, duration * 0.2);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.linearRampToValueAtTime(peak, t + atk);
            gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
            var flt = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
            if (flt) {
                flt.type = 'lowpass';
                flt.frequency.setValueAtTime(rawType === 'sawtooth' ? 1650 : 2400, t);
                flt.Q.setValueAtTime(1.2, t);
                osc.connect(flt);
                flt.connect(gain);
            } else {
                osc.connect(gain);
            }
            gain.connect(catNode(ctx, cat));
            var revOut = (cat === 'siege' || cat === 'reward') ? catRevNode(ctx, cat) : null;
            if (revOut) gain.connect(revOut);
            osc.onended = function() { try { osc.disconnect(); if (flt) flt.disconnect(); gain.disconnect(); } catch (e2) {} };
            osc.start(t);
            osc.stop(t + duration + 0.01);
        } catch (e) {}
    }

    // AAA Wave 2: физический Foley-синтезатор «Тёмная сталь» (печать, наковальня, монеты, пергамент, магия)
    function foley(kind) {
        if (!_unlocked) return false;
        var at = function(ms, fn) { if (ms <= 0) fn(); else setTimeout(fn, ms); };
        if (kind === 'seal') {
            tone('ui', 118, 0.13, 'triangle', 0.12, 46);
            noiseBurst('ui', 0.055, 'bandpass', 1750, 1100, 1.8, 0.06, false);
        } else if (kind === 'anvil') {
            noiseBurst('reward', 0.032, 'bandpass', 2600, 1800, 2.5, 0.11, true);
            tone('reward', 440, 0.24, 'triangle', 0.12);
            tone('reward', 1214, 0.20, 'sine', 0.08);
            tone('reward', 2376, 0.16, 'sine', 0.05);
            at(110, function() { tone('reward', 587, 0.26, 'triangle', 0.10); });
        } else if (kind === 'coin') {
            tone('ui', 2280, 0.11, 'sine', 0.075);
            at(35, function() { tone('ui', 3120, 0.13, 'sine', 0.07); });
        } else if (kind === 'parchment') {
            noiseBurst('ui', 0.075, 'bandpass', 1350, 920, 1.3, 0.065, false);
        } else if (kind === 'spell') {
            tone('reward', 293.66, 0.36, 'sine', 0.09);
            at(45, function() { tone('reward', 349.23, 0.34, 'triangle', 0.085); });
            at(90, function() { tone('reward', 440.0, 0.38, 'sine', 0.09); });
            at(140, function() { tone('reward', 659.25, 0.42, 'sine', 0.075); });
            noiseBurst('reward', 0.18, 'bandpass', 1800, 3400, 2.2, 0.045, true);
        } else if (kind === 'horn') {
            tone('reward', 146.83, 0.42, 'triangle', 0.11, 147.5);
            tone('reward', 220.0, 0.38, 'triangle', 0.10, 221.0);
            at(120, function() { tone('reward', 293.66, 0.36, 'sine', 0.09); });
        } else {
            tone('ui', 260, 0.08, 'triangle', 0.08, 180);
        }
        return true;
    }

    // 3.11 + AAA Wave 2: многослойный физический синтезатор звуков боя Total War (под правилом 20 и микшером P21)
    function battleSfx(kind) {
        if (!_unlocked) return false;
        var at = function(ms, fn) { if (ms <= 0) fn(); else setTimeout(fn, ms); };
        if (kind === 'spell' || kind === 'anvil' || kind === 'coin' || kind === 'seal' || kind === 'parchment') {
            return foley(kind);
        }
        if (kind === 'horn') {
            tone('siege', 146.83, 0.46, 'sawtooth', 0.11, 147.4);
            tone('siege', 147.25, 0.46, 'sawtooth', 0.09, 146.5);
            at(110, function() { tone('siege', 220.0, 0.42, 'triangle', 0.13, 221.2); });
            at(220, function() { tone('siege', 293.66, 0.34, 'triangle', 0.10); });
        } else if (kind === 'volley') {
            [0, 42, 84, 130].forEach(function(ms, idx) {
                at(ms, function() {
                    noiseBurst('siege', 0.085, 'bandpass', 2600 - idx * 180, 820, 2.0, 0.085, true);
                    tone('siege', 520 - idx * 35, 0.06, 'triangle', 0.055, 220);
                });
            });
        } else if (kind === 'clash') {
            tone('siege', 138, 0.15, 'triangle', 0.14, 52);
            noiseBurst('siege', 0.09, 'bandpass', 2850, 1900, 3.2, 0.11, true);
            at(45, function() { tone('siege', 980, 0.11, 'triangle', 0.08, 620); });
            at(95, function() { noiseBurst('siege', 0.08, 'bandpass', 2400, 1400, 2.8, 0.09, true); });
        } else if (kind === 'rally') {
            tone('reward', 293.66, 0.16, 'triangle', 0.11);
            at(90, function() { tone('reward', 440.0, 0.18, 'triangle', 0.12); });
            at(180, function() { tone('reward', 587.33, 0.30, 'triangle', 0.13); });
        } else if (kind === 'rout') {
            tone('siege', 196, 0.22, 'sawtooth', 0.11, 110);
            at(110, function() { tone('siege', 146.83, 0.28, 'triangle', 0.12, 82); });
            noiseBurst('siege', 0.14, 'lowpass', 620, 240, 1.0, 0.07, true);
        } else if (kind === 'siege') {
            tone('siege', 86, 0.32, 'triangle', 0.16, 34);
            noiseBurst('siege', 0.26, 'lowpass', 540, 180, 1.2, 0.13, true);
            at(150, function() { tone('siege', 74, 0.24, 'triangle', 0.12, 32); });
        } else if (kind === 'win') {
            tone('reward', 293.66, 0.15, 'triangle', 0.11);
            at(85, function() { tone('reward', 369.99, 0.15, 'triangle', 0.12); });
            at(170, function() { tone('reward', 440.0, 0.18, 'triangle', 0.13); });
            at(260, function() { tone('reward', 587.33, 0.38, 'triangle', 0.14); });
        } else if (kind === 'lose') {
            tone('siege', 174.61, 0.26, 'sawtooth', 0.10, 130.81);
            at(140, function() { tone('siege', 130.81, 0.34, 'triangle', 0.12, 73.42); });
        } else {
            tone('ui', 280, 0.09, 'triangle', 0.09, 180);
        }
        return true;
    }

    function setScene(next) {
        if (SCENES.indexOf(next) < 0) return false;
        if (_scene === next) { syncMusic(); return true; }
        _scene = next;
        if (_musicOn) retuneMusic();
        else syncMusic();
        return true;
    }

    attachUnlock();
    load();

    return {
        CATS: CATS.slice(),
        SCENES: SCENES.slice(),
        LS_KEY: LS_KEY,
        DEFAULTS: DEFAULTS,
        get: function(cat) { return cat ? (hasCat(cat) ? state[cat] : undefined) : state; },
        unlocked: function() { return _unlocked; },
        mix: mix,
        load: load,
        foley: foley,
        battleSfx: battleSfx,
        setScene: setScene,
        getScene: function() { return _scene; },
        isMusicPlaying: function() { return !!_musicOn; },
        setVol: function(cat, v) {
            if (!hasCat(cat) || !isFinite(+v)) return false;
            state[cat].vol = quant(+v);
            applyGains(); save();
            return true;
        },
        setMuted: function(cat, m) {
            if (!hasCat(cat)) return false;
            state[cat].muted = !!m;
            applyGains(); save();
            return true;
        },
        toggleMute: function(cat) {
            if (!hasCat(cat)) return null;
            state[cat].muted = !state[cat].muted;
            applyGains(); save();
            return state[cat].muted;
        },
        reset: function() {
            state = sanitize(null);
            applyGains(); save();
            return state;
        },
        tone: tone,
        unlock: unlock
    };
});
