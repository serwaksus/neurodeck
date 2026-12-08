---
name: neurodeck-architecture
description: Master architecture guide for NeuroDeck (Gameplay 3.5 — Kingdom / Campaign 3.0). Use when editing ANY file, discussing any game system, or needing module boundaries. ALWAYS grep for line numbers.
---

# NeuroDeck Architecture & Module Map

> **LAST UPDATED:** v162 (2026-12-06, Геймплей 3.5 — Э1 «Королевство» + Э2 «Планы пороков»)
> **ALWAYS grep for line numbers** — they shift after every edit. PixiJS (`combat-pixi.js`) was removed in Sept 2026.

## Active Shipped Files (load order in `index.html`)
1. `css/style.css`, `css/hero-figure.css`, `fonts/fonts.css` (+ lazy `css/campaign3.css` loaded by `c3-loader.js`, all precached in `sw.js`)
2. `js/perf.js` → `js/perf-compat.js` — eco/reduced-motion modes (`NeuroDeckPerf`)
3. `js/event-bus.js`, `js/audio.js`, `js/telemetry.js`
4. `js/stronghold-data.js`, `js/state-guards.js` (v14 + `sanitizeC3` v7), `js/storage.js`, `js/stronghold-model.js` (used by `c3-model.js` for `assaultOutcome`), `js/state/store.js`, `js/remote-config.js`
5. `js/campaign3/c3-loader.js` — sets `nd-kingdom` class & early texts, loads lazy Kingdom bundle in order:
   - `js/campaign3/c3-data.js` — map graph (33 nodes), units, dwellings, halls, factions, constants (`DEED_GOLD_CAP_DAY = 10`, `PLAN_FX_*`)
   - `js/campaign3/c3-model.js` — pure deterministic model (`mulberry32`, no DOM/Date/Math.random; `C4` AP-only-from-deeds; E2 `choosePlan`/`planForecasts`/`planCounter`/`fortifyNode`)
   - `js/campaign3/c3-runtime.js` — `NDC3` bridge (`boot`, hooks, `dayEnd`/`weekEnd`, `nd_c3_backup_v6`, `nd_c3_lastwk`)
   - `js/ui/campaign3.js` — Kingdom UI, threat bar, faction cards, chronicle sheet, toast/digest hooks
6. `js/ui/strongholds.js` — frozen 2.0 UI (only runs in legacy `nd_c3=0` / `?c3=0` mode)
7. `js/app.js` — habits/cards, tasks, goals, stats, inventory, bosses (`HERO.bosses`), daily quests, weekly digest, `ndGold` / `ndGoldNow` / `ndDeedGoldLeft` / `ndGoldCredit`

## Art Assets (lazy, not in SW precache)
- `assets/art/<id>.webp` + `assets/art/manifest.json` (112 WebP, generated from `art-inbox/` via `node tools/art/import-art.cjs`)
- `sw.js` serves `config/*.json` and `assets/art/manifest.json` network-first; `assets/` is included in GitHub Pages deploy whitelist (`.github/workflows/ci.yml`, test `M7`).

## Key Contracts & Gates
- **Default mode = Kingdom (`nd_c3 !== '0'`)**: Strongholds 2.0 ticks/siege/events are frozen; `nd_c3=0` / `?c3=0` keeps 2.0 alive for legacy tests (`tests/e2e/legacy-mode.cjs`).
- **Cache bump**: after ANY change to shipped JS/CSS run `node tools/bump-pin.cjs`.
- **Budgets (`tests/perf.test.js`)**: `js/app.js ≤ 520 KB`, `css/style.css ≤ 200 KB`, SW precache JS+CSS `≤ 1200 KB` (includes `c3-*` for offline cold-boot), `c3` modules `≤ 220 KB`.
- **Verification**: `npm run check:js && npm run check:ui && npm test && npm run test:sim:c3 && npm run test:sim:economy` + `npm run test:e2e`.

