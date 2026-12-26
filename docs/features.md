# Features Guide

MaPera is designed around everyday Philippine personal finance workflows in Philippine Pesos (`₱`). Every feature works completely offline.

## Core Screens & Workflows

### 1. Budget Home (`/`)
The primary workspace for day-to-day money tracking:
- **Month Switcher & Banner** — Navigate across months and inspect net cashflow, total income, and spending versus monthly budget caps.
- **7-Day Spend Graph** — Interactive SVG spend chart with pointer/touch scrubbing (`useChartScrub`).
- **Monthly Calendar Heatmap** — Daily spend intensity grid (`domain/calendar.ts`) with tap-to-inspect daily totals and transactions.
- **Upcoming Dues Card** — Highlights recurring bills, loans, and subscriptions due this month and next month, with quick mark-as-paid actions.

### 2. Quick Transaction Log (`/log`)
Fast mobile-first transaction entry:
- Supports **Expense**, **Income**, and **Transfer** (between two accounts).
- Custom numeric keypad for rapid entry; automatically hides when typing a note and restores on blur, Enter, or tapping the amount.
- Optional links to **Saved Items** (pre-fills category and usual price) and **Fare Discounts** (auto-computes discounted fare and logs savings).

### 3. Payday Split (`PaydaySplitSheet`)
Allocate a paycheck or income amount across category budget caps and savings goals in one step (`domain/split.ts`):
- Supports reusable **Split Presets** (ships with a starter `50/30/20` preset).
- Each bucket can be configured as a **percentage** (in basis points) or a **fixed amount**, targeting either a category budget or a savings goal.

### 4. Category Caps (`/caps`)
- Define monthly spending caps per expense category.
- Displays a budget donut summary (`DonutChart`) and per-category progress bars (`BudgetBar`) showing spent vs. cap and over-budget warnings.

### 5. Recurring Dues (`DuesSheet`)
- Manage recurring **subscriptions**, **bills**, **loans**, and **transfers** on `monthly` or `custom` (N-month interval) schedules (`domain/dues.ts`).
- **Loan countdowns**: Tracks `remaining_payments` and automatically stops prompting once a loan reaches `0` remaining payments.
- **Auto-post**: Optionally auto-posts due items when due, or allows manual one-tap posting that advances `next_due`.

### 6. Savings, Goals & Gamification (`/savings`)
- **Savings Goals**: Track target amounts, optional deadlines, linked accounts, and projected completion months based on average monthly contributions (`domain/savings.ts`).
- **End-of-Month Sweeps (`SweepSheet`)**: Offers to sweep unspent monthly budget surplus into a savings account (recorded once per month in `sweeps`).
- **Streaks & Milestones (`domain/gamification.ts`)**: Tracks consecutive saving periods, weekly sweep bars, and peso savings milestones.

### 7. Growth & Investments (`/growth`)
- Dedicated view for accounts of type `investment`.
- Record monthly portfolio valuations (`investment_values`) via `InvestmentValueSheet` and inspect net contributions vs. market gain/loss (`domain/investments.ts`).

### 8. Credit Card Health (`/card`)
- Tracks accounts of type `credit_card` with `credit_limit`, `statement_day`, `due_day`, and `points_rate` (`domain/credit.ts`).
- Visualizes current utilization, available credit, and upcoming statement/due dates (`CreditCardHealth`).

### 9. Statistics (`/stats`)
- Multi-month interactive charts (`LineChart`, `MonthBars`, `AccountLines`) with touch/mouse scrubbing (`ChartTooltip`):
  - Monthly expense trend
  - Net cashflow series
  - Savings & savings rate comparison
  - Per-account balance growth over time

### 10. Accounts (`/accounts`)
- Manage multiple accounts across 5 types: `cash`, `ewallet`, `bank`, `investment`, and `credit_card`.
- Customize starting balances, per-account **essence colors** (OKLab shade ladders), and archive unused accounts without losing transaction history.

### 11. Saved Items (`/items`)
- Save frequently purchased items or recurring income sources with a `usual_price`, `last_price`, `category_id`, and usage frequency (`use_count`, `last_used_at`).
- One-tap logging from the Saved Items list or Log Sheet (`domain/savedItems.ts`).

### 12. Philippine Fare Discount Calculator (`/discounts`)
- Built-in rules (`apps/web/src/data/discountRules.json`) for Philippine **20% Student, Senior Citizen, and PWD** fare discounts across **Jeepney** and **Bus/Train**, using standard **quarter-peso (`₱0.25`) rounding** (`domain/discounts.ts`).
- Logging a discounted fare records both the actual transaction and a `discount_logs` entry so you can track cumulative fare savings over time.

### 13. More Hub, Onboarding, Lock, Backup & Support
- **More (`/more`)**: Central hub to reach secondary tools, switch Light / Dark / System theme, open the hosted Privacy Policy, and manage Lock & Backup.
- **Onboarding (`/onboarding`) & Guided Tour**: First-run setup and optional interactive spotlight tour (`GuidedTourOverlay`).
- **App Lock (`/lock`)**: 4-digit PIN and biometric unlock configuration.
- **Backup & Export (`/backup`)**: Encrypted or plain JSON full-ledger backup/restore, plus CSV transaction export.
- **Support (`/support`)**: Optional creator support details.
