# NeuroDeck: что осталось сгенерировать

Собрано `node tools/art/build-prompts.cjs` по содержимому `art-inbox/`.

- Готово: **112** из 112 обязательных.
- Осталось обязательных: **0**.
- По желанию: 7 (постройки города). Не нужно: `prov-1`, `prov-2`, `prov-3`, `prov-4`.

Весь остаток одним текстом — файл [remaining-prompt.txt](remaining-prompt.txt) (он же ниже). Постройки отдельно — [remaining-optional-prompt.txt](remaining-optional-prompt.txt).

| Группа | Шт. | Файлы |
|---|---|---|

## Промт

```text
NEURODECK — 0 IMAGES TO GENERATE

You are the illustrator for NeuroDeck, a dark fantasy strategy game. Below are 0 numbered image briefs, arranged in groups. Generate EVERY brief as its own SEPARATE image: never combine several briefs in one picture, no collages, no sprite sheets, no contact sheets. Give each image exactly the file name written in its brief. Work through all of them in order without asking questions; if something is ambiguous, choose the simpler and more readable option.
This series continues images that already exist (hero portraits, map tokens, battle backdrops, town views): keep exactly the same rendering, brushwork, palette and lighting. If images from the series are attached, use them as a style reference only, never for subject or composition.

STYLE FOR EVERY IMAGE
Style: dark fantasy digital painting with visible oil-paint brushwork, in the tradition of classical tenebrist painting. Deep near-black navy shadows (#07070b to #1a1a28); forms are carved out of darkness by one warm ember-gold key light and a faint cold steel-blue rim light. Muted, desaturated palette with a single saturated accent colour (given in each brief). Setting: old Eastern European medieval world — rough stone and dark timber, tented shingle roofs, small onion domes, carved wooden gates, forged black iron, beeswax candles, embroidered linen, fur and worn leather; everything heavy, hand-made and weathered. Grounded, solemn, realistic proportions. Rich material detail in the focal area, looser painterly detail elsewhere.
Strictly avoid: any text, letters, numbers, runes that resemble writing, logos, watermarks, signatures, user-interface elements, borders or frames; cartoon or anime proportions, glossy 3D-render look, neon or sci-fi elements, modern objects; gore, blood and exposed wounds.

HOW TO READ THE BRIEFS
Each group has a TEMPLATE that contains {SUBJECT} and {ACCENT}. Every numbered line has the form "file name | accent colour | subject". Insert the subject and the accent colour into the template of the group to get the complete brief for that image.

Finish only when all 0 images exist, each as a separate file with its exact file name.
```
