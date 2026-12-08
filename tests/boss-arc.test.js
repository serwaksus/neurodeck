'use strict';
// Волна «Campaign 2.0 C5» — босс-арки: game-иконки 11 боссов, одноразовый лор-тост вступления,
// reward-choice в модалке итогов (артефакт / +1 венец сезона / снятие 1 руины), схема v13.
// Паттерн wave-g2: extractFn + new Function-харнесс — топ-левел app.js не исполняется.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const BD = require('../js/bosses-data.js');
const SG = require('../js/state-guards.js');
const S = require('../js/storage.js');
const IV = S.__storageInternals;
const BOSSES = BD.BOSSES;
const BOSS_ARTIFACTS = BD.BOSS_ARTIFACTS;

function extractBlock(anchor) {
    const start = app.indexOf(anchor);
    assert.ok(start > -1, 'anchor not found: ' + anchor);
    let depth = 0, end = -1;
    for (let i = app.indexOf('{', start); i < app.length; i++) {
        if (app[i] === '{') depth++;
        else if (app[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    assert.ok(end > -1, 'unbalanced braces after: ' + anchor);
    return app.slice(start, end + 1);
}
const extractFn = (name) => extractBlock('function ' + name + '(');

function iconPathsMap() { // ICON_PATHS из app.js — валидный JSON (все ключи/строки в кавычках)
    const m = app.match(/const ICON_PATHS = (\{[\s\S]*?\});\n/);
    assert.ok(m, 'ICON_PATHS найден');
    return JSON.parse(m[1]);
}

// ----------------------------------------------------------------
// Арт: 11 боссов на game-иконках (ICON_PATHS + файлы-исходники)
// ----------------------------------------------------------------

test('C5: у всех 11 боссов есть artIcon из ICON_PATHS, файлы gameicons на месте и без чёрного фона', () => {
    const paths = iconPathsMap();
    assert.equal(BOSSES.length, 11);
    BOSSES.forEach((b) => {
        assert.ok(b.artIcon, 'artIcon у босса ' + b.num);
        assert.ok(paths[b.artIcon], 'artIcon «' + b.artIcon + '» есть в ICON_PATHS (app.js)');
        assert.ok(paths[b.artIcon].length > 200, 'путь иконки не пустышка');
        const svgPath = path.join(root, 'img', 'gameicons', b.artIcon + '.svg');
        assert.ok(fs.existsSync(svgPath), 'исходник img/gameicons/' + b.artIcon + '.svg');
        const svg = fs.readFileSync(svgPath, 'utf8');
        assert.ok(svg.indexOf('M0 0h512v512H0z') === -1, 'чёрный фон-прямоугольник удалён');
        assert.ok(svg.indexOf('viewBox="0 0 512 512"') !== -1, 'viewBox 512');
    });
    const uniq = new Set(BOSSES.map((b) => b.artIcon));
    assert.equal(uniq.size, 11, 'иконки боссов уникальны');
});

// ----------------------------------------------------------------
// Победа над боссом: pendingReward + получение трофея (Ф4: только трофей Королевства)
// ----------------------------------------------------------------

function defeatBoss1(e, day) { // 3 фазы за день не пройти (кап 2) — D1: 2 фазы, D2: финал
    e.fns.requestBossChallenge(1);
    e.fns.bossProgressTick({ cards: 3, questsAll: false, gold: 0, streakAlive: true });
    e.fns.bossProgressTick({ cards: 99, streakAlive: true });
    return e; // phase 2
}

test('C5: победа — defeated + pendingReward, тост ведёт к получению трофея', () => {
    const e = defeatBoss1(env({ day: 'D1', goldGoal: 50 }), 'D1');
    const e2 = env({ day: 'D2', goldGoal: 50, hero: e.HERO });
    e2.fns.requestBossChallenge(1);
    e2.fns.bossProgressTick({ cards: 0, gold: 100 }); // финальная gold-фаза
    assert.deepEqual(e2.HERO.bosses.defeated, [1]);
    assert.equal(e2.HERO.bosses.pendingReward, 1, 'босс ждёт получения трофея');
    assert.ok(e2.calls.toast.some((x) => x.t.indexOf('повержен') !== -1 && x.b.indexOf('Пастуший Посох') !== -1), 'тост: повержен + имя трофея');
});

test('C5: bossArtifactMult — pending гасит артефакт, старый crown снимает, artifact возвращает, легаси-дефолт цел', () => {
    const legacy = env({ hero: { bosses: { defeated: [1], activeNum: null, phase: 0, attemptDay: null, closedDay: null } } });
    assert.equal(legacy.fns.bossArtifactMult('tax', 1), 1.05, 'легаси-дефолт: артефакт без записи о выборе');
    const pend = env({ hero: { bosses: { defeated: [1], pendingReward: 1 } } });
    assert.equal(pend.fns.bossArtifactMult('tax', 1), 1, 'pending: награда не выбрана — пассива нет');
    const crown = env({ hero: { bosses: { defeated: [1], rewardChoice: { 1: 'crown' } } } });
    assert.equal(crown.fns.bossArtifactMult('tax', 1), 1, 'выбран старый венец — артефакта нет');
    const art = env({ hero: { bosses: { defeated: [1], rewardChoice: { 1: 'artifact' } } } });
    assert.equal(art.fns.bossArtifactMult('tax', 1), 1.05, 'выбран артефакт — пассив работает');
});

test('C5: chooseBossReward artifact — трофей получен, pending очищен, мусорный choice игнорируется', () => {
    const e = env({ day: 'D1', hero: { bosses: { defeated: [1], pendingReward: 1 } } });
    assert.equal(e.fns.bossArtifactMult('tax', 1), 1, 'до получения пассива нет');
    e.fns.chooseBossReward('hack');
    assert.equal(e.HERO.bosses.pendingReward, 1, 'неизвестный выбор проигнорирован');
    e.fns.chooseBossReward('artifact');
    assert.equal(e.HERO.bosses.pendingReward, null, 'pending снят');
    assert.equal(e.HERO.bosses.rewardChoice[1], 'artifact');
    assert.equal(e.fns.bossArtifactMult('tax', 1), 1.05, 'после получения трофей работает');
    assert.ok(e.calls.toast.some((x) => x.t.indexOf('Трофей твой') !== -1), 'тост трофея');
});

test('C5: maybePendingBossReward — висящий выбор предлагается снова, битый pending очищается', () => {
    const e = env({ capturedN: 20, day: 'D1', hero: { bosses: { defeated: [1], pendingReward: 1 } } });
    e.fns.maybePendingBossReward();
    assert.ok(e.calls.modal.some((x) => x === 1), 'модалка предложена (num=1)');
    const stale = env({ capturedN: 20, day: 'D1', hero: { bosses: { defeated: [], pendingReward: 42 } } });
    stale.fns.maybePendingBossReward();
    assert.equal(stale.HERO.bosses.pendingReward, null, 'битый номер вычищен');
});

// ----------------------------------------------------------------
// Схема v13: sanitizeHero + миграция v12→v13
// ----------------------------------------------------------------

test('C5: sanitizeHero bosses — introSeen/rewardChoice/pendingReward в whitelist, мусор вычищается', () => {
    const out = SG.sanitizeHero({ bosses: { defeated: [1], introSeen: [1, 2, 99, 'x', 2], rewardChoice: { 1: 'crown', 3: 'junk', 12: 'ruin', 5: 'artifact' }, pendingReward: 3 } });
    assert.deepEqual(out.bosses.introSeen, [1, 2], 'только валидные номера, дедуп');
    assert.deepEqual(out.bosses.rewardChoice, { 1: 'crown', 5: 'artifact' }, 'junk-значения и номера >11 выкинуты');
    assert.equal(out.bosses.pendingReward, 3);
});

test('C5: миграция v12→v13 — дефолты полей босс-арок, мусор клэмпится, idempotent', () => {
    const d = { v: 12, hero: { bosses: { defeated: [1], activeNum: null, phase: 0 } } };
    IV.migrateSyncData(d);
    assert.equal(d.v, 14, 'v12-мигрант доводится до текущей схемы (P11: v14 поверх C5)');
    assert.deepEqual(d.hero.bosses.introSeen, [], 'дефолт introSeen');
    assert.deepEqual(d.hero.bosses.rewardChoice, {}, 'дефолт rewardChoice');
    assert.equal(d.hero.bosses.pendingReward, null, 'дефолт pendingReward');
    assert.deepEqual(d.hero.bosses.defeated, [1], 'победы не потеряны');
    const junk = { v: 12, hero: { bosses: { defeated: [1], introSeen: [99, 2, 2, 'x'], rewardChoice: { 1: 'crown', 2: 'hack', 15: 'ruin' }, pendingReward: 77 } } };
    IV.migrateSyncData(junk);
    assert.deepEqual(junk.hero.bosses.introSeen, [2], 'мусор выкинут, дедуп');
    assert.deepEqual(junk.hero.bosses.rewardChoice, { 1: 'crown' });
    assert.equal(junk.hero.bosses.pendingReward, null, 'битый pending → null');
    const noBosses = { v: 12, hero: { name: 'Безымянный' } };
    IV.migrateSyncData(noBosses);
    assert.ok(!noBosses.hero.bosses, 'без bosses-объекта — ленивые дефолты отдаются app.js');
    const snap = JSON.stringify(d.hero.bosses);
    IV.migrateSyncData(d);
    assert.equal(JSON.stringify(d.hero.bosses), snap, 'idempotent');
});

// ----------------------------------------------------------------
// Интеграции-контракты (source pins, паттерн wave-g2)
// ----------------------------------------------------------------

test('C5: интеграции в app.js — модалка, диспетчер, хук вступления, возврат pending', () => {
    assert.ok(app.indexOf('id="bossRewardModal"') === -1 && fs.readFileSync(path.join(root, 'index.html'), 'utf8').indexOf('id="bossRewardModal"') !== -1, 'модалка в index.html');
    assert.ok(app.indexOf("case 'boss-reward'") !== -1, 'кейс диспетчера выбора награды');
    assert.ok(app.indexOf("case 'close-boss-reward'") !== -1, 'кейс закрытия модалки');
    assert.ok(app.indexOf("if (view === 'strongholds' && typeof maybePendingBossReward === 'function') maybePendingBossReward();") !== -1, 'возврат незакрытого выбора при входе в Королевство');
    assert.ok(app.indexOf('bossRewardModal: closeBossRewardModal') !== -1, 'Esc/оверлей-закрытие в MODAL_CLOSE_FNS');
    const sg = fs.readFileSync(path.join(root, 'js', 'state-guards.js'), 'utf8');
    assert.ok(sg.indexOf('introSeen') !== -1 && sg.indexOf('pendingReward') !== -1, 'sanitize новых полей');
    assert.equal(IV.SCHEMA_VERSION, 14, 'SCHEMA_VERSION 14');
});

// ----------------------------------------------------------------
// Харнесс (паттерн wave-g2: new Function + стабы)
// ----------------------------------------------------------------

const ARC_FNS = ['ensureBossesState', 'bossOf', 'bossAttemptAvailable', 'requestBossChallenge', 'bossEscalation', 'bossTodayStats', 'bossPhaseCheck', 'bossPhaseLabel', 'bossProgressTick', 'bossArtifactMult', 'bossRewardOptionHtml', 'showBossRewardChoice', 'closeBossRewardModal', 'chooseBossReward', 'maybePendingBossReward', 'ensureSeason'];

function env({ day = 'D1', hero = null, goldGoal = 50, season = null, extra = {} } = {}) {
    const calls = { toast: [], panel: [], modal: [] };
    const H = hero || { bosses: null };
    const stubs = Object.assign({
        HERO: H, BOSSES: BOSSES, BOSS_ARTIFACTS: BOSS_ARTIFACTS,
        ensureStrongholdState: () => {},
        getMSKDayKey: () => day, dailyGoldGoal: () => goldGoal, dailyQuests: null,
        season: season, STATE_GUARDS: SG,
        document: { getElementById: function(id) { return null; } },
        showToast: (t, b, k) => calls.toast.push({ t: t, b: b, k: k }),
        sfxError: () => {}, sfxGoalComplete: () => {}, haptic: () => {}, saveSoon: () => {}
    }, extra);
    const keys = Object.keys(stubs);
    const vals = keys.map((k) => stubs[k]);
    const decls = ARC_FNS.map(extractFn);
    const shim = 'function showBossRewardChoice(b) { if (b && typeof b.num === "number") (typeof __modalSink === "function") && __modalSink(b.num); }';
    const names = ARC_FNS.map((n) => n + ': ' + n).join(', ');
    const fns = new Function(...keys, '__modalSink', decls.join('\n') + '\n' + shim + '\nreturn { ' + names + ' };')(...vals, (num) => calls.modal.push(num));
    return { fns: fns, HERO: H, season: stubs.season, calls: calls };
}
