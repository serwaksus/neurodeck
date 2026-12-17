'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 3 Habit Chains: STATE_GUARDS lazily preserves valid afterCardId, rejects self-links & junk', () => {
    const SG = require('../js/state-guards.js');
    const cleanNone = SG.sanitizeCard({ id: 10, name: 'Зарядка', stat: 'str' });
    assert.equal('afterCardId' in cleanNone, false, 'lazy 0-byte omission when unset');

    const cleanValid = SG.sanitizeCard({ id: 11, name: 'Душ', stat: 'str', afterCardId: 10 });
    assert.equal(cleanValid.afterCardId, 10);

    const cleanSelf = SG.sanitizeCard({ id: 12, name: 'Сама', stat: 'int', afterCardId: 12 });
    assert.equal('afterCardId' in cleanSelf, false, 'self-link rejected');

    const cleanBad = SG.sanitizeCard({ id: 13, name: 'Мусор', stat: 'wil', afterCardId: -5 });
    assert.equal('afterCardId' in cleanBad, false, 'negative id rejected');
});

test('Wave 3 Habit Chains: NDSmart cycle guard, explicit nextStackedCard priority, sortCardsForNow boost & Day Ritual nextChainCard', () => {
    const NDSmart = require('../js/smart-habits.js');
    const dayKey = '2026-12-17';
    const tsDone = Date.parse('2026-12-17T08:00:00+03:00');
    const mskKey = (ts) => {
        const d = new Date(Number(ts) + 3 * 3600000);
        return d.toISOString().slice(0, 10);
    };

    const cards = [
        { id: 1, name: 'Зарядка', stat: 'str', meta: '⚔ 15 мин · утро', lastCompletedAt: tsDone },
        { id: 2, name: 'Пробежка', stat: 'str', meta: '⚔ 20 мин · утро', lastCompletedAt: null },
        { id: 3, name: 'Чтение', stat: 'int', meta: '⚔ 15 мин · вечер', afterCardId: 1, lastCompletedAt: null },
        { id: 4, name: 'Дневник', stat: 'wil', meta: '⚔ 10 мин · вечер', afterCardId: 3, lastCompletedAt: null }
    ];

    // Cycle detection
    assert.equal(NDSmart.wouldCreateChainCycle(cards, 1, 1), true, 'self cycle blocked');
    assert.equal(NDSmart.wouldCreateChainCycle(cards, 1, 3), true, 'direct 2-cycle 1->3->1 blocked');
    assert.equal(NDSmart.wouldCreateChainCycle(cards, 1, 4), true, 'transitive 3-cycle 1->4->3->1 blocked');
    assert.equal(NDSmart.wouldCreateChainCycle(cards, 2, 4), false, 'acyclic chain 2 after 4 allowed');

    // nextStackedCard prioritizes explicit afterCardId (card 3) even though card 2 shares morning slot!
    const next = NDSmart.nextStackedCard(cards, cards[0], dayKey, mskKey);
    assert.equal(next.id, 3, 'explicit habit chain overrides same-slot fallback');

    // sortCardsForNow boosts triggered chain follower (card 3) above same-slot morning card (card 2)
    const sorted = NDSmart.sortCardsForNow(cards, 'morning', dayKey, mskKey);
    assert.equal(sorted[0].id, 3, 'triggered chain follower boosted to score=0 top of deck');
    assert.equal(sorted[1].id, 2, 'same-slot pending card comes second');

    // buildDayRitual exposes nextChainCard
    const rit = NDSmart.buildDayRitual(cards, { dayStreak: 5, cardHistory: {} }, { ap: [1, 0, 0, 0] }, dayKey, mskKey, tsDone);
    assert.ok(rit.nextChainCard && rit.nextChainCard.id === 3, 'Day Ritual surfaces triggered chain habit');
});

test('Wave 3 Merge: sync-merge preserves afterCardId and prunes dangling references', () => {
    const NDMerge = require('../js/sync-merge.js');
    const now = Date.parse('2026-12-17T12:00:00+03:00');
    const devA = {
        savedAt: now - 60000,
        gen: 2,
        hero: { level: 3, xp: 10, totalXp: 200, gold: 30, cardHistory: {} },
        stats: { str: { value: 3, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Зарядка', stat: 'str', rank: 'C' },
            { id: 2, name: 'Душ', stat: 'str', rank: 'C', afterCardId: 1 },
            { id: 3, name: 'Чтение', stat: 'int', rank: 'C', afterCardId: 999 }
        ],
        tasks: [],
        goals: []
    };
    const devB = {
        savedAt: now,
        gen: 2,
        hero: { level: 3, xp: 20, totalXp: 210, gold: 35, cardHistory: {} },
        stats: { str: { value: 3, attributePoints: 0 } },
        forged: [
            { id: 1, name: 'Зарядка', stat: 'str', rank: 'C' },
            { id: 2, name: 'Душ', stat: 'str', rank: 'C' },
            { id: 3, name: 'Чтение', stat: 'int', rank: 'C', afterCardId: 999 }
        ],
        tasks: [],
        goals: []
    };
    const res = NDMerge.mergeSaves(devA, devB);
    assert.equal(res.ok, true);
    const c2 = res.merged.forged.find((c) => c.id === 2);
    const c3 = res.merged.forged.find((c) => c.id === 3);
    assert.equal(c2.afterCardId, 1, 'afterCardId preserved from older device when unset on newer');
    assert.equal('afterCardId' in c3, false, 'dangling afterCardId=999 pruned cleanly');
});

test('Wave 3 UI & Bugfix Contracts: editCard title/cue fixes, hidden filter/chain controls on 1-card seed, Day Ritual focus bridge & task +1d postpone guard', () => {
    const appSrc = read('js/app.js');
    const html = read('index.html');

    // Both editCard bugs fixed
    assert.ok(appSrc.includes("_titleEl.textContent = '✏ Редактировать карточку'"), 'openEditCardDirect resets editCardTitle');
    assert.ok(appSrc.includes('var _cueRank = document.getElementById(\'editCardCue\')'), 'openEditCardAfterRankup populates editCardCue');
    assert.ok(appSrc.includes('delete c.afterCardId'), 'deleteCard cleans dangling afterCardId links');

    // Deck filter bar & editCardAfterRow hidden by default in HTML (0px visual baseline impact)
    assert.ok(html.includes('id="editCardAfterRow" hidden'), '#editCardAfterRow hidden by default');
    assert.ok(html.includes('id="deckFilterBar" hidden'), '#deckFilterBar hidden by default');
    assert.ok(appSrc.includes('if (!all || all.length < 6)'), 'deck filter only appears for 6+ cards');

    // Day Ritual Focus Siege bridge & task +1d postpone guard (rejects overdue tasks!)
    assert.ok(appSrc.includes('⏱ К Фокус-осаде') && appSrc.includes('[data-c3="fs-open"]'), 'Day Ritual links directly to active Focus Siege');
    assert.ok(appSrc.includes('function postponeTask(id)') && appSrc.includes('Просроченную задачу нельзя перенести'), 'postponeTask rejects overdue tasks to prevent ghost exploit');
});
