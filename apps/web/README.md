# MaPera Web & Android App (`apps/web`)

The Vue 3 + TypeScript + Capacitor application for MaPera. It runs in the browser (using IndexedDB-backed SQLite via `jeep-sqlite`) and on Android (`com.mapera.app`) with encrypted SQLite and hardware-backed biometric unlock.

## Scripts

Run from the repository root with `pnpm --filter web <script>` or from `apps/web/` with `pnpm <script>`:

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `vite` | Start the local Vite dev server |
| `build` | `vue-tsc -b && vite build` | Type-check and build the web bundle into `dist/` |
| `build:android` | `vue-tsc -b && vite build --mode android` | Type-check and build for Android, stripping web-only `sql-wasm.wasm` |
| `preview` | `vite preview` | Preview the production build locally |
| `test` | `vitest run` | Run the full unit and component test suite once |
| `test:watch` | `vitest` | Run Vitest in watch mode |
| `android` | `pnpm build:android && cap sync android && cap run android` | Build, sync assets/plugins, and launch on an Android device or emulator |

## Source Layout

```text
src/
├── App.vue                  # Root shell, navigation dock, lock overlay, guided tour
├── main.ts                  # App bootstrap (Pinia, Router, theme, nav preferences, fonts)
├── __tests__/               # Integration and screen specs (split by feature area)
├── assets/                  # Static images (compressed support QR codes)
├── backup/                  # AES-256-GCM backup crypto and web/Android file import/export
├── components/              # Reusable UI components, BaseSheet dialogs, onboarding steps, SVG charts
├── composables/             # Vue composables (balance adjustment, chart scrubbing, sheet guard, swipe reveal)
├── data/                    # Static rules (discountRules.json, cardRewardPresets.ts)
├── db/                      # SQLite schema (v4), migrations, drivers (Capacitor / sql.js), seeds, repositories
├── domain/                  # Pure financial calculation modules (zero UI/DB runtime imports)
├── lock/                    # PIN PBKDF2-SHA256 crypto, biometric bridge, lock settings
├── navigation/              # Navigation dock preferences (+ button style and hold shortcut)
├── onboarding/              # Onboarding and guided tour persistence helpers
├── router/                  # Hash router (15 routes) and hierarchical Android back map
├── screens/                 # Full-screen views corresponding to each route
├── stores/                  # Pinia stores (ledger + slices, lock, nav, onboarding, theme)
├── test/                    # Vitest setup (jsdom shims, sql.js mock, deterministic clock)
├── theme/                   # Light/dark tokens, fonts, base CSS, OKLab essence & sheen utilities
└── utils/                   # Peso formatting, money input parsing, date, storage, and base64 helpers
```

## Routes

MaPera uses `createWebHashHistory()` for routing in both Android WebView (Capacitor) and static web hosting.

| Path | Name | Screen | Purpose |
| --- | --- | --- | --- |
| `/` | `budget` | `BudgetScreen.vue` | Monthly budget home, 7-day graph, calendar heatmap, dues summary |
| `/onboarding` | `onboarding` | `OnboardingScreen.vue` | First-run welcome, wallets and credit cards, budget, and dock setup |
| `/savings` | `savings` | `SavingsScreen.vue` | Savings goals, balance adjustments, surplus sweeps, streaks, milestones |
| `/growth` | `growth` | `GrowthScreen.vue` | Investment account valuations and growth overview |
| `/stats` | `stats` | `StatisticsScreen.vue` | Multi-month spending, net, savings, and account growth charts |
| `/more` | `more` | `MoreScreen.vue` | Secondary tools, theme toggle, dock preferences, security, backup, and privacy |
| `/caps` | `caps` | `CapsScreen.vue` | Per-category monthly spending caps |
| `/card` | `card` | `CreditCardScreen.vue` | Credit card metallic tiles, utilization, statement cycle, and rewards |
| `/items` | `items` | `SavedItemsScreen.vue` | Frequently logged items with usual and last price tracking |
| `/accounts` | `accounts` | `AccountsScreen.vue` | Cash, e-wallet, bank, investment, and credit card accounts + balance adjustments |
| `/discounts` | `discounts` | `DiscountsScreen.vue` | Philippine 20% Student/Senior/PWD fare discount calculator and log |
| `/log` | `log` | `LogSheetScreen.vue` | Fast keypad transaction entry (expense, income, saving/transfer) |
| `/lock` | `lock` | `LockScreen.vue` | PIN setup/change and biometric unlock settings |
| `/backup` | `backup` | `BackupScreen.vue` | Encrypted or plain JSON backup/restore, plus CSV export |
| `/support` | `support` | `SupportScreen.vue` | Project support and tipping info |

## Testing

Tests run with **Vitest** in a `jsdom` environment (`src/test/setup.ts`). Database and store tests run against an in-memory **sql.js** SQLite instance (`src/db/drivers/sqljsDriver.ts`), verifying SQL queries, migrations, and foreign keys without a device or browser IndexedDB.

```bash
pnpm --filter web test
```

Test coverage spans:
- **Domain math** (`src/domain/*.test.ts`): adjustments, backup validation, budgets, calendar, credit, discounts, dues, gamification, investments, lock, onboarding, rewards, saved items, savings, split, statistics, stats.
- **Cryptography** (`src/backup/backupCrypto.test.ts`, `src/lock/pinCrypto.test.ts`).
- **Database, Migrations & Store** (`src/db/migrations.test.ts`, `src/db/repositories/repositories.test.ts`, `src/stores/ledger.test.ts`).
- **Screens & Integration** (`src/__tests__/budget-shell.spec.ts`, `lock-security.spec.ts`, `log-and-sheets.spec.ts`, `onboarding-tour.spec.ts`, `savings-stats-more.spec.ts`).
- **Charts, Navigation, Theme & Utilities** (`src/charts.spec.ts`, `src/navigation/navSettings.test.ts`, `src/router/backMap.test.ts`, `src/theme/*.spec.ts`, `src/composables/useChartScrub.test.ts`, `src/utils/moneyInput.test.ts`).

## Related Documentation

- [Architecture](../../docs/architecture.md)
- [Features Guide](../../docs/features.md)
- [Data Model & Storage](../../docs/data-model.md)
- [Security, Privacy & Backups](../../docs/security-and-backup.md)
- [Android & Deployment](../../docs/android-and-deployment.md)
