# Features Guide

MaPera is built around everyday Philippine personal finance workflows in Philippine Pesos (`₱`). Every feature works offline.

## Core Screens & Workflows

### 1. Budget Home (`/`)
The main workspace for day-to-day money tracking:
- **Month/Year Calendar Picker & Banner**: Switch months or drag-scrub across the calendar to inspect net cashflow, total income, and spending against monthly budget caps.
- **7-Day Spend Graph**: Interactive SVG spend chart with pointer and touch scrubbing (`useChartScrub`).
- **Monthly Calendar Heatmap**: Daily spend intensity grid (`domain/calendar.ts`) with tap-to-inspect daily totals and transactions.
- **Upcoming Dues Card**: Highlights recurring bills, loans, and subscriptions due this month and next month, with quick mark-as-paid actions.

### 2. Quick Transaction Log (`/log`)
Fast mobile-first transaction entry:
- Supports **Expense**, **Income**, and **Saving / Transfer** (between two accounts).
- Custom numeric keypad (`AmountKeypad.vue`) hides while typing a note and restores on blur, Enter, or tapping the amount.
- Supports query-param prefill (`?kind=saving&to=<accountId>&amount=<centavos>`) used by Credit Card Health pay actions.
- Optional links to **Saved Items** (prefills category and usual price) and **Fare Discounts** (computes discounted fare and logs savings).

### 3. Payday Split (`PaydaySplitSheet`)
Allocate a paycheck or income amount across category budget caps and savings goals in one step (`domain/split.ts`):
- Supports reusable **Split Presets** (ships with a starter `50/30/20` preset).
- Each bucket uses a **percentage** (in basis points) or a **fixed amount**, targeting a category budget or a savings goal.

### 4. Category Caps (`/caps`)
- Define monthly spending caps per expense category.
- Displays a budget donut summary (`DonutChart`) and per-category progress bars (`BudgetBar`) showing spent vs. cap and over-budget warnings.

### 5. Recurring Dues (`DuesSheet`)
- Manage recurring **subscriptions**, **bills**, **loans**, and **transfers** on `monthly` or `custom` (N-month interval) schedules (`domain/dues.ts`).
- **Loan countdowns**: Tracks `remaining_payments` and stops prompting once a loan reaches `0` remaining payments.
- **Auto-post**: Posts due items on schedule, or allows one-tap manual posting that advances `next_due`.

### 6. Savings, Goals & Balance Adjustments (`/savings`)
- **Savings Goals**: Track target amounts, optional deadlines, linked accounts, and projected completion months based on average monthly contributions (`domain/savings.ts`).
- **Balance Adjustments (`AdjustBalanceSheet`)**: Reconcile an account's real balance when interest posts, fees/tax apply, or cash counts drift (`domain/adjustments.ts`). Previews the difference, percentage change, and implied APY for interest entries, with undo history. Adjustments update account balances and savings trends while leaving Budget, Income, and Savings Rate unchanged.
- **End-of-Month Sweeps (`SweepSheet`)**: Sweeps unspent monthly budget surplus into a savings account (recorded once per month in `sweeps`).
- **Streaks & Milestones (`domain/gamification.ts`)**: Tracks consecutive saving periods, weekly sweep bars, and peso savings milestones.

### 7. Growth & Investments (`/growth`)
- Dedicated view for accounts of type `investment`.
- Record monthly portfolio valuations (`investment_values`) via `InvestmentValueSheet` and inspect net contributions vs. market gain/loss (`domain/investments.ts`).

### 8. Credit Card Health & Rewards (`/card`)
- Tracks `credit_card` accounts with `credit_limit`, `statement_day`, `due_day`, metallic `sheen_color`, and `reward_config` (`domain/credit.ts`, `domain/rewards.ts`).
- **Metallic Card Tiles**: Horizontal tile selector with per-card OKLab gradients, metallic sheen highlights, and status dots (healthy, payment pending, or overdue).
- **Statement Cycle & Health Checks**: Evaluates payments inside the statement-to-statement window, tracks pending vs. overdue status against `dueDate`, checks limit utilization (`≤ 30%`) and spend-vs-income share (`≤ 30%`), and estimates monthly interest (`3.5%`) when carrying an overdue balance.
- **Rewards Tracking (`CardRewardsEditor`)**: Supports **Points**, **Miles**, and **Cashback** with monthly caps, per-category multipliers or overrides, and built-in Philippine card presets (`src/data/cardRewardPresets.ts`: Maya Black, MariBank Credit, BPI Rewards, BPI Amore Cashback, UnionBank Rewards, RCBC Flex/Black, Metrobank Cashback, BDO ShopMore).
- **One-Tap Pay CTA**: Opens `/log` prefilled with the remaining statement (or owed) balance targeting that card.

### 9. Statistics (`/stats`)
- Multi-month interactive charts (`LineChart`, `MonthBars`, `AccountLines`) with touch and mouse scrubbing (`ChartTooltip`):
  - Monthly expense trend
  - Net cashflow series
  - Savings and savings rate comparison (including balance adjustments)
  - Per-account balance growth over time

### 10. Accounts (`/accounts`)
- Manage accounts across 5 types: `cash`, `ewallet`, `bank`, `investment`, and `credit_card`.
- Customize starting balances, 12 **essence colors** (OKLab shade ladders), 6 metallic **sheen colors** (for credit cards), rewards rules, and balance adjustments.
- Archive unused accounts without losing transaction history.

### 11. Saved Items (`/items`)
- Save frequent purchases or income sources with a `usual_price`, `last_price`, `category_id`, and usage frequency (`use_count`, `last_used_at`).
- One-tap logging from the Saved Items list or Log Sheet (`domain/savedItems.ts`).

### 12. Philippine Fare Discount Calculator (`/discounts`)
- Built-in rules (`apps/web/src/data/discountRules.json`) for Philippine **20% Student, Senior Citizen, and PWD** fare discounts across **Jeepney** and **Bus/Train**, using standard **quarter-peso (`₱0.25`) rounding** (`domain/discounts.ts`).
- Logging a discounted fare records both the transaction and a `discount_logs` entry to track cumulative fare savings over time.

### 13. Navigation Dock, More Hub, Onboarding, Lock, Backup & Support
- **Navigation Dock & Hub (`HubButton.vue`)**: 5-slot bottom capsule dock (`Budget`, `Savings`, `+`, `Stats`, `Menu`). Tap `+` to log an entry, hold `+` for 350ms to trigger your chosen shortcut (Fare Discount by default, configurable in Onboarding and More), or tap `Menu` to open the 12-tile MaPera Hub.
- **More (`/more`)**: Reach secondary tools, switch Light / Dark / System theme, customize the `+` button style (Gold or Navy) and hold shortcut, open the hosted Privacy Policy, and manage Lock and Backup.
- **Onboarding (`/onboarding`) & Guided Tour**: 5-step first-run setup: welcome, wallets and optional credit cards (`OnboardingCardSheet` with PH reward presets and metallic sheen), monthly budget caps, interactive mini-dock practice (`HubTutorialCard` with Gold/Navy `+` style and 350ms hold shortcut picker), and finish summary, plus a 7-stop interactive spotlight tour (`GuidedTourOverlay`). Fresh-install detection checks accounts, transactions, budgets, and balance adjustments (`domain/onboarding.ts`).
- **App Lock (`/lock`)**: 4-digit PIN and biometric unlock configuration.
- **Backup & Export (`/backup`)**: Encrypted or plain JSON full-ledger backup/restore, plus CSV transaction export.
- **Support (`/support`)**: Optional creator support details with QR codes.
