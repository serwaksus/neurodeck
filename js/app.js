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
case 'check-apk-update': if (window.NDNative && typeof NDNative.checkAppUpdate === 'function') { NDNative.checkAppUpdate(true).then(function(u) { if (!u) showToast('📱 Android APK', 'Не удалось проверить обновления', 'save'); else if (u.hasUpdate) showToast('✨ Доступна v' + u.latest, 'Открой GitHub Releases для скачивания', 'crit'); else showToast('✓ Актуальная версия', 'Установлена v' + u.current, 'save'); }); } break;
case 'toggle-deck-now': toggleDeckNow(); break;
case 'open-day-ritual': openDayRitual(); break;
case 'voice-task': voiceFillTask(); break;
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
case 'select-task-sphere': selectedTaskSphere = el.dataset.sphere; _voiceAutoSphere = false; updateTaskSphereSelection(); break; // кампания 3.0
case 'apply-task-nlp': applyTypedTaskNlp(); break;
case 'create-task': createTask(); break;
case 'complete-task': completeTask(parseInt(el.dataset.id)); break;
case 'postpone-task': postponeTask(parseInt(el.dataset.id)); break;
case 'set-deck-filter': setDeckFilter(el.dataset.filter || 'all'); break;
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
document.addEventListener('keydown', function(e) {
if ((e.key !== 'Enter' && e.key !== ' ') || e.altKey || e.ctrlKey || e.metaKey) return;
var t = e.target;
if (!t || t.isContentEditable || t.tagName === 'BUTTON' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'A') return;
var el = t.closest ? t.closest('[data-action][role="button"], [data-action][role="tab"]') : null;
if (!el) return;
e.preventDefault();
el.click();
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
let deckSortByNow = false;
try { deckSortByNow = localStorage.getItem('nd_deck_now') === '1'; } catch (e) {}
let deckFilter = 'all';
let _stackNextId = null;
function setDeckFilter(flt) {
    var allowed = { all: 1, pending: 1, body: 1, mind: 1, spirit: 1, ties: 1 };
    deckFilter = allowed[flt] ? flt : 'all';
    renderCards();
}
function cardSphereKey(card) {
    var st = card && card.stat;
    if (st === 'int') return 'mind';
    if (st === 'wil') return 'spirit';
    if (st === 'cha') return 'ties';
    return 'body';
}
function toggleDeckNow() {
    deckSortByNow = !deckSortByNow;
    try { localStorage.setItem('nd_deck_now', deckSortByNow ? '1' : '0'); } catch (e) {}
    renderCards();
    if (deckSortByNow && window.NDSmart) {
        var sl = NDSmart.SLOT_LABELS[NDSmart.getTimeSlot()] || 'Сейчас';
        showToast('⏰ Фокус по времени суток', 'Сверху дела окна «' + sl + '»', 'save');
    }
}
function openDayRitual() {
    if (!window.NDSmart || typeof dungeonConfirm !== 'function') return;
    var tk = getMSKDayKey();
    var c3s = (window.NDC3 && typeof NDC3.getState === 'function') ? NDC3.getState() : null;
    var rit = NDSmart.buildDayRitual(FORGED, HERO, c3s, tk, getMSKDayKey, Date.now(), ndSched());
    var M = window.NeuroDeckC3Model;
    var rec = (c3s && M && typeof M.recommendedMove === 'function') ? M.recommendedMove(c3s) : null;
    var activeFs = (c3s && M && typeof M.focusSiege === 'function') ? M.focusSiege(c3s) : null;
    var fsMins = activeFs ? Math.max(1, Math.ceil(Math.max(0, activeFs.end - Date.now()) / 60000)) : 0;
    var fsTarget = (activeFs && window.NeuroDeckC3Data && NeuroDeckC3Data.NODES && NeuroDeckC3Data.NODES[activeFs.n]) ? NeuroDeckC3Data.NODES[activeFs.n].name : 'Оплот Порока';
    var rows = '<div class="ritual-summary">' +
        '<div class="ritual-row"><b>Привычки:</b> ' + rit.doneCount + ' / ' + rit.totalPlanned + (rit.sparkCount ? (' · ⚡ Искр: ' + rit.sparkCount) : '') + ' · 🔥 ' + rit.streak + ' дн.</div>' +
        (rit.nextChainCard ? ('<div class="ritual-row"><b>⛓ По цепочке сейчас:</b> ' + esc(rit.nextChainCard.name) + '</div>') : '') +
        (rit.topPending.length ? ('<div class="ritual-row"><b>Ближайшие (' + esc(rit.slotLabel) + '):</b> ' + rit.topPending.map(function(c) { return esc(c.name); }).join(' · ') + '</div>') : '<div class="ritual-row">Все запланированные привычки закрыты.</div>') +
        (activeFs ? ('<div class="ritual-row"><b>⏱ Идёт Фокус-осада:</b> ' + esc(fsTarget) + ' (~' + fsMins + ' мин)</div>') : '') +
        (rec ? ('<div class="ritual-row"><b>🎯 Королевство:</b> ' + esc(rec.title) + ' — ' + esc(rec.text) + '</div>') : '') +
        (rit.patterns && rit.patterns.summary ? ('<div class="ritual-dim">📊 ' + esc(rit.patterns.summary) + '</div>') : '') +
        '</div>';
    var ctaLabel = activeFs ? '⏱ К Фокус-осаде' : (rec && rec.action !== 'go-deck' ? '🗺 В Королевство' : '✓ К колоде');
    dungeonConfirm(rit.headline, rows, ctaLabel, 'Закрыть').then(function(ok) {
        if (!ok) return;
        if (activeFs || (rec && rec.action !== 'go-deck')) {
            switchView('strongholds');
            setTimeout(function() {
                var btn = document.querySelector(activeFs ? '#c3Root [data-c3="fs-open"]' : '#c3Root [data-c3="rec-move"]');
                if (btn) btn.click();
            }, 60);
        }
    });
}
let _voiceAutoSphere = false;
function renderTaskNlpPreview(parsed, showApplyBtn) {
    var box = document.getElementById('taskVoicePreview');
    if (!box) return;
    if (!parsed) { box.hidden = true; box.innerHTML = ''; return; }
    var chips = [];
    if (parsed.deadline) {
        var md = getMSKDate(parsed.deadline);
        var dd = String(md.getUTCDate()).padStart(2, '0') + '.' + String(md.getUTCMonth() + 1).padStart(2, '0');
        var hh = String(md.getUTCHours()).padStart(2, '0') + ':' + String(md.getUTCMinutes()).padStart(2, '0');
        chips.push('<span class="tvp-chip">📅 ' + dd + ' ' + hh + '</span>');
    }
    if (parsed.tier === 'urgent') chips.push('<span class="tvp-chip is-urgent">🔥 Срочная</span>');
    else if (parsed.tier === 'light') chips.push('<span class="tvp-chip">🌿 Лёгкая</span>');
    var spNames = { body: '💪 Тело', mind: '🧠 Разум', spirit: '🕯 Дух', ties: '🤝 Связи' };
    if (parsed.sphere && spNames[parsed.sphere]) chips.push('<span class="tvp-chip">' + spNames[parsed.sphere] + '</span>');
    if (chips.length === 0) { box.hidden = true; box.innerHTML = ''; return; }
    if (showApplyBtn) chips.push('<button type="button" class="tvp-apply" data-action="apply-task-nlp">✨ Применить</button>');
    box.innerHTML = chips.join('');
    box.hidden = false;
}
function applyTypedTaskNlp() {
    var nameEl = document.getElementById('taskName');
    if (!nameEl || !nameEl.value.trim()) return;
    applyVoiceTranscript(nameEl.value);
}
function applyVoiceTranscript(text) {
    if (!text || !window.NDSmart) return;
    var parsed = NDSmart.parseVoiceTask(text);
    if (!parsed) return;
    var nameEl = document.getElementById('taskName');
    if (nameEl) nameEl.value = parsed.name;
    selectedTaskTier = parsed.tier || 'normal';
    updateTaskTierSelection();
    if (parsed.sphere) {
        selectedTaskSphere = parsed.sphere;
        _voiceAutoSphere = true;
        updateTaskSphereSelection();
    } else if (_voiceAutoSphere) {
        selectedTaskSphere = 'mind';
        _voiceAutoSphere = false;
        updateTaskSphereSelection();
    }
    var dEl = document.getElementById('taskDeadline');
    var tEl = document.getElementById('taskDeadlineTime');
    if (parsed.deadline) {
        var md = getMSKDate(parsed.deadline);
        if (dEl) dEl.value = md.getUTCFullYear() + '-' + String(md.getUTCMonth() + 1).padStart(2, '0') + '-' + String(md.getUTCDate()).padStart(2, '0');
        if (tEl) tEl.value = String(md.getUTCHours()).padStart(2, '0') + ':' + String(md.getUTCMinutes()).padStart(2, '0');
    } else {
        if (dEl) dEl.value = '';
        if (tEl) tEl.value = '';
    }
    renderTaskNlpPreview(parsed, false);
    showToast('🎤 Распознано', parsed.name, 'save');
}
function voiceFillTask() {
    var btn = document.getElementById('taskVoiceBtn');
    if (window.NDNative && typeof NDNative.isTauri === 'function' && NDNative.isTauri() && typeof NDNative.startVoiceInput === 'function') {
        if (btn) btn.classList.add('is-listening');
        NDNative.startVoiceInput().then(function(txt) {
            if (btn) btn.classList.remove('is-listening');
            if (txt) applyVoiceTranscript(txt);
            else showToast('🎤 Речь не распознана', 'Попробуй сказать короче', 'save');
        }).catch(function() {
            if (btn) btn.classList.remove('is-listening');
            showToast('🎤 Голосовой ввод недоступен', 'Введи задачу вручную', 'save');
        });
        return;
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
        showToast('🎤 Нет голосового API', 'Доступно на Android и в Chrome', 'save');
        return;
    }
    try {
        var rec = new SR();
        rec.lang = 'ru-RU';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        if (btn) btn.classList.add('is-listening');
        rec.addEventListener('result', function(ev) {
            if (btn) btn.classList.remove('is-listening');
            var txt = ev && ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
            if (txt) applyVoiceTranscript(txt);
        });
        rec.addEventListener('error', function() { if (btn) btn.classList.remove('is-listening'); showToast('🎤 Ошибка микрофона', 'Проверь доступ к микрофону', 'blood'); });
        rec.addEventListener('end', function() { if (btn) btn.classList.remove('is-listening'); });
        rec.start();
    } catch (e) {
        if (btn) btn.classList.remove('is-listening');
        showToast('🎤 Голосовой ввод недоступен', 'Введи задачу вручную', 'save');
    }
}
function renderDeckFilterBar(all, planned, tk) {
    var bar = document.getElementById('deckFilterBar');
    if (!bar) return;
    if (!all || all.length < 6) {
        bar.hidden = true;
        bar.innerHTML = '';
        if (deckFilter !== 'all') deckFilter = 'all';
        return;
    }
    var pendCount = planned.filter(function(c) {
        var done = Boolean(c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === tk);
        var spk = Boolean(window.NDSmart && NDSmart.isCardSparkedOnDay(c, tk, HERO.cardHistory));
        return !done && !spk && c.lastFailDay !== tk;
    }).length;
    var tabs = [
        { k: 'all', l: 'Все (' + all.length + ')' },
        { k: 'pending', l: 'Осталось (' + pendCount + ')' },
        { k: 'body', l: '💪 Тело' },
        { k: 'mind', l: '🧠 Разум' },
        { k: 'spirit', l: '🕯 Дух' },
        { k: 'ties', l: '🤝 Связи' }
    ];
    bar.innerHTML = tabs.map(function(t) {
        return '<button type="button" class="df-chip' + (deckFilter === t.k ? ' is-on' : '') + '" data-action="set-deck-filter" data-filter="' + t.k + '">' + t.l + '</button>';
    }).join('');
    bar.hidden = false;
}
function renderCards() {
var _nowBtn = document.getElementById('deckSortNowBtn');
if (_nowBtn) _nowBtn.classList.toggle('is-on', deckSortByNow);
const grid = document.getElementById('cardGrid');
grid.innerHTML = '';
let all = FORGED.filter(function(c) { return !c.trad; });
document.getElementById('deckCount').textContent = all.length;
_dailyPairIds = {};
dailyCardPair().forEach(function(c) { _dailyPairIds[c.id] = true; });
if (all.length === 0) {
renderDeckFilterBar(all, [], getMSKDayKey());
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
renderDeckFilterBar(all, planned, tk);
if (deckFilter === 'pending') {
    planned = planned.filter(function(c) {
        var done = Boolean(c.lastCompletedAt && getMSKDayKey(c.lastCompletedAt) === tk);
        var spk = Boolean(window.NDSmart && NDSmart.isCardSparkedOnDay(c, tk, HERO.cardHistory));
        return !done && !spk && c.lastFailDay !== tk;
    });
    offday = [];
} else if (deckFilter !== 'all') {
    planned = planned.filter(function(c) { return cardSphereKey(c) === deckFilter; });
    offday = offday.filter(function(c) { return cardSphereKey(c) === deckFilter; });
}
if (deckSortByNow && window.NDSmart && typeof NDSmart.sortCardsForNow === 'function') {
    planned = NDSmart.sortCardsForNow(planned, null, tk, getMSKDayKey, all);
}
if (planned.length === 0 && offday.length === 0 && deckFilter !== 'all') {
    grid.innerHTML = '<div class="empty-state"><div>Все привычки этой группы на сегодня закрыты ✓</div><button type="button" class="demo-btn" data-action="set-deck-filter" data-filter="all">Показать все</button></div>';
    renderGrimoire();
    return;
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
if (_stackNextId && card.id === _stackNextId && !doneToday) el.className += ' is-stack-next';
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
var _stackBadge = (_stackNextId && card.id === _stackNextId && !doneToday) ? '<span class="card-stack-badge">⛓ Следом</span>' : '';
var _nameHtml = (schedBadge || _stackBadge)
    ? '<div class="card-head"><div class="card-name">' + esc(card.name) + _stackBadge + '</div>' + schedBadge + '</div>'
    : '<div class="card-name">' + esc(card.name) + '</div>';
var _completeLabel = isPlanned ? 'Выполнить' : (schedObj.type === 'weekly' ? 'Сверх плана' : 'Вне плана');
var _warBadge = (window.NDC3 && typeof NDC3.cardWarBadge === 'function') ? NDC3.cardWarBadge(card.id, card.stat) : null;
var _warBadgeHtml = _warBadge ? '<span class="card-war-tag ' + _warBadge.cls + '" title="' + esc(_warBadge.tip) + '">' + esc(_warBadge.text) + '</span>' : '';
var _parentChain = (card.afterCardId != null) ? findCard(card.afterCardId) : null;
var _chainHtml = (_parentChain && !_parentChain.trad) ? '<div class="card-chain-tag">⛓ после «' + esc(_parentChain.name) + '»</div>' : '';
el.innerHTML =
dayBadge +
oathBadge +
'<div class="card-seal" title="Ранг ' + card.rank + '"><div class="card-rank" data-len="' + card.rank.length + '">' + card.rank + '</div></div>' +
'<div class="card-main">' +
  _nameHtml +
  (card.cue ? '<div class="card-cue">⚓ ' + esc(card.cue) + '</div>' : '') +
  _chainHtml +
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
_stackNextId = (window.NDSmart && typeof NDSmart.nextStackedCard === 'function') ? ((NDSmart.nextStackedCard(FORGED, card, todayKey, getMSKDayKey, ndSched(), HERO.cardHistory) || {}).id || null) : null;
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
FORGED.forEach(function(c) { if (c && Number(c.afterCardId) === Number(id)) delete c.afterCardId; });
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
function populateEditAfterSelect(card) {
    var row = document.getElementById('editCardAfterRow');
    var sel = document.getElementById('editCardAfter');
    if (!row || !sel) return;
    var active = FORGED.filter(function(c) { return c && !c.trad; });
    if (active.length < 2) {
        row.hidden = true;
        sel.innerHTML = '';
        return;
    }
    var opts = '<option value="">— Без привязки (по времени суток) —</option>';
    active.forEach(function(other) {
        if (other.id === card.id) return;
        if (window.NDSmart && typeof NDSmart.wouldCreateChainCycle === 'function' && NDSmart.wouldCreateChainCycle(active, card.id, other.id)) return;
        var isSel = Number(card.afterCardId) === Number(other.id);
        opts += '<option value="' + other.id + '"' + (isSel ? ' selected' : '') + '>' + esc(other.name) + '</option>';
    });
    sel.innerHTML = opts;
    row.hidden = false;
}
function openEditCardAfterRankup(cardId) {
const card = findCard(cardId);
if (!card) return;
editingCardId = cardId;
document.getElementById('editCardTitle').textContent = '⚔ Ранг повышен — эволюция и усложнение';
document.getElementById('editCardName').value = card.name;
var _cueRank = document.getElementById('editCardCue');
if (_cueRank) _cueRank.value = card.cue || '';
populateEditAfterSelect(card);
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
    hintEl.innerHTML = '🔥 Бонус стрика: <b class="txt-gold">' + streakInfo1.label + '</b>. Каждое выполнение по расписанию = +5% XP (макс ×2.0). Пропуск планового дня обнуляет стрик!';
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
    var _titleEl = document.getElementById('editCardTitle');
    if (_titleEl) _titleEl.textContent = '✏ Редактировать карточку';
    document.getElementById('editCardName').value = card.name;
    var _cueIn = document.getElementById('editCardCue');
    if (_cueIn) _cueIn.value = card.cue || '';
    populateEditAfterSelect(card);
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
    hintEl.innerHTML = '🔥 Бонус стрика: <b class="txt-gold">' + streakInfo.label + '</b>. Каждое выполнение по расписанию = +5% XP (макс ×2.0). Пропуск планового дня обнуляет стрик!';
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
var _afterEl = document.getElementById('editCardAfter');
var _afterRow = document.getElementById('editCardAfterRow');
if (_afterEl && _afterRow && !_afterRow.hidden) {
    var _aId = parseInt(_afterEl.value, 10);
    if (Number.isFinite(_aId) && _aId > 0 && _aId !== card.id && findCard(_aId) && !(window.NDSmart && NDSmart.wouldCreateChainCycle && NDSmart.wouldCreateChainCycle(FORGED, card.id, _aId))) {
        card.afterCardId = _aId;
    } else {
        delete card.afterCardId;
    }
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
const ICON_PATHS = (typeof window !== "undefined" && window.ND_ICON_PATHS) ? window.ND_ICON_PATHS : {};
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
(item.special ? '<div class="tt-bonus txt-reward">★ ' + item.special + '</div>' : '') +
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
        (goal.desc ? '<div class="goal-desc-txt">' + esc(goal.desc) + '</div>' : '') +
        '<div class="goal-meta">' +
        (deadlineStr ? '<span>📅 <b>' + deadlineStr + '</b></span>' : '') +
        countdownHtml +
        '<span>✨ <b>+' + goal.xp + ' XP</b></span>' +
        '<span class="txt-gold">💰 <b>+' + (goal.gold || 0) + '</b></span>' +
        '<span style="color:' + st.color + '">' + st.icon + ' <b>+' + goal.statBonus + ' пул</b></span>' +
        '</div>' +
        stepsHtml +
        '<div class="goal-progress-wrap"><div class="goal-progress-bar"><div class="goal-progress-fill" style="width:' + progressPct + '%"></div></div><div class="goal-progress-label"><b>' + goal.currentStep + '</b>/' + goal.totalSteps + '</div></div>' +
        '<div class="goal-actions">' +
        (!goal.completed && !goal.failed ? '<button class="goal-btn delete" data-action="delete-goal" data-id="' + goal.id + '">✕</button>' : '<button class="goal-btn goal-btn-done" disabled>' + (goal.failed ? '💀 Провалена' : '✓ Выполнено') + '</button>') +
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
                mini.innerHTML = '<svg class="icn icn-18" aria-hidden="true"><use href="#i-hero"/></svg>';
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
_voiceAutoSphere = false;
renderTaskNlpPreview(null, false);
var d = getMSKDate();
document.getElementById('taskDeadline').value = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
document.getElementById('taskDeadlineTime').value = '19:00';
updateTaskTierSelection(); updateTaskSphereSelection();
setTimeout(function() { document.getElementById('taskName').focus(); }, 100);
}
function closeTaskModal() {
document.getElementById('taskModal').classList.remove('show');
document.getElementById('taskName').value = '';
_voiceAutoSphere = false;
renderTaskNlpPreview(null, false);
selectedTaskTier = 'normal'; selectedTaskSphere = 'mind';
updateTaskTierSelection(); updateTaskSphereSelection();
}
function createTask() {
var name = validDisplayText(document.getElementById('taskName').value, 120);
if (!name) { showToast('⚠ Ошибка', 'Название задачи: добавь буквы или цифры', 'blood'); sfxError(); return; }
var dateVal = document.getElementById('taskDeadline').value;
var timeVal = document.getElementById('taskDeadlineTime').value || '19:00';
var deadline = dateVal ? new Date(dateVal + 'T' + timeVal + ':00+03:00').getTime() : null;
if (deadline && isNaN(deadline)) deadline = null;
var createdTier = selectedTaskTier;
TASKS.unshift({ id: taskIdCounter++, name: name, tier: createdTier, deadline: deadline, status: 'active', createdAt: Date.now(), doneAt: null, ghostSince: null });
if (window.NDC3 && NDC3.enabled()) TASKS[0].sphere = selectedTaskSphere; // кампания 3.0: задача идёт герою своей сферы
closeTaskModal(); renderTasks(); renderDashboard(); saveGameState();
sfxForge(); haptic('medium');
showToast('📋 Задача поставлена', TASK_TIERS[createdTier].name + ': ' + name, 'save');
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
function postponeTask(id) {
var t = findTask(id);
if (!t || t.status !== 'active' || !t.deadline) return;
var todayKey = getMSKDayKey();
if (getMSKDayKey(t.deadline) < todayKey) { showToast('⚠ Уже просрочена', 'Просроченную задачу нельзя перенести', 'blood'); return; }
var maxDl = Date.now() + 30 * 86400000;
var nextDl = t.deadline + 86400000;
if (nextDl > maxDl) { showToast('📅 Предел переноса', 'Максимум +30 дней от сегодня', 'save'); return; }
t.deadline = nextDl;
renderTasks(); renderDashboard(); saveGameState();
haptic('light');
var md = getMSKDate(nextDl);
showToast('📅 Перенесено +1 день', '«' + t.name + '» → ' + String(md.getUTCDate()).padStart(2, '0') + '.' + String(md.getUTCMonth() + 1).padStart(2, '0'), 'save');
}
function taskCard(t) {
var tier = TASK_TIERS[t.tier] || TASK_TIERS.normal;
var todayKey = getMSKDayKey();
var overdue = t.status === 'active' && t.deadline && getMSKDayKey(t.deadline) < todayKey;
var dl = 'без срока';
if (t.deadline) {
    try { dl = new Date(t.deadline).toLocaleString('ru', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { dl = new Date(t.deadline).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
}
var cls = t.status === 'ghost' ? 'ghost' : t.status === 'done' ? 'done' : overdue ? 'overdue' : '';
var actions;
if (t.status === 'active') {
var _postponeBtn = (!overdue && t.deadline) ? '<button class="task-btn postpone" data-action="postpone-task" data-id="' + t.id + '" title="Перенести срок на +1 день">+1д</button>' : '';
actions = '<button class="task-btn primary" data-action="complete-task" data-id="' + t.id + '" title="Выполнено">✓</button>' +
_postponeBtn +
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
'<div class="task-meta"><svg class="icn" aria-hidden="true"><use href="#i-timer"/></svg> ' + dl + ' · 💰' + tier.gold + ' / ✨' + tier.xp + (overdue ? ' · <b class="txt-blood">просрочена!</b>' : (_soon ? ' · <span class="task-deadline-soon">срок скоро</span>' : '')) + '</div></div>' +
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
'<div class="st-rank-row">' +
RANK_PROGRESSION.map(function(r) {
var count = FORGED.filter(function(c) { return c.rank === r; }).length;
if (count === 0) return '';
var rc = getRankColorInfo(r);
return '<div class="st-rank-chip" style="--rc-bg:' + rc.bg + '; --rc-border:' + rc.color + '40; --rc-color:' + rc.color + '"><b>' + r + '</b> × ' + count + '</div>';
}).join('') +
(FORGED.length === 0 ? '<div class="st-rank-empty">Пока нет карточек</div>' : '') +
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
    return '<svg class="st-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="XP за 7 дней">' +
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
        '«' + esc(card.name) + '» вернётся к рангу C, но даст <b class="txt-gold">+5% XP</b> всем карточкам стата ' + STATS[card.stat].icon + ' ' + STATS[card.stat].name + ' навсегда.<br><br>Текущее перерождение: ' + (card.prestige || 0) + '/3'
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
    var keys = Object.keys(history).filter(function(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }).sort().slice(-30);
    var S = ndSched();
    var pm = (window.NDSmart && typeof NDSmart.buildPatternMatrix === 'function')
        ? NDSmart.buildPatternMatrix(FORGED, HERO, Date.now(), S)
        : null;
    var hasMatrix = Boolean(pm && pm.daysTracked >= 3 && pm.totalEntries > 0);
    if (!hasMatrix && keys.length < 7) return '';

    var bestCard = null, bestCardRate = -1;
    var worstCard = null, worstCardRate = 2;
    if (keys.length >= 3) {
        FORGED.forEach(function(card) {
            if (!card.firstCompletedAt && !card.lastCompletedAt && !(card.totalCompletions > 0)) return;
            var done = 0;
            keys.forEach(function(k) {
                if (history[k] && history[k][card.id]) done++;
            });
            var expected = S ? Math.max(1, S.expectedInDays(card, keys)) : keys.length;
            var rate = Math.min(1, done / expected);
            if (rate > bestCardRate) { bestCardRate = rate; bestCard = card; }
            if (rate < worstCardRate) { worstCardRate = rate; worstCard = card; }
        });
    }
    var insights = [];
    if (bestCard) insights.push('🔥 Лучше всего идёт <b class="ins-good">' + esc(bestCard.name) + '</b> — ' + Math.round(bestCardRate * 100) + '% выполнения');
    if (worstCard && worstCard !== bestCard) insights.push('⚠ Хуже всего <b class="ins-bad">' + esc(worstCard.name) + '</b> — ' + Math.round(worstCardRate * 100) + '% выполнения');

    var dayRates = [0,0,0,0,0,0,0];
    var dayCounts = [0,0,0,0,0,0,0];
    keys.forEach(function(k) {
        // Noon UTC avoids any TZ shift so YYYY-MM-DD maps to its exact MSK weekday
        var dow = new Date(k + 'T12:00:00Z').getUTCDay();
        var dayData = history[k];
        if (dayData && typeof dayData === 'object') {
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
    var chainStats = (pm && pm.chains) || ((window.NDSmart && typeof NDSmart.buildChainStats === 'function')
        ? NDSmart.buildChainStats(FORGED, HERO, Date.now(), S) : null);
    if (chainStats && chainStats.chainsCount > 0) {
        if (chainStats.bestLink) {
            insights.push('⛓ Крепкая связка: <b class="ins-good">' + esc(chainStats.bestLink.parentName) + ' → ' + esc(chainStats.bestLink.childName) + '</b> — ' + chainStats.bestLink.pct + '% (' + chainStats.bestLink.bothDays + '/' + chainStats.bestLink.parentDays + ')');
        }
        if (chainStats.weakestLink && chainStats.weakestLink !== chainStats.bestLink && chainStats.weakestLink.pct < 70) {
            insights.push('⛓ Рвётся связка: <b class="ins-bad">' + esc(chainStats.weakestLink.parentName) + ' → ' + esc(chainStats.weakestLink.childName) + '</b> — ' + chainStats.weakestLink.pct + '%');
        } else if (!chainStats.bestLink && chainStats.followRate !== null) {
            insights.push('⛓ Цепочки привычек (' + chainStats.chainsCount + '): доведение <b>' + chainStats.followRate + '%</b>');
        }
    }

    // 30-day offline pattern matrix bars (DOW + time slots + spark KPI)
    var matrixHtml = '';
    if (hasMatrix) {
        var dowOrder = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
        var dowKeys = dowOrder.filter(function(k) { return typeof pm.byDow[k] === 'number'; });
        var dowSvg = '';
        if (dowKeys.length >= 2) {
            var W = 280, H = 74, padT = 16, padB = 18, innerH = H - padT - padB, bw = W / 7;
            var bestDowPct = -1, weakDowName = pm.weakestDow ? pm.weakestDow.dow : '';
            dowKeys.forEach(function(k) { if (pm.byDow[k] > bestDowPct) bestDowPct = pm.byDow[k]; });
            var bars = dowOrder.map(function(label, idx) {
                var has = typeof pm.byDow[label] === 'number';
                var pct = has ? pm.byDow[label] : 0;
                var bh = has ? Math.max(3, Math.round((pct / 100) * innerH)) : 2;
                var x = Math.round(idx * bw + bw * 0.2), w = Math.round(bw * 0.6), y = padT + innerH - bh;
                var cls = !has ? 'ins-bar is-empty' : (label === weakDowName ? 'ins-bar is-weak' : (pct === bestDowPct && pct > 0 ? 'ins-bar is-strong' : 'ins-bar'));
                return '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + bh + '" rx="3"><title>' + label + ': ' + (has ? pct + '%' : 'нет данных') + '</title></rect>' +
                    (has ? '<text class="ins-bar-val" x="' + Math.round(idx * bw + bw / 2) + '" y="' + (y - 3) + '" text-anchor="middle">' + pct + '%</text>' : '') +
                    '<text class="ins-bar-lbl" x="' + Math.round(idx * bw + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + label + '</text>';
            }).join('');
            dowSvg = '<svg class="ins-dow-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Выполнение привычек по дням недели за 30 дней">' + bars + '</svg>';
        }
        var slotMap = [{ k: 'morning', l: '🌅 Утро' }, { k: 'day', l: '☀ День' }, { k: 'evening', l: '🌙 Вечер' }];
        var slotChips = slotMap.filter(function(sl) { return typeof pm.bySlot[sl.k] === 'number'; }).map(function(sl) {
            var isWeak = pm.weakestSlot && pm.weakestSlot.slot === sl.k;
            return '<span class="ins-slot-pill' + (isWeak ? ' is-weak' : '') + '">' + sl.l + ' <b>' + pm.bySlot[sl.k] + '%</b></span>';
        }).join('');
        var chainPill = (chainStats && chainStats.chainsCount > 0)
            ? '<span class="ins-kpi-pill">⛓ Цепочки: <b>' + (chainStats.followRate !== null ? (chainStats.followRate + '%') : chainStats.chainsCount) + '</b>' + (chainStats.followRate !== null ? (' (' + chainStats.chainsCount + ')') : '') + '</span>'
            : '';
        matrixHtml = '<div class="ins-matrix">' +
            '<div class="ins-kpi-row">' +
                '<span class="ins-kpi-pill">📊 30д: <b>' + pm.overallPct + '%</b> (' + pm.daysTracked + ' дн.)</span>' +
                (pm.sparkRate > 0 ? '<span class="ins-kpi-pill">⚡ Искры: <b>' + pm.sparkRate + '%</b></span>' : '') +
                chainPill +
            '</div>' +
            dowSvg +
            (slotChips ? '<div class="ins-slot-row">' + slotChips + '</div>' : '') +
        '</div>';
    }

    if (!matrixHtml && insights.length === 0) return '';
    var _challenge = '';
    if (bestCard && !activePomodoro()) _challenge = '<button class="demo-btn ins-cta" data-action="pomodoro-toggle" data-id="' + bestCard.id + '">🍅 Вызов: 25 минут на «' + esc(bestCard.name) + '» (+5 XP)</button>'; // G1: инсайт → действие
    var html = '<div class="ins-card"><div class="ins-head">🧠 Инсайты · 30 дней</div>' + matrixHtml;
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
        if (n < 0) return '<div class="digest-col future"><div class="digest-val"></div><div class="digest-bar"></div><div class="digest-day">' + dayNames[i] + '</div></div>';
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
    '<div class="digest-tile"><div class="dt-num">🎯 ' + goalsDone + (goalsFailed > 0 ? ' <span class="txt-blood dt-fail">(−' + goalsFailed + ')</span>' : '') + '</div><div class="dt-label">цели</div></div>' +
    '<div class="digest-tile"><div class="dt-num">💰 ' + ndGoldNow() + '</div><div class="dt-label">казна · +' + _c3Inc + ' 💰/день</div></div>' +
    '</div>' +
    '<div class="dt-label dt-center">🏰 Королевство: логова ' + _fallen + '/5 · карта ' + ((_c3s && _c3s.mp) || 1) + ' · нед. ' + (((_c3s && _c3s.wk) || 0) + 1) + '</div>' +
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
    if (prm) txt += ' · <span class="txt-gold-dim">reduced-motion</span>';
    if (low) txt += ' · <span class="txt-green">low-effect</span>';
    if (m === 'effects-off') txt += ' · <span class="txt-blood">анимации отключены</span>';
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
    document.addEventListener('input', function(e) { // P21: слайдер громкости + живое превью NLP задачи
        var t = e.target;
        if (t && t.id === 'taskName' && window.NDSmart && typeof NDSmart.parseVoiceTask === 'function') {
            var val = String(t.value || '').trim();
            if (!val) { renderTaskNlpPreview(null, false); return; }
            var p = NDSmart.parseVoiceTask(val);
            if (p && (p.deadline || p.tier !== 'normal' || p.sphere)) renderTaskNlpPreview(p, true);
            else renderTaskNlpPreview(null, false);
            return;
        }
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
dungeonConfirm('🔄 Новая игра', 'Сбросить весь прогресс?<br><b>Карточки сохранятся.</b><br><span class="txt-blood">Необратимо.</span>').then(function(ok) {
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
if (window.NDAI && typeof NDAI.resetDm === 'function') NDAI.resetDm();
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
        onShortcut: function(act) {
            if (act === 'voice_task') {
                openTaskModal();
                setTimeout(function() { if (typeof voiceFillTask === 'function') voiceFillTask(); }, 250);
            } else if (act === 'day_ritual') {
                openDayRitual();
            } else if (act === 'strongholds') {
                switchView('strongholds');
            }
        },
        toast: function(t, b, k) { showToast(t, b, k); }
    });
}