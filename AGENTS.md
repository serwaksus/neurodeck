# NeuroDeck — Project Rules

## Skill Workflow
For game development tasks: start with `router` skill unless the required domain is obvious from the user's request.

## Skill Profile
12 skills in `.opencode/skills/` (actual dirs, сверено 2026-09-17):
canvas-particle-effects, e2e-testing-patterns, neurodeck-architecture, neurodeck-daily-cycles, neurodeck-data-sync, neurodeck-edit-protocol, neurodeck-game-balance, neurodeck-qa-checklist, neurodeck-state-schema, souls-like-ui-design, telegram-miniapp-ops, telegram-rf-ops

The 18 `gamedev-all` skills (card-game, pixijs-rendering, save-systems, game-ai, game-feel, camera-systems, game-ui-ux, input-systems, performance-optimization, procedural-gen, shader-programming, router, audio-design, dialogue-systems, level-design, physics-tuning, game-jam, prototype-fast) are NOT directories here — they load via the `swap-skills` profile, not via `.opencode/skills/`.

## To load all 67 gamedev skills globally
```bash
swap-skills gamedev-all
swap-skills none     # remove profile skills
swap-skills --budget # show token estimate
```

## Verification
- `npm run check:js` — JS syntax check across all core, sync, smart-habits, native-bridge, AI proxy, and Campaign 3.0 modules
- `npm run check:ui` — UI asset verifier + CSS lint (`tools/css-lint.cjs`)
- `npm test` — full unit/integration/perf/CSP/CI test suite (`node --test tests/*.test.js`)
- `npm run test:qa:data && npm run test:qa:chaos && npm run test:sim:c3` — data invariants, chaos playtest, and 65-gate Campaign 3.0 simulator
- E2E: `npm run test:e2e` (source) or `npm run test:e2e:site` (built `_site`)
- **Full chain = `npm run ci`** — check:js + check:ui + unit + e2e + visual + qa:data + qa:chaos + sim:c3. GitHub Actions runs the same steps (`tests/ci-config.test.js` enforces parity); visual runs in a separate `visual` job inside the pinned Playwright container against CI-native baselines in `tests/e2e/snapshots-ci/` and is blocking — see docs/qa/VISUAL-BASELINES.md
- Cache pins: after any change to shipped JS/CSS run `node tools/bump-pin.cjs` (bumps `?v=` in index.html, VERSION/precache in sw.js and the test pins)
- P22 budgets (`tests/perf.test.js` on `_site`): `app.js ≤ 320 KiB`, `style.css ≤ 200 KiB`, `precacheJsCss ≤ 1525 KiB`, `c3JsCss ≤ 720 KiB`, `C65` save ≤ `4096 B`
