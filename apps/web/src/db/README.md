# db/

SQLite schema (`SCHEMA_VERSION = 4`), versioned migrations (`migrations.ts`), platform drivers, seeds, and repositories (CRUD only, no business logic).

- **Drivers**: `@capacitor-community/sqlite` (native encrypted SQLite on Android, `jeep-sqlite` IndexedDB on web) and `sql.js` (in-memory SQLite for Vitest).
- **Migrations**: Forward-only migrations tracked in `schema_migrations` (v2 indexes and cap deduplication, v3 card sheen and rewards columns, v4 `balance_adjustments` table).
- **Money**: All amounts are stored as integer centavos (`₱1.00 = 100`).

See [Data Model & Storage](../../../../docs/data-model.md) for the full schema and driver details.
