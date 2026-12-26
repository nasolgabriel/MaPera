# Architecture

MaPera is an offline-first, single-device personal finance application built with Vue 3, TypeScript, Pinia, SQLite, and Capacitor. The codebase enforces a strict separation between UI presentation, reactive state orchestration, pure financial logic, and SQLite persistence.

## Layered Design

```mermaid
flowchart TD
  UI["Screens & Components (Vue 3 SFCs)"]
  Stores["Pinia Stores (ledger, lock, onboarding, theme)"]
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
- **Components** provide reusable sheets (`PaydaySplitSheet`, `DuesSheet`, `SweepSheet`, `AccountEditorSheet`, `GoalEditorSheet`, `PinSheet`, etc.), interactive SVG charts (`DonutChart`, `LineChart`, `SpendGraph`, `MonthBars`, `AccountLines`, `GoalRing`), and overlays (`LockOverlay`, `GuidedTourOverlay`).
- UI components do **not** contain financial formulas or direct SQL calls; they bind to Pinia store state and invoke store actions.

### 2. Pinia Stores (`apps/web/src/stores/`)

| Store | Responsibility |
| --- | --- |
| `ledger.ts` | Central reactive ledger state. Hydrates tables from repositories, delegates calculations to `src/domain/`, and coordinates multi-table atomic mutations via `runInTransaction`. |
| `lock.ts` | Manages PIN setup/verification, biometric unlock, escalating cooldown timers, background relock grace period (`30s`), and database key lifecycle. |
| `onboarding.ts` | Tracks first-run onboarding completion, dev demo-seed flag, and guided tour step state. |
| `theme.ts` | Persists and applies light/dark/system theme mode and syncs Android status/navigation bar appearance via `MaperaNative.setStatusBarDark`. |

### 3. Pure Domain Logic (`apps/web/src/domain/`)

All financial math, calendar grids, credit utilization, discount rules, streak/milestone calculations, and backup schema validation live in `src/domain/`:

- **Zero imports from UI or DB layers** (only shared types from `db/repositories/types.ts` where needed).
- **Pure & deterministic** — plain arrays/objects in, numbers/objects out, with no side effects.
- **Integer centavos** — all monetary calculations operate on integer centavos (`₱1.00 = 100`) to eliminate floating-point rounding drift.

### 4. Persistence (`apps/web/src/db/`)

- **Repositories** (`src/db/repositories/*`) handle CRUD operations only — no business rules.
- **Driver abstraction** (`SqlDriver` in `src/db/driver.ts`) exposes `run`, `query`, `transaction`, and optional `close`, allowing the same repositories to run on:
  - **Android**: `@capacitor-community/sqlite` (native SQLite with SQLCipher encryption).
  - **Web**: `@capacitor-community/sqlite` + `jeep-sqlite` (WASM SQLite persisted to IndexedDB).
  - **Tests**: `sql.js` (fast in-memory SQLite in Vitest).

## Routing & Back Navigation

- Uses `createWebHashHistory()` (`src/router/index.ts`) so routes work reliably inside Android WebView and static file hosts.
- Only `BudgetScreen` is eagerly loaded; the other 14 screens are lazy-loaded chunks.
- Hardware/gesture back presses on Android are intercepted by `MainActivity.java` via `OnBackPressedCallback`, which delegates to `window.__maperaHandleBack()`. This closes open bottom sheets first (coordinated via `composables/useSheetGuard.ts`), then navigates using the hierarchical map in `src/router/backMap.ts` before allowing the app to exit.

## Design System & OKLab Essence Colors

- **Typography**: `Libre Franklin` for UI copy and `Spline Sans Mono` (`tabular-nums`) for amounts and dates, bundled locally via `@fontsource`.
- **Theme Tokens** (`src/theme/tokens.ts`): Semantic light and dark palettes (`primary`, `accent`, `bg`, `surface`, `border`, `divider`, `muted`, `text`, `textDim`, `danger`, `success`, `chartMuted`).
- **OKLab Essence Ladder** (`src/theme/essence.ts`): Each account has a single hex `essence_color`. MaPera converts it into OKLab color space and derives a 4-step shade ladder (`--e0` through `--e3`) plus an accessible contrast ink color (`#141E35` or `#FFFFFF`) based on relative luminance.

## Build & Bundle Optimization

Configured in `apps/web/vite.config.ts`:
- Targets modern WebView / browser engines (`chrome107`, `safari16`).
- Splits `vue`, `@vue/*`, `vue-router`, and `pinia` into a dedicated `vue-vendor` chunk.
- In `--mode android`, a custom Vite plugin (`stripWebOnlyAssetsPlugin`) deletes `dist/assets/sql-wasm.wasm` after bundling, and Android's `aaptOptions.ignoreAssetsPattern` also excludes `*sql-wasm.wasm`, keeping the APK/AAB lean since Android uses native SQLite.
