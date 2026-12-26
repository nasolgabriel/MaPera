# MaPera

An offline-first personal finance app built for Philippine Peso (`₱`) budgeting, expense tracking, salary allocation, savings goals, credit card monitoring, and investment tracking — running on **Android** (via Capacitor) and **Web**.

All financial records stay on your device in a local SQLite database, with optional PIN + biometric app lock, on-device SQLite encryption, and passphrase-encrypted JSON backups.

## Key Features

- **Budget & Daily Spend** — Monthly overview with remaining budget, 7-day spend graph, interactive calendar heatmap, and quick transaction logging.
- **Payday Split** — Allocate salary or income across category caps and savings goals using percentage or fixed-amount presets (includes a starter `50/30/20` preset).
- **Category Caps** — Set monthly spending limits per category with donut breakdown and progress bars.
- **Recurring Dues** — Track subscriptions, bills, loans (with remaining payment countdowns), and recurring transfers with optional auto-posting.
- **Savings & Gamification** — Savings goals with projected completion dates, end-of-month surplus sweeps, weekly saving streaks, and milestones.
- **Growth & Investments** — Track investment account values over time alongside net worth trends.
- **Credit Card Health** — Monitor credit limit utilization, statement/due cycle dates, and points rate per card.
- **Saved Items** — Save frequent purchases or income templates for one-tap logging with usual/last price tracking.
- **Fare Discount Calculator** — Built-in Philippine 20% Student / Senior / PWD fare discount rules (jeepney, bus, train) with quarter-peso rounding and lifetime savings log.
- **Statistics** — Multi-month expense, net cashflow, savings rate, and account growth charts with interactive touch/pointer scrubbing.
- **Privacy & Security** — 4-digit PIN lock (PBKDF2-SHA256), Android biometric unlock backed by Android Keystore, encrypted SQLite storage on Android, and AES-256-GCM encrypted backup/restore + CSV export.
- **Light & Dark Themes** — System-aware theme with custom OKLab-derived per-account essence colors.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend UI | Vue 3 (`<script setup>`), TypeScript 5.9, Vite 7, Vue Router 5, Pinia 3 |
| Typography | Libre Franklin (UI), Spline Sans Mono (tabular figures) |
| Local Database | SQLite via `@capacitor-community/sqlite` (Android SQLCipher / Web `jeep-sqlite` IndexedDB) |
| Mobile Runtime | Capacitor 8 (Android `minSdk 24`, `targetSdk 36`) |
| Security | WebCrypto PBKDF2-SHA256 & AES-256-GCM, `@aparajita/capacitor-biometric-auth`, Android Keystore |
| Testing | Vitest 4, Vue Test Utils, jsdom, `sql.js` (in-memory SQLite) |
| Backend *(scaffold)* | FastAPI, SQLAlchemy 2, Alembic (not required for the offline-first app) |
| Hosted Policy | Static HTML page in `docs/` deployed via Vercel |

## Repository Structure

```text
MaPera/
├── apps/
│   └── web/                 # Vue 3 + TypeScript + Capacitor Android app
│       ├── android/         # Native Android project (com.mapera.app)
│       └── src/             # Screens, components, domain math, db, stores, lock, backup, theme
├── backend/                 # Early FastAPI backend scaffold (optional / unused by offline app)
├── docs/                    # Project documentation + hosted Privacy Policy (index.html)
├── package.json             # Root workspace manifest
├── pnpm-workspace.yaml      # pnpm workspace config (apps/*)
└── vercel.json              # Vercel static deployment config (serves docs/)
```

## Quick Start

### Prerequisites

- **Node.js** (LTS) and **pnpm**
- **Android Studio / Android SDK** (only required for building/running the Android app)
- **Python 3.13+** (only required if working on `backend/`)

### Install & Run Web App

```bash
pnpm install
pnpm --filter web dev
```

### Run Tests

```bash
pnpm --filter web test
```

### Build for Production / Android

```bash
# Web production bundle
pnpm --filter web build

# Android bundle (strips web-only sql-wasm.wasm), Capacitor sync, and run on device/emulator
pnpm --filter web android
```

## Documentation

- **[Web & Mobile App Guide](apps/web/README.md)** — Scripts, routes, folder structure, and testing details.
- **[Architecture](docs/architecture.md)** — Layered design, state management, routing, and OKLab theming system.
- **[Features Guide](docs/features.md)** — Detailed walkthrough of all screens, workflows, and calculations.
- **[Data Model & Storage](docs/data-model.md)** — SQLite schema, integer centavos convention, drivers, and seeding.
- **[Security, Privacy & Backups](docs/security-and-backup.md)** — PIN derivation, biometric Keystore wrapping, SQLite encryption, and backup/export formats.
- **[Android & Deployment](docs/android-and-deployment.md)** — Capacitor native bridge, Android release signing, and Vercel Privacy Policy hosting.
- **[Backend Scaffold](backend/README.md)** — FastAPI skeleton setup and current status.
