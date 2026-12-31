# Data Model & Storage

MaPera stores user data locally in SQLite (`SCHEMA_VERSION = 4`, defined in `apps/web/src/db/schema.ts`).

## Money Convention: Integer Centavos

All monetary columns (`amount`, `starting_balance`, `credit_limit`, `cap_amount`, `target_amount`, `saved_amount`, `usual_price`, `last_price`, `value`, `base_amount`, `previous_balance`, `actual_balance`, `delta`) are stored as **SQLite `INTEGER` centavos** (`100 = ₱1.00`, `12550 = ₱125.50`).

- Prevents IEEE-754 floating-point drift during sums, percentages, and splits.
- Formatted for display at the UI boundary via `apps/web/src/utils/money.ts` (`en-PH` locale, `₱` symbol).
- Dates use ISO `YYYY-MM-DD` strings; monthly periods use `YYYY-MM` strings.

## Entity Relationship Diagram

```mermaid
erDiagram
  accounts ||--o{ transactions : "account_id / to_account_id"
  accounts ||--o{ balance_adjustments : "account_id"
  categories ||--o{ transactions : "category_id"
  recurring ||--o{ transactions : "recurring_id"
  saved_items ||--o{ transactions : "saved_item_id"
  categories ||--o{ budgets : "category_id"
  categories ||--o{ saved_items : "category_id"
  accounts ||--o{ goals : "account_id"
  accounts ||--o{ investment_values : "account_id"
  transactions ||--o{ discount_logs : "transaction_id"
  transactions ||--o| sweeps : "transaction_id"
```

## Schema Migrations (`apps/web/src/db/migrations.ts`)

Applied versions are recorded in `schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL)`. Each migration runs inside a SQLite transaction:

| Version | Name | Changes |
| --- | --- | --- |
| `2` | `deduplicate_caps_and_add_indexes` | Removes duplicate `(category_id, month)` rows in `budgets` and `(account_id, month)` rows in `investment_values`, then adds 6 indexes (`idx_transactions_account`, `idx_transactions_to_account`, `idx_budgets_category_month`, `idx_investment_values_account_month`, `idx_discount_logs_txn`, `idx_sweeps_txn`). |
| `3` | `add_account_sheen_and_rewards` | Adds nullable `sheen_color` and `reward_config` columns to `accounts`. |
| `4` | `add_balance_adjustments` | Creates the `balance_adjustments` table and `idx_balance_adjustments_account_date`. |

## Tables (`SCHEMA_VERSION = 4`)

### `accounts`
Stores wallets, bank accounts, investments, and credit cards.
- `id` (`TEXT PRIMARY KEY`)
- `name` (`TEXT NOT NULL`)
- `type` (`TEXT NOT NULL`): `'cash' | 'ewallet' | 'bank' | 'investment' | 'credit_card'`
- `starting_balance` (`INTEGER NOT NULL DEFAULT 0`): centavos
- `essence_color` (`TEXT NOT NULL`): hex color used to derive OKLab UI shades
- `archived` (`INTEGER NOT NULL DEFAULT 0`): boolean (`0` or `1`)
- `credit_limit`, `statement_day`, `due_day`, `points_rate` (`INTEGER`, nullable): credit card metadata
- `sheen_color` (`TEXT`, nullable): hex sheen tint for credit card tiles (defaults to Frost Silver `#FFFFFF`)
- `reward_config` (`TEXT`, nullable): JSON-encoded `RewardConfig` (preset ID, kind `points | miles | cashback`, unit label, earn rate or basis points, optional monthly cap, and per-category rules)

### `balance_adjustments`
Reconciles an account's real balance without altering Budget, Income, or Savings Rate. Indexed on `(account_id, date DESC)` (`idx_balance_adjustments_account_date`).
- `id` (`TEXT PRIMARY KEY`)
- `account_id` (`TEXT NOT NULL REFERENCES accounts(id)`)
- `date` (`TEXT NOT NULL`): `YYYY-MM-DD`
- `previous_balance` (`INTEGER NOT NULL`): book balance before adjustment, in centavos
- `actual_balance` (`INTEGER NOT NULL`): real balance entered by the user, in centavos
- `delta` (`INTEGER NOT NULL`): `actual_balance - previous_balance`, in centavos
- `reason` (`TEXT NOT NULL`): `'interest' | 'fee_tax' | 'cash_count' | 'correction' | 'other'`
- `note` (`TEXT`)

### `categories`
Expense and income categories.
- `id` (`TEXT PRIMARY KEY`)
- `name` (`TEXT NOT NULL`)
- `icon` (`TEXT NOT NULL`): icon key rendered by `CategoryIcon.vue`
- `kind` (`TEXT NOT NULL`): `'expense' | 'income'`
- `sort_order` (`INTEGER NOT NULL DEFAULT 0`)

### `transactions`
Core ledger entries. Indexed on `date DESC` (`idx_transactions_date`), `account_id`, and `to_account_id`.
- `id` (`TEXT PRIMARY KEY`)
- `amount` (`INTEGER NOT NULL`): positive integer centavos
- `kind` (`TEXT NOT NULL`): `'expense' | 'income' | 'transfer'`
- `account_id` (`TEXT NOT NULL REFERENCES accounts(id)`)
- `to_account_id` (`TEXT REFERENCES accounts(id)`): set for transfers
- `category_id` (`TEXT REFERENCES categories(id)`)
- `date` (`TEXT NOT NULL`): `YYYY-MM-DD`
- `note` (`TEXT`)
- `discount_rule_id` (`TEXT`): references rule ID in `src/data/discountRules.json`
- `recurring_id` (`TEXT REFERENCES recurring(id)`)
- `saved_item_id` (`TEXT REFERENCES saved_items(id)`)

### `budgets`
Monthly category spending caps. Unique on `(category_id, month)`.
- `id` (`TEXT PRIMARY KEY`)
- `category_id` (`TEXT NOT NULL REFERENCES categories(id)`)
- `month` (`TEXT NOT NULL`): `YYYY-MM`
- `cap_amount` (`INTEGER NOT NULL`): centavos

### `goals`
Savings goals.
- `id` (`TEXT PRIMARY KEY`)
- `name` (`TEXT NOT NULL`)
- `target_amount` (`INTEGER NOT NULL`)
- `deadline` (`TEXT`): optional `YYYY-MM-DD`
- `account_id` (`TEXT REFERENCES accounts(id)`)
- `saved_amount` (`INTEGER NOT NULL DEFAULT 0`)

### `recurring`
Recurring bills, subscriptions, loans, and scheduled transfers.
- `id` (`TEXT PRIMARY KEY`)
- `template` (`TEXT NOT NULL`): JSON-encoded `RecurringTemplate` (amount, account, category, note, interval)
- `kind` (`TEXT NOT NULL`): `'subscription' | 'loan' | 'bill' | 'transfer'`
- `frequency` (`TEXT NOT NULL`): `'monthly' | 'custom'`
- `next_due` (`TEXT NOT NULL`): `YYYY-MM-DD`
- `auto_post` (`INTEGER NOT NULL DEFAULT 0`)
- `remaining_payments` (`INTEGER`): nullable countdown for loans

### `saved_items`
Quick-log templates for frequent items.
- `id` (`TEXT PRIMARY KEY`)
- `name` (`TEXT NOT NULL`)
- `description` (`TEXT`)
- `usual_price` (`INTEGER NOT NULL`)
- `last_price` (`INTEGER`)
- `category_id` (`TEXT REFERENCES categories(id)`)
- `kind` (`TEXT NOT NULL`): `'expense' | 'income'`
- `use_count` (`INTEGER NOT NULL DEFAULT 0`)
- `last_used_at` (`TEXT`)

### `split_presets`
Payday split allocation templates.
- `id` (`TEXT PRIMARY KEY`)
- `name` (`TEXT NOT NULL`)
- `buckets` (`TEXT NOT NULL`): JSON array of `SplitBucket` definitions

### `investment_values`
Monthly valuation snapshots for investment accounts. Unique on `(account_id, month)`.
- `id` (`TEXT PRIMARY KEY`)
- `account_id` (`TEXT NOT NULL REFERENCES accounts(id)`)
- `month` (`TEXT NOT NULL`): `YYYY-MM`
- `value` (`INTEGER NOT NULL`): centavos

### `discount_logs`
Tracks pre-discount base amounts for discounted fare transactions. Indexed on `transaction_id`.
- `id` (`TEXT PRIMARY KEY`)
- `transaction_id` (`TEXT NOT NULL REFERENCES transactions(id)`)
- `base_amount` (`INTEGER NOT NULL`): original undiscounted fare in centavos

### `sweeps`
Records monthly surplus sweeps into savings (at most one per month). Indexed on `transaction_id`.
- `id` (`TEXT PRIMARY KEY`)
- `month` (`TEXT NOT NULL UNIQUE`): `YYYY-MM`
- `transaction_id` (`TEXT NOT NULL REFERENCES transactions(id)`)

### `saving_periods`
Historical saving period summaries.
- `period` (`TEXT PRIMARY KEY`)
- `saved_amount`, `income_amount` (`INTEGER NOT NULL`)
- `rate` (`REAL`)
- `streak_counted` (`INTEGER NOT NULL DEFAULT 0`)

## Storage Drivers

| Environment | Driver | Persistence | Encryption |
| --- | --- | --- | --- |
| Android (`com.mapera.app`) | `capacitorDriver.ts` (`@capacitor-community/sqlite`) | Native SQLite file (`mapera`) | SQLCipher (`androidIsEncryption: true`) when PIN is enabled |
| Web Browser | `capacitorDriver.ts` + `jeep-sqlite` | IndexedDB-backed WASM SQLite | Not supported on web (`encryptionSupported() === false`) |
| Vitest Suite | `sqljsDriver.ts` (`sql.js`) | In-memory SQLite per test | N/A |

## Seeding

On first launch (when `accounts` is empty), `src/db/index.ts` initializes the database:
- **Production / Default** (`src/db/starterSeed.ts`): Seeds 1 `Cash` account (`#1E3A6E`), 8 starter categories (`Food`, `Transport`, `Bills`, `Shopping`, `Health`, `Other`, `Salary`, `Extra Income`), and 1 `50/30/20` Payday Split preset.
- **Development Demo Seed** (`src/db/seed.ts`): Available when `import.meta.env.DEV` is true and demo mode is enabled in onboarding settings.
