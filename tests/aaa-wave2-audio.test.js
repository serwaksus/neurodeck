const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const AUDIO_PATH = path.join(root, 'js', 'audio.js');

function mkLS(seed) {
    const m = Object.assign({}, seed || {});
    return {
        getItem: (k) => (k in m ? m[k] : null),
        setItem: (k, v) => { m[k] = String(v); },
        removeItem: (k) => { delete m[k]; },
        _dump: () => m
    };
}

function mkParam(init) {
    return {
        value: init || 0,
        setValueAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v) { this.value = v; },
        exponentialRampToValueAtTime(v) { this.value = v; },
        setTargetAtTime(v) { this.value = v; },
        cancelScheduledValues() {}
    };
}

function mkMockAudioContext(stats) {
    return function MockAudioContext() {
        stats.ctxCreated++;
        this.state = 'running';
        this.currentTime = 1.0;
        this.sampleRate = 44100;
        this.destination = { _dest: true };
        this.resume = () => { this.state = 'running'; return Promise.resolve(); };
        this.createGain = () => {
            stats.gains++;
            return { gain: mkParam(1), connect() {}, disconnect() {} };
        };
        this.createOscillator = () => {
            stats.oscs++;
            return {
                type: 'sine',
                frequency: mkParam(440),
                detune: mkParam(0),
                connect() {},
                disconnect() {},
                start() { stats.oscStarts++; },
                stop() { stats.oscStops++; }
            };
        };
        this.createBiquadFilter = () => {
            stats.filters++;
            return {
                type: 'lowpass',
                frequency: mkParam(1000),
                Q: mkParam(1),
                connect() {},
                disconnect() {}
            };
        };
        this.createBuffer = (ch, len, sr) => {
            stats.buffers++;
            const data = Array.from({ length: ch }, () => new Float32Array(len));
            return {
                numberOfChannels: ch,
                length: len,
                sampleRate: sr,
                getChannelData: (i) => data[i]
            };
        };
        this.createBufferSource = () => {
            stats.bufSrcs++;
            return {
                buffer: null,
                connect() {},
                disconnect() {},
                start() { stats.bufStarts++; },
                stop() {}
            };
        };
        this.createConvolver = () => {
            stats.convolvers++;
            return {
                buffer: null,
                connect() {},
                disconnect() {}
            };
        };
    };
}

function freshAudio(seed, mockStats) {
    delete require.cache[require.resolve(AUDIO_PATH)];
    globalThis.localStorage = mkLS(seed);
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    const prevAC = globalThis.AudioContext;
    if (mockStats) {
        const MockAC = mkMockAudioContext(mockStats);
        globalThis.AudioContext = MockAC;
        globalThis.window = {
            AudioContext: MockAC,
            addEventListener() {},
            removeEventListener() {}
        };
        globalThis.document = {
            hidden: false,
            addEventListener() {},
            removeEventListener() {}
        };
    }
    const A = require(AUDIO_PATH);
    return {
        A,
        cleanup() {
            if (prevWin === undefined) delete globalThis.window;
            else globalThis.window = prevWin;
            if (prevDoc === undefined) delete globalThis.document;
            else globalThis.document = prevDoc;
            if (prevAC === undefined) delete globalThis.AudioContext;
            else globalThis.AudioContext = prevAC;
        }
    };
}

test('AAA-2: SCENES & setScene/getScene contract', () => {
    const { A, cleanup } = freshAudio();
    try {
        assert.deepEqual(A.SCENES, ['camp', 'town', 'battle', 'hearth']);
        assert.equal(A.getScene(), 'camp');
        assert.equal(A.setScene('town'), true);
        assert.equal(A.getScene(), 'town');
        assert.equal(A.setScene('battle'), true);
        assert.equal(A.getScene(), 'battle');
        assert.equal(A.setScene('invalid-scene'), false);
        assert.equal(A.getScene(), 'battle');
    } finally {
        cleanup();
    }
});

test('AAA-2: Rule 20 — 0 oscillators & music silent before unlock or while muted', () => {
    const stats = { ctxCreated: 0, gains: 0, oscs: 0, oscStarts: 0, oscStops: 0, filters: 0, buffers: 0, bufSrcs: 0, bufStarts: 0, convolvers: 0 };
    const { A, cleanup } = freshAudio(null, stats);
    try {
        assert.equal(A.isMusicPlaying(), false);
        A.setScene('battle');
        A.foley('seal');
        A.battleSfx('clash');
        assert.equal(stats.ctxCreated, 0, 'AudioContext не создаётся до unlock()');
        assert.equal(stats.oscStarts, 0, 'осцилляторы не стартуют до unlock()');
        // Даже после unlock() музыка остаётся выключенной, пока music.muted === true
        A.unlock();
        assert.equal(A.isMusicPlaying(), false, 'музыка молчит пока muted === true');
        assert.equal(stats.oscStarts, 0, 'музыка не запускает осцилляторы при muted === true');
    } finally {
        cleanup();
    }
});

test('AAA-2: adaptive dark-ambient music lifecycle (camp -> town -> battle -> mute -> reset)', async () => {
    const stats = { ctxCreated: 0, gains: 0, oscs: 0, oscStarts: 0, oscStops: 0, filters: 0, buffers: 0, bufSrcs: 0, bufStarts: 0, convolvers: 0 };
    const { A, cleanup } = freshAudio(null, stats);
    try {
        A.unlock();
        A.setMuted('music', false);
        assert.equal(A.isMusicPlaying(), true, 'музыка стартует после unlock + unmute');
        assert.ok(stats.convolvers >= 1, 'камерный ConvolverNode реверб создан');
        assert.ok(stats.oscStarts >= 2, 'дрон-осцилляторы запущены');

        // Переключение сцен на лету не бросает и держит воспроизведение
        assert.equal(A.setScene('town'), true);
        assert.equal(A.isMusicPlaying(), true);
        assert.equal(A.setScene('battle'), true);
        assert.equal(A.isMusicPlaying(), true);

        // Мьют музыки гасит воспроизведение и после фейда (160ms) останавливает осцилляторы
        A.setMuted('music', true);
        assert.equal(A.isMusicPlaying(), false);
        await new Promise((r) => setTimeout(r, 200));
        assert.ok(stats.oscStops >= 2, 'осцилляторы остановлены при мьюте');

        // Повторный unmute + reset() снова гасит музыку
        A.setMuted('music', false);
        assert.equal(A.isMusicPlaying(), true);
        A.reset();
        assert.equal(A.isMusicPlaying(), false, 'reset() гасит музыку');
        await new Promise((r) => setTimeout(r, 200));
    } finally {
        A.reset();
        cleanup();
    }
});

test('AAA-2: physical foley() & upgraded battleSfx() synthesize cleanly without throws', () => {
    const stats = { ctxCreated: 0, gains: 0, oscs: 0, oscStarts: 0, oscStops: 0, filters: 0, buffers: 0, bufSrcs: 0, bufStarts: 0, convolvers: 0 };
    const { A, cleanup } = freshAudio(null, stats);
    try {
        A.unlock();
        for (const kind of ['seal', 'anvil', 'coin', 'parchment', 'spell']) {
            A.foley(kind);
        }
        assert.ok(stats.bufStarts >= 3, 'шумовые/физические слои foley проигрываются');
        assert.ok(stats.oscStarts >= 5, 'тональные слои foley проигрываются');

        for (const bkind of ['clash', 'victory', 'defeat', 'rally', 'horn', 'rout', 'spell']) {
            A.battleSfx(bkind);
        }
        assert.ok(stats.filters >= 5, 'BiquadFilter формирует тембр Dark Steel');
    } finally {
        cleanup();
    }
});

test('AAA-2: UI hooks wired in c3-battle-ui.js, campaign3.js, app.js and index.html', () => {
    const battleSrc = fs.readFileSync(path.join(root, 'js', 'ui', 'c3-battle-ui.js'), 'utf8');
    const c3Src = fs.readFileSync(path.join(root, 'js', 'ui', 'campaign3.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

    assert.ok(battleSrc.includes("NDAudio.setScene('battle')"), 'c3-battle-ui switches to battle scene');
    assert.ok(battleSrc.includes("NDAudio.setScene('camp')"), 'c3-battle-ui returns to camp scene');
    assert.ok(battleSrc.includes("sfx('spell')"), 'c3-battle-ui uses spell battleSfx');

    assert.ok(c3Src.includes("NDAudio.setScene('town')"), 'campaign3 switches to town scene');
    assert.ok(c3Src.includes("A.foley(kind === 'build' ? 'anvil' : 'coin')"), 'campaign3 townSfx uses anvil/coin foley');
    assert.ok(c3Src.includes("NDAudio.foley('spell')"), 'campaign3 map spell uses spell foley');
    assert.ok(c3Src.includes("NDAudio.foley('parchment')"), 'campaign3 orders/events use parchment foley');

    assert.ok(appSrc.includes("NDAudio.foley('seal')"), 'app.js completeCard triggers seal foley');
    assert.ok(appSrc.includes("NDAudio.setScene(view === 'inv' ? 'town' : 'camp')"), 'app.js switchView syncs scene');
    assert.ok(htmlSrc.includes('Лагерь · Город · Бой'), 'index.html audioSection describes adaptive ambient');
});
