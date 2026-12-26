# MaPera Web & Android App (`apps/web`)

The main Vue 3 + TypeScript + Capacitor application for MaPera. It runs in the browser (using IndexedDB-backed SQLite via `jeep-sqlite`) and natively on Android (`com.mapera.app`) with encrypted SQLite and hardware-backed biometric unlock.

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
├── App.vue                  # Root shell, navigation chrome, lock overlay, guided tour
├── main.ts                  # App bootstrap (Pinia, Router, theme, fonts)
├── assets/                  # Static images (e.g. support QR codes)
├── backup/                  # AES-256-GCM backup crypto & web/Android file import/export
├── components/              # Reusable UI components, bottom sheets, and SVG charts
├── composables/             # Vue composables (chart scrubbing, reveal animations, sheet guards)
├── data/                    # Static rules (discountRules.json for PH fare discounts)
├── db/                      # SQLite schema, drivers (Capacitor / sql.js), seeds, repositories
├── domain/                  # Pure financial calculation modules (zero UI/DB imports)
├── lock/                    # PIN PBKDF2-SHA256 crypto, biometric bridge, lock settings
├── onboarding/              # Onboarding & guided tour persistence helpers
├── router/                  # Hash router (15 routes) and hierarchical Android back map
├── screens/                 # Full-screen views corresponding to each route
├── stores/                  # Pinia stores (ledger, lock, onboarding, theme)
├── test/                    # Vitest setup (jsdom shims, sql.js mock, deterministic clock)
├── theme/                   # Light/dark tokens, fonts, base CSS, OKLab essence color ladder
└── utils/                   # Peso formatting, money input parsing, date & base64 helpers
```

## Routes

MaPera uses `createWebHashHistory()` for reliable routing in both WebView (Capacitor) and static web hosting.

| Path | Name | Screen | Purpose |
| --- | --- | --- | --- |
| `/` | `budget` | `BudgetScreen.vue` | Monthly budget home, 7-day graph, calendar heatmap, dues summary |
| `/onboarding` | `onboarding` | `OnboardingScreen.vue` | First-run welcome and workspace setup |
| `/savings` | `savings` | `SavingsScreen.vue` | Savings goals, surplus sweeps, saving streaks, milestones |
| `/growth` | `growth` | `GrowthScreen.vue` | Investment account valuations and growth overview |
| `/stats` | `stats` | `StatisticsScreen.vue` | Multi-month spending, net, savings, and account growth charts |
| `/more` | `more` | `MoreScreen.vue` | Hub for secondary tools, theme toggle, security, backup, and privacy |
| `/caps` | `caps` | `CapsScreen.vue` | Per-category monthly spending caps |
| `/card` | `card` | `CreditCardScreen.vue` | Credit card utilization, billing cycle, and rewards overview |
| `/items` | `items` | `SavedItemsScreen.vue` | Frequently logged items with usual/last price tracking |
| `/accounts` | `accounts` | `AccountsScreen.vue` | Cash, e-wallet, bank, investment, and credit card accounts |
| `/discounts` | `discounts` | `DiscountsScreen.vue` | Philippine 20% Student/Senior/PWD fare discount calculator & log |
| `/log` | `log` | `LogSheetScreen.vue` | Fast keypad transaction entry (expense, income, transfer) |
| `/lock` | `lock` | `LockScreen.vue` | PIN setup/change and biometric unlock settings |
| `/backup` | `backup` | `BackupScreen.vue` | Encrypted/plain JSON backup & restore, plus CSV export |
| `/support` | `support` | `SupportScreen.vue` | Project support / tipping info |

## Testing

Tests run with **Vitest** in a `jsdom` environment (`src/test/setup.ts`). Database and store tests execute against an in-memory **sql.js** SQLite instance (`src/db/drivers/sqljsDriver.ts`), ensuring real SQL queries and constraints are verified without requiring a device or browser IndexedDB.

```bash
pnpm --filter web test
```

Test coverage spans:
- **Domain math** (`src/domain/*.test.ts`) — budgets, calendar, credit, discounts, dues, gamification, investments, lock, onboarding, saved items, savings, split, statistics, stats, backup validation.
- **Cryptography** (`src/backup/backupCrypto.test.ts`, `src/lock/pinCrypto.test.ts`).
- **Repositories & Store** (`src/db/repositories/repositories.test.ts`, `src/stores/ledger.test.ts`).
- **UI, Charts, Routing & Theme** (`src/app.spec.ts`, `src/charts.spec.ts`, `src/router/backMap.test.ts`, `src/theme/*.spec.ts`, `src/composables/useChartScrub.test.ts`, `src/utils/moneyInput.test.ts`).

## Related Documentation

- [Architecture](../../docs/architecture.md)
- [Features Guide](../../docs/features.md)
- [Data Model & Storage](../../docs/data-model.md)
- [Security, Privacy & Backups](../../docs/security-and-backup.md)
- [Android & Deployment](../../docs/android-and-deployment.md)
