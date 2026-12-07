# Арт-пакет NeuroDeck: промты для GPT

Файл собран скриптом `node tools/art/build-prompts.cjs` из `tools/art/prompts-data.cjs` — правки вносятся там. Удобная версия с кнопками «Копировать» и переключателем стиля: [prompts.html](prompts.html).

Всего изображений: **123** — волна 0 4, волна 1 30, волна 2 26, волна 3 52, волна 4 7, не нужно 4. Каждый промт самодостаточен: сюжет, ракурс, фон, формат, стиль и запреты уже внутри.

Готово 112, осталось **0** обязательных и 7 по желанию — они собраны одним текстом в [REMAINING.md](REMAINING.md) и в `remaining-prompt.txt`.

## Порядок работы

1. В ChatGPT заведи отдельный проект или чат «NeuroDeck art» и первым сообщением отправь «Вступление для чата» (ниже).
2. Сгенерируй волну 0 — четыре якоря, по 2–3 варианта каждого. Если хочется сравнить стили, те же четыре промта в стиле B есть в prompts.html (переключатель сверху). Выбери по одному лучшему — это образцы стиля.
3. Дальше к каждому промту прикладывай 1–2 якоря той же природы (портрет к портретам, токен к токенам) и перед промтом вставляй «Фразу-образец». Так серия не расползётся по стилю.
4. Стадии героя (evo-2 … evo-5): сначала evo-1, затем прикладывай его к остальным — это один и тот же человек.
5. Проверяй каждую картинку по «Чек-листу приёмки»; мелочи правятся короткой репликой из таблицы «Быстрые правки».
6. Сохраняй PNG под именем из промта (`c3-hero-body.png`) в папку `art-inbox/` в корне проекта. Размеры, WebP и вставку в игру сделаю я.

Пол, возраст и детали героев меняются одной фразой в сюжете — стиль и ракурс при этом не трогай.

## Вступление для чата

```text
You are the illustrator for NeuroDeck, a dark fantasy strategy game. I will send one image brief per message. For each brief generate exactly one image that follows the brief literally: the subject, the camera angle, the direction the character faces, the background type and the aspect ratio. Keep one consistent rendering style across all images in this chat. When I attach reference images, match their rendering, palette and lighting, but never copy their subject or composition. Never add text, letters, numbers, logos, watermarks, borders or interface elements. Do not ask clarifying questions: if something is ambiguous, choose the simpler and more readable option.
```

## Фраза-образец (перед промтом, когда приложены якоря)

```text
Use the attached image(s) only as a style reference: same rendering, brushwork, palette and lighting. The subject and the composition are new and are described below.
```

## Стиль

Стиль вшит в каждый промт последним абзацем. По умолчанию — A.

**A. Тёмное масло (по умолчанию)**

```text
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
```

**B. Гравюра с позолотой (альтернатива)**

```text
Style: dark fantasy illustration made as an antique copperplate engraving printed in pale bone-white ink on near-black navy paper (#07070b): fine cross-hatching, confident contour lines, deep solid blacks. Selective hand-applied gold-leaf highlights and one flat translucent wash of a single accent colour (named above); no other colours. Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather. Grounded, solemn, realistic proportions; the look of a precious illustrated chronicle.
```

Цвета сфер (из интерфейса игры): Тело — стальной синий, Разум — фиолетовый, Дух — свечное золото, Связи — изумрудный; угроза и пороки — кроваво-красный.

## Чек-лист приёмки

- Нет букв, цифр, подписей, рамок и водяных знаков.
- Стиль и палитра совпадают с якорями: тёмный фон, один акцентный цвет.
- Герои и существа смотрят вправо, пороки и боссы — влево.
- Токены и иконки: фон ровный тёмно-серый без градиента и пола, объект целиком в кадре, силуэт читается в 64 px (уменьши и посмотри).
- Портреты: лицо в верхней половине, круглая обрезка вокруг головы ничего не срезает.
- Виды городов, церемонии и фоны: нижняя часть спокойная и тёмная — туда ляжет интерфейс.
- Нет обрезанных рук, оружия, лишних пальцев и «двойных» предметов.

## Быстрые правки

| Что не так | Реплика |
|---|---|
| Появились буквы или знаки | `Same image, but remove all text, letters and symbols.` |
| Мелко и неразборчиво в малом размере | `Same image, but make the silhouette simpler and bolder, with fewer small details.` |
| Слишком ярко или пёстро | `Same image, but darker and less saturated; keep only the accent glow.` |
| Фон не ровный (градиент, пол, тень) | `Same image, but on a plain flat uniform dark slate background (#1f2026), no gradient, no floor, no shadow.` |
| Персонаж смотрит не в ту сторону | `Same image, but mirrored horizontally.` |
| Другой стиль, чем у якорей | `Same subject and composition, but rendered exactly in the style of the attached reference images.` |

## Форматы

| Категория | Холст в GPT | Фон | В игре |
|---|---|---|---|
| Ключевой арт | 1536×1024 | сцена | 1536×1024 ≤ 220 КБ |
| Герои сфер (смотрят вправо) | 1024×1536 | тёмный дым | 512×768 ≤ 60 КБ + круг 128 |
| Пороки — владыки фракций (смотрят влево) | 1024×1536 | тёмный дым | 512×768 ≤ 60 КБ + круг 128 |
| Токены узлов карты | 1024×1024 | ровный тёмно-серый #1f2026 | 256×256 ≤ 25 КБ (и 128×128) |
| Подложка карты | 1024×1024 (лучше 2048 через апскейл) | сцена | 1536×1536 ≤ 420 КБ |
| Существа армии (смотрят вправо) | 1024×1024 | тёмный дым | 384×384 ≤ 35 КБ |
| Тактические карты | 1024×1024 | сцена с виньеткой | 384×384 ≤ 35 КБ |
| Виды городов | 1536×1024 | сцена | 1200×800 ≤ 140 КБ |
| Задники боя | 1536×1024 | сцена | 1200×800 ≤ 120 КБ |
| Боссы — Поверенные Тьмы (смотрят влево) | 1024×1536 | тёмная среда | 512×768 ≤ 110 КБ |
| Рост главного героя (5 стадий одного человека) | 1024×1536 | тёмный дым | 512×768 ≤ 60 КБ |
| Реликвии и артефакты | 1024×1024 | ровный тёмно-серый #1f2026 | 192×192 ≤ 15 КБ |
| Эмблемы характеристик | 1024×1024 | чёрный к краям | 384×384 ≤ 30 КБ |
| Печати рангов | 1024×1024 | ровный тёмно-серый #1f2026 | 192×192 ≤ 15 КБ |
| Моменты и церемонии | 1024×1536 | сцена | 720×1080 ≤ 90 КБ |
| Фоны вкладок | 1024×1536 | очень тёмная сцена | 720×1080 ≤ 50 КБ |
| Иконка приложения | 1024×1024 | тёмный | 512×512 и 192×192 PNG |

Прозрачный фон не нужен: токены и иконки рисуются на ровном тёмно-сером фоне #1f2026 (так вышли первые токены), в игре он сливается с тёмной подложкой или срезается маской.

## Волна 0 — якоря стиля (4)

Четыре картинки, по которым утверждается стиль. Они же потом прикладываются как образец ко всем остальным и входят в игру.

### Ключевой арт

#### key-land — Ключевой арт — владыка над четырьмя землями

✓ есть · файл `key-land.png` · холст 1536×1024 · в игре 1536×1024 ≤ 220 КБ

```text
Key art for a dark fantasy strategy game about forging yourself. A lone armoured figure seen from behind stands on a cliff edge holding a lit lantern and looks over a vast dark land divided into four quarters, each marked by its own distant lights: steel-blue forge fires among iron hills on the left foreground, violet lights of an academy with an observatory tower on the far left, golden candle glow of a hilltop monastery on the far right, green lanterns of a river fair on the right foreground. In the centre of the land a black spire-citadel rises from a crater under a storm cloud lit blood-crimson from within. The first pale light of dawn comes from behind the viewer and catches the edge of the figure's cloak. The sky in the upper third is calm and dark, leaving room for a title. Landscape 3:2 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Герои сфер (смотрят вправо)

#### c3-hero-body — Воитель — герой сферы «Тело»

✓ есть · файл `c3-hero-body.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length character portrait for a dark fantasy strategy game. The Warrior, hero of the Body: a broad-shouldered warrior-smith in his thirties with cropped dark hair, a short beard and a healed scar across one brow; a blackened steel lamellar cuirass over quilted linen, a heavy fur collar, leather forge-apron straps, soot on his bare forearms; a hammer-headed war mace rests on his shoulder. Calm, determined gaze. Three-quarter view, body and gaze turned toward the RIGHT side of the frame. Head and shoulders are centred in the upper half so that a circular crop around the face works. Background: a plain dark smoky backdrop, almost black, with a soft cold steel blue glow behind the shoulders — no scenery. Vertical 2:3 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Пороки — владыки фракций (смотрят влево)

#### c3-vice-sloth — Лень — порок сферы «Тело»

✓ есть · файл `c3-vice-sloth.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length portrait of a personified vice — a villain lord in a dark fantasy strategy game. Sloth: a colossal, bloated giant slumped half-asleep on a throne made of rusted unfinished weapons and cold anvils overgrown with moss; heavy-lidded eyes, a slack jaw, loose chains of rust hanging from its wrists, cobwebs stretched between its fingers, dust and dead leaves settled on its shoulders. Three-quarter view, turned toward the LEFT side of the frame, as a mirror to the hero portraits. Menacing and uncanny through shape, posture and light rather than violence. Head and shoulders are centred in the upper half so that a circular crop works. Background: a plain dark smoky backdrop with a faint blood-crimson glow low in the frame and a trace of cold steel blue. Vertical 2:3 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Токены узлов карты

#### c3-town-body — Кузня — город сферы «Тело»

✓ есть · файл `c3-town-body.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a fortified forge-town — a squat stone smithy keep with one great chimney breathing sparks, an anvil yard, a water wheel, a ring of timber palisade with a carved gate and a small banner. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in cold steel blue. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

## Волна 1 — Кампания 3.0 (30)

Герои, пороки, карта, узлы, существа, тактики. Нужны при любом решении по геймплею.

### Герои сфер (смотрят вправо)

#### c3-hero-mind — Мудрец — герой сферы «Разум»

✓ есть · файл `c3-hero-mind.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length character portrait for a dark fantasy strategy game. The Sage, hero of the Mind: a lean, upright elderly scholar-strategist with a long grey beard and sharp observant eyes behind small round lenses; dark layered wool robes with a high collar, ink-stained fingers, a brass astrolabe on a chain, a thick iron-clasped book held against his chest, a small glass lantern at his belt. Three-quarter view, body and gaze turned toward the RIGHT side of the frame. Head and shoulders are centred in the upper half so that a circular crop around the face works. Background: a plain dark smoky backdrop, almost black, with a soft arcane violet glow behind the shoulders — no scenery. Vertical 2:3 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-hero-spirit — Подвижник — герой сферы «Дух»

✓ есть · файл `c3-hero-spirit.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length character portrait for a dark fantasy strategy game. The Ascetic, hero of the Spirit: a weathered warrior-monk with a shaved head and calm half-closed eyes; a rough undyed wool habit with a rope belt, a cord of wooden prayer beads wound around his wrist, old burn marks on his bare forearms; he holds a plain iron-shod pilgrim staff and a single beeswax candle whose light warms his face. Three-quarter view, body and gaze turned toward the RIGHT side of the frame. Head and shoulders are centred in the upper half so that a circular crop around the face works. Background: a plain dark smoky backdrop, almost black, with a soft warm candle gold glow behind the shoulders — no scenery. Vertical 2:3 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-hero-ties — Посол — герой сферы «Связи»

✓ есть · файл `c3-hero-ties.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length character portrait for a dark fantasy strategy game. The Envoy, hero of the Ties: a charismatic merchant-diplomat in his thirties with a trimmed beard and a knowing half-smile; a long embroidered travelling kaftan with fur trim, a cloak pinned with a green enamel brooch, a signet ring, a sealed scroll case and a small brass balance scale at his belt; one hand open in a welcoming gesture. Three-quarter view, body and gaze turned toward the RIGHT side of the frame. Head and shoulders are centred in the upper half so that a circular crop around the face works. Background: a plain dark smoky backdrop, almost black, with a soft emerald green glow behind the shoulders — no scenery. Vertical 2:3 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Пороки — владыки фракций (смотрят влево)

#### c3-vice-distract — Рассеянность — порок сферы «Разум»

✓ есть · файл `c3-vice-distract.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length portrait of a personified vice — a villain lord in a dark fantasy strategy game. Distraction: a tall, thin figure whose head is a cracked porcelain mask with many small eyes looking in different directions, surrounded by a swarm of fluttering moths and torn book pages; many thin hands, each holding a different trinket, tangled in loose threads; drifting will-o'-the-wisps. Three-quarter view, turned toward the LEFT side of the frame, as a mirror to the hero portraits. Menacing and uncanny through shape, posture and light rather than violence. Head and shoulders are centred in the upper half so that a circular crop works. Background: a plain dark smoky backdrop with a faint blood-crimson glow low in the frame and a trace of arcane violet. Vertical 2:3 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-vice-gloom — Уныние — порок сферы «Дух»

✓ есть · файл `c3-vice-gloom.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length portrait of a personified vice — a villain lord in a dark fantasy strategy game. Despondency: an immensely tall hooded mourner whose face is lost in shadow, robes of wet ash-grey cloth dissolving into fog; it carries a snuffed-out lantern and a bell with no clapper; burnt-out candle stubs at its feet, thin rain falling, the last warm light being swallowed around it. Three-quarter view, turned toward the LEFT side of the frame, as a mirror to the hero portraits. Menacing and uncanny through shape, posture and light rather than violence. Head and shoulders are centred in the upper half so that a circular crop works. Background: a plain dark smoky backdrop with a faint blood-crimson glow low in the frame and a trace of warm candle gold. Vertical 2:3 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-vice-estrange — Отчуждение — порок сферы «Связи»

✓ есть · файл `c3-vice-estrange.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length portrait of a personified vice — a villain lord in a dark fantasy strategy game. Estrangement: a knight sealed inside smooth, mirror-polished cold armour with no visor slit and no seams, standing perfectly still behind a hedge of black thorns and a locked iron gate; severed ribbons and broken wax seals hang from the thorns; cold moonlight reflects in the armour. Three-quarter view, turned toward the LEFT side of the frame, as a mirror to the hero portraits. Menacing and uncanny through shape, posture and light rather than violence. Head and shoulders are centred in the upper half so that a circular crop works. Background: a plain dark smoky backdrop with a faint blood-crimson glow low in the frame and a trace of emerald green. Vertical 2:3 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-vice-lord — Владыка Цитадели Пороков

✓ есть · файл `c3-vice-lord.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ + круг 128

```text
Half-length portrait of a personified vice — a villain lord in a dark fantasy strategy game. The Lord of the Citadel of Vices: a towering crowned shadow seated on a black throne; under a hollow iron crown its face is a dark void with two ember eyes; four heavy chains run from its hands out of the frame in four directions; its mantle is stitched from grey moss, torn pages, wet ash cloth and mirror shards. Three-quarter view, turned toward the LEFT side of the frame, as a mirror to the hero portraits. Menacing and uncanny through shape, posture and light rather than violence. Head and shoulders are centred in the upper half so that a circular crop works. Background: a plain dark smoky backdrop with a faint blood-crimson glow low in the frame and a trace of blood crimson. Vertical 2:3 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Токены узлов карты

#### c3-town-mind — Академия — город сферы «Разум»

✓ есть · файл `c3-town-mind.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a walled academy — a tall slender observatory tower with a brass dome and an open telescope slit, library halls with tented shingle roofs around a small courtyard, narrow lit lancet windows. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in arcane violet. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-town-spirit — Монастырь — город сферы «Дух»

✓ есть · файл `c3-town-spirit.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a hilltop monastery — a whitewashed stone church with one small gilded onion dome, a wooden bell tower, a row of monks' cells along a low wall, candle-lit windows. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm candle gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-town-ties — Ярмарка — город сферы «Связи»

✓ есть · файл `c3-town-ties.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a fair town — a ring of merchant tents and wooden trading rows around a market square, a tall pole topped with a balance scale in the middle, an open gatehouse, pennants and strings of lanterns. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in emerald green. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-mine-body — Сталелитейная шахта

✓ есть · файл `c3-mine-body.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: an iron mine — a timbered entrance cut into a rocky hillside, ore carts on short rails, a small smelting furnace with a glowing mouth. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in cold steel blue. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-mine-mind — Библиотека-копи

✓ есть · файл `c3-mine-mind.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: an excavated buried library — a dig pit with wooden scaffolding that reveals half-buried stone bookshelves and scroll niches, a small crane lifting a chest of books. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in arcane violet. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-mine-spirit — Родник воли

✓ есть · файл `c3-mine-spirit.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a sacred spring — a softly glowing pool in a mossy stone basin under a small carved wooden canopy, a few votive candles on the rim. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm candle gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-mine-ties — Торговая жила

✓ есть · файл `c3-mine-ties.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a trade post at a road junction — a short wooden toll bridge with a customs hut, stacked crates and barrels, a loaded caravan cart. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in emerald green. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-node-obelisk — Обелиск

✓ есть · файл `c3-node-obelisk.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: an ancient obelisk — a tall weathered standing stone on a stepped plinth, carved with abstract spiral grooves, light leaking from thin cracks. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-node-camp — Застава (вражеский пост)

✓ есть · файл `c3-node-camp.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a hostile border outpost — a ring of sharpened log palisade with a watch platform, a tattered banner, a dying campfire inside. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-node-swamp — Топь

✓ есть · файл `c3-node-swamp.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a patch of dark bog — pools of black water, dead reeds, a twisted leafless tree, a half-sunken broken cart, a wisp of pale mist. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in pale ice blue. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-node-shrine — Святилище

✓ есть · файл `c3-node-shrine.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a roadside shrine — a carved wooden post-shrine with a tiny shingle roof and a niche holding a burning candle, offering bowls at its foot, ribbons tied to a small tree beside it. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-bastion-body — Оплот Лени

✓ есть · файл `c3-bastion-body.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the stronghold of Sloth — a slumped, half-collapsed fortress overgrown with moss and cobwebs, sagging towers, a rusted gate left half open, heaps of unfinished stonework. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-bastion-mind — Оплот Рассеянности

✓ есть · файл `c3-bastion-mind.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the stronghold of Distraction — a chaotic fortress of mismatched towers leaning in different directions, staircases that lead nowhere, dozens of small flickering lights and a cloud of moths. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-bastion-spirit — Оплот Уныния

✓ есть · файл `c3-bastion-spirit.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the stronghold of Despondency — a grey, waterlogged fortress under its own small rain cloud, cold braziers, black banners hanging limp, a silent bell tower. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-bastion-ties — Оплот Отчуждения

✓ есть · файл `c3-bastion-ties.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the stronghold of Estrangement — a windowless fortress with smooth mirror-dark walls and no gate, a raised drawbridge, rings of black thorn hedge around it. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### c3-lair — Цитадель Пороков

✓ есть · файл `c3-lair.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the Citadel of Vices — a massive black spire-fortress with crown-like battlements rising from a crater, four chained bridges leading to it from four sides, a glow in its core. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in blood crimson. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Подложка карты

#### c3-map — Подложка карты кампании (4 земли вокруг кратера)

✓ есть · файл `c3-map.png` · холст 1024×1024 (лучше 2048 через апскейл) · в игре 1536×1536 ≤ 420 КБ

```text
Top-down painted terrain map for a strategy game board, seen straight from above. The terrain fills the ENTIRE square canvas from edge to edge: it is not an island, not a disc and not a globe, and there is no sea, void or dark margin around the land. The square is divided into four quarters around a central crater, and all four outer corners of the square are solid ground of their quarter, because towns will stand there. Bottom-left quarter: iron hills, slag heaps, dark pine forest, a cold steel-blue tint. Top-left quarter: a high frosty plateau with birch groves and pale rocky ridges, a faint violet tint. Top-right quarter: misty highland meadows with autumn woods and lone standing rocks, a warm dull-gold tint. Bottom-right quarter: river-delta lowlands with fields, streams and small lakes, a muted green tint. Centre: a scorched crater wasteland of cracked black earth with a faint blood-crimson glow, taking up about a fifth of the width. The quarters blend softly into each other. Pure terrain only: no buildings, no roads, no bridges, no icons, no labels, no compass rose, no border, because game tokens and paths will be drawn on top. Overall dark, desaturated and low-contrast so that bright tokens stand out; only slightly darker toward the very edges. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Существа армии (смотрят вправо)

#### unit-t1 — Ополченец (Т1)

✓ есть · файл `unit-t1.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: a peasant militiaman in a quilted gambeson and a dented kettle helm, holding a billhook on a long shaft and a plain round wooden shield. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint dull grey iron glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: dull grey iron.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### unit-t3 — Тень-Лучник (Т3)

✓ есть · файл `unit-t3.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: a shadow archer in a hooded dark grey-green cloak, the lower face masked, drawing a recurve bow; a quiver of black-fletched arrows. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint cold steel blue glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### unit-t5 — Всадник Пепла (Т5)

✓ есть · файл `unit-t5.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: an ash rider — a heavy lancer on a dark warhorse dusted with pale ash, grey cloak, lamellar armour on rider and horse, faint ember sparks trailing from the lance tip. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint warm ember gold glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Тактические карты

#### tactic-rush — Тактика «Натиск»

✓ есть · файл `tactic-rush.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Illustration for a tactic card in a dark fantasy strategy game: a wedge of warriors charging downhill with lowered spears through dust and sparks, seen from the side, banners streaming. One clear action readable at a glance, strong diagonal composition, figures small to medium, no close-up faces. Accent light: blood crimson. Heavy dark vignette toward all four edges so the picture can sit inside a card frame. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### tactic-formation — Тактика «Строй»

✓ есть · файл `tactic-formation.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Illustration for a tactic card in a dark fantasy strategy game: a tight shield wall of overlapping shields bristling with spears, arrows glancing off it, the line unbroken. One clear action readable at a glance, strong diagonal composition, figures small to medium, no close-up faces. Accent light: cold steel blue. Heavy dark vignette toward all four edges so the picture can sit inside a card frame. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### tactic-cunning — Тактика «Хитрость»

✓ есть · файл `tactic-cunning.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Illustration for a tactic card in a dark fantasy strategy game: at night a cloaked scout with a fox-fur collar quietly opens a small postern gate from the inside while two sentries by a brazier look the other way. One clear action readable at a glance, strong diagonal composition, figures small to medium, no close-up faces. Accent light: arcane violet. Heavy dark vignette toward all four edges so the picture can sit inside a card frame. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

## Волна 2 — моменты, города, бой, рост героя (26)

Виды городов и задники боя понадобятся, если появятся экран города и сцена боя; стадии героя и церемонии — в любом случае.

### Виды городов

#### town-view-body — Вид города: Кузня

✓ есть · файл `town-view-body.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a forge-town among iron hills — a great stone smithy keep with chimneys throwing sparks, rows of workshops with glowing doorways, a water wheel on a dark river, a timber palisade with a carved gate. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow cold steel blue. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### town-view-mind — Вид города: Академия

✓ есть · файл `town-view-mind.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: an academy on a frosty plateau — a tall observatory tower with a brass dome, library halls with tented roofs, covered galleries around a courtyard with an armillary sphere, birch trees in snow. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow arcane violet. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### town-view-spirit — Вид города: Монастырь

✓ есть · файл `town-view-spirit.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a monastery on a misty hill — a whitewashed church with small gilded onion domes, a wooden bell tower, cells along the wall, an orchard, a path of candle lanterns climbing the slope. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow warm candle gold. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### town-view-ties — Вид города: Ярмарка

✓ есть · файл `town-view-ties.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a fair town by a river — merchant tents and wooden trading rows around a busy square, a tall scale-topped pole, barges at a pier, strings of lanterns, an open gatehouse on the road. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow emerald green. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Задники боя

#### battle-body — Задник боя: земли Тела

✓ есть · файл `battle-body.png` · холст 1536×1024 · в игре 1200×800 ≤ 120 КБ

```text
Empty battlefield backdrop for a dark fantasy strategy game — a stage with no characters and no creatures: slag fields at the foot of iron hills, cold abandoned furnaces and broken carts in the distance, dark pines on the ridge. Side-on view at eye level. The lower third is open, fairly flat ground where unit figures will be placed later; the left and right edges are darker; the middle distance is slightly brighter with haze tinted cold steel blue. Subdued detail and low contrast: nothing may compete with characters drawn on top. Landscape 3:2 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### battle-mind — Задник боя: земли Разума

✓ есть · файл `battle-mind.png` · холст 1536×1024 · в игре 1200×800 ≤ 120 КБ

```text
Empty battlefield backdrop for a dark fantasy strategy game — a stage with no characters and no creatures: a frozen plateau with the ruined colonnade of an ancient library in the distance, toppled stone shelves, bare birches, drifting snow. Side-on view at eye level. The lower third is open, fairly flat ground where unit figures will be placed later; the left and right edges are darker; the middle distance is slightly brighter with haze tinted arcane violet. Subdued detail and low contrast: nothing may compete with characters drawn on top. Landscape 3:2 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### battle-spirit — Задник боя: земли Духа

✓ есть · файл `battle-spirit.png` · холст 1536×1024 · в игре 1200×800 ≤ 120 КБ

```text
Empty battlefield backdrop for a dark fantasy strategy game — a stage with no characters and no creatures: a misty highland meadow with old standing stones and a distant chapel on a hill, autumn grass, low cloud. Side-on view at eye level. The lower third is open, fairly flat ground where unit figures will be placed later; the left and right edges are darker; the middle distance is slightly brighter with haze tinted warm candle gold. Subdued detail and low contrast: nothing may compete with characters drawn on top. Landscape 3:2 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### battle-ties — Задник боя: земли Связей

✓ есть · файл `battle-ties.png` · холст 1536×1024 · в игре 1200×800 ≤ 120 КБ

```text
Empty battlefield backdrop for a dark fantasy strategy game — a stage with no characters and no creatures: a river ford beside a broken wooden bridge, trampled fields, a deserted row of market stalls in the distance, reeds and fog. Side-on view at eye level. The lower third is open, fairly flat ground where unit figures will be placed later; the left and right edges are darker; the middle distance is slightly brighter with haze tinted emerald green. Subdued detail and low contrast: nothing may compete with characters drawn on top. Landscape 3:2 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### battle-lair — Задник боя: у Цитадели

✓ есть · файл `battle-lair.png` · холст 1536×1024 · в игре 1200×800 ≤ 120 КБ

```text
Empty battlefield backdrop for a dark fantasy strategy game — a stage with no characters and no creatures: the floor of a scorched crater before a colossal black gate, cracked earth with faint glowing fissures, heavy chains rising into the smoke. Side-on view at eye level. The lower third is open, fairly flat ground where unit figures will be placed later; the left and right edges are darker; the middle distance is slightly brighter with haze tinted blood crimson. Subdued detail and low contrast: nothing may compete with characters drawn on top. Landscape 3:2 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Рост главного героя (5 стадий одного человека)

#### evo-1 — Странник (ур. 1) — «Тот, кто только начал путь»

✓ есть · файл `evo-1.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ

```text
Character portrait — one stage in the growth of the same hero of a dark fantasy game. Stage 1 of 5, the Wanderer: a tired man of about thirty with dark hair and a plain honest face, in a patched travelling cloak, holding a walking stick and an unlit lantern; uncertain but looking ahead. Knee-up framing, three-quarter view turned toward the RIGHT. Plain dark smoky backdrop with a warm ember-gold glow behind the figure — no scenery. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### evo-2 — Искатель (ур. 3) — «Вспомнивший путь»

✓ есть · файл `evo-2.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ · приложить `evo-1.png` как образец лица

```text
Character portrait — one stage in the growth of the same hero of a dark fantasy game. Stage 2 of 5, the Seeker: the same man as in the attached reference image (same face and build) — now his lantern is lit, he wears a leather jerkin and has a short sword at his belt; his back is straighter, his eyes are raised. Knee-up framing, three-quarter view turned toward the RIGHT. Plain dark smoky backdrop with a warm ember-gold glow behind the figure — no scenery. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### evo-3 — Воин (ур. 6) — «Идущий сквозь тьму»

✓ есть · файл `evo-3.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ · приложить `evo-1.png` как образец лица

```text
Character portrait — one stage in the growth of the same hero of a dark fantasy game. Stage 3 of 5, the Warrior: the same man as in the attached reference image (same face and build) — now in a mail shirt and a steel cuirass, a round shield on his arm and a drawn sword, striding forward through fog. Knee-up framing, three-quarter view turned toward the RIGHT. Plain dark smoky backdrop with a warm ember-gold glow behind the figure — no scenery. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### evo-4 — Страж (ур. 10) — «Выстоявший в битвах»

✓ есть · файл `evo-4.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ · приложить `evo-1.png` как образец лица

```text
Character portrait — one stage in the growth of the same hero of a dark fantasy game. Stage 4 of 5, the Guardian: the same man as in the attached reference image (same face and build), a few years older with a scar on the cheek — in heavy dark plate armour, a great helm held under one arm, a tall shield with a plain cross resting at his side; standing guard, unshakeable. Knee-up framing, three-quarter view turned toward the RIGHT. Plain dark smoky backdrop with a warm ember-gold glow behind the figure — no scenery. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### evo-5 — Архонт (ур. 15) — «Повелитель судьбы»

✓ есть · файл `evo-5.png` · холст 1024×1536 · в игре 512×768 ≤ 60 КБ · приложить `evo-1.png` как образец лица

```text
Character portrait — one stage in the growth of the same hero of a dark fantasy game. Stage 5 of 5, the Archon: the same man as in the attached reference image (same face and build), grey at the temples — in dark ceremonial plate with restrained gilding, a simple crown-like circlet, a blue-black cloak with gold embroidery, both hands resting on a sword whose blade gives off a soft light; serene authority. Knee-up framing, three-quarter view turned toward the RIGHT. Plain dark smoky backdrop with a warm ember-gold glow behind the figure — no scenery. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Моменты и церемонии

#### key-port — Заставка (вертикальная)

✓ есть · файл `key-port.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a lone armoured figure seen from behind raises a lit lantern at the edge of a cliff; far below, a dark land with four clusters of distant lights (steel-blue, violet, gold and green) and a black spire-citadel under a crimson-lit storm cloud. The upper third is calm dark sky. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-levelup — Новый уровень героя

✓ есть · файл `scene-levelup.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a kneeling armoured hero is touched by a single shaft of golden light falling from above; sparks rise from the ground around him like embers from a forge. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-victory — Победа — логово пало

✓ есть · файл `scene-victory.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: at dawn a black banner falls from the broken tower of a burning dark fortress while a plain bright banner is raised on the wall above it. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-townlost — Город пал

✓ есть · файл `scene-townlost.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a town gate at night with dark crimson banners being lowered over it, the windows going out one by one, a few small lanterns leaving along the road. A simple, iconic composition with one focal point in the upper-centre; accent light: blood crimson. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-week — Сводка недели — военный совет

✓ есть · файл `scene-week.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a war-council table seen from above at an angle — a hand-drawn map held down by a dagger and candle stubs, small carved figures placed on it, four empty chairs around. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-newmap — Новая карта — новый сезон

✓ есть · файл `scene-newmap.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a small company with pack horses crests a mountain pass at sunrise and sees a new unknown land spread out below under lifting mist. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-comeback — «Возвращение» после перерыва

✓ есть · файл `scene-comeback.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a lone figure kneels by a dead campfire in the dark and breathes the first sparks back to life; the tiny flame lights his hands. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-rest — Объявленный отдых

✓ есть · файл `scene-rest.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a peaceful night camp — armour and sword set aside on a stand, a bedroll by a small calm fire, a clear starry sky above pine tops. A simple, iconic composition with one focal point in the upper-centre; accent light: pale ice blue. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-lazaret — Лазарет

✓ есть · файл `scene-lazaret.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a quiet infirmary cell — a simple cot with a folded blanket, a clay bowl and herbs on a stool, a small window letting in soft morning light. A simple, iconic composition with one focal point in the upper-centre; accent light: warm candle gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-oath — Обет (перемирие-обет, обет сезона)

✓ есть · файл `scene-oath.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: a gauntleted hand rests on the hilt of a sword standing point-down beside a single burning candle; a ribbon is tied around the crossguard. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### scene-emptydeck — Пустая колода — холодная кузня

✓ есть · файл `scene-emptydeck.png` · холст 1024×1536 · в игре 720×1080 ≤ 90 КБ

```text
Atmospheric moment illustration for a dark fantasy game: an empty anvil in a dark forge with a hammer laid across it; in the hearth behind, a few coals still glow, waiting. A simple, iconic composition with one focal point in the upper-centre; accent light: warm ember gold. The lower third is dark and calm, because text will be placed over it. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Иконка приложения

#### app-icon — Иконка приложения

✓ есть · файл `app-icon.png` · холст 1024×1024 · в игре 512×512 и 192×192 PNG

```text
App icon for a dark fantasy self-discipline game. A single upright dark steel plate shaped like a playing card with softly rounded corners, and in its centre a sword whose blade turns into a rising golden flame. Bold, simple, symmetrical shapes that stay readable at 48 pixels; near-black navy background (#07070b) filling the whole square; a warm ember-gold glow around the flame and a thin cold highlight along the steel edge. Centred, with safe margins on all sides for round and rounded-square masks. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

## Волна 3 — глубина (52)

Боссы и их трофеи, остальные существа, реликвии, тотемы, эмблемы, печати рангов, фоны.

### Существа армии (смотрят вправо)

#### unit-t2 — Копейщик (Т2)

✓ есть · файл `unit-t2.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: a drilled spearman in a mail shirt and a nasal helm, with a tall almond-shaped shield and a long ash spear. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint dull grey iron glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: dull grey iron.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### unit-t4 — Заревый Мечник (Т4)

✓ есть · файл `unit-t4.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: a dawn-glow swordsman in burnished lamellar armour with a sash the colour of sunrise, holding a straight longsword in a high guard. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint warm ember gold glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### unit-t6 — Хранитель Терна (Т6)

✓ есть · файл `unit-t6.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: a thorn warden — a tall robed guardian whose armour is woven through with living black thorn branches, carrying a staff crowned with a wreath of thorns. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint emerald green glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### unit-t7 — Архонт Угасания (Т7)

✓ есть · файл `unit-t7.png` · холст 1024×1024 · в игре 384×384 ≤ 35 КБ

```text
Full-figure unit portrait for a dark fantasy strategy game: an archon of the fading — a towering crowned figure in pale ceremonial plate and white vestments, a dim halo behind the head, a great two-handed sword held point-down. The whole figure is visible from head to toe with a small margin, standing in a ready stance, three-quarter view turned toward the RIGHT. Low mist around the feet; a plain near-black backdrop with a faint warm ember gold glow behind the figure — no scenery. Square 1:1 composition, figure centred.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Боссы — Поверенные Тьмы (смотрят влево)

#### boss-01 — I. Гнилоух, Пастух Чумных Стад

✓ есть · файл `boss-01.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: Rot-Ear, Shepherd of the Plague Herds — a hunched shepherd in a tattered sheepskin with one ragged, decayed ear, a tin whistle at his lips and a crook staff hung with small bells and rat skulls; a tide of rats flows around his feet. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-02 — II. Мгла-над-Топью

✓ есть · файл `boss-02.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: Haze-over-the-Bog — a vast toad-like shape made of swamp fog rising over black water, with two pale lantern eyes; reeds in front, small drowned lanterns drifting on the surface. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-03 — III. Кузень Пепельных Уз

✓ есть · файл `boss-03.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Smith of Ashen Bonds — a gaunt blacksmith wrapped in his own heavy chains, hammering a glowing chain link on an anvil; ash falls around him like snow. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-04 — IV. Барон Соляных Руд

✓ есть · файл `boss-04.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Baron of the Salt Mines — a corpulent nobleman in a rich coat crusted with salt crystals, dry cracked skin, a sceptre topped with a great salt crystal, a ledger under his arm. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-05 — V. Вдова Медных Копей

✓ есть · файл `boss-05.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Widow of the Copper Mines — a veiled woman in a black mourning dress whose lower body is that of a huge spider, spinning a web of copper wire across a mine shaft streaked with green verdigris. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-06 — VI. Жнец Житниц

✓ есть · файл `boss-06.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Reaper of the Granaries — a tall scarecrow-like figure in a cloak of straw with a great scythe, standing in a harvested field among bound sheaves under a low red moon. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-07 — VII. Стадо-без-Пастуха

✓ есть · файл `boss-07.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Herd-without-a-Shepherd — a stampede of black bulls merging into one many-horned mass of dust and horns that fills the horizon, charging toward the viewer's left. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-08 — VIII. Прилив Изгнанных

✓ есть · файл `boss-08.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Tide of the Exiled — a towering wave shaped from pale reaching figures in ragged clothes, breaking over a ruined wooden sluice gate. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-09 — IX. Хор Полых Колоколов

✓ есть · файл `boss-09.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Choir of Hollow Bells — a cluster of huge cracked bronze bells hanging in a ruined belfry, with faceless shadow singers standing inside the mouths of the bells. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-10 — X. Морозный Кенти

✓ есть · файл `boss-10.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: Frost Kenti — a thin pale man in a frost-rimed fur coat sitting perfectly still in a snowfield, with a wide fixed smile and wide unblinking eyes, frost on his eyelashes, an icicle fang on a cord around his neck. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### boss-11 — XI. Царь-Облупленный

✓ есть · файл `boss-11.png` · холст 1024×1536 · в игре 512×768 ≤ 110 КБ

```text
Portrait of a boss, a "Proxy of the Dark", for a dark fantasy game: the Peeling Tsar — an old king on a chipped throne whose gilded skin, robes and tilted crown flake away like old paint, showing dark emptiness underneath. Turned toward the LEFT side of the frame. Unsettling and memorable through silhouette, posture and light rather than violence. The figure fills the frame against a dark atmospheric backdrop that only hints at its domain. Blood-crimson rim light. Vertical 2:3 composition with the head in the upper third.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Реликвии и артефакты

#### relic-swordDiscipline — Меч Дисциплины

✓ есть · файл `relic-swordDiscipline.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Sword of Discipline — a plain, perfectly straight arming sword of dark steel with a severe unadorned crossguard and a worn leather grip. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle cold steel blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-shieldWill — Щит Воли

✓ есть · файл `relic-shieldWill.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Shield of Will — a heavy kite shield of dark iron-bound oak, dented but unbroken, with a single small flame embossed in the centre. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm candle gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-amuletFocus — Амулет Фокуса

✓ есть · файл `relic-amuletFocus.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Amulet of Focus — a faceted crystal in a narrow silver claw setting on a fine chain, with one sharp point of light held inside it. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle arcane violet glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-ringCharisma — Кольцо Обаяния

✓ есть · файл `relic-ringCharisma.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Ring of Charm — a warm gold signet ring with a smooth oval green stone. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle emerald green glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-ringInsight — Кольцо Прозрения

✓ есть · файл `relic-ringInsight.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Ring of Insight — a slim silver ring with a clear cut diamond whose facets hold a tiny reflected eye-like glint. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle arcane violet glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-bootsWanderer — Сапоги Странника

✓ есть · файл `relic-bootsWanderer.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Wanderer's Boots — a pair of worn, well-oiled leather travelling boots with patched soles and dust of long roads. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-crownArchon — Корона Архонта

✓ есть · файл `relic-crownArchon.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Crown of the Archon — a heavy dark-gold crown with tall plain points and a band of black iron, austere rather than jewelled. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-capeShadows — Плащ Теней

✓ есть · файл `relic-capeShadows.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Cloak of Shadows — a hooded cloak of night-dark cloth hanging as if on invisible shoulders, its hem dissolving into smoke. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle arcane violet glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-chestVirtue — Кираса Доблести

✓ есть · файл `relic-chestVirtue.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Cuirass of Valour — a dark steel breastplate with layered plates, old battle scratches and a restrained gilded rim. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle cold steel blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-01 — Пастуший Посох (трофей I)

✓ есть · файл `relic-boss-01.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Shepherd's Crook — a gnarled crook staff hung with small tarnished bells. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle blood crimson glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-02 — Болотный Фонарь (трофей II)

✓ есть · файл `relic-boss-02.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Bog Lantern — a corroded iron lantern with greenish glass and a pale cold flame, hung with wet moss. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle pale ice blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-03 — Пепельные Оковы (трофей III)

✓ есть · файл `relic-boss-03.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Ashen Shackles — a pair of broken iron shackles joined by a short chain, dusted with grey ash, one link still glowing. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle blood crimson glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-04 — Соляной Скипетр (трофей IV)

✓ есть · файл `relic-boss-04.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Salt Sceptre — a short sceptre topped with a large rough salt crystal, its shaft crusted white. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle pale ice blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-05 — Медная Пряжа (трофей V)

✓ есть · файл `relic-boss-05.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Copper Yarn — a spindle wound with fine copper wire thread, touched with green verdigris. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle emerald green glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-06 — Серп Жатв (трофей VI)

✓ есть · файл `relic-boss-06.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Harvest Sickle — an old curved sickle with a bright keen edge and a straw-bound handle. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-07 — Ярмо Стад (трофей VII)

✓ есть · файл `relic-boss-07.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Herd's Yoke — a massive cracked wooden ox yoke bound with iron bands. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle blood crimson glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-08 — Ракушка Прилива (трофей VIII)

✓ есть · файл `relic-boss-08.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Tide Shell — a large spiral sea shell, wet and pearly inside, with a thread of water trailing from its mouth. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle pale ice blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-09 — Язык Колокола (трофей IX)

✓ есть · файл `relic-boss-09.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Bell's Tongue — a heavy bronze bell clapper on a short length of rope. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-10 — Сосулечный Клык (трофей X)

✓ есть · файл `relic-boss-10.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Icicle Fang — a long fang of clear ice on a leather cord, frost blooming around it. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle pale ice blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### relic-boss-11 — Облупленная Корона (трофей XI)

✓ есть · файл `relic-boss-11.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: the Peeling Crown — a once-golden crown whose gilding flakes away to show dull dark metal beneath. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### totem-wolf — Тотем: Волк

✓ есть · файл `totem-wolf.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: a totem — a wolf head carved from dark weathered wood with inlaid metal eyes, shaped as a ritual mask. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle cold steel blue glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### totem-owl — Тотем: Сова

✓ есть · файл `totem-owl.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: a totem — an owl face carved from dark weathered wood with large inlaid metal eyes, shaped as a ritual mask. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle arcane violet glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### totem-bear — Тотем: Медведь

✓ есть · файл `totem-bear.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game item icon, a dark fantasy relic: a totem — a bear head carved from dark weathered wood with inlaid metal eyes, shaped as a ritual mask. A single object shown at a slight three-quarter angle, centred, filling about 75% of the frame, with crisp edges and a bold silhouette readable at 48 pixels. A subtle warm ember gold glow on the object itself. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no ground, no cast shadow, no hands; identical in every icon of the series. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Эмблемы характеристик

#### stat-str — Сила

✓ есть · файл `stat-str.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Strength — two crossed swords driven into a block of iron, a clenched gauntlet resting on the pommels. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: blood crimson. Square 1:1 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### stat-end — Стойкость

✓ есть · файл `stat-end.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Endurance — a battered shield standing upright in the rain, rimmed and dented but whole, rooted like a stone. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: cold steel blue. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### stat-agi — Ловкость

✓ есть · файл `stat-agi.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Agility — a single feather balanced on the edge of a thin blade, with a blurred arrow passing behind it. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: warm ember gold. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### stat-int — Интеллект

✓ есть · файл `stat-int.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Intellect — an open iron-clasped book with a brass astrolabe and a lit glass lantern resting on its pages. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: arcane violet. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### stat-wil — Воля

✓ есть · файл `stat-wil.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Will — one candle flame burning steadily upright in a strong wind that bends everything else around it. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: warm candle gold. Square 1:1 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### stat-cha — Харизма

✓ есть · файл `stat-cha.png` · холст 1024×1024 · в игре 384×384 ≤ 30 КБ

```text
Emblematic still-life illustration for a character attribute in a dark fantasy game: Charisma — two theatrical masks, one smiling and one grave, tied together with a silk ribbon beside a raised goblet. The objects form one compact emblem in the centre; the background fades to pure near-black (#07070b) at all four edges, because the image will be blended into a dark interface panel. Accent glow: emerald green. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Печати рангов

#### seal-iron — Печать ранга: железо (C–CCC)

✓ есть · файл `seal-iron.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game interface element — a blank round rank seal: forged of rough dark grey iron with a hammered rim of simple notches, a few rivets, matte and cold. Seen straight on, perfectly centred and symmetrical, filling about 85% of the frame. The central disc is smooth and completely EMPTY, because a letter will be added later in code. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no cast shadow. Square 1:1 composition.
Accent colour: dull grey iron.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### seal-steel — Печать ранга: сталь (B–BBB)

✓ есть · файл `seal-steel.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game interface element — a blank round rank seal: made of polished blue-tinted steel with a rim of fine engraved lines and a thin bright bevel. Seen straight on, perfectly centred and symmetrical, filling about 85% of the frame. The central disc is smooth and completely EMPTY, because a letter will be added later in code. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no cast shadow. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### seal-arcane — Печать ранга: аркана (A–AAA)

✓ есть · файл `seal-arcane.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game interface element — a blank round rank seal: made of dark silver set with a ring of small violet crystals, a rim of interlaced knotwork and a faint violet inner glow. Seen straight on, perfectly centred and symmetrical, filling about 85% of the frame. The central disc is smooth and completely EMPTY, because a letter will be added later in code. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no cast shadow. Square 1:1 composition.
Accent colour: arcane violet.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### seal-gilded — Печать ранга: позолота (S–SSS)

✓ есть · файл `seal-gilded.png` · холст 1024×1024 · в игре 192×192 ≤ 15 КБ

```text
Game interface element — a blank round rank seal: made of rich antique gold with a rim of laurel leaves and tiny rays, warm glow, the most ornate of the four. Seen straight on, perfectly centred and symmetrical, filling about 85% of the frame. The central disc is smooth and completely EMPTY, because a letter will be added later in code. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture, no cast shadow. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

### Фоны вкладок

#### bg-deck — Фон: Колода и Квесты (кузня)

✓ есть · файл `bg-deck.png` · холст 1024×1536 · в игре 720×1080 ≤ 50 КБ

```text
Ambient interface background for a dark fantasy mobile game: the interior of a forge at night — a hint of an anvil and hanging tools, a low bed of embers. Extremely dark and low-contrast, soft and out of focus, with details only hinted and no focal object, so that text placed on top stays readable. A slightly lighter band in the upper quarter with a trace of warm ember gold, fading to near-black (#07070b) at the bottom. Vertical 2:3 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bg-hero — Фон: Герой и Реликвии (зал)

✓ есть · файл `bg-hero.png` · холст 1024×1536 · в игре 720×1080 ≤ 50 КБ

```text
Ambient interface background for a dark fantasy mobile game: a tall stone hall with hanging banners and armour stands lost in shadow, a shaft of faint light from a high window. Extremely dark and low-contrast, soft and out of focus, with details only hinted and no focal object, so that text placed on top stays readable. A slightly lighter band in the upper quarter with a trace of cold steel blue, fading to near-black (#07070b) at the bottom. Vertical 2:3 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bg-map — Фон: Королевство (ночная земля)

✓ есть · файл `bg-map.png` · холст 1024×1536 · в игре 720×1080 ≤ 50 КБ

```text
Ambient interface background for a dark fantasy mobile game: a night sky over a dark land seen from a height, a few distant fires on the horizon, slow clouds. Extremely dark and low-contrast, soft and out of focus, with details only hinted and no focal object, so that text placed on top stays readable. A slightly lighter band in the upper quarter with a trace of blood crimson, fading to near-black (#07070b) at the bottom. Vertical 2:3 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bg-diary — Фон: Дневник (скрипторий)

✓ есть · файл `bg-diary.png` · холст 1024×1536 · в игре 720×1080 ≤ 50 КБ

```text
Ambient interface background for a dark fantasy mobile game: a scriptorium desk in the dark — a hint of stacked books, a quill and a guttering candle. Extremely dark and low-contrast, soft and out of focus, with details only hinted and no focal object, so that text placed on top stays readable. A slightly lighter band in the upper quarter with a trace of warm candle gold, fading to near-black (#07070b) at the bottom. Vertical 2:3 composition.
Accent colour: warm candle gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

## Волна 4 — по желанию (7)

Постройки города для этапа Э6 «Экономика»: без них плитки построек останутся значками.

### Токены узлов карты

#### bld-townhall — Ратуша

файл `bld-townhall.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a town hall — a stout two-storey timber-and-stone hall with a tall tented shingle roof, a carved porch with a wide stair, a small bell turret and a banner over the door. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-barracks — Казармы (Т2)

файл `bld-barracks.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: barracks — a long low log building with a shingle roof, spears and almond-shaped shields racked along its wall, a small drill yard with a straw training dummy. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in dull grey iron. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: dull grey iron.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-range — Стрельбище (Т3)

файл `bld-range.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: an archery range — a fenced yard with straw targets on stands, arrows stuck in them, a lean-to shed holding bows and quivers. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in cold steel blue. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-armory — Оружейная (Т4)

файл `bld-armory.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: an armoury — a squat stone house with an iron-bound door, a rack of swords and a suit of lamellar armour on a stand outside, a grindstone by the wall. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-stables — Конюшни (Т5)

файл `bld-stables.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: stables — a timber stable with wide double doors and a hayloft, a fenced paddock dusted with pale ash, a water trough and a saddle on the rail. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-grove — Роща Терна (Т6)

файл `bld-grove.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: a thorn grove — a ring of ancient black thorn trees around a small standing stone, their branches woven into a living arch, small lights among the thorns. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in emerald green. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### bld-fading — Чертог Угасания (Т7)

файл `bld-fading.png` · холст 1024×1024 · в игре 256×256 ≤ 25 КБ (и 128×128)

```text
Isolated map token for a dark fantasy strategy game: the hall of the fading — a pale stone sanctuary with a tall narrow portal, a dim halo-like golden disc above its roof, white banners and cold braziers with small steady flames. One compact miniature standing on a small irregular patch of ground, like a hand-painted tabletop diorama piece. Seen from a three-quarter top-down angle, about 40 degrees above the horizon; key light from the upper left. The object is centred, fills about 80% of the frame and has a bold, simple silhouette that stays readable when shrunk to 64 pixels. Small glowing lights in warm ember gold. Background: one plain, flat, uniform dark slate colour (#1f2026) filling the whole frame — no gradient, no vignette, no texture and no cast shadow beyond the patch. Square 1:1 composition.
Accent colour: warm ember gold.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

## Не нужно (4)

Провинции «Твердынь 2.0»: по решению 12.11 «Твердыни 2.0» уходят в «Летопись», генерировать не надо.

### Виды городов

#### prov-1 — Провинция I: Хутора (Твердыни 2.0)

файл `prov-1.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a farmstead province — scattered log homesteads, a sawmill by a stream, haystacks and fenced fields at the edge of a dark forest, wolves' eyes glinting among the trees. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow emerald green. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: emerald green.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### prov-2 — Провинция II: Крепости (Твердыни 2.0)

файл `prov-2.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a highland province of stone fortresses — a watch castle on a crag, a tall lonely tower, a fortified mountain gate, siege towers standing in the valley below. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow cold steel blue. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: cold steel blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### prov-3 — Провинция III: Гниль (Твердыни 2.0)

файл `prov-3.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: a rotting coastal province — crooked sluice gates over stagnant canals, a thorn-wrapped throne hall on stilts, a chapel crowded with crows, bone-white driftwood along the shore. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow pale ice blue. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: pale ice blue.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

#### prov-4 — Провинция IV: Пепел (Твердыни 2.0)

файл `prov-4.png` · холст 1536×1024 · в игре 1200×800 ≤ 140 КБ

```text
Wide establishing view of a town for the town screen of a dark fantasy strategy game: an ashen province — a scorched plain with rivers of dull lava, a whispering monastery on a black rock, a great dead ash tree, a crown-shaped fortress on the horizon under falling ash. Seen from a raised vantage point at dusk with the whole settlement in view; layered depth — dark foreground silhouettes, a lit middle ground, misty hills behind. Windows and fires glow blood crimson. The lower quarter of the picture is darker and calmer, because interface panels will overlap it. No people in the foreground. Landscape 3:2 composition.
Accent colour: blood crimson.
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (named above). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.
```

