# NeuroDeck — Project Rules

## Skill Workflow
- For NeuroDeck gameplay, balance, combat, events, map, economy, UX, or simulator work: read the local project skill `.agents/skills/neurodeck-gamedesign/SKILL.md` first (hard invariants, `C1–C65` gates, `P22` budgets, Dark Steel art direction, and targeted `./references/`).
- For general game-agnostic theory, level design, AI, or code architecture patterns (39 classic gamedev books / 2.63M words): use the global skill `gamedev-kb` (`~/.gemini/config/skills/gamedev-kb/SKILL.md`, Layer 1 manuals `01..09*.md` in `~/work/gamedev-kb/knowledge/`).

## Verification
- `npm run check:js` — JS syntax check across all core, sync, smart-habits, native-bridge, AI proxy, and Campaign 3.0 modules
- `npm run check:ui` — UI asset verifier + CSS lint (`tools/css-lint.cjs`)
- `npm test` — full unit/integration/perf/CSP/CI test suite (`node --test tests/*.test.js`)
- `npm run test:qa:data && npm run test:qa:chaos && npm run test:sim:c3` — data invariants, chaos playtest, and 65-gate Campaign 3.0 simulator
- E2E: `npm run test:e2e` (source) or `npm run test:e2e:site` (built `_site`)
- **Full chain = `npm run ci`** — check:js + check:ui + unit + e2e + visual + qa:data + qa:chaos + sim:c3. GitHub Actions runs the same steps (`tests/ci-config.test.js` enforces parity); visual runs in a separate `visual` job inside the pinned Playwright container against CI-native baselines in `tests/e2e/snapshots-ci/` and is blocking — see docs/qa/VISUAL-BASELINES.md
- Cache pins: after any change to shipped JS/CSS run `node tools/bump-pin.cjs` (bumps `?v=` in index.html, VERSION/precache in sw.js and the test pins)
- P22 budgets (`tests/perf.test.js` on `_site`): `app.js ≤ 320 KiB`, `style.css ≤ 200 KiB`, `precacheJsCss ≤ 1525 KiB`, `c3JsCss ≤ 720 KiB`, `C65` save ≤ `4096 B`
