# Security, Privacy & Backups

MaPera is built **offline-first**: it has no cloud accounts, no analytics trackers, and no remote ledger sync. Financial records stay on the user's device unless the user explicitly exports a backup or CSV file.

The user-facing Privacy Policy is hosted from [`docs/index.html`](index.html).

## App Lock (PIN & Biometrics)

### 4-Digit PIN Derivation (`apps/web/src/lock/pinCrypto.ts`)
- Uses WebCrypto **PBKDF2-SHA256** with **210,000 iterations**, a 16-byte random salt, and 256-bit derived keys.
- Applies **domain separation** so the PIN verifier and SQLite encryption key are cryptographically independent:
  - Verifier context: `mapera-pin-verify-v1`
  - Database key context: `mapera-db-key-v1`
- Verifies PINs using a constant-time string comparison (`constantTimeEqual`).

### Brute-Force Throttling & Auto-Relock (`apps/web/src/domain/lock.ts`)
- **Free attempts**: 4 attempts before throttling kicks in.
- **Escalating cooldown ladder**: `30s -> 1m -> 5m -> 15m -> 1h` after consecutive failed attempts.
- **Background grace period**: Relocks automatically if the app has been backgrounded/hidden for at least **30 seconds** (`BACKGROUND_GRACE_MS = 30_000`).

### Android Biometric Unlock & Keystore Vault
On Android (`MainActivity.java` + `apps/web/src/lock/biometric.ts`):
- Uses `@aparajita/capacitor-biometric-auth` (`allowDeviceCredential: false`) to prompt biometric authentication.
- Because the SQLite database is encrypted with the PIN-derived `dbKey`, enabling biometric unlock wraps `dbKey` using an **Android Keystore** AES-256-GCM key (`mapera.dbkey.wrap.v1`, randomized encryption) and stores the wrapped blob in `MODE_PRIVATE` SharedPreferences (`mapera_secure_vault`).
- On biometric unlock, the native bridge (`MaperaNative.loadBiometricDbKey`) unwraps the key so the encrypted SQLite database can be opened without typing the PIN.
- Changing or disabling the PIN rekeys or clears the stored biometric key accordingly.

## On-Device SQLite Encryption (Android)

- Enabled in `capacitor.config.ts` (`CapacitorSQLite.androidIsEncryption: true`).
- When a user sets a PIN on Android, `encryptDatabase(key)` in `src/db/index.ts` closes the unencrypted connection, sets the SQLCipher secret, and encrypts the existing SQLite database in place.
- Changing the PIN invokes `rekeyDatabase(oldKey, newKey)` via `SQLiteConnection.changeEncryptionSecret`.
- On Web (`Capacitor.getPlatform() === 'web'`), SQLite encryption is not supported (`encryptionSupported() === false`); the PIN still gates the UI via `LockOverlay.vue`.

## Backup, Restore & CSV Export

### Plain JSON Backup (`domain/backup.ts`)
Exports a structured snapshot of all 11 ledger tables (`accounts`, `categories`, `transactions`, `budgets`, `goals`, `recurring`, `saved_items`, `split_presets`, `investment_values`, `discount_logs`, `sweeps`):

```json
{
  "format": "mapera-backup",
  "version": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-12-24T05:00:00.000Z",
  "tables": { ... }
}
```

Before restoring, MaPera strictly validates schema types, enums, ISO date/month formats, safe integers, and referential integrity across all tables, then replaces the ledger atomically inside a SQLite transaction.

### Encrypted JSON Backup (`backup/backupCrypto.ts`)
When the user supplies a passphrase, the JSON snapshot is encrypted using **AES-256-GCM** with a key derived via **PBKDF2-SHA256 (210,000 iterations)**, a random 16-byte salt, and a random 12-byte IV:

```json
{
  "format": "mapera-backup-encrypted",
  "version": 1,
  "kdf": "PBKDF2-SHA256",
  "iterations": 210000,
  "salt": "<32-char hex>",
  "iv": "<24-char hex>",
  "ciphertext": "<base64>"
}
```

### CSV Export & Native File Sharing (`backup/fileTransfer.ts`)
- Transactions can also be exported to CSV (`transactionsToCsv`) for spreadsheet analysis.
- **Web**: Downloads directly via a Blob URL.
- **Android**: Writes the export to the app's `cache/exports/` directory (cleaning up stale exports) and shares it via Android `FileProvider` and `Intent.ACTION_SEND` through `MaperaNative.shareTextFile`.
