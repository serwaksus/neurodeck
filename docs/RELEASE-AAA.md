# NeuroDeck AAA Release & Packaging Runbook (`v3.56.0`, `pin 254`)

## 1. Pre-Release Deterministic Gates
Run all gates from `/Users/evgenijsimakov/work/neurodeck-c3` before tagging any release:

```bash
npm run check:js
npm run check:ui
node tools/verify-release.cjs
npm run build:site && npm run build:tauri
npm test
npm run test:qa:data && npm run test:qa:chaos && npm run test:sim:c3
```

## 2. Web / PWA (GitHub Pages & Telegram Mini App)
- `npm run build:site` produces minified `_site/` (`app.js <= 320 KiB`, `style.css <= 200 KiB`, `precacheJsCss <= 1525 KiB`, `c3JsCss <= 720 KiB`).
- `manifest.json` ships `display_override` (`window-controls-overlay`, `standalone`), `categories` (`games`, `productivity`, `lifestyle`), and 3 app `shortcuts` (`Колода`, `Королевство`, `Герой`).
- Offline-first Service Worker (`sw.js`) caches the full critical shell including `js/social.js`, `js/i18n.js`, and `config/social-front.v1.json`.

## 3. Android Signed APK / AAB (Tauri 2)
- Ensure `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and `js/native-bridge.js` match (`v3.56.0`).
- Build frontend bundle: `npm run build:tauri` (writes `_site-tauri/`).
- Signed release build via CI (`ANDROID_KEYSTORE_B64`) or local Tauri CLI:
  ```bash
  npx tauri android build --apk --aab
  ```

## 4. Desktop War Room (macOS / Windows / Linux)
- Wide-screen (`>= 1101px`) automatically activates the 2-column Tactical War Room layout (`.c3-stage` map + sticky `.c3-inspector`) and keyboard hotkey bar (`1–4` Tabs, `Q–R` Heroes, `Esc` Close).
- `src-tauri/tauri.conf.json` configures `minWidth: 360`, `minHeight: 640`, `resizable: true`.
- Package desktop installers:
  ```bash
  npm run build:tauri && npx tauri build
  ```

## 5. Weekly «Общий фронт» Artifact Rotation (`config/social-front.v1.json`)
- Strictly opt-in (`DEFAULT OFF`), zero PvP, zero chat, zero user IDs (`docs/design/SOCIAL.md`).
- Update `week`, `expires`, `goal`, `tiers`, `chronicle`, recompute `checksum` via `NDSocial.computeArtifactChecksum(doc)`, and verify with `node tools/verify-release.cjs`.
