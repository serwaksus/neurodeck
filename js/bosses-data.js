// ===================== ПОВЕРЕННЫЕ ТЬМЫ — каталог 11 боссов и трофеев (вынесен из удалённого stronghold-data.js в Ф4) =====================
// Используется Королевством (вызов за ключи 🗝 после взятия оплотов/Цитадели, Ф3 пассивные трофеи) и арками Поверенных в app.js.
// Фазы: {type:'cards',n} — N карт за день; {type:'quests'} — все дневные квесты done;
// {type:'gold',mult} — заработать mult×dailyGoldGoal сегодня; {type:'streak'} — ≥1 карта (стрик не рвётся).
var BOSSES = [
{ num: 1,  prov: 1, name: 'Гнилоух, Пастух Чумных Стад', icon: '🐀', artIcon: 'animal-skull', lore: 'Стада мора текут сквозь границы, и пастух свистит им на гнилом свистке.',
  phases: [ { type: 'cards', n: 3 }, { type: 'streak' }, { type: 'gold', mult: 2 } ],
  artifact: { kind: 'tax', name: 'Пастуший Посох', desc: '+3% доход городов в Королевстве' } },
{ num: 2,  prov: 1, name: 'Мгла-над-Топью', icon: '🐸', artIcon: 'swamp', lore: 'Топь дышит, когда молчит король. Мгла считает вдохи путников.',
  phases: [ { type: 'streak' }, { type: 'cards', n: 3 }, { type: 'gold', mult: 2 } ],
  artifact: { kind: 'attrition', name: 'Болотный Фонарь', desc: '−3% потерь в боях Королевства' } },
{ num: 3,  prov: 1, name: 'Кузень Пепельных Уз', icon: '⚒', artIcon: 'anvil', lore: 'Каждый узел на его цепи — чья-то клятва, откованная насильно.',
  phases: [ { type: 'cards', n: 4 }, { type: 'quests' }, { type: 'streak' } ],
  artifact: { kind: 'def', name: 'Пепельные Окосты', desc: '+4% оборона узлов и городов' } },
{ num: 4,  prov: 2, name: 'Барон Соляных Руд', icon: '⛏', artIcon: 'crystal-cluster', lore: 'Он платит солью, и соль разъедает всё, кроме долга.',
  phases: [ { type: 'gold', mult: 2 }, { type: 'cards', n: 3 }, { type: 'streak' } ],
  artifact: { kind: 'tax', name: 'Соляной Скипетр', desc: '+3% доход городов в Королевстве' } },
{ num: 5,  prov: 2, name: 'Вдова Медных Копей', icon: '🕸', artIcon: 'masked-spider', lore: 'Копи закрылись, но паутина в шахтах всё ещё натянута и ждёт.',
  phases: [ { type: 'quests' }, { type: 'cards', n: 3 }, { type: 'gold', mult: 2 } ],
  artifact: { kind: 'attrition', name: 'Медная Пряжа', desc: '−3% потерь в боях Королевства' } },
{ num: 6,  prov: 2, name: 'Жнец Житниц', icon: '🌾', artIcon: 'reaper-scythe', lore: 'Урожай поспел везде, где он прошёл. Жалобы некому подавать.',
  phases: [ { type: 'streak' }, { type: 'quests' }, { type: 'cards', n: 4 } ],
  artifact: { kind: 'def', name: 'Серп Жатв', desc: '+4% оборона узлов и городов' } },
{ num: 7,  prov: 3, name: 'Стадо-без-Пастуха', icon: '🐂', artIcon: 'bull', lore: 'Тысяча рогов на горизонте. Ни одного пастуха. Беги.',
  phases: [ { type: 'cards', n: 4 }, { type: 'gold', mult: 2 }, { type: 'streak' } ],
  artifact: { kind: 'tax', name: 'Ярмо Стад', desc: '+3% доход городов в Королевстве' } },
{ num: 8,  prov: 3, name: 'Прилив Изгнанных', icon: '🌊', artIcon: 'wave-crest', lore: 'Волна из тех, кого выгнали. Она возвращается дважды в день.',
  phases: [ { type: 'quests' }, { type: 'streak' }, { type: 'cards', n: 4 } ],
  artifact: { kind: 'attrition', name: 'Ракушка Прилива', desc: '−3% потерь в боях Королевства' } },
{ num: 9,  prov: 3, name: 'Хор Полых Колоколов', icon: '🔔', artIcon: 'ringing-bell', lore: 'Колокола звонят без звонаря, и каждый удар — по имени.',
  phases: [ { type: 'gold', mult: 3 }, { type: 'cards', n: 3 }, { type: 'streak' } ],
  artifact: { kind: 'xp', name: 'Язык Колокола', desc: '+10% ко всему опыту · +10% добычи с узлов' } },
{ num: 10, prov: 4, name: 'Морозный Кенти', icon: '❄', artIcon: 'frostfire', lore: 'Улыбается на морозе. Не моргает. Никогда не моргает.',
  phases: [ { type: 'cards', n: 4 }, { type: 'quests' }, { type: 'gold', mult: 3 } ],
  artifact: { kind: 'tax', name: 'Сосулечный Клык', desc: '+3% доход городов в Королевстве' } },
{ num: 11, prov: 4, name: 'Царь-Облупленный', icon: '👑', artIcon: 'crowned-skull', lore: 'Корона держится на честном слове, а слово он уже дал Тьме.',
  phases: [ { type: 'gold', mult: 3 }, { type: 'quests' }, { type: 'cards', n: 5 } ],
  artifact: { kind: 'cost', name: 'Облупленная Корона', desc: '−6% цена построек · −4% найм' } }
];
var BOSS_ARTIFACTS = BOSSES.map(function(b, i) {
    return { num: b.num, prov: b.prov, kind: b.artifact.kind, name: b.artifact.name, desc: b.artifact.desc, idx: i };
});
var BOSS_KINDS = ['tax', 'attrition', 'def', 'xp', 'cost'];
if (typeof window !== 'undefined') window.BossesData = { BOSSES: BOSSES, BOSS_ARTIFACTS: BOSS_ARTIFACTS, BOSS_KINDS: BOSS_KINDS };
if (typeof module !== 'undefined' && module.exports) module.exports = { BOSSES: BOSSES, BOSS_ARTIFACTS: BOSS_ARTIFACTS, BOSS_KINDS: BOSS_KINDS };
