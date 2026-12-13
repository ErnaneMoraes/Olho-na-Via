# GEMINI.md — Olho na Via Master Guidelines

> **Stack:** Expo SDK 58 / React Native 0.88.1 / React 19.3 • **Backend:** Supabase (Auth, Postgres + RLS, Storage)
> **Web Production URL:** `https://ernanemoraes.github.io/Olho-na-Via/`
> **Consolidated from:** `docs/DEV_MASTER_GUIDE.md`, `docs/FRONTEND_ARCHITECTURE.md`, `docs/BACKEND_DATA_ARCHITECTURE.md`

---

## 1. Purpose & Authority

This file is the single centralized specification for AI coding agents and developers evolving **Olho na Via**. Follow all rules below on every task.

---

## 2. Mandatory Git & Release Workflow (CRITICAL)

1. **Every prompt must generate a commit on `dev`:**
   - All development, fixes, and feature work happen on the `dev` branch.
   - After completing and validating the changes for a prompt, commit them on `dev` (`git add -A && git commit -m "..."`).
2. **PRD promotion (`main`) automatically deploys to GitHub Pages:**
   - Whenever requested to apply/promote changes to PRD (`main`), merge `dev` into `main`, push `origin/main`, **and automatically run `npm run deploy:web`** (`node scripts/deploy-gh-pages.js`) to publish to GitHub Pages (`gh-pages`), then switch back to `dev`.
   - Do **not** run `npm run deploy:web` from `dev` (enforced by `scripts/deploy-gh-pages.js` unless overridden).
3. **APK Builds:**
   - Use `npm run build:apk` (`scripts/build-apk.js`) or `eas build -p android --profile preview --clear-cache`. Keep `builds/` and `*.apk` in `.gitignore`.

---

## 3. Language, Compatibility & Versioning Rules

1. **Language Split:**
   - **100% Brazilian Portuguese (`pt-BR`)** for ALL user-facing app UI strings, titles, buttons, placeholders, badges, alerts, confirmation modals, `APP_CHANGELOG`, `Configurações`, `Ajuda`, `Sobre`, and `README.md`.
   - **Concise Technical English** for internal engineering docs (`GEMINI.md`, `docs/*.md`).
2. **Expo SDK 58 / RN 0.88 Compatibility:**
   - Preserve folder structure, `AsyncStorage` schemas, Supabase RLS contracts, and `package-lock.json`.
   - Never add native dependencies unless explicitly requested; reuse existing packages in `package.json`.
3. **Semantic Versioning:**
   - Keep `APP_VERSION` / `APP_BUILD_TAG` in `src/constants/appVersion.js` synchronized with `app.json` and `package.json`, and prepend `pt-BR` highlights to `APP_CHANGELOG` on versioned releases.

---

## 4. UI, Theme & Component Architecture

1. **Theme Tokens Only (`useAppSettings()`):**
   - Never hardcode hex colors when semantic tokens exist (`colors.*`, `radiusCard`, `radiusButton`, `radiusInput`, `borderWidth`, `cardShadow`, `typography`).
   - Support Light and Dark modes cleanly across every screen and modal.
2. **Safe Area & Responsive Layout:**
   - Consume `useSafeAreaInsets()` and `useWindowDimensions()` on screens/modals so content never clips on Android, iOS, or Web.
   - Use `SharedStyles.contentContainer` (`width: '100%', maxWidth: 520, alignSelf: 'center'`) and bound inline/web cards with `windowWidth`/`windowHeight` (`maxHeight: isWeb ? '88dvh' : Math.round(windowHeight * 0.88)`).
3. **Icons & Buttons:**
   - Use valid `@expo/vector-icons` (`FontAwesome6`) icon names only (`trash-can`, `xmark`, `check`, `rotate`, `camera`, `highlighter`, `rotate-left`, `eraser`, `paper-plane`, `bell`, `trophy`, etc.).
   - Use standardized buttons from `components/common/Buttons` (`PrimaryButton`, `SaveButton`, `SecondaryButton`, `CancelButton`, `DangerButton`, `GhostButton`, `HoldToConfirmButton`) and `ConfirmModal` (`inline` when rendered inside another `Modal`, with `width: '100%'` on `rowActions`).
   - Minimum touch target `>= 44×44px` (Fitts's Law) for interactive controls.
4. **Camera & Photo Privacy Flow:**
   - `<CameraView />` MUST be strictly self-closing inside `<View style={{ flex: 1, position: 'relative' }}>`, with HUD/reticle/loading overlays as siblings (`StyleSheet.absoluteFill` or `useWindowDimensions()`).
   - Keep photo redaction (`PhotoReviewModal.js`) explicit via the `"Borrar"` toggle mode so touch-scrolling does not accidentally draw bars; keep action buttons (`Borrar`, `Desfazer`, `Limpar`) centered on a single row.
   - Keep `NewReportModal.js` streamlined with a compact photo summary, always-visible optional comment field, anonymous toggle, and a pinned bottom footer (`Voltar` -> returns to `PhotoReviewModal`; `Publicar Relato`; top-right `X` to cancel).
   - On desktop browsers (`isDesktopBlocked`), show the web URL `https://ernanemoraes.github.io/Olho-na-Via/` with a QR Code (do not mention Android APK download links).
5. **Lightweight Transitions:**
   - Use `LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)` for accordions and `src/utils/motion.js` (`useModalScaleIn`, `StaggeredItem`, `useShakeAnimation`, `useReducedMotion`) respecting reduced-motion settings.

---

## 5. Backend, Persistence & LGPD Rules

1. **Supabase + Offline/Demo Parity:**
   - Keep `SupabaseAuthAdapter` / `SupabasePotholeAdapter` and `LocalAsyncStoragePotholeAdapter` aligned.
   - Guard new database columns with safe fallbacks (`42703`) when migrations are pending, and document schema changes in `supabase/schema.sql` + `supabase/migrations/`.
2. **LGPD & Privacy:**
   - Never expose PII (emails, internal IDs, IPs) in public feeds or diagnostic exports; respect `isAnonymous` on reports and `anonymous_in_ranking` on weekly rankings/notifications.
   - Diagnostic logs (`src/services/diagnosticLogService.js`) remain local-only until explicitly exported by the user.

---

## 6. Pre-Completion Validation Checklist

- [ ] All user-facing text in natural `pt-BR`.
- [ ] Tested on Web and Android APK layout constraints (no horizontal clipping, pinned footers, >= 44px tap targets).
- [ ] `npx expo-doctor` and `npx expo export --platform android` pass cleanly when bundling.
- [ ] Committed on `dev`; if releasing to PRD (`main`), merged + pushed `main` + ran `npm run deploy:web` + returned to `dev`.
