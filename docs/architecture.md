# Architecture

MaPera is an offline-first, single-device personal finance application built with Vue 3, TypeScript, Pinia, SQLite, and Capacitor. The codebase separates UI presentation, reactive state orchestration, pure financial logic, and SQLite persistence.

## Layered Design

```mermaid
flowchart TD
  UI["Screens & Components (Vue 3 SFCs)"]
  Stores["Pinia Stores (ledger, lock, nav, onboarding, theme)"]
  Domain["Pure Domain Math (src/domain/*)"]
  Repos["SQLite Repositories (src/db/repositories/*)"]
  Drivers["SQL Drivers (Capacitor SQLite / jeep-sqlite / sql.js)"]
  Native["Android Native Bridge (MaperaNative & Capacitor Plugins)"]

  UI --> Stores
  UI --> Native
  Stores --> Domain
  Stores --> Repos
  Repos --> Drivers
  Drivers --> Native
```

### 1. Screens & Components (`apps/web/src/screens/`, `apps/web/src/components/`)

- **Screens** map 1-to-1 with routes in `src/router/index.ts`.
- **Shared primitives**: Bottom sheets build on `BaseSheet.vue`; navigation chrome uses `HubButton.vue` (5-slot capsule dock + 12-tile menu hub), `BackButton.vue`, `CloseButton.vue`, and `SettingsButton.vue`.
- **Feature components**: Reusable sheets (`AccountEditorSheet`, `CardRewardsEditor`, `AdjustBalanceSheet`, `PaydaySplitSheet`, `DuesSheet`, `SweepSheet`, `GoalEditorSheet`, `PinSheet`, etc.), interactive SVG charts (`DonutChart`, `LineChart`, `SpendGraph`, `MonthBars`, `AccountLines`, `GoalRing`), modular onboarding steps (`components/onboarding/*`, including `OnboardingCardSheet`), `HubTutorialCard`, and overlays (`LockOverlay`, `GuidedTourOverlay`).
- **Composables** (`src/composables/`): Shared UI logic for balance adjustments (`useBalanceAdjustment`), chart scrubbing (`useChartScrub`), sheet back-dismiss (`useSheetGuard`), and swipe-to-reveal rows (`useSwipeReveal`).
- UI components do not contain financial formulas or direct SQL calls; they bind to Pinia store state and invoke store actions.

### 2. Pinia Stores (`apps/web/src/stores/`)

| Store | Responsibility |
| --- | --- |
| `ledger.ts` | Central reactive ledger state composed from modular slices under `stores/ledger/` (`budgetSlice`, `savingsGrowthSlice`, `statsSlice`, `mutations`, `helpers`). Hydrates tables from repositories, delegates calculations to `src/domain/`, and coordinates multi-table atomic mutations via `runInTransaction`. |
| `lock.ts` | Manages PIN setup and verification, biometric unlock, escalating cooldown timers, background relock grace period (`30s`), and database key lifecycle (wiping in-memory keys on lock). |
| `nav.ts` | Persists and exposes bottom dock preferences (`+` button style and 350ms hold shortcut) backed by `src/navigation/navSettings.ts`. |
| `onboarding.ts` | Tracks first-run onboarding completion, dev demo-seed flag, and guided tour step state. |
| `theme.ts` | Persists and applies light/dark/system theme mode and syncs Android status and navigation bar appearance via `MaperaNative.setStatusBarDark`. |

### 3. Pure Domain Logic (`apps/web/src/domain/`)

Financial math, balance adjustments, calendar grids, credit card health and rewards, discount rules, streak/milestone calculations, and backup validation live in `src/domain/`:

- **Zero runtime imports from UI or DB layers** (only shared types from `db/repositories/types.ts` and formatting helpers where needed).
- **Pure and deterministic**: Plain arrays and objects in, numbers and objects out, with no side effects.
- **Integer centavos**: Monetary calculations operate on integer centavos (`₱1.00 = 100`) to avoid floating-point rounding drift.

### 4. Persistence (`apps/web/src/db/`)

- **Repositories** (`src/db/repositories/*`) handle CRUD operations only, with no business rules.
- **Migrations** (`src/db/migrations.ts`) run forward-only schema upgrades inside SQLite transactions tracked by `schema_migrations`.
- **Driver abstraction** (`SqlDriver` in `src/db/driver.ts`) exposes `run`, `query`, `transaction`, and optional `close`, allowing the same repositories to run on:
  - **Android**: `@capacitor-community/sqlite` (native SQLite with SQLCipher encryption and `PRAGMA foreign_keys = ON`).
  - **Web**: `@capacitor-community/sqlite` + `jeep-sqlite` (WASM SQLite persisted to IndexedDB).
  - **Tests**: `sql.js` (in-memory SQLite in Vitest with `PRAGMA foreign_keys = ON`).

## Routing & Back Navigation

- Uses `createWebHashHistory()` (`src/router/index.ts`) so routes work inside Android WebView and static file hosts.
- Only `BudgetScreen` is eager-loaded; the other 14 screens are lazy-loaded chunks.
- Hardware and gesture back presses on Android are intercepted by `MainActivity.java` via `OnBackPressedCallback`, which delegates to `window.__maperaHandleBack()`. This closes open bottom sheets or the hub overlay first (`composables/useSheetGuard.ts`), then navigates using the hierarchical map in `src/router/backMap.ts` before allowing the app to exit.

## Design System & OKLab Essence Colors

- **Typography**: `Libre Franklin` for UI copy and `Spline Sans Mono` (`tabular-nums`) for amounts and dates, bundled via `@fontsource`.
- **Theme Tokens** (`src/theme/tokens.ts`): Semantic light and dark palettes, 12 curated account `essenceColors`, and 6 metallic `sheenColors` for credit cards.
- **OKLab Essence & Sheen Utilities** (`src/theme/essence.ts`): Each account has a hex `essence_color`. MaPera converts it into OKLab color space to derive a 4-step shade ladder (`--e0` through `--e3`), card gradients (`essenceGradient`), drop shadows (`essenceShadow`), and an accessible contrast ink color (`#141E35` or `#FFFFFF`). Shade ladders and gradients use bounded LRU caches (`ESSENCE_CACHE_MAX = 64`). Credit cards also expose `--sheen-*` CSS variables via `sheenVars` paired with the shared `.ui-sheen` surface class in `src/theme/base.css`.

## Build & Bundle Optimization

Configured in `apps/web/vite.config.ts`:
- Targets modern WebView and browser engines (`chrome107`, `safari16`).
- Splits `vue`, `@vue/*`, `vue-router`, and `pinia` into a dedicated `vue-vendor` chunk.
- In `--mode android`, a custom Vite plugin (`stripWebOnlyAssetsPlugin`) deletes `dist/assets/sql-wasm.wasm` after bundling, and Android's `aaptOptions.ignoreAssetsPattern` excludes `*sql-wasm.wasm`, keeping the APK/AAB lean since Android uses native SQLite.
