// ============ СИСТЕМА LEARN BY DOING ============
// P21: аудио-микшер живёт в js/audio.js (глобаль NDAudio): категории master/music/ui/siege/reward,
// громкости/мьюты в localStorage (neurodeck_audio), никакого автозапуска до первого взаимодействия
// (правило 20; unlock — одноразовые слушатели внутри audio.js). Тоны разнесены по категориям:
// ui — отклик действий (карта выполнена, ковка, экипировка, ошибки), siege — военные неудачи
// (провал штурма/боя, восстание, клятва, цель, неуплата содержания), reward — победные джинглы
// (ранг, уровень, босс, цель, крит сундука), music — зарезервирована, по умолчанию выключена.
function ndSfx(cat, freq, duration, type, vol, slide) {
    if (typeof NDAudio !== 'undefined' && NDAudio && typeof NDAudio.tone === 'function') NDAudio.tone(cat, freq, duration, type, vol, slide);
}
function sfxHit() { ndSfx('ui', 200, 0.12, 'square', 0.12, 100); }
function sfxCrit() { ndSfx('reward', 400, 0.08, 'square', 0.15); setTimeout(function() { ndSfx('reward', 600, 0.08, 'square', 0.15); }, 60); setTimeout(function() { ndSfx('reward', 800, 0.15, 'square', 0.12); }, 120); }
function sfxRankUp() { ndSfx('reward', 300, 0.1, 'square', 0.12); setTimeout(function() { ndSfx('reward', 450, 0.1, 'square', 0.12); }, 80); setTimeout(function() { ndSfx('reward', 600, 0.1, 'square', 0.12); }, 160); setTimeout(function() { ndSfx('reward', 900, 0.25, 'triangle', 0.1); }, 240); }
function sfxLevelUp() { [400,500,600,700,800,1000].forEach(function(f, i) { setTimeout(function() { ndSfx('reward', f, 0.12, 'square', 0.1); }, i * 70); }); }
function sfxFail() { ndSfx('siege', 300, 0.15, 'sawtooth', 0.1, 100); }
function sfxForge() { ndSfx('ui', 150, 0.1, 'square', 0.1); setTimeout(function() { ndSfx('ui', 250, 0.15, 'square', 0.1); }, 100); setTimeout(function() { ndSfx('ui', 400, 0.2, 'triangle', 0.08); }, 200); }
function sfxGoalComplete() { ndSfx('reward', 500, 0.1, 'square', 0.1); setTimeout(function() { ndSfx('reward', 650, 0.1, 'square', 0.1); }, 80); setTimeout(function() { ndSfx('reward', 800, 0.1, 'square', 0.1); }, 160); setTimeout(function() { ndSfx('reward', 1000, 0.3, 'triangle', 0.08); }, 240); }
function sfxBossDefeated() { [200,300,400,500,600,800,1000,1200].forEach(function(f, i) { setTimeout(function() { ndSfx('reward', f, 0.15, 'square', 0.1); }, i * 100); }); }
function sfxEquip() { ndSfx('ui', 350, 0.08, 'triangle', 0.1); setTimeout(function() { ndSfx('ui', 500, 0.12, 'triangle', 0.08); }, 60); }
function sfxError() { ndSfx('ui', 150, 0.2, 'square', 0.1, 80); }
function haptic(type) {
    try {
        if (typeof NDNative !== 'undefined' && NDNative && typeof NDNative.haptic === 'function' && NDNative.haptic(type)) return;
        var tg = window.Telegram && Telegram.WebApp && Telegram.WebApp.HapticFeedback;
        if (tg) {
            if (type === 'light') tg.impactOccurred('light');
            else if (type === 'medium') tg.impactOccurred('medium');
            else if (type === 'heavy') tg.impactOccurred('heavy');
            else if (type === 'rigid') tg.impactOccurred('rigid');
            else if (type === 'success') tg.notificationOccurred('success');
            else if (type === 'warning') tg.notificationOccurred('warning');
            else if (type === 'error') tg.notificationOccurred('error');
        } else { // P22: браузерный фоллбэк — navigator.vibrate (Android Chrome; iOS Safari не умеет — тихо)
            var _vb = (typeof ND_HAPTIC_VIBES !== 'undefined' && ND_HAPTIC_VIBES && ND_HAPTIC_VIBES[type]) || null;
            if (_vb && typeof navigator !== 'undefined' && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(_vb);
        }
    } catch(e) {}
}
/* ============ P22: game feel — haptics-матрица + гейт анимаций (правила 19/21) ============ */
var ND_HAPTIC_VIBES = { light: 15, medium: 30, heavy: 50, rigid: 10, success: [15, 40, 30], warning: [30, 40, 30], error: [60, 40, 60] }; // мс-паттерны navigator.vibrate
var ND_HAPTICS = { // матрица «событие → тактильный тип Telegram HapticFeedback»: новые точки касания зовут hapticFor('событие'), а не сырой haptic('тип')
    'card.complete': 'light', 'card.skip': 'warning', 'card.crit': 'success',
    'quest.done': 'success', 'level.up': 'success', 'rank.up': 'medium',
    'view.switch': 'light', 'sync.done': 'success',
    'economy.build': 'medium', 'economy.hire': 'heavy', 'error.generic': 'warning',
    'boss.defeated': 'heavy', 'boss.reward.reveal': 'success', 'boss.reward.claim': 'success',
    'siege.prep.set': 'light', 'siege.prep.cancel': 'light', 'siege.store.buy': 'light'
};
function hapticFor(event) { // P22: семантический вызов из матрицы; неизвестное событие — тишина (null)
    var t = (typeof ND_HAPTICS !== 'undefined' && ND_HAPTICS) ? ND_HAPTICS[event] : null;
    if (t && typeof haptic === 'function') haptic(t);
    return t || null;
}
function ndMotionOk() { // P22: единый гейт game-feel секвенций (правило 19): reduced-motion или eco → без анимаций
    if (typeof ecoOn === 'function' && ecoOn()) return false;
    if (typeof NeuroDeckPerf !== 'undefined' && NeuroDeckPerf && typeof NeuroDeckPerf.prefersReducedMotion === 'function' && NeuroDeckPerf.prefersReducedMotion()) return false;
    return true;
}
function siegePrepAnimate() { // P22: вспышка панели подготовки осады — отклик на выбор подхода/покупку ресурса (гейт ndMotionOk)
    if (typeof ndMotionOk === 'function' && !ndMotionOk()) return false;
    var el = document.querySelector('.siege-prep');
    if (!el) return false;
    el.classList.remove('sh-prep-flash');
    void el.offsetWidth; // рестарт keyframe при повторном срабатывании подряд
    el.classList.add('sh-prep-flash');
    setTimeout(function() { el.classList.remove('sh-prep-flash'); }, 700);
    return true;
}
const ATTR_POOL_THRESHOLD = 5;
function getStatThreshold(value) {
return 5 + Math.floor(value * 1.5);
}
const HERO_XP_CURVE = [50, 100, 200, 380, 700, 1300, 2400, 4500, 8500, 16000, 22000, 30000, 40000, 52000, 68000];
function getXpToNext(level) {
if (level - 1 < HERO_XP_CURVE.length) return HERO_XP_CURVE[level - 1];
return Math.floor(HERO_XP_CURVE[HERO_XP_CURVE.length - 1] * Math.pow(1.65, level - HERO_XP_CURVE.length));
}
const RANK_PROGRESSION = ['C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS'];
const RANK_PHRASES = {
'C':'Пробуждение', 'CC':'Сила крепнет', 'CCC':'Воля закаляется',
'B':'Путь воина', 'BB':'Сталь и дух', 'BBB':'Непреклонный',
'A':'Мастерство', 'AA':'Совершенство', 'AAA':'Величие',
'S':'Легенда', 'SS':'Миф', 'SSS':'Бессмертный'
};
function getNextRank(current) {
const idx = RANK_PROGRESSION.indexOf(current);
if (idx === -1 || idx >= RANK_PROGRESSION.length - 1) return null;
return RANK_PROGRESSION[idx + 1];
}
const HERO = {
name: 'Странник', title: '«Тот, кто только начал путь»',
level: 1, xp: 0, xpToNext: 50, totalXp: 0, gold: 30,
consecutivePerfectDays: 0,
streakShields: 0,
dailyCompletions: 0, dailySkips: 0,
lastSessionAt: Date.now(), dailyUniqueStats: {}, cardHistory: {}, lastWeeklyReport: null,
doctrines: { t1: null, t2: null, t3: null }, // Г1-2: военные доктрины
pityCounter: 0
};
const STATS = {
str: { name: 'Сила',      icon: '⚔', desc: 'Урон',       color: '#c73e4d', dark: '#8b2635', value: 3, max: 100, attributePoints: 0 },
end: { name: 'Стойкость', icon: '🛡', desc: 'Оборона',    color: '#60a5fa', dark: '#2563eb', value: 3, max: 100, attributePoints: 0 },
int: { name: 'Интеллект', icon: '🧠', desc: 'XP бонус',   color: '#c084fc', dark: '#7c3aed', value: 3, max: 100, attributePoints: 0 },
cha: { name: 'Харизма',   icon: '🎭', desc: 'Шанс крита', color: '#fbbf24', dark: '#b45309', value: 3, max: 100, attributePoints: 0 },
wil: { name: 'Воля',      icon: '🧘', desc: 'Стрик',      color: '#34d399', dark: '#047857', value: 3, max: 100, attributePoints: 0 },
agi: { name: 'Ловкость',  icon: '⚡', desc: 'Скорость',   color: '#fb923c', dark: '#c2410c', value: 3, max: 100, attributePoints: 0 },
};
function ndHashStr(s) { var h = 2166136261 >>> 0; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function ndMulberry32(seed) { var a = seed >>> 0; return function() { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function getLootChance(card) { return 0.05 + Math.min(0.05, (card.streak || 0) * 0.0025); }
function lootPityCheck(card) {
var n = (HERO.pityCounter || 0) + 1;
HERO.pityCounter = n;
var chance = getLootChance(card);
if (n >= 25) { HERO.pityCounter = 0; return true; }
var cid = (card && card.id != null) ? card.id : '0';
var day = (typeof getMSKDayKey === 'function') ? getMSKDayKey() : new Date().toISOString().slice(0, 10);
return ndMulberry32(ndHashStr(cid + '|' + day + '|' + n))() < chance;
}
const STARTER_DECK = [
    { name: 'Зарядка 10 мин',     stat: 'str', time: 'утро',  duration: 10 },
    { name: 'Читать 20 мин',      stat: 'int', time: 'вечер', duration: 20 },
    { name: 'Цифровой детокс',    stat: 'wil', time: 'утро',  duration: 0  },
    { name: 'Прогулка 30 мин',    stat: 'end', time: 'день',  duration: 30 }
];
const RANK_COLORS = {
C: { color: '#9ca3af', bg: 'rgba(156, 163, 175, 0.15)', glow: 'rgba(156, 163, 175, 0.5)' },
B: { color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.15)',  glow: 'rgba(96, 165, 250, 0.5)' },
A: { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.15)', glow: 'rgba(192, 132, 252, 0.5)' },
S: { color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.2)',   glow: 'rgba(251, 191, 36, 0.7)' },
};
function getRankColorInfo(rank) {
if (rank === 'CC' || rank === 'CCC') return RANK_COLORS.C;
if (rank === 'BB' || rank === 'BBB') return RANK_COLORS.B;
if (rank === 'AA' || rank === 'AAA') return RANK_COLORS.A;
if (rank === 'SS' || rank === 'SSS') return RANK_COLORS.S;
return RANK_COLORS[rank] || RANK_COLORS.C;
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
function ndMedal(art, tone, cls) { return '<span class="nd-medal tone-' + (tone || 'iron') + (cls ? ' ' + cls : '') + '" aria-hidden="true" style="--art:url(../img/gameicons/' + art + '.svg)"></span>'; } // медальон-силуэт (game-icons, CC BY 3.0)
function ndIcon(name) { return '<svg class="icn" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; } // визуал-план 0.5: иконки UI-хрома — SVG-спрайт, не эмодзи
const STATE_GUARDS = window.NeuroDeckStateGuards;
function ecoOn() { return !!(window.NeuroDeckPerf && window.NeuroDeckPerf.isEco()); }

document.addEventListener('click', function(e) {
var el = e.target.closest('[data-action]');
if (!el) return;
var action = el.dataset.action;
switch(action) {
case 'switch-view': switchView(el.dataset.view); break;
case 'open-sync-modal': openSyncModal(); if (window.NDAI && typeof NDAI.syncSettingsUI === 'function') NDAI.syncSettingsUI(); if (window.NDVpsSync && typeof NDVpsSync.renderSection === 'function') NDVpsSync.renderSection(); if (window.NDNative && typeof NDNative.renderReminderSection === 'function') NDNative.renderReminderSection(); break;
case 'close-sync-modal': closeSyncModal(); break;
case 'vps-pair': if (window.NDVpsSync) { NDVpsSync.createPairCode().then(function(r) { if (FORGED.length > 0) saveToCloud(); showToast('🔑 Код на 10 мин', r.code, 'save'); }).catch(function(err) { showToast('Ошибка связи', String(err && err.message || err), 'blood'); }); } break;
case 'vps-copy-code': if (window.NDVpsSync && NDVpsSync.getLastPairCode()) { var _vc = NDVpsSync.getLastPairCode(); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(_vc).then(function() { showToast('📋 Код скопирован', _vc, 'save'); }).catch(function() { fallbackCopy(_vc, '📋 Код скопирован', _vc); }); else fallbackCopy(_vc, '📋 Код скопирован', _vc); } break;
case 'vps-claim': if (window.NDVpsSync) { var _inp = document.getElementById('vpsPairInput'); NDVpsSync.claimPairCode(_inp ? _inp.value : '').then(function() { if (_inp) _inp.value = ''; showToast('✓ Устройства связаны', 'Загружаю общий прогресс...', 'save'); syncAfterVpsClaim(); }).catch(function() { showToast('Код не найден', 'Проверь 6 знаков (действует 10 мин)', 'blood'); }); } break;
case 'vps-unlink': if (window.NDVpsSync) { NDVpsSync.unlink(); showToast('Общий синк отключён', 'Локальный сейв сохранён', 'save'); } break;
case 'native-rem-save': if (window.NDNative) { var _en = document.getElementById('nativeRemEnabled'), _tm = document.getElementById('nativeRemTime'), _p = (_tm && _tm.value ? _tm.value : '21:00').split(':'), _h = parseInt(_p[0], 10), _m = parseInt(_p[1], 10); NDNative.syncReminders({ enabled: Boolean(_en && _en.checked), hour: Number.isFinite(_h) ? _h : 21, min: Number.isFinite(_m) ? _m : 0 }).then(function() { showToast('🔔 Напоминания сохранены', '', 'save'); }); } break;
case 'save-cloud': saveToCloud(); break;
case 'load-cloud': loadFromCloud(); break;
case 'copy-share-link': copyShareLink(); break;
case 'share-link': shareLinkNative(); break;
case 'download-sync-file': downloadSyncFile(); break;
case 'undo-import': ndUndoImport(); break;
case 'choose-sync-file': document.getElementById('syncFileInput').click(); break;
case 'export-json': exportJson(); break;
case 'export-metrics': exportMetrics(); break; // A2
case 'reset-all-data': resetAllData(); break;
case 'set-reminder-freq':
if (typeof showReminderFreqToast === 'function') showReminderFreqToast(el.dataset.mode);
break;
case 'new-game-keep-cards': newGameKeepCards(); break;
case 'full-wipe-all': fullWipeAll(); break;
case 'toggle-notif': toggleNotif(); break;
case 'deep-recovery': deepRecovery(); break;
case 'set-perf': if (el.dataset.mode && window.NeuroDeckPerf) { var prevPerfMode = window.NeuroDeckPerf.getMode(); if (window.NeuroDeckPerf.setMode(el.dataset.mode) && prevPerfMode !== el.dataset.mode) { renderPerfStatus(); showToast('⚡ Режим изменён', { 'auto': 'Авто — эффекты зависят от системных настроек', 'eco': 'Эко — минимальная графика', 'performance': 'Все эффекты включены', 'low': 'Экономный режим — меньше анимаций', 'effects-off': 'Анимации отключены' }[el.dataset.mode] || el.dataset.mode); } } break;
case 'audio-mute': toggleAudioMute(String(el.dataset.cat || '')); break; // P21: мьют категории микшера
case 'audio-reset': resetAudioMixer(); break; // P21: вернуть громкости/мьюты по умолчанию
case 'close-return-modal': closeReturnModal(); break;
case 'return-go-deck': closeReturnModal(); switchView('deck'); showToast('⚔ Одна карточка', 'Выполни первую попавшуюся — остальное догонит', 'save'); break; // G1: comeback-план
case 'select-evolution': (function(sel) { document.querySelectorAll('#editEvolutionChips .stat-chip').forEach(function(c) { c.classList.toggle('selected', c === sel); }); pendingEvolutionPath = sel.dataset.path || null; })(el); break;
case 'prestige-card': prestigeCard(parseInt(el.dataset.id)); break;
case 'close-weekly-report': closeWeeklyReportModal(); break;
case 'sh-daily-quest': completeDailyQuest(el.dataset.qid); break;
case 'boss-challenge': requestBossChallenge(parseInt(el.dataset.num)); break; // Поверенные Тьмы
case 'boss-reward': if (typeof chooseBossReward === 'function') chooseBossReward(String(el.dataset.reward || '')); break;
case 'close-boss-reward': if (typeof closeBossRewardModal === 'function') closeBossRewardModal(); break;
case 'totem-choose': requestTotem(el.dataset.id); break;
case 'treasury-info': showTreasuryBreakdown(); break;
case 'pomodoro-toggle': togglePomodoro(parseInt(el.dataset.id)); break;
case 'pomodoro-stop': (function(pid) { delete pomodoroState().active[pid]; if (window.NDC3 && NDC3.act && NDC3.act.abortFocusSiegeIfCard) NDC3.act.abortFocusSiegeIfCard(parseInt(pid, 10)); saveGameState(); renderDashboard(); })(el.dataset.id); break;
case 'km-chronicle-open': showChronicle(); break;
case 'km-chronicle-close': closeChronicle(); break;
case 'accept-starter-deck': acceptStarterDeck(); break;
case 'close-starter-deck': closeStarterDeck(); break;
case 'toggle-help': toggleHelp(); break;
case 'open-forge': openForge(); break;
case 'close-forge': closeForge(); break;
case 'forge-card': forgeCard(); break;
case 'select-forge-stat': selectedStat = el.dataset.stat; updateStatChips(); break;
case 'sched-mode': _schedPicker && _schedPicker.mode(el.dataset.scope, el.dataset.mode); break;
case 'sched-day': _schedPicker && _schedPicker.toggleDay(el.dataset.scope, parseInt(el.dataset.day, 10)); break;
case 'sched-preset': _schedPicker && _schedPicker.preset(el.dataset.scope, el.dataset.days); break;
case 'sched-target': _schedPicker && _schedPicker.target(el.dataset.scope, parseInt(el.dataset.target, 10)); break;
case 'close-edit-card': closeEditCard(); break;
case 'select-edit-stat':
document.querySelectorAll('#editStatChips .stat-chip').forEach(function(c) {
c.classList.toggle('selected', c.dataset.stat === el.dataset.stat);
});
break;
case 'skip-edit-card': skipEditCard(); break;
case 'save-edit-card': saveEditCard(); break;
case 'ai-save-test':
case 'ai-disable':
case 'ai-forge-card':
if (window.NDAI && typeof NDAI.handleAction === 'function') NDAI.handleAction(action, el);
break;
case 'ai-forge-edit':
if (editingCardId && window.NDAI && typeof NDAI.openForgeModal === 'function') { var _afId = editingCardId; closeEditCard(); NDAI.openForgeModal(_afId); }
break;
case 'open-evo-batch': openEvolutionBatch(); break;
case 'open-goal-modal': openGoalModal(); break;
case 'close-goal-modal': closeGoalModal(); break;
case 'select-goal-type': selectedGoalType = el.dataset.type; updateGoalTypeSelection(); break;
case 'select-goal-stat': selectedGoalStat = el.dataset.stat; updateGoalStatChips(); break;
case 'create-goal': createGoal(); break;
case 'filter-goals':
document.querySelectorAll('.goal-filter').forEach(function(x) { x.classList.remove('active'); });
el.classList.add('active');
currentGoalFilter = el.dataset.filter;
renderGoals();
break;
case 'arm-save': armSaveSet(Number(el.dataset.index)); break;
case 'arm-wear': armWearSet(Number(el.dataset.index)); break;
case 'arm-cycle': armCycle(el.dataset.slot); break;
case 'arm-hand': {
    var fitting = armChoice();
    if (fitting && !fitting.worn && NDArmory.isRing(fitting.slot)) {
        armView.ring = fitting.slot === 'ring1' ? 'ring2' : 'ring1';
        armView.current = false;
        renderSlots();
    }
    break;
}
case 'arm-zoom': armView.zoom = !armView.zoom; renderPaperdollFigure(); break;
case 'arm-compare': armView.current = !armView.current; renderPaperdollFigure(); break;
case 'arm-cancel': armChoose(null); break;
case 'arm-retry': renderSlots(); renderBackpack(); updateHeroAvatarSprites(); break;
case 'filter-backpack':
document.querySelectorAll('.backpack-tab').forEach(function(x) { x.classList.remove('active'); });
el.classList.add('active');
currentFilter = el.dataset.filter;
armChoose(null);
break;
case 'open-task-modal': openTaskModal(); break;
case 'close-task-modal': closeTaskModal(); break;
case 'select-task-tier': selectedTaskTier = el.dataset.tier; updateTaskTierSelection(); break;
case 'select-task-sphere': selectedTaskSphere = el.dataset.sphere; updateTaskSphereSelection(); break; // кампания 3.0
case 'create-task': createTask(); break;
case 'complete-task': completeTask(parseInt(el.dataset.id)); break;
case 'claim-task-gold': claimTaskChest(parseInt(el.dataset.id), 'gold'); break;
case 'claim-task-xp': claimTaskChest(parseInt(el.dataset.id), 'xp'); break;
case 'delete-task': deleteTask(parseInt(el.dataset.id)); break;
case 'complete-card': completeCard(e, parseInt(el.dataset.id)); break;
case 'spark-card': sparkCard(e, parseInt(el.dataset.id)); break;
case 'crown-tradition': crownTradition(e, parseInt(el.dataset.id)); break;
case 'tg-add-home': ndTgAddHome(); break;
case 'tg-dismiss-home': ndTgDismissHome(); break;
case 'fail-card': failCard(e, parseInt(el.dataset.id)); break;
case 'edit-card': openEditCardDirect(parseInt(el.dataset.id)); break;
case 'delete-card': deleteCard(parseInt(el.dataset.id)); break;
case 'equip-item': equipItem(el.dataset.uid); break;
case 'unequip-item': unequipItem(el.dataset.slot); break;
case 'discard-item': discardItem(el.dataset.uid); break;
case 'reforge-relics': reforgeRelics(el.dataset.rank); break;
case 'toggle-goal-step': toggleGoalStep(parseInt(el.dataset.id), parseInt(el.dataset.step)); break;
case 'delete-goal': deleteGoal(parseInt(el.dataset.id)); break;
}
});

let FORGED = [];
let forgedIdCounter = 100;
function getCardDaysActive(card) {
if (!card.firstCompletedAt) return 0;
const diffMs = Date.now() - card.firstCompletedAt;
return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}
function getStreakBonus(card) {
var streak = card.streak || 0;
return 1.0 + Math.min(1.0, streak * 0.05);
}
function getStreakBonusLabel(mult) {
var pct = Math.round((mult - 1.0) * 100);
if (mult >= 2.0) return { label: '🔥 ×2.0 MAX', cls: 'streak-max' };
if (mult >= 1.5) return { label: '🔥 ×' + mult.toFixed(2) + ' (+' + pct + '%)', cls: 'streak-high' };
if (mult >= 1.2) return { label: '🔥 ×' + mult.toFixed(2) + ' (+' + pct + '%)', cls: 'streak-mid' };
return { label: '🔥 ×' + mult.toFixed(2), cls: 'streak-low' };
}
const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
function getMSKDate(ts) { return new Date((ts || Date.now()) + MSK_OFFSET_MS); }
var HOLIDAYS = { // #8: календарные праздники (MSK-дата), в сейв не пишутся — детерминировано датой
    '01-01': { label: 'Новый год', tip: 'Тик казны ×1.5 сегодня', tickMult: 1.5 },
    '10-31': { label: 'Хэллоуин', tip: 'Призраки не списывают золото', ghostsFree: true },
    '09-17': { label: 'День NeuroDeck', tip: 'Все награды +10%', rewardMult: 1.1 }
};
function holidayBonus(todayKey) { var h = HOLIDAYS[(todayKey || getMSKDayKey()).slice(5)]; return h || null; }
function holidayRewardMult() { var h = holidayBonus(); return (h && h.rewardMult) || 1; }
var _dailyPairIds = {}; // #29: карты дня (✨) — детерминированная пара по дате
function ndSched() { return (typeof NeuroDeckSchedule === 'object' && NeuroDeckSchedule) ? NeuroDeckSchedule : null; }
function dailyCardPair() {
    var tk = getMSKDayKey();
    var seed = parseInt(tk.replace(/-/g, ''), 10) || 0;
    var S = ndSched();
    var eligible = FORGED.filter(function(c) {
        if (c.trad) return false;
        if (c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === tk) return false;
        if (S && !S.isPlannedToday(c, tk, HERO.cardHistory)) return false;
        return true;
    });
    eligible.sort(function(a, b) { return ((((a.id || 0) * 2654435761) ^ seed) >>> 0) - ((((b.id || 0) * 2654435761) ^ seed) >>> 0); });
    return eligible.slice(0, 2); // ponytail: пара сдвигается в течение дня по мере выполнения карт — приемлемо
}
// Г2-4: комбо-гримуар — пары/тройки статов, завершённых в ОДИН день; первое срабатывание открывает запись
var COMBOS = [
    { id: 'fortress',    name: 'Крепость духа',    icon: '🏰', need: ['str', 'end'],    desc: '+30% XP обеим картам дня' },
    { id: 'blades',      name: 'Танец клинков',    icon: '🗡', need: ['agi', 'str'],    desc: '+2 ⚒ Сталь в Королевство' },
    { id: 'axis',        name: 'Ось покоя',        icon: '🧘', need: ['end', 'end'],    desc: '−1 тень самого сильного порока' },
    { id: 'focus',       name: 'Фокус',            icon: '🛡', need: ['wil'], any: true, desc: '+1 щит стрика (кап 100)' },
    { id: 'harmony',     name: 'Гармония',         icon: '☯', need: 3,                 desc: '+15 XP за три разных пути' },
    { id: 'triumvirate', name: 'Триумвират силы',  icon: '⚔', need: ['str', 'str', 'str'], desc: '+3 ⚒ Сталь в Королевство' },
    { id: 'vortex',      name: 'Вихрь',            icon: '🌪', need: ['agi', 'agi'],    desc: '+10% XP до конца дня' },
    { id: 'dawn',        name: 'Страж рассвета',   icon: '🌅', need: ['wil', 'end'],    desc: '+1 🕯 Воля и +1 ⚒ Сталь' }
];
function comboCountsMet(c, counts) { // need: мультисет статов; need===3 — три разных стата; any — нужен второй стат
    if (c.need === 3) return Object.keys(counts).filter(function(k) { return counts[k] > 0; }).length >= 3;
    for (var i = 0; i < c.need.length; i++) {
        if ((counts[c.need[i]] || 0) < 1) return false;
        if (!c.any && c.need.filter(function(s) { return s === c.need[i]; }).length > (counts[c.need[i]] || 0)) return false;
    }
    if (c.any) {
        var total = 0, others = 0;
        Object.keys(counts).forEach(function(k) { total += counts[k]; if (counts[k] > 0 && c.need.indexOf(k) === -1) others++; });
        if (total < 2 || (!others && Object.keys(counts).length < 2)) return false;
    }
    return true;
}
function checkCombos(finalXp) { // Г2-4: вызывается из completeCard после инкремента счётчика статов дня
    var counts = HERO.dayStatCounts = HERO.dayStatCounts || {};
    var done = HERO.combosToday = HERO.combosToday || {};
    var tk = getMSKDayKey();
    COMBOS.forEach(function(c) {
        if (done[c.id] === tk) return;
        if (!comboCountsMet(c, counts)) return;
        done[c.id] = tk;
        if ((HERO.combosFound || []).indexOf(c.id) === -1) HERO.combosFound = (HERO.combosFound || []).concat([c.id]);
        comboApplyEffect(c, finalXp);
        showToast(c.icon + ' Комбо: ' + c.name + '!', c.desc + ' · записано в Гримуар связей', 'crit');
        sfxGoalComplete(); haptic('success');
    });
    renderGrimoire();
}
function comboApplyEffect(c, finalXp) {
    if (c.id === 'fortress') { var bx = Math.round((finalXp || 15) * 0.6); HERO.xp += bx; HERO.totalXp += bx; recordXpEvent(bx); } // ponytail: обе карты дня как one-shot +30%+30% по факту закрытия пары
    else if (c.id === 'blades' || c.id === 'axis' || c.id === 'triumvirate' || c.id === 'dawn') {
        if (typeof NDC3 !== 'undefined' && NDC3 && typeof NDC3.onCombo === 'function') NDC3.onCombo(c.id);
    }
    else if (c.id === 'focus') HERO.streakShields = Math.min(100, (HERO.streakShields || 0) + 1);
    else if (c.id === 'harmony') { HERO.xp += 15; HERO.totalXp += 15; recordXpEvent(15); }
    else if (c.id === 'vortex') HERO.comboDayXp = 1.1;
}
function renderGrimoire() { // Г2-4: раздел «📖 Гримуар связей» в Колоде — найденные полные vs «???»
    if (typeof renderTraditionsSection === 'function') renderTraditionsSection();
    var box = document.getElementById('grimoireBox');
    if (!box) return;
    var found = HERO.combosFound || [];
    var html = '<div class="grimoire-head" data-action="grimoire-toggle">📖 Гримуар связей <span class="grimoire-count">' + found.length + '/' + COMBOS.length + '</span><span class="grimoire-hint">комбо статов за один день</span></div>';
    html += '<div class="grimoire-grid">';
    COMBOS.forEach(function(c) {
        var has = found.indexOf(c.id) !== -1;
        if (has) {
            html += '<div class="grimoire-cell found" title="' + c.desc + '"><div class="grimoire-icon">' + c.icon + '</div><div class="grimoire-name">' + c.name + '</div><div class="grimoire-desc">' + c.desc + '</div></div>';
        } else {
            html += '<div class="grimoire-cell" title="Не открыто"><div class="grimoire-icon">❓</div><div class="grimoire-name">???</div><div class="grimoire-desc">' + comboHint(c) + '</div></div>';
        }
    });
    html += '</div>';
    box.innerHTML = html;
}
function comboHint(c) { // силуэт: подсказка-условие без награды
    if (c.need === 3) return 'Три разных пути за день';
    if (c.any) return STATS[c.need[0]].icon + ' ' + STATS[c.need[0]].name + ' + любой стат за день';
    return c.need.map(function(s) { return STATS[s].icon; }).join('+') + ' за один день';
}

function renderTraditionsSection(grid) {
    grid = grid || document.getElementById('cardGrid');
    if (!grid) return;
    var old = grid.querySelector('.traditions-section');
    if (old) old.remove();
    var trads = FORGED.filter(function(c) { return !!(c && c.trad); });
    if (!trads.length) return;
    var sec = document.createElement('div');
    sec.className = 'traditions-section';
    var html = '<div class="traditions-head">🏛 Традиции Королевства (' + trads.length + ')</div>';
    trads.forEach(function(c) {
        var st = STATS[c.stat] || { icon: '🏛', name: c.stat };
        var cue = c.cue ? ' <span class="card-cue">⚓ ' + esc(c.cue) + '</span>' : '';
        html += '<div class="trad-item" data-id="' + c.id + '">' +
            '<span class="trad-name">' + st.icon + ' ' + esc(c.name) + cue + '</span>' +
            '<span class="trad-badge">+10 🛡</span>' +
            '</div>';
    });
    sec.innerHTML = html;
    grid.appendChild(sec);
}
function renderCards() {
const grid = document.getElementById('cardGrid');
grid.innerHTML = '';
let all = FORGED.filter(function(c) { return !c.trad; });
document.getElementById('deckCount').textContent = all.length;
_dailyPairIds = {};
dailyCardPair().forEach(function(c) { _dailyPairIds[c.id] = true; });
if (all.length === 0) {
grid.innerHTML = '<div class="empty-state empty-deck-state">' + ndArtImg('scene-emptydeck', 'empty-scene-img') + '<div>Пока пусто. Нажми «🔨 Выковать карточку», чтобы создать первую карточку.</div></div>';
renderGrimoire();
return;
}
var S = ndSched(), tk = getMSKDayKey();
var planned = [], offday = [];
for (var pi = 0; pi < all.length; pi++) {
    if (!S || S.isPlannedToday(all[pi], tk, HERO.cardHistory)) planned.push(all[pi]);
    else offday.push(all[pi]);
}
var appendDivider = function() {
    var div = document.createElement('div');
    div.className = 'cards-divider';
    div.textContent = (planned.length === 0 ? 'Сегодня выходной · остальные карточки (' : 'Другие дни и закрытые недели · ') + offday.length + (planned.length === 0 ? ')' : '');
    grid.appendChild(div);
};
if (all.length <= 100) {
    planned.forEach(c => renderOneCard(c, grid));
    if (offday.length) { appendDivider(); offday.forEach(c => renderOneCard(c, grid)); }
    renderGrimoire();
    return;
}
all = planned.concat(offday);
var splitAt = offday.length ? planned.length : -1;
var _ri = 0;
(function renderChunk() { // QA2-H3: чанкованный рендер (50/rAF) — 500 карт больше не блокируют кадр
    var end = Math.min(_ri + 50, all.length);
    for (; _ri < end; _ri++) if (_ri === splitAt) { appendDivider(); renderOneCard(all[_ri], grid); } else renderOneCard(all[_ri], grid);
    if (_ri < all.length) requestAnimationFrame(renderChunk); else renderGrimoire();
})();
}
function renderOneCard(card, grid) {
if (!card.rank) card.rank = 'C';
if (typeof card.mastery !== 'number') card.mastery = 0;
if (typeof card.masteryThreshold !== 'number') card.masteryThreshold = 7;
if (typeof card.totalCompletions !== 'number') card.totalCompletions = 0;
if (typeof card.daysActive !== 'number') card.daysActive = 0;
card.daysActive = getCardDaysActive(card);
const streakMult = getStreakBonus(card);
const streakInfo = getStreakBonusLabel(streakMult);
const st = STATS[card.stat] || STATS.str;
const progressPct = Math.min(100, Math.round((card.mastery / card.masteryThreshold) * 100));
const el = document.createElement('div');
el.className = 'card rank-' + card.rank;
el.dataset.sphere = ND_SPHERE_OF_STAT[card.stat] || 'body';
var todayKey = getMSKDayKey();
const doneToday = card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === todayKey;
var sparkedToday = !!(card.spk && card.spk.d === todayKey);
var spkUsed = ndSparkWeekCount(card, getThisMondayKey());
var spkDis = spkUsed >= 2;
var S = ndSched();
var schedObj = S ? S.normalize(card) : { type: 'daily' };
var isPlanned = !S || S.isPlannedToday(card, todayKey, HERO.cardHistory);
var isSkippable = !S || S.isSkippableToday(card, todayKey, HERO.cardHistory);
var schedLbl = S ? S.formatLabel(card, todayKey, HERO.cardHistory) : '';
var schedBadge = '';
if (schedLbl) {
    if (schedObj.type === 'days') {
        schedBadge = (!isPlanned && !doneToday)
            ? '<span class="card-sched off">' + esc(schedLbl) + ' · отдых</span>'
            : '<span class="card-sched">' + esc(schedLbl) + '</span>';
    } else if (schedObj.type === 'weekly') {
        if (!isPlanned) schedBadge = '<span class="card-sched done">' + esc(schedLbl) + ' ✓</span>';
        else if (S.isUrgentToday(card, todayKey, HERO.cardHistory)) schedBadge = '<span class="card-sched urgent">' + esc(schedLbl) + ' · срок</span>';
        else schedBadge = '<span class="card-sched">' + esc(schedLbl) + '</span>';
    }
}
if (doneToday) el.className += ' done-today';
else if (!isPlanned) el.className += ' card-offday';
if (_dailyPairIds[card.id]) el.className += ' day-card';
if (bloodOath && bloodOath.status === 'active' && bloodOath.cardId === card.id) {
el.className += ' blood-oath';
}
const nextRankText = getNextRank(card.rank) || 'MAX';
var oathBadge = (bloodOath && bloodOath.status === 'active' && bloodOath.cardId === card.id)
? '<div class="blood-oath-badge" title="Клятва на крови">' + ndIcon('drop') + ' Клятва ' + bloodOath.streak + '/' + bloodOath.requiredDays + '</div>' : '';
var dayBadge = _dailyPairIds[card.id] ? '<div class="day-card-badge" title="Карта дня: XP и золото ×2">' + ndIcon('star') + '</div>' : '';
// Карточка v3 (визуал-план, фаза 2): печать ранга слева (материал iron/steel/arcane/gilded из CSS-токенов),
// имя/мета/теги/трек мастерства справа, действия одним рядом снизу. Классы rank-*/done-today/day-card/blood-oath и
// data-action-кнопки — прежние (тесты и делегированные обработчики не меняются).
var _cardTools =
   '<button type="button" class="card-btn edit" data-action="edit-card" data-id="' + card.id + '" title="Редактировать" aria-label="Редактировать"><svg class="icn" aria-hidden="true"><use href="#i-edit"/></svg></button>' +
   '<button type="button" class="card-btn delete" data-action="delete-card" data-id="' + card.id + '" title="Удалить" aria-label="Удалить"><svg class="icn" aria-hidden="true"><use href="#i-trash"/></svg></button>' +
   '<button type="button" class="card-btn pomodoro" data-action="pomodoro-toggle" data-id="' + card.id + '" title="Помодоро 25 мин (+5 XP, +1 ресурс сферы, 1/день)" aria-label="Помодоро"><svg class="icn" aria-hidden="true"><use href="#i-timer"/></svg></button>' + // #65 + Ф13: помодоро в карточке
   (ndCanCrownTradition(card, todayKey) ? '<button type="button" class="card-btn tradition" data-action="crown-tradition" data-id="' + card.id + '" title="Возвести в Традицию (+10 защиты города)" aria-label="Традиция">🏛</button>' : '') +
   (window.NDAI && typeof NDAI.isEnabled === 'function' && NDAI.isEnabled('forge') ? '<button type="button" class="card-btn" data-action="ai-forge-card" data-id="' + card.id + '" title="Разобрать срыв и перековать с ИИ" aria-label="ИИ-Кузня">🧠</button>' : '') +
   (card.rank === 'SSS' && (card.prestige || 0) < 3 ? '<button type="button" class="card-btn prestige" data-action="prestige-card" data-id="' + card.id + '" title="Переродить" aria-label="Переродить"><svg class="icn" aria-hidden="true"><use href="#i-star"/></svg></button>' : '');
var _nameHtml = schedBadge
    ? '<div class="card-head"><div class="card-name">' + esc(card.name) + '</div>' + schedBadge + '</div>'
    : '<div class="card-name">' + esc(card.name) + '</div>';
var _completeLabel = isPlanned ? 'Выполнить' : (schedObj.type === 'weekly' ? 'Сверх плана' : 'Вне плана');
var _warBadge = (window.NDC3 && typeof NDC3.cardWarBadge === 'function') ? NDC3.cardWarBadge(card.id, card.stat) : null;
var _warBadgeHtml = _warBadge ? '<span class="card-war-tag ' + _warBadge.cls + '" title="' + esc(_warBadge.tip) + '">' + esc(_warBadge.text) + '</span>' : '';
el.innerHTML =
dayBadge +
oathBadge +
'<div class="card-seal" title="Ранг ' + card.rank + '"><div class="card-rank" data-len="' + card.rank.length + '">' + card.rank + '</div></div>' +
'<div class="card-main">' +
  _nameHtml +
  (card.cue ? '<div class="card-cue">⚓ ' + esc(card.cue) + '</div>' : '') +
  '<div class="card-tags">' +
    '<span class="card-meta">' + esc(card.meta || '') + '</span>' +
    '<span class="card-stat-tag" style="color: ' + st.color + '; border-color: ' + st.color + '40;">' +
      (artIconHtml(STAT_ART[card.stat]) || '<span>' + st.icon + '</span>') + ' ' + st.name +
    '</span>' +
    '<span class="card-adaptation-tag ' + streakInfo.cls + '" title="Бонус стрика">' + streakInfo.label + '</span>' +
    _warBadgeHtml +
    '<span class="card-streak" title="Стрик, выполнений по расписанию">' + ndIcon('flame') + '<b>' + (card.streak || 0) + '</b></span>' +
  '</div>' +
  '<div class="card-track" title="Мастерство: ' + card.mastery + '/' + card.masteryThreshold + ' до ранга ' + nextRankText + ' · выполнено всего: ' + (card.totalCompletions || 0) + '">' +
    '<div class="card-progress"><div class="card-progress-bar" style="width:' + progressPct + '%"></div></div>' +
    '<span class="card-mastery"><b>' + card.mastery + '/' + card.masteryThreshold + '</b> → ' + nextRankText + '</span>' +
  '</div>' +
'</div>' +
'<div class="card-btn-row">' +
(doneToday
    ? '<div class="card-complete-btn done">' + ndIcon('check') + ' Выполнено</div>'
    : '<button class="card-complete-btn" data-action="complete-card" data-id="' + card.id + '">' + ndIcon('sword') + ' ' + _completeLabel + '</button>' +
      (!isPlanned || card.lastFailDay === todayKey ? '' : sparkedToday
        ? '<span class="card-spark-btn is-today" role="img" aria-label="Искра уже засчитана сегодня" title="Искра уже засчитана сегодня (' + spkUsed + '/2 на нед.)">⚡</span>'
        : '<button class="card-spark-btn" data-action="spark-card" data-id="' + card.id + '" aria-label="Искра — 2-минутная версия дела"' + (spkDis ? ' disabled title="Лимит Искр: 2/2 на этой неделе"' : ' title="2-минутная версия: 0 тени, серия заморожена, 0 ОД (' + spkUsed + '/2 на нед.)"') + '>⚡</button>' +
          (isSkippable ? '<button class="card-skip-btn" data-action="fail-card" data-id="' + card.id + '" title="Пропустить (−1💰)" aria-label="Пропустить (−1 золото)">' + ndIcon('x') + '</button>' : ''))
) +
'<div class="card-corner-actions">' + _cardTools + '</div>' +
'</div>';
el.addEventListener('mousemove', (e) => {
if (ecoOn()) return;
const r = el.getBoundingClientRect();
const x = e.clientX - r.left, y = e.clientY - r.top;
el.style.transform = 'perspective(800px) rotateX(' + (-(y-r.height/2)/r.height*14) + 'deg) rotateY(' + ((x-r.width/2)/r.width*14) + 'deg) translateZ(4px)';
el.style.setProperty('--mx', ((x/r.width)*100) + '%');
el.style.setProperty('--my', ((y/r.height)*100) + '%');
});
el.addEventListener('mouseleave', () => { el.style.transform = ''; });
el.addEventListener('touchmove', (e) => {
if (ecoOn()) return;
var touch = e.touches[0];
var r = el.getBoundingClientRect();
var x = touch.clientX - r.left, y = touch.clientY - r.top;
el.style.transform = 'perspective(800px) rotateX(' + (-(y-r.height/2)/r.height*8) + 'deg) rotateY(' + ((x-r.width/2)/r.width*8) + 'deg) translateZ(2px)';
});
el.addEventListener('touchend', () => { el.style.transform = ''; });
var longPressTimer = null;
el.addEventListener('touchstart', function(e) {
longPressTimer = setTimeout(function() {
longPressTimer = null;
haptic('medium');
openEditCardDirect(card.id);
}, 500);
}, { passive: true });
el.addEventListener('touchmove', function() { if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; } });
el.addEventListener('touchend', function() { if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; } });
grid.appendChild(el);
}
renderCards();
function findCard(id) { return FORGED.find(c => c.id === id); }
function spawnFloatNumber(x, y, text, color) {
const el = document.createElement('div');
el.className = 'float-number';
if (color === '#c73e4d' || color === 'var(--blood-bright)') el.classList.add('damage');
el.textContent = text;
el.style.left = x + 'px';
el.style.top = y + 'px';
if (color && color !== '#c73e4d' && color !== 'var(--blood-bright)') {
el.style.color = color;
}
document.body.appendChild(el);
setTimeout(() => el.remove(), 1500);
}
function cardXpLedger(card, dayMult, bloodMult, streakMult, heroIntBonus, comboMult, prestigeMult) { // B: состав и порядок множителей XP заморожен — tests/mult-ledger.test.js
    return [
        { id: 'streak', m: streakMult, round: false },
        { id: 'heroInt', m: heroIntBonus, round: false },
        { id: 'combo', m: comboMult, round: false },
        { id: 'prestige', m: prestigeMult, round: true },
        { id: 'dayPair', m: dayMult, round: false }, // #29: карта дня ×2
        { id: 'bloodmoon', m: bloodMult, round: false }, // #41
        { id: 'holiday', m: holidayRewardMult(), round: false }, // #8
        { id: 'totem', m: totemXpMult(), round: false }, // Ф2: тотем Совы (+10% XP)
        { id: 'bossArtifact', m: bossArtifactMult('xp'), round: false }, // Поверенный №9: +10% XP
        { id: 'comboDay', m: HERO.comboDayXp || 1, round: false } // Г2-4
    ];
}
function applyXpLedger(base, ledger) {
    var xp = base;
    for (var i = 0; i < ledger.length; i++) { xp *= ledger[i].m; if (ledger[i].round) xp = Math.round(xp); }
    return xp;
}
var ND_METRICS_KEY = 'neurodeck_metrics';
var _ndMetricsCache = null;
var _ndMetricsFlushTimer = null;
function ndMetricsLoad() { // волна 3: кэш в памяти — серия тапов = одна запись localStorage
    if (_ndMetricsCache) return _ndMetricsCache;
    try { _ndMetricsCache = JSON.parse(localStorage.getItem(ND_METRICS_KEY) || 'null'); } catch (e) { _ndMetricsCache = null; }
    if (!_ndMetricsCache || _ndMetricsCache.v !== 1 || typeof _ndMetricsCache.days !== 'object' || _ndMetricsCache.days === null || Array.isArray(_ndMetricsCache.days)) _ndMetricsCache = { v: 1, days: {} };
    return _ndMetricsCache;
}
function ndMetricsFlush() {
    _ndMetricsFlushTimer = null;
    try { if (_ndMetricsCache) localStorage.setItem(ND_METRICS_KEY, JSON.stringify(_ndMetricsCache)); } catch (e) {}
}
function metricCard(finalXp) { // A2: карточки/день, локальная метрика (кольцо 60 дней), экспорт — syncModal
    try {
        var m = ndMetricsLoad();
        var tk = getMSKDayKey();
        var d = m.days[tk] || { cards: 0, xp: 0 };
        d.cards++; d.xp += finalXp;
        m.days[tk] = d;
        var ks = Object.keys(m.days);
        if (ks.length > 60) { ks.sort(); ks.slice(0, ks.length - 60).forEach(function(k) { delete m.days[k]; }); } // ponytail: кольцо 60 дней
        if (!_ndMetricsFlushTimer) _ndMetricsFlushTimer = setTimeout(ndMetricsFlush, 2000);
    } catch (e) {}
}
function exportMetrics() {
    if (_ndMetricsFlushTimer) { clearTimeout(_ndMetricsFlushTimer); ndMetricsFlush(); } // экспорт свежих данных
    var raw = '{}';
    try { raw = localStorage.getItem(ND_METRICS_KEY) || '{}'; } catch (e) {}
    var blob = new Blob([raw], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'neurodeck-metrics-' + getMSKDayKey() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
}
window.addEventListener('pagehide', function() { if (_ndMetricsFlushTimer) { clearTimeout(_ndMetricsFlushTimer); ndMetricsFlush(); } }); // свайп-килл не теряет хвост метрики
function completeCard(e, id) {
if (e && e.stopPropagation) e.stopPropagation();
const card = findCard(id);
if (!card || card.trad) {
if (!card) console.warn('Card not found:', id);
return;
}
if (card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === getMSKDayKey()) {
showToast('⚠ Уже выполнено', 'Карточка уже была выполнена сегодня', 'blood');
sfxError(); haptic('warning');
return;
}
const btn = e && e.target && e.target.closest ? (e.target.closest('[data-action]') || e.target) : null;
const rect = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
const x = rect ? rect.left + rect.width/2 : window.innerWidth/2, y = rect ? rect.top + rect.height/2 : window.innerHeight/3;
var stDef = STATS[card.stat] || STATS.str;
burstParticles(x, y, 28, { color: stDef.color, speed: 5, decay: 0.02, size: 3, shape: 'spark', gravity: 0.08 });
spawnFloatNumber(x, y - 40, '+' + stDef.icon + ' 1', stDef.color);
card.daysActive = getCardDaysActive(card);
const streakMult = getStreakBonus(card);
if (!card.firstCompletedAt) {
card.firstCompletedAt = Date.now();
card.daysActive = 0;
}
const baseCardXp = 15;
const dayMult = _dailyPairIds[card.id] ? 2 : 1; // #29: карта дня ×2
const bloodMult = 1;
const gear = getTotalGearBonuses();
const totalInt = STATS.int.value + gear.int;
const heroIntBonus = 1 + (totalInt - 3) * 0.01;
const comboMult = getComboMultiplier();
const prestigeMult = getPrestigeXPBonus(card.stat);
const finalXp = applyXpLedger(baseCardXp, cardXpLedger(card, dayMult, bloodMult, streakMult, heroIntBonus, comboMult, prestigeMult)); // B-ledger: состав см. cardXpLedger — та же математика, порядок и округление после prestige сохранены
HERO.xp += finalXp; HERO.totalXp += finalXp;
recordXpEvent(finalXp);
metricCard(finalXp); // A2: локальная метрика карточек/день
spawnFloatNumber(x, y - 20, '+' + finalXp + ' XP', '#f4c896');
card.mastery += card.evolutionPath === 'depth' ? 1.5 : 1;
card.totalCompletions = (card.totalCompletions || 0) + 1;
card.streak = (card.streak || 0) + 1;
card.lastCompletedAt = Date.now();
HERO.dailyCompletions++;
bossProgressTick(); // Г2-1: фазы боссов (cards/streak)
ndC3Pend('onDeed', { kind: 'habit', stat: card.stat, rank: card.rank, cardId: card.id }); // кампания 3.0: ОД только из дел (флаг nd_c3); до загрузки модулей буферизуется в __ndC3Early
HERO.dailyUniqueStats = HERO.dailyUniqueStats || {};
HERO.dailyUniqueStats[card.stat] = true;
HERO.dayStatCounts = HERO.dayStatCounts || {}; // Г2-4: счётчик статов дня для комбо
HERO.dayStatCounts[card.stat] = (HERO.dayStatCounts[card.stat] || 0) + 1;
var todayKey = getMSKDayKey();
HERO.cardHistory = HERO.cardHistory || {};
HERO.cardHistory[todayKey] = HERO.cardHistory[todayKey] || {};
HERO.cardHistory[todayKey][card.id] = true;
if (ndSched()) ndSched().recordCompletion(card, todayKey);
HERO.lastActiveDay = todayKey; // #19: активность дня
if (card.stat && STATS[card.stat]) {
STATS[card.stat].attributePoints = (STATS[card.stat].attributePoints || 0) + 1;
if (card.evolutionPath === 'frequency') STATS[card.stat].attributePoints += 1;
checkAttributePoolGrowth(card.stat);
}
let rankUpHappened = false;
if (card.mastery >= card.masteryThreshold) {
const nextRank = getNextRank(card.rank);
if (nextRank) {
const oldRank = card.rank;
card.rank = nextRank;
card.mastery = card.mastery - card.masteryThreshold;
card.masteryThreshold = Math.max(MASTERY_MIN, Math.round(card.masteryThreshold * 1.2));
if (card.stat && STATS[card.stat]) {
STATS[card.stat].attributePoints = (STATS[card.stat].attributePoints || 0) + 1;
checkAttributePoolGrowth(card.stat);
}
rankUpHappened = true;
sfxRankUp(); haptic('medium');
updateStrongholdProgress();
setTimeout(() => triggerRankUpEffect(card, oldRank, nextRank, x, y), 300);
var rankUpCard = document.querySelector('.card [data-id="' + card.id + '"]'); // scoped: первый [data-id] в DOM — кнопка «Приоритет дня» на dashboardBar, она вне .card
if (rankUpCard) { var glowEl = rankUpCard.closest('.card'); if (glowEl) { glowEl.classList.add('rankup-glow'); setTimeout(function() { glowEl.classList.remove('rankup-glow'); }, 1800); } } // glowEl снят один раз: rankUpCard мог быть пере-рендерен к моменту таймаута
} else {
card.mastery = card.masteryThreshold;
showToast('👑 МАКСИМУМ!', card.name + ' достигла SSS', 'crit');
spiritSay('«Легенда... Твоя дисциплина несокрушима.»');
}
}
if (rankUpHappened) ndC3Pend('onCardRankUp', card.stat); // кампания 3.0: ранг-ап карточки ослабляет логово фракции её сферы (§3 «как ослабить»)
goldGain(dayMult, 'card');
checkCombos(finalXp); // Г2-4: комбо статов дня — после счётчика и награды карты, до тостов
dqProgress('cards');
hintOnce('firstcard', 'За выполнение капает 💰, а Мастерство растит ранг карточки — ранг-ап качает атрибут.');
if (lootPityCheck(card)) dropRandomLoot(x, y, card);
checkHeroLevelUp();
renderCards();
renderDashboard();
updateHeroUI();
if (!rankUpHappened) {
const streakBonusTxt = streakMult > 1.0 ? ' (🔥 ×' + streakMult.toFixed(2) + ')' : '';
var _wkTxt = (card.schedule && card.schedule.type === 'weekly' && ndSched()) ? ' · ' + ndSched().formatLabel(card, todayKey, HERO.cardHistory) : '';
showToast('✅ Выполнено', '+' + finalXp + ' XP' + streakBonusTxt + ' · +' + dayMult + ' 💰 · 🔥 ' + card.streak + _wkTxt + (dayMult > 1 ? ' · ✨ Карта дня' : ''));
sfxHit(); haptic('light');
}
saveGameState();
onBloodOathComplete(id);
}
// Ф0.1 (кампания 3.0): честность выгоднее молчания. Молчаливый пропуск = 1 гнев и −1 💰, честный = 0.5 гнева (−1 💰, как раньше).
// Гнев недели от пропусков = целые молчаливые (wkSkips) + половина честных (wkHonest, округление вниз).
var SILENT_MISS_CAP = 3; // в сутки: молчание не должно в один день выжигать всю казну и весь гнев
function ndSparkWeekCount(card, monKey) {
    return (card && card.spk && card.spk.w === monKey) ? (card.spk.n || 0) : 0;
}
// Только защита серии. Ни отметок выполнения, ни опыта, ни вклада в Традицию.
function ndGuardDay(card, day, today) {
    if (!day || !card.streak || day > today) return;
    var start = Date.parse(today) - 20 * 86400000;
    var dates = (card.guardDays || []).filter(function(k) { return k <= today && Date.parse(k) >= start; });
    if (Date.parse(day) >= start && dates.indexOf(day) < 0) dates.push(day);
    if (dates.length) card.guardDays = dates;
}
function sparkCard(e, id) {
    if (e && e.stopPropagation) e.stopPropagation();
    const card = findCard(id);
    if (!card || card.trad) return;
    var todayKey = getMSKDayKey(), sched = ndSched();
    if (card.lastFailDay === todayKey || (sched && !sched.isPlannedToday(card, todayKey, HERO.cardHistory))) return;
    if (card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === todayKey) return;
    if (card.spk && card.spk.d === todayKey) return;
    var monKey = getThisMondayKey();
    var used = ndSparkWeekCount(card, monKey);
    if (used >= 2) {
        showToast('⚡ Лимит Искр исчерпан', 'Максимум 2 Искры в неделю на карточку', 'save');
        return;
    }
    // После смены недели счётчик обновляется, но защищённые выходные ещё
    // нужны при проверке разрыва от последнего полного выполнения.
    if (!used && card.spk && card.spk.w < monKey && sched) {
        [card.spk.d, card.spk.n === 2 && card.spk.p].forEach(function(k) {
            if (k && sched.mondayOf(k) === card.spk.w) ndGuardDay(card, k, todayKey);
        });
    }
    var prev = used && card.spk.d;
    card.spk = { w: monKey, n: used + 1, d: todayKey };
    if (prev && prev < todayKey) card.spk.p = prev;
    haptic('light');
    showToast('⚡ Искра засчитана (' + card.spk.n + '/2)', '«' + card.name + '» — серия заморожена, 0 тени Пороку, 0 ОД', 'save');
    renderCards(); renderDashboard();
    saveGameState();
}
function ndIsSilentMiss(c, dayKey, opts) {
    if (!c || c.trad) return false;
    var S = ndSched();
    if (S) return S.isSilentMissOnDay(c, dayKey, HERO.cardHistory, opts);
    if (!c.firstCompletedAt) return false;
    if (c.lastFailDay === dayKey) return false;
    if (c.spk && (c.spk.d === dayKey || c.spk.p === dayKey)) return false;
    if (c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === dayKey) return false;
    return true;
}
function ndSilentMisses(dayKey, opts) { // карточки с историей, к которым в сутки dayKey не было ни выполнения, ни честной отметки (с учётом гибкого расписания Ф2)
    var n = 0;
    FORGED.forEach(function(c) {
        if (ndIsSilentMiss(c, dayKey, opts)) n++;
    });
    return Math.min(SILENT_MISS_CAP, n);
}
function ndC3Pend(hook, by) { // кампания 3.0: срывы суток. Модули c3 грузятся лениво и checkDailyReset идёт раньше — до загрузки копим в window.__ndC3Early, NDC3.boot() отдаст рантайму до закрытия суток
    if (window.NDC3 && NDC3.enabled()) { NDC3[hook](by); return; }
    var on = false; try { on = localStorage.getItem('nd_c3') !== '0'; } catch (e) { on = true; }
    if (!on || window.NDC3) return;
    (window.__ndC3Early = window.__ndC3Early || []).push([hook, by]);
}
var ND_SPHERE_OF_STAT = { str: 'body', end: 'body', agi: 'body', int: 'mind', wil: 'spirit', cha: 'ties' }; // копия c3-data.js SPHERE_OF_STAT (тест c3-guards сверяет)
function ndSilentBySphere(dayKey, opts) { // кампания 3.0: молчаливые пропуски по сферам (Сила/Стойкость/Ловкость→Тело, Интеллект→Разум, Воля→Дух, Харизма→Связи), не больше 3 на сферу
    var idx = { body: 0, mind: 1, spirit: 2, ties: 3 }, out = [0, 0, 0, 0];
    FORGED.forEach(function(c) {
        if (!ndIsSilentMiss(c, dayKey, opts)) return;
        var sp = ND_SPHERE_OF_STAT[c.stat]; // не из NeuroDeckC3Data: на момент checkDailyReset модули c3 ещё не загружены
        if (sp) out[idx[sp]] = Math.min(3, out[idx[sp]] + 1);
    });
    return out;
}
function applySilentMisses(dayKey, opts) {
    ndC3Pend('onSilentMisses', ndSilentBySphere(dayKey, opts)); // кампания 3.0: молчание сферы = тень её фракции
    var n = ndSilentMisses(dayKey, opts);
    if (n <= 0) return 0;
    ndGold(-n);
    if (!(opts && opts.quiet)) showToast('🌫 Молчание — тоже пропуск', n + ' ' + (n === 1 ? 'дело' : 'дел') + ' без отметки: −' + n + ' 💰 и ' + ndT('гнев +' + n + '. Честная отметка ✕ стоит вдвое меньше гнева.', 'miss'), 'blood');
    return n;
}
function ndTraditionSphereCount(stat) {
    var sphere = ND_SPHERE_OF_STAT[stat];
    return FORGED.filter(function(c) { return c && c.trad && ND_SPHERE_OF_STAT[c.stat] === sphere; }).length;
}
function ndTraditionsBySphere() {
    var arr = [0, 0, 0, 0];
    var map = { body: 0, mind: 1, spirit: 2, ties: 3 };
    for (var i = 0; i < FORGED.length; i++) {
        var c = FORGED[i];
        if (!c || !c.trad) continue;
        var idx = map[ND_SPHERE_OF_STAT[c.stat]];
        if (idx != null) arr[idx] = Math.min(2, arr[idx] + 1);
    }
    return arr;
}
function ndCanCrownTradition(card, todayKey) {
    if (!card || card.trad) return false;
    if (card.rank !== 'S' && card.rank !== 'SS' && card.rank !== 'SSS') return false;
    if (getCardDaysActive(card) < 66) return false;
    if (ndTraditionSphereCount(card.stat) >= 2) return false;
    if (bloodOath && bloodOath.status === 'active' && bloodOath.cardId === card.id) return false;
    var keys = [];
    var S = ndSched();
    for (var i = 0; i < 28; i++) keys.push(S ? S.shiftDayKey(todayKey, -i) : getMSKDayKey(Date.now() - i * 86400000));
    var exp28 = S ? S.expectedInDays(card, keys) : 28;
    if (exp28 <= 0) return false;
    var hist = HERO.cardHistory || {};
    var done = keys.filter(function(k) { return hist[k] && hist[k][card.id]; });
    // Внеплановые дела дают обычный опыт, но не закрывают пропуски других недель.
    var done28 = S ? S.expectedInDays(card, done) : done.length;
    return (done28 / exp28) >= 0.8;
}
function crownTradition(e, id) {
    if (e && e.stopPropagation) e.stopPropagation();
    var card = findCard(id);
    var tk = getMSKDayKey();
    if (!card || !ndCanCrownTradition(card, tk)) return false;
    card.trad = { s: tk };
    // Карточка уходит из активной колоды. Не оставляем недоступную цель Тризны или полка.
    ndC3Pend('onCardDelete', id);
    saveGameState();
    if (window.NDC3 && typeof NDC3.setTraditions === 'function') NDC3.setTraditions(ndTraditionsBySphere());
    renderCards(); renderDashboard();
    if (window.NDC3 && typeof NDC3.render === 'function') NDC3.render();
    showToast('🏛 ТРАДИЦИЯ', '«' + card.name + '» стала Традицией (+10 защиты города).', 'success');
    return true;
}
function breakTradition(id) {
    var card = findCard(id);
    if (!card || !card.trad) return false;
    delete card.trad;
    card.rank = 'A';
    card.streak = 0;
    saveGameState();
    if (window.NDC3 && typeof NDC3.setTraditions === 'function') NDC3.setTraditions(ndTraditionsBySphere());
    renderCards(); renderDashboard();
    if (window.NDC3 && typeof NDC3.render === 'function') NDC3.render();
    showToast('↩ ТРАДИЦИЯ СОРВАЛАСЬ', '«' + card.name + '» вернулась в колоду в ранге A.', 'warn');
    return true;
}
var MASTERY_MIN = 5; // Ф0.3
function failCard(e, id) {
const card = findCard(id);
if (!card || card.trad || (card.spk && card.spk.d === getMSKDayKey()) ||
    (card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === getMSKDayKey())) return;
if (card.lastFailDay === getMSKDayKey()) {
showToast('Карта уже отмечена пропущенной сегодня', '', 'save');
return;
}
var undo = { streak: card.streak || 0, shields: HERO.streakShields || 0, gold: HERO.gold || 0 }; // #89: снимок до пропуска
var oathBreak = bloodOath && bloodOath.status === 'active' && bloodOath.cardId === id;
 card.lastFailDay = getMSKDayKey();
 haptic('light'); // Ф5: честный пропуск без крови, тряски и резкого звука (Deflated Failure / Pit Crew)
 HERO.dailySkips++;
 ndC3Pend('onHonestSkip', card.stat); // кампания 3.0: 0.5 тени фракции сферы дела
 ndC3Pend('onCardMiss', card.id); // 3.10: присяга ветеранского полка к карточке
 var hadShield = (HERO.streakShields || 0) > 0;
 if (hadShield) {
ndGuardDay(card, card.lastFailDay, card.lastFailDay);
HERO.streakShields--;
showToast('🛡 Щит стрика сработал', '«' + card.name + '» — стрик сохранён, +0,5 тени (щитов: ' + HERO.streakShields + ')', 'save');
} else {
card.streak = 0;
ndGold(-1);
showToast('📋 Честный пропуск', '«' + card.name + '» — +0,5 тени (вдвое меньше молчания; при <1 порок не ходит), −1 💰', 'save', (!oathBreak && ndGoldNow() >= 1) ? { label: '↩ Отменить (−1💰)', fn: function() { undoSkip(id, undo); } } : null); // Ф5 + #89: спокойный отклик, клятву не отменяем
}
 renderCards(); updateHeroUI();
 renderDashboard();
 renderStatsView();
 onBloodOathSkip(id);
 saveGameState();
}
function undoSkip(id, undo) { // #89: восстановить прогресс/стрик, пошлина −1💰
var card = findCard(id);
if (!card || card.lastFailDay !== getMSKDayKey() ||
    (card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === getMSKDayKey())) return;
if (undo.shields > 0) ndGold(-1); // «Королевство»: пошлина из казны
card.streak = undo.streak;
card.lastFailDay = null;
HERO.dailySkips = Math.max(0, (HERO.dailySkips || 0) - 1);
ndC3Pend('onUndoSkip', { stat: card.stat, cardId: id }); // кампания 3.0: отменённый честный пропуск не даёт тень фракции
HERO.streakShields = undo.shields;
showToast('↩ Отменено', '«' + card.name + '» — стрик восстановлен, пошлина −1 💰', 'save');
renderCards(); updateHeroUI(); renderDashboard(); saveGameState();
}
function deleteCard(id) {
const card = findCard(id);
if (!card) return;
dungeonConfirm('🗑 Удалить карточку?', '«' + esc(card.name) + '» — мастерство будет потеряно.').then(function(ok) {
if (!ok) return;
if (bloodOath && bloodOath.status === 'active' && bloodOath.cardId === id) {
bloodOath = null;
showToast('🩸 Клятва', 'Клятва нарушена — карта уничтожена', 'blood');
}
FORGED = FORGED.filter(c => c.id !== id);
if (FORGED.length === 0) { try { localStorage.removeItem('neurodeck_cards_backup'); } catch(e) {} if (typeof clearIDBSave === 'function') clearIDBSave(); } // hard-delete последней карточки мимо бэкапа (T1-M1)
ndC3Pend('onCardDelete', id);
renderCards(); renderDashboard();
showToast('🗑 Удалено', card.name, 'blood');
saveGameState();
});
}
function checkAttributePoolGrowth(statKey) {
const stat = STATS[statKey];
let leveledUp = false;
while (stat.attributePoints >= getStatThreshold(stat.value) && stat.value < stat.max) {
stat.attributePoints -= getStatThreshold(stat.value);
stat.value += 1;
leveledUp = true;
}
if (leveledUp) {
showToast('⚔ АТРИБУТ ПОВЫШЕН!', stat.name + ': ' + stat.value, 'crit');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 60, { color: stat.color, speed: 10, decay: 0.01, size: 4, shape: 'star', gravity: 0.1 });
sfxEquip(); haptic('medium');
spiritSay('«' + stat.name + ' крепнет... Ты стал сильнее.»');
const statEl = document.getElementById('stat-' + statKey);
if (statEl) {
statEl.classList.remove('pulse'); void statEl.offsetWidth; statEl.classList.add('pulse');
}
updateStatUI(statKey);
if (typeof ndC3SyncRelics === 'function') ndC3SyncRelics(true);
}
}
function renderStats() {
const grid = document.getElementById('statsGrid');
grid.innerHTML = '';
Object.entries(STATS).forEach(([key, st]) => {
const pct = Math.min(100, (st.value / st.max) * 100);
const el = document.createElement('div');
el.className = 'stat-card'; el.id = 'stat-' + key;
el.style.setProperty('--stat-color', st.color);
el.style.setProperty('--stat-color-dark', st.dark);
el.style.setProperty('--stat-color-bg', st.dark + '40');
el.style.setProperty('--stat-glow', st.color + '60');
let poolPct = Math.min(100, (st.attributePoints / getStatThreshold(st.value)) * 100);
el.innerHTML =
'<div class="stat-card-head">' +
  '<div class="stat-icon">' + (ndArtImg('stat-' + key, 'stat-art-img') || artIconHtml(STAT_ART[key])) + '<div class="stat-value-big" id="statVal-' + key + '">' + st.value + '</div></div>' +
  '<div class="stat-info"><div class="stat-name">' + st.name + '</div><div class="stat-desc">' + st.desc + '</div></div>' +
'</div>' +
'<div class="stat-bar"><div class="stat-bar-fill" id="statBar-' + key + '" style="width:' + pct + '%"></div></div>' +
'<div class="stat-bar-label"><span>Атрибут</span><span><b>' + st.value + '</b> / ' + st.max + '</span></div>' +
'<div class="stat-attr-pool">' +
  '<div class="stat-attr-label"><span>Развитие</span><span><b>' + st.attributePoints + '</b> / ' + getStatThreshold(st.value) + '</span></div>' +
  '<div class="stat-attr-bar"><div class="stat-attr-progress" style="width:' + poolPct + '%"></div></div>' +
  '<div class="stat-attr-hint">Растёт от выполнения карточек ' + st.icon + '</div>' +
'</div>';
grid.appendChild(el);
});
updateHeroSummary();
}
function updateStatUI(statKey) {
const stat = STATS[statKey];
const pct = Math.min(100, (stat.value / stat.max) * 100);
const fill = document.getElementById('statBar-' + statKey);
const val = document.getElementById('statVal-' + statKey);
const label = document.querySelector('#stat-' + statKey + ' .stat-bar-label');
if (fill) fill.style.width = pct + '%';
if (val) val.textContent = stat.value;
if (label) {
label.innerHTML = '<span>Атрибут</span><span><b>' + stat.value + '</b> / ' + stat.max + '</span>';
}
const poolEl = document.querySelector('#stat-' + statKey + ' .stat-attr-bar');
if (poolEl) {
var poolPct2 = Math.min(100, (stat.attributePoints / getStatThreshold(stat.value)) * 100);
poolEl.innerHTML = '<div class="stat-attr-progress" style="width:' + poolPct2 + '%"></div>';
}
const poolLabelEl = document.querySelector('#stat-' + statKey + ' .stat-attr-label');
if (poolLabelEl) {
poolLabelEl.innerHTML = '<span>Развитие</span><span><b>' + stat.attributePoints + '</b> / ' + getStatThreshold(stat.value) + '</span>';
}
}
var STREAK_MILESTONES = [
    { d: 3, gold: 20 },
    { d: 7, gold: 50, shield: 1 },
    { d: 14, gold: 100 },
    { d: 30, gold: 250, shield: 1 }
];
function renderStreakCalendar() { // #19: стрик-календарь в Hero-вкладке
    var sc = document.getElementById('streakCalendar');
    if (!sc) return;
    var chips = STREAK_MILESTONES.map(function(m) {
        var claimed = !!(HERO.streakMilestones || {})[m.d];
        return '<div class="streak-chip' + (claimed ? ' claimed' : '') + '">' + m.d + 'д +' + m.gold + '💰' + (m.shield ? '+1🛡' : '') + (claimed ? ' ✓' : '') + '</div>';
    }).join('');
    sc.innerHTML = '<div class="streak-title">🔥 Стрик: <b>' + (HERO.dayStreak || 0) + '</b> дн.</div><div class="streak-chips">' + chips + '</div>';
}
function animateNumber(el, to, dur) { // DS2.0: плавный счётчик (eco → мгновенно)
    try {
        var from = parseInt(String(el.textContent).replace(/[^\d-]/g, ''), 10) || 0;
        if (typeof ecoOn === 'function' && ecoOn() || from === to) { el.textContent = (to || 0).toLocaleString('ru'); return; }
        var t0 = performance.now();
        (function step(t) {
            var k = Math.min(1, (t - t0) / (dur || 500));
            el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))).toLocaleString('ru');
            if (k < 1) requestAnimationFrame(step);
        })(t0);
    } catch (e) { el.textContent = String(to); }
}
function updateHeroUI() {
document.getElementById('heroMiniLvl').textContent = HERO.level;
document.getElementById('heroMiniName').textContent = HERO.name;
const pct = (HERO.xp / HERO.xpToNext) * 100;
document.getElementById('heroMiniXpFill').style.width = pct + '%';
document.getElementById('heroMiniXpText').textContent = HERO.xp + '/' + HERO.xpToNext;
document.getElementById('heroLevelLabel').textContent = 'LVL ' + HERO.level;
document.getElementById('heroXpCur').textContent = HERO.xp;
document.getElementById('heroXpMax').textContent = HERO.xpToNext;
document.getElementById('heroXpFill').style.width = pct + '%';
document.getElementById('heroName').textContent = HERO.name;
document.getElementById('heroTitle').textContent = HERO.title;
const ringR = parseFloat(document.getElementById('ringFill').getAttribute('r')) || 74;
const ringCirc = 2 * Math.PI * ringR;
document.getElementById('ringFill').setAttribute('stroke-dasharray', ringCirc);
document.getElementById('ringFill').setAttribute('stroke-dashoffset', ringCirc * (1 - HERO.xp / HERO.xpToNext));
var goldEl = document.getElementById('heroGoldVal');
if (goldEl) goldEl.textContent = ndGoldNow().toLocaleString('ru');
var _gchip = document.getElementById('goldChipVal');
if (_gchip) {
    var _prevGold = parseInt(String(_gchip.textContent).replace(/[^\d-]/g, ''), 10) || 0;
    animateNumber(_gchip, ndGoldNow(), 500);
    var _gchipBox = document.getElementById('goldChip');
    if (_gchipBox && ndGoldNow() > _prevGold) { // DS2.0: вспышка при приходе золота
        _gchipBox.classList.remove('gain'); void _gchipBox.offsetWidth; _gchipBox.classList.add('gain');
    }
}
var pav = document.getElementById('heroAvatar');
if (pav) { // #55: портрет героя по высшему стату
    updateHeroAvatarSprites(); // DS2.0: чемпион при каждом обновлении (идемпотентно)
    var pp = pav.querySelector('.hero-path');
    if (!pp) { pp = document.createElement('div'); pp.className = 'hero-path'; pav.appendChild(pp); }
    var pi = heroPathInfo();
    var _picn = { '⚔': '#i-str', '🛡': '#i-end', '🏹': '#i-agi' }[pi.icon] || '#i-star';
    pp.innerHTML = '<svg class="icn" aria-hidden="true"><use href="' + _picn + '"/></svg><span>' + esc(pi.name) + '</span>';
    pp.title = 'Путь: ' + pi.name;
}
renderTotemCard();
renderStreakCalendar();
updateHeroSummary();
}
var TOTEMS = [ // Ф6: тотемное животное героя ↔ Королевство (0 ОД)
    { id: 'wolf', icon: '🐺', name: 'Волк', tip: '🗺 +5% добычи узлов в Королевстве' },
    { id: 'owl', icon: '🦉', name: 'Сова', tip: '+10% XP карточек' },
    { id: 'bear', icon: '🐻', name: 'Медведь', tip: '🗺 +5% обороны узлов в Королевстве' }
];
function totemOf() {
    var id = HERO.totem && HERO.totem.id;
    if (!id) return null;
    for (var i = 0; i < TOTEMS.length; i++) if (TOTEMS[i].id === id) return TOTEMS[i];
    return null;
}
function totemXpMult() { var t = totemOf(); return (t && t.id === 'owl') ? 1.10 : 1; }
function renderTotemCard() {
    var box = document.getElementById('totemCard');
    var tArt = function(id) { return (typeof ndArtImg === 'function' && ndArtImg('totem-' + id, 'totem-art-img')) || ((typeof artIconHtml === 'function' && TOTEM_ART[id]) ? artIconHtml(TOTEM_ART[id]) : null); };
    if (!box) return;
    if (capturedCount() < 1 && (HERO.level || 1) < 2) { box.innerHTML = ''; return; }
    var t = totemOf();
    if (t && !(HERO.totem && HERO.totem.rechoose)) {
        box.innerHTML = '<div class="totem-chosen" title="' + esc(t.tip) + '"><span class="totem-icon">' + (tArt(t.id) || t.icon) + '</span><div><b>Тотем: ' + t.name + '</b><div class="totem-tip">' + t.tip + '</div></div></div>';
        return;
    }
    var html = '<div class="totem-title">🐾 Тотемное животное</div><div class="totem-tip">' + (t ? 'Можно выбрать другого спутника.' : 'Выбери спутника: Волк и Медведь усиливают Королевство (0 ОД), Сова даёт +10% XP.') + '</div><div class="totem-row">';
    TOTEMS.forEach(function(x) {
        html += '<button class="totem-opt' + (t && t.id === x.id ? ' active' : '') + '" data-action="totem-choose" data-id="' + x.id + '" title="' + x.tip + '">' + (tArt(x.id) || x.icon) + ' ' + x.name + '<span class="totem-tip">' + x.tip + '</span></button>';
    });
    box.innerHTML = html + '</div>';
}
function requestTotem(id) {
    var x = null;
    for (var i = 0; i < TOTEMS.length; i++) if (TOTEMS[i].id === id) x = TOTEMS[i];
    if (!x) return;
    dungeonConfirm('🐾 Тотем: ' + x.name + '?', x.tip).then(function(ok) {
        if (!ok) return;
        HERO.totem = { id: x.id, chosenDayKey: getMSKDayKey(), rechoose: false };
        showToast(x.icon + ' ' + x.name + ' — твой тотем', x.tip, 'save');
        haptic('success');
        renderTotemCard(); renderDashboard();
        if (typeof ndC3SyncRelics === 'function') ndC3SyncRelics(true);
        if (typeof updateTotalBonuses === 'function') updateTotalBonuses();
        saveGameState();
    });
}
function updateHeroSummary() {
document.getElementById('statTotalXp').textContent = HERO.totalXp;
const sum = Object.values(STATS).reduce((a, s) => a + s.value, 0);
document.getElementById('statSumStats').textContent = sum;
const gear = getTotalGearBonuses();
const totalInt = STATS.int.value + gear.int;
const mult = (1 + (totalInt - 3) * 0.01).toFixed(2);
document.getElementById('statXpMult').textContent = '×' + mult;
document.getElementById('statStrongholds').textContent = capturedCount() + ' / 20';
}
function heroPathInfo() { // #55: путь героя по высшему стату (str/end/agi; ничья → end/Страж)
    var cands = [{ k: 'str', icon: '⚔', name: 'Воин' }, { k: 'end', icon: '🛡', name: 'Страж' }, { k: 'agi', icon: '🏹', name: 'Следопыт' }];
    var best = cands[1];
    cands.forEach(function(c) { if (((STATS[c.k] || {}).value || 0) > ((STATS[best.k] || {}).value || 0)) best = c; });
    return best;
}
function checkHeroLevelUp() {
while (HERO.xp >= HERO.xpToNext) {
HERO.xp -= HERO.xpToNext;
HERO.level++;
HERO.xpToNext = getXpToNext(HERO.level);
onLevelUp();
}
if (HERO.level >= 15) { HERO.name = 'Архонт'; HERO.title = '«Повелитель судьбы»'; }
else if (HERO.level >= 10) { HERO.name = 'Страж'; HERO.title = '«Выстоявший в битвах»'; }
else if (HERO.level >= 6) { HERO.name = 'Воин'; HERO.title = '«Идущий сквозь тьму»'; }
else if (HERO.level >= 3) { HERO.name = 'Искатель'; HERO.title = '«Вспомнивший путь»'; }
}
function onLevelUp() {
sfxLevelUp(); haptic('success');
document.getElementById('lvlNum').textContent = HERO.level;
const ov = document.getElementById('lvlOverlay'), bn = document.getElementById('lvlBanner');
document.getElementById('lvlSub').textContent = (HERO.level - 1) + ' → ' + HERO.level;
// одна церемония за раз: ранг-ап и уровень от одного выполнения не накладываются друг на друга (о втором сообщает тост)
const _rkBusy = document.getElementById('rankupBanner').classList.contains('show');
ov.classList.remove('show'); bn.classList.remove('show'); void ov.offsetWidth;
if (!_rkBusy) { ov.classList.add('show'); bn.classList.add('show'); }
const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
burstParticles(cx, cy, 100, { color: '#fbbf24', speed: 14, decay: 0.008, size: 4, shape: 'star', gravity: 0.12, life: 1.3 });
screenShake(8, 400);
goldGain(30, 'level');
var avatarEl = document.getElementById('heroAvatar'); if (avatarEl) { avatarEl.classList.add('level-flash'); setTimeout(function() { avatarEl.classList.remove('level-flash'); }, 1500); } updateHeroAvatarSprites();
document.getElementById('lvlSub2').textContent = '+30 💰 в казну';
var avatarWrap = document.querySelector('.hero-avatar-wrap');
if (avatarWrap) { avatarWrap.classList.add('levelup-glow'); setTimeout(function() { avatarWrap.classList.remove('levelup-glow'); }, 2000); }
renderStats();
spiritSay('«Уровень ' + HERO.level + '... Бремя стало легче.»');
showToast('🏆 Уровень ' + HERO.level, '+30 💰 в казну · Следующий: ' + HERO.xpToNext + ' XP');
if (HERO.level === 5) setTimeout(() => { addArtifactToBackpack(ARTIFACTS.crownArchon); saveGameState(); }, 1500);
if (HERO.level === 10) setTimeout(() => { addArtifactToBackpack(ARTIFACTS.capeShadows); saveGameState(); }, 1500);
setTimeout(() => { ov.classList.remove('show'); bn.classList.remove('show'); }, 2500);
}
function triggerRankUpEffect(card, oldRank, newRank, x, y) {
const visual = getRankColorInfo(newRank);
const phrase = RANK_PHRASES[newRank] || 'Сила пробуждается';
const rankupOverlay = document.getElementById('rankupOverlay');
const rankupBanner = document.getElementById('rankupBanner');
rankupOverlay.style.background = 'radial-gradient(circle, ' + visual.glow.replace(/[\d.]+\)$/, '0.4)') + ', transparent 60%)';
const rankText = document.getElementById('rankupRankText');
rankText.textContent = newRank;
rankText.style.color = visual.color;
document.getElementById('rankupSubText').textContent = phrase;
document.getElementById('rankupCardName').textContent = card.name;
const st = STATS[card.stat];
const poolHint = document.getElementById('rankupAttrHint');
if (st) {
poolHint.textContent = '+1 к развитию ' + st.name + ' (' + st.attributePoints + '/' + getStatThreshold(st.value) + ')';
poolHint.style.display = 'inline-block';
} else {
poolHint.style.display = 'none';
}
const _lvlBusy = document.getElementById('lvlBanner').classList.contains('show'); // одна церемония за раз (см. onLevelUp)
rankupOverlay.classList.remove('show');
rankupBanner.classList.remove('show');
void rankupOverlay.offsetWidth;
if (!_lvlBusy) { rankupOverlay.classList.add('show'); rankupBanner.classList.add('show'); }
burstParticles(x, y, 80, { color: visual.color, speed: 12, decay: 0.008, size: 4, shape: 'star', gravity: 0.1, life: 1.3 });
burstParticles(x, y, 50, { color: visual.color, speed: 8, decay: 0.012, size: 2, gravity: 0.05 });
if (newRank === 'SSS') {
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 120, { color: '#fcd34d', speed: 16, decay: 0.006, size: 5, shape: 'star', gravity: 0.12, life: 1.6 });
screenShake(12, 600);
spiritSay('«SSS... ' + card.name + ' достигла вечности.»');
showToast('👑 ЛЕГЕНДАРНЫЙ РАНГ!', card.name + ': SSS', 'crit');
} else {
screenShake(7, 400);
spiritSay('«' + newRank + '... ' + phrase.toLowerCase() + '.»');
showToast('⚔ Ранг повышен!', card.name + ': ' + oldRank + ' → ' + newRank, 'crit');
}
queueRankupEvolution(card.id, oldRank, newRank);
 setTimeout(() => {
rankupOverlay.classList.remove('show');
rankupBanner.classList.remove('show');
}, 1000);
}
function ndRankupQueueCount() { return (window.NDAI && typeof NDAI.getRankupQueue === 'function') ? NDAI.getRankupQueue().length : 0; }
function openEvolutionBatch() {
if (window.NDAI && typeof NDAI.openEvoBatch === 'function') return NDAI.openEvoBatch();
return false;
}
function queueRankupEvolution(cardId, oldRank, newRank) {
if (window.NDAI && typeof NDAI.queueRankup === 'function') {
var cnt = NDAI.queueRankup(cardId, oldRank, newRank);
renderDashboard();
if (typeof renderCampaign3 === 'function') renderCampaign3();
var c = findCard(cardId);
showToast('✨ Эволюция (' + cnt + ')', (c ? c.name + ' (' + oldRank + '→' + newRank + ')' : 'Новый ранг') + ' · усиль в «Эволюция дня»', 'crit', { label: 'Открыть', fn: openEvolutionBatch });
return;
}
openEditCardAfterRankup(cardId);
}
window.ndRankupQueueCount = ndRankupQueueCount;
window.openEvolutionBatch = openEvolutionBatch;
let editingCardId = null;
let pendingEvolutionPath = null;
function setEvolutionSection(card) {
const sec = document.getElementById('editEvolutionSection');
if (!sec) return;
pendingEvolutionPath = null;
if (card.evolutionPath || card.rank === 'SSS') { sec.style.display = 'none'; return; }
sec.style.display = 'block';
sec.querySelectorAll('.stat-chip').forEach(function(c) { c.classList.remove('selected'); });
}
function openEditCardAfterRankup(cardId) {
const card = findCard(cardId);
if (!card) return;
editingCardId = cardId;
document.getElementById('editCardTitle').textContent = '⚔ Ранг повышен — эволюция и усложнение';
document.getElementById('editCardName').value = card.name;
const metaParts = (card.meta || '').split(' · ');
document.getElementById('editCardTime').value = metaParts[1] || 'утро';
document.getElementById('editCardDuration').value = parseInt((card.meta || '').match(/\d+/)?.[0]) || 15;
document.getElementById('editCardMastery').value = card.masteryThreshold;
document.querySelectorAll('#editStatChips .stat-chip').forEach(c => {
c.classList.toggle('selected', c.dataset.stat === card.stat);
});
const streakMult1 = getStreakBonus(card);
const streakInfo1 = getStreakBonusLabel(streakMult1);
const hintEl = document.getElementById('editCardAdaptHint');
    hintEl.innerHTML = '🔥 Бонус стрика: <b style="color:var(--gold-bright)">' + streakInfo1.label + '</b>. Каждое выполнение по расписанию = +5% XP (макс ×2.0). Пропуск планового дня обнуляет стрик!';
const warningEl = document.getElementById('editCardWarning');
if (streakMult1 > 1.0) {
warningEl.style.display = 'block';
warningEl.innerHTML = '⚠ Ранг повышен! Усложни карточку (увеличь время/порог). Текущий стрик: <b>' + (card.streak || 0) + ' дней</b>.';
} else {
warningEl.style.display = 'block';
warningEl.innerHTML = '⚠ Ранг повышен! Усложни карточку для нового вызова.';
}
setEvolutionSection(card);
loadSchedulePicker('edit', card.schedule);
document.getElementById('editCardModal').classList.add('show');
}
function openEditCardDirect(cardId) {
    const card = findCard(cardId);
    if (!card) return;
    editingCardId = cardId;
    document.getElementById('editCardName').value = card.name;
    var _cueIn = document.getElementById('editCardCue');
    if (_cueIn) _cueIn.value = card.cue || '';
    const metaParts = (card.meta || '').split(' · ');
    document.getElementById('editCardTime').value = metaParts[1] || 'утро';
    document.getElementById('editCardDuration').value = parseInt((card.meta || '').match(/\d+/)?.[0]) || 15;
    document.getElementById('editCardMastery').value = card.masteryThreshold;
    document.querySelectorAll('#editStatChips .stat-chip').forEach(c => {
        c.classList.toggle('selected', c.dataset.stat === card.stat);
    });
const streakMult = getStreakBonus(card);
const streakInfo = getStreakBonusLabel(streakMult);
    const hintEl = document.getElementById('editCardAdaptHint');
    hintEl.innerHTML = '🔥 Бонус стрика: <b style="color:var(--gold-bright)">' + streakInfo.label + '</b>. Каждое выполнение по расписанию = +5% XP (макс ×2.0). Пропуск планового дня обнуляет стрик!';
    const warningEl = document.getElementById('editCardWarning');
    warningEl.style.display = 'none';
    var _evoSec = document.getElementById('editEvolutionSection');
    if (_evoSec) _evoSec.style.display = 'none';
    pendingEvolutionPath = null;
    var _aiFBtn = document.getElementById('editCardAiForgeBtn');
    if (_aiFBtn) _aiFBtn.hidden = !(window.NDAI && typeof NDAI.isEnabled === 'function' && NDAI.isEnabled('forge'));
    loadSchedulePicker('edit', card.schedule);
    document.getElementById('editCardModal').classList.add('show');
}
function closeEditCard() {
document.getElementById('editCardModal').classList.remove('show');
editingCardId = null;
pendingEvolutionPath = null;
}
function skipEditCard() { closeEditCard(); }
function saveEditCard() {
if (!editingCardId) return;
const card = findCard(editingCardId);
if (!card) return;
const name = validDisplayText(document.getElementById('editCardName').value, 40);
if (!name) { showToast('⚠ Ошибка', 'Название: добавь буквы или цифры (не только эмодзи)', 'blood'); return; }
const selectedStatChip = document.querySelector('#editStatChips .stat-chip.selected');
const newStat = selectedStatChip ? selectedStatChip.dataset.stat : card.stat;
const newTime = document.getElementById('editCardTime').value;
const newDuration = parseInt(document.getElementById('editCardDuration').value) || 15;
var _wantMastery = parseInt(document.getElementById('editCardMastery').value) || 7;
// Ф0.3: порог ранг-апа — не ниже MASTERY_MIN и правится только вверх: иначе «2 выполнения до ранга» превращают ранги (и допуск к артефактам) в бесплатные
const newMastery = Math.max(MASTERY_MIN, card.masteryThreshold || 0, _wantMastery);
if (_wantMastery < newMastery) showToast('🔒 Порог не снижается', 'Выполнений до ранг-апа можно только увеличить (сейчас ' + newMastery + ')', 'blood');
var newSched = readSchedulePicker('edit');
if (newSched === false) return;
const st = STATS[newStat];
const oldMeta = card.meta, oldStat = card.stat;
card.name = name;
card.stat = newStat;
card.meta = st.icon + ' ' + newDuration + ' мин · ' + newTime;
card.masteryThreshold = newMastery;
var _cueValEl = document.getElementById('editCardCue');
if (_cueValEl) {
    var _cleanCue = String(_cueValEl.value || '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (_cleanCue) card.cue = _cleanCue; else delete card.cue;
}
if (newSched) card.schedule = newSched; else delete card.schedule;
if (ndSched()) ndSched().syncWeeklyFromHistory(card, getMSKDayKey(), HERO.cardHistory);
if (card.meta !== oldMeta || newStat !== oldStat) {
card.firstCompletedAt = Date.now();
}
var evoApplied = false;
if (pendingEvolutionPath && !card.evolutionPath) {
card.evolutionPath = pendingEvolutionPath;
evoApplied = true;
}
pendingEvolutionPath = null;
closeEditCard();
renderCards();
renderDashboard();
if (evoApplied) {
var evoLabels = { depth: '🧘 Глубже: +50% мастерства', frequency: '⚡ Чаще: +1 к пулу стата', stability: '🌟 Стабильнее: двойная защита стрика' };
showToast('🌟 Эволюция!', evoLabels[card.evolutionPath] + ' · карточка усложнена', 'crit');
} else {
showToast('✏ Сохранено', 'Карточка обновлена: ' + name);
}
saveGameState();
}
function addXpReward(amount) {
HERO.xp += amount;
HERO.totalXp += amount;
recordXpEvent(amount);
checkHeroLevelUp();
updateHeroUI();
}
const ARTIFACTS = {
axeMoon: { id: 'axeMoon', name: 'Лунная секира', icon: '🪓', rank: 'C', slot: 'weapon', type: 'Оружие', category: 'weapon', reqLevel: 1, lore: 'На камне у перевала проступают две луны. Одна из них дрожит в такт твоему пульсу.', bonuses: [{ stat: 'str', value: 2, label: '⚔ Сила' }], special: null },
chestRanger: { id: 'chestRanger', name: 'Доспех следопыта', icon: '🧥', rank: 'C', slot: 'chest', type: 'Нагрудник', category: 'armor', reqLevel: 1, lore: 'В потайном кармане зашита карта леса, которого давно нет.', bonuses: [{ stat: 'agi', value: 2, label: '⚡ Ловкость' }, { stat: 'end', value: 1, label: '🛡 Стойкость' }], special: null },
swordGlacier: { id: 'swordGlacier', name: 'Сердце ледника', icon: '❄', rank: 'S', slot: 'weapon', type: 'Оружие', category: 'weapon', reqLevel: 10, lore: 'Под слоем синего льда видны звёзды над городом, который ещё не построен.', bonuses: [{ stat: 'int', value: 7, label: '🧠 Интеллект' }, { stat: 'wil', value: 4, label: '🧘 Воля' }], special: null },
chestWyrm: { id: 'chestWyrm', name: 'Чешуя дракона', icon: '🐉', rank: 'S', slot: 'chest', type: 'Нагрудник', category: 'armor', reqLevel: 10, lore: 'На рассвете рубин остывает. По ночам под ним бьётся второе сердце.', bonuses: [{ stat: 'end', value: 6, label: '🛡 Стойкость' }, { stat: 'str', value: 7, label: '⚔ Сила' }], special: null },
swordDiscipline: { id: 'swordDiscipline', name: 'Меч Дисциплины', icon: '⚔', rank: 'A', slot: 'weapon', type: 'Оружие', category: 'weapon', reqLevel: 6, lore: 'Выкован из стали тех обещаний, что ты сдержал.', bonuses: [{ stat: 'str', value: 5, label: '⚔ Сила' }, { stat: 'wil', value: 2, label: '🧘 Воля' }], special: null },
shieldWill: { id: 'shieldWill', name: 'Щит Воли', icon: '🛡', rank: 'A', slot: 'shield', type: 'Щит', category: 'armor', reqLevel: 6, lore: 'Тяжесть этого щита — вес твоих решений.', bonuses: [{ stat: 'end', value: 6, label: '🛡 Стойкость' }, { stat: 'wil', value: 3, label: '🧘 Воля' }], special: null },
amuletFocus: { id: 'amuletFocus', name: 'Амулет Фокуса', icon: '💠', rank: 'S', slot: 'amulet', type: 'Амулет', category: 'accessory', reqLevel: 10, lore: 'Кристалл, в котором застыло мгновение полной концентрации.', bonuses: [{ stat: 'int', value: 8, label: '🧠 Интеллект' }, { stat: 'wil', value: 3, label: '🧘 Воля' }], special: null },
ringCharisma: { id: 'ringCharisma', name: 'Кольцо Обаяния', icon: '💍', rank: 'B', slot: 'ring1', type: 'Кольцо', category: 'accessory', reqLevel: 3, lore: 'Тёплое на ощупь. Люди оборачиваются, когда ты проходишь.', bonuses: [{ stat: 'cha', value: 5, label: '🎭 Харизма' }], special: null },
bootsWanderer: { id: 'bootsWanderer', name: 'Сапоги Странника', icon: '👢', rank: 'B', slot: 'boots', type: 'Обувь', category: 'armor', reqLevel: 3, lore: 'Сто тысяч шагов впитались в эту кожу.', bonuses: [{ stat: 'agi', value: 5, label: '⚡ Ловкость' }, { stat: 'end', value: 2, label: '🛡 Стойкость' }], special: null },
crownArchon: { id: 'crownArchon', name: 'Корона Архонта', icon: '👑', rank: 'S', slot: 'head', type: 'Головной убор', category: 'armor', reqLevel: 10, lore: 'Не для слабых. Надевший её уже не сможет вернуться.', bonuses: [{ stat: 'str', value: 3, label: '⚔ Сила' }, { stat: 'end', value: 3, label: '🛡 Стойкость' }, { stat: 'int', value: 3, label: '🧠 Интеллект' }, { stat: 'cha', value: 3, label: '🎭 Харизма' }, { stat: 'wil', value: 3, label: '🧘 Воля' }, { stat: 'agi', value: 3, label: '⚡ Ловкость' }], special: 'Все атрибуты +3' },
capeShadows: { id: 'capeShadows', name: 'Плащ Теней', icon: '🧣', rank: 'A', slot: 'cape', type: 'Плащ', category: 'armor', reqLevel: 6, lore: 'Соткан из тех ночей, когда ты не сдался.', bonuses: [{ stat: 'wil', value: 5, label: '🧘 Воля' }, { stat: 'agi', value: 3, label: '⚡ Ловкость' }], special: null },
chestVirtue: { id: 'chestVirtue', name: 'Кираса Доблести', icon: '🧥', rank: 'A', slot: 'chest', type: 'Нагрудник', category: 'armor', reqLevel: 6, lore: 'Каждая пластина — выигранная битва с собой.', bonuses: [{ stat: 'end', value: 8, label: '🛡 Стойкость' }, { stat: 'str', value: 3, label: '⚔ Сила' }], special: null },
ringInsight: { id: 'ringInsight', name: 'Кольцо Прозрения', icon: '💎', rank: 'A', slot: 'ring2', type: 'Кольцо', category: 'accessory', reqLevel: 6, lore: 'В его грани отражаются мысли, что ты не успел забыть.', bonuses: [{ stat: 'int', value: 5, label: '🧠 Интеллект' }, { stat: 'cha', value: 2, label: '🎭 Харизма' }], special: null },
};
const ICON_PATHS = {"owl":"M70.574 17.27l-4.87 18.044c24.228 6.543 46.02 15.573 65.478 26.704-21.276 15.76-35.307 42.705-35.307 73.314 0 13.593 2.77 26.463 7.707 37.955-21.82 20.365-35.004 49.398-35.004 87.504 0 70.68 42.857 131.724 104.85 161.005l-30.71 70.36h20.376l27.594-63.216c3.01 1.077 6.05 2.09 9.13 3.02 3.56 2.76 7.186 5.25 10.868 7.487l-13.03 52.71h19.28l10.945-44.32c6.856 2.546 13.842 4.224 20.9 5.007v39.312h18.69V452.8c7.872-.906 15.65-2.936 23.255-6.056l11.212 45.412h19.25l-13.44-54.418c3.4-2.222 6.75-4.66 10.036-7.343 3.22-1.07 6.398-2.226 9.537-3.456l28.46 65.216h20.376l-31.8-72.863c59.226-30.165 99.74-89.782 99.74-158.502 0-37.114-12.51-65.62-33.32-85.897 5.383-11.896 8.435-25.327 8.435-39.56 0-30.5-13.928-57.36-35.073-73.144 19.638-11.334 41.452-20.41 65.396-26.876l-4.87-18.043c-26.26 7.092-50.213 17.245-71.75 30-34.084-18.84-77.19-28.164-120.214-28.114-40.908.048-81.73 8.575-114.655 25.448-20.227-11.394-42.7-20.644-67.47-27.333zM252.707 38.67c36.446-.044 72.955 6.705 102.084 20.348-45.112 31.892-77.918 76.2-97.15 127.79C238.314 134.672 205 88.95 157.073 56.388c27.807-11.744 61.69-17.68 95.635-17.722zm-83.605 68.373c19.4 0 35.33 15.923 35.33 35.32 0 19.4-15.93 35.324-35.33 35.324S133.77 161.76 133.77 142.36c0-19.398 15.932-35.32 35.332-35.32zm179.44 0c19.4 0 35.33 15.923 35.33 35.32 0 19.4-15.93 35.324-35.33 35.324-19.402 0-35.333-15.923-35.333-35.323 0-19.398 15.93-35.32 35.33-35.32zm-110.378 80.69c4.052 10.347 7.523 21 10.424 31.913l9.03 33.964 9.03-33.964c2.895-10.888 6.368-21.472 10.405-31.72 14.39 21.47 37.346 35.386 63.236 35.386 14.44 0 27.964-4.346 39.608-11.896-4.003 70.85-18.94 124.726-39.34 161.416-23.964 43.104-54.35 62.274-83.537 61.836-29.184-.438-59.806-20.672-83.803-64.074-20.432-36.954-35.36-90.513-39.354-160.03C145.8 218.65 159.81 223.31 174.8 223.31c25.967 0 48.984-14 63.364-35.58zm-125.266 2.147c.433.61.864 1.22 1.31 1.816 2.165 81.335 18.39 144.056 42.653 187.942 3.655 6.61 7.513 12.784 11.538 18.55-48.72-28.262-81.132-79.294-81.132-137.394 0-32.026 9.226-54.484 25.632-70.913zm288.282 1.428c15.53 16.296 24.226 38.38 24.226 69.486 0 56.37-30.516 106.083-76.828 134.804 2.87-4.334 5.65-8.887 8.315-13.682 24.163-43.46 40.328-106.15 42.628-188.473.56-.707 1.122-1.41 1.66-2.135zm-237.496 59.052c-3.753 6.263-6.096 14.53-6.096 23.24 0 20.065 12.095 35.915 26.82 35.915 12.53 0 23.354-11.585 26.21-27.465-4.692 4.098-10.472 6.34-16.456 6.34-15.98 0-29.423-16.616-30.478-38.03zm185.912 2.477c-1.056 21.413-14.496 38.03-30.477 38.03-5.985 0-11.763-2.242-16.458-6.34 2.858 15.88 13.68 27.466 26.21 27.466 14.726 0 26.21-15.85 26.21-35.916 0-8.71-1.732-16.977-5.484-23.24h-.002zm-68.73 28.97c-3.51 13.094-14.307 23.18-24.53 23.18-9.984 0-20.61-10.057-23.943-22.507-.813 3.397-1.752 7.03-1.752 10.796 0 19.225 11.59 34.41 25.698 34.41s25.697-15.185 25.697-34.41c0-3.986-.26-7.9-1.168-11.47h-.002zm35.04 66.706c-3.435 16.552-14.208 29.013-27.45 29.013-8.24 0-15.752-4.6-21.024-12.146.738 18.326 12.065 33.062 25.697 33.062 14.107 0 25.696-15.862 25.696-35.086 0-5.407-1.303-10.277-2.92-14.844zm-115.636 1.347c-1.294 4.168-1.752 8.69-1.752 13.497 0 19.224 11.59 35.085 25.697 35.085 13.633 0 24.375-14.737 25.113-33.063-5.272 7.545-12.784 12.146-21.025 12.146-12.916 0-24.314-11.735-28.032-27.666z","bear-face":"M64.264 44.704c-88.765 25.213-39.73 158.676-2.108 161.887-8.506 42.218-13.32 84.645-12.642 127.824.355 22.67 51.374 58.424 105.35 86.035C186.48 466.787 238.98 466.876 256 467.296c17.02-.42 69.52-.51 101.137-46.846 53.975-27.61 104.994-63.364 105.35-86.035.677-43.179-4.137-85.606-12.643-127.824 37.623-3.211 86.657-136.674-2.108-161.887-28.433 1.462-55.606 16.152-82.172 37.223C317.64 62.233 293.164 61.296 256 61.296c-37.163 0-61.639.937-109.564 20.63-26.566-21.07-53.739-35.76-82.172-37.222zm4.927 49.928c6.057-.096 17.237 5.625 26.809 14.664 3.362 3.175-22.916 51.05-26.818 50.158-4.59-1.05-14.985-48.285-3.725-63.318.745-.994 2.039-1.477 3.734-1.504zm373.618 0c1.695.027 2.99.51 3.734 1.504 11.26 15.033.865 62.268-3.725 63.318-3.902.893-30.18-46.983-26.818-50.158 9.572-9.04 20.752-14.76 26.809-14.664zm-260.85 82.088c17.457-.304 30.686 24.445 42.041 44.576-53.57 15.878-82.575-17.11-57.752-37.777 5.603-4.665 10.823-6.714 15.711-6.8zm148.082 0c4.888.085 10.108 2.134 15.711 6.799 24.823 20.667-4.181 53.655-57.752 37.777 11.355-20.13 24.584-44.88 42.041-44.576zM256 251.548c17.32.223 36.826 9.567 30.197 36.517-1.444 5.872-12.516 8.617-21.197 9.7v8.972c99.884 41.126 79.565 138.559-9 138.559s-108.884-97.433-9-138.559v-8.972c-8.68-1.083-19.753-3.828-21.197-9.7-6.629-26.95 12.877-36.294 30.197-36.517z","bordered-shield":"M50.807 26.285c-1.105 42.86 2.978 85.91 11.98 128.55l50.606-11.388c-2.658-19.543-4.11-39.265-3.6-59.002l.236-9.103h49.402V26.285H50.807zm306.607 0v49.057h45.904l.23 9.107c.498 19.563-.492 39.338-3.058 59l50.086 11.34c9.048-42.643 13.05-85.63 11.96-128.505H357.415zm-131.65 1.354v45.786h65.056V27.64h-65.056zM178.12 43.335V94.03H128.48c.084 18.322 1.696 36.784 4.56 55.216l1.34 8.633-50.216 11.298c3.15 13.61 6.88 27.174 11.172 40.677l41.1-6.197 50.804 107.07-31.744 28.473c7.095 11.418 14.626 22.74 22.615 33.952l42.496-31.466 5.634 6.912c9.656 11.84 19.914 23.57 30.766 34.93 10.873-11.26 21.116-22.59 30.664-34.335l5.625-6.922 41.82 30.886c8.05-11.315 15.64-22.748 22.788-34.277l-31.383-28.15 50.803-107.072 40.627 6.127c4.308-13.503 8.054-27.07 11.22-40.68l-49.636-11.24 1.347-8.627c2.855-18.264 4.06-36.774 4.023-55.207h-46.183V43.337h-29.22v48.78h-102.43v-48.78h-28.958zm-13.915 79.252h185.41l.22 9.12c1.746 73.04-27.91 137.976-86.116 199.905l-6.798 7.23-6.81-7.216c-58.558-62.066-87.895-126.956-86.128-199.92l.22-9.12zm18.48 18.69c.818 61.19 25.098 115.615 74.213 170.062 48.85-54.348 73.37-108.852 74.23-170.063H182.685zm-57.18 82.93l-54.216 8.173 52.335 110.306 40.752-36.553-38.873-81.926zm262.76 0l-38.874 81.925 40.753 36.553L442.48 232.38l-54.216-8.173zM217.52 367.227l-42.704 31.62c23.914 32.71 51.31 64.504 82.15 95.236 30.733-30.743 57.7-62.44 81.548-95.19l-42.15-31.128c-10.264 12.222-20.992 24.175-32.792 35.978l-6.597 6.598-6.608-6.586c-11.93-11.89-22.64-24.246-32.846-36.53z","power-ring":"M102.6 34.33c-7.03 7-19.03 19.24-32.07 34.6 25.53 3.3 56.47 11.09 84.97 19.76 18.8 5.72 36.4 11.81 50.2 17.41 7 2.8 13 5.5 17.9 7.9 4.9 2.5 8.4 4.4 11.6 7.6l-12.6 12.8c-.1-.1-3-2.2-7.2-4.3-4.1-2.1-9.8-4.6-16.4-7.3-13.2-5.3-30.4-11.3-48.7-16.9-32.4-9.84-68.89-18.34-93.24-20.24-9.14 12.07-17.4 24.64-22.72 35.84 63.22 13.9 134.16 40.1 173.46 79.3l3.4 3.4-1 4.8s-3 15.4-3 33.8 3.8 38.8 13.5 48.5c9.7 9.8 30.2 13.6 48.6 13.6 18.4 0 33.8-3 33.8-3l4.8-1 3.4 3.4c39.2 39.3 65.4 110.1 79.3 173.4 11.2-5.3 23.7-13.6 35.8-22.7-1.9-24.4-10.3-60.8-20.2-93.1-5.6-18.4-11.6-35.6-16.9-48.8-2.7-6.6-5.2-12.3-7.3-16.4-2.1-4.2-4.2-7.1-4.3-7.2l12.8-12.6c3.2 3.2 5.1 6.7 7.6 11.6 2.4 4.9 5.1 10.9 7.9 17.9 5.6 13.8 11.7 31.4 17.4 50.2 8.6 28.4 16.4 59.4 19.7 85 15.4-13.1 27.6-25.1 34.6-32.1-12.7-64.7-26.1-151.4-62.6-212.2l-1.8-3 .7-3.4s3-15.4 3.1-33.8c0-8.3-.8-17-2.5-25 1.6 11-.2 23.4-4.4 36-7.6 22.8-23.4 47.5-45.6 69.8-22.3 22.2-47 38-69.8 45.6-22.8 7.6-45.2 7.3-59.4-6.9-14.1-14.1-14.5-36.6-6.8-59.3 7.5-22.8 23.3-47.5 45.6-69.8 22.3-22.3 46.9-38.1 69.8-45.6 12.3-4.19 24.6-5.97 35.4-4.51C371.6 95.74 363.1 95 355 95c-18.4 0-33.8 3.06-33.8 3.06l-3.5.68-2.9-1.79c-60.9-36.55-147.5-49.9-212.2-62.62zM371.9 115c-6.4-.1-13.9 1.2-22.3 4-14.2 4.7-30.3 13.7-46 26.3 5.1-3.1 10.2-5.7 15.2-7.8 7.9-3.2 15.4-5.1 22.5-5.2 7.2 0 14.5 2 19.7 7.3 1.7 1.7 3 3.5 4.1 5.5-9-3.9-19.5-1.8-26.4 5.1-9.4 9.4-9.4 24.6 0 34 5.3 5.2 12.6 7.7 20 6.8-6.8 13-17 26.6-29.9 39.4-15.9 16-33 27.8-48.6 34.3-7 2.9-13.7 4.7-20.2 5 7.6 1.5 17.4.6 29.1-3.3 19.4-6.4 42.2-20.7 62.7-41.3 20.6-20.6 34.9-43.3 41.3-62.7 6.4-19.3 4.8-33.7-2.5-40.9-4.1-4.1-10.5-6.4-18.7-6.5zM30.64 135.9c-.48 5.1.53 12.6 4.04 22.1 5.19 14.2 15.06 32.1 28.35 51.7C89.6 249 129.7 295.6 173.1 338.9c43.3 43.4 89.9 83.5 129.2 110.1 19.6 13.3 37.5 23.1 51.7 28.3 9.5 3.5 17 4.5 22.1 4-5.1-23.3-12.1-47.8-20.7-71.2-49.3-29.2-92.9-61.9-131.9-99.1-4.7-2.5-9.2-5.6-13.1-9.5a50.9 50.9 0 0 1-9.5-13.2c-37.2-38.9-69.8-82.5-99-131.7-23.36-8.7-47.92-15.7-71.26-20.7zM130 168c19.1 30.3 39.7 58.2 62 84-.2-4-.3-8-.3-11.8 0-15.7 1.7-26.8 2.6-32.2-16.1-15-38.7-28.5-64.3-40zm174 149.7c-5.4.9-16.5 2.6-32.2 2.6-3.8 0-7.8-.1-11.9-.4 25.9 22.4 53.8 43 84.1 62.1-11.5-25.5-25-48.2-40-64.3z","brain":"M241.063 54.406c-2.31.008-4.61.032-6.907.094-1.805.05-3.61.106-5.406.188-8.814 1.567-12.884 5.426-15.094 9.843-2.435 4.87-2.34 11.423.375 17.25 2.717 5.83 7.7 10.596 14.657 12.376 6.958 1.78 16.536.86 29.125-7.187l10.063 15.75c-15.818 10.11-31.124 12.777-43.813 9.53-12.688-3.247-22.103-12.123-26.968-22.563-4.584-9.836-5.426-21.376-1.03-31.624-42.917 6.94-81.777 23.398-111.626 46.562-9.81 10.688-10.77 23.11-6.47 31.594 4.83 9.526 16.21 16.48 38.97 9.28l5.656 17.813c-28.58 9.04-52.137-.588-61.28-18.625-2.23-4.397-3.592-9.156-4.127-14.063-4.814 5.712-9.16 11.658-13 17.844l.126.06c-8.614 19.616-8.81 33.203-5.376 42.032 3.436 8.83 10.635 14.44 21.72 17.532 22.168 6.18 58.065-1.277 83.343-20.156 10.82-8.08 21.077-27.677 21.97-42.875.445-7.6-1.165-13.604-4.345-17.438-3.18-3.834-8.272-6.703-18.813-6.594l-.187-18.686c14.487-.15 26.25 4.754 33.375 13.344 7.124 8.59 9.26 19.652 8.625 30.468-1.27 21.633-12.595 44.172-29.438 56.75-29.876 22.314-69.336 31.606-99.53 23.188-13.988-3.9-26.37-12.386-32.75-25.53-9.546 45.446 4.323 87.66 30.718 116.874 3.45 3.82 7.122 7.43 10.97 10.78-2.754-7.887-4.016-16.1-3.72-24.093.53-14.325 6.082-28.346 17.22-38.03 9.134-7.946 21.752-12.53 36.843-12.5 1.006 0 2.034.018 3.062.06 2.35.1 4.763.304 7.22.626l-2.44 18.532c-15.588-2.048-25.705 1.522-32.436 7.375-6.73 5.854-10.443 14.614-10.813 24.625-.74 20.024 12.07 43.406 39.69 50.188l-.032.188c27.192 5.19 57.536.372 88-18.22.018-.012.043-.017.062-.03 6.34-4.45 9.755-8.808 11.438-12.563 1.985-4.432 1.943-8.292.53-12.438-2.824-8.29-12.94-16.812-22.218-19.187-15.002-3.84-24.532 1.436-29 7.72-4.468 6.28-4.74 12.45 2.156 17.81l-11.47 14.75c-14.187-11.033-15.092-30.487-5.905-43.405 6.892-9.688 18.985-16.326 33.564-16.75.607-.018 1.228-.036 1.844-.03 4.306.03 8.79.622 13.437 1.81 15.505 3.97 29.84 15.277 35.28 31.25 1.416 4.155 2.09 8.69 1.876 13.314 16.71-8.538 34.332-16.12 52.282-21.814 30.156-13.78 43.23-37.938 42.72-58.28-.515-20.493-13.187-37.74-42.376-40.626l1.844-18.594c36.666 3.626 58.462 29.848 59.188 58.75.422 16.84-5.754 34.363-18.188 49.28 16.072-1.8 32.044-1.495 47.53 1.627-3.152-6.472-4.68-13.478-4.467-20.438.677-22.036 19.42-42.593 48.875-42.906 1.963-.022 3.974.053 6.03.218l-1.5 18.625c-24.927-1.998-34.3 11.086-34.718 24.656-.412 13.42 8.545 28.442 34.22 30.436 28.3.25 48.588-15.098 58.53-37.906 13.31-30.536 6.997-76.317-34.844-118.188-.792-.793-1.578-1.593-2.375-2.375-.444 3.792-1.424 7.443-2.842 10.844-7.25 17.39-24.233 29.128-41.875 32.407-24.335 4.522-44.29-5.347-53.5-20.406-9.21-15.057-6.792-36.35 9.78-47.56l10.47 15.5c-8.913 6.028-9.28 14.19-4.313 22.31 4.967 8.122 16.17 15.156 34.156 11.814 11.306-2.102 23.896-11.33 28.03-21.25 2.07-4.96 2.47-9.862.408-15.47-1.675-4.555-5.187-9.764-11.72-15.25l-.187-.155c-27.316-20.587-56.338-35.393-85.75-45.157.018.032.045.06.063.093 6.684 12.22 7.18 26.082 3.063 38.344-8.233 24.525-34.07 43.848-66.032 42.78-6.948-.23-13.56 3.12-19.186 9.657-5.627 6.537-9.735 16.113-10.688 26.313-1.905 20.4 6.923 42.886 41.344 54L277 258.28c-41.083-13.264-56.83-45.546-54.22-73.5 1.307-13.975 6.706-26.962 15.157-36.78 8.452-9.818 20.475-16.603 33.97-16.156 24.04.802 42.323-14.084 47.687-30.063 2.682-7.988 2.335-15.937-1.75-23.405-3.968-7.252-11.83-14.423-25.906-19.656-17.114-2.967-34.16-4.367-50.875-4.314zM342.28 306.344c-41.915 3.41-87.366 23.4-125.28 46.562-55.98 34.198-114.89 26.733-156.688-4.28 16.444 58.844 74.712 70.788 135.5 55.905 6.083-2.285 12.06-6.538 17.157-12.03 7.057-7.607 12.17-17.47 13.78-25.625l18.344 3.625c-2.445 12.383-9.078 24.666-18.406 34.72-8.95 9.645-20.61 17.35-34.094 19.374-6.766 15.07-12.334 29.68-14.594 39.906-3.55 16.06 14.206 22.225 22.156 6.03 19.022-38.743 45.87-73.23 79.406-102.967 26.064-17.153 48.406-38.303 62.72-61.22z","crossed-swords":"M19.75 14.438c59.538 112.29 142.51 202.35 232.28 292.718l3.626 3.75.063-.062c21.827 21.93 44.04 43.923 66.405 66.25-18.856 14.813-38.974 28.2-59.938 40.312l28.532 28.53 68.717-68.717c42.337 27.636 76.286 63.646 104.094 105.81l28.064-28.06c-42.47-27.493-79.74-60.206-106.03-103.876l68.936-68.938-28.53-28.53c-11.115 21.853-24.413 42.015-39.47 60.593-43.852-43.8-86.462-85.842-130.125-125.47-.224-.203-.432-.422-.656-.625C183.624 122.75 108.515 63.91 19.75 14.437zm471.875 0c-83.038 46.28-154.122 100.78-221.97 161.156l22.814 21.562 56.81-56.812 13.22 13.187-56.438 56.44 24.594 23.186c61.802-66.92 117.6-136.92 160.97-218.72zm-329.53 125.906l200.56 200.53c-4.36 4.443-8.84 8.793-13.405 13.032L148.875 153.53l13.22-13.186zm-76.69 113.28l-28.5 28.532 68.907 68.906c-26.29 43.673-63.53 76.414-106 103.907l28.063 28.06c27.807-42.164 61.758-78.174 104.094-105.81l68.718 68.717 28.53-28.53c-20.962-12.113-41.08-25.5-59.937-40.313 17.865-17.83 35.61-35.433 53.157-52.97l-24.843-25.655-55.47 55.467c-4.565-4.238-9.014-8.62-13.374-13.062l55.844-55.844-24.53-25.374c-18.28 17.856-36.602 36.06-55.158 54.594-15.068-18.587-28.38-38.758-39.5-60.625z","drama-masks":"M418.813 30.625c-21.178 26.27-49.712 50.982-84.125 70.844-36.778 21.225-75.064 33.62-110.313 38.06 2.048 6.063 4.316 12.15 6.813 18.25 16.01.277 29.366-.434 36.406-1.5l9.47-1.53 8.436-1.28.22 10.186c-.17 6.172-.535 12.41-1.095 18.72l56.625 8.843c.86-.095 1.713-.15 2.563-.157 11.188-.114 21.44 7.29 24.468 18.593.657 2.448.922 4.903.845 7.313 5.972-2.075 11.753-4.305 17.28-6.72l9.595-4.188 2.313 10.22c3.483 15.308 6.028 31.385 7.375 48.062C438.29 247.836 468.438 225.71 493 197.5c-3.22-36.73-16.154-78.04-39.125-117.813-.735-1.272-1.47-2.526-2.22-3.78l-27.56 71.374c5.154.762 10.123 3.158 14.092 7.126 9.81 9.807 9.813 25.69 0 35.5-9.812 9.81-25.722 9.807-35.53 0-8.86-8.858-9.69-22.68-2.532-32.5l38.938-100.844c-6.45-9.18-13.215-17.83-20.25-25.937zM51.842 118.72c-8.46 17.373-15.76 36.198-21.187 56.436-14.108 52.617-13.96 103.682-2.812 143.438 13.3-2.605 26.442-3.96 39.312-4.03 1.855-.012 3.688.02 5.53.06 20.857.48 40.98 4.332 59.97 11.5-1.08-11.156-1.656-22.574-1.656-34.218 0-27.8 3.135-54.377 9-78.937l2.47-10.407 9.655 4.562c29.467 13.98 66.194 23.424 106.28 25.22 5.136-20.05 8.19-39.78 9.408-58.75-35.198 4.83-75.387 2.766-116.407-8.22-38.363-10.272-72.314-26.78-99.562-46.656zm230.594 82.218c-1.535 10.452-3.615 21.03-6.218 31.687 15.873-.193 31.286-1.594 46-3.97-1.056-1.84-1.895-3.822-2.47-5.968-1.455-5.432-1-10.925.938-15.78l-38.25-5.97zM105 201.375l4.156 18.22-21.594 4.905c8.75 5.174 13.353 15.703 10.594 26-3.32 12.394-16.045 19.758-28.437 16.438-12.394-3.32-19.76-16.075-16.44-28.47.676-2.517 1.756-4.82 3.126-6.874l-21.062 4.78-4.125-18.218 73.78-16.78zm388.594 22.813c-25.53 25.46-55.306 45.445-86.906 60.5.05 2.397.093 4.8.093 7.218 0 9.188-.354 18.232-1.03 27.125 16.635 1.33 32.045-1.7 45.344-9.374 25.925-14.962 40.608-45.694 42.5-85.47zm-338.844 3c-4.03 19.993-6.33 41.31-6.406 63.593l.125-.342c30.568 10.174 62.622 17.572 95.25 21.375l7.5.875.718 7.5 5.687 60.125-18.625 1.75-2.53-26.75c-4.547 1.875-9.726 2.34-14.845.968-12.393-3.32-19.76-16.042-16.438-28.436.285-1.06.647-2.08 1.063-3.063-19.535-3.727-38.736-8.592-57.406-14.53 2.69 49.62 16.154 94.04 36.094 126.656 22.366 36.588 52.13 57.78 83.968 57.78 31.838.003 61.602-21.19 83.97-57.78 19.536-31.96 32.846-75.244 35.905-123.656-15.773 4.657-31.894 8.552-48.25 11.656 1.914 4.57 2.415 9.78 1.033 14.938-3.322 12.394-16.045 19.758-28.438 16.437-.732-.195-1.43-.427-2.125-.686l-2.5 26.47-18.594-1.752 5.688-60.125.72-7.5 7.498-.875c29.245-3.407 57.995-9.717 85.657-18.312v-1.594c0-21.573-2.27-42.23-6.064-61.75C351.132 242.653 313.092 250 272.312 250c-43.59 0-83.986-8.658-117.562-22.813zm-87.5 105.968c-10.87.102-21.995 1.22-33.375 3.313 12.695 31.62 33.117 53.07 59 60 16.9 4.523 34.896 2.536 52.813-5.25-4.382-13.89-7.874-28.606-10.344-43.97-21.115-9.623-43.934-14.32-68.094-14.094zm137.5 80.22h130.813c-40.082 44.594-92.623 42.844-130.813 0z","emerald-necklace":"M95.92 25.17c-14.73-.32-29.25 5.4-39.24 19.19-19.29 26.68-23.67 60.44-18.07 95.14 5.61 34.7 21.08 70.6 42.55 103.4C118.2 299.5 172.9 347.4 229 359.6v-18.7c-47.8-12.5-98.6-55.7-132.78-107.8-20.32-31.1-34.76-65-39.84-96.5-5.08-31.4-.93-59.81 14.88-81.68 5.96-8.22 12.01-11.48 19.93-11.88 2.65-.13 5.5 0 8.62.48 12.49 1.7 28.49 8.83 45.69 18.02 31.7 16.92 66.8 40.96 101.5 44.66V87.91c-27.2-4.13-61.1-25.2-93-42.25-17.7-9.49-34.9-17.7-51.8-19.99-2.1-.28-4.17-.45-6.28-.5zm320.08 0c-2.1 0-4.2.21-6.3.5-16.8 2.29-34 10.5-51.7 19.99-31.9 17.05-65.8 38.12-93 42.25v18.19c34.7-3.7 69.8-27.65 101.5-44.57 17.2-9.19 33.2-16.32 45.7-18.02 12.5-1.7 20.6.44 28.5 11.41 15.8 21.87 20 50.28 14.9 81.68-5.1 31.5-19.5 65.4-39.8 96.5-34.2 52.1-85 95.3-132.8 107.8v18.7c56.1-12.2 110.8-60.1 147.8-116.7 21.5-32.8 37-68.7 42.6-103.4 5.6-34.7 1.2-68.46-18.1-95.13-10-13.8-24.5-19.51-39.3-19.2zM247 344.2V376.6h18V344.2c-3 .2-6 .4-9 .4s-6-.2-9-.4zm-12.3 50.4l-10.5 7 31.8 21.2 31.8-21.2-10.5-7zM217 418.4v30.4l22.8-15.2zm78 0l-22.8 15.2 22.8 15.2zm-39 26l-31.8 21.2 31.8 21.2 31.8-21.2z","boots":"M334.5 85.22c-31.403.523-69.44 13.372-100.563 42.81l17.594 215.407-6.468 77.657h58.125l15.282-37.72 21.124 37.72h151.53c7.896-58.587-44.23-130.167-74.53-130.375l-16.53 1.124c-36.103 7.265-49.647 27.03-66.314 49.78l-4.28 5.845-6.72-2.69-13.03-5.25-14.283 36.595-17.406-6.78 14.376-36.783-11.906-4.78-8.563-3.438 3.313-8.594c7.98-20.727 20.735-40.35 38.906-54.156 14.907-11.326 33.593-18.483 55.156-18.688 1.438-.013 2.88.014 4.344.063 1.917.063 3.856.167 5.813.343l2.5-18.157c-26.083-16.097-67.526-14.873-103.72-.72l-6.78-17.405c20.11-7.864 41.785-12.5 62.655-12.56 17.98-.054 35.357 3.307 50.563 10.874l5.593-40.656c-31.286-27.418-77.42-24.612-119.374-.594l-9.28-16.22c23.566-13.49 49.485-21.265 74.312-21.31 20.46-.04 40.183 5.176 57.28 16.78l2.188-15.844c.354-1.526.61-3.013.78-4.47.002-.02 0-.04.002-.06.357-10.548-4.066-18.356-12.938-25-9.483-7.103-24.383-11.937-42.03-12.657-2.207-.09-4.44-.132-6.72-.094zm-194.406 77.31c-.838.01-1.678.03-2.5.064-13.162.537-24.16 4.175-30.938 9.25-6.776 5.075-9.702 10.64-8.937 18.844l-.595.062c.132 1.234.324 2.514.625 3.813l2.313 16.718c10.807-7.494 23.1-11.163 35.53-11.093 17.786.102 35.61 7.284 51.782 19.25l-11.094 15c-13.73-10.16-28.064-15.49-40.81-15.562-11.988-.068-22.776 4.042-32.407 14.344l4.406 31.843c8.974-4.182 18.787-6.078 28.843-6.063 14.792.022 30.092 4.157 44 11.188l-8.438 16.687c-21.797-11.02-45.487-12.505-61.688-2l2.032 14.72c.837-.03 1.677-.058 2.5-.064 14.633-.1 27.16 4.06 37.343 11.25 14.48 10.227 24.226 25.514 32.625 41.595l4.28 8.25-8.218 4.344-8.47 4.467L186 394.875l-16.438 8.875-13.812-25.594-9.156 4.844-6.344 3.344-4.875-5.25c-16.32-17.62-29.136-32.608-60.406-35.188l-9-.75c-32.087 15.312-47.556 38.284-42.44 76.25h190.44l-5.095-59.687-.03-.064 13.593-162.625c-24.97-26.094-56.98-36.796-82.344-36.5zm229.344 99.032c-17.593.075-31.926 5.756-43.97 14.907-12.36 9.39-22.03 22.778-29 37.592l26.657 10.72c14.056-18.898 30.816-38.795 61.813-48.344l-8.032-14.47c-1.3-.105-2.638-.295-3.906-.343-1.202-.045-2.39-.067-3.563-.063zM116.594 318c-4.288-.028-9.038.543-14.28 1.625l-9 10.656c23.388 6.11 38.254 19.727 50.75 32.94l10.655-5.626 8.843-4.688c-6.628-11.382-13.846-20.917-22.282-26.875-6.494-4.586-13.685-7.535-22.874-7.967-.593-.028-1.2-.06-1.812-.063z","broadsword":"M491.844 22.533l-83.42 14.865L196.572 249.25c3.262 4.815 5.37 10.72 5.37 16.932 0 5.863-1.71 11.35-4.643 15.996-5.065-1.606-10.448-2.477-16.027-2.477-15.724 0-29.904 6.89-39.69 17.796l-9.112-9.113 17.237-17.237c-4.515-5.772-8.907-11.645-13.19-17.6l-19.443 19.44-13.215-13.215 21.828-21.827c-4.403-6.59-8.67-13.278-12.792-20.068l-40.802 40.803 58.314 58.314c-1.613 5.075-2.49 10.47-2.49 16.063 0 7.666 1.65 14.96 4.592 21.564l-72.14 72.14-14.56-14.56L21.013 437l14.558 14.56-8.607 8.608 27.246 27.246 8.606-8.61 14.56 14.56 24.798-24.8-14.557-14.556 72.158-72.16c6.586 2.922 13.858 4.562 21.498 4.562 5.593 0 10.988-.877 16.063-2.49l58.363 58.363L296.5 401.48c-6.797-4.127-13.486-8.395-20.068-12.793l-21.83 21.83L241.39 397.3l19.442-19.44c-5.962-4.29-11.835-8.683-17.603-13.194l-17.238 17.238-9.16-9.16c10.905-9.785 17.795-23.965 17.795-39.69 0-5.346-.806-10.51-2.285-15.39 4.703-3.04 10.288-4.817 16.265-4.816 6.21 0 11.776 1.77 16.52 4.955L476.98 105.95l14.864-83.417zm-66.227 53.012l13.215 13.215-191.684 191.68-13.214-13.213L425.617 75.545zM181.273 298.39c19.257 0 34.665 15.41 34.665 34.665 0 19.256-15.408 34.666-34.665 34.666-19.256 0-34.666-15.41-34.666-34.665s15.41-34.666 34.666-34.666z","visored-helm":"M258.094 18.5c-74.34 0-138.073 62.498-156.188 148.438 52.758-7.697 102.23-22.044 153.938-45.094l4.125-1.813 3.967 2.064c49.424 25.667 97.648 41.026 150.657 46.406-17.66-86.744-81.71-150-156.5-150zm1.28 122.156c-57.41 25.148-112.883 39.993-172.53 47 6.724 32.847 6.91 65.935-.5 98.938 89.29 41.602 231.648 43.154 340.594-.125-10.762-32.516-11.727-65.66-1.188-98.408-59.03-4.235-112.628-20.06-166.375-47.406zm-13.5 33.125h18.72v127.75h-18.72V173.78zm-58.78 11.19h18.687v101.655h-18.686V184.97zm115.72 0h18.686v101.655h-18.688V184.97zm-171.72 14.905h18.687v79.28h-18.686v-79.28zm227.72 0h18.686v79.28h-18.688v-79.28zm38.748 116.75c-14.302 4.282-28.96 7.873-43.78 10.844l-19.22 64.06c26.114-17.337 48.002-43.31 63-74.905zm-277.53 2.875c13.95 28.257 33.448 51.85 56.562 68.53l-17.688-58.905c-13.397-2.61-26.387-5.826-38.875-9.625zm213.156 11.656c-51.63 8.175-104.745 8.588-153.72 1.438l20.845 69.5c18 8.52 37.49 13.187 57.78 13.187 18.588 0 36.507-3.92 53.22-11.124l21.875-73zm-195.5 47.156c-19.436 21.562-36.416 44.367-48.594 72.157 70.233-8.736 133.743 14.684 168.03 50.75 39.684-35.607 103.71-55.685 170.876-44.25-15.08-29.372-33.32-51.982-53.938-74-31.187 31.75-71.53 51-115.968 51-46.568 0-88.65-21.142-120.406-55.658z","crown":"M408.256 119.46l-37.7 52.165 19.57 44.426 34.8-37.214-16.67-59.375zm86.074 12.513L384.44 249.498 334.01 135.02l-75.162 132.947-86.948-131.78-33.334 114.122L17.922 132.83l39.3 127.6c1.945-.348 3.94-.54 5.98-.54 18.812 0 34.26 15.452 34.26 34.262 0 13.823-8.346 25.822-20.235 31.22l5.337 17.33c12.425 25.466 71.863 45.152 176.582 47.206 110.805 2.174 178.12-17.54 189.854-47.207h-.002l4.357-20.26c-16.836-2.114-30.02-16.612-30.02-33.986 0-18.81 15.45-34.262 34.263-34.262 3.513 0 6.91.54 10.11 1.54l26.622-123.762zm-391.77 2.04l1.22 56.337 25.56 24.89 9.592-32.842-36.37-48.386zm150.585 2.91l-24.483 51.36 28.955 43.885 24.922-44.08-29.395-51.166zm204.453 135.962c-8.712 0-15.575 6.862-15.575 15.572 0 8.71 6.863 15.574 15.575 15.574s15.572-6.863 15.572-15.573-6.86-15.572-15.572-15.572zM63.2 278.58c-8.71 0-15.573 6.864-15.573 15.574s6.862 15.573 15.574 15.573c8.713 0 15.573-6.862 15.573-15.573 0-8.71-6.86-15.574-15.572-15.574zm130.33 17.842c18.812 0 34.26 15.45 34.26 34.262 0 18.81-15.448 34.26-34.26 34.26-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.26-34.262zm131.234 0c18.812 0 34.26 15.45 34.26 34.262 0 18.81-15.448 34.26-34.26 34.26-18.813 0-34.262-15.45-34.262-34.26s15.45-34.262 34.262-34.262zm-131.235 18.69c-8.713 0-15.573 6.86-15.573 15.572 0 8.71 6.86 15.574 15.572 15.574 8.71 0 15.572-6.864 15.572-15.574s-6.86-15.573-15.573-15.573zm131.234 0c-8.712 0-15.573 6.86-15.573 15.572 0 8.71 6.862 15.574 15.574 15.574s15.574-6.864 15.574-15.574-6.862-15.573-15.574-15.573z","feather":"M470.7 20L368.2 49.81l41.5-28.09c-26.2 5.92-59.3 17.5-100.9 36.19l-67.9 70.79L265 79.25c-23.3 12.96-48 29.95-71.8 49.85l-15.8 64.3-3.4-47.6c-23.5 21.6-45.6 45.6-63.9 70.9-19.23 26.5-34.26 54.5-41.79 82.4l-28.12-18.8c2.52 23.7 10.31 44.3 23.09 63.2l-33.62-10.3c7.64 23.5 20.13 38.7 41.25 51-11.83 33.3-17.38 68.1-23.34 102.8l18.4 3.1C87.31 277.4 237.9 141.8 374 81.72l6.9 17.38c-121.7 54.5-216.3 146.5-265.8 279.1 18.1.1 35.8-2.1 52.2-6.3l4.9-60.9 13.1 55.5c10.9-4 20.9-8.8 29.8-14.4l-20.7-43.5 32.8 34.8c8-6.4 14.6-13.6 19.6-21.5 30.4-47.5 62.2-94.7 124.8-134.2l-45.7-16.2 70.1 2.1c11.4-5.8 23.4-12.9 32.5-19.6l-49.7-4 74.7-17.6c5.8-5.8 11.2-11.9 16.1-18 17.3-21.94 29-44.78 26.2-65.55-1.3-10.39-7.5-20.16-17.6-25.63-2.5-1.3-5.2-2.45-7.5-3.22z","cape":"M257.1 18.46c-17 19.58-32.7 35.31-55.1 42.98 41.5 68.46 139.9 119.76 241.2 62.36 18-14.1 26.7-31.45 34.9-47.34-98.9-5.45-164.8-19.81-221-58zM225 111.1c-18.9 38.3-41 72.2-65.1 100.2-40.8 47.5-87.03 78.7-132.67 85.3 6.47 19.8 10.43 59.2 25.84 72.6 45.63 18.5 132.83-9.1 164.63-38.7 16.1-16.4 24-36.6 34.2-60.9-2 35.2-13.3 56.6-27.7 72.4-18.5 18.2-36.6 30.8-59 37.8 11.9 22.3 16.8 49.7 27.7 67.8 4.4 6.7 8 9.5 14.6 9.4 42-10.9 74.4-45.9 110.9-60.5 55.3-29.3 65.3-74 67-85.5-1.1 28.7-12.7 67.5-31.7 83.6 33.8 12.4 47.5 67.3 52.3 90.2 15.2-14 33.2-35.4 48.1-60.1C473 393.5 487 357.2 487 324.2c-.3-38.8-17-76.4-26.5-118.2-5-21.7-7.7-44.7-4.6-69.3-131.7 55.7-190.9 9.4-230.9-25.6z","lotus":"M254.963 40.213c-37.634 31.356-62.038 67.976-77.916 109.394 8.544 12.5 16.607 25.44 24.228 38.594 15.642-5.553 32.468-8.587 49.995-8.587 17.886 0 35.046 3.156 50.96 8.93 9.07-14.52 18.652-28.856 28.89-42.66-15.736-38.504-39.406-74.025-76.157-105.67zM434.593 72.5c-46.74 28.5-83.334 74.49-114.616 123.826 21.934 11.372 40.696 28.023 54.636 48.244 23.212-22.514 48.206-44.643 75.58-66.82-.882-31.955-5.798-67.033-15.6-105.25zm-353.03 1.094c-9.435 37.96-14.433 72.695-15.74 104.27 23.62 20.078 45.453 40.406 65.78 61.603 13.77-18.29 31.614-33.345 52.194-43.774-28.336-48.245-62.472-92.77-102.234-122.1zm-54.59 96.7C9.708 278.34 31.295 358.165 72.27 411.517c22.427 29.2 50.77 50.62 82.128 64.363-20.892-35.934-25.973-76.777-16.613-116.112 4.668-19.617 12.848-38.864 24.274-57.09-38.14-48.11-82.083-90.01-135.087-132.383zm462.588.464c-59.87 45.918-108.408 90.682-151.36 138.615 9.625 17.744 16.24 36.16 19.722 54.732 7.08 37.78 1.012 76.134-18.31 109.926 32.2-14.254 62.005-35.988 86.51-65.214 44.98-53.64 72.394-132.675 63.44-238.058zM251.27 198.3c-44.09 0-83.025 21.667-106.764 54.954 9.898 10.856 19.428 21.973 28.64 33.42 18.55-24.415 43.224-46.48 73.372-64.422l5.072-3.02 4.906 3.286c30.383 20.345 54.374 44.323 71.65 70.185 10.638-11.774 21.61-23.376 33.012-34.85-23.354-35.875-63.803-59.552-109.888-59.552zm-.268 43.182c-51.58 32.272-84.19 77.032-95.035 122.612-10.94 45.97-.302 92.658 35.986 130.607h108.904c34.806-36.38 47.222-81.652 38.696-127.15-8.466-45.177-37.988-90.634-88.55-126.068z","chest-armor":"M156.7 25.83L89 39.38c-.1 58.57-1.74 119.32-43.49 167.22C104.4 246.5 189 260.7 247 248.8v-99L108.3 88.22l7.4-16.44L256 134.2l140.3-62.42 7.4 16.44L265 149.8v99c58 11.9 142.6-2.3 201.5-42.2-41.8-47.9-43.4-108.65-43.5-167.22l-67.7-13.55c-12.9 13.88-20.6 28.15-32.9 40.53C308.9 79.78 289.5 89 256 89c-33.5 0-52.9-9.22-66.4-22.64-12.3-12.38-20-26.65-32.9-40.53zM53.88 232.9C75.96 281 96.07 336.6 102.7 392.8l65 22.8c4.2-52.7 28.2-104 63.7-146.1-55.1 6.3-122.7-5.8-177.52-36.6zm404.22 0c-54.8 30.8-122.4 42.9-177.5 36.6 35.5 42.1 59.5 93.4 63.7 146.1l65.2-22.9c6.6-56.8 26.6-111.8 48.6-159.8zM256 269c-40.5 43.1-67.7 97.9-70.7 152.7l61.7 21.6V336h18v107.3l61.7-21.6c-3.1-54.8-30.2-109.6-70.7-152.7zm151.7 143.4L297 451.1v18.8l110.2-44.1c.1-4.5.3-8.9.5-13.4zm-303.3.1c.3 4.5.4 8.9.5 13.4l110.1 44v-18.7l-110.6-38.7zM279 457.4l-23 8.1-23-8v19.6l23 9.2 23-9.2v-19.7z","diamond-ring":"M191.02 25.346l-22.9 34.35h30.714l22.9-34.35H191.02zm52.347 0l-22.898 34.35h71.06l-22.897-34.35h-25.266zm46.9 0l22.9 34.35h30.714l-22.9-34.35h-30.714zm-117.234 52.35l50.115 50.115-25.058-50.115h-25.057zm45.182 0L256 153.265l37.785-75.57h-75.57zm95.695 0l-25.058 50.115 50.115-50.115H313.91zm-134.435 31.898C109.163 139.5 59.693 209.29 59.693 290.348c0 108.185 88.122 196.306 196.307 196.306 108.185 0 196.307-88.12 196.307-196.306 0-81.057-49.47-150.848-119.782-180.754l-30.517 30.517c64.397 19.592 111.037 79.292 111.037 150.238 0 86.966-70.08 157.045-157.045 157.045-86.966 0-157.045-70.08-157.045-157.045 0-70.946 46.64-130.646 111.037-150.237l-30.517-30.516z","wolf-head":"M179.3 38.94C154.7 77.7 142.7 139.7 168.4 185.9l-16.3 9.2c-6.7-11.9-11.2-24.4-13.9-37.2-34.5-6.3-69.42-7.5-104.98-2.1 34.07 10.1 52.77 23.7 76.68 46.7-26.82 9.7-60.25 30.2-92.93 70.2 35.47-8.8 64.83-11.5 89.43-6.3-36.94 22.5-64.06 56.1-88.34 114.1 35.9-17.2 64.89-18.8 102.94-18.8-23.07 32.7-35.27 77.2-36.31 112.8 24.51-26 57.61-60.2 87.21-79 3 29.9 15 58.3 35.9 85.3-.2-43.9 10.3-88.3 31.6-133.4-18.8 9-32.4 18.1-49.9 29.3 6.2-27.9 12.4-55.8 18.7-83.7-23.3 2.4-39 10-60.5 18.5 16.3-33.1 32.7-66.1 49.1-99.2l16.8 8.3-28.4 57.4c18.4-4.4 28.7-4.1 45.7-1.3-4.5 20.4-9 40.7-13.6 61 65.3-36.2 148.3-45.9 226.7-50 7.6-12.9 13.8-24.2 18.8-34.8l-6.3-24.4-24.4 30.8-7.8-27.5-22.5 29.2-7.5-26.1-23.9 31.5-7.7-28.2-23.8 31.4 1.2-41.1 22.6-42.7 7.6 28.3 23.9-31.5 7.6 28.2 23.5-30 6.5 26.9 24.5-30.8 7.8 27.5 24.6-32c2.3-10.8 4.6-22.4 7.4-35.7-55.5-3.7-106.3 4.8-154 9.8-38-20.8-80.8-26.8-121.9-18.5-13.6-29.69-27.2-59.38-40.9-89.06zM325.5 158.3c-4.5 14.2-13 18.3-24.7 20.6-16.1-4.4-28.3-15.5-34.4-30.2 20.4-3.8 42.4 3.4 59.1 9.6z",
"animal-skull":"M187.406 22.22l-41.562 41.843 62.875 29.843-8 16.875-68.845-32.655L59.97 150.53l33.31 96.97 56.876-7.156 10.53-42.47 18.126 4.47-45.843 185.25 55.31-49.656 10-9 4.94 12.5 14.81 37.53 31.25-41.624 8.126-10.844 7.25 11.47 30.406 48.217 22.657-46.75 5.092-10.5 9.125 7.25 62.532 49.782-62.814-182.22 17.656-6.094 12.782 37.063 60.562-.94 26.47-101.874-72.72-62.344-70.125 38.844-9.06-16.375 64.03-35.468-29.75-25.53-144.094-8.813zm190.688 85.5l13.28 67.218-107.28-16.25 94-50.97zm-246.188.936L229.97 160l-116.25 13.47 18.186-64.814zm123.188 122.5l55.844 64.75-36.25 12.875-17.407-42.655-15.374 43.344-35.344-13.564 48.532-64.75zm74.344 126.938L304.53 409.47l-7.342 15.155-8.97-14.25-32.124-50.97-33.156 44.19-10.063 13.342-6.125-15.53-15.97-40.594-30.436 27.312 25.53 66.406 61.407 35.22 98.814-39.563 16.937-65.343-33.592-26.75z",
"anvil":"M128.688 115.594v147.75h285v-147.75h-285zm-111.844 20.47c17.374 47.14 54.372 80.413 94.906 93.81v-93.81H16.844zm414.375 12.31v88.657c21.457-9.083 42.92-25.257 64.374-47.374-21.52-22.562-42.633-35.173-64.375-41.28zm-226.25 132.47c-12.15 38.536-33.897 71.5-60.595 100.47l257.844-.002c-28.705-29.016-49.952-62.054-61.5-100.468H204.97zM101.843 400v43.78h337.562V400H101.844z",
"bull":"M68.596 28.182c-86.767 50.67-51.027 136.884 123.35 136.884l2.835-70.433c-71.07 14-169.105 15.57-126.184-66.45zm378.455 0c42.92 82.022-55.114 80.45-126.185 66.45l2.836 70.434c174.378 0 210.117-86.213 123.35-136.884zM174.206 220.768c-3.798.104-7.758.785-11.816 2.087-1.887 29.822 11.63 50.308 48.516 39.88-.462-26.26-16.194-42.53-36.7-41.967zm167.213 0c-20.507-.563-36.24 15.707-36.7 41.966 36.886 10.43 50.404-10.057 48.518-39.88-4.058-1.3-8.02-1.982-11.818-2.086zm-53.123 162.7l-10.793 15.266c15.535 10.978 19.19 32.196 8.21 47.73C274.736 462 253.533 465.64 238 454.663c-15.535-10.978-19.19-32.193-8.21-47.728 2.03-2.875 4.483-5.42 7.288-7.543l-11.263-14.894c-4.34 3.283-8.153 7.203-11.292 11.645-16.805 23.784-11.098 56.982 12.685 73.788 23.784 16.806 56.956 11.098 73.762-12.686 16.806-23.783 11.11-56.967-12.672-73.773z",
"crowned-skull":"M92.406 13.02l-.164 156.353c3.064.507 6.208 1.38 9.39 2.627 36.496 14.306 74.214 22.435 111.864 25.473l43.402-60.416 42.317 58.906c36.808-4.127 72.566-12.502 105.967-24.09 3.754-1.302 7.368-2.18 10.818-2.6l1.523-156.252-75.82 95.552-34.084-95.55-53.724 103.74-53.722-103.74-35.442 95.55-72.32-95.55h-.006zm164.492 156.07l-28.636 39.86 28.634 39.86 28.637-39.86-28.635-39.86zM86.762 187.55c-2.173-.08-3.84.274-5.012.762-2.345.977-3.173 2.19-3.496 4.196-.645 4.01 2.825 14.35 23.03 21.36 41.7 14.468 84.262 23.748 126.778 26.833l-17.75-24.704c-38.773-3.285-77.69-11.775-115.5-26.596-3.197-1.253-5.877-1.77-8.05-1.85zm333.275.19c-2.156.052-5.048.512-8.728 1.79-33.582 11.65-69.487 20.215-106.523 24.646l-19.264 26.818c40.427-2.602 80.433-11.287 119.22-26.96 15.913-6.43 21.46-17.81 21.36-22.362-.052-2.276-.278-2.566-1.753-3.274-.738-.353-2.157-.71-4.313-.658zm-18.117 47.438c-42.5 15.87-86.26 23.856-130.262 25.117l-14.76 20.547-14.878-20.71c-44.985-1.745-89.98-10.23-133.905-24.306-12.78 28.51-18.94 61.14-19.603 93.44 37.52 17.497 62.135 39.817 75.556 64.63C177 417.8 179.282 443.62 174.184 467.98c7.72 5.007 16.126 9.144 24.98 12.432l5.557-47.89 18.563 2.154-5.935 51.156c9.57 2.21 19.443 3.53 29.377 3.982v-54.67h18.69v54.49c9.903-.638 19.705-2.128 29.155-4.484l-5.857-50.474 18.564-2.155 5.436 46.852c8.747-3.422 17.004-7.643 24.506-12.69-5.758-24.413-3.77-49.666 9.01-72.988 13.28-24.234 37.718-46 74.803-64.29-.62-33.526-6.687-66.122-19.113-94.23zm-266.733 47.006c34.602.23 68.407 12.236 101.358 36.867-46.604 33.147-129.794 34.372-108.29-36.755 2.315-.09 4.626-.127 6.933-.11zm242.825 0c2.307-.016 4.617.022 6.93.11 21.506 71.128-61.684 69.903-108.288 36.757 32.95-24.63 66.756-36.637 101.358-36.866zM255.164 332.14c11.77 21.725 19.193 43.452 25.367 65.178h-50.737c4.57-21.726 13.77-43.45 25.37-65.18z",
"crystal-cluster":"M263.563 19.063l-53.875 59.562v90.063l-34.75-60.188-35.563-17.594-9.344 43.53 48.376 83.783-19.97-5.345-28.75 10.5 19.658 23.5 30.28 8.125-59.155 15.844-23.407 27.97 34.25 12.498 66.875-17.937-27.875 48.28 5.562 62.72 33.813-15.72v33.126l46.812 66.626 46.78-66.625v-72.81l21.626 68.092 35.875 27.344 13.564-43.03-32.688-102.97 42.875 11.5 26.876-13.78-17.78-20.22-64.595-17.312-.092-.25 82.25-22.03 21.125-24.064-31.97-16.406-73.656 19.75 39-67.594-3.562-55.25-58.844 18.97V78.624l-39.717-59.563zm-5.72 109.562l22.438 115.03 39.876 12.032-39.875 12.032-22.436 115.03-22.375-114.53-41.595-12.533 41.594-12.53 22.374-114.532z",
"frostfire":"M131.5 23.906c-70.56 2.47-100.474 70.008-101.063 104.53-2.2 129.255 153.66 66.31 156.532 129.064 3.123 68.31-100.445 78.95-105.126-5.25-27.54 110.96 59.15 168.72 133.53 149.406l-.78-.47v-54.936h56.062c-.74-3.815-1.125-7.757-1.125-11.78 0-2.337.122-4.637.376-6.908h-55.312v-63.53l49.906-28.813 29.063 50.343c4.896-3.81 10.38-6.91 16.28-9.125l-29.156-50.563 52.688-30.406L387 226.437l-29.844 51.656c5.724 2.623 10.99 6.094 15.625 10.25l30.376-52.594 48.97 28.28v63.533h-59.032c.254 2.27.375 4.57.375 6.906 0 4.023-.386 7.965-1.126 11.78h59.78v54.938l-52.687 30.406-28.53-49.375c-4.782 3.953-10.182 7.2-16 9.592l28.374 49.125-49.905 28.813-49-28.28 27.78-48.158c-6.003-1.986-11.612-4.88-16.655-8.5l-27.313 47.313-27.75-16.03c-14.41 23.334-32.845 35.984-51.718 39.967 84.677 48.568 197.274 52.484 259.874-12.25 64.14-66.327 61.303-174.725 20.47-254.062-28.28 56.73-123.93 13.764-92.283-47.313 7.413-14.303 10.865-27.54 10.658-39.437l27.156-7.28-7.813 29.155 18.033 4.813 7.812-29.094 21.313 21.312 13.218-13.22-21.312-21.31 29.125-7.814-4.845-18.062L441 69.313l7.813-29.126-18.063-4.843-7.813 29.125-21.312-21.314-13.22 13.22 21.314 21.312-25.908 6.968c-11.268-28.337-48.504-45.664-105.156-46.75 84.123 12.04 52.984 118.1 8.188 133.156-39.562 13.3-59.797-6.677-52-36.78 10.018-38.682-12.282-60.445-37.47-63.876l-18.53-3.344 13.906-16.437-14.28-12.063-13.876 16.376-7.22-20.188-17.593 6.28L147 61.28l-21.125-3.81-3.344 18.374 21.126 3.844-13.906 16.406L144 108.188l13.875-16.407 7.22 20.22 17.624-6.28-7.25-20.282 18.468 3.343c29.282 50.18-56.84 94.55-94.563 39.657-26.562-38.65-23.513-83.452 32.125-104.53zM323 292.03c-8.926 1.76-16.83 6.225-22.844 12.533L323 317.75v-25.72zm18.688.345v25.375l21.75-12.563c-5.71-6.233-13.224-10.775-21.75-12.812zM290.5 320.563c-1.465 4.36-2.28 9.033-2.28 13.906 0 4.546.684 8.92 1.967 13.03l23.5-13.563-23.187-13.375zm82.28.812l-21.717 12.563 22 12.687c1.115-3.856 1.718-7.927 1.718-12.156 0-4.573-.702-8.967-2-13.095zM323 350.125l-23.5 13.563c6.09 6.676 14.247 11.395 23.5 13.218v-26.78zm18.688 0v26.438c8.843-2.113 16.594-6.937 22.375-13.532l-22.375-12.905zM73.563 394.78l-18.032 4.845 7.657 28.594-28.624-7.658-4.844 18.063 28.624 7.688-20.938 20.937 13.22 13.22 20.937-20.94 7.656 28.595 18.06-4.844-7.686-28.624 28.656 7.688 4.813-18.063-28.626-7.655 20.97-20.97-13.22-13.186-20.937 20.936-7.688-28.625z",
"masked-spider":"M255.9 18.98c-23.8 0-48.4 22.04-66.8 53.04-18.3 30.98-29.6 69.88-29.6 96.08 0 32 16 60.4 40.7 77.6 14.4-17.3 34-28.4 55.7-28.4 21.7 0 41.2 11.1 55.6 28.4 24.7-17.2 40.8-45.6 40.8-77.6 0-26.2-11.4-65.1-29.7-96.08-18.3-31-42.9-53.04-66.7-53.04zm237.6 14.14L419.8 207.1 324 264.4c2.8 5.4 5.3 11.2 7.4 17.3L434.6 220l58.9-139zm-475.24 0V81l58.92 139 103.22 61.5c2.1-6.1 4.6-11.9 7.5-17.3L92 207.1c-24.59-58-49.15-116.01-73.74-173.97zM255.9 236c-16.9 0-32.6 9.3-44.6 25.9-12 16.5-19.8 40-19.8 66.2 0 15.4 2.7 29.8 7.3 42.4 3.1-5.4 9-9.1 15.8-9.1 10.1 0 18.2 8.1 18.2 18.1 0 10-8.1 18.1-18.2 18.1-.3 0-.6-.1-.9-.1 11.7 14.6 26.4 22.7 42.2 22.7 15.7 0 30.5-8.1 42.1-22.7-.3 0-.6.1-.9.1-10 0-18.2-8.1-18.2-18.1 0-10 8.2-18.1 18.2-18.1 6.8 0 12.7 3.7 15.8 9.1 4.7-12.6 7.4-27 7.4-42.4 0-26.2-7.8-49.7-19.8-66.2-12.1-16.6-27.7-25.9-44.6-25.9zm-237.65 1.6v23.9l64.5 51.2 90.05 12.5c.1-6.4.7-12.6 1.5-18.7l-83.93-11.6-72.11-57.3zm475.25 0l-72.1 57.3-84 11.7c.9 6.1 1.4 12.3 1.5 18.7l90.1-12.6 64.5-51.2zm-263.6 81.1c10 0 18.2 8.1 18.2 18.1 0 10-8.2 18.1-18.2 18.1-10.1 0-18.2-8.1-18.2-18.1 0-10 8.1-18.1 18.2-18.1zm52 0c10 0 18.2 8.1 18.2 18.1 0 10-8.2 18.1-18.2 18.1-10.1 0-18.2-8.1-18.2-18.1 0-10 8.1-18.1 18.2-18.1zm55.3 32.3c-1 6.3-2.4 12.3-4.1 18.2l88 19.2 72.4 58.3v-24l-64.2-51.6zm-162.6.1l-92.18 20-64.16 51.6v24l72.44-58.3 88-19.1c-1.8-5.9-3.2-12-4.1-18.2zm149.9 39.7c-3.2 5.9-6.4 11.2-9.9 15.9l67.8 36 27.5 51h21.3l-35-64.9zm-137.2.1l-71.7 37.9-35.01 64.9h21.21l27.5-51 68-35.9c-3.6-5.1-7.4-10.8-10-15.9zm20.3 27.5c-5.4 8.7-8.6 18.9-8.6 29.8 0 15 5.9 28.6 15.4 38.7v-2.5c0-20.9 8.1-39.2 20.2-49.2-9.9-3.5-19.1-9.3-27-16.8zm96.6 0c-8 7.5-17.1 13.3-27 16.8 12.1 10 20.1 28.3 20.1 49.2v2.5c9.6-10.1 15.4-23.7 15.4-38.7 0-10.9-3.1-21.1-8.5-29.8z",
"reaper-scythe":"M171.125 20.28c-3.678.004-7.287.027-10.844.095l-5.718.125-2.5 5.125c-6.484 13.307-23.588 23.72-45.937 31.625-8.73 3.088-18.122 5.803-27.72 8.313l9.657 16.812c8.253-2.24 16.435-4.714 24.313-7.5 22.043-7.795 42.253-18.258 53.375-35.813 54.302-.54 123.166 6.728 181.688 29.126 54.774 20.963 99.65 54.383 117.812 106.624-2.063-.668-4.205-1.333-6.313-2l-63.28-52.593-25.876 30-43.124-46.47-23.156 34.313-45.28-45.907-27.908 38.125-46-45.81-23.78 45.124-38.782-27.72-7.406 26.282 23.594 41.094c13.6-7.09 32.617-14.47 49.875-17.72 12.606-2.37 24.367-2.552 32.093-.31 7.727 2.24 11.237 5.162 12.656 13l1.813 9.968 9.78-2.594c74.608-19.777 168.01 4.457 231.97 26.437l15.78 5.44-3.624-16.314C472.78 117.786 417.833 75.1 354.126 50.72c-59.725-22.86-127.835-30.473-183-30.44zM40.72 50.313c-12.622.486-23.765 10.62-23.376 28.626 94.07 133.71 175.316 272.647 239.47 417.562h41.436L52.406 53.22c-2.063-.898-4.34-1.96-6.437-2.345-1.836-.336-3.45-.637-5.25-.563zM382.75 255.97c-8.857.08-17.908 1.26-26.97 3.686-55.227 14.784-88.043 69.08-74.342 120.156 3.257 12.147 14.716 25.216 29.468 36.344 10.09 7.61 21.485 14.305 32.063 19.72-2.054-13.744-5.87-27.03-13.064-39.938l16.313-9.094c18.71 33.585 17.717 68.118 18.03 100.906 9.32 1.53 18.46 3.04 27.47 4.188l1.842-34 18.657 1-1.876 34.78c11.114.645 22.016.378 32.75-1.406l-1.656-35.375 18.687-.843 1.438 31.47c6.713-2.395 13.364-5.54 19.968-9.627.64-5.552 2.86-25.628 4.033-53.968.565-13.672.764-28.563.312-43.095-15.635 4.024-31.625-5.263-35.813-20.875-4.212-15.705 5.12-31.853 20.844-36.063 2.457-.657 4.944-.975 7.375-1h.064C465.917 283.512 428.73 257.113 386.53 256c-1.256-.033-2.515-.043-3.78-.03zm4.72 70.936c15.152-.15 29.052 9.89 33.155 25.188 4.863 18.13-5.88 36.766-24.03 41.625-18.153 4.858-36.826-5.903-41.69-24.033-4.86-18.13 5.912-36.766 24.064-41.625 2.835-.76 5.693-1.128 8.5-1.156zm51.936 46.188L465 426.72l-38.563 6.06 12.97-59.686z",
"ringing-bell":"M254.125 26.188c-17.377-.003-31.66 14.28-31.656 31.656 0 7.617 2.733 14.64 7.28 20.125-10.79 3.876-19.043 10.963-26.906 22.06-13.057 18.43-23.687 49.03-35.406 92.782-10.257 38.29-24.345 57.012-34.657 70.563-10.31 13.55-16.252 20.325-16.25 42.688.002 3.5 1.975 7.314 8.44 12.03 6.463 4.717 16.877 9.383 29.905 13.188 26.055 7.612 62.442 11.962 100.25 11.97 19.384.004 38.368-1.15 55.78-3.28v.124c12.13-1.043 33.332-3.898 51.345-10.28 5.795-2.055 11.28-4.422 16.125-7.533 2.612-1.376 4.947-2.747 6.875-4.155 6.458-4.714 8.438-8.523 8.438-12.03-.004-22.363-5.935-29.135-16.25-42.69-10.316-13.553-24.42-32.27-34.688-70.56-11.732-43.757-22.343-74.35-35.406-92.782-8.225-11.607-16.895-18.836-28.438-22.594 4.31-5.41 6.908-12.24 6.906-19.626-.002-17.377-14.31-31.654-31.687-31.657zm0 18.687c7.278 0 13 5.694 13 12.97 0 7.272-5.722 12.97-13 12.968-7.278-.002-12.968-5.696-12.97-12.97 0-7.273 5.693-12.97 12.97-12.968zm9.22 43.22c34.616 10.188 49.56 64.686 58.124 101.56 14.99 64.56 45.652 82.98 53.03 111.25-.327.633-1.002 1.286-2.094 2.408-2.665 2.74-8.816 6.216-16.406 8.906-7.366 2.61-16 4.614-24.188 6.124-1.73-38.024-33.765-53.55-33.25-107.47.603-63.043-17.19-103.352-39.5-121.78 1.468-.233 2.886-.57 4.282-1zm-206.876 91.28C23.546 223.947 11.19 289.253 28.874 355.25c18.208 67.957 63.562 118.994 116.313 140.03-38.592-30.418-72.26-83.223-89.75-148.5-16.674-62.228-14.924-122.366 1.03-167.405zm399.436 0c15.955 45.04 17.705 105.177 1.03 167.406-17.49 65.277-51.157 118.082-89.748 148.5 52.75-21.036 98.135-72.073 116.343-140.03 17.686-65.997 5.298-131.303-27.624-175.875zM105.687 210.28c-29.71 34.43-42.433 83.74-29.343 132.595 13.478 50.306 50.845 87.082 95.5 101.156-32.19-21.55-59.46-60.02-72.406-108.342-12.344-46.066-8.896-91.175 6.25-125.407zm301.032 0c15.144 34.233 18.56 79.342 6.217 125.407-12.947 48.322-40.185 86.793-72.375 108.344 44.655-14.073 81.99-50.85 95.47-101.155 13.09-48.856.396-98.166-29.313-132.594zM146.53 348.25c1.218 12.736 11.944 22.686 25 22.688 9.422 0 17.642-5.173 21.94-12.844-15.986-2.11-30.823-5.08-43.814-8.875-1.06-.31-2.09-.65-3.125-.97z",
"swamp":"M199.188 19.97a9.5 9.5 0 0 0-8.407 4.843c-3.687 6.318-7.287 12.708-10.843 19.156-6.34-1.118-12.595-.258-16.406 3.53-24.12 23.98-59.702 101.133-45.31 111.688 1.968 1.444 4.086 2.64 6.31 3.656-16.64 42.836-30.184 86.292-40.124 128.562-1.928-65.01-14.337-127.164-62.22-162.937 44.087 58.265 48.88 155.865 41.877 236.405-11.69.81-23.34 1.66-34.97 2.53l1.407 18.94c10.527-.79 21.09-1.545 31.656-2.283-5.404 47.895-14.473 87.508-20.718 105.47l28.28-7.782 19.844 3.906c3.195-33.745 7.683-68.574 16.47-104.437 104.756-6.35 212.06-8.943 325.124-.814 9.21 20.087 7.668 38.25 2.563 64.156-.69-30.596-32.682-59.164-127.25-57.718-37.285.583-99.973 24.92-93.345 61.594 10.04 55.48 93.935 63.74 164.875 37.75l-32.78-43.72 76.467 37.75c7.045-10.18 11.56-21.598 12-32.843 14.556 1.83 29.126 3.61 43.625 5.875 20.6-36.8 25.25-154.36-88-314.47 39.61 88.105 71.88 190.382 63.157 224.22-2.253-.186-4.504-.385-6.75-.563-28.424-38.034-94.285-80.812-127.814-97.562C370.742 309.23 401.776 337.56 419 360.53c-38.743-2.512-76.81-3.813-114.313-4.155-66.03-.6-130.31 1.732-193.5 5.47 14.246-49.464 37.544-100.834 77.75-153.97-51.342 38.358-77.508 85.502-95.406 134.72 9.764-55.987 26.784-116.065 49.69-174.908 1.743.234 3.47.45 5.186.625 23.065 2.38 49.024-68.143 52.688-105.343.375-3.812-1.312-7.414-4.188-10.44 3.37-6.11 6.79-12.172 10.28-18.155a9.5 9.5 0 0 0-8-14.406z",
"wave-crest":"M298.844 21.47c-19.177.074-37.7 9.793-43.156 29.06-21.613-18.783-57.038-5.957-57.97 13.907-.397.11-.79.234-1.187.344-12.147-4.116-20.077-.304-24.186 7.44-18.52-14.45-44.42-1.614-51.188 19.218-14.786-17.19-42.58 4.042-30.406 25.124.188.327.397.63.594.938-4.788 3.64-9.477 7.395-14.063 11.28-7.26-3.534-15.395-5.344-23.56-5.155-13.145.303-26.367 5.78-36.19 17.625v118.063c6.726 4.154 16.51 6.48 24.94 5.375-7.202 19.076-12.8 38.67-16.75 58.437-.277.918-.546 1.85-.782 2.813-.782 3.182-1.24 6.21-1.407 9.093-9.176 55.403-5.31 111.628 13.095 161.126H56.72c-15.91-39.335-21.726-84.3-18.095-129.875 20.554 13.602 55.617 7.05 63.563-25.31 7.245-29.515-15.273-47.982-38.126-47.876-4.062.02-8.143.638-12.062 1.875 5.06-17.025 11.418-33.773 19.063-49.94 5.86-12.39 12.446-24.437 19.75-36.03 13.37 8.93 38.33 6.824 41.25-21 1.343 4.814 9.112 7.514 15.656 7.438-10.532 23.45-18.023 48.2-22.564 73.343-8.506 47.1-6.837 95.784 4.625 140.564-22.214 3.28-24.636 38.295 1.22 38.844 4.18.087 7.748-.735 10.72-2.188 7.164 17.84 16.073 34.685 26.686 50.156h23.156c-45.083-57.982-62.535-143.55-48-224.03.185-1.024.4-2.042.594-3.063 12.583 16.662 30.995 16.28 44.313 7.156.098 7.433.444 14.858 1.06 22.25 6.366 76.193 39.422 149.527 91.626 197.686h29.156c-57.272-43.11-95.5-119.53-102.156-199.22-5.615-67.22 10.893-136.265 56.125-190.155-22.662 48.81-28.814 101.335-22.405 152.032-10.69 7.01-16.59 20.936-7.063 35.813 4.65 7.262 10.705 10.994 16.938 12.125 2.012 7.007 4.255 13.938 6.72 20.78 25.606 71.122 74.834 133.122 135.936 168.626h43.28c-69.03-26.022-128.378-90.037-158.405-166.47 12.857.64 25.67-14.788 16.658-29.686-3.872-6.39-9.452-9.026-14.97-9 3.396-7.17 3.52-15.913-2-24.53-4.954-7.738-11.826-11.5-18.874-12.25-5.378-44.973-.098-91.102 18.812-134.345l.906 1.75C273.37 181.75 290.925 240.357 322.625 289c10 15.346 21.402 29.735 33.906 42.938-1.243-.215-2.44-.324-3.592-.313-19.654.194-25.004 31.01-1.75 36.72 15.508 3.807 23.524-8.896 21.687-20.408 34.925 31.702 76.562 54.554 119.906 64.094v-19.217c-59.818-14.523-117.576-57.376-154.5-114.032-24.12-37.01-39.39-79.608-41.092-124 4.408-66.014 98.113-44.375 115.656-5.155-6.523-34.758-23.54-58.183-46.094-73.188 15.407-13.958-4.283-37.503-20.813-26.156-8.08-19.323-27.917-28.886-47.093-28.81zm-138.625 2c-2.13.103-4.395.752-6.72 2.03-16.766 9.213-4.997 35.847 12.75 26.094 15.18-8.345 7.774-27.85-5.125-28.125-.3-.008-.602-.016-.906 0zm264.155 22.874c-19.126-.404-22.245 28.57-2 29 20.526.43 21.4-28.59 2-29zM53.5 75.687C43.338 76.05 33.672 88.067 40.562 100c10.167 17.61 36.35 2.13 25.594-16.5-3.315-5.743-8.037-7.977-12.656-7.813zm69.906 42.282c.402.812.812 1.623 1.28 2.436 2.326 4.027 5.03 7.26 7.97 9.813-10.67 9.647-20.636 19.996-29.875 30.936-1.62-8.085-5.26-15.083-10.25-20.78 6.11-5.04 12.437-9.807 18.907-14.376 4.71-1.154 9.05-4.033 11.97-8.03zM181 123.062c2.093 2.72 4.457 5.205 7.063 7.374-4.182 5.037-8.18 10.204-11.97 15.5-2.8-4.34-6.46-8.03-10.593-10.812 6.088-2.494 11.522-6.697 15.5-12.063zm240 51.593c-25.802.693-29.64 40.193-1.594 40.78 28.89.61 30.117-40.2 2.813-40.78-.422-.01-.81-.01-1.22 0zm-244.188 4.625c3.198 9.806 12.542 14.786 22.125 13.69-2.288 8.29-4.19 16.68-5.718 25.124-6.353-6.258-13.926-9.102-21.5-9.25-3.403-.067-6.787.43-10.064 1.375 4.41-10.618 9.46-20.953 15.156-30.94zm280.47 42.22c-18.49-.39-21.542 27.59-1.97 28 19.844.417 20.725-27.608 1.97-28z"};
const STAT_ART = { str: 'crossed-swords', end: 'bordered-shield', int: 'brain', cha: 'drama-masks', wil: 'lotus', agi: 'feather' };
const TOTEM_ART = { wolf: 'wolf-head', owl: 'owl', bear: 'bear-face' };
const ART_ICON = { // DS2.0 x game-icons (CC BY 3.0): настоящие иконки реликвий вместо эмодзи
swordDiscipline: 'broadsword', shieldWill: 'bordered-shield', amuletFocus: 'emerald-necklace',
ringCharisma: 'power-ring', ringInsight: 'diamond-ring', bootsWanderer: 'boots',
crownArchon: 'crown', capeShadows: 'cape', chestVirtue: 'chest-armor'
};
const SLOT_ART = { head: 'visored-helm', amulet: 'emerald-necklace', chest: 'chest-armor', cape: 'cape', weapon: 'broadsword', shield: 'bordered-shield', ring1: 'power-ring', ring2: 'diamond-ring', boots: 'boots' };
function ndArtImg(id, cls) { return (typeof art === 'function' && art.img) ? art.img(id, cls) : ''; }
function artIconHtml(name, cls) { // инлайн-SVG силуэт: перекрашивается через currentColor
    var d = ICON_PATHS[name];
    if (!d) return '';
    return '<svg class="nd-art ' + (cls || '') + '" viewBox="0 0 512 512" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
}
const INVENTORY = {
backpack: [],
loadouts: [null,null],
equipped: { head: null, amulet: null, chest: null, cape: null, weapon: null, shield: null, ring1: null, ring2: null, boots: null },
maxSlots: 30,
};
let selectedItemId = null;
let currentFilter = 'all';
let uidCounter = 10;
function armOwned(id) {
    return INVENTORY.backpack.concat(Object.values(INVENTORY.equipped)).find(function(it) { return it && it.id === id; });
}
function armUid() {
    var uid;
    do { uid = 'i' + (uidCounter++); }
    while (INVENTORY.backpack.concat(Object.values(INVENTORY.equipped)).some(function(it) { return it && it.uid === uid; }));
    return uid;
}
function addArtifactToBackpack(artifact) {
if (armOwned(artifact.id)) { goldGain(5, 'loot'); return; }
if (INVENTORY.backpack.length >= INVENTORY.maxSlots) { showToast('🎒 Рюкзак полон', 'Освободи место', 'blood'); return; }
const newItem = Object.assign({}, artifact, { uid: armUid() });
INVENTORY.backpack.push(newItem);
if (armView.sample === artifact.id) armChoose(newItem);
else renderBackpack();
const bp = document.querySelector('.backpack');
if (bp) {
const r = bp.getBoundingClientRect();
const rc = getRankColorInfo(artifact.rank);
burstParticles(r.left + r.width / 2, r.top + r.height / 2, 50, { color: rc.color, speed: 8, decay: 0.015, size: 3, shape: 'star', gravity: 0.1, life: 1.2 });
}
showToast('🎁 Получен ' + artifact.rank + '-ранг!', artifact.name);
spiritSay('«' + artifact.name + '... Этот артефакт ждал тебя.»');
}
function dropRandomLoot(x, y, card) {
const pool = Object.values(ARTIFACTS).filter(a => !INVENTORY.backpack.some(b => b.id === a.id) && !Object.values(INVENTORY.equipped).some(e => e && e.id === a.id));
if (pool.length === 0) { goldGain(5, 'loot'); return; }
const weights = pool.map(a => a.rank === 'S' ? 1 : a.rank === 'A' ? 3 : a.rank === 'B' ? 6 : 10);
const total = weights.reduce((a, b) => a + b, 0);
var cid = (card && card.id != null) ? card.id : '0';
var day = (typeof getMSKDayKey === 'function') ? getMSKDayKey() : new Date().toISOString().slice(0, 10);
let r = ndMulberry32(ndHashStr(cid + '|' + day + '|' + (HERO.pityCounter || 0) + '|loot'))() * total;
let picked = pool[0];
for (let i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) { picked = pool[i]; break; } }
addArtifactToBackpack(picked);
const rc = getRankColorInfo(picked.rank);
burstParticles(x, y, 40, { color: rc.color, speed: 7, decay: 0.015, size: 3, shape: 'star', gravity: 0.1 });
}
function renderBackpack() {
const grid = document.getElementById('backpackGrid');
if (!grid) return;
grid.innerHTML = '';
let filtered = INVENTORY.backpack;
if (currentFilter !== 'all') filtered = INVENTORY.backpack.filter(i => i.category === currentFilter);
document.getElementById('bpCount').textContent = INVENTORY.backpack.length;
document.getElementById('bpMax').textContent = INVENTORY.maxSlots;
var bpHead = document.querySelector('.backpack-header');
if (bpHead && !document.getElementById('bpShards')) {
var sd = document.createElement('div');
sd.className = 'backpack-info';
sd.id = 'bpShards';
bpHead.appendChild(sd);
}
var shardEl = document.getElementById('bpShards');
if (shardEl) shardEl.textContent = '💰 ' + ndGoldNow();
filtered.forEach(item => {
const rc = getRankColorInfo(item.rank);
const cell = document.createElement('button');
cell.type = 'button';
cell.setAttribute('aria-label',item.name + ', ранг ' + item.rank);
cell.setAttribute('aria-pressed',String(selectedItemId === item.uid));
cell.className = 'bp-cell has-item rank-' + item.rank;
cell.style.setProperty('--item-color', rc.color);
cell.style.setProperty('--item-bg', rc.bg);
cell.style.setProperty('--item-glow', rc.glow);
if (selectedItemId === item.uid) cell.classList.add('selected');
cell.innerHTML = (armArt(item, 'bp-art-img') || artIconHtml(ART_ICON[item.id], 'bp-icon') || '<span class="bp-icon">' + item.icon + '</span>') + '<span class="bp-rank">' + item.rank + '</span>';
cell.addEventListener('click', function(e) {
    selectItem(item.uid);
    var stage = document.getElementById('armStage');
    var panel = document.querySelector('.content');
    if (stage && panel && stage.getBoundingClientRect().top < panel.getBoundingClientRect().top) {
        stage.scrollIntoView({block:'start',behavior:'instant'});
    }
    if (e.detail === 0) {
        var action = document.querySelector('#armSelection button');
        if (action) action.focus({preventScroll:true});
    }
});
cell.addEventListener('mouseenter', (e) => showTooltip(e, item));
cell.addEventListener('mousemove', (e) => moveTooltip(e));
cell.addEventListener('mouseleave', hideTooltip);
grid.appendChild(cell);
});
NDArmory.thumbs(grid);
var hint = document.getElementById('armHint');
if (hint) hint.textContent = filtered.length ? '' : INVENTORY.backpack.length ?
    'В этой категории пока пусто.' : 'Артефакты выпадают за выполненные карты. Надетые вещи можно снять через слоты.';
// 3.12: Кузница реликвий (перековка 2×B→A или 3×A→S за 30 💰 + 3 ⚒, 0 ОД; видна только при достаточном числе в рюкзаке)
var rfBox = document.getElementById('bpReforge');
var rfBtns = ['C', 'B', 'A'].map(function(rk) {
    var need = rk === 'A' ? 3 : 2;
    var cnt = INVENTORY.backpack.filter(function(i) { return i.rank === rk; }).length;
    var nxt = { C: 'B', B: 'A', A: 'S' }[rk];
    if (cnt < need || !Object.values(ARTIFACTS).some(function(a) { return a.rank === nxt && !armOwned(a.id); })) return '';
    return '<button type="button" class="c3-reforge-btn" data-action="reforge-relics" data-rank="' + rk + '">⚒ ' + need + '×' + rk + ' → ' + nxt + ' (30💰 3⚒)</button>';
}).filter(Boolean);
if (rfBtns.length && grid.parentNode) {
    if (!rfBox) { rfBox = document.createElement('div'); rfBox.id = 'bpReforge'; rfBox.className = 'c3-reforge-bar'; grid.parentNode.insertBefore(rfBox, grid.nextSibling); }
    rfBox.innerHTML = '<div class="c3-reforge-h">⚒ Кузница реликвий (0 ОД)</div><div class="c3-reforge-acts">' + rfBtns.join('') + '</div>';
} else if (rfBox) rfBox.remove();
}
function reforgeRelics(rank) { // 3.12: перековка реликвий одного ранга → 1 реликвия следующего ранга (2×C/B или 3×A, 0 ОД)
    var nextRank = { C: 'B', B: 'A', A: 'S' }[rank], need = rank === 'A' ? 3 : 2;
    if (!nextRank) return;
    var same = INVENTORY.backpack.filter(function(i) { return i.rank === rank; });
    if (same.length < need) return;
    var picked = Object.values(ARTIFACTS).find(function(a) { return a.rank === nextRank && !armOwned(a.id); });
    if (!picked) { showToast('Коллекция полна', 'Все предметы ранга ' + nextRank + ' уже собраны.'); return; }
    if (ndC3On() && window.NDC3 && NDC3.act && typeof NDC3.act.payReforge === 'function') {
        var pr = NDC3.act.payReforge();
        if (!pr || !pr.ok) {
            showToast('⚒ Не хватает ресурсов', pr && pr.reason === 'steel' ? 'Нужно 3 ⚒ стали Королевства' : 'Нужно 30 💰 золота Королевства', 'blood');
            sfxError(); haptic('warning'); return;
        }
    }
    var drop = same.slice(0,need);
    INVENTORY.backpack = INVENTORY.backpack.filter(function(it) { return !drop.includes(it); });
    var forged = Object.assign({}, picked, { uid: armUid() });
    INVENTORY.backpack.push(forged);
    sfxForge(); haptic('heavy');
    showToast('⚒ Перековано → ' + nextRank, forged.icon + ' ' + forged.name, 'save');
    armChoose(forged); updateTotalBonuses(); saveGameState();
}
const tooltipEl = document.getElementById('tooltip');
function showTooltip(e, item) {
const rc = getRankColorInfo(item.rank);
const kDesc = ndC3RelicDesc(item.id);
tooltipEl.innerHTML =
'<div class="tt-name" style="color:' + rc.color + '">' + item.icon + ' ' + item.name + '</div>' +
'<div class="tt-type">' + item.type + ' · ' + item.rank + '-ранг</div>' +
item.bonuses.map(b => '<div class="tt-bonus">+' + b.value + ' ' + b.label + '</div>').join('') +
(item.special ? '<div class="tt-bonus" style="color:#fbbf24">★ ' + item.special + '</div>' : '') +
(kDesc ? '<div class="tt-bonus kingdom">🗺 ' + esc(kDesc) + '</div>' : '');
tooltipEl.classList.add('show'); moveTooltip(e);
}
function moveTooltip(e) {
const x = e.clientX + 15, y = e.clientY + 15;
tooltipEl.style.left = Math.min(x, window.innerWidth - 240) + 'px';
tooltipEl.style.top = Math.min(y, window.innerHeight - 150) + 'px';
}
function hideTooltip() { tooltipEl.classList.remove('show'); }
function showTextTooltip(title, subtitle, lines, anchor) {
    if (!tooltipEl) return;
    var html = '<div class="tt-name" style="color:' + (anchor && anchor.color ? anchor.color : '#d4a574') + '">' + title + '</div>';
    if (subtitle) html += '<div class="tt-type">' + subtitle + '</div>';
    lines.forEach(function(line) { html += '<div class="tt-bonus">' + line + '</div>'; });
    tooltipEl.innerHTML = html;
    if (anchor && anchor.rect) {
        var x = anchor.rect.left + anchor.rect.width + 8;
        var y = anchor.rect.top;
        tooltipEl.style.left = Math.min(x, window.innerWidth - 280) + 'px';
        tooltipEl.style.top = Math.max(8, y) + 'px';
    }
    tooltipEl.classList.add('show');
}
function hideTextTooltip() { if (tooltipEl) tooltipEl.classList.remove('show'); }

// ===================== Performance Mode integration =====================
// __ndSetEcoMode is invoked by js/perf.js whenever the effective eco flag
// changes. We pause the dust + burst particle loops when eco is on so the
// CPU drops close to idle. The dust canvas / mist layer are also hidden via
// CSS :root.perf-eco rule, so even passive frames stop drawing.
window.__ndSetEcoMode = function(isEco) {
    try { var wasD = dustRunning; dustRunning = !isEco; if (!isEco && !wasD) animateDust(); } catch (e) { /* bot restored mid-init */ }
    try { var wasP = particlesRunning; particlesRunning = !isEco; if (!isEco && !wasP) animate(); } catch (e) { /* same */ }
    try { var dc = document.getElementById('dustCanvas'); if (dc) dc.style.visibility = isEco ? 'hidden' : ''; } catch (e) {} // QA2-L6: прямой вызов мимо perf.js — прячем канву вручную
};
// The fitting room is deliberately transient. Saves, combat and portraits
// always read INVENTORY.equipped, including when a locked item is on display.
const armView = { sample: '', ring: '', current: false, zoom: false };
function armChoice() {
    var eq = INVENTORY.equipped, bag = INVENTORY.backpack;
    var worn = Object.values(eq).find(function(it) { return it && it.uid === selectedItemId; });
    var sample = armView.sample && ARTIFACTS[armView.sample];
    var item = worn || bag.find(function(it) { return it.uid === selectedItemId; }) || sample;
    if (!item) return null;
    var slot = worn ? item.slot : NDArmory.target(eq, item, armView.ring);
    var required = getArtifactReqRank(item.rank);
    var count = required ? countCardsAtRankOrHigher(required) : 0;
    return { item: item, slot: slot, old: eq[slot], worn: !!worn, sample: item === sample,
        locked: !!required && count < 2, required: required, count: count };
}
function armChoose(item,hand) {
    selectedItemId = item && item.uid || null;
    armView.sample = item && !item.uid ? item.id : '';
    armView.ring = NDArmory.isRing(hand) ? hand : '';
    armView.current = false;
    armView.zoom = false;
    hideTooltip();
    renderSlots();
    renderBackpack();
}
function armOptions(slot) {
    return Object.values(ARTIFACTS).filter(function(a) { return a.slot === slot; })
        .sort(function(a,b) { return RANK_PROGRESSION.indexOf(a.rank) - RANK_PROGRESSION.indexOf(b.rank); });
}
function armCycle(slot) {
    var c = armChoice(), list = armOptions(slot);
    if (NDArmory.isRing(slot)) {
        var other = INVENTORY.equipped[slot === 'ring1' ? 'ring2' : 'ring1'];
        var rings = Object.values(ARTIFACTS).filter(function(it) { return NDArmory.isRing(it.slot) && (!other || other.id !== it.id); });
        if (!rings.length) return;
        var curR = c && c.slot === slot ? c.item : INVENTORY.equipped[slot];
        var ri = curR ? rings.findIndex(function(it) { return it.id === curR.id; }) : -1;
        var gem = rings[(ri + 1) % rings.length];
        armChoose(armOwned(gem.id) || gem, slot);
        return;
    }
    if (!list.length) return;
    var cur = c && c.slot === slot ? c.item : INVENTORY.equipped[slot];
    var i = cur ? list.findIndex(function(it) { return it.id === cur.id; }) : -1;
    var next = list[(i + 1) % list.length];
    armChoose(armOwned(next.id) || next);
}
function armArt(item, cls) {
    if (['swordGlacier','chestWyrm','chestRanger','axeMoon'].includes(item.id))
        return '<canvas class="arm-icon ' + cls + '" data-sprite="' + item.id + '" width="212" height="212" aria-hidden="true"></canvas>';
    return ndArtImg('relic-' + item.id, cls);
}
function armDeltas(c) {
    var diff = NDArmory.delta(c.old, c.item);
    return Object.keys(diff).filter(function(k) { return diff[k] && STATS[k]; }).map(function(k) {
        return '<span class="' + (diff[k] > 0 ? 'arm-gain' : 'arm-loss') + '">' +
            STATS[k].name + ' ' + (diff[k] > 0 ? '+' : '−') + Math.abs(diff[k]) + '</span>';
    }).join('');
}
function armKingdomDelta(c) {
    var M = window.NeuroDeckC3Model, D = window.NeuroDeckC3Data;
    if (c.worn || !M || !D || !ndC3On()) return '';
    function calc(eq) { return M.calcRelicBonuses(eq, HERO.bosses, HERO.totem && HERO.totem.id, STATS); }
    var now = calc(INVENTORY.equipped), next = calc(NDArmory.preview(INVENTORY.equipped,c.item,c.slot));
    var fields = { atk:'Сила армий', attr:'Снижение потерь', def:'Оборона', income:'Доход',
        hire:'Скидка на найм', build:'Скидка на стройку', shadow:'Ослабление теней', loot:'Добыча', tactic:'Тактики' };
    var lines = Object.keys(fields).filter(function(k) { return now[k] !== next[k]; }).map(function(k) {
        return '<span class="' + (next[k] > now[k] ? 'arm-gain' : 'arm-loss') + '">' + fields[k] + ' ' +
            Math.round(now[k]*100) + '% → ' + Math.round(next[k]*100) + '%</span>';
    });
    Object.keys(D.RELIC_SETS || {}).forEach(function(k) {
        var was = now.sets.includes(k), after = next.sets.includes(k);
        if (was !== after) lines.push('<span class="' + (after ? 'arm-gain' : 'arm-loss') + '">' +
            (after ? '+ ' : '− ') + esc(D.RELIC_SETS[k].name) + '</span>');
    });
    if (c.old && now.living[c.old.id]) lines.push('<span class="arm-loss">Уйдёт особый эффект «' + esc(c.old.name) + '»</span>');
    return '<div class="arm-result">Итог в Королевстве' + (lines.join('') || '<span>Процентные бонусы сохранятся</span>') + '</div>';
}
function armSaveSet(index) {
    if (index !== 0 && index !== 1) return;
    if (!Object.values(INVENTORY.equipped).some(Boolean)) return;
    var ids = NDArmory.snapshot(INVENTORY.equipped);
    function save() {
        INVENTORY.loadouts[index] = ids;
        saveGameState(); armRenderSets(); showToast('Комплект ' + (index + 1), 'Запомнил надетые вещи');
    }
    if (INVENTORY.loadouts[index]) dungeonConfirm('Обновить комплект?', 'Сохранить вещи, которые надеты сейчас?').then(function(ok) { if (ok) save(); });
    else save();
}
function armWearSet(index) {
    if (index !== 0 && index !== 1) return;
    var plan = NDArmory.plan(INVENTORY,INVENTORY.loadouts[index],ARTIFACTS,function(a) {
        var rr = getArtifactReqRank(a.rank);
        return !rr || countCardsAtRankOrHigher(rr) >= 2;
    });
    if (plan.error) { showToast('Комплект не надет',plan.error,'blood'); return; }
    INVENTORY.equipped = plan.equipped;
    INVENTORY.backpack = plan.backpack;
    armChoose(null); ndC3SyncRelics(true);
    updateTotalBonuses(); renderStats(); updateHeroAvatarSprites();
    saveGameState(); sfxEquip(); haptic('medium');
    showToast('Комплект ' + (index + 1), 'Снаряжение заменено');
}
function armRenderSets() {
    var box = document.getElementById('armSets');
    if (!box) return;
    var current = NDArmory.snapshot(INVENTORY.equipped), empty = !current.some(Boolean);
    box.innerHTML = [0,1].map(function(i) {
        var ids = INVENTORY.loadouts[i], same = ids && ids.join('|') === current.join('|');
        var label = ids && ids.map(function(id) { return ARTIFACTS[id]; }).filter(Boolean).map(function(a) { return a.name; });
        var desc = ids ? ids.filter(Boolean).length + '/9 · ' +
            (ids[4] && ARTIFACTS[ids[4]].name || ids[2] && ARTIFACTS[ids[2]].name || 'Без оружия') : 'Пусто';
        return '<div class="arm-set"><span title="' + (label ? esc(label.join(', ')) : '') + '"><b>Комплект ' + (i+1) +
            '</b> ' + desc + '</span>' +
            (ids ? '<button class="arm-control" data-action="arm-wear" data-index="' + i + '"' +
              (same ? ' disabled>Надет' : '>Надеть') + '</button>' : '') +
            '<button class="arm-control" data-action="arm-save" data-index="' + i + '"' +
            (empty || same ? ' disabled' : '') + '>' + (ids ? 'Обновить' : 'Запомнить') + '</button></div>';
    }).join('');
}
function armAction(c) {
    if (c.sample) return '<span class="arm-lock">Ещё не добыто</span>';
    var item = c.item;
    if (c.worn) return '<button class="item-btn danger" data-action="unequip-item" data-slot="' + c.slot + '">Снять</button>';
    if (c.locked) return '<span class="arm-lock">Карты ' + c.required + '+ · ' + c.count + ' из 2</span>';
    return '<button class="item-btn arm-equip" data-action="equip-item" data-uid="' + item.uid + '">' +
        (c.old ? 'Заменить' : 'Надеть') + '</button>';
}
function renderPaperdollFigure() {
    var canvas = document.getElementById('armModel');
    if (!canvas) return;
    var c = armChoice(), eq = INVENTORY.equipped;
    if (!c) armView.current = false;
    var trying = c && !c.worn && !armView.current;
    var display = trying ? NDArmory.preview(eq,c.item,c.slot) : eq;
    var focus = armView.zoom ? (c ? c.slot : 'chest') : '';
    var stage = document.getElementById('armStage');
    stage.dataset.path = heroFigureKind();
    stage.dataset.tier = heroTierKey();
    stage.classList.toggle('is-trying', !!trying);
    stage.classList.toggle('is-close', !!focus);
    var zoom = document.getElementById('armZoom');
    zoom.textContent = focus ? 'Во весь рост' : 'Приблизить';
    zoom.setAttribute('aria-pressed',String(!!focus));
    var total = Object.values(eq).filter(Boolean).length;
    document.getElementById('armIdentity').textContent = HERO.name + ' · ур. ' + HERO.level;
    document.getElementById('armStatus').textContent = trying ? 'Примерка' : 'Надето ' + total + ' / 9';
    canvas.setAttribute('aria-label',(trying ? 'Примерка. ' : 'Надето. ') +
        (Object.values(display).filter(Boolean).map(function(it) { return it.name; }).join(', ') || 'Без снаряжения'));
    NDArmory.figure(canvas,display,focus);
    ['weapon','chest'].forEach(function(slot, i) {
        var list = armOptions(slot);
        var idx = list.findIndex(function(it) { return display[slot] && it.id === display[slot].id; });
        document.getElementById(i ? 'armArmor' : 'armWeapon').textContent = (idx + 1) + ' / ' + list.length;
    });
    var detail = document.getElementById('armSelection');
    if (!c) {
        detail.innerHTML = '<div class="arm-help">Выбери вещь в рюкзаке или нажми на слот, чтобы примерить её.</div>';
        document.getElementById('itemPanelContent').innerHTML = '<div class="arm-intro"><strong>Примерочная</strong>' +
            'Посмотри, как сидят доспехи. Кнопки «Броня» и «Оружие» покажут и те вещи, которые ещё предстоит найти.</div>';
        return;
    }
    var ring = !c.worn && NDArmory.isRing(c.slot) ? '<button class="arm-control" data-action="arm-hand">Кольцо ' +
        (c.slot === 'ring1' ? '1 → 2' : '2 → 1') + '</button>' : '';
    var name = armView.current ? 'Сейчас · ' + (c.old ? c.old.name : 'Пустой слот') : c.item.name;
    detail.innerHTML = '<div class="arm-picked"><strong>' + esc(name) + '</strong>' +
        (c.worn ? '<span>На герое</span>' : armView.current ? '' : armDeltas(c)) + '</div>' +
        '<div class="arm-actions">' + (armView.current ? '' : armAction(c) + ring) +
        (c.worn ? '' : '<button class="arm-control" data-action="arm-compare" aria-pressed="' + armView.current +
            '">' + (armView.current ? 'Примерить' : 'Сравнить') + '</button>') +
        '<button class="arm-control" data-action="arm-cancel" aria-label="Закрыть примерку">✕</button></div>';
    renderItemPanel(c.item,c.worn ? 'equipped' : 'backpack',c);
}
function armPortrait(host, eq) {
    if (!host) return;
    var cv = host.querySelector('.arm-portrait');
    if (!cv) {
        cv = document.createElement('canvas');
        cv.className = 'arm-portrait';
        cv.setAttribute('aria-hidden','true');
        host.insertBefore(cv,host.firstChild);
    }
    NDArmory.figure(cv,eq,'portrait');
}
function selectItem(uid) {
    var item = INVENTORY.backpack.find(function(it) { return it.uid === uid; });
    if (item) armChoose(item);
}
function ndC3SyncRelics(render) { try { if (window.NDC3 && typeof NDC3.syncRelics === 'function') NDC3.syncRelics(!!render); } catch (e) {} }
function ndC3RelicDesc(id) {
    var d = window.NeuroDeckC3Data && NeuroDeckC3Data.RELIC_EFFECTS && NeuroDeckC3Data.RELIC_EFFECTS[id];
    return d ? d.label : '';
}
function ndC3BossTrophyDesc(num) {
    var d = window.NeuroDeckC3Data && NeuroDeckC3Data.BOSS_TROPHY_EFFECTS && NeuroDeckC3Data.BOSS_TROPHY_EFFECTS[num];
    return d ? d.label : '';
}
function renderItemPanel(item, source, choice) {
const rc = getRankColorInfo(item.rank);
const panel = document.getElementById('itemPanel');
panel.style.setProperty('--panel-glow', rc.glow.replace('0.5', '0.2').replace('0.7', '0.25'));
panel.style.setProperty('--item-color', rc.color);
panel.style.setProperty('--item-bg', rc.bg);
panel.style.setProperty('--item-glow', rc.glow);
const slotLabels = { head: 'Голова', amulet: 'Амулет', chest: 'Торс', cape: 'Плащ', weapon: 'Оружие', shield: 'Щит', ring1: 'Кольцо 1', ring2: 'Кольцо 2', boots: 'Обувь' };
const isEquipped = source === 'equipped';
var before = choice.old;
var rules = window.NeuroDeckC3Data && NeuroDeckC3Data.LIVING_RELIC_RULES;
var live = rules && rules[item.id];
var panelContent = document.getElementById('itemPanelContent');
panelContent.innerHTML =
'<div class="item-preview rank-' + item.rank + '" style="--item-color:' + rc.color + '; --item-bg:' + rc.bg + '; --item-glow:' + rc.glow + ';">' +
(armArt(item, 'item-art-img') || artIconHtml(ART_ICON[item.id]) || item.icon) +
'<div class="item-preview-rank" style="background:' + rc.color + '">' + item.rank + '</div>' +
'</div>' +
'<div class="item-name" style="color:' + rc.color + '">' + item.name + '</div>' +
'<div class="item-type">' + item.type + ' · Слот: ' + (slotLabels[choice.slot] || '—') + '</div>' +
'<div class="item-lore">' + item.lore + '</div>' +
(choice.sample ? '<div class="arm-note">Образец из коллекции. Найди предмет в награде за карту' + (item.rank === 'S' ? ' или перекуй три реликвии A' : '') + '.</div>' : '') +
(!isEquipped && before ? '<div class="arm-note">Заменит «' + esc(before.name) + '»</div>' : '') +
armKingdomDelta(choice) +
'<div class="item-bonuses">' +
'<div class="item-bonuses-title">Свойства</div>' +
item.bonuses.map(b => '<div class="item-bonus"><span class="item-bonus-name">' + b.label + '</span><span class="item-bonus-val">+' + b.value + '</span></div>').join('') +
(item.special ? '<div class="item-bonus special"><span class="item-bonus-name">★ Особое</span><span class="item-bonus-val">' + item.special + '</span></div>' : '') +
(ndC3On() && ndC3RelicDesc(item.id) ? '<div class="item-bonus kingdom"><span class="item-bonus-name">🗺 Королевство</span><span class="item-bonus-val">' + esc(ndC3RelicDesc(item.id)) + '</span></div>' : '') +
(ndC3On() && live ? '<div class="arm-living">' + esc(live.desc) + '</div>' : '') +
'</div>' +
(!isEquipped && choice.required ? '<div class="arm-note">Нужно 2 карты ' + choice.required + '+ · есть ' + choice.count + '</div>' : '') +
'<div class="item-actions">' + armAction(choice) +
(!isEquipped && !choice.sample ? '<button class="item-btn danger" data-action="discard-item" data-uid="' + item.uid + '">Выбросить</button>' : '') +
'</div>';
NDArmory.thumbs(panelContent);
}
function getArtifactReqRank(artifactRank) {
var tierMax = { 'C': null, 'B': 'BBB', 'A': 'AAA', 'S': 'SSS' };
return tierMax[artifactRank] || null;
}
function countCardsAtRankOrHigher(rank) {
var thresholdIdx = RANK_PROGRESSION.indexOf(rank);
if (thresholdIdx === -1) return 0;
return FORGED.filter(function(c) { return RANK_PROGRESSION.indexOf(c.rank) >= thresholdIdx; }).length;
}
function equipItem(uid) {
const item = INVENTORY.backpack.find(i => i.uid === uid);
if (!item) return;
var reqRank = getArtifactReqRank(item.rank);
if (reqRank) {
var count = countCardsAtRankOrHigher(reqRank);
if (count < 2) {
showToast('⚠ Недостаточно карточек', 'Нужно 2 карточки ранга ' + reqRank + '+ для «' + item.name + '» (сейчас: ' + count + ')', 'blood');
sfxError(); haptic('warning');
return;
}
}
const targetSlot = NDArmory.target(INVENTORY.equipped,item,selectedItemId === uid ? armView.ring : '');
const current = INVENTORY.equipped[targetSlot];
const index = INVENTORY.backpack.indexOf(item);
if (current) INVENTORY.backpack[index] = Object.assign({}, current, { slot: ARTIFACTS[current.id].slot });
else INVENTORY.backpack.splice(index,1);
INVENTORY.equipped[targetSlot] = Object.assign({}, item, { slot: targetSlot });
armChoose(INVENTORY.equipped[targetSlot]);
const slotEl = document.querySelector('.slot[data-slot="' + targetSlot + '"]');
if (slotEl) {
const r = slotEl.getBoundingClientRect();
const rc = getRankColorInfo(item.rank);
burstParticles(r.left + r.width / 2, r.top + r.height / 2, 40, { color: rc.color, speed: 6, decay: 0.02, size: 3, shape: 'star', gravity: 0.08 });
let flash = slotEl.querySelector('.equip-flash');
if (!flash) { flash = document.createElement('div'); flash.className = 'equip-flash'; slotEl.appendChild(flash); }
flash.style.setProperty('--item-glow', rc.glow);
flash.classList.remove('show'); void flash.offsetWidth; flash.classList.add('show');
}
showToast('⚔ Экипировано', item.name);
spiritSay('«' + item.name + '... Сила артефакта теперь твоя.»');
screenShake(4, 250);
sfxEquip(); haptic('medium');
ndC3SyncRelics(true);
updateTotalBonuses(); renderStats(); updateHeroAvatarSprites();
saveGameState();
}
function unequipItem(slotName) {
const item = INVENTORY.equipped[slotName];
if (!item) return;
if (INVENTORY.backpack.length >= INVENTORY.maxSlots) { showToast('🎒 Рюкзак полон', 'Освободи место', 'blood'); return; }
INVENTORY.backpack.push(Object.assign({}, item, { slot: ARTIFACTS[item.id].slot }));
INVENTORY.equipped[slotName] = null;
showToast('↶ Снято', item.name);
armChoose(null);
ndC3SyncRelics(true);
updateTotalBonuses(); renderStats(); updateHeroAvatarSprites();
saveGameState();
}
function discardItem(uid) {
const item = INVENTORY.backpack.find(i => i.uid === uid);
if (!item) return;
dungeonConfirm('✕ Выбросить?', '«' + esc(item.name) + '» — вернуть будет нельзя.').then(function(ok) {
if (!ok) return;
INVENTORY.backpack = INVENTORY.backpack.filter(i => i.uid !== uid);
showToast('✕ Выброшено', item.name, 'blood');
armChoose(null);
saveGameState();
});
}
function renderSlots() {
renderPaperdollFigure();
var chosen = armChoice();
document.querySelectorAll('.slot').forEach(slot => {
const key = slot.dataset.slot;
const item = INVENTORY.equipped[key];
slot.classList.remove('rank-A','rank-S','rank-C','rank-B');
slot.classList.toggle('arm-active',!!chosen && chosen.slot === key);
slot.setAttribute('aria-label',slot.dataset.slotLabel + ' · ' + (item ? item.name : 'пусто, примерить'));
const defaultIcons = { head: '◇', amulet: '△', chest: '□', cape: '◁', weapon: '✕', shield: '◯', ring1: '○', ring2: '○', boots: '▽' };
if (item) {
const rc = getRankColorInfo(item.rank);
slot.classList.add('filled', 'rank-' + item.rank);
slot.style.setProperty('--slot-color', rc.color);
slot.style.setProperty('--slot-bg', rc.bg);
slot.style.setProperty('--slot-glow', rc.glow);
slot.innerHTML = (armArt(item, 'slot-art-img') || artIconHtml(ART_ICON[item.id], 'slot-icon') || '<span class="slot-icon">' + item.icon + '</span>') + '<span class="slot-rank-badge" style="background:' + rc.color + '">' + item.rank + '</span><div class="equip-flash"></div>';
slot.onclick = () => armChoose(item);
slot.onmouseenter = (e) => showTooltip(e, item);
slot.onmousemove = (e) => moveTooltip(e);
slot.onmouseleave = hideTooltip;
} else {
slot.classList.remove('filled');
slot.style.removeProperty('--slot-color');
slot.style.removeProperty('--slot-bg');
slot.style.removeProperty('--slot-glow');
slot.innerHTML = artIconHtml(SLOT_ART[key], 'slot-icon empty-art') || (defaultIcons[key] || '?');
slot.onclick = () => armCycle(key); slot.onmouseenter = null; slot.onmousemove = null; slot.onmouseleave = null;
}
});
NDArmory.thumbs(document.getElementById('armStage'));
armRenderSets();
}
function getTotalGearBonuses() {
const totals = { str: 0, end: 0, int: 0, cha: 0, wil: 0, agi: 0 };
Object.values(INVENTORY.equipped).forEach(item => {
if (!item) return;
item.bonuses.forEach(b => { if (totals.hasOwnProperty(b.stat)) totals[b.stat] += b.value; });
});
return totals;
}
function updateTotalBonuses() {
const container = document.getElementById('totalBonuses');
if (!container) return;
const totals = getTotalGearBonuses();
var html = Object.entries(STATS).map(([k, s]) => {
const v = totals[k];
return '<div class="total-bonus-row ' + (v > 0 ? 'has-bonus' : '') + '"><span>' + s.icon + ' ' + s.name + '</span><b>' + (v > 0 ? '+' + v : '—') + '</b></div>';
}).join('');
if (ndC3On() && window.NDC3 && typeof NDC3.relicBonuses === 'function') {
    var rb = NDC3.relicBonuses();
    if (rb) {
        var pct = function(v) { return Math.round(v * 100) + '%'; };
        var parts = [];
        if (rb.atk > 0) parts.push('⚔ Сила +' + pct(rb.atk));
        if (rb.attr > 0) parts.push('🛡 Потери −' + pct(rb.attr));
        if (rb.def > 0) parts.push('🏰 Оборона +' + pct(rb.def));
        if (rb.income > 0) parts.push('💰 Доход +' + pct(rb.income));
        if (rb.hire > 0) parts.push('🤝 Найм −' + pct(rb.hire));
        if (rb.build > 0) parts.push('🏗 Стройки −' + pct(rb.build));
        if (rb.shadow > 0) parts.push('🌑 Тени −' + pct(rb.shadow));
        if (rb.loot > 0) parts.push('🪙 Добыча +' + pct(rb.loot));
        if (rb.tactic > 0) parts.push('🎯 Тактика +' + pct(rb.tactic));
        var setHtml = (Array.isArray(rb.sets) && rb.sets.length && window.NeuroDeckC3Data && NeuroDeckC3Data.RELIC_SETS)
            ? '<div class="c3-setrow">' + rb.sets.map(function(sid) { var s = NeuroDeckC3Data.RELIC_SETS[sid]; return s ? '<span class="c3-setpill" title="' + esc(s.desc) + '">' + s.icon + ' ' + esc(s.name) + '</span>' : ''; }).join('') + '</div>' : '';
        html += '<div class="total-bonus-c3">' +
            '<div class="total-bonus-c3-head">🗺 В Королевстве <span>' + (rb.activeCount ? (rb.eqCount + ' рел. · ' + rb.bossCount + ' троф.' + (rb.totemCount ? ' · ' + rb.totemCount + ' тотем' : '') + ' · 0 ОД') : '0 ОД') + '</span></div>' +
            (parts.length ? '<div class="total-bonus-c3-list">' + parts.map(function(p) { return '<span class="total-bonus-c3-pill">' + p + '</span>'; }).join('') + '</div>'
                : '<div class="total-bonus-c3-empty">Надень реликвию или победи Поверенного Тьмы — бонусы работают в Королевстве.</div>') +
            setHtml + '</div>';
    }
}
container.innerHTML = html;
}
renderBackpack(); renderSlots(); updateTotalBonuses();
const GOAL_REWARDS = {
short:  { xp: 30, gold: 5,  statXp: 1, label: 'Краткая' },
medium: { xp: 80, gold: 12, statXp: 2, label: 'Средняя' },
long:   { xp: 200, gold: 25, statXp: 5, label: 'Долгая' },
};
let GOALS = [], goalIdCounter = 1, selectedGoalType = 'short', selectedGoalStat = 'str', currentGoalFilter = 'all';
try { const saved = localStorage.getItem('neurodeck_goals'); if (saved) { const p = JSON.parse(saved); GOALS = Array.isArray(p.goals) ? p.goals.map(function(g, i) { return STATE_GUARDS.sanitizeGoal(g, i + 1); }) : []; goalIdCounter = p.counter || 1; } } catch (e) {}
function saveGoals() { try { localStorage.setItem('neurodeck_goals', JSON.stringify({ goals: GOALS, counter: goalIdCounter })); } catch (e) {} }
function renderStepInputs() {
    var n = Math.max(1, Math.min(20, parseInt(document.getElementById('goalSteps').value) || 3));
    var wrap = document.getElementById('goalStepInputsWrap');
    var container = document.getElementById('goalStepInputs');
    if (n < 1) { wrap.style.display = 'none'; return; }
    var existing = {};
    container.querySelectorAll('input[data-step]').forEach(function(inp) { existing[inp.dataset.step] = inp.value; });
    container.innerHTML = '';
    for (var i = 1; i <= n; i++) {
        var inp = document.createElement('input');
        inp.className = 'form-input';
        inp.dataset.step = i;
        inp.placeholder = 'Шаг ' + i + ': что сделать...';
        inp.value = existing[i] || '';
        container.appendChild(inp);
    }
    wrap.style.display = 'flex';
}
function openGoalModal() {
    document.getElementById('goalModal').classList.add('show');
    const d = new Date(); d.setDate(d.getDate() + 7);
    document.getElementById('goalDeadline').value = d.toISOString().split('T')[0];
    document.getElementById('goalDeadlineTime').value = '23:00';
    document.getElementById('goalSteps').value = '3';
    renderStepInputs();
    setTimeout(() => document.getElementById('goalName').focus(), 100);
}
function closeGoalModal() {
    document.getElementById('goalModal').classList.remove('show');
    document.getElementById('goalName').value = '';
    document.getElementById('goalDesc').value = '';
    document.getElementById('goalSteps').value = '3';
    document.getElementById('goalStepInputs').innerHTML = '';
    document.getElementById('goalStepInputsWrap').style.display = 'none';
    document.getElementById('goalDeadlineTime').value = '23:00';
    selectedGoalType = 'short'; selectedGoalStat = 'str';
    updateGoalTypeSelection(); updateGoalStatChips();
}
function updateGoalTypeSelection() { document.querySelectorAll('#goalTypeSelector .goal-type-option').forEach(o => o.classList.toggle('selected', o.dataset.type === selectedGoalType)); }
function updateGoalStatChips() { document.querySelectorAll('#goalStatChips .stat-chip').forEach(c => c.classList.toggle('selected', c.dataset.stat === selectedGoalStat)); }
updateGoalTypeSelection(); updateGoalStatChips();
function createGoal() {
    const name = validDisplayText(document.getElementById('goalName').value, 60);
    if (!name) { showToast('⚠ Ошибка', 'Название цели: добавь буквы или цифры', 'blood'); return; }
    const deadlineDate = document.getElementById('goalDeadline').value;
    const deadlineTime = document.getElementById('goalDeadlineTime').value || '23:00';
    var deadline = null;
    if (deadlineDate) {
        deadline = new Date(deadlineDate + 'T' + deadlineTime + ':00');
        if (deadline < new Date()) { showToast('⚠ Ошибка', 'Дедлайн не может быть в прошлом', 'blood'); return; }
    }
    const totalSteps = parseInt(document.getElementById('goalSteps').value) || 3;
    var steps = [];
    document.querySelectorAll('#goalStepInputs input[data-step]').forEach(function(inp) {
        var txt = inp.value.trim();
        steps.push({ text: txt || ('Шаг ' + (steps.length + 1)), done: false });
    });
    while (steps.length < totalSteps) {
        steps.push({ text: 'Шаг ' + (steps.length + 1), done: false });
    }
    const desc = document.getElementById('goalDesc').value.trim();
    const rewards = GOAL_REWARDS[selectedGoalType];
    const goal = { id: goalIdCounter++, type: selectedGoalType, name, desc, deadline: deadline ? deadline.getTime() : null, totalSteps, currentStep: 0, steps: steps, stat: selectedGoalStat, xp: rewards.xp, gold: rewards.gold, statBonus: rewards.statXp, completed: false, failed: false, createdAt: Date.now(), lastStepAt: null };
GOALS.unshift(goal);
saveGoals(); saveGameState(); renderGoals(); closeGoalModal();
const color = selectedGoalType === 'short' ? '#34d399' : selectedGoalType === 'medium' ? '#60a5fa' : '#fbbf24';
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 50, { color, speed: 9, decay: 0.012, size: 3, shape: 'star', gravity: 0.1 });
showToast('🎯 Цель создана!', rewards.label + ': ' + name);
spiritSay('«Новая цель... Путь через тьму.»');
switchView('hero');
}
function renderGoals() {
if (!document.getElementById('goalsList')) return; // Цели героя выведены из UI (дублируют Квесты, решение 2026-09-15) — данные в сейве сохраняются
const list = document.getElementById('goalsList');
if (!list) return;
GOALS.forEach(function(g) {
if (typeof g.deadline === 'string' && g.deadline) {
var dl = new Date(g.deadline + 'T23:59:59');
g.deadline = dl.getTime();
}
});
list.innerHTML = '';
let filtered = GOALS;
if (currentGoalFilter !== 'all') filtered = GOALS.filter(g => g.type === currentGoalFilter);
if (filtered.length === 0) {
list.innerHTML = '<div class="goals-empty">' + (currentGoalFilter === 'all' ? 'У тебя пока нет целей.<br>Создай первую — путь из Камеры начинается с решения.' : 'Нет целей этого типа.') + '</div>';
updateHeroSummary(); return;
}
filtered.forEach(goal => {
    const rewards = GOAL_REWARDS[goal.type] || GOAL_REWARDS.short;
    const st = STATS[goal.stat] || STATS.str;
    if (!goal.steps || goal.steps.length === 0) {
        goal.steps = [];
        for (var si = 0; si < goal.totalSteps; si++) goal.steps.push({ text: 'Шаг ' + (si + 1), done: si < goal.currentStep });
    }
    const progressPct = (goal.currentStep / goal.totalSteps) * 100;
    var countdownHtml = '';
    if (goal.deadline && !goal.completed && !goal.failed) {
        var remaining = goal.deadline - Date.now();
        if (remaining > 0) {
            var d = Math.floor(remaining / 86400000);
            var h = Math.floor((remaining % 86400000) / 3600000);
            var m = Math.floor((remaining % 3600000) / 60000);
            var cdText = d > 0 ? d + 'д ' + h + 'ч' : h > 0 ? h + 'ч ' + m + 'м' : m + 'м';
            var cdClass = remaining < 3600000 ? 'critical' : remaining < 86400000 ? 'warning' : 'safe';
            countdownHtml = '<span class="goal-countdown ' + cdClass + '">⏱ ' + cdText + '</span>';
        } else {
            countdownHtml = '<span class="goal-countdown critical">⏱ ПРОСРОЧЕНО</span>';
        }
    }
    var deadlineStr = goal.deadline ? new Date(goal.deadline).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    var stepsHtml = '';
    if (!goal.completed && !goal.failed) {
        stepsHtml = '<div class="goal-steps">';
        goal.steps.forEach(function(step, idx) {
            var stepClass = step.done ? 'goal-step done' : 'goal-step';
            stepsHtml += '<div class="' + stepClass + '" data-action="toggle-goal-step" data-id="' + goal.id + '" data-step="' + idx + '">' +
                '<span class="goal-step-check">' + (step.done ? '✓' : '○') + '</span>' +
                '<span class="goal-step-text">' + esc(step.text) + '</span>' +
                '</div>';
        });
        stepsHtml += '</div>';
    } else {
        stepsHtml = '<div class="goal-steps">';
        goal.steps.forEach(function(step, idx) {
            var stepClass = step.done ? 'goal-step done' : 'goal-step';
            stepsHtml += '<div class="' + stepClass + '">' +
                '<span class="goal-step-check">' + (step.done ? '✓' : '○') + '</span>' +
                '<span class="goal-step-text">' + esc(step.text) + '</span>' +
                '</div>';
        });
        stepsHtml += '</div>';
    }
    const el = document.createElement('div');
    el.className = 'goal-card ' + goal.type + ' ' + (goal.completed ? 'completed' : goal.failed ? 'failed' : '');
    el.innerHTML =
        '<div class="goal-head"><div class="goal-name">' + esc(goal.name) + '</div><div class="goal-type-badge">' + rewards.label + '</div></div>' +
        (goal.desc ? '<div style="font-size: 11px; color: var(--text-dim); font-style: italic; margin-bottom: 8px;">' + esc(goal.desc) + '</div>' : '') +
        '<div class="goal-meta">' +
        (deadlineStr ? '<span>📅 <b>' + deadlineStr + '</b></span>' : '') +
        countdownHtml +
        '<span>✨ <b>+' + goal.xp + ' XP</b></span>' +
        '<span style="color:var(--gold-bright)">💰 <b>+' + (goal.gold || 0) + '</b></span>' +
        '<span style="color:' + st.color + '">' + st.icon + ' <b>+' + goal.statBonus + ' пул</b></span>' +
        '</div>' +
        stepsHtml +
        '<div class="goal-progress-wrap"><div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + progressPct + '%"></div></div><div class="goal-progress-label"><b>' + goal.currentStep + '</b>/' + goal.totalSteps + '</div></div>' +
        '<div class="goal-actions">' +
        (!goal.completed && !goal.failed ? '<button class="goal-btn delete" data-action="delete-goal" data-id="' + goal.id + '">✕</button>' : '<button class="goal-btn" disabled style="opacity: 0.5;">' + (goal.failed ? '💀 Провалена' : '✓ Выполнено') + '</button>') +
        '</div>';
    list.appendChild(el);
});
updateHeroSummary();
}
function toggleGoalStep(id, stepIdx) {
    var goal = GOALS.find(function(g) { return g.id === id; });
    if (!goal || goal.completed || goal.failed) return;
    if (!goal.steps) {
        goal.steps = [];
        for (var i = 0; i < goal.totalSteps; i++) goal.steps.push({ text: 'Шаг ' + (i + 1), done: i < goal.currentStep });
    }
    var step = goal.steps[stepIdx];
    if (!step) return;
    if (step.done) {
        step.done = false;
        goal.currentStep = goal.steps.filter(function(s) { return s.done; }).length;
        var partialXp = Math.round(goal.xp / (goal.totalSteps * 2));
        HERO.xp = Math.max(0, HERO.xp - partialXp);
        HERO.totalXp = Math.max(0, HERO.totalXp - partialXp);
        updateHeroUI();
        renderGoals();
        showToast('↩ Шаг отменён', '-' + partialXp + ' XP', 'blood');
        saveGameState();
        return;
    }
    step.done = true;
    goal.currentStep = goal.steps.filter(function(s) { return s.done; }).length;
    addXpReward(Math.round(goal.xp / (goal.totalSteps * 2)));
    goal.lastStepAt = Date.now();
    sfxEquip(); haptic('light');
    renderGoals();
    showToast('✓ Шаг выполнен', goal.name + ': ' + goal.currentStep + '/' + goal.totalSteps);
    if (goal.currentStep >= goal.totalSteps) setTimeout(function() { completeGoal(id); }, 500);
    saveGameState();
}
function completeGoal(id) {
const goal = GOALS.find(g => g.id === id);
if (!goal || goal.completed || goal.failed) return;
goal.completed = true; goal.currentStep = goal.totalSteps;
if (typeof addChronicle === 'function') addChronicle('📜', 'Обет сдержан: «' + goal.name + '»'); // G2: обеты сезона
sfxGoalComplete(); haptic('success');
const color = goal.type === 'short' ? '#34d399' : goal.type === 'medium' ? '#60a5fa' : '#fbbf24';
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 120, { color, speed: 12, decay: 0.008, size: 4, shape: 'star', gravity: 0.1, life: 1.3 });
screenShake(10, 500);
const goalXp = Math.round(goal.xp / 2);
addXpReward(goalXp);
goldGain(goal.gold || 0, 'goal');
var _gc = (typeof NDC3 !== 'undefined' && NDC3 && typeof NDC3.onGoalComplete === 'function') ? NDC3.onGoalComplete(goal.stat, goal.type) : null; // Ф6: Цель → ресурс сферы и ослабление логова (0 ОД)
if (goal.stat && STATS[goal.stat]) {
STATS[goal.stat].attributePoints = (STATS[goal.stat].attributePoints || 0) + goal.statBonus;
checkAttributePoolGrowth(goal.stat);
}
    const statIcon = goal.stat && STATS[goal.stat] ? STATS[goal.stat].icon + ' ' + STATS[goal.stat].name : '';
    const c3Part = (_gc && _gc.ok) ? (' · 🗺 +' + _gc.res + ' ' + _gc.resIcon + (_gc.drop > 0 ? ', логово −' + _gc.drop : '')) : '';
    showToast('🏆 Цель достигнута!', '+' + goalXp + ' XP' + (goal.gold ? ' · +' + goal.gold + ' 💰' : '') + (statIcon ? ' · +' + goal.statBonus + ' к пулу ' + statIcon : '') + c3Part, 'crit');
spiritSay('«' + goal.name + '... Ты стал сильнее.»');
renderGoals();
saveGameState();
}
function deleteGoal(id) {
const goal = GOALS.find(g => g.id === id);
if (!goal) return;
dungeonConfirm('✕ Удалить цель?', '«' + esc(goal.name) + '» — прогресс потерян.').then(function(ok) {
if (!ok) return;
GOALS = GOALS.filter(g => g.id !== id);
saveGoals(); renderGoals();
showToast('✕ Удалено', goal.name, 'blood');
saveGameState();
});
}
document.getElementById('goalModal').addEventListener('click', (e) => { if (e.target.id === 'goalModal') closeGoalModal(); });
let selectedStat = 'str';
var _schedPicker = (ndSched() && ndSched().createPicker) ? ndSched().createPicker(function(msg) { showToast('📅 Расписание', msg, 'blood'); }) : null;
function loadSchedulePicker(scope, sched) { if (_schedPicker) _schedPicker.load(scope, sched); }
function readSchedulePicker(scope) { return _schedPicker ? _schedPicker.read(scope) : null; }
function openForge() { loadSchedulePicker('forge', null); document.getElementById('forgeModal').classList.add('show'); }
function closeForge() { document.getElementById('forgeModal').classList.remove('show'); document.getElementById('forgeName').value = ''; selectedStat = 'str'; updateStatChips(); loadSchedulePicker('forge', null); }
function updateStatChips() { document.querySelectorAll('#statChips .stat-chip').forEach(c => c.classList.toggle('selected', c.dataset.stat === selectedStat)); }
updateStatChips();
var _ndTextRe = null;
try { _ndTextRe = new RegExp('[\\p{L}\\p{N}]', 'u'); } catch(e) { _ndTextRe = /[0-9A-Za-zА-Яа-яЁё]/; }
function validDisplayText(raw, maxLen) { // P3c: пустота и «только эмодзи» — не название
    var name = String(raw == null ? '' : raw).trim().slice(0, maxLen || 40);
    if (!name) return null;
    return _ndTextRe.test(name) ? name : null;
}
function forgeCard() {
const name = validDisplayText(document.getElementById('forgeName').value, 40);
if (!name) { showToast('⚠ Ошибка', 'Название: добавь буквы или цифры (не только эмодзи)', 'blood'); return; }
var sched = readSchedulePicker('forge');
if (sched === false) return;
const time = document.getElementById('forgeTime').value;
const duration = parseInt(document.getElementById('forgeDuration').value) || 15;
const rank = 'C';
const masteryThreshold = Math.max(MASTERY_MIN, parseInt(document.getElementById('forgeMastery').value) || 5);
const st = STATS[selectedStat];
const card = {
id: forgedIdCounter++, name, meta: st.icon + ' ' + duration + ' мин · ' + time,
rank, streak: 0, stat: selectedStat, progress: 0,
mastery: 0, masteryThreshold, totalCompletions: 0, prestige: 0, evolutionPath: null,
daysActive: 0, firstCompletedAt: null, lastCompletedAt: null
};
if (sched) card.schedule = sched;
FORGED.unshift(card);
renderCards(); renderDashboard(); closeForge();
sfxForge(); haptic('medium');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 60, { color: st.color, speed: 10, decay: 0.01, size: 3, shape: 'spark', gravity: 0.1 });
    showToast('🔥 Выковано!', name + ' (ранг C, ' + masteryThreshold + ' выполн. до след. ранга)');
spiritSay('«Новое испытание выковано. Покажи, на что ты способен.»');
switchView('deck');
saveGameState();
}
document.getElementById('forgeModal').addEventListener('click', (e) => { if (e.target.id === 'forgeModal') closeForge(); });

function makeStarterCard(spec) {
    if (!spec || !STATS[spec.stat]) return null;
    var st = STATS[spec.stat];
    return {
        id: forgedIdCounter++,
        name: spec.name,
        meta: st.icon + ' ' + spec.duration + ' мин · ' + spec.time,
        rank: 'C',
        streak: 0,
        stat: spec.stat,
        progress: 0,
        mastery: 0,
        masteryThreshold: 5,
        totalCompletions: 0,
        prestige: 0,
        evolutionPath: null,
        daysActive: 0,
        firstCompletedAt: null,
        lastCompletedAt: null
    };
}

function renderStarterDeck() {
    var list = document.getElementById('starterDeckList');
    if (!list) return;
    var html = '';
    STARTER_DECK.forEach(function(spec, idx) {
        var st = STATS[spec.stat];
        if (!st) return;
        var checked = ' checked';
        html += '<label class="starter-card" data-sphere="' + ND_SPHERE_OF_STAT[spec.stat] + '">' +
                '<input type="checkbox" class="starter-cb" data-idx="' + idx + '"' + checked + '>' +
                '<div class="starter-info">' +
                '<div class="starter-icon">' + ndIcon(spec.stat) + '</div>' +
                '<div class="starter-meta">' +
                '<div class="starter-name">' + esc(spec.name) + '</div>' +
                '<div class="starter-desc">+1 к пулу ' + st.name + ' · ' + spec.duration + ' мин · ' + spec.time + '</div>' +
                '</div></div></label>';
    });
    list.innerHTML = html;
}

function showStarterDeck() {
    if (FORGED.length > 0) return;
    if (localStorage.getItem('neurodeck_starter_done') === '1') return;
    renderStarterDeck();
    document.getElementById('starterDeckModal').classList.add('show');
}

function acceptStarterDeck() {
    var list = document.getElementById('starterDeckList');
    if (!list) return;
    var cbs = list.querySelectorAll('.starter-cb');
    var added = 0;
    cbs.forEach(function(cb) {
        if (!cb.checked) return;
        var spec = STARTER_DECK[parseInt(cb.dataset.idx)];
        var card = makeStarterCard(spec);
        if (card) { FORGED.unshift(card); added++; }
    });
    localStorage.setItem('neurodeck_starter_done', '1');
    closeStarterDeck();
    if (added > 0) {
        renderCards();
        saveGameState();
        showToast('🎴 Колода создана', added + ' ' + (added === 1 ? 'карточка добавлена' : (added < 5 ? 'карточки добавлены' : 'карточек добавлены')) + '. Добро пожаловать в подземелье.');
        spiritSay('«Первые испытания выкованы. Время показать, на что ты способен.»');
        sfxForge();
        burstParticles(window.innerWidth / 2, window.innerHeight / 2, 60, { color: '#d4a574', speed: 8, decay: 0.01, size: 3, shape: 'spark', gravity: 0.08 });
    } else {
        showToast('ℹ Без карточек', 'Выковай свою колоду через «🔨 Выковать»');
    }
}

function closeStarterDeck() {
    document.getElementById('starterDeckModal').classList.remove('show');
    localStorage.setItem('neurodeck_starter_done', '1');
    if (pendingOnboarding) { pendingOnboarding = false; startOnboarding(); }
}
function switchView(view) {
cancelPendingModal(); // Г5-Ф: ручная навигация отменяет отложенные модалки (гонка weeklyReport блокировала extended-e2e)
var _wr = document.getElementById('weeklyReportModal'); // Г5-Ф: уже показанный пассивный отчёт закрывается навигацией — намерение игрока приоритетно
if (_wr && _wr.classList.contains('show')) closeWeeklyReportModal();
document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
document.querySelectorAll('.tab[role="tab"]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.view === view)));
document.querySelectorAll('.bnav-btn').forEach(t => { t.classList.remove('active'); t.removeAttribute('aria-current'); });
// DS2.0: направление перехода — захватить ДО снятия .active
var _dsFrom = -1;
try { var _dsPrev = document.querySelector('.view.active'); if (_dsPrev) _dsFrom = VIEW_ORDER.indexOf(_dsPrev.id.replace('view-', '')); } catch (e) {}
document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
var tabEl = document.querySelector('.tab[data-view="' + view + '"]');
var bnavEl = document.querySelector('.bnav-btn[data-view="' + view + '"]');
if (tabEl) tabEl.classList.add('active');
if (bnavEl) { bnavEl.classList.add('active'); bnavEl.setAttribute('aria-current', 'page'); }
var _dsTarget = document.getElementById('view-' + view);
_dsTarget.classList.add('active');
try { document.body.dataset.view = view; } catch (e) {} // свет по вкладкам (CSS body[data-view])
try {
    var _dsTo = VIEW_ORDER.indexOf(view);
    if (_dsFrom > -1 && _dsTo !== _dsFrom) {
        _dsTarget.classList.remove('slide-next', 'slide-prev');
        void _dsTarget.offsetWidth;
        _dsTarget.classList.add(_dsTo > _dsFrom ? 'slide-next' : 'slide-prev');
    }
} catch (e) {}
document.querySelector('.content').scrollTop = 0; // V-7: смена вкладки всегда сверху
if (view === 'hero') { renderStats(); updateHeroUI(); renderGoals(); }
if (view === 'strongholds') renderStrongholds();
if (view === 'strongholds' && typeof maybePendingBossReward === 'function') maybePendingBossReward(); // C5: вернуть незакрытый выбор награды босса
if (view === 'quests') renderTasks();
if (view === 'deck') renderDashboard();
if (view === 'inv') { renderBackpack(); renderSlots(); updateTotalBonuses(); }
else if (selectedItemId || armView.sample || armView.zoom) armChoose(null);
if (view === 'deck') renderCards();
if (view === 'stats') renderStatsView();
if (typeof window.__ndSetCombatActive === 'function') window.__ndSetCombatActive(view === 'boss');
if (typeof updateBackButton === 'function') updateBackButton(); // волна 2: вне «Колоды» BackButton ведёт домой
if (typeof updateMainButton === 'function') updateMainButton(); // волна 2: CTA штурма только во вкладке Твердынь
var vh = view === 'strongholds' ? ndT(VIEW_HINTS.strongholds, 'vh_sh') : VIEW_HINTS[view];
if (vh) hintOnce('view_' + view, vh);
haptic('light'); // QA5-M1: тактильный отклик на смену вкладки (как complete-card)
}
var VIEW_ORDER = ['deck', 'quests', 'strongholds', 'hero', 'inv', 'stats'];
var currentViewIndex = 0;
var swipeStartX = 0, swipeStartY = 0, swiping = false;
document.querySelector('.content').addEventListener('touchstart', function(e) {
swipeStartX = e.touches[0].clientX;
swipeStartY = e.touches[0].clientY;
swiping = true;
}, { passive: true });
document.querySelector('.content').addEventListener('touchend', function(e) {
if (!swiping) return;
swiping = false;
var dx = e.changedTouches[0].clientX - swipeStartX;
var dy = e.changedTouches[0].clientY - swipeStartY;
if (Math.abs(dy) > Math.abs(dx)) return;
if (Math.abs(dx) < 60) return;
var activeView = document.querySelector('.view.active');
currentViewIndex = VIEW_ORDER.indexOf(activeView ? activeView.id.replace('view-', '') : 'deck');
if (dx < 0 && currentViewIndex < VIEW_ORDER.length - 1) {
switchView(VIEW_ORDER[currentViewIndex + 1]);
} else if (dx > 0 && currentViewIndex > 0) {
switchView(VIEW_ORDER[currentViewIndex - 1]);
}
});
// ===================== Г2-1: ПОВЕРЕННЫЕ ТЬМЫ — боссы провинций (очередь I..XI по 4 провинциям каталога) =====================
function bossEscalation(num) { return (1 + 0.05 * (num - 1)) * Math.pow(1.2, HERO.ascension || 0); } // цели фаз ×1.5 к XI · Г2-5: ×1.2^N за круг вознесения
function ensureBossesState() {
    if (!HERO.bosses || typeof HERO.bosses !== 'object') HERO.bosses = { defeated: [], activeNum: null, phase: 0, attemptDay: null, closedDay: null };
    if (!Array.isArray(HERO.bosses.defeated)) HERO.bosses.defeated = [];
    if (typeof HERO.bosses.phase !== 'number') HERO.bosses.phase = 0;
    if (typeof HERO.bosses.activeNum !== 'number') HERO.bosses.activeNum = null;
    if (typeof HERO.bosses.attemptDay !== 'string') HERO.bosses.attemptDay = null;
    if (typeof HERO.bosses.closedDay !== 'string') HERO.bosses.closedDay = null;
    if (typeof HERO.bosses.closedCount !== 'number') HERO.bosses.closedCount = 0; // G2
    if (!Array.isArray(HERO.bosses.introSeen)) HERO.bosses.introSeen = []; // C5: лор-вступления показаны
    if (!HERO.bosses.rewardChoice || typeof HERO.bosses.rewardChoice !== 'object' || Array.isArray(HERO.bosses.rewardChoice)) HERO.bosses.rewardChoice = {}; // C5: num → 'artifact'|'crown'|'ruin'
    if (typeof HERO.bosses.pendingReward !== 'number') HERO.bosses.pendingReward = null; // C5: босс ждёт выбора награды
}
function bossOf(num) { for (var i = 0; i < BOSSES.length; i++) if (BOSSES[i].num === num) return BOSSES[i]; return null; }
function bossAttemptAvailable() { ensureBossesState(); return HERO.bosses.attemptDay !== getMSKDayKey(); }
function requestBossChallenge(num) {
    ensureBossesState();
    var b = bossOf(num);
    if (!b) return;
    var tk = getMSKDayKey();
    if (!bossAttemptAvailable()) { showToast('⚔ Попытка уже была', 'Один вызов в день — возвращайся завтра', 'blood'); sfxError(); return; }
    if (HERO.bosses.activeNum !== num) { HERO.bosses.activeNum = num; HERO.bosses.phase = 0; } // новый босс — фазы с нуля; повторный вызов того же босса продолжает
    HERO.bosses.attemptDay = tk;
    showToast('⚔ Вызов принят', '«' + b.name + '»: ' + bossPhaseLabel(b.phases[HERO.bosses.phase], bossEscalation(num)), 'crit');
    sfxGoalComplete(); haptic('medium');
    saveSoon();
    if (typeof renderStrongholds === 'function') renderStrongholds();
}
function bossTodayStats() { // статы дня для фаз боссов
    var prog = (dailyQuests && dailyQuests.progress) || {};
    var questsAll = false, questsDone = 0, questsTotal = 0;
    if (dailyQuests && dailyQuests.day === getMSKDayKey() && (dailyQuests.quests || []).length > 0) {
        questsTotal = dailyQuests.quests.length;
        questsDone = dailyQuests.quests.filter(function(q) { return dailyQuests.done && dailyQuests.done[q.id]; }).length;
        questsAll = questsDone === questsTotal;
    }
    return {
        cards: HERO.dailyCompletions || 0,
        questsAll: questsAll,
        questsDone: questsDone,
        questsTotal: questsTotal,
        gold: prog['gold'] || 0,
        streakAlive: (HERO.dailyCompletions || 0) >= 1
    };
}
function bossPhaseCheck(ph, st, esc) {
    if (!ph || !st) return false;
    if (ph.type === 'cards') return st.cards >= Math.ceil((ph.n || 3) * esc);
    if (ph.type === 'quests') return !!st.questsAll;
    if (ph.type === 'gold') return st.gold >= Math.ceil((ph.mult || 2) * dailyGoldGoal() * esc);
    if (ph.type === 'streak') return !!st.streakAlive;
    return false;
}
function bossPhaseLabel(ph, esc) {
    esc = esc === undefined ? 1 : esc;
    if (!ph) return '';
    if (ph.type === 'cards') return 'Выполнить ' + Math.ceil((ph.n || 3) * esc) + ' карт. за день';
    if (ph.type === 'quests') return 'Все дневные квесты за день';
    if (ph.type === 'gold') return 'Заработать ' + Math.ceil((ph.mult || 2) * dailyGoldGoal() * esc) + ' 💰 за день';
    if (ph.type === 'streak') return 'Не потерять стрик: ≥1 карта за день';
    return '';
}
function bossPhaseProgress(ph, st, esc) { // 3.14.2: явный прогресс X/Y и источник зачёта (условие начисления не меняется)
    esc = esc === undefined ? 1 : esc;
    st = st || bossTodayStats();
    if (!ph) return null;
    if (ph.type === 'gold') {
        var tgtG = Math.ceil((ph.mult || 2) * dailyGoldGoal() * esc);
        var curG = Math.max(0, Math.round(Number(st.gold) || 0));
        return {
            type: 'gold', cur: curG, target: tgtG,
            text: curG + '/' + tgtG + ' 💰',
            hint: 'Учитываются номинальные награды за дела дня (карточки, задачи, задания дня и цели). Доход городов и боевая добыча Королевства не засчитываются.'
        };
    }
    if (ph.type === 'cards') {
        var tgtC = Math.ceil((ph.n || 3) * esc);
        var curC = Math.max(0, Math.round(Number(st.cards) || 0));
        return { type: 'cards', cur: curC, target: tgtC, text: curC + '/' + tgtC + ' карт.', hint: '' };
    }
    if (ph.type === 'quests') {
        var tgtQ = st.questsTotal || 3;
        var curQ = Math.min(tgtQ, Math.max(0, st.questsDone || 0));
        return { type: 'quests', cur: curQ, target: tgtQ, text: curQ + '/' + tgtQ + ' квест.', hint: '' };
    }
    if (ph.type === 'streak') {
        var okS = st.streakAlive ? 1 : 0;
        return { type: 'streak', cur: okS, target: 1, text: okS + '/1', hint: '' };
    }
    return null;
}
function bossProgressTick(st) { // aggregating хук: вызывается из completeCard/completeDailyQuest/goldGain
    ensureBossesState();
    var tk = getMSKDayKey();
    if (HERO.bosses.attemptDay !== tk) return; // вызов сегодня не принят — условия не считаются
    if (HERO.bosses.closedDay === tk && (HERO.bosses.closedCount || 0) >= 2) return; // G2: 2 фазы/день (пин изменён кругом 11)
    if (HERO.bosses.closedDay !== tk) HERO.bosses.closedCount = 0;
    if (HERO.bosses.activeNum === null) return;
    var b = bossOf(HERO.bosses.activeNum);
    if (!b) return;
    var ph = b.phases[HERO.bosses.phase];
    if (!ph) return;
    st = st || bossTodayStats();
    if (!bossPhaseCheck(ph, st, bossEscalation(b.num))) return;
    HERO.bosses.phase += 1;
    HERO.bosses.closedCount = (HERO.bosses.closedDay === tk ? (HERO.bosses.closedCount || 0) : 0) + 1;
    HERO.bosses.closedDay = tk;
    if (HERO.bosses.phase >= 3) {
        HERO.bosses.defeated.push(b.num);
        HERO.bosses.activeNum = null;
        HERO.bosses.phase = 0;
        HERO.bosses.pendingReward = b.num; // C5: награда выбирается в модалке итогов (артефакт/венец/снятие руины)
        showToast('🏆 Поверенный повержен: ' + b.name, 'Трофей «' + b.artifact.name + '» ждёт получения!', 'save');
        if (typeof addChronicle === 'function') addChronicle('🏆', 'Поверенный ' + b.name + ' повержен — награда на выбор'); // G1: хроника живёт
        if (typeof showBossRewardChoice === 'function') { if (typeof enqueueModal === 'function') enqueueModal(function() { showBossRewardChoice(b); }); else showBossRewardChoice(b); } // C5: через очередь модалок (QA1-M2)
    } else {
        var _moreToday = HERO.bosses.closedCount < 2;
        showToast('⚔ Фаза ' + HERO.bosses.phase + '/3 пройдена', '«' + b.name + '»: ' + (_moreToday ? 'можно пройти ещё одну фазу сегодня' : 'следующая фаза — завтра'), 'crit');
    }
    sfxGoalComplete(); haptic('success');
    if (typeof renderStrongholds === 'function') renderStrongholds();
    saveSoon();
}
function bossArtifactMult(kind, prov) { // провинциальные пассивы артефактов; xp/cost — глобальные
    ensureBossesState();
    var tbl = { tax: 1.05, attrition: 0.9, def: 1.05, xp: 1.10, cost: 0.85 };
    var base = tbl[kind];
    if (!base) return 1;
    var half = (HERO.ascension || 0) > 0 ? 0.5 : 1; // Г2-5: после Вознесения артефакты ×0.5 силы
    var _rc = HERO.bosses.rewardChoice || {}; // C5: артефакт действует только если выбран наградой
    for (var i = 0; i < BOSS_ARTIFACTS.length; i++) {
        var a = BOSS_ARTIFACTS[i];
        if (a.kind !== kind || HERO.bosses.defeated.indexOf(a.num) === -1) continue;
        if (HERO.bosses.pendingReward === a.num) continue; // C5: выбор ещё не сделан — пассив не активен
        if ((_rc[a.num] || 'artifact') !== 'artifact') continue; // легаси-дефолт: побеждённые до C5 сохраняют артефакт
        if ((kind === 'tax' || kind === 'attrition' || kind === 'def') && a.prov !== prov) continue;
        return 1 + (base - 1) * half;
    }
    return 1;
}
function bossRewardOptionHtml(key, emoji, title, desc, enabled, reason) {
    return '<button class="boss-reward-opt' + (enabled ? '' : ' locked') + '"' + (enabled ? ' data-action="boss-reward" data-reward="' + key + '"' : ' disabled') + '>' +
        '<span class="boss-reward-emoji">' + emoji + '</span>' +
        '<span class="boss-reward-text"><b>' + title + '</b><span>' + desc + '</span>' +
        (enabled ? '' : '<em>' + reason + '</em>') + '</span></button>';
}
function showBossRewardChoice(b) { // модалка итогов Поверенного Тьмы: получение трофея для Королевства
    ensureBossesState();
    var modal = document.getElementById('bossRewardModal');
    if (!b || !modal) return;
    var _artDesc = (typeof ndC3BossTrophyDesc === 'function' && ndC3BossTrophyDesc(b.num)) ? ('🗺 Королевство: ' + ndC3BossTrophyDesc(b.num)) : b.artifact.desc;
    modal.querySelector('.modal-body').innerHTML =
    '<div class="digest-head">🏆 ' + b.name + ' повержен</div>' +
    bossRewardOptionHtml('artifact', '🏆', 'Трофей: ' + b.artifact.name, _artDesc, true, '') +
    '<div class="boss-reward-note">Трофей навсегда усилит Королевство (0 ОД). Закроешь сейчас — награда вернётся во вкладке «Королевство».</div>';
    modal.classList.add('show');
    if (typeof ndMotionOk === 'function' && ndMotionOk()) {
        modal.classList.add('reveal');
        window.__ndBossRevealGen = (window.__ndBossRevealGen || 0) + 1;
        var __rvGen = window.__ndBossRevealGen;
        setTimeout(function() { if (window.__ndBossRevealGen === __rvGen) modal.classList.remove('reveal'); }, 2300);
        if (typeof hapticFor === 'function') hapticFor('boss.reward.reveal');
    }
}
function closeBossRewardModal() {
    var modal = document.getElementById('bossRewardModal');
    if (modal) modal.classList.remove('show');
}
function chooseBossReward(choice) {
    ensureBossesState();
    var num = HERO.bosses.pendingReward;
    if (num === null) { closeBossRewardModal(); return; }
    var b = bossOf(num);
    if (!b) { HERO.bosses.pendingReward = null; closeBossRewardModal(); return; }
    if (choice !== 'artifact') return;
    HERO.bosses.rewardChoice[num] = 'artifact';
    HERO.bosses.pendingReward = null;
    var _tDesc = (typeof ndC3BossTrophyDesc === 'function' && ndC3BossTrophyDesc(b.num)) ? ('🗺 ' + ndC3BossTrophyDesc(b.num)) : b.artifact.desc;
    showToast('🏆 Трофей твой: ' + b.artifact.name, _tDesc, 'save');
    if (typeof addChronicle === 'function') addChronicle('🏆', 'Награда за ' + b.name + ': трофей «' + b.artifact.name + '»');
    closeBossRewardModal();
    sfxGoalComplete();
    if (typeof hapticFor === 'function') hapticFor('boss.reward.claim'); else haptic('success');
    if (typeof renderStrongholds === 'function') renderStrongholds();
    if (typeof ndC3SyncRelics === 'function') ndC3SyncRelics(true);
    if (typeof updateTotalBonuses === 'function') updateTotalBonuses();
    saveSoon();
}
function maybePendingBossReward() { // C5: незакрытый выбор награды — предложить снова при входе во вкладку Твердынь
    ensureBossesState();
    if (HERO.bosses.pendingReward === null) return;
    var b = bossOf(HERO.bosses.pendingReward);
    if (!b) { HERO.bosses.pendingReward = null; return; }
    showBossRewardChoice(b);
}
var dailyQuests = null;
var season = null;
var throne = 0;
function ensureSeason() {
    if (season && season.num && season.start) return season;
    season = STATE_GUARDS.sanitizeSeason(season, getMSKDayKey());
    return season;
}
var DQ_POOL = [
    { id: 'dq_cards', icon: '📖', text: 'Выполни 2 карточки', goal: 2, reward: 20, res: 2, counter: 'cards' },
    { id: 'dq_gold', icon: '💰', text: 'Заработай 10 💰', goal: 10, reward: 10, res: 1, counter: 'gold' },
    { id: 'dq_hire', icon: '⚔', text: 'Найми 3 существа', goal: 3, reward: 15, res: 1, counter: 'hire' },
    { id: 'dq_build', icon: '🏗', text: 'Построй что-нибудь', goal: 1, reward: 20, res: 2, counter: 'build' },
    { id: 'dq_quest', icon: '📜', text: 'Выполни задачу', goal: 1, reward: 10, res: 1, counter: 'quest' },
    { id: 'dq_assault', icon: '⚔', text: 'Штурмуй узел на карте', goal: 1, reward: 25, res: 2, counter: 'assault' }
];
function dqProgress(counter, n) {
    if (!dailyQuests) return;
    var p = dailyQuests.progress || (dailyQuests.progress = {});
    p[counter] = (p[counter] || 0) + (n || 1);
}
function goldGain(n, src) {
    n = Math.round(Number(n)) || 0;
    if (n <= 0) return;
    ndGold(n); // «Королевство»: в казну кампании, потолок дня — в модели
    dqProgress('gold', n);
    checkDailyGoldGoal();
    bossProgressTick(); // Г2-1: gold-фазы боссов
}
var DAILY_GOLD_BASE = 50; // #71: цель дня по золоту
function dailyGoldGoal() { return Math.min(200 * Math.pow(1.2, HERO.ascension || 0), Math.round((DAILY_GOLD_BASE + 10 * capturedCount()) * Math.pow(1.2, HERO.ascension || 0))); } // #71: 50+10×captured, кап 200 · Г2-5: ×1.2^N (кап тоже ×1.2^N → 600 при N=3+)
// Ф0.5: флаги суток живут в сейве (HERO.dayFlags), а не только в localStorage — очистка site data больше не «перезаряжает» дневные награды.
function dayFlags() {
    var k = getMSKDayKey();
    if (!HERO.dayFlags || HERO.dayFlags.day !== k) HERO.dayFlags = { day: k, chests: 0, reroll: false, goal: false };
    return HERO.dayFlags;
}
var TASK_CHEST_DAILY_CAP = 5; // Ф0.2: сундуков с наградой в сутки; сверх — только XP (иначе «создал-выполнил» = бесконечное золото)
function checkDailyGoldGoal() { // #71: однократный бонус за цель дня — флаг дня в сейве (+ зеркало в localStorage для старых сейвов)
    var goal = dailyGoldGoal();
    var p = ((dailyQuests && dailyQuests.progress) || {})['gold'] || 0;
    if (p < goal) return;
    var tk = getMSKDayKey();
    var _df = dayFlags();
    if (_df.goal) return;
    try {
        if (localStorage.getItem('nd_dailgoaldone_' + tk)) return;
        for (var _di = localStorage.length - 1; _di >= 0; _di--) {
            var _dk = localStorage.key(_di);
            if (_dk && _dk.indexOf('nd_dailgoaldone_') === 0 && _dk !== 'nd_dailgoaldone_' + tk) localStorage.removeItem(_dk);
        }
        localStorage.setItem('nd_dailgoaldone_' + tk, '1');
    } catch (e) {}
    _df.goal = true;
    var _gb = ndGoldNow();
    ndGold(10); // напрямую: goldGain зациклил бы проверку
    var _gg = ndC3On() ? Math.max(0, ndGoldNow() - _gb) : 10;
    showToast('🎯 Цель дня!', 'Заработано ' + p + ' 💰 (цель ' + goal + '): ' + ((ndC3On() && _gg < 10) ? '+' + _gg + ' из 10 💰 (предел дня)' : '+10 💰 бонус'), 'crit');
    sfxGoalComplete(); haptic('success');
    renderDashboard();
}
function dqQuestById(qid) {
    var q = null;
    ((dailyQuests && dailyQuests.quests) || []).forEach(function(x) { if (x.id === qid) q = x; });
    return q;
}
function completeDailyQuest(qid) { // Ф0.4: награда — из каталога DQ_POOL по id; значение из DOM (data-reward) не принимается, его можно подделать в DevTools
if (dailyQuests.done[qid]) return;
var _q = dqQuestById(qid);
if (!_q) return;
var _cat = null; DQ_POOL.forEach(function(x) { if (x.id === qid) _cat = x; });
if (!_cat) return;
var reward = _cat.reward;
var _p = (dailyQuests.progress || {})[_q.counter] || 0;
if (_p < _q.goal) { showToast('📋 Ещё не выполнено', 'Прогресс: ' + Math.min(_p, _q.goal) + '/' + _q.goal, 'blood'); return; }
dailyQuests.done[qid] = true;
bossProgressTick(); // Г2-1: quests-фазы боссов
var _got = ndGoldCredit(reward, 'quest');
var _dqRes = (window.NDC3 && typeof NDC3.onDailyQuest === 'function') ? NDC3.onDailyQuest(_cat.res || 1) : null;
var _dqExtra = (_dqRes && _dqRes.ok) ? (' · +' + _dqRes.res + ' ' + _dqRes.resIcon + ' ' + _dqRes.resName) : '';
showToast('📋 Квест выполнен!', ((ndC3On() && _got < reward) ? '+' + _got + ' из ' + reward + ' 💰 (предел дня)' : '+' + reward + ' 💰') + _dqExtra, 'save');
sfxGoalComplete(); haptic('success');
burstParticles(window.innerWidth/2, 120, 40, { color: '#fbbf24', speed: 8, decay: 0.012, size: 3, shape: 'star', gravity: 0.08 });
saveGameState(); renderStrongholds();
}
var hirePool = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }; // ponytail: пул недели в памяти (санитайзер v8 роняет лишние поля); reload отдаёт полный пул недели
function heroTierKey() {
    var lvl = HERO.level || 1;
    if (lvl <= 3) return 't1';
    if (lvl <= 7) return 't2';
    if (lvl <= 12) return 't3';
    if (lvl <= 17) return 't4';
    if (lvl <= 25) return 't5';
    return 't6';
}
// Фигура героя (вкладка «Герой» и инвентарь): путь (сила/стойкость/ловкость) задаёт силуэт, ранг — ауру и украшения.
// Цвета — только классами/токенами в css/hero-figure.css; градиенты ссылаются на id с префиксом (hfa — аватар, hfp — инвентарь).
function heroFigureKind() { var i = heroPathInfo(); return { '⚔': 'warrior', '🛡': 'guard', '🏹': 'ranger' }[i.icon] || 'wanderer'; }
function hfMirror(d, cls, extra) { return '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/><path class="' + cls + '" d="' + d + '" transform="matrix(-1 0 0 1 120 0)"' + (extra || '') + '/>'; }
function heroFigureParts(kind, tier) {
    var n = parseInt(String(tier).slice(1), 10) || 1, o = '';
    var cape = '<path class="pf pf-cape" d="M44 56 L76 56 C92 110 98 190 112 262 L8 262 C22 190 28 110 44 56 Z"/>' +
        '<path class="pf-line" d="M60 70 L60 262 M46 74 C40 140 30 200 18 258 M74 74 C80 140 90 200 102 258"/>';
    var legs = hfMirror('M61 128 L78 128 L80 176 L77 224 L74 262 L61 262 Z', 'pf pf-legs') + '<path class="pf-line" d="M70 176 L70 214 M50 176 L50 214"/>';
    var boots = hfMirror('M59 254 L76 254 L79 272 L88 280 L88 290 L59 290 Z', 'pf pf-boots') + '<path class="pf-line" d="M62 276 L84 276 M36 276 L58 276"/>';
    var tasset = '<path class="pf pf-tasset" d="M42 122 L78 122 L83 160 L60 172 L37 160 Z"/>';
    var torso = '<path class="pf pf-torso" d="M42 58 C50 52 70 52 78 58 L83 84 L79 112 L76 128 L44 128 L41 112 L37 84 Z"/>' +
        '<path class="pf-line" d="M60 58 L60 124 M46 74 C54 80 66 80 74 74 M45 98 C54 104 66 104 75 98"/>' +
        '<path class="pf pf-belt" d="M42 122 L78 122 L78 130 L42 130 Z"/><circle class="pf-buckle" cx="60" cy="126" r="3.4"/>';
    var arms = hfMirror('M85 70 L99 74 L102 118 L101 150 L91 150 L90 118 Z', 'pf pf-arms') + hfMirror('M88 112 L102 114 L101 140 L90 140 Z', 'pf pf-bracer') +
        hfMirror('M95.5 150.5 m-5.5 0 a5.5 5.5 0 1 0 11 0 a5.5 5.5 0 1 0 -11 0', 'pf pf-hand');
    var pauld = n >= 4 ? hfMirror('M65 55 C78 48 96 52 102 66 C104 78 98 88 88 90 L72 78 Z', 'pf pf-pauld') + hfMirror('M70 60 C80 56 92 58 97 66', 'pf-trim')
        : hfMirror('M65 55 C78 49 95 53 100 66 C102 76 97 85 88 87 L72 77 Z', 'pf pf-pauld');
    var spike = (kind === 'warrior' && n >= 3) ? hfMirror('M92 56 L100 40 L98 60 Z', 'pf pf-spike') : '';
    var neck = '<rect class="pf pf-neck" x="54" y="42" width="12" height="16" rx="3"/>';
    var head, crest = '';
    if (kind === 'guard') {
        head = '<path class="pf pf-head" d="M46 42 L46 12 L74 12 L74 42 L70 50 L50 50 Z"/><path class="pf-slit" d="M50 26 L70 26 L70 31 L50 31 Z M58 14 L62 14 L62 48 L58 48 Z"/><path class="pf-line" d="M46 20 L74 20"/>';
        if (n >= 3) crest = '<path class="pf pf-plume" d="M54 12 L60 2 L66 12 Z"/>';
    } else if (kind === 'ranger') {
        head = '<path class="pf pf-head" d="M43 52 C41 28 49 8 60 2 C71 8 79 28 77 52 L69 46 L51 46 Z"/><path class="pf-slit" d="M51 26 C51 19 69 19 69 26 L68 40 L52 40 Z"/><circle class="pf-eye" cx="55.5" cy="30" r="1.8"/><circle class="pf-eye" cx="64.5" cy="30" r="1.8"/>';
        if (n >= 3) crest = '<path class="pf-trim" d="M46 40 C44 26 50 12 60 6 C70 12 76 26 74 40"/>';
    } else {
        head = '<path class="pf pf-head" d="M47 36 C47 18 53 10 60 10 C67 10 73 18 73 36 L72 46 L66 50 L54 50 L48 46 Z"/><path class="pf-slit" d="M50 30 L70 30 L70 35 L50 35 Z"/><path class="pf-line" d="M60 10 L60 30"/>';
        if (n >= 3) crest = '<path class="pf pf-plume" d="M60 10 C56 -2 66 -6 76 2 C69 3 64 6 62 12 Z"/>';
    }
    var crown = n >= 6 ? '<path class="pf-crown" d="M48 16 L50 5 L55 12 L60 3 L65 12 L70 5 L72 16 Z"/>' : '';
    var amulet = '<path class="pf-chain" d="M50 60 C54 76 66 76 70 60"/><path class="pf pf-amulet" d="M60 72 L65 79 L60 88 L55 79 Z"/>';
    var weapon, shield, rings = '<circle class="pf-ring pf-ring1" cx="101" cy="157" r="3.4"/><circle class="pf-ring pf-ring2" cx="19" cy="157" r="3.4"/>';
    if (kind === 'guard') {
        weapon = '<path class="pf pf-weapon" d="M97 150 L100 150 L100 236 L97 236 Z M93 190 L104 190 L106 206 L102 214 L95 214 L91 206 Z"/>';
        shield = '<path class="pf pf-shield" d="M4 110 L38 110 L38 162 C38 184 24 196 21 200 C18 196 4 184 4 162 Z"/><circle class="pf-buckle" cx="21" cy="146" r="6"/><path class="pf-line" d="M21 112 L21 196 M6 140 L36 140"/>';
    } else if (kind === 'ranger') {
        weapon = '<path class="pf pf-weapon" d="M102 110 C122 146 122 196 102 232 L100 230 C116 194 116 148 100 112 Z"/><path class="pf-line" d="M102 111 L101 231"/>';
        shield = '<path class="pf pf-shield" d="M14 112 L36 112 L36 150 L14 150 Z"/><path class="pf-line" d="M18 116 L18 146 M25 116 L25 146 M32 116 L32 146"/>'; // колчан-наруч
    } else {
        weapon = '<path class="pf pf-weapon" d="M96 160 L101 160 L101 238 L98.5 244 L96 238 Z M88 158 L109 158 L109 164 L88 164 Z"/><path class="pf-line" d="M98.5 166 L98.5 234"/>';
        shield = '<path class="pf pf-shield" d="M8 114 L36 114 L36 160 C36 178 22 190 22 190 C22 190 8 178 8 160 Z"/><circle class="pf-buckle" cx="22" cy="146" r="5"/>';
    }
    return { cape: cape, legs: legs, boots: boots, tasset: tasset, torso: torso, arms: arms, pauld: pauld, spike: spike, neck: neck, head: head, crest: crest, crown: crown, amulet: amulet, weapon: weapon, shield: shield, rings: rings };
}
function heroFigureDefs(pre) {
    return '<defs><linearGradient id="' + pre + '-steel" x1="0" y1="0" x2="1" y2="1"><stop class="hf-s0" offset="0"/><stop class="hf-s1" offset="0.55"/><stop class="hf-s2" offset="1"/></linearGradient>' +
        '<linearGradient id="' + pre + '-cloth" x1="0" y1="0" x2="0" y2="1"><stop class="hf-c0" offset="0"/><stop class="hf-c1" offset="1"/></linearGradient>' +
        '<radialGradient id="' + pre + '-aura" cx="50%" cy="42%" r="60%"><stop class="hf-a0" offset="0"/><stop class="hf-a1" offset="0.6"/><stop class="hf-a2" offset="1"/></radialGradient></defs>';
}
function championSvg(tier, kind) { // аватар: бюст героя в медальоне (viewBox режет фигуру по пояс)
    kind = kind || heroFigureKind();
    var P = heroFigureParts(kind, tier);
    return '<svg class="champion hf hf-av hf-' + kind + ' hf-' + tier + '" data-hf="' + kind + '-' + tier + '" viewBox="6 -2 108 108" aria-hidden="true">' + heroFigureDefs('hfa') +
        '<circle class="hf-halo" cx="60" cy="52" r="56" fill="url(#hfa-aura)"/>' +
        '<g class="champion-breathe">' + P.cape + P.arms + P.weapon + P.torso + P.pauld + P.spike + P.neck + P.amulet + P.crest + P.head + P.crown + P.shield + '</g></svg>';
}
function updateHeroAvatarSprites() {
    var tier = heroTierKey();
    var lvl = HERO.level || 1;
    var evoId = 'evo-' + (lvl >= 15 ? 5 : lvl >= 10 ? 4 : lvl >= 6 ? 3 : lvl >= 3 ? 2 : 1);
    var evoUrl = (typeof art === 'function') ? art(evoId) : '';
    var av = document.getElementById('heroAvatar');
    if (av) {
        var old = av.querySelector('.hero-avatar-img');
        if (old) old.remove(); // DS2.0: пиксельный спрайт больше не лицом игры (в найме остаётся)
        var svg = av.querySelector('.champion'), evoImg = av.querySelector('.hero-evo-img'), kind = heroFigureKind();
        if (evoUrl) {
            if (svg) svg.remove();
            if (!evoImg) {
                av.insertAdjacentHTML('afterbegin', ndArtImg(evoId, 'hero-evo-img'));
            } else if (evoImg.getAttribute('src') !== evoUrl) {
                evoImg.setAttribute('src', evoUrl);
            }
        } else {
            if (evoImg) evoImg.remove();
            if (!svg) {
                av.insertAdjacentHTML('afterbegin', championSvg(tier, kind));
            } else if (svg.getAttribute('data-hf') !== kind + '-' + tier) {
                svg.outerHTML = championSvg(tier, kind);
            }
        }
    }
    var mini = document.getElementById('heroAvatarMini') || document.querySelector('.hero-avatar-mini');
    if (mini) {
        var mImg = mini.querySelector('.hero-evo-mini');
        if (evoUrl) {
            mini.classList.add('has-evo');
            if (!mImg) mini.insertAdjacentHTML('afterbegin', ndArtImg(evoId, 'hero-evo-mini'));
            else if (mImg.getAttribute('src') !== evoUrl) mImg.setAttribute('src', evoUrl);
        } else {
            mini.classList.remove('has-evo');
            if (mImg) mImg.remove();
            if (mini.id === 'heroAvatarMini' && !mini.querySelector('.icn')) {
                mini.innerHTML = '<svg class="icn" aria-hidden="true" style="width:18px;height:18px"><use href="#i-hero"/></svg>';
            }
        }
    }
    if (evoUrl) {
        armPortrait(av,INVENTORY.equipped);
        armPortrait(mini,INVENTORY.equipped);
    } else {
        var ap = av && av.querySelector('.arm-portrait'); if (ap) ap.remove();
        var mp = mini && mini.querySelector('.arm-portrait'); if (mp) mp.remove();
    }
}
function capturedCount() { ensureStrongholdState(); return strongholds.filter(function(s) { return s && s.captured; }).length; }
function applyKingdomAtmosphere(n) {
    try {
        var f = Math.max(0, Math.min(1, (n || 0) / 20)), r = document.documentElement.style;
        r.setProperty('--atmosphere-light', String(Math.round(f * 30)));
        r.setProperty('--light-rays-opacity', (f * 0.35).toFixed(2));
        r.setProperty('--torch-intensity', (0.3 + f * 0.4).toFixed(2));
    } catch (e) {}
}
function updateStrongholdProgress() { applyKingdomAtmosphere(capturedCount()); }
function renderStrongholds() { if (typeof renderCampaign3 === 'function') renderCampaign3(); }
let lastDayReset = null;
var lastWeekReset = getThisMondayKey();
function pluralDays(n) { return n === 1 ? 'день' : (n < 5 ? 'дня' : 'дней'); }
function pluralRu(n, one, few, many) { var m10 = n % 10, m100 = n % 100; if (m10 === 1 && m100 !== 11) return one; if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few; return many; } // QA5-M5
function daysBetween(keyA, keyB) { return Math.round((new Date(keyB) - new Date(keyA)) / 86400000); }



// ===================== ЗАДАЧИ ДНЯ (дедлайн → сундук → призрак) =====================
const TASK_TIERS = {
light:  { icon: '🌿', name: 'Лёгкая',  color: '#34d399', gold: 5,  xp: 20, ghostDays: 2, doneGraceDays: 1 },
normal: { icon: '⚔', name: 'Обычная', color: '#60a5fa', gold: 10, xp: 40, ghostDays: 3, doneGraceDays: 2 },
urgent: { icon: '🔥', name: 'Срочная', color: '#c73e4d', gold: 20, xp: 80, ghostDays: 5, doneGraceDays: 3 }
};
let TASKS = [];
let taskIdCounter = 1;
let selectedTaskTier = 'normal';
let selectedTaskSphere = 'mind'; // кампания 3.0: сфера задачи (по умолчанию Разум)
function updateTaskSphereSelection() {
    var row = document.getElementById('taskSphereRow');
    if (row) row.hidden = !(window.NDC3 && NDC3.enabled()); // выбор сферы виден только при включённой кампании 3.0
    document.querySelectorAll('#taskSphereChips .stat-chip').forEach(function(c) { c.classList.toggle('selected', c.dataset.sphere === selectedTaskSphere); });
}
function findTask(id) { return TASKS.find(function(t) { return t.id === id; }); }
function countGhostTasks() { return TASKS.filter(function(t) { return t.status === 'ghost'; }).length; }
function updateTaskTierSelection() { document.querySelectorAll('#taskTierChips .stat-chip').forEach(function(c) { c.classList.toggle('selected', c.dataset.tier === selectedTaskTier); }); }
function openTaskModal() {
document.getElementById('taskModal').classList.add('show');
var d = getMSKDate();
document.getElementById('taskDeadline').value = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
document.getElementById('taskDeadlineTime').value = '19:00';
updateTaskTierSelection(); updateTaskSphereSelection();
setTimeout(function() { document.getElementById('taskName').focus(); }, 100);
}
function closeTaskModal() {
document.getElementById('taskModal').classList.remove('show');
document.getElementById('taskName').value = '';
selectedTaskTier = 'normal'; selectedTaskSphere = 'mind';
updateTaskTierSelection(); updateTaskSphereSelection();
}
function createTask() {
var name = validDisplayText(document.getElementById('taskName').value, 120);
if (!name) { showToast('⚠ Ошибка', 'Название задачи: добавь буквы или цифры', 'blood'); sfxError(); return; }
var dateVal = document.getElementById('taskDeadline').value;
var timeVal = document.getElementById('taskDeadlineTime').value || '19:00';
var deadline = dateVal ? new Date(dateVal + 'T' + timeVal + ':00').getTime() : null;
if (deadline && isNaN(deadline)) deadline = null;
TASKS.unshift({ id: taskIdCounter++, name: name, tier: selectedTaskTier, deadline: deadline, status: 'active', createdAt: Date.now(), doneAt: null, ghostSince: null });
if (window.NDC3 && NDC3.enabled()) TASKS[0].sphere = selectedTaskSphere; // кампания 3.0: задача идёт герою своей сферы
closeTaskModal(); renderTasks(); renderDashboard(); saveGameState();
sfxForge(); haptic('medium');
showToast('📋 Задача поставлена', TASK_TIERS[selectedTaskTier].name + ': ' + name, 'save');
}
function completeTask(id) {
var t = findTask(id);
if (!t || t.status !== 'active') return;
t.status = 'done'; t.doneAt = Date.now();
if (t.name.indexOf('🔥 Восстание:') !== 0) ndC3Pend('onDeed', { kind: 'task', sphere: t.sphere }); // кампания 3.0: ОД герою сферы задачи
HERO.lastActiveDay = getMSKDayKey(); // #19: активность дня
sfxGoalComplete(); haptic('success');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 60, { color: '#fbbf24', speed: 10, decay: 0.01, size: 3, shape: 'star', gravity: 0.08 });
showToast('✅ Сделано!', 'Открой сундук: +💰 или +XP', 'crit');
hintOnce('claim_xor', 'Сундук — выбор взаимоисключающий: 💰 ИЛИ ✨. Что не выбрал — сгорает.'); // QA5-L3
renderTasks(); renderDashboard(); saveGameState();
}
function claimTaskChest(id, choice) {
var t = findTask(id);
if (!t || t.status !== 'done') return;
var tier = TASK_TIERS[t.tier] || TASK_TIERS.normal;
var _fl = dayFlags();
var _capped = _fl.chests >= TASK_CHEST_DAILY_CAP;
_fl.chests++;
if (_capped) { // Ф0.2: лимит наград дня исчерпан — сундук даёт только XP
choice = 'xp';
showToast('📦 Лимит наград дня', 'Больше ' + TASK_CHEST_DAILY_CAP + ' сундуков в сутки дают только XP', 'blood');
}
if (choice === 'gold') {
var _cg = ndGoldCredit(tier.gold, 'chest');
showToast('🎁 Сундук открыт', (ndC3On() && _cg < tier.gold) ? '+' + _cg + ' из ' + tier.gold + ' 💰 (предел дня)' : '+' + tier.gold + ' 💰 в казну', 'save');
sfxEquip();
} else {
addXpReward(tier.xp);
showToast('🎁 Сундук открыт', '+' + tier.xp + ' XP', 'save');
sfxCrit();
}
dqProgress('quest');
haptic('success');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 80, { color: choice === 'gold' ? '#fbbf24' : '#c084fc', speed: 11, decay: 0.009, size: 4, shape: 'star', gravity: 0.1 });
t.status = 'chest_open';
renderDashboard(); updateHeroUI(); saveGameState();
}
function deleteTask(id) {
var t = findTask(id);
if (!t) return;
dungeonConfirm('🗑 Удалить задачу?', '«' + esc(t.name) + '» исчезнет без следа.').then(function(ok) {
if (!ok) return;
TASKS = TASKS.filter(function(x) { return x.id !== id; });
renderTasks(); renderDashboard(); saveGameState();
});
}
function expireGhostTasks(yesterdayKey) {
var changed = false;
var newGhosts = 0, ghostSph = { body: 0, mind: 0, spirit: 0, ties: 0 };
var ghostFree = !!(holidayBonus() && holidayBonus().ghostsFree); // #8: Хэллоуин — призраки праздникуют (C3: событие ghostfree удалено)
TASKS.forEach(function(t) {
var tier = TASK_TIERS[t.tier] || TASK_TIERS.normal;
var dlDay = t.deadline ? getMSKDayKey(t.deadline) : yesterdayKey;
if (t.status === 'active' && dlDay <= yesterdayKey) {
t.status = 'ghost'; t.ghostSince = Date.now(); newGhosts++; changed = true;
ghostSph[(t.sphere && ghostSph[t.sphere] !== undefined) ? t.sphere : 'mind']++; // кампания 3.0: просрочка идёт фракции сферы задачи
} else if (t.status === 'done' && t.doneAt) {
if (daysBetween(getMSKDayKey(t.doneAt), yesterdayKey) >= tier.doneGraceDays) {
var half = Math.floor(tier.gold / 2);
goldGain(half, 'autochest');
t.status = 'chest_open'; changed = true;
showToast('📦 Сундук открыт сам', '«' + t.name + '»: +' + half + ' 💰 (не выбрал сам)', 'save');
}
} else if (t.status === 'ghost' && t.ghostSince) {
if (daysBetween(getMSKDayKey(t.ghostSince), yesterdayKey) >= tier.ghostDays) {
t.status = 'gone'; changed = true;
showToast('👻 Призрак ушёл', '«' + t.name + '» растворилась во тьме', 'blood');
}
}
});
TASKS = TASKS.filter(function(t) { return t.status !== 'gone' && t.status !== 'chest_open'; });
if (newGhosts > 0) ndC3Pend('onTaskOverdue', [ghostSph.body, ghostSph.mind, ghostSph.spirit, ghostSph.ties]); // кампания 3.0: просрочка = тень фракции сферы задачи
if (ghostFree) return { ghostNights: 0, free: true }; // «Духи дремлют»: переходы и уходы работают, списаний нет
var ghostNights = 0;
TASKS.forEach(function(t) { if (t.status === 'ghost') ghostNights++; });
if (ghostNights > 0) {
var p = Math.min(5, ghostNights); // кап 5💰/ночь — анти-спираль (BALANCE круг 7)
ndGold(-p);
showToast('👻 Призраки ночью', '−' + p + ' 💰 (' + ghostNights + ' ' + pluralRu(ghostNights, 'призрак', 'призрака', 'призраков') + ' · кап 5)', 'blood');
}
if (changed || newGhosts > 0 || ghostNights > 0) { renderTasks(); renderDashboard(); updateHeroUI(); saveSoon(); }
return { ghostNights: ghostNights, free: false };
}
function taskCard(t) {
var tier = TASK_TIERS[t.tier] || TASK_TIERS.normal;
var todayKey = getMSKDayKey();
var overdue = t.status === 'active' && t.deadline && getMSKDayKey(t.deadline) < todayKey;
var dl = t.deadline ? new Date(t.deadline).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'без срока';
var cls = t.status === 'ghost' ? 'ghost' : t.status === 'done' ? 'done' : overdue ? 'overdue' : '';
var actions;
if (t.status === 'active') {
actions = '<button class="task-btn primary" data-action="complete-task" data-id="' + t.id + '" title="Выполнено">✓</button>' +
'<button class="task-btn del" data-action="delete-task" data-id="' + t.id + '" title="Удалить"><svg class="icn" aria-hidden="true"><use href="#i-trash"/></svg></button>';
} else if (t.status === 'done') {
var _gl = ndDeedGoldLeft();
var _gbtn = _gl <= 0
    ? '<button class="task-btn gold" data-action="claim-task-gold" data-id="' + t.id + '" disabled title="Предел золота из дел (10/день) исчерпан — возьми ✨ XP">💰 лимит</button>'
    : '<button class="task-btn gold" data-action="claim-task-gold" data-id="' + t.id + '"' + (_gl < tier.gold ? ' title="Остаток предела дня: +' + _gl + ' из ' + tier.gold + ' 💰"' : '') + '>💰 +' + Math.min(tier.gold, _gl) + '</button>';
actions = _gbtn +
'<button class="task-btn xp" data-action="claim-task-xp" data-id="' + t.id + '">✨ +' + tier.xp + '</button>' +
'<button class="task-btn del" data-action="delete-task" data-id="' + t.id + '" title="Удалить"><svg class="icn" aria-hidden="true"><use href="#i-trash"/></svg></button>';
} else {
var left = Math.max(0, tier.ghostDays - daysBetween(getMSKDayKey(t.ghostSince), todayKey));
actions = '<span class="task-ghost-info">ещё ' + left + ' ' + pluralDays(left) + '</span>' +
'<button class="task-btn del" data-action="delete-task" data-id="' + t.id + '">✕</button>';
}
var _soon = t.status === 'active' && t.deadline && !overdue && (t.deadline - Date.now()) < 6 * 3600000;
return '<div class="task-card ' + cls + '" style="--tier-color:' + tier.color + '">' +
'<div class="task-tier">' + tier.icon + '</div>' +
'<div class="task-body"><div class="task-name">' + esc(t.name) + '</div>' +
'<div class="task-meta"><svg class="icn" aria-hidden="true"><use href="#i-timer"/></svg> ' + dl + ' · 💰' + tier.gold + ' / ✨' + tier.xp + (overdue ? ' · <b style="color:var(--blood-bright)">просрочена!</b>' : (_soon ? ' · <span class="task-deadline-soon">срок скоро</span>' : '')) + '</div></div>' +
'<div class="task-actions">' + actions + '</div>' +
'</div>';
}
function renderTasks() {
var activeEl = document.getElementById('tasksActive');
var goneEl = document.getElementById('tasksGone');
if (!activeEl) return;
var active = TASKS.filter(function(t) { return t.status === 'active' || t.status === 'done'; });
var ghosts = TASKS.filter(function(t) { return t.status === 'ghost'; });
activeEl.innerHTML = active.length === 0 ? '<div class="empty-state">Задач нет. Жми «📋 Задача».</div>' : active.map(taskCard).join('');
goneEl.innerHTML = ghosts.length === 0 ? '' : '<div class="ghosts-title"><svg class="icn" aria-hidden="true"><use href="#i-ghost"/></svg> Призраки просроченных (−1 💰 за ночь, пока не изгонишь делом или ✕)</div>' + ghosts.map(taskCard).join('');
}
function getMSKDayKey(ts) {
const d = getMSKDate(ts);
return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}
let xpHistory = [];
function recordXpEvent(amount) {
const todayKey = getMSKDayKey();
if (xpHistory.length === 0 || xpHistory[xpHistory.length - 1].date !== todayKey) {
xpHistory.push({ date: todayKey, xp: 0 });
}
xpHistory[xpHistory.length - 1].xp += amount;
if (xpHistory.length > 90) xpHistory = xpHistory.slice(-90);
}
function renderStatsView() {
const container = document.getElementById('statsContent');
if (!container) return;
const last7 = xpHistory.slice(-7);
while (last7.length < 7) { last7.unshift({ date: '—', xp: 0 }); }
const maxXp = Math.max(1, ...last7.map(d => d.xp));
let totalXp7 = last7.reduce((a, d) => a + d.xp, 0);
let totalCompletions = FORGED.reduce((a, c) => a + (c.totalCompletions || 0), 0);
let avgDaily = totalXp7 > 0 ? Math.round(totalXp7 / 7) : 0;
var streakHeatmap = buildStreakHeatmap();

var achievements = buildAchievements();
container.innerHTML =
'<div class="st-kpi-grid">' +
'<div class="st-kpi"><div class="st-kpi-label">Всего XP</div><div class="st-kpi-val">' + HERO.totalXp.toLocaleString() + '</div></div>' +
'<div class="st-kpi"><div class="st-kpi-label">XP за 7 дней</div><div class="st-kpi-val">' + totalXp7.toLocaleString() + '</div></div>' +
'<div class="st-kpi"><div class="st-kpi-label">Среднее XP/день</div><div class="st-kpi-val">' + avgDaily.toLocaleString() + '</div></div>' +
'<div class="st-kpi"><div class="st-kpi-label">Выполнений</div><div class="st-kpi-val">' + totalCompletions + '</div></div>' +
'</div>' +
(ndC3On() && window.NDC3 && typeof NDC3.warChronicleHtml === 'function' ? NDC3.warChronicleHtml(FORGED) : '') +
'<div class="st-panel">' +
'<div class="st-panel-title">XP за последние 7 дней</div>' +
stAreaChart(last7, maxXp) +
(totalXp7 === 0 ? '<div class="st-empty">' + ndIcon('flame') + '<span>За последнюю неделю XP нет. Выполни карточку — столбики поднимутся.</span></div>' : '') +
'</div>' +
'<div class="st-panel">' +
'<div class="st-panel-title">Тепловая карта стриков (последние 8 недель)</div>' +
streakHeatmap +
(xpHistory.length === 0 ? '<div class="st-empty">' + ndIcon('check') + '<span>Каждый день с выполнением закрасит клетку — собери непрерывную цепь.</span></div>' : '') +
'</div>' +

achievements +
'<div class="st-panel">' +
'<div class="st-panel-title">Карточки по рангам</div>' +
'<div style="display: flex; flex-wrap: wrap; gap: 8px;">' +
RANK_PROGRESSION.map(function(r) {
var count = FORGED.filter(function(c) { return c.rank === r; }).length;
if (count === 0) return '';
var rc = getRankColorInfo(r);
return '<div class="st-rank-chip" style="--rc-bg:' + rc.bg + '; --rc-border:' + rc.color + '40; --rc-color:' + rc.color + '"><b>' + r + '</b> × ' + count + '</div>';
}).join('') +
(FORGED.length === 0 ? '<div style="color: var(--text-dim); font-size: 12px;">Пока нет карточек</div>' : '') +
'</div></div>' +
renderCardHeatmap() +
renderSphereRadar() +
renderInsights();
}
function stAreaChart(days, maxXp) { // DS2.0 (волна V2): SVG-столбчатый график XP с сеткой и рамкой
    var W = 340, H = 170, padB = 22, padT = 18, n = days.length;
    var innerH = H - padB - padT;
    var bw = W / n;
    var grid = '';
    for (var gi = 1; gi <= 3; gi++) {
        var gy = padT + innerH - (innerH * gi / 3);
        grid += '<line class="st-gridline" x1="0" y1="' + gy + '" x2="' + W + '" y2="' + gy + '"/>';
    }
    var bars = days.map(function(d, i) {
        var h = Math.max(2, (d.xp / maxXp) * innerH);
        var x = i * bw + bw * 0.18, w = bw * 0.64, y = padT + innerH - h;
        var dayLabel = d.date !== '—' ? d.date.slice(8) : '—';
        return '<rect class="st-bar" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3"><title>' + (d.date !== '—' ? d.date : '') + ': ' + d.xp + ' XP</title></rect>' +
        (d.xp > 0 ? '<text class="st-bar-val" x="' + (i * bw + bw / 2) + '" y="' + (y - 4) + '" text-anchor="middle">' + d.xp + '</text>' : '') +
        '<text class="st-bar-label" x="' + (i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + dayLabel + '</text>';
    }).join('');
    return '<svg class="st-chart" viewBox="0 0 ' + W + ' ' + H + '" style="display:block;width:100%;height:auto" role="img" aria-label="XP за 7 дней">' +
    '<defs><linearGradient id="stBarGrad" x1="0" y1="1" x2="0" y2="0">' +
    '<stop offset="0" stop-color="#8a6d1f"/><stop offset="1" stop-color="#f4c896"/></linearGradient></defs>' +
    grid + bars + '</svg>';
}
function buildStreakHeatmap() {
var days = [];
for (var i = 55; i >= 0; i--) {
var key = getMSKDayKey(Date.now() - i * 86400000);
var xpDay = xpHistory.find(function(h) { return h.date === key; });
var count = xpDay ? xpDay.xp : 0;
var lvl = count === 0 ? 0 : count < 20 ? 1 : count < 50 ? 2 : count < 100 ? 3 : 4;
days.push('<div class="hm-cell l' + lvl + '" title="' + key + ': ' + count + ' XP"></div>');
}
var html = '<div class="hm-grid">';
days.forEach(function(d) { html += d; });
html += '</div>';
html += '<div class="hm-legend"><span>Меньше</span>';
[0, 1, 2, 3, 4].forEach(function(l) { html += '<i class="hm-cell l' + l + '"></i>'; });
html += '<span>Больше</span></div>';
return html;
}
function buildAchievements() {
var totalCompletions = FORGED.reduce(function(a, c) { return a + (c.totalCompletions || 0); }, 0);
var cardsN = FORGED.length;
var goalsDoneN = GOALS.filter(function(g) { return g.completed; }).length;
var rankReached = function(minRank) {
var mi = RANK_PROGRESSION.indexOf(minRank);
return FORGED.some(function(c) { return RANK_PROGRESSION.indexOf(c.rank) >= mi; });
};
var bestStreakN = FORGED.reduce(function(m, c) { return Math.max(m, c.streak || 0); }, 0);
var equippedN = Object.values(INVENTORY.equipped).filter(function(e) { return e; }).length;
var captured = capturedCount();
var fmt = function(n) { return n.toLocaleString('ru-RU'); };
var all = [
{ art: 'anvil', tone: 'iron', name: 'Первая ковка', desc: 'Выковать первую карточку', cur: Math.min(cardsN, 1), max: 1 },
{ art: 'bookshelf', tone: 'iron', name: 'Коллекционер', desc: 'Карточек в колоде', cur: cardsN, max: 10 },
{ art: 'book-pile', tone: 'steel', name: 'Архивариус', desc: 'Карточек в колоде', cur: cardsN, max: 25 },
{ art: 'bordered-shield', tone: 'steel', name: 'Воин', desc: 'Карточка ранга B', cur: rankReached('B') ? 1 : 0, max: 1 },
{ art: 'crossed-swords', tone: 'arcane', name: 'Мастер', desc: 'Карточка ранга A', cur: rankReached('A') ? 1 : 0, max: 1 },
{ art: 'crown', tone: 'gilded', name: 'Легенда', desc: 'Карточка ранга S', cur: rankReached('S') ? 1 : 0, max: 1 },
{ art: 'boots', tone: 'iron', name: 'Искатель', desc: 'Уровень героя', cur: HERO.level, max: 5 },
{ art: 'visored-helm', tone: 'steel', name: 'Страж', desc: 'Уровень героя', cur: HERO.level, max: 10 },
{ art: 'imperial-crown', tone: 'arcane', name: 'Архонт', desc: 'Уровень героя', cur: HERO.level, max: 15 },
{ art: 'sparkles', tone: 'iron', name: 'Первая тысяча', desc: 'Набрать XP', cur: HERO.totalXp, max: 1000 },
{ art: 'cut-diamond', tone: 'steel', name: 'Десять тысяч', desc: 'Набрать XP', cur: HERO.totalXp, max: 10000 },
{ art: 'star-medal', tone: 'gilded', name: 'Сто тысяч', desc: 'Набрать XP', cur: HERO.totalXp, max: 100000 },
{ art: 'chest-armor', tone: 'steel', name: 'Полный комплект', desc: 'Слотов экипировки', cur: equippedN, max: 9 },
{ art: 'castle', tone: 'arcane', name: 'Полкоролевства', desc: 'Узлов под твоим флагом на карте', cur: (window.NDC3 && NDC3.getState && NDC3.getState()) ? (NDC3.getState().own.split('1').length - 1) : 0, max: 15 },
{ art: 'laurels', tone: 'gilded', name: 'Владыка Королевства', desc: 'Победить все логова пороков на карте', cur: (window.NDC3 && NDC3.getState && NDC3.getState() && window.NeuroDeckC3Model) ? (5 - NeuroDeckC3Model.lairsLeft(NDC3.getState())) : 0, max: 5 },
{ art: 'flame', tone: 'iron', name: 'Неделя дисциплины', desc: 'Стрик на карточке', cur: bestStreakN, max: 7 },
{ art: 'fire-ring', tone: 'arcane', name: 'Месяц железа', desc: 'Стрик на карточке', cur: bestStreakN, max: 30 },
{ art: 'trophy-cup', tone: 'steel', name: 'Сотня', desc: 'Выполнений карточек', cur: totalCompletions, max: 100 }
];
var unlocked = all.filter(function(a) { return a.cur >= a.max; }).length;
var html = '<div class="ach-wrap">';
var crowns = (season && season.crownBonus) || 0;
html += '<div class="ach-head"><div class="ach-title">' + ndIcon('medal') + ' Галерея трофеев</div><div class="ach-count">' + unlocked + '/' + all.length + (crowns > 0 ? ' · 👑 ' + crowns + ' (+2% налогов)' : '') + '</div></div>';
html += '<div class="ach-overall"><div class="ach-overall-fill" style="width:' + Math.round(unlocked / all.length * 100) + '%;"></div></div>';
html += '<div class="ach-grid">';
all.forEach(function(a) {
var done = a.cur >= a.max;
var pct = Math.min(100, Math.round(a.cur / a.max * 100));
html += '<div class="ach-card' + (done ? ' unlocked' : '') + '" title="' + esc(a.name) + ' — ' + esc(a.desc) + (a.max > 1 ? ' (' + fmt(Math.min(a.cur, a.max)) + ' / ' + fmt(a.max) + ')' : '') + '">' +
'<div class="ach-icon">' + ndMedal(a.art, done ? a.tone : 'iron') + '</div>' +
'<div class="ach-name">' + a.name + '</div>' +
'<div class="ach-desc">' + a.desc + '</div>' +
(a.max > 1
? '<div class="ach-prog"><div class="ach-prog-fill" style="width:' + pct + '%;"></div></div><div class="ach-prog-text">' + fmt(Math.min(a.cur, a.max)) + ' / ' + fmt(a.max) + '</div>'
: '<div class="ach-prog-text">' + (done ? 'получено' : 'не получено') + '</div>') +
'</div>';
});
html += '</div></div>';
return html;
}
function exportJson() {
try {
var data = buildSyncData();
data.exportedAt = new Date().toISOString();
var json = JSON.stringify(data, null, 2);
var blob = new Blob([json], { type: 'application/json' });
var url = URL.createObjectURL(blob);
var a = document.createElement('a');
a.href = url;
a.download = 'neurodeck-export-' + new Date().toISOString().split('T')[0] + '.json';
a.click();
URL.revokeObjectURL(url);
showToast('📋 JSON экспортирован', 'Файл загружен');
} catch (e) { showToast('⚠ Ошибка', 'Не удалось экспортировать', 'blood'); }
}
var bloodOath = null;
var BLOOD_OATH_REQUIRED = 5;
var BLOOD_OATH_BONUS_XP = 500;

function checkBloodOath() {
    var msk = new Date(Date.now() + 3 * 3600000);
    var dayOfWeek = msk.getUTCDay();
    if (bloodOath && bloodOath.status === 'active') return;
    if (dayOfWeek !== 1) return;
    if (FORGED.length === 0) return;
    var lastAssignMonday = bloodOath ? bloodOath.assignedMonday : null;
    var thisMonday = getMSKDayKey();
    if (lastAssignMonday === thisMonday) return;
    assignBloodOath();
}

function getThisMondayKey() {
    var now = new Date();
    var msk = new Date(now.getTime() + 3 * 3600000);
    var day = msk.getUTCDay();
    var diff = day === 0 ? 6 : day - 1;
    msk.setUTCDate(msk.getUTCDate() - diff);
    return msk.getUTCFullYear() + '-' + String(msk.getUTCMonth()+1).padStart(2,'0') + '-' + String(msk.getUTCDate()).padStart(2,'0');
}

function assignBloodOath() {
    if (FORGED.length === 0) return;
    var S = ndSched();
    var eligible = FORGED.filter(function(c) { return !c.trad && (!c.lastCompletedAt || getMSKDayKey(c.lastCompletedAt) !== getMSKDayKey()); });
    if (eligible.length === 0) eligible = FORGED.filter(function(c) { return !c.trad; });
    if (eligible.length === 0) return;
    var dailyOnly = S ? eligible.filter(function(c) { return S.isDaily(c); }) : eligible;
    if (dailyOnly.length > 0) eligible = dailyOnly;
    var card = eligible[ndHashStr('oath|' + getThisMondayKey()) % eligible.length];
    bloodOath = {
        cardId: card.id,
        cardName: card.name,
        streak: 0,
        requiredDays: BLOOD_OATH_REQUIRED,
        status: 'active',
        assignedMonday: getThisMondayKey(),
        lastCompletedDay: null
    };
    sfxForge(); haptic('heavy');
    burstParticles(window.innerWidth / 2, window.innerHeight / 3, 80, { color: '#c73e4d', speed: 8, decay: 0.012, size: 3, shape: 'spark', gravity: 0.05 });
    screenShake(8, 600);
    showToast('🩸 КЛЯТВА НА КРОВИ', '«' + card.name + '» выбрана! 5 дней без пропусков или карточка будет уничтожена.', 'blood');
    spiritSay('«Кровь запечатала контракт. ' + card.name + '... 5 дней. Ни единого провала.»');
    renderCards();
    saveGameState();
}

function onBloodOathComplete(cardId) {
    if (!bloodOath || bloodOath.status !== 'active' || bloodOath.cardId !== cardId) return;
    var todayKey = getMSKDayKey();
    if (bloodOath.lastCompletedDay === todayKey) return;
    bloodOath.lastCompletedDay = todayKey;
    bloodOath.streak++;
    if (bloodOath.streak >= bloodOath.requiredDays) {
        completeBloodOath();
    } else {
        showToast('🩸 Клятва: ' + bloodOath.streak + '/' + bloodOath.requiredDays, '«' + bloodOath.cardName + '» — держись!', 'blood');
        sfxEquip(); haptic('medium');
    }
    saveGameState();
}

function onBloodOathSkip(cardId) {
    if (!bloodOath || bloodOath.status !== 'active' || bloodOath.cardId !== cardId) return;
    failBloodOath('Ты сорвался! Клятва нарушена.');
}

function checkBloodOathDaily() {
    if (!bloodOath || bloodOath.status !== 'active') return;
    var todayKey = getMSKDayKey();
    var card = findCard(bloodOath.cardId);
    if (!card) { bloodOath = null; return; }
    var cardDoneToday = card.lastCompletedAt && getMSKDayKey(card.lastCompletedAt) === todayKey;
    if (!cardDoneToday) {
        // Аудит 2026-10-02: сверка идёт со ВЧЕРАШНИМ днём (lastDayReset уже = сегодня к моменту вызова из checkDailyReset)
        var yesterdayKey = getMSKDayKey(Date.now() - 86400000);
        if (typeof NeuroDeckSchedule === 'object' && NeuroDeckSchedule && card.schedule &&
            !NeuroDeckSchedule.isRequiredForOath(card, yesterdayKey, (typeof HERO !== 'undefined' && HERO && HERO.cardHistory) || null)) {
            return;
        }
        if (typeof NDC3 === 'object' && NDC3 && typeof NDC3.isProtectedDay === 'function' && NDC3.isProtectedDay(yesterdayKey)) {
            return; // Ф9: объявленный отдых или лазарет защищают Клятву на крови
        }
        var cardDoneLastDay = bloodOath.lastCompletedDay === yesterdayKey;
        if (!cardDoneLastDay) {
            failBloodOath('Карточка клятвы не была выполнена! Контракт нарушен.');
        }
    }
}

function failBloodOath(reason) {
    if (!bloodOath) return;
    var card = findCard(bloodOath.cardId);
    var cardName = bloodOath.cardName;
    if (card) {
        FORGED = FORGED.filter(function(c) { return c.id !== bloodOath.cardId; });
    }
    bloodOath.status = 'failed';
    spawnBloodRain(40);
    screenShake(20, 1000);
    sfxFail(); haptic('error');
    burstParticles(window.innerWidth / 2, window.innerHeight / 2, 100, { color: '#c73e4d', speed: 10, decay: 0.01, size: 4, shape: 'spark', gravity: 0.15 });
    showToast('🩸 КЛЯТВА ПРОВАЛЕНА', cardName + ' — уничтожена. ' + reason, 'blood');
    spiritSay('«Кровь пролита впустую... «' + cardName + '» больше не существует. Пусть это станет уроком.»');
    bloodOath = null;
    renderCards();
    saveGameState();
}

function completeBloodOath() {
    if (!bloodOath) return;
    var cardName = bloodOath.cardName;
    var card = findCard(bloodOath.cardId);
    var reward = BLOOD_OATH_BONUS_XP * ((RANK_PROGRESSION.indexOf(card && card.rank) + 1) || 1);
    bloodOath.status = 'completed';
    addXpReward(reward);
    var _c3o = (window.NDC3 && typeof NDC3.onBloodOathComplete === 'function') ? NDC3.onBloodOathComplete(card && card.stat) : null;
    var _oExtra = (_c3o && _c3o.ok) ? (' · +' + _c3o.res + ' ' + _c3o.resIcon + (_c3o.cleared > 0 ? ' · тени сняты' : '') + (_c3o.drop > 0 ? ' · логово −' + _c3o.drop : '')) : '';
    sfxBossDefeated(); haptic('success');
    burstParticles(window.innerWidth / 2, window.innerHeight / 2, 150, { color: '#fbbf24', speed: 12, decay: 0.008, size: 4, shape: 'star', gravity: 0.08, life: 1.3 });
    burstParticles(window.innerWidth / 2, window.innerHeight / 2, 80, { color: '#c73e4d', speed: 8, decay: 0.01, size: 3, shape: 'spark', gravity: 0.05 });
    screenShake(12, 600);
    showToast('🩸⚠️ КЛЯТВА ВЫПОЛНЕНА!', '+' + reward + ' XP' + _oExtra + '! «' + cardName + '» — ты выстоял!', 'crit');
    spiritSay('«Кровь высохла на клинке. Ты прошёл испытание. ' + cardName + ' — теперь это часть твоей сути.»');
    bloodOath = null;
     saveGameState();
}

function showReturnScreen() {
    var now = Date.now();
    var last = HERO.lastSessionAt || now;
    var gapMs = now - last;
    var gapDays = Math.floor(gapMs / 86400000);
    if (gapDays < 1) return;
    HERO.lastSessionAt = now;
    var phaseLabel = ndT('💰 Казна: ' + (HERO.gold || 0) + ' · 🏰 Твердыни: ' + capturedCount() + '/20', 'ret');
    var todayKey = getMSKDayKey();
    var S = ndSched();
    var plannedToday = S ? FORGED.filter(function(c) { return !c.trad && S.isPlannedToday(c, todayKey, HERO.cardHistory); }) : FORGED.filter(function(c) { return !c.trad; });
    var doneToday = plannedToday.filter(function(c) { return c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === todayKey; }).length;
    var oathInfo = bloodOath && bloodOath.status === 'active' ? '🩸 Клятва: ' + bloodOath.streak + '/' + bloodOath.requiredDays + ' дней' : '🩸 Клятва: не активна';
    var failedGoals = GOALS.filter(function(g) { return g.failed && g.lastStepAt && (now - g.lastStepAt) < gapMs + 86400000; }).length;
    var completionRate = '—';
    var historyKeys = Object.keys(HERO.cardHistory || {});
    if (historyKeys.length > 0) {
        var recent = historyKeys.slice(-7);
        var totalDone = 0, totalPossible = 0;
        recent.forEach(function(k) {
            var dayData = HERO.cardHistory[k];
            if (dayData) totalDone += Object.values(dayData).filter(function(v) { return v; }).length;
        });
        if (S && FORGED.length) {
            FORGED.forEach(function(c) { if (!c.trad) totalPossible += S.expectedInDays(c, recent); });
        } else {
            totalPossible = recent.length * (FORGED.filter(function(c) { return !c.trad; }).length || 1);
        }
        completionRate = totalPossible > 0 ? Math.min(100, Math.round(totalDone / totalPossible * 100)) + '%' : '—';
    }
    var cb = (window.NDC3 && typeof NDC3.comeback === 'function') ? NDC3.comeback() : null;
    var comebackOn = gapDays >= 3 || !!(cb && cb.active);
    var townsTxt = cb ? (' · города <b>' + cb.towns + '/4</b> целы') : '';
    var comebackBox = comebackOn ? '<div class="c3-comeback">⚡ Возвращение: первое дело сегодня даст <b>×2 хода</b>' + townsTxt + '</div>' : '';
    var lossLine = failedGoals > 0 ? '<div class="ret-loss">Просрочено целей: ' + failedGoals + '</div>' : '';
    var html = '<div class="ret-body">' +
        ndArtImg('scene-comeback', 'return-scene-img') +
        '<div class="ret-title">📅 Пауза ' + gapDays + ' ' + (gapDays === 1 ? 'день' : gapDays < 5 ? 'дня' : 'дней') + '</div>' +
        comebackBox +
        '<div>📊 <b>Положение:</b> ' + phaseLabel + '</div>' +
        '<div>📖 <b>Сегодня:</b> ' + doneToday + '/' + plannedToday.length + ' карточек · за неделю: ' + completionRate + '</div>' +
        '<div>' + oathInfo + '</div>' +
        lossLine +
        '<div class="ret-cta"><button class="demo-btn primary" data-action="return-go-deck">' + (comebackOn ? '⚔ 5 минут: 1 карточка → ×2 хода' : '⚔ План на 5 минут: одна карточка') + '</button></div>' +
        '<div class="ret-sub">' + ndT('Потом: задачи и карта Королевства.', 'ret2') + '</div>' +
        '</div>';
    var modal = document.getElementById('returnModal');
    if (modal) {
        modal.querySelector('.modal-body').innerHTML = html;
        modal.classList.add('show');
    }
    saveSoon();
}
function closeReturnModal() { document.getElementById('returnModal').classList.remove('show'); }

function toggleHelp(e) {
    if (e) e.stopPropagation();
    var btn = (e && e.currentTarget) || document.querySelector('[data-action="toggle-help"]');
    if (tooltipEl && tooltipEl.classList.contains('show') && btn && btn.dataset.helpOpen === '1') {
        hideTextTooltip();
        if (btn) { btn.dataset.helpOpen = '0'; btn.classList.remove('active'); }
        return;
    }
    if (btn && btn.getBoundingClientRect) {
        var r = btn.getBoundingClientRect();
        showTextTooltip(
            '📖 Награды и риски',
            'Что получишь и чем рискуешь',
            [
                '✅ За выполнение: +15 XP, +1 💰, +1 очко атрибута',
                '✅ За ранг-ап: карточка растёт, +1 очко атрибута, +1 к побегу',
                '⚠️ За пропуск: −1 💰 и стрик сбрасывается',
                '🔥 Стрик: каждый день делает карточку сильнее (макс ×2)',
                ndT('💰 Золото трать на Твердыни: постройки и наём армии', 'h1'),
                ndT('🏰 Каждая захваченная твердыня платит золото каждый день', 'h2')
            ],
            { color: '#fbbf24', rect: r }
        );
        btn.dataset.helpOpen = '1';
        btn.classList.add('active');
        setTimeout(function() {
            document.addEventListener('click', function closeHelp(ev) {
                if (!ev.target.closest('[data-action="toggle-help"]') && !ev.target.closest('#tooltip')) {
                    hideTextTooltip();
                    if (btn) { btn.dataset.helpOpen = '0'; btn.classList.remove('active'); }
                    document.removeEventListener('click', closeHelp);
                }
            });
        }, 50);
    } else {
        showTextTooltip(
            '📖 Награды и риски',
            'Что получишь и чем рискуешь',
            [
                '✅ За выполнение: +15 XP, +1 💰, +1 очко атрибута',
                '✅ За ранг-ап: +1 очко атрибута, +1 к побегу',
                '⚠️ За пропуск: −1 💰 и стрик сбрасывается',
                '🔥 Стрик: каждый день делает карточку сильнее (макс ×2)',
                ndT('💰 Золото — крепи Твердыни. 🏰 Налог платят ежедневно.', 'h3')
            ],
            null
        );
    }
}

var POMODORO_SECS = 25 * 60; // #65: помодоро 25:00 — таймер в сейве, переживает reload
// Ф0.5 (аудит 2026-10-03): флаги помодоро живут в сейве (HERO.pomodoro), не в localStorage —
// чистка site data / старых ключей таймера больше не сбрасывает кап «1 награда/карта/день».
function pomodoroState() {
    if (!HERO.pomodoro || typeof HERO.pomodoro !== 'object') HERO.pomodoro = { active: {}, done: {} };
    if (!HERO.pomodoro.active || typeof HERO.pomodoro.active !== 'object') HERO.pomodoro.active = {};
    if (!HERO.pomodoro.done || typeof HERO.pomodoro.done !== 'object') HERO.pomodoro.done = {};
    return HERO.pomodoro;
}
function activePomodoro() {
    var st = pomodoroState(), latest = null, dirty = false;
    Object.keys(st.active).forEach(function(id) {
        var end = st.active[id];
        if (!Number.isFinite(end) || end <= Date.now()) { delete st.active[id]; dirty = true; return; } // истёкший таймер снимаем (награда — в тике ниже)
        var card = findCard(parseInt(id, 10));
        if (!card) { delete st.active[id]; dirty = true; return; } // карточка удалена — таймер мусор
        if (!latest || end > latest.end) latest = { id: card.id, name: card.name, end: end };
    });
    if (dirty) saveSoon();
    return latest;
}
function togglePomodoro(id) { // #65: клик = старт/перезапуск/отмена; награда +5 XP кап 1/карта/день
    var card = findCard(id);
    if (!card) return;
    var st = pomodoroState(), dk = id + '_' + getMSKDayKey();
    if (st.active[id]) { delete st.active[id]; saveGameState(); showToast('⏱ Помодоро отменён', '«' + esc(card.name) + '»', 'blood'); renderCards(); renderDashboard(); return; }
    if (st.done[dk]) { showToast('🍅 Уже был', 'Фокус за «' + esc(card.name) + '» сегодня получен', 'blood'); return; }
    st.active[id] = Date.now() + POMODORO_SECS * 1000;
    showToast('⏱ Помодоро пошёл', '«' + esc(card.name) + '» — 25 минут фокуса', 'save');
    haptic('light');
    saveGameState();
    renderCards(); renderDashboard();
}
function sweepExpiredPomodoros() { // награда за досидевший таймер (в т.ч. после reload)
    var st = pomodoroState(), tk = getMSKDayKey(), dirty = false;
    Object.keys(st.done).forEach(function(k) { if (st.done[k] !== tk) { delete st.done[k]; dirty = true; } }); // хвосты вчерашних капов
    Object.keys(st.active).forEach(function(id) {
        var end = st.active[id];
        if (!Number.isFinite(end) || end > Date.now()) return;
        delete st.active[id]; dirty = true;
        var card = findCard(parseInt(id, 10));
        if (!card) return;
        var dk = id + '_' + tk;
        if (st.done[dk]) return;
        st.done[dk] = tk;
        addXpReward(5);
        var _pC3 = (window.NDC3 && typeof NDC3.onPomodoro === 'function') ? NDC3.onPomodoro(card.stat) : null;
        var _pExtra = (_pC3 && _pC3.ok) ? (' · +1 ' + _pC3.resIcon + ', +2 XP герою' + (_pC3.barrage ? ', 🎯 +1 залп' : '')) : '';
        showToast('🍅 Фокус завершён: +5 XP' + _pExtra, '«' + esc(card.name) + '» — 25 минут выдержаны', 'crit');
        haptic('success');
    });
    if (dirty) saveGameState();
    renderDashboard();
}
function migratePomodoroFlags() { // Ф0.5: одноразовый перенос nd_pomodoro_* из localStorage в сейв; старые ключи удаляем в любой ветке
    try {
        var st = pomodoroState(), moved = false;
        Object.keys(localStorage).forEach(function(k) {
            if (k.indexOf('nd_pomodoro_done_') === 0) {
                var dk = k.slice('nd_pomodoro_done_'.length), day = localStorage.getItem(k);
                if (st.done[dk] === undefined && /^\d+_\d{4}-\d{2}-\d{2}$/.test(dk) && day === dk.slice(dk.lastIndexOf('_') + 1)) st.done[dk] = day;
                localStorage.removeItem(k); moved = true;
            } else if (k.indexOf('nd_pomodoro_') === 0) {
                var id = k.slice('nd_pomodoro_'.length), end = parseInt(localStorage.getItem(k), 10);
                if (st.active[id] === undefined && /^\d+$/.test(id) && Number.isFinite(end) && end > 0) st.active[id] = end; // истёкший переносим как есть — награду выдаст sweep
                localStorage.removeItem(k); moved = true;
            }
        });
        if (moved) saveGameState();
    } catch (e) {}
}

function renderDashboard() {
    var bar = document.getElementById('dashboardBar');
    if (!bar) return;
    var isBeginner = (HERO.level || 1) <= 2 && FORGED.length > 0 && FORGED.length <= 5;
    var html = '<button class="info-btn dash-help" data-action="toggle-help" title="Что получишь и чем рискуешь" aria-label="Что получишь и чем рискуешь">?</button>';
    var hol = holidayBonus();
    if (hol) html += '<div class="dash-line"><span class="dash-chip" title="' + esc(hol.tip) + '">🎉 ' + esc(hol.label) + '</span></div>'; // #8: праздник
    var pom = activePomodoro();
    if (pom) { // #65: помодоро — чип-обратный отсчёт
        var left = Math.max(0, Math.round((pom.end - Date.now()) / 1000));
        html += '<div class="dash-line"><span class="dash-chip" title="Помодоро: ' + esc(pom.name) + '">🍅 ' + esc(pom.name) + ' · ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + '</span> <button class="dash-mini-btn danger" data-action="pomodoro-stop" data-id="' + pom.id + '" title="Отменить таймер" aria-label="Отменить таймер">✕</button></div>';
    }
    var goal = dailyGoldGoal();
    var gp = ((dailyQuests && dailyQuests.progress) || {})['gold'] || 0;
    html += '<div class="dash-line"><span class="dash-chip daily-target" title="Цель дня: заработай золото любым способом">' + ndIcon('gold') + ' Цель дня: ' + Math.min(gp, goal) + '/' + goal + '</span><progress class="dash-meter" value="' + Math.min(gp, goal) + '" max="' + goal + '" aria-label="Золото за сегодня"></progress></div>'; // #71: дневная цель золота
    var evoCnt = ndRankupQueueCount();
    if (evoCnt > 0) html += '<div class="dash-line"><button type="button" class="dash-chip is-evo" data-action="open-evo-batch" title="Усилить карточки после повышения ранга за сегодня">✨ Эволюция дня (' + evoCnt + ')</button></div>';
    if (typeof ndTgCanAddHome === 'function' && ndTgCanAddHome()) html += '<div class="dash-line nd-home-line"><button type="button" class="dash-chip is-evo" data-action="tg-add-home" title="Добавить ярлык NeuroDeck на главный экран">📲 На главный экран</button> <button type="button" class="dash-mini-btn" data-action="tg-dismiss-home" title="Скрыть" aria-label="Скрыть">✕</button></div>';
    html += renderTodayPriority(); // Today Loop 2.0: одно главное действие дня — до инфо-блоков
    html += isBeginner ? renderDashboardBeginner() : renderDashboardVeteran();
    bar.innerHTML = html;
}

function renderDashboardBeginner() {
    var todayKey = getMSKDayKey();
    var S = ndSched();
    var planned = S ? FORGED.filter(function(c) { return !c.trad && S.isPlannedToday(c, todayKey, HERO.cardHistory); }) : FORGED.filter(function(c) { return !c.trad; });
    var doneToday = planned.filter(function(c) { return c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === todayKey; }).length;
    var remaining = planned.length - doneToday;
    var openTasks = TASKS.filter(function(t) { return t.status === 'active'; }).length;
    return '<div class="dash-begin">' +
        '<div class="dash-begin-head">⚔ УРОВЕНЬ ' + Math.max(1, HERO.level) + ' · 💰 ' + ndGoldNow() + '</div>' +
        '<div>⛏ Выполняй карточки — ' + ndT('золото крепит Твердыни.', 'beg') + '</div>' +
        '<div class="dash-begin-row">📖 ' + (planned.length === 0 && FORGED.length > 0 ? 'Сегодня по расписанию <b>выходной</b>' : 'Сегодня сделано: <b>' + doneToday + '</b> из\u00A0<b>' + planned.length + '</b> · осталось\u00A0<b>' + remaining + '</b>') + (openTasks > 0 ? '\u00A0· 📋 задач в\u00A0работе:\u00A0<b class="info">' + openTasks + '</b>' : '') + '</div>' +
        '<div class="dash-begin-hint">✅ За выполнение: <b class="ok">+15 XP · +1 💰 · +1 очко атрибута</b></div>' +
        '<div class="dash-begin-hint">⚠️ За пропуск: <b class="bad">−1 💰</b> и стрик сбросится</div>' +
        '</div>';
}

function renderDashboardVeteran() {
    var todayKey = getMSKDayKey();
    var S = ndSched();
    var planned = S ? FORGED.filter(function(c) { return !c.trad && S.isPlannedToday(c, todayKey, HERO.cardHistory); }) : FORGED.filter(function(c) { return !c.trad; });
    var doneToday = planned.filter(function(c) { return c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === todayKey; }).length;
    var remaining = planned.length - doneToday;
    var openTasks = TASKS.filter(function(t) { return t.status === 'active'; }).length;
    var oathProgress = bloodOath && bloodOath.status === 'active' ? ' · Клятва ' + bloodOath.streak + '/' + bloodOath.requiredDays : '';
    var comboMult = getComboMultiplier();
    var comboInfo = comboMult > 1.0 ? ' · Комбо ×' + comboMult.toFixed(2) : '';
    var maxStreak = FORGED.reduce(function(m, c) { return Math.max(m, c.streak || 0); }, 0);
    // Визуал-план фаза 1: плитки-показатели вместо трёх строк с inline-стилями; иконки — SVG-спрайт
    var ic = function(n) { return '<svg class="icn" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
    var ghosts = countGhostTasks();
    var todayTile = (planned.length === 0 && FORGED.length > 0)
        ? '<div class="dash-stat" title="Все карточки сегодня на выходном или план недели закрыт">' + ic('check') + '<span>Сегодня</span><b>Отдых</b><em>выходной</em></div>'
        : '<div class="dash-stat" title="Карточек выполнено сегодня">' + ic('check') + '<span>Сегодня</span><b>' + doneToday + '/' + planned.length + '</b>' + (remaining > 0 ? '<em>осталось ' + remaining + '</em>' : '') + '</div>';
    return '<div class="dash-stats">' +
        '<button class="dash-stat treasury-chip" data-action="treasury-info" title="Разбивка казны">' + ic('gold') + '<span>Казна</span><b class="gold">' + ndGoldNow() + '</b></button>' +
        ndT('', 'tile') +
        todayTile +
        (openTasks > 0 ? '<div class="dash-stat" title="Задач в работе">' + ic('quests') + '<span>Задач</span><b class="info">' + openTasks + '</b></div>' : '') +
        '<div class="dash-stat' + (ghosts > 0 ? ' warn' : '') + '" title="Призраки просроченных задач">' + ic('ghost') + '<span>Призраков</span><b>' + ghosts + '</b></div>' +
        '<div class="dash-stat" title="Максимальный стрик среди карточек">' + ic('flame') + '<span>Стрик</span><b>' + maxStreak + '</b><em>дн.</em></div>' +
        '</div>' +
        '<div class="dash-note">' + (comboInfo || oathProgress ? (comboInfo + oathProgress).replace(/^ · /, '') : '') + '</div>';
}

// ===== Today Loop 2.0 (фаза 1 AAA-плана): приоритет дня =====
// Игрок за 3–5 секунд видит: что сделать сейчас, что за это будет, что в королевстве.
// Выбор детерминированный и чистый (без DOM) — тесты: tests/today-panel.test.js.
// Порядок приоритета: (1) срочные / с горящим стриком — сначала больший стрик,
// (2) ближе всех к ранг-апу, (3) первая невыполненная в колоде.
function pickTodayCard(cards, todayKey, mskKey, cardHistory) {
    var list = (Array.isArray(cards) ? cards : []).filter(function(c) { return c && c.id && !c.trad; });
    if (!list.length) return null;
    var key = mskKey || function(ts) { return new Date(ts + 3 * 3600000).toISOString().slice(0, 10); };
    var S = (typeof NeuroDeckSchedule === 'object' && NeuroDeckSchedule && typeof NeuroDeckSchedule.isPlannedToday === 'function') ? NeuroDeckSchedule : null;
    var hasIso = typeof todayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayKey);
    var planned = (S && hasIso) ? list.filter(function(c) { return S.isPlannedToday(c, todayKey, cardHistory); }) : list;
    if (!planned.length) return { card: null, doneToday: 0, total: 0, restDay: true };
    var done = planned.filter(function(c) { return c.lastCompletedAt && key(c.lastCompletedAt) === todayKey; });
    if (done.length >= planned.length) return { card: null, doneToday: done.length, total: planned.length };
    var pending = planned.filter(function(c) { return c.lastFailDay !== todayKey && !(c.lastCompletedAt && key(c.lastCompletedAt) === todayKey); });
    if (!pending.length) return { card: null, doneToday: done.length, total: planned.length, skipped: planned.length - done.length };
    var best = pending.slice().sort(function(a, b) {
        var sa = a.spk && a.spk.d === todayKey ? 1 : 0, sb = b.spk && b.spk.d === todayKey ? 1 : 0;
        if (sa !== sb) return sa - sb;
        var ua = (S && hasIso && S.isUrgentToday(a, todayKey, cardHistory)) ? 1 : 0;
        var ub = (S && hasIso && S.isUrgentToday(b, todayKey, cardHistory)) ? 1 : 0;
        if (ua !== ub) return ub - ua; // обязательные сегодня — вперёд
        var ra = (a.streak || 0) > 0 ? 1 : 0, rb = (b.streak || 0) > 0 ? 1 : 0;
        if (ra !== rb) return rb - ra; // со стриком — вперёд (стрик под угрозой)
        if ((b.streak || 0) !== (a.streak || 0)) return (b.streak || 0) - (a.streak || 0); // больший стрик ценнее
        var la = Math.max(0, (a.masteryThreshold || 0) - (a.mastery || 0));
        var lb = Math.max(0, (b.masteryThreshold || 0) - (b.mastery || 0));
        return la - lb; // ближе к ранг-апу
    })[0];
    return { card: best, doneToday: done.length, total: planned.length };
}
function renderTodayPriority() {
    try {
        var _ch = (typeof HERO !== 'undefined' && HERO) ? HERO.cardHistory : null;
        var pick = pickTodayCard(FORGED, getMSKDayKey(), null, _ch);
        var ic = function(n) { return '<svg class="icn" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }; // локально: харнесс today-panel собирает функцию поодиночке
        if (!FORGED.length) {
            return '<div class="today today-empty"><div class="today-kicker">ПРИОРИТЕТ ДНЯ</div><div class="today-line">Колода пуста — выкуй первую карточку кнопкой ниже.</div></div>';
        }
        if (!pick || pick.skipped) {
            return '<div class="today today-done"><div class="today-kicker">ИТОГ ДНЯ</div><div class="today-line">' +
                (pick ? 'Выполнено ' + pick.doneToday + ' из ' + pick.total + ' · Пропущено ' + pick.skipped : 'Все дела стали Традициями. Города под защитой.') + '</div></div>';
        }
        if (pick.restDay) {
            return '<div class="today today-done"><div class="today-kicker">ПРИОРИТЕТ ДНЯ</div><div class="today-line ok">' + ic('check') + ' День свободен: по расписанию выходной или план недели закрыт.</div>' +
                '<div class="today-foot">Можно сделать любую карточку ниже вне плана или отдохнуть без потерь.</div></div>';
        }
        if (!pick || !pick.card) {
            var doneTotal = (pick && pick.total) || FORGED.length;
            return '<div class="today today-done"><div class="today-kicker">ПРИОРИТЕТ ДНЯ</div><div class="today-line ok">' + ic('check') + ' День закрыт: все ' + doneTotal + ' карточек выполнены!</div>' +
                '<div class="today-foot">' + ndT('Загляни в Твердыни — там ждут налоги и осады.', 'foot') + '</div></div>';
        }
        var c = pick.card;
        var st = STATS[c.stat] || STATS.str;
        var masteryLeft = Math.ceil(Math.max(0, (c.masteryThreshold || 7) - (c.mastery || 0)) / (c.evolutionPath === 'depth' ? 1.5 : 1));
        var reward = c.rank === 'SSS' ? 'Высший ранг' : (masteryLeft <= 1 ? 'Ещё одно дело до повышения' : 'До ранг-апа: ' + masteryLeft);
        var frozen = c.spk && c.spk.d === getMSKDayKey();
        var atRisk = !frozen && (c.streak || 0) > 0 && (typeof NeuroDeckSchedule !== 'object' ||
            !NeuroDeckSchedule || NeuroDeckSchedule.isUrgentToday(c, getMSKDayKey(), _ch));
        var rank = String(c.rank || 'C');
        var sp = typeof ND_SPHERE_OF_STAT === 'object' ? ND_SPHERE_OF_STAT[c.stat] : null;
        var artSp = sp, result = '', cap = false;
        var state = typeof NDC3 === 'object' && NDC3 && NDC3.getState ? NDC3.getState() : null;
        if (sp && state && !state.done && typeof NeuroDeckC3Model === 'object' && NeuroDeckC3Model.previewDeed) {
            var D = NeuroDeckC3Data;
            var quote = NeuroDeckC3Model.previewDeed(state, { kind:'habit', sphere:sp, rank:rank });
            artSp = D.SPHERES[quote.hero];
            cap = quote.hero !== quote.origHero;
            result = D.HERO_NAME[artSp] + (quote.gained ? '  +' + quote.gained + ' ОД' : ' · лимит ОД');
            var plan = NeuroDeckC3Model.expedition && NeuroDeckC3Model.expedition(state);
            var border = NeuroDeckC3Model.frontier && NeuroDeckC3Model.frontier(state, quote.origHero);
            if (plan && !plan.ready && !state.opd && plan.h === quote.origHero) result += ' · подготовка похода';
            else if (border && border.held && !border.today && border.days < 2) result += border.days === 1 ? ' · выбор постройки' : ' · рубеж 1/2';
        }
        var portrait = artSp && typeof ndArtImg === 'function' ? ndArtImg('c3-hero-' + artSp, 'today-portrait') : '';
        var html = '<div class="today today-quest rank-' + rank + '" data-sphere="' + (artSp || 'body') + '">' + portrait;
        html += '<div class="today-kicker">ПРИОРИТЕТ ДНЯ</div>';
        html += '<div class="today-row"><div class="today-info"><b class="today-name">' + esc(c.name) + '</b>' +
            (c.cue ? '<span class="today-cue">' + esc(c.cue) + '</span>' : '') +
            '<span class="today-sub">' + esc(st.name || '') +
            (atRisk ? ' <span class="today-risk" title="Стрик сгорит при пропуске">🔥 ' + c.streak + ' дн. — под угрозой</span>' :
             (frozen ? ' · Серия защищена' : (c.streak ? ' · Серия ' + c.streak : ''))) + '</span>' +
            '</div></div>';
        html += '<div class="today-pay"><div class="card-seal" title="Ранг ' + rank + '"><div class="card-rank" data-len="' + rank.length + '">' + rank + '</div></div>' +
            '<span>' + (cap ? 'Из плена → ' : '') + esc(result || reward) + '</span></div>';
        html += '<button type="button" class="card-complete-btn today-cta" data-action="complete-card" data-id="' + c.id + '">' + ic('check') + (frozen ? ' Завершить полностью' : ' Выполнить') + '</button>';
        html += '<div class="today-foot"><b>Сегодня ' + pick.doneToday + '/' + pick.total + '</b>' +
            '<progress aria-label="Выполнено сегодня" value="' + pick.doneToday + '" max="' + pick.total + '"></progress>' +
            (result ? '<span>' + reward + '</span>' : '') + '</div></div>';
        return html;
    } catch (e) { return ''; } // панель не должна ронять дашборд
}

var COMBO_THRESHOLD = 3;
var COMBO_BONUS = 0.20;
function getComboMultiplier() {
    var count = Object.keys(HERO.dailyUniqueStats || {}).length;
    return count >= COMBO_THRESHOLD ? 1 + COMBO_BONUS : 1.0;
}


function prestigeCard(id) {
    var card = findCard(id);
    if (!card || card.rank !== 'SSS') return;
    if ((card.prestige || 0) >= 3) { showToast('Максимум 3 престижа для карты', '', 'blood'); return; }
    dungeonConfirm('⭐ Переродить карточку?',
        '«' + esc(card.name) + '» вернётся к рангу C, но даст <b style="color:var(--gold-bright)">+5% XP</b> всем карточкам стата ' + STATS[card.stat].icon + ' ' + STATS[card.stat].name + ' навсегда.<br><br>Текущее перерождение: ' + (card.prestige || 0) + '/3'
    ).then(function(ok) {
        if (!ok) return;
        card.prestige = (card.prestige || 0) + 1;
        card.rank = 'C';
        card.mastery = 0;
        card.masteryThreshold = 5;
        card.streak = 0;
        card.evolutionPath = null;
        sfxBossDefeated(); haptic('heavy');
        burstParticles(window.innerWidth / 2, window.innerHeight / 2, 120, { color: '#fbbf24', speed: 12, decay: 0.008, size: 4, shape: 'star', gravity: 0.1, life: 1.5 });
        screenShake(10, 500);
        showToast('⭐ ПЕРЕРОЖДЕНИЕ!', card.name + ' возродилась! (⭐'.repeat(card.prestige) + ')', 'crit');
        spiritSay('«Пепел стал золотом. Эта карточка — вечна.»');
        renderCards(); renderStats();
        saveGameState();
    });
}
function getPrestigeXPBonus(cardStat) {
    var bonus = 0;
    FORGED.forEach(function(c) {
        if (c.stat === cardStat && c.prestige) bonus += c.prestige * 0.05;
    });
    return Math.min(1.5, 1 + bonus);
}

function renderCardHeatmap() {
    var days = 28;
    var today = getMSKDayKey();
    var keys = [];
    var dayNames = [];
    for (var i = days - 1; i >= 0; i--) {
        var d = new Date(Date.now() + 3 * 3600000);
        d.setUTCDate(d.getUTCDate() - i);
        var key = d.getUTCFullYear() + '-' + String(d.getUTCMonth()+1).padStart(2,'0') + '-' + String(d.getUTCDate()).padStart(2,'0');
        keys.push(key);
        dayNames.push(['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d.getUTCDay()]);
    }
    var html = '<div class="hm-card">' +
        '<div class="hm-head">📊 Карточки × Дни (4 недели)</div>' +
        '<div class="hm-wrap"><table class="hm-tbl">';
    html += '<tr><td class="hm-name"></td>';
    keys.forEach(function(k, i) {
        var isWeekend = i % 7 >= 5;
        html += '<td class="hm-day' + (isWeekend ? ' is-we' : '') + '">' + dayNames[i] + '</td>';
    });
    html += '</tr>';
    FORGED.forEach(function(card) {
        html += '<tr><td class="hm-name">' + esc(card.name.substring(0, 12)) + '</td>';
        keys.forEach(function(k) {
            var dayData = HERO.cardHistory && HERO.cardHistory[k];
            var done = dayData && dayData[card.id];
            html += '<td class="hm-cell' + (done ? ' is-done' : '') + '">' + (done ? '✓' : '') + '</td>';
        });
        html += '</tr>';
    });
    html += '</table></div></div>';
    return html;
}

function renderSphereRadar() { // Ф11: Роза 4 сфер за 28 дней + причинная связь с фракциями Королевства
    var S = ndSched();
    if (!S || typeof S.sphereBalance !== 'function' || !FORGED.length) return '';
    var history = HERO.cardHistory || {};
    var keys = Object.keys(history).sort().slice(-28);
    if (keys.length < 3) return '';
    var bal = S.sphereBalance(FORGED, history, keys);
    if (!bal || bal.active === 0) return '';
    var meta = [
        { k: 'body',   name: 'Тело',  fac: 'Лень',         dx: 0,  dy: -1, lx: 110, ly: 16,  anc: 'middle' },
        { k: 'mind',   name: 'Разум', fac: 'Рассеянность', dx: 1,  dy: 0,  lx: 186, ly: 92,  anc: 'start'  },
        { k: 'spirit', name: 'Дух',   fac: 'Уныние',       dx: 0,  dy: 1,  lx: 110, ly: 168, anc: 'middle' },
        { k: 'ties',   name: 'Связи', fac: 'Отчуждение',   dx: -1, dy: 0,  lx: 34,  ly: 92,  anc: 'end'    }
    ];
    var cx = 110, cy = 88, R = 56;
    var ring = function(f) {
        var r = (R * f).toFixed(1);
        return '<polygon class="radar-grid" points="' + cx + ',' + (cy - r) + ' ' + (cx + Number(r)) + ',' + cy + ' ' + cx + ',' + (cy + Number(r)) + ' ' + (cx - Number(r)) + ',' + cy + '"/>';
    };
    var pts = meta.map(function(m) {
        var v = bal.spheres[m.k].pct;
        var rad = R * Math.max(0.08, (v === null ? 0 : v) / 100);
        return (cx + m.dx * rad).toFixed(1) + ',' + (cy + m.dy * rad).toFixed(1);
    }).join(' ');
    var dots = meta.map(function(m) {
        var v = bal.spheres[m.k].pct;
        var rad = R * Math.max(0.08, (v === null ? 0 : v) / 100);
        return '<circle class="radar-dot" cx="' + (cx + m.dx * rad).toFixed(1) + '" cy="' + (cy + m.dy * rad).toFixed(1) + '" r="3.2"/>';
    }).join('');
    var labels = meta.map(function(m) {
        var v = bal.spheres[m.k].pct;
        return '<text class="radar-lbl" x="' + m.lx + '" y="' + m.ly + '" text-anchor="' + m.anc + '">' + m.name + (v === null ? ' —' : ' ' + v + '%') + '</text>';
    }).join('');
    var note = '';
    if (bal.weakest && bal.spheres[bal.weakest].pct < 75) {
        var wm = meta.filter(function(x) { return x.k === bal.weakest; })[0];
        note = '<div class="radar-note is-warn">⚑ Проседает сфера <b>«' + wm.name + '»</b> (' + bal.spheres[wm.k].pct + '% за ' + keys.length + ' дн.) — именно «' + wm.fac + '» чаще копит тени в Королевстве</div>';
    } else if (bal.strongest) {
        var sm = meta.filter(function(x) { return x.k === bal.strongest; })[0];
        note = '<div class="radar-note is-ok">✦ Ровный баланс сфер · лидер «' + sm.name + '» (' + bal.spheres[sm.k].pct + '%) держит рубежи Королевства</div>';
    }
    return '<div class="radar-card" role="region" aria-label="Баланс 4 сфер жизни">' +
        '<div class="radar-head">🧭 Баланс 4 сфер (' + keys.length + ' дн.)</div>' +
        '<div class="radar-wrap"><svg class="radar-svg" viewBox="0 0 220 176" aria-hidden="true">' +
        ring(1) + ring(0.66) + ring(0.33) +
        '<line class="radar-axis" x1="110" y1="32" x2="110" y2="144"/>' +
        '<line class="radar-axis" x1="54" y1="88" x2="166" y2="88"/>' +
        '<polygon class="radar-poly" points="' + pts + '"/>' + dots + labels +
        '</svg></div>' + note + '</div>';
}

function renderInsights() {
    var history = HERO.cardHistory || {};
    var keys = Object.keys(history).sort().slice(-28);
    if (keys.length < 7) return '';
    var cardStats = {};
    var dayStats = {};
    var bestCard = null, bestCardRate = 0;
    var worstCard = null, worstCardRate = 1;
    var S = ndSched();
    FORGED.forEach(function(card) {
        var done = 0;
        keys.forEach(function(k) {
            if (history[k] && history[k][card.id]) done++;
        });
        var expected = S ? Math.max(1, S.expectedInDays(card, keys)) : keys.length;
        var rate = Math.min(1, done / expected);
        cardStats[card.id] = rate;
        if (rate > bestCardRate) { bestCardRate = rate; bestCard = card; }
        if (rate < worstCardRate) { worstCardRate = rate; worstCard = card; }
    });
    var insights = [];
    if (bestCard) insights.push('🔥 Лучше всего идёт <b class="ins-good">' + esc(bestCard.name) + '</b> — ' + Math.round(bestCardRate * 100) + '% выполнения');
    if (worstCard && worstCard !== bestCard) insights.push('⚠ Хуже всего <b class="ins-bad">' + esc(worstCard.name) + '</b> — ' + Math.round(worstCardRate * 100) + '% выполнения');
    var dayRates = [0,0,0,0,0,0,0];
    var dayCounts = [0,0,0,0,0,0,0];
    keys.forEach(function(k) {
        var d = new Date(k + 'T00:00:00+03:00');
        var dow = d.getUTCDay();
        var dayData = history[k];
        if (dayData) {
            dayCounts[dow]++;
            dayRates[dow] += Object.values(dayData).filter(function(v) { return v; }).length;
        }
    });
    var bestDay = -1, bestDayRate = 0, worstDay = -1, worstDayRate = 999;
    for (var i = 0; i < 7; i++) {
        if (dayCounts[i] > 0) {
            var avg = dayRates[i] / dayCounts[i];
            if (avg > bestDayRate) { bestDayRate = avg; bestDay = i; }
            if (avg < worstDayRate) { worstDayRate = avg; worstDay = i; }
        }
    }
    var dayNames = ['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'];
    if (bestDay >= 0 && bestDay !== worstDay) insights.push('📅 Лучший день — <b>' + dayNames[bestDay] + '</b> (' + Math.round(bestDayRate) + ' карточек в среднем)');
    if (worstDay >= 0 && worstDay !== bestDay) insights.push('📅 Худший день — <b>' + dayNames[worstDay] + '</b> (' + Math.round(worstDayRate) + ' карточек в среднем)');
    var bestStreak = FORGED.reduce(function(m, c) { return Math.max(m, c.streak || 0); }, 0);
    if (bestStreak >= 7) insights.push('🔥 Текущий рекорд стрика: <b>' + bestStreak + ' дней</b>');
    if (insights.length === 0) return '';
    var _challenge = '';
    if (bestCard && !activePomodoro()) _challenge = '<button class="demo-btn ins-cta" data-action="pomodoro-toggle" data-id="' + bestCard.id + '">🍅 Вызов: 25 минут на «' + esc(bestCard.name) + '» (+5 XP)</button>'; // G1: инсайт → действие
    var html = '<div class="ins-card"><div class="ins-head">🧠 Инсайты (анализ паттернов)</div>';
    insights.forEach(function(ins) {
        html += '<div class="ins-row">• ' + ins + '</div>';
    });
    html += '</div>' + _challenge; // G1: инсайт → действие
    return html;
}

function showWeeklyReport() {
    var weekKey = getThisMondayKey();
    if (HERO.lastWeeklyReport === weekKey) return;
    HERO.lastWeeklyReport = weekKey;
    var todayKey = getMSKDayKey();
    var weekStart = new Date(weekKey + 'T00:00:00+03:00');
    var doneCount = 0, totalCount = 0;
    var weekDays = [], elapsedKeys = [];
    for (var i = 0; i < 7; i++) {
        var d = new Date(weekStart);
        d.setUTCDate(d.getUTCDate() + i);
        var k = d.getUTCFullYear() + '-' + String(d.getUTCMonth()+1).padStart(2,'0') + '-' + String(d.getUTCDate()).padStart(2,'0');
        if (k > todayKey) { weekDays.push(-1); continue; } // будущие дни недели — призрачные колонки (V-8)
        elapsedKeys.push(k);
        var dayData = HERO.cardHistory && HERO.cardHistory[k];
        var dayDone = dayData ? Object.values(dayData).filter(function(v) { return v; }).length : 0;
        doneCount += dayDone;
        weekDays.push(dayDone);
    }
    var _S = (typeof NeuroDeckSchedule === 'object' && NeuroDeckSchedule && typeof NeuroDeckSchedule.expectedInDays === 'function') ? NeuroDeckSchedule : null;
    if (_S) FORGED.forEach(function(c) { if (!c.trad) totalCount += _S.expectedInDays(c, elapsedKeys); });
    else totalCount = FORGED.filter(function(c) { return !c.trad; }).length * elapsedKeys.length;
    var rate = totalCount > 0 ? Math.min(100, Math.round(doneCount / totalCount * 100)) : 0;
    var bestStreak = FORGED.reduce(function(m, c) { return Math.max(m, c.streak || 0); }, 0);
    var goalsDone = GOALS.filter(function(g) { return g.completed && g.lastStepAt && (Date.now() - g.lastStepAt) < 604800000; }).length;
    var goalsFailed = GOALS.filter(function(g) { return g.failed && g.lastStepAt && (Date.now() - g.lastStepAt) < 604800000; }).length;
    var cap = Math.max(1, Math.max.apply(null, weekDays.concat([1])));
    var dayNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    var chart = weekDays.map(function(n, i) {
        if (n < 0) return '<div class="digest-col future"><div class="digest-val"></div><div class="digest-bar" style="height:8px; opacity:0.12;"></div><div class="digest-day">' + dayNames[i] + '</div></div>';
        var h = Math.round(10 + (n / cap) * 70);
        return '<div class="digest-col' + (i === weekDays.length - 1 ? ' today' : '') + '">' +
            '<div class="digest-val">' + (n > 0 ? n : '') + '</div>' +
            '<div class="digest-bar" style="height:' + h + 'px;"></div>' +
            '<div class="digest-day">' + dayNames[i] + '</div>' +
        '</div>';
    }).join('');
    var _c3s = (window.NDC3 && typeof NDC3.getState === 'function') ? NDC3.getState() : null;
    var _c3m = window.NeuroDeckC3Model || null;
    var _c3Inc = 0;
    if (_c3s && _c3m) { for (var _ti = 0; _ti < 4; _ti++) if (_c3m.townOwned(_c3s, _ti)) _c3Inc += _c3m.townIncome(_c3s, _ti); }
    var _fallen = (_c3s && _c3m) ? (5 - _c3m.lairsLeft(_c3s)) : 0;
    var _wkN = _c3s ? Math.min(520, Math.max(1, ((_c3s.mp || 1) - 1) * 26 + (_c3s.wk || 0) + 1)) : 1;
    var html =
    '<div class="digest-head">📊 Дайджест недели</div>' +
    '<div class="digest-chart">' + chart + '</div>' +
    '<div class="digest-tiles">' +
    '<div class="digest-tile"><div class="dt-num">' + doneCount + '<span class="dt-sub">/' + totalCount + '</span></div><div class="dt-label">карточек · ' + rate + '%</div></div>' +
    '<div class="digest-tile"><div class="dt-num">🔥 ' + bestStreak + '</div><div class="dt-label">лучший стрик</div></div>' +
    '<div class="digest-tile"><div class="dt-num">🎯 ' + goalsDone + (goalsFailed > 0 ? ' <span style="color:var(--blood-bright);font-size:12px;">(−' + goalsFailed + ')</span>' : '') + '</div><div class="dt-label">цели</div></div>' +
    '<div class="digest-tile"><div class="dt-num">💰 ' + ndGoldNow() + '</div><div class="dt-label">казна · +' + _c3Inc + ' 💰/день</div></div>' +
    '</div>' +
    '<div class="dt-label" style="text-align:center;">🏰 Королевство: логова ' + _fallen + '/5 · карта ' + ((_c3s && _c3s.mp) || 1) + ' · нед. ' + (((_c3s && _c3s.wk) || 0) + 1) + '</div>' +
    '<div class="digest-kp"><div class="digest-kp-fill" style="width:' + Math.round(_fallen / 5 * 100) + '%;"></div></div>' +
    weeklyDeltaHtml(_wkN) + // #42: дельты vs прошлая неделя
    '<div class="digest-foot">Новая неделя начинается. Используй опыт прошлой.</div>';
    var modal = document.getElementById('weeklyReportModal');
    if (modal) {
        modal.querySelector('.modal-body').innerHTML = html;
        modal.classList.add('show');
    }
    saveWeeklySnapshot(_wkN); // #42: снимок недели сохраняем ПОСЛЕ показа (дельты — vs прошлый снимок)
    saveSoon();
}
function saveWeeklySnapshot(week) { // #42: снапшот недели в hero.weeklyPrev (только при смене недели)
    var _g = (typeof ndGoldNow === 'function') ? ndGoldNow() : (HERO.gold || 0);
    var cur = { gold: _g, xp: HERO.totalXp || 0, completions: FORGED.reduce(function(a, c) { return a + (c.totalCompletions || 0); }, 0), week: week };
    if (!HERO.weeklyPrev || HERO.weeklyPrev.week !== week) HERO.weeklyPrev = cur;
}
function weeklyDeltaHtml(week) { // #42: блок «vs прошлая неделя» со стрелками
    var prev = HERO.weeklyPrev;
    if (!prev || prev.week === week) return '';
    function deltaRow(label, curV, prevV) {
        var d = curV - prevV;
        if (d === 0) return '<div class="wk-delta is-flat">' + label + ': ' + curV.toLocaleString('ru') + ' (без изменений)</div>';
        var up = d > 0;
        return '<div class="wk-delta ' + (up ? 'is-up' : 'is-dn') + '">' + label + ': ' + curV.toLocaleString('ru') + ' <b>' + (up ? '↑' : '↓') + ' ' + Math.abs(d).toLocaleString('ru') + '</b> vs прошлой недели</div>';
    }
    var _g = (typeof ndGoldNow === 'function') ? ndGoldNow() : (HERO.gold || 0);
    var completions = FORGED.reduce(function(a, c) { return a + (c.totalCompletions || 0); }, 0);
    return '<div class="digest-head wk-delta-h">📈 vs прошлая неделя</div>' +
        '<div class="wk-delta-list">' +
        deltaRow('💰 Казна', _g, prev.gold) +
        deltaRow('✨ Всего XP', HERO.totalXp || 0, prev.xp) +
        deltaRow('✅ Выполнений', completions, prev.completions) +
        '</div>';
}
function closeWeeklyReportModal() { document.getElementById('weeklyReportModal').classList.remove('show'); }

function showTreasuryBreakdown() {
    var s = (window.NDC3 && typeof NDC3.getState === 'function') ? NDC3.getState() : null;
    var M = window.NeuroDeckC3Model || null;
    var inc = 0, towns = 0;
    if (s && M) { for (var t = 0; t < 4; t++) if (M.townOwned(s, t)) { towns++; inc += M.townIncome(s, t); } }
    var gd = s ? (s.gd || 0) : 0;
    showToast('💰 Казна Королевства', 'В казне ' + ndGoldNow() + ' 💰 · Города (' + towns + '/4): +' + inc + ' 💰/день · Дела сегодня: ' + gd + '/10 💰', 'save');
}
function checkDailyReset() {
const todayKey = getMSKDayKey();
const yesterdayKey = getMSKDayKey(Date.now() - 86400000);
if (lastDayReset !== todayKey) {
var _prevDay = lastDayReset;
lastDayReset = todayKey;
if (_prevDay !== null) {
var gapDays = Math.max(1, daysBetween(_prevDay, todayKey));
if (gapDays > 7) gapDays = 7;
for (var gd = gapDays; gd >= 1; gd--) {
expireGhostTasks(getMSKDayKey(Date.now() - gd * 86400000));
}
var _S = (typeof NeuroDeckSchedule === 'object' && NeuroDeckSchedule && typeof NeuroDeckSchedule.shouldBreakStreak === 'function') ? NeuroDeckSchedule : null;
var currentMonday = getThisMondayKey();
var _schedOpts = null;
if (_S && _prevDay && lastWeekReset && lastWeekReset !== currentMonday) {
    var _closedSun = _S.shiftDayKey(currentMonday, -1);
    if (_closedSun >= _prevDay) _schedOpts = { closedSunday: _closedSun };
}
var _anyReqYest = (_S && FORGED.length > 0) ? _S.anyRequiredOnDay(FORGED, yesterdayKey, HERO.cardHistory, _schedOpts) : true;
if (HERO.dailyCompletions > 0 && HERO.dailySkips === 0) {
HERO.consecutivePerfectDays = (HERO.consecutivePerfectDays || 0) + 1;
if (HERO.consecutivePerfectDays > 0 && HERO.consecutivePerfectDays % 7 === 0) {
HERO.streakShields = (HERO.streakShields || 0) + 1;
showToast('🛡 Щит стрика!', 'Идеальная неделя: +1 щит. Следующий пропуск не сломает стрик.', 'save');
spiritSay('«Твоя неделя безупречна. Тьма отступает — щит готов.»');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 80, { color: '#34d399', speed: 10, decay: 0.01, size: 4, shape: 'star', gravity: 0.08 });
}
} else if (FORGED.length > 0 && HERO.dailySkips === 0 && !_anyReqYest) {
// Ф2: общий выходной по расписанию — серия идеальных дней замораживается, не сгорает
} else {
HERO.consecutivePerfectDays = 0;
}
var _silentOpts = _schedOpts ? Object.assign({}, _schedOpts, { quiet: gapDays >= 3 }) : (gapDays >= 3 ? { quiet: true } : null);
if (_silentOpts) applySilentMisses(yesterdayKey, _silentOpts); else applySilentMisses(yesterdayKey);
if (window.NDC3 && NDC3.enabled()) NDC3.dayEnd(todayKey);
HERO.dailyCompletions = 0;
HERO.dailySkips = 0;
HERO.dailyUniqueStats = {};
HERO.dayStatCounts = {}; HERO.combosToday = {}; HERO.comboDayXp = null;
if (lastWeekReset !== currentMonday) {
lastWeekReset = currentMonday;
showToast('🗓 Новая неделя', 'Путь продолжается', 'save');
}
FORGED.forEach(c => {
if (c.firstCompletedAt) {
c.daysActive = getCardDaysActive(c);
}
if (c.streak && !c.trad) {
if (_S) { if (_S.shouldBreakStreak(c, todayKey, HERO.cardHistory)) c.streak = 0; }
else {
var lastPlayKey = c.lastCompletedAt ? getMSKDayKey(c.lastCompletedAt) : null;
if (lastPlayKey !== yesterdayKey && lastPlayKey !== todayKey) c.streak = 0;
}
}
});
HERO.dayStreak = (HERO.lastActiveDay === yesterdayKey) ? (HERO.dayStreak || 0) + 1 : ((FORGED.length > 0 && !_anyReqYest) ? (HERO.dayStreak || 0) : 0);
(HERO.streakMilestones = HERO.streakMilestones || {});
STREAK_MILESTONES.forEach(function(m) {
    if ((HERO.dayStreak || 0) < m.d || HERO.streakMilestones[m.d]) return;
    HERO.streakMilestones[m.d] = true;
    goldGain(m.gold, 'streak');
    if (m.shield) HERO.streakShields = Math.min(100, (HERO.streakShields || 0) + m.shield);
    showToast('🔥 Стрик ' + m.d + ' дней!', '+' + m.gold + ' 💰' + (m.shield ? ' +1 🛡' : ''), 'crit');
});
checkBloodOathDaily();
}
if (_prevDay !== null || FORGED.length > 0) saveGameState();
renderCards();
renderDashboard();
renderTasks();
}
}
function checkGoalDeadlines() {
var now = Date.now();
var changed = false;
GOALS.forEach(function(goal) {
if (goal.completed || goal.failed || !goal.deadline) return;
        if (now >= goal.deadline) {
            goal.failed = true;
            changed = true;
            ndGold(-(goal.gold || 0));
            screenShake(10, 600);
            spawnBloodRain(20);
            sfxFail(); haptic('error');
            showToast('💀 Цель провалена!', '«' + goal.name + '» — треснула. −' + goal.gold + ' 💰', 'blood');
            spiritSay('«Обещание разбилось о камень реальности...»');
        }
});
if (changed) {
renderGoals();
updateHeroUI();
saveSoon();
}
}
var lastNotifDay = getMSKDayKey();
setInterval(function() {
checkDailyReset(); checkBloodOath();
sweepExpiredPomodoros(); // #65: награда/снятие истёкших таймеров и тик обратного отсчёта
var dayKey = getMSKDayKey();
if (dayKey !== lastNotifDay) { lastNotifDay = dayKey; scheduleNotifs(); }
}, 60 * 1000);
setInterval(checkGoalDeadlines, 30000);
checkGoalDeadlines();
var _saveSoonTimer = null;
function saveSoon() { if (_saveSoonTimer) return; _saveSoonTimer = setTimeout(function() { _saveSoonTimer = null; saveGameState(); }, 300); } // QA2-H1: дебаунс некритичных тиков; критические пути зовут saveGameState напрямую
function flushSaveSoon() { if (_saveSoonTimer) { clearTimeout(_saveSoonTimer); _saveSoonTimer = null; saveGameState(); } }
window.addEventListener('beforeunload', function() { flushSaveSoon(); saveGameState(); forceCloudSave(); });
window.addEventListener('pagehide', function() { flushSaveSoon(); saveGameState(); forceCloudSave(); }); // QA1-H1: iOS Telegram шлёт pagehide надёжнее beforeunload (свайп-килл)
window.addEventListener('offline', function() { updateSyncBadge('offline'); }); // QA1-M6
window.addEventListener('online', function() { updateSyncBadge('syncing'); try { smartCloudSync(); } catch (e) {} }); // QA1-M6: retry облака после возврата онлайн
var notifEnabled = false;
try { notifEnabled = localStorage.getItem('neurodeck_notif') === '1'; } catch(e) {}
function toggleNotif() {
if (!('Notification' in window)) { showToast('⚠ Не поддерживается', 'Браузер не поддерживает уведомления', 'blood'); return; }
if (Notification.permission === 'granted') {
notifEnabled = !notifEnabled;
localStorage.setItem('neurodeck_notif', notifEnabled ? '1' : '0');
updateNotifBtn();
showToast(notifEnabled ? '🔔 Уведомления включены' : '🔕 Уведомления выключены', '');
} else if (Notification.permission === 'denied') {
showToast('⚠ Заблокировано', 'Разрешите уведомления в настройках браузера', 'blood');
} else {
Notification.requestPermission().then(function(perm) {
if (perm === 'granted') {
notifEnabled = true;
localStorage.setItem('neurodeck_notif', '1');
updateNotifBtn();
showToast('🔔 Уведомления включены', '');
scheduleNotifs();
}
});
}
}
function updateNotifBtn() {
var btn = document.getElementById('notifToggleBtn');
if (btn) {
btn.textContent = notifEnabled ? '🔔 Уведомления: ВКЛ' : '🔕 Уведомления: ВЫКЛ';
btn.style.borderColor = notifEnabled ? '#34d399' : 'var(--border)';
}
}
function scheduleNotifs() {
if (!notifEnabled || Notification.permission !== 'granted') return;
setTimeout(function() {
var now = new Date();
var mskNow = new Date(now.getTime() + MSK_OFFSET_MS);
var h = mskNow.getUTCHours(), m = mskNow.getUTCMinutes();
var diff = ((22 - h) * 60 - m) * 60;
if (diff > 0 && diff <= 7200) {
setTimeout(function() {
var uncompleted = FORGED.filter(function(c) {
if (c.trad) return false;
if (!c.lastCompletedAt) return true;
return getMSKDayKey(c.lastCompletedAt) !== getMSKDayKey();
});
if (uncompleted.length > 0) {
new Notification('NeuroDeck ⚔', { body: 'Осталось ' + uncompleted.length + ' карточек! ' + ndT('Доход твердынь капает каждый день.', 'ntf'), icon: '🗡', tag: 'nd-warn' });
}
}, diff * 1000);
}
GOALS.forEach(function(goal) {
if (goal.completed || goal.failed || !goal.deadline) return;
var remaining = goal.deadline - Date.now();
if (remaining > 0 && remaining < 86400000) {
setTimeout(function() {
if (!notifEnabled) return;
new Notification('NeuroDeck 🎯', { body: '«' + goal.name + '» — скоро истечёт дедлайн!', icon: '🎯', tag: 'nd-goal-' + goal.id });
}, Math.max(0, remaining - 1800000));
}
});
}, 5000);
}
function renderPerfStatus() {
    if (!window.NeuroDeckPerf) return;
    var m = window.NeuroDeckPerf.getMode();
    var prm = window.NeuroDeckPerf.prefersReducedMotion();
    var low = window.NeuroDeckPerf.isLowEffect();
    var status = document.getElementById('perfStatus');
    if (!status) return;
    var txt = 'Активно: <b>' + m + '</b>';
    if (prm) txt += ' · <span style="color:var(--gold)">reduced-motion</span>';
    if (low) txt += ' · <span style="color:var(--green)">low-effect</span>';
    if (m === 'effects-off') txt += ' · <span style="color:var(--blood-bright)">анимации отключены</span>';
    status.innerHTML = txt;
    var eff = m === 'eco' ? 'low' : (m === 'performance' ? 'auto' : m);
    ['perfAutoBtn','perfLowBtn','perfOffBtn'].forEach(function(id){
        var b = document.getElementById(id);
        if (b) { b.style.borderColor = (b.dataset.mode === eff) ? 'var(--gold-bright)' : ''; b.style.background = (b.dataset.mode === eff) ? 'rgba(212,165,116,0.15)' : ''; }
    });
}
function initPerf() {
    if (!window.NeuroDeckPerf) return;
    window.NeuroDeckPerf.attachListeners();
    window.NeuroDeckPerf.onChange(renderPerfStatus);
    renderPerfStatus();
    // Re-render status whenever sync modal becomes visible (low-cost mutation observer)
    try {
        var mo = new MutationObserver(function(muts){
            for (var i=0;i<muts.length;i++) { if (muts[i].target && muts[i].target.classList && muts[i].target.classList.contains('show')) { renderPerfStatus(); break; } }
        });
        var sm = document.getElementById('syncModal');
        if (sm) mo.observe(sm, { attributes: true, attributeFilter: ['class'] });
    } catch(e) {}
    // Suggestions при auto+low-spec detect (без автопереключения, только тост)
    try {
        var lowSpec = window.NeuroDeckPerf.isLowEffect() && window.NeuroDeckPerf.getMode() === 'auto';
        if (lowSpec && !localStorage.getItem('neurodeck_perf_suggested')) {
            localStorage.setItem('neurodeck_perf_suggested', '1');
            setTimeout(function(){ showToast('💡 Совет', 'Слабое устройство? Включите Экономный режим в Синхронизации → ⚡ Режим производительности.'); }, 3500);
        }
    } catch(e) {}
}
initPerf();
var AUDIO_CAT_LABELS = { master: '🎛 Общая', music: '🎵 Музыка', ui: '🖱 Интерфейс', siege: '⚔ Бой', reward: '👑 Награды' }; // P21: секция звука в модалке настроек
function renderAudioSettings() { // P21: слайдеры/мьюты отражают состояние NDAudio (или дефолты до его загрузки)
    var A = (typeof NDAudio !== 'undefined') ? NDAudio : null;
    (A ? A.CATS : ['master', 'music', 'ui', 'siege', 'reward']).forEach(function(cat) {
        var st = A ? A.get(cat) : { vol: 0.5, muted: cat === 'music' };
        var inp = document.getElementById('audio-vol-' + cat);
        if (inp) inp.value = String(Math.round(st.vol * 100));
        var pct = document.getElementById('audio-pct-' + cat);
        if (pct) pct.textContent = Math.round(st.vol * 100) + '%';
        var btn = document.getElementById('audio-mute-' + cat);
        if (btn) { btn.textContent = st.muted ? '🔇' : '🔊'; btn.setAttribute('aria-pressed', st.muted ? 'true' : 'false'); btn.title = (AUDIO_CAT_LABELS[cat] || cat) + ': ' + (st.muted ? 'включить' : 'выключить'); }
    });
}
function toggleAudioMute(cat) { // P21: клик по кнопке мьюта категории
    if (typeof NDAudio === 'undefined' || !NDAudio.toggleMute) return;
    NDAudio.toggleMute(cat);
    renderAudioSettings();
}
function resetAudioMixer() { // P21: сброс к дефолтам (музыка выключена, SFX тихо — правило 20)
    if (typeof NDAudio === 'undefined' || !NDAudio.reset) return;
    NDAudio.reset();
    renderAudioSettings();
    showToast('🔊 Звук сброшен', 'Музыка выключена, эффекты — тихо', 'save');
}
function initAudioSettings() {
    renderAudioSettings();
    document.addEventListener('input', function(e) { // P21: слайдер громкости (input = живой drag, change его не покрывает)
        var t = e.target;
        if (!t || !t.classList || !t.classList.contains('audio-vol') || !t.dataset.cat) return;
        if (typeof NDAudio === 'undefined' || !NDAudio.setVol) return;
        NDAudio.setVol(t.dataset.cat, (parseInt(t.value, 10) || 0) / 100);
        var pct = document.getElementById('audio-pct-' + t.dataset.cat);
        if (pct) pct.textContent = t.value + '%';
    });
    try { // пере-рендер при каждом открытии модалки (как renderPerfStatus)
        var mo = new MutationObserver(function(muts){
            for (var i=0;i<muts.length;i++) { if (muts[i].target && muts[i].target.classList && muts[i].target.classList.contains('show')) { renderAudioSettings(); break; } }
        });
        var sm = document.getElementById('syncModal');
        if (sm) mo.observe(sm, { attributes: true, attributeFilter: ['class'] });
    } catch(e) {}
}
initAudioSettings();
function initNotifs() {
updateNotifBtn();
if (notifEnabled && Notification.permission === 'granted') scheduleNotifs();
}
initNotifs();
function initPerfMode() {
    var P = window.NeuroDeckPerf;
    if (!P) return;
    // Живое переключение эко-режима: пыль/частицы перещёлкиваются без перезагрузки.
    P.onEcoModeChange(function(isEco) {
        window.__ndSetEcoMode(isEco);
    });
    // Текущее состояние применяется сразу (настройка из прошлой сессии).
    if (typeof window.__ndSetEcoMode === 'function') {
        window.__ndSetEcoMode(P.isEco());
    }
}
initPerfMode();
document.getElementById('syncModal').addEventListener('click', (e) => { if (e.target.id === 'syncModal') closeSyncModal(); });
document.getElementById('starterDeckModal').addEventListener('click', (e) => { if (e.target.id === 'starterDeckModal') closeStarterDeck(); });
(function(m) { if (m) m.addEventListener('click', (e) => { if (e.target.id === 'bossRewardModal') closeBossRewardModal(); }); })(document.getElementById('bossRewardModal')); // C5
document.getElementById('syncFileInput').addEventListener('change', importSyncFile);
(function(el) { if (el) el.addEventListener('change', renderStepInputs); })(document.getElementById('goalSteps')); // CSP: бывший inline onchange
document.getElementById('taskName').addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); createTask(); } }); // QA1-M4: Enter сабмитит форму задачи
// ===================== Модалки: очередь, a11y-хром, фокус-ловушка, BackButton (QA1-M2/M7, QA5-H1) =====================
var _pendingModal = null;
var _modalTimer = null;
function scheduleModal(fn, ms) { _modalTimer = setTimeout(function() { _modalTimer = null; enqueueModal(fn); }, ms); } // Г5-Ф: отслеживаемый таймер
function cancelPendingModal() { if (_modalTimer) { clearTimeout(_modalTimer); _modalTimer = null; } _pendingModal = null; } // Г5-Ф: полная отмена (таймер + очередь)
/* ===================== Г5-Ф: хроника кампании (localStorage, cap 50 — вне сейва: байт-стабильность) ===================== */
function addChronicle(icon, text) {
  try {
    var list = JSON.parse(localStorage.getItem('neurodeck_chronicle') || '[]');
    if (!Array.isArray(list)) list = [];
    list.unshift({ d: getMSKDayKey(), icon: String(icon || '•'), text: String(text || '').slice(0, 200) });
    localStorage.setItem('neurodeck_chronicle', JSON.stringify(list.slice(0, 50)));
  } catch (e) {}
}
function chronicleList() { try { var l = JSON.parse(localStorage.getItem('neurodeck_chronicle') || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
function showChronicle() {
  var modal = document.getElementById('chronicleModal');
  if (!modal) return;
  var rows = chronicleList().map(function(e) {
    return '<div class="km-chron-row"><span class="km-chron-ico">' + e.icon + '</span><span class="km-chron-text">' + esc(e.text) + '</span><span class="km-chron-day">' + esc(e.d) + '</span></div>';
  });
  document.getElementById('chronicleBody').innerHTML = rows.length ? rows.join('') : '<div class="empty-state">Летопись пуста — история ещё не началась.</div>';
  modal.classList.add('show');
}
function closeChronicle() { var m = document.getElementById('chronicleModal'); if (m) m.classList.remove('show'); }
function enqueueModal(fn) {
    if (document.querySelectorAll('.modal-overlay.show').length === 0) { haptic('light'); fn(); } // волна 2: тактильный отклик на открытие модалки
    else _pendingModal = fn; // QA1-M2: returnModal и weeklyReport показываются ПО ОДНОЙ
}
function dequeuePendingModal() {
    if (_pendingModal && document.querySelectorAll('.modal-overlay.show').length === 0) { var fn = _pendingModal; _pendingModal = null; haptic('light'); fn(); }
}
var _prevShown = 0;
function updateModalChrome() {
    var shown = document.querySelectorAll('.modal-overlay.show');
    var hidden = shown.length > 0;
    ['.app', '.bottom-nav'].forEach(function(sel) {
        var el = document.querySelector(sel);
        if (!el) return;
        if (hidden) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden'); // QA5-H1b: фон скрыт от SR
    });
    if (shown.length > _prevShown) {
        var top = shown[shown.length - 1];
        var tgt = top.querySelector('[data-autofocus]');
        if (tgt) setTimeout(function() { try { tgt.focus(); } catch (e) {} }, 60); // QA5-H1d: автофокус в forge/sync
    }
    if (shown.length === 0 && _prevShown > 0) dequeuePendingModal();
    _prevShown = shown.length;
    updateBackButton(shown);
    updateMainButton(); // модалки открываются/закрываются — CTA штурма прячется/возвращается
}
function activeViewName() {
    var el = document.querySelector('.view.active');
    return el ? el.id.replace('view-', '') : 'deck';
}
function updateBackButton(shown) { // QA1-M7 + волна 2: модалка → закрыть верхнюю; иначе вкладка → «домой»; иначе скрыть
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        if (!tg || !tg.BackButton) return;
        var vis = shown || document.querySelectorAll('.modal-overlay.show');
        var onlyConfirm = vis.length === 1 && vis[0].id === 'confirmOverlay';
        var needBack = vis.length > 0 ? !onlyConfirm : (activeViewName() !== 'deck');
        if (needBack) {
            tg.BackButton.show();
            if (!tg.BackButton._ndBound) {
                tg.BackButton._ndBound = true;
                tg.BackButton.onClick(function() {
                    var list = document.querySelectorAll('.modal-overlay.show');
                    if (list.length > 0) {
                        var t = list[list.length - 1];
                        if (t && t.id !== 'confirmOverlay') closeOverlayEl(t); // конфирм закрывается только своими кнопками
                        return;
                    }
                    // Android «назад» из вкладки больше не убивает приложение — ведём на «Колоду»
                    if (activeViewName() !== 'deck' && typeof switchView === 'function') switchView('deck');
                });
            }
        } else tg.BackButton.hide();
    } catch (e) {}
}
function updateMainButton() { try { var tg = window.Telegram && window.Telegram.WebApp; if (tg && tg.MainButton) tg.MainButton.hide(); } catch (e) {} }
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab') return;
    var shown = document.querySelectorAll('.modal-overlay.show');
    if (!shown.length) return;
    var modal = shown[shown.length - 1];
    var list = [];
    modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])').forEach(function(el) {
        if (!el.disabled && el.offsetParent !== null) list.push(el);
    });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); } // QA5-H1a: фокус-ловушка Tab
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
(function initModalA11y() {
    try {
        var mo = new MutationObserver(function() { updateModalChrome(); });
        document.querySelectorAll('.modal-overlay').forEach(function(o) { mo.observe(o, { attributes: true, attributeFilter: ['class'] }); });
    } catch (e) {}
    updateModalChrome();
})();
(function initBnavHint() { // QA1-M5: подсказка при горизонтальном переполнении нижней навигации
    var nav = document.querySelector('.bottom-nav');
    if (!nav) return;
    var check = function() { if (nav.scrollWidth > nav.clientWidth + 2) hintOnce('bnav_scroll', 'Нижнее меню прокручивается по горизонтали — покажи остальные разделы.'); };
    check();
    window.addEventListener('resize', check);
})();
document.addEventListener('keydown', (e) => {
if ((e.ctrlKey || e.metaKey) && e.key === 's') {
e.preventDefault();
openSyncModal();
}
});
var MODAL_CLOSE_FNS = {
goalModal: closeGoalModal, forgeModal: closeForge, editCardModal: closeEditCard,
syncModal: closeSyncModal, returnModal: closeReturnModal,
weeklyReportModal: closeWeeklyReportModal,
starterDeckModal: closeStarterDeck, taskModal: closeTaskModal,
bossRewardModal: closeBossRewardModal // C5: итоги босса — выбор награды
};
function closeOverlayEl(overlay) {
var fn = MODAL_CLOSE_FNS[overlay.id];
if (typeof fn === 'function') fn();
else overlay.classList.remove('show');
}
document.addEventListener('keydown', function(e) {
if (e.key !== 'Escape') return;
var visible = document.querySelectorAll('.modal-overlay.show');
var top = visible[visible.length - 1];
if (!top || top.id === 'confirmOverlay') return;
closeOverlayEl(top);
});
document.addEventListener('click', function(e) {
if (!e.target.classList || !e.target.classList.contains('modal-overlay')) return;
if (e.target.id === 'confirmOverlay') return;
closeOverlayEl(e.target);
});
const dustCanvas = document.getElementById('dustCanvas');
const dustCtx = dustCanvas.getContext('2d');
let dustParticles = [];
function resizeDust() { dustCanvas.width = window.innerWidth; dustCanvas.height = window.innerHeight; }
resizeDust(); window.addEventListener('resize', resizeDust);
class Dust {
constructor() { this.x = Math.random() * dustCanvas.width; this.y = Math.random() * dustCanvas.height; this.vx = (Math.random() - 0.5) * 0.3; this.vy = -0.1 - Math.random() * 0.2; this.size = 0.5 + Math.random() * 1.5; this.alpha = 0.2 + Math.random() * 0.4; this.color = '#d4a574'; }
update() { this.x += this.vx; this.y += this.vy; this.vx += (Math.random() - 0.5) * 0.02; if (this.y < -10 || this.x < -10 || this.x > dustCanvas.width + 10) { this.x = Math.random() * dustCanvas.width; this.y = dustCanvas.height + 10; } }
draw(ctx) { ctx.save(); ctx.globalAlpha = this.alpha; ctx.fillStyle = this.color; ctx.shadowBlur = 6; ctx.shadowColor = this.color; ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
}
for (var i = 0; i < 60; i++) dustParticles.push(new Dust());
var dustRunning = !ecoOn();
var _dustTs = 0;
function animateDust(ts) {
if (!dustRunning) return;
requestAnimationFrame(animateDust);
if (ts && ts - _dustTs < 33) return; // QA2-M1: ~30fps троттлинг (пропуск кадров)
_dustTs = ts || 0;
dustCtx.clearRect(0, 0, dustCanvas.width, dustCanvas.height);
dustCanvas.style.opacity = 0.6;
dustParticles.forEach(d => { d.update(); d.draw(dustCtx); });
}
if (dustRunning) animateDust();
const canvas = document.getElementById('particles');
const ctx = canvas.getContext('2d');
let particles = [];
function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
resizeCanvas(); window.addEventListener('resize', resizeCanvas);
class Particle {
constructor(x, y, o) { o = o || {}; this.x = x; this.y = y; this.vx = o.vx !== undefined ? o.vx : (Math.random() - 0.5) * 4; this.vy = o.vy !== undefined ? o.vy : (Math.random() - 0.5) * 4 - 2; this.life = o.life !== undefined ? o.life : 1; this.decay = o.decay !== undefined ? o.decay : 0.015; this.size = o.size !== undefined ? o.size : 3; this.color = o.color || '#d4a574'; this.glow = o.glow !== undefined ? o.glow : true; this.gravity = o.gravity !== undefined ? o.gravity : 0.05; this.shape = o.shape || 'circle'; this.rotation = Math.random() * Math.PI * 2; this.rotSpeed = (Math.random() - 0.5) * 0.2; }
update() { this.x += this.vx; this.y += this.vy; this.vy += this.gravity; this.vx *= 0.99; this.life -= this.decay; this.rotation += this.rotSpeed; }
draw(ctx) {
ctx.save(); ctx.globalAlpha = Math.max(0, this.life);
if (this.glow) { ctx.shadowBlur = 15; ctx.shadowColor = this.color; }
ctx.fillStyle = this.color;
ctx.translate(this.x, this.y);
ctx.rotate(this.rotation);
if (this.shape === 'spark') ctx.fillRect(-this.size * 2, -this.size / 2, this.size * 4, this.size);
else if (this.shape === 'star') {
ctx.beginPath();
for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const r = i % 2 === 0 ? this.size : this.size / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
ctx.closePath(); ctx.fill();
} else { ctx.beginPath(); ctx.arc(0, 0, this.size, 0, Math.PI * 2); ctx.fill(); }
ctx.restore();
}
}
var particlesRunning = !ecoOn();
function burstParticles(x, y, count, o) { o = o || {}; var MAX_PARTICLES = 500; if (particles.length + count > MAX_PARTICLES) { particles.splice(0, particles.length + count - MAX_PARTICLES); } for (var i = 0; i < count; i++) { var a = (i / count) * Math.PI * 2; var sp = (o.speed !== undefined ? o.speed : 6) * (0.5 + Math.random() * 0.5); particles.push(new Particle(x, y, Object.assign({}, o, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp }))); } }
var _partTs = 0, _hadPart = false;
function animate(ts) { if (!particlesRunning) return; requestAnimationFrame(animate); if (ts && ts - _partTs < 33) return; _partTs = ts || 0; if (!particles.length) { if (_hadPart) { ctx.clearRect(0, 0, canvas.width, canvas.height); _hadPart = false; } return; } _hadPart = true; ctx.clearRect(0, 0, canvas.width, canvas.height); particles = particles.filter(p => p.life > 0); particles.forEach(p => { p.update(); p.draw(ctx); }); } // QA2-M1: ~30fps троттлинг
if (particlesRunning) animate();
document.addEventListener('visibilitychange', function() {
if (document.hidden) {
dustRunning = false;
particlesRunning = false;
} else if (!ecoOn()) {
if (!dustRunning) { dustRunning = true; animateDust(); }
if (!particlesRunning) { particlesRunning = true; animate(); }
}
});
const shakeWrap = document.getElementById('shakeWrap');
function screenShake(intensity, duration) {
if (ecoOn()) return;
intensity = intensity || 8; duration = duration || 400;
const t0 = performance.now();
function shake(now) {
const e = now - t0; if (e > duration) { shakeWrap.style.transform = ''; return; }
const p = 1 - e / duration, c = intensity * p;
shakeWrap.style.transform = 'translate(' + ((Math.random() - 0.5) * c * 2) + 'px, ' + ((Math.random() - 0.5) * c * 2) + 'px) rotate(' + ((Math.random() - 0.5) * c * 0.3) + 'deg)';
requestAnimationFrame(shake);
}
requestAnimationFrame(shake);
}
function spawnBloodRain(n) { if (ecoOn()) return; for (let i = 0; i < n; i++) { setTimeout(() => { const d = document.createElement('div'); d.className = 'blood-drop'; d.style.left = (Math.random() * 100) + 'vw'; d.style.animationDuration = (1 + Math.random() * 1.5) + 's'; d.style.opacity = 0.4 + Math.random() * 0.6; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); }, i * 30); } }
var toastQueue = [];
var toastActive = false;
function showToast(title, body, type, action) { // #89: action={label, fn} — тост с кнопкой (5с), обратная совместимость: без action — как раньше
if (toastQueue.length >= 3) toastQueue.shift();
toastQueue.push({ title: title, body: body, type: type, action: action || null });
if (!toastActive) playNextToast();
}
function playNextToast() {
var t = toastQueue.shift();
if (!t) { toastActive = false; return; }
toastActive = true;
var type = t.type || '';
const el = document.getElementById('toast');
el.querySelector('.t-title').textContent = t.title;
el.querySelector('.t-body').textContent = t.body;
var actBtn = el.querySelector('.t-action');
if (actBtn) {
if (t.action && typeof t.action.fn === 'function') { actBtn.style.display = ''; actBtn.textContent = t.action.label || 'OK'; actBtn.onclick = function() { t.action.fn(); }; }
else { actBtn.style.display = 'none'; actBtn.onclick = null; }
}
el.style.borderLeftColor = type === 'blood' ? 'var(--blood-bright)' : type === 'crit' || type === 'save' ? '#fbbf24' : 'var(--gold-bright)';
el.style.borderColor = type === 'blood' ? 'var(--blood)' : type === 'crit' || type === 'save' ? '#fbbf24' : 'var(--gold)';
el.classList.remove('show'); void el.offsetWidth; el.dataset.ttype = type; el.classList.add('show');
setTimeout(() => { el.classList.remove('show'); setTimeout(playNextToast, 200); }, t.action ? 5000 : 2500);
}
var _spiritT = null;
function spiritSay(t) { const el = document.getElementById('spiritMsg'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); clearTimeout(_spiritT); _spiritT = setTimeout(function() { el.classList.remove('show'); }, 4000); } // явное снятие: при reduced-motion анимации нет, иначе шёпот висел бы вечно
function ndC3On() { return true; } // Ф4: «Королевство» — единственная кампания
function ndGold(d) { ndC3Pend(d > 0 ? 'onGold' : 'onSpend', Math.abs(d)); }
function ndGoldNow() { var s = window.NDC3 && NDC3.getState(); return s ? s.res.g : 0; }
function ndDeedGoldLeft() { var s = window.NDC3 && NDC3.getState(); return s ? Math.max(0, 10 - (s.gd || 0)) : 10; }
function ndGoldCredit(n, src) { var b = ndGoldNow(); goldGain(n, src); return Math.max(0, ndGoldNow() - b); }
function ndT(a, k) { return window.ndKt ? ndKt(k) : ''; }
function dungeonConfirm(title, body, yesLabel, noLabel) {
return new Promise(function(resolve) {
var overlay = document.getElementById('confirmOverlay');
document.getElementById('confirmTitle').textContent = title;
document.getElementById('confirmBody').innerHTML = body;
var yesBtn = document.getElementById('confirmYes'), noBtn = document.getElementById('confirmNo');
var yesWas = yesBtn.textContent, noWas = noBtn.textContent; // подписи кнопок — только на время этого диалога
if (yesLabel) yesBtn.textContent = yesLabel;
if (noLabel) noBtn.textContent = noLabel;
overlay.classList.add('show');
function cleanup(result) {
overlay.classList.remove('show');
yesBtn.onclick = null;
noBtn.onclick = null;
yesBtn.textContent = yesWas;
noBtn.textContent = noWas;
resolve(result);
}
yesBtn.onclick = function() { cleanup(true); };
noBtn.onclick = function() { cleanup(false); };
});
}
function updateProgressFill(pct) {
const fillEl = document.getElementById('progressFill');
if (fillEl) fillEl.style.width = pct + '%';
const sliderEl = document.getElementById('progressSlider');
if (sliderEl) sliderEl.setAttribute('aria-valuenow', String(Math.round(pct)));
}
// туман — готовая бесшовная текстура img/fog.webp, дрейф чистым CSS-transform (прежний SVG feTurbulence+blur на весь экран и parallax по mousemove убраны)
var pendingOnboarding = false;
function hintOnce(key, text) {
var flag = null;
try { flag = localStorage.getItem('neurodeck_hint_' + key); if (!flag) localStorage.setItem('neurodeck_hint_' + key, '1'); } catch (e) { return; }
if (flag) return;
showToast('💡 Подсказка', text);
}
var VIEW_HINTS = {
quests: 'Задача с дедлайном: успел — сундук (💰 или XP), просрочил — призрак забирает 💰 по ночам.',
strongholds: 'Каждое дело даёт ход герою своей сферы. Веди героев по карте, нанимай армию и бей оплоты пороков.',
hero: 'Ранги карточек усиливают тактики в бою (5–25%), дают больше ходов и ослабляют логова пороков при ранг-апе.',
inv: 'Реликвии усиливают Королевство (атака, оборона, доход, скидки — без лишних ходов). Надевай в слоты.',
stats: 'Дневник Королевства: 4 сферы жизни, стрики, XP и история дней.'
};
function startOnboarding() {
var overlay = document.createElement('div');
overlay.className = 'onboarding-overlay';
overlay.innerHTML =
'<div class="onboarding-card">' +
'<div class="onboarding-icon"><span>NEURODECK</span></div>' +
'<div class="onboarding-title">Добро пожаловать, Владыка</div>' +
'<div class="onboarding-text">' +
'Карточки — твои реальные дела: <b>✓</b> даёт ход герою своей сферы и <b class="c3-gold">+1 💰</b>, честный пропуск <b>✕</b> — вдвое меньше теней, чем молчание.<br><br>' +
ndT('Ходы двигают героев по карте Королевства: <b>шахты → города → армия → оплоты пороков</b>.<br><br>' +
'Каждый понедельник пороки исполняют объявленный план — <b>укрепляй рубежи и закрывай дела сферы</b>.<br><br>', 'onb') +
'<span class="onb-dim">Подсказки будут появляться по мере знакомства с системами.</span>' +
'</div>' +
'<button type="button" class="demo-btn primary onb-cta">Начать поход</button>' +
'</div>';
overlay.querySelector('button').addEventListener('click', function() {
overlay.classList.remove('show');
setTimeout(function() { overlay.remove(); }, 300);
localStorage.setItem('neurodeck_onboarding_done', '1');
spiritSay('«Дорога ждёт, Владыка. Отбей своё золото у лени.»');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 30, { color: '#d4a574', speed: 4, decay: 0.015, size: 2, shape: 'spark', gravity: 0.05 });
});
document.body.appendChild(overlay);
setTimeout(function() { overlay.classList.add('show'); }, 50);
}
var ND_BOT_USERNAME = 'NeuroDeckBot'; // бот-компаньон (bot/polling.js): /start <режим> применяет настройку
function openBotSettings(mode) { // волна 2: честная связка app↔бот вместо заглушки с TODO
    var url = 'https://t.me/' + ND_BOT_USERNAME + '?start=' + mode;
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
        else window.open(url, '_blank');
    } catch (e) { window.open(url, '_blank'); }
    var msgs = {
        daily: 'Откроется бот — нажми «Старт», и напоминание придёт каждый день в 21:30 МСК',
        sunday: 'Откроется бот — нажми «Старт», и получишь напоминание перед понедельничным ходом пороков',
        off: 'Откроется бот — нажми «Старт», и напоминания выключатся'
    };
    showToast('🔔 Напоминания', msgs[mode] || 'Настройка применяется в боте — подтверди «Старт»');
}
function showReminderFreqToast(mode) { openBotSettings(mode); } // легаси-алиас кнопок синхры
function fullWipeAll() {
dungeonConfirm('💀 ПОЛНЫЙ СБРОС', 'Удалить ВСЁ: карточки, уровень, казну, Королевство, квесты?<br><b class="ret-loss">Это полный вайп. Необратимо.</b>').then(function(ok) {
if (!ok) return;
HERO.level = 1; HERO.xp = 0; HERO.xpToNext = 50; HERO.totalXp = 0; HERO.gold = 30;
HERO.name = 'Странник'; HERO.title = '«Тот, кто только начал путь»';
HERO.consecutivePerfectDays = 0; HERO.dailyCompletions = 0; HERO.dailySkips = 0;
HERO.lastSessionAt = Date.now(); HERO.dailyUniqueStats = {}; HERO.cardHistory = {}; HERO.lastWeeklyReport = null;
HERO.streakShields = 0;
Object.keys(STATS).forEach(function(k) { STATS[k].value = 3; STATS[k].attributePoints = 0; });
FORGED = []; forgedIdCounter = 100;
TASKS = []; taskIdCounter = 1;
GOALS = []; goalIdCounter = 1;
strongholds = null; ensureStrongholdState();
army = { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 0 };
siege = { week: 1, lastResult: null, assaultDay: null, wkSkips: 0, wkTaskFails: 0, retriedThisWeek: false, rams: 0, ladders: 0, approach: 'assault' }; // C4: осадный склад обнуляется; P11: подход — норма «Штурм» (схема v14)
hirePool = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 };
dailyQuests = null; throne = 0; lastDayReset = null; lastWeekReset = getThisMondayKey();
xpHistory = []; bloodOath = null;
season = STATE_GUARDS.sanitizeSeason({ num: 1, start: getMSKDayKey() }, getMSKDayKey());
var wasVpsLinked = typeof NDVpsSync !== 'undefined' && NDVpsSync && typeof NDVpsSync.isLinked === 'function' && NDVpsSync.isLinked();
try {
if (wasVpsLinked) NDVpsSync.unlink();
for (var _wi = localStorage.length - 1; _wi >= 0; _wi--) {
var _wk = localStorage.key(_wi);
if (_wk && (_wk.indexOf('neurodeck_') === 0 || _wk.indexOf('nd_') === 0)) localStorage.removeItem(_wk);
}
} catch(e) {}
window.__ndC3Raw = undefined; window.__ndC3Early = null;
if (window.NDC3 && typeof NDC3.reset === 'function') NDC3.reset();
// location.reload() → свежая загрузка: saveGameState здесь НЕ вызывать,
// иначе ever_saved=1 воскресает и старт-колода не вернётся (QA-lead O-10)
if (!wasVpsLinked) {
try { var csR = getCloudStorage(); if (csR) csR.removeItem(CLOUD_META_KEY, function(){}); } catch(e) {}
}
if (typeof clearIDBSave === 'function') { clearIDBSave(function() { location.reload(); }); return; } // R2 M3: IDB-копия не должна воскресить стёртое
location.reload();
});
}
function newGameKeepCards() {
dungeonConfirm('🔄 Новая игра', 'Сбросить весь прогресс?<br><b>Карточки сохранятся.</b><br><span style="color:var(--blood-bright)">Необратимо.</span>').then(function(ok) {
if (!ok) return;
var freshHero = STATE_GUARDS.sanitizeHero({ name: 'Странник', title: '«Тот, кто только начал путь»', gold: 30 });
Object.keys(HERO).forEach(function(k) { if (!Object.prototype.hasOwnProperty.call(freshHero, k)) delete HERO[k]; });
Object.keys(freshHero).forEach(function(k) { HERO[k] = freshHero[k]; });
Object.keys(STATS).forEach(function(k) { STATS[k].value = 3; STATS[k].attributePoints = 0; });
strongholds = null; ensureStrongholdState();
army = { units: { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 }, week: 0 };
siege = { week: 1, lastResult: null, assaultDay: null, wkSkips: 0, wkTaskFails: 0, retriedThisWeek: false, rams: 0, ladders: 0, approach: 'assault' }; // C4: осадный склад обнуляется; P11: подход — норма «Штурм» (схема v14)
hirePool = { t1: 0, t2: 0, t3: 0, t4: 0, t5: 0, t6: 0, t7: 0 };
TASKS = []; taskIdCounter = 1;
GOALS = []; goalIdCounter = 1;
INVENTORY.backpack = [];
INVENTORY.loadouts = [null,null];
Object.keys(INVENTORY.equipped).forEach(function(sl) { INVENTORY.equipped[sl] = null; });
uidCounter = 10; selectedItemId = null;
armView.sample = armView.ring = ''; armView.current = armView.zoom = false;
dailyQuests = null; throne = 0; lastDayReset = null; lastWeekReset = getThisMondayKey();
season = STATE_GUARDS.sanitizeSeason({ num: 1, start: getMSKDayKey() }, getMSKDayKey());
xpHistory = []; bloodOath = null;
window.__ndC3Raw = undefined; window.__ndC3Early = null;
try { localStorage.removeItem('neurodeck_full_save'); localStorage.removeItem('neurodeck_backup'); localStorage.removeItem('neurodeck_cards_backup'); localStorage.removeItem('neurodeck_goals'); localStorage.removeItem('nd_c3_lastwk'); localStorage.removeItem('nd_cloud_base'); } catch(e) {}
if (window.NDC3 && typeof NDC3.reset === 'function') NDC3.reset();
ndC3SyncRelics(false);
if (window.NDC3 && NDC3.enabled()) NDC3.ensure(); // аудит 2026-12-07 P1: «Новая игра» сбрасывает и Королевство (чистая карта, неделя 0, 40 💰, без старого наследия)
localStorage.removeItem('neurodeck_onboarding_done');
var isVpsNg = typeof NDVpsSync !== 'undefined' && NDVpsSync && typeof NDVpsSync.isLinked === 'function' && NDVpsSync.isLinked();
if (!isVpsNg) {
try { var csR = getCloudStorage(); if (csR) { csR.removeItem(CLOUD_META_KEY, function(){}); } } catch(e) {}
}
saveGameState();
HERO.xpToNext = getXpToNext(HERO.level);
renderCards(); renderDashboard(); renderStrongholds(); renderTasks(); updateHeroUI(); renderGoals(); renderBackpack(); renderSlots(); updateTotalBonuses(); renderStats(); updateStrongholdProgress();
spiritSay('«С чистого листа, Владыка. Дорога ждёт.»');
showToast('🔄 Новая игра', 'Карточки сохранены. Прогресс сброшен.', 'save');
});
}
try { if (navigator.webdriver) document.documentElement.classList.add('nd-webdriver'); } catch (e) {} // DS2.0: входные анимации ломают тапы харнессов — в авто-браузерах выключаем
ensureStrongholdState();
if (!dailyQuests || typeof dailyQuests !== 'object') dailyQuests = { day: getMSKDayKey(), done: {}, quests: [], progress: {} };
loadGameState();
migratePomodoroFlags(); // Ф0.5: одноразовая миграция флагов помодоро из localStorage в сейв (до чеков суток, чтобы sweep ниже уже работал с сейвом)
checkDailyReset();
checkBloodOath();
HERO.xpToNext = getXpToNext(HERO.level);
renderStats();
updateHeroUI();
renderGoals();
renderTasks();
renderStrongholds();
updateStrongholdProgress();
renderCards();
renderDashboard();
sweepExpiredPomodoros();
importFromHash();
(function initStartParam() { // deep link: t.me/<bot>/<app>?startapp=strongholds → сразу нужная вкладка
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        var sp = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
        if (!sp) return;
        var map = { strongholds: 'strongholds', siege: 'strongholds', deck: 'deck', quests: 'quests', hero: 'hero', inv: 'inv', inventory: 'inv', stats: 'stats' };
        var view = map[String(sp).trim().toLowerCase()];
        if (view && typeof switchView === 'function') setTimeout(function() { switchView(view); }, 300);
    } catch (e) {}
})();
var _tgHomeStatus = '', _tg8Bound = false, TG_HOME_KEY = 'nd_tg_home_v1';
function ndTgAtLeast(ver) {
    try { var tg = window.Telegram && window.Telegram.WebApp; return Boolean(tg && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast(ver)); } catch (e) { return false; }
}
function ndTgCanFullscreen() {
    var tg = window.Telegram && window.Telegram.WebApp;
    return Boolean(ndTgAtLeast('8.0') && tg && typeof tg.requestFullscreen === 'function');
}
function ndTgIsFullscreen() {
    var tg = window.Telegram && window.Telegram.WebApp;
    return Boolean(tg && tg.isFullscreen);
}
function ndTgSyncSafeArea() {
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        var fs = Boolean(tg && tg.isFullscreen);
        if (document.body) document.body.classList.toggle('tg-fullscreen', fs);
        var top = 0, bot = 0;
        if (fs && tg) {
            top = ((tg.safeAreaInset && tg.safeAreaInset.top) || 0) + ((tg.contentSafeAreaInset && tg.contentSafeAreaInset.top) || 0);
            bot = ((tg.safeAreaInset && tg.safeAreaInset.bottom) || 0) + ((tg.contentSafeAreaInset && tg.contentSafeAreaInset.bottom) || 0);
        }
        document.documentElement.style.setProperty('--tg-safe-top', Math.max(0, Math.round(top)) + 'px');
        document.documentElement.style.setProperty('--tg-safe-bottom', Math.max(0, Math.round(bot)) + 'px');
    } catch (e) {}
}
function ndTgToggleFullscreen() {
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        if (!ndTgCanFullscreen()) return false;
        if (tg.isFullscreen && typeof tg.exitFullscreen === 'function') tg.exitFullscreen();
        else tg.requestFullscreen();
        return true;
    } catch (e) { return false; }
}
function ndTgCanAddHome() {
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        if (!ndTgAtLeast('8.0') || !tg || typeof tg.addToHomeScreen !== 'function') return false;
        if (_tgHomeStatus === 'added' || _tgHomeStatus === 'unsupported') return false;
        var st = localStorage.getItem(TG_HOME_KEY);
        if (st === 'added' || st === 'dismissed') return false;
        var maxS = (FORGED || []).reduce(function(m, c) { return Math.max(m, (c && c.streak) || 0); }, 0);
        return maxS >= 7 || ((HERO && HERO.consecutivePerfectDays) || 0) >= 7;
    } catch (e) { return false; }
}
function ndTgAddHome() {
    try {
        var tg = window.Telegram && window.Telegram.WebApp;
        if (!ndTgCanAddHome()) return false;
        tg.addToHomeScreen();
        return true;
    } catch (e) { return false; }
}
function ndTgDismissHome() {
    try { localStorage.setItem(TG_HOME_KEY, 'dismissed'); } catch (e) {}
    renderDashboard();
}
function initTelegram8(tg) {
    if (!tg || !ndTgAtLeast('8.0') || _tg8Bound) return;
    _tg8Bound = true;
    try {
        if (tg.SettingsButton && typeof tg.SettingsButton.show === 'function') {
            tg.SettingsButton.show();
            if (typeof tg.SettingsButton.onClick === 'function') {
                tg.SettingsButton.onClick(function() {
                    if (typeof openSyncModal === 'function') {
                        openSyncModal();
                        if (window.NDAI && typeof NDAI.syncSettingsUI === 'function') NDAI.syncSettingsUI();
                        if (window.NDVpsSync && typeof NDVpsSync.renderSection === 'function') NDVpsSync.renderSection();
                        if (window.NDNative && typeof NDNative.renderReminderSection === 'function') NDNative.renderReminderSection();
                    }
                });
            }
        }
        if (typeof tg.checkHomeScreenStatus === 'function') {
            tg.checkHomeScreenStatus(function(status) {
                _tgHomeStatus = String(status || '');
                if (_tgHomeStatus === 'added') { try { localStorage.setItem(TG_HOME_KEY, 'added'); } catch (e) {} }
                renderDashboard();
            });
        }
        if (typeof tg.onEvent === 'function') {
            var onLayout = function() {
                ndTgSyncSafeArea();
                if (typeof renderCampaign3 === 'function') renderCampaign3();
                if (window.NDC3BattleUI && typeof NDC3BattleUI.syncFullscreen === 'function') NDC3BattleUI.syncFullscreen();
            };
            tg.onEvent('fullscreenChanged', onLayout);
            tg.onEvent('safeAreaChanged', onLayout);
            tg.onEvent('contentSafeAreaChanged', onLayout);
            tg.onEvent('homeScreenAdded', function() {
                _tgHomeStatus = 'added';
                try { localStorage.setItem(TG_HOME_KEY, 'added'); } catch (e) {}
                showToast('📲 На главном экране', 'NeuroDeck добавлен на главный экран.', 'success');
                renderDashboard();
            });
        }
        ndTgSyncSafeArea();
    } catch (e) {}
}
window.ndTgAtLeast = ndTgAtLeast;
window.ndTgCanFullscreen = ndTgCanFullscreen;
window.ndTgIsFullscreen = ndTgIsFullscreen;
window.ndTgToggleFullscreen = ndTgToggleFullscreen;
window.ndTgSyncSafeArea = ndTgSyncSafeArea;
window.__tgReady = function(){ try{ var tg=window.Telegram&&window.Telegram.WebApp; if(tg){ tg.ready&&tg.ready(); tg.expand&&tg.expand(); tg.setHeaderColor&&tg.setHeaderColor('#0a0a0f'); tg.setBackgroundColor&&tg.setBackgroundColor('#0a0a0f'); tg.disableVerticalSwipes&&tg.disableVerticalSwipes(); applyTelegramTheme(tg); initTelegram8(tg); } }catch(e){} };
// Форс-дарк (аудит 2026-09-28): прежняя light-ветка (body.tg-light) покрывала 7 селекторов
// и выглядела сломанной — тёмные карточки на светлом фоне + рассинхрон шапки. Держим
// фирменную тьму в любой теме клиента; шапка/фон TG всегда #0a0a0f (см. __tgReady выше).
function applyTelegramTheme(tg) { try { document.body.classList.remove('tg-light'); } catch (e) {} }
window.__tgReady();

// Фаза 2 (шаг state-store №1): UI реагирует на событие состояния, а не вызывается из storage.
// Полный состав рендеров — 1:1 с прежним прямым блоком applySyncData (никто не потерян).
if (typeof NDDBus !== 'undefined' && NDDBus && typeof NDDBus.on === 'function') {
    NDDBus.on('nd:state-applied', function () {
        renderCards(); renderStats(); updateHeroUI(); renderGoals();
        renderBackpack(); renderSlots(); updateTotalBonuses();
        renderStrongholds(); updateStrongholdProgress();
        renderTasks(); renderDashboard();
    });
}
// Визуал-план фаза 1: шапка сжимается при прокрутке контента (строка «Твердыни/сезон/осада» уходит), возвращается у верха.
// Гистерезис 32/4 px — без дрожания на границе; без анимации высоты (reduced-motion/eco эквивалентны).
(function initHeaderCompact() {
    try {
        var content = document.querySelector('.content'), app = document.querySelector('.app');
        if (!content || !app) return;
        // В авто-браузерах (webdriver) сжатие шапки выключено: оно сдвигает раскладку на 28 px ПОСЛЕ прокрутки к цели клика,
        // и харнессы промахивались по кнопкам (acceptance/chaos). Для собственных тестов — флаг nd_force_compact.
        var forced = false; try { forced = localStorage.getItem('nd_force_compact') === '1'; } catch (e2) {}
        if (document.documentElement.classList.contains('nd-webdriver') && !forced) return;
        var on = false, ticking = false;
        content.addEventListener('scroll', function() {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(function() {
                ticking = false;
                var y = content.scrollTop;
                if (!on && y > 32) { on = true; app.classList.add('is-scrolled'); }
                else if (on && y < 4) { on = false; app.classList.remove('is-scrolled'); }
            });
        }, { passive: true });
    } catch (e) {}
})();
window.addEventListener('load', function(){ window.__tgReady(); });
if (FORGED.length === 0) {
    // Пустая колода — новый игрок ИЛИ очищенное хранилище (ITP-чистка iOS после
    // 7 дней, новое устройство). tryCloudRecovery из loadGameState уже проверяет
    // облако; старт-колоду придерживаем до его ответа: восстановление важнее онбординга.
    try { pendingOnboarding = !localStorage.getItem('neurodeck_onboarding_done'); } catch(e) { pendingOnboarding = false; }
    if (!getCloudStorage()) { setTimeout(function() { updateSyncBadge('offline'); }, 1500); }
    setTimeout(function holdStarterDeck(attempt) {
        attempt = attempt || 0;
        // P0 1.3: восстановление важнее онбординга — ждём проверку облака (meta ≤5 c + чанки ≤15 c) и, без лимита, пока игрок отвечает на диалог восстановления
        var _cfmOpen = false; try { var _co = document.getElementById('confirmOverlay'); _cfmOpen = !!(_co && _co.classList.contains('show')); } catch(e) {} // R2 M4: открытый диалог (импорт по ссылке) важнее старт-колоды
        if ((window.__ndCloudCheckPending && attempt < 100) || (window.__ndIdbCheckPending && attempt < 40) || window.__ndRecoveryOpen || _cfmOpen) { setTimeout(function() { holdStarterDeck(attempt + 1); }, 250); return; }
        if (FORGED.length > 0) return; // восстановились из облака — старт-колода не нужна
        showStarterDeck();
    }, 900);
} else {
if (!getCloudStorage()) { setTimeout(function() { updateSyncBadge('offline'); }, 1500); }
else { setTimeout(function() { updateSyncBadge('syncing'); smartCloudSync(); }, 2500); }
if (HERO.lastSessionAt && Date.now() - HERO.lastSessionAt > 86400000 && FORGED.length > 0) {
setTimeout(function() { enqueueModal(showReturnScreen); }, 1500);
} else {
HERO.lastSessionAt = Date.now();
}
setTimeout(() => {
spiritSay('«Дорога ждёт, Владыка. Отбей своё золото у лени.»');
burstParticles(window.innerWidth / 2, window.innerHeight / 2, 30, { color: '#d4a574', speed: 4, decay: 0.015, size: 2, shape: 'spark', gravity: 0.05 });
}, 800);
}
if (window.NDAI && typeof NDAI.init === 'function') {
    document.addEventListener('change', function(ev) {
        if (ev.target && ev.target.dataset && ev.target.dataset.aiRole) NDAI.handleAction('ai-toggle-role', { dataset: { role: ev.target.dataset.aiRole }, checked: ev.target.checked });
    });
    NDAI.init({
        getCards: function() { return FORGED; },
        getHero: function() { return HERO; },
        getDayKey: function() { return getMSKDayKey(); },
        spiritSay: function(t) { spiritSay(t); },
        toast: function(a, b, c) { showToast(a, b, c); },
        rerender: function() { renderCards(); renderDashboard(); if (typeof renderCampaign3 === 'function') renderCampaign3(); renderStats(); },
        openManualEdit: function(cardId) { openEditCardAfterRankup(cardId); },
        applyEvoPreset: function(cardId, pk) {
            var card = findCard(parseInt(cardId, 10));
            if (!card || !pk) return false;
            var changed = false;
            if (pk.path && !card.evolutionPath && card.rank !== 'SSS' && ['depth', 'frequency', 'stability'].indexOf(pk.path) >= 0) { card.evolutionPath = pk.path; changed = true; }
            if (pk.addMin) {
                var st = STATS[card.stat] || STATS.str, mp = (card.meta || '').split(' · ');
                var dur = Math.min(90, (parseInt(((card.meta || '').match(/\d+/) || [])[0], 10) || 15) + 5);
                card.meta = st.icon + ' ' + dur + ' мин · ' + (mp[1] || 'утро');
                changed = true;
            }
            if (pk.addThr) { card.masteryThreshold = Math.min(50, Math.max(MASTERY_MIN, (card.masteryThreshold || 7) + 2)); changed = true; }
            if (changed) saveGameState();
            return changed;
        },
        applyReforge: function(cardId, proposal) {
            var card = findCard(parseInt(cardId, 10));
            if (!card || !proposal) return false;
            var nm = validDisplayText(proposal.name, 40);
            if (!nm) return false;
            var st = STATS[card.stat] || STATS.str;
            var dur = Math.max(3, Math.min(90, Math.round(Number(proposal.duration) || 10)));
            var tod = ['утро', 'день', 'вечер', 'любое'].indexOf(proposal.timeOfDay) >= 0 ? proposal.timeOfDay : 'утро';
            card.name = nm;
            card.meta = st.icon + ' ' + dur + ' мин · ' + tod;
            if (typeof proposal.cue === 'string') {
                var pCue = proposal.cue.replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
                if (pCue) card.cue = pCue;
            }
            saveGameState();
            renderCards(); renderDashboard();
            showToast('⚒ Привычка перекована (ИИ)', '«' + nm + '» · ' + dur + ' мин · ' + tod, 'crit');
            return true;
        },
        applyCue: function(cardId, cue) {
            var card = findCard(parseInt(cardId, 10));
            if (!card || typeof cue !== 'string') return false;
            var clean = cue.replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
            if (!clean) return false;
            card.cue = clean;
            saveGameState();
            renderCards();
            return true;
        }
    });
}
if (typeof NDNative !== 'undefined' && NDNative && typeof NDNative.init === 'function') {
    NDNative.init({
        getCards: function() { return FORGED; },
        getHero: function() { return HERO; },
        getC3State: function() { return (window.NDC3 && typeof NDC3.getState === 'function') ? NDC3.getState() : null; },
        getDayKey: function(ts) { return getMSKDayKey(ts); },
        getSched: function() { return typeof ndSched === 'function' ? ndSched() : null; },
        completeCard: function(id) { completeCard(null, id); },
        switchView: function(v) { switchView(v); },
        toast: function(t, b, k) { showToast(t, b, k); }
    });
}