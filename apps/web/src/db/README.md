# db/

SQLite schema, platform drivers, seeds, and repositories (CRUD only — no business logic).

- **Drivers**: `@capacitor-community/sqlite` (native encrypted SQLite on Android, `jeep-sqlite` IndexedDB on web) and `sql.js` (in-memory SQLite for Vitest).
- **Money**: All amounts are stored as integer centavos (`₱1.00 = 100`).

See [Data Model & Storage](../../../../docs/data-model.md) for the full schema and driver details.
