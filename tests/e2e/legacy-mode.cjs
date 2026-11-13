'use strict';
// Служебный режим наследия «Твердыни 2.0» (nd_c3=0) для e2e и плейтестов 2.0.
// С геймплея 3.5 Э1 игра по умолчанию — «Королевство»: тик, осада и вкладка 2.0 заморожены, поэтому всё, что проверяет 2.0,
// идёт в этом режиме (docs/plan/GAMEPLAY-3.5-SPEC.md, Э1, правило 1). Флаг ставится до скриптов страницы и переживает
// localStorage.clear() в сид-скриптах тестов.
//   const legacyMode = require('./legacy-mode.cjs');
//   legacyMode.use(test);            // весь файл Playwright Test (beforeEach на контекст)
//   await legacyMode(page);          // одна страница или контекст (в т.ч. в tools/*.cjs) — до первого goto
function initLegacy() {
    try {
        var put = function() { try { Storage.prototype.setItem.call(window.localStorage, 'nd_c3', '0'); } catch (e) {} };
        var clear = Storage.prototype.clear;
        Storage.prototype.clear = function() { clear.call(this); if (this === window.localStorage) put(); };
        put();
    } catch (e) {}
}
function legacyMode(target) { return target.addInitScript(initLegacy); }
legacyMode.use = function(test) { test.beforeEach(async ({ context }) => { await context.addInitScript(initLegacy); }); };
module.exports = legacyMode;
