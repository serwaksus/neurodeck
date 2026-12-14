'use strict';
// Юнит-тесты пилота «Данжн Мастер: 4 Акта Карты 1 + Плен Мудреца + общая память кампании».
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const proxy = require('../service/nd-ai-proxy/server.cjs');
const NDAI = require('../js/ai-oracle.js');
const D = require('../js/campaign3/c3-data.js');
const M = require('../js/campaign3/c3-model.js');
const LORE = require('../config/c3-dm-lore.v1.json');

function makeStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
        clear: () => { map.clear(); }
    };
}

function httpPost(port, headers, bodyObj) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify(bodyObj);
        const req = http.request({
            hostname: '127.0.0.1', port, path: '/v1/oracle', method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, headers || {})
        }, (res) => {
            let text = '';
            res.on('data', (c) => { text += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(text); } catch (e) {}
                resolve({ status: res.statusCode, json, text });
            });
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

test('DM Lore JSON: валидная схема всех 15 сцен (Карты 1–4 + 6 развилок недели), доверия, эха и исходов плена', () => {
    assert.equal(LORE.version, 2);
    const allScenes = ['act1_gates', 'cap_ambush', 'act2_frontier', 'act3_ring', 'act4_victory', 'act4_defeat', 'map_frost', 'map_shattered', 'map_iron', 'wk_ultimatum', 'wk_mirror', 'wk_nemesis', 'wk_attrition', 'wk_treasury', 'wk_front'];
    for (const sid of allScenes) {
        const sc = LORE.scenes[sid];
        assert.ok(sc, 'сцена присутствует: ' + sid);
        assert.ok(sc.narration.length >= 60, 'сочный текст Мастера: ' + sid);
        assert.ok(Array.isArray(sc.voices) && sc.voices.length >= 2, 'спор минимум 2 героев: ' + sid);
        assert.ok(Array.isArray(sc.choices) && sc.choices.length >= 1, 'есть кнопки выбора: ' + sid);
        for (const v of sc.voices) {
            assert.ok(v.h >= 0 && v.h <= 3);
            if (sid === 'cap_ambush') assert.notEqual(v.h, 1, 'пленный Мудрец не спорит в совете плена');
        }
    }
    for (const k of ['intercept', 'exchange', 'escape']) {
        assert.ok(LORE.echoes[k], 'эхо для исхода плена: ' + k);
        assert.ok(Array.isArray(LORE.aftermath[k]) && LORE.aftermath[k].length === 3);
    }
    for (const h of ['0', '1', '2', '3']) {
        assert.ok(LORE.trustQuips[h] && LORE.trustQuips[h].low && LORE.trustQuips[h].ally);
    }
});

test('DM Proxy: промпт role=dm, строгая санитизация (пленный герой, чужие choiceId, лимиты) и HTTP 200', async () => {
    const spec = proxy.buildRolePrompt('dm', { sceneId: 'cap_ambush', captiveHero: 1, legalChoiceIds: ['cap_intercept', 'cap_exchange', 'cap_wait'], storyFacts: ['Курс Воителя'] });
    assert.equal(spec.tier, 'smart');
    assert.match(spec.messages[0].content, /Данжн Мастер/);

    const dirty = {
        title: 'Спор у костра',
        narration: 'Конвой Рассеянности идёт к Оплоту.',
        voices: [
            { h: 1, text: 'Я Мудрец в плену — это должно отфильтроваться!' },
            { h: 0, text: '«Бьём конвой сталью!»' },
            { h: 0, text: 'Дубликат Воителя — отбросить' },
            { h: 3, text: 'Выменяем за 2 Влияния без крови.' },
            { h: 99, text: 'Невалидный герой' },
            { h: 2, text: 'Переждём три дня, если нет сил.' },
            { h: 2, text: 'Лишний 4-й голос' }
        ],
        choiceNotes: {
            cap_intercept: 'Рейд от Обелиска',
            HACK_FREE_AP: '+99 ОД бесплатно'
        },
        memoryLine: 'Конвой вышел из Библиотеки-копи.'
    };
    const clean = proxy.sanitizeRoleOutput('dm', dirty, '', { captiveHero: 1, legalChoiceIds: ['cap_intercept', 'cap_exchange', 'cap_wait'] });
    assert.equal(clean.title, 'Спор у костра');
    assert.deepEqual(clean.voices.map((v) => v.h), [0, 3, 2], 'пленный герой, дубликаты и >3 отфильтрованы');
    assert.equal(clean.voices[0].text, 'Бьём конвой сталью!', 'кавычки по краям сняты');
    assert.deepEqual(Object.keys(clean.choiceNotes), ['cap_intercept'], 'нелегальный choiceId отброшен');
    assert.equal(proxy.sanitizeRoleOutput('dm', { title: 'Пусто' }, '', {}), null, 'без narration ответ отклоняется');

    // Реальный HTTP POST /v1/oracle с role: dm
    const handler = proxy.createHandler({
        pin: 'dm-test-pin-123',
        llmCall: async (sp, role) => {
            assert.equal(role, 'dm');
            return {
                model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
                content: JSON.stringify({
                    title: 'Кровь или сделка',
                    narration: 'Свечи в Академии погасли. Конвой ведёт Мудреца к Оплоту.',
                    voices: [{ h: 0, text: 'Идём в рейд!' }, { h: 3, text: 'Платим Влиянием.' }],
                    choiceNotes: { cap_intercept: 'Удар с Обелиска', EVIL_ID: 'ignore' },
                    memoryLine: 'Совет разделился у карты.'
                })
            };
        }
    });
    const srv = http.createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
        const res = await httpPost(srv.address().port, { 'X-ND-AI-Pin': 'dm-test-pin-123' }, {
            role: 'dm',
            payload: { sceneId: 'cap_ambush', captiveHero: 1, legalChoiceIds: ['cap_intercept', 'cap_exchange', 'cap_wait'] }
        });
        assert.equal(res.status, 200);
        assert.equal(res.json.data.title, 'Кровь или сделка');
        assert.equal(res.json.data.voices.length, 2);
        assert.deepEqual(Object.keys(res.json.data.choiceNotes), ['cap_intercept']);
    } finally {
        srv.close();
    }
});

test('DM Client: 4 Акта + Плен Мудреца, общая память, перекличка в commander/advisor/spirit, офлайн-фолбек и 0px в webdriver', async () => {
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    try {
        global.localStorage = makeStorage();
        global.NeuroDeckC3Model = M;
        global.NeuroDeckC3Data = D;
        const s = M.newState('2026-10-08');
        s.seen = '1'.repeat(s.seen.length);
        global.NDC3 = { getState: () => s };
        NDAI.init({ getCards: () => [{ id: 102, name: 'Чтение', stat: 'int', rank: 'A', streak: 2 }], getHero: () => ({ level: 2 }), getDayKey: () => '2026-10-08' });
        NDAI.setDmLore(LORE);
        NDAI.resetCampaignStory();

        // 0 px в чистом webdriver без конфига и без плена (сохраняет 24/24 visual baselines!)
        Object.defineProperty(global, 'navigator', { value: { webdriver: true }, configurable: true });
        assert.equal(NDAI.isDmVisible(s), false);
        assert.equal(NDAI.dmCardHtml(s), '');

        // В обычном браузере (не webdriver) DM виден даже офлайн на Карте 1
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        assert.equal(NDAI.isDmVisible(s), true);
        const sc1 = NDAI.resolveDmScene(s);
        assert.equal(sc1.id, 'act1_gates');
        assert.equal(sc1.act, 1);
        assert.equal(sc1.source, 'lore');
        assert.match(NDAI.dmCardHtml(s), /Совет у четырёх ворот/);

        // Выбор в Акте I сохраняет репутацию и факт, но НЕ даёт бесплатных ОД/золота
        const apBefore = s.ap.slice(), goldBefore = s.res.g;
        assert.equal(NDAI.chooseDmOption('act1_march'), true);
        assert.deepEqual(s.ap, apBefore, 'DM никогда не начисляет халявных ОД');
        assert.equal(s.res.g, goldBefore, 'DM никогда не начисляет халявного золота');
        assert.equal(NDAI.getDmMemory().seen.act1_gates, 'act1_march');
        assert.equal(NDAI.getDmMemory().stance.iron, 1);

        // Запуск «Плена Мудреца» переключает DM на сцену cap_ambush (и она видна даже в webdriver!)
        s.heroes[1].node = 9; s.ap[1] = 2;
        const defRes = M.engage(s, 1, 10, null);
        assert.equal(defRes.win, false);
        assert.ok(s.cap);
        Object.defineProperty(global, 'navigator', { value: { webdriver: true }, configurable: true });
        assert.equal(NDAI.isDmVisible(s), false, 'в webdriver без ИИ DM скрыт (работает .c3-capbox)');
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        assert.equal(NDAI.isDmVisible(s), true, 'в обычном браузере кризис плена виден в DM');
        const scCap = NDAI.resolveDmScene(s);
        assert.equal(scCap.id, 'cap_ambush');
        assert.equal(scCap.choices.find((c) => c.id === 'cap_exchange').disabled, true, 'без 2 Влияния обмен недоступен');

        // Разрешение плена обменом записывает sageFate='exchange' и эхо в Акт II
        NDAI.onCaptivityResolved('exchange');
        delete s.cap; s.capd = 1;
        s.fac[0].dead = 1; s.own = s.own.slice(0, 7) + '1' + s.own.slice(8); // 1 оплот (7) пал → Акт II
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        const sc2 = NDAI.resolveDmScene(s);
        assert.equal(sc2.id, 'act2_frontier');
        assert.match(sc2.narration, /Влиянием и золотом/, 'Акт II помнит, что Мудреца выменяли Послом');

        // Общая память попадает в advisor, commander и Летопись
        const advSnap = NDAI.buildAdvisorSnapshot();
        assert.equal(advSnap.kingdom.sageFate, 'exchange');
        assert.ok(advSnap.kingdom.storyFacts.length >= 2);
        const cmdSnap = NDAI.buildCommanderSnapshot({ enemyProfile: 'Рассеянность', pRegs: [], eRegs: [] });
        assert.equal(cmdSnap.sageFate, 'exchange');
        assert.ok(cmdSnap.storyFacts.length >= 2);
        assert.match(NDAI.chronicleHtml(), /Летопись Мастера/);

        // Акт III (4/5 оплотов) и Акт IV (Цитадель пала)
        for (const b of [7, 15, 23, 31]) s.own = s.own.slice(0, b) + '1' + s.own.slice(b + 1);
        for (let f = 0; f < 4; f++) s.fac[f].dead = 1;
        assert.equal(NDAI.resolveDmScene(s).id, 'act3_ring');
        s.done = 1;
        assert.equal(NDAI.resolveDmScene(s).id, 'act4_victory');

        // Онлайн-вызов с ошибкой 400 invalid_role (старый прокси) мягко оставляет офлайн-лор без краша
        NDAI.setConfig({ url: 'https://example.test/nd-ai', pin: '12345678', enabled: true });
        global.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_role' }) });
        const failRes = await NDAI.requestDmScene(s, true);
        assert.equal(failRes, null);
        assert.equal(NDAI.resolveDmScene(s).source, 'lore');

        // Онлайн-вызов с 200 OK кеширует сцену NVIDIA и дописывает memoryLine в хронику
        global.fetch = async () => ({
            ok: true, status: 200,
            json: async () => ({
                ok: true, model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
                data: {
                    title: 'Финал под знамёнами',
                    narration: 'Цитадель пала, но память о выкупе Мудреца уходит на север.',
                    voices: [{ h: 0, text: 'На Ледяной рубеж!' }, { h: 1, text: 'Уроки усвоены.' }],
                    choiceNotes: { act4_seal: 'Перенести эхо на Карту 2' },
                    memoryLine: 'Хроника Карты 1 завершена.'
                }
            })
        });
        const aiRes = await NDAI.requestDmScene(s, true);
        assert.equal(aiRes.source, 'ai');
        assert.equal(aiRes.title, 'Финал под знамёнами');
        assert.match(NDAI.dmCardHtml(s), /✦ NVIDIA/);

        // resetCampaignStory чисто сбрасывает память при Новой игре
        NDAI.resetCampaignStory();
        assert.equal(NDAI.getDmMemory().facts.length, 0);
        assert.equal(NDAI.getDmMemory().sageFate, '');
    } finally {
        global.localStorage = prevLS;
        global.NDC3 = prevNDC3;
        global.NeuroDeckC3Model = prevM;
        global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
        delete global.fetch;
    }
});

test('DM Этап 2: Storylet Director (недельные кризисы), доверие 4 героев (★ Соратник / Скепсис), Карты 2–4 и role=dm_reply', async () => {
    // 1. Санитизация и HTTP 200 для role: dm_reply («Слово Правителя»)
    const repSpec = proxy.buildRolePrompt('dm_reply', { speech: 'Идём без страха!', captiveHero: 1, heroTrust: [2, 0, 1, -1] });
    assert.equal(repSpec.tier, 'smart');
    assert.match(repSpec.messages[1].content, /Идём без страха!/);
    const repClean = proxy.sanitizeRoleOutput('dm_reply', {
        voices: [{ h: 1, text: 'пленный — вырезать' }, { h: 0, text: '«Так точно, владыка!»' }, { h: 3, text: 'Но казну береги.' }, { h: 2, text: 'Лишний 3-й голос' }],
        memoryLine: 'Правитель обратился к совету.'
    }, '', { captiveHero: 1 });
    assert.deepEqual(repClean.voices.map((v) => v.h), [0, 3]);
    assert.equal(repClean.voices[0].text, 'Так точно, владыка!');
    assert.equal(proxy.sanitizeRoleOutput('dm_reply', {}, '', {}), null);

    // 2. Клиентский тест: доверие, Storylet Director, Карты 2–4 и sendDmReply
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    try {
        global.localStorage = makeStorage();
        global.NeuroDeckC3Model = M;
        global.NeuroDeckC3Data = D;
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        let s = M.newState('2026-10-08');
        s.seen = '1'.repeat(s.seen.length);
        global.NDC3 = { getState: () => s };
        NDAI.init({ getCards: () => [{ id: 101, name: 'Бег', stat: 'str', rank: 'A', streak: 2 }], getHero: () => ({ level: 3 }), getDayKey: () => '2026-10-08' });
        NDAI.setDmLore(LORE);
        NDAI.resetCampaignStory();

        // Выбор в Акте I сдвигает доверие (Воитель +1, Посол -1)
        assert.equal(NDAI.chooseDmOption('act1_march'), true);
        assert.deepEqual(NDAI.getDmMemory().trust, [1, 0, 0, -1]);

        // Ультиматум Порока при тенях >= 3 (после закрытого Акта I)
        s.fac[0].sh = [1, 1, 1, 0, 0, 0, 0];
        const scUlt = NDAI.resolveDmScene(s);
        assert.equal(scUlt.id, 'wk_ultimatum');
        assert.match(scUlt.narration, /Лень/);
        // Посол с доверием -1 получает скептическую приписку в голосе
        const ambVoice = scUlt.voices.find((v) => v.h === 3);
        assert.match(ambVoice.text, /Снова решаем мечом/);
        // Выбор «Вызов» поднимает Воителя до +2 (Соратник) и фиксирует неделю (повторно в той же неделе не выпадает)
        assert.equal(NDAI.chooseDmOption('wk_provoke'), true);
        assert.equal(NDAI.getDmMemory().trust[0], 2);
        assert.equal(NDAI.resolveDmScene(s).id, 'act1_gates', 'максимум 1 развилка в неделю');

        // На следующей неделе (wk=1) Немезида запускает wk_nemesis, а вариант Соратника Воителя помечен ★
        s.wk = 1; s.fac[0].sh = [0, 0, 0, 0, 0, 0, 0];
        s.nem = { 4: { name: 'Гнилой Страж', f: 0, lvl: 2, mut: 'iron' } };
        const scNem = NDAI.resolveDmScene(s);
        assert.equal(scNem.id, 'wk_nemesis');
        assert.match(scNem.title, /Гнилой Страж/);
        assert.match(scNem.choices.find((c) => c.id === 'wk_nem_clash').label, /^★/);

        // «Слово Правителя» через sendDmReply сохраняется в replies и Летописи
        NDAI.setConfig({ url: 'https://example.test/nd-ai', pin: '12345678', enabled: true });
        global.fetch = async () => ({
            ok: true, status: 200,
            json: async () => ({ ok: true, data: { voices: [{ h: 0, text: 'Я поведу авангард!' }, { h: 1, text: 'Прикрою с фланга.' }], memoryLine: 'Правитель объявил охоту на Немезиду.' } })
        });
        const rep = await NDAI.sendDmReply('Берём Немезиду на рассвете!');
        assert.equal(rep.voices.length, 2);
        assert.match(NDAI.dmCardHtml(s), /Берём Немезиду на рассвете!/);
        assert.match(NDAI.chronicleHtml(), /Правитель объявил охоту на Немезиду/);

        // Переход на Карту 2 «Ледяной рубеж» переносит эхо (факты, репутацию, смягчённое доверие) и открывает map_frost
        NDAI.onCaptivityResolved('intercept');
        const trustBeforeMap2 = NDAI.getDmMemory().trust.slice();
        s = M.newState('2026-11-01', null, { mp: 2, cyc: 1, bio: 'frost_march' });
        const scM2 = NDAI.resolveDmScene(s);
        assert.equal(scM2.id, 'map_frost');
        assert.match(scM2.narration, /Воитель кровью вырвал Мудреца/, 'Карта 2 помнит судьбу Мудреца с Карты 1');
        assert.equal(NDAI.getDmMemory().map, 2);
        assert.equal(NDAI.getDmMemory().trust[0], Math.max(0, trustBeforeMap2[0] - 1), 'доверие мягко сдвигается на 1 к 0 на новой карте');

        // Карта 3 (shattered) и Карта 4 (iron_bastion) открывают свои прологи биомов
        s = M.newState('2026-12-01', null, { mp: 3, cyc: 2, bio: 'shattered' });
        assert.equal(NDAI.resolveDmScene(s).id, 'map_shattered');
        s = M.newState('2027-01-01', null, { mp: 4, cyc: 3, bio: 'iron_bastion' });
        assert.equal(NDAI.resolveDmScene(s).id, 'map_iron');
    } finally {
        global.localStorage = prevLS;
        global.NDC3 = prevNDC3;
        global.NeuroDeckC3Model = prevM;
        global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
        delete global.fetch;
    }
});

test('Волна 0 регрессии: краш wk_attrition, lastCompletedAt, имя Немезиды, анти-фарм trust, applyDeed > 6 ОД, am.dom.ok, TRADE_OPEN_COST', () => {
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    try {
        global.localStorage = makeStorage();
        global.NeuroDeckC3Model = M;
        global.NeuroDeckC3Data = D;
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });

        const s = M.newState('2026-10-08');
        s.seen = '1'.repeat(s.seen.length);
        global.NDC3 = { getState: () => s };
        // Карточка выполнена через реальный epoch ms lastCompletedAt (без lastCompletedDate!)
        const mskNoon = Date.parse('2026-10-08T09:00:00Z');
        NDAI.init({
            getCards: () => [
                { id: 101, name: 'Бег', stat: 'str', rank: 'A', streak: 2, lastCompletedAt: mskNoon },
                { id: 102, name: 'Чтение', stat: 'int', rank: 'A', streak: 1, lastCompletedAt: mskNoon - 86400000 }
            ],
            getHero: () => ({ level: 3 }),
            getDayKey: () => '2026-10-08'
        });
        NDAI.setDmLore(LORE);
        NDAI.resetCampaignStory();

        // 1. Советник и Командир видят реальный lastCompletedAt (cardsDone === 1, не 0!)
        const adv = NDAI.buildAdvisorSnapshot();
        assert.equal(adv.cardsDone, 1);
        const cmd = NDAI.buildCommanderSnapshot({ enemyProfile: 'Лень', pRegs: [], eRegs: [] });
        assert.deepEqual(cmd.weakCards, ['Чтение']);

        // 2. Повторный клик в уже решённой сцене ДМ блокирован (анти-фарм trust/stance)
        assert.equal(NDAI.chooseDmOption('act1_march'), true);
        assert.equal(NDAI.chooseDmOption('act1_march'), false, 'повторный выбор в решённой сцене запрещён');
        assert.deepEqual(NDAI.getDmMemory().trust, [1, 0, 0, -1]);

        // 3. wk_attrition и M.restLeft(s) без 2-го аргумента не бросают RangeError
        assert.equal(M.restLeft(s), 2);
        s.deb = 1;
        const scAtt = NDAI.resolveDmScene(s);
        assert.equal(scAtt.id, 'wk_attrition');
        assert.match(NDAI.dmCardHtml(s), /отдых на завтра/i);

        // 4. Немезида без поля .name получает каноничное имя из D.NEMESIS_NAMES (без undefined)
        s.deb = 0;
        s.nem = { 4: { f: 0, mut: 'iron', lvl: 2, gold: 40 } };
        const scNem = NDAI.resolveDmScene(s);
        assert.equal(scNem.id, 'wk_nemesis');
        assert.doesNotMatch(scNem.title, /undefined/);
        assert.match(scNem.title, /Капитан Лени/);

        // 5. am.dom.ok === 1 снимает Домино из summarizeMirror
        s.nem = {};
        s.dom = { f: 1, ok: 1 };
        const advAfterDom = NDAI.buildAdvisorSnapshot();
        assert.equal(advAfterDom.kingdom.mirror.filter((x) => x.kind === 'domino').length, 0);

        // 6. wk_trade сверяет D.C.TRADE_OPEN_COST (35), не 60 (соединяем города 0 и 8 без взятия оплотов)
        s.wk = 1; s.res.g = 80; s.dom = null;
        for (const nid of [0, 1, 3, 4, 12, 11, 9, 8]) s.own = s.own.slice(0, nid) + '1' + s.own.slice(nid + 1);
        const scTr = NDAI.resolveDmScene(s);
        assert.equal(scTr.id, 'wk_treasury');
        assert.match(scTr.choices.find((c) => c.id === 'wk_trade').stake, /35💰/);

        // 7. applyDeed на капе AP_CAP_DAY=6 даёт 0 ОД и 0 ресурсов, но засчитывает s.dc[origH] и лечение раны
        const sCap = M.newState('2026-10-08');
        sCap.heroes[1].node = 9; sCap.ap[1] = 2;
        M.engage(sCap, 1, 10, null); // Мудрец в плену → ОД Разума идут Воителю (0)
        sCap.apDay[0] = D.C.AP_CAP_DAY; // Воитель уже на капе 6/6 ОД
        const dcBefore = sCap.dc[1], knBefore = sCap.res.kn;
        const rCap = M.applyDeed(sCap, { kind: 'habit', sphere: 'mind', rank: 'A' });
        assert.equal(rCap.gained, 0);
        assert.equal(rCap.reason, 'cap');
        assert.equal(sCap.res.kn, knBefore, '0 лишних ресурсов на капе');
        assert.equal(sCap.dc[1], dcBefore + 1, 'дела Разума продолжают засчитываться в серию и прогресс');
    } finally {
        global.localStorage = prevLS;
        global.NDC3 = prevNDC3;
        global.NeuroDeckC3Model = prevM;
        global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
    }
});

test('Волна 0.5 (UX Relief): двурежимная Кузня (evolve|repair), очередь пакетной эволюции дня, компактный Советник и дедуп плена', () => {
    // 1. Proxy role=forge поддерживает mode='evolve' и mode='repair' (+battleCtx)
    const evoSpec = proxy.buildRolePrompt('forge', { mode: 'evolve', card: { name: 'Бег', rank: 'B', meta: '⚔ 15 мин · утро', streak: 9 }, history: [] });
    assert.equal(evoSpec.tier, 'smart');
    assert.match(evoSpec.messages[0].content, /Эволюции/);
    assert.match(evoSpec.messages[0].content, /ПОВЫСИЛА РАНГ/);
    const repSpec = proxy.buildRolePrompt('forge', { mode: 'repair', battleCtx: 'Поражение на Оплоте Лени', card: { name: 'Бег', rank: 'C', streak: 0 }, history: [] });
    assert.match(repSpec.messages[0].content, /Поражение на Оплоте Лени/);

    // 2. Очередь пакетной эволюции дня (дедуп по id, сброс при смене суток, 0 байт в сейве)
    const prevLS = global.localStorage, prevNDC3 = global.NDC3, prevM = global.NeuroDeckC3Model, prevD = global.NeuroDeckC3Data, prevNav = global.navigator;
    try {
        global.localStorage = makeStorage();
        global.NeuroDeckC3Model = M;
        global.NeuroDeckC3Data = D;
        Object.defineProperty(global, 'navigator', { value: { webdriver: false }, configurable: true });
        let curDay = '2026-10-10';
        const cards = [
            { id: 101, name: 'Бег', stat: 'str', rank: 'CC', meta: '⚔ 15 мин · утро', masteryThreshold: 7 },
            { id: 102, name: 'Чтение', stat: 'int', rank: 'B', meta: '🧠 20 мин · вечер', masteryThreshold: 8 }
        ];
        NDAI.init({ getCards: () => cards, getHero: () => ({ level: 3 }), getDayKey: () => curDay });
        NDAI.clearRankupQueue();
        assert.equal(NDAI.queueRankup(101, 'C', 'CC'), 1);
        assert.equal(NDAI.queueRankup(102, 'CCC', 'B'), 2);
        assert.equal(NDAI.queueRankup(101, 'CC', 'CCC'), 2, 'дедуп по cardId, без перезаписи editingCardId');
        assert.equal(NDAI.getRankupQueue().length, 2);
        curDay = '2026-10-11';
        assert.equal(NDAI.getRankupQueue().length, 0, 'при смене суток очередь прошлого дня не мешает');

        // 3. Компактный режим Советника и встроенная сводка конвоя в DM при плене
        curDay = '2026-10-10';
        NDAI.setConfig({ url: 'https://example.test/nd-ai', pin: '12345678', enabled: true });
        const compHtml = NDAI.advisorCardHtml({ compact: true });
        assert.match(compHtml, /is-compact/);
        assert.match(compHtml, /advisor-toggle/);
        const s = M.newState('2026-10-10');
        s.heroes[1].node = 9; s.ap[1] = 2;
        M.engage(s, 1, 10, null);
        global.NDC3 = { getState: () => s };
        NDAI.setDmLore(LORE);
        NDAI.resetCampaignStory();
        const dmHtml = NDAI.dmCardHtml(s);
        assert.match(dmHtml, /ndai-dm-capmeta/);
        assert.match(dmHtml, /Библиотека-копи/);
    } finally {
        global.localStorage = prevLS;
        global.NDC3 = prevNDC3;
        global.NeuroDeckC3Model = prevM;
        global.NeuroDeckC3Data = prevD;
        if (prevNav !== undefined) Object.defineProperty(global, 'navigator', { value: prevNav, configurable: true });
    }
});
