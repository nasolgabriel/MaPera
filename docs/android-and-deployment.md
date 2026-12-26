# Android & Deployment

## Android App (`apps/web/android/`)

MaPera is packaged for Android using **Capacitor 8** (`apps/web/capacitor.config.ts`).

| Setting | Value |
| --- | --- |
| Application ID / Namespace | `com.mapera.app` |
| App Name | `MaPera` |
| Web Assets Directory | `apps/web/dist` |
| `minSdkVersion` | `24` (Android 7.0) |
| `compileSdkVersion` / `targetSdkVersion` | `36` |
| Edge-to-Edge | `adjustMarginsForEdgeToEdge: 'auto'` |
| Release Optimization | `minifyEnabled true`, `shrinkResources true` |

### Native Bridge (`MainActivity.java`)

`com.mapera.app.MainActivity` extends `BridgeActivity` and registers a `MaperaNative` JavaScript interface on the WebView with the following capabilities:

- **`shareTextFile(filename, content, mimeType)`** — Writes sanitized export files (JSON backups or CSVs) to `cache/exports/` and opens the Android share sheet via `FileProvider`.
- **`setStatusBarDark(isDark)`** — Synchronizes light/dark status bar and navigation bar icon contrast with MaPera's active theme across page loads, resume, and configuration changes.
- **`saveBiometricDbKey` / `loadBiometricDbKey` / `hasBiometricDbKey` / `clearBiometricDbKey`** — Wraps and unwraps the SQLite encryption key using an Android Keystore AES-256-GCM key (`mapera.dbkey.wrap.v1`).
- **Back Navigation Interception** — `OnBackPressedCallback` calls `window.__maperaHandleBack()` so open sheets and hierarchical routes handle back gestures cleanly before exiting the app.

### Running Locally on Android

```bash
# Build web bundle in android mode (strips sql-wasm.wasm), sync Capacitor, and run
pnpm --filter web android
```

Or open the Android project in Android Studio:

```bash
pnpm --filter web build:android
pnpm --filter web exec cap sync android
pnpm --filter web exec cap open android
```

### Release Signing

Release builds in `apps/web/android/app/build.gradle` automatically load `apps/web/android/keystore.properties` if present (this file is gitignored and must never be committed):

```properties
storeFile=path/to/your-release.jks
storePassword=your-store-password
keyAlias=your-key-alias
keyPassword=your-key-password
```

Then build a signed release APK or AAB from `apps/web/android/`:

```bash
./gradlew assembleRelease
# or for Google Play:
./gradlew bundleRelease
```

## Privacy Policy Deployment (Vercel)

The static Privacy Policy page lives in `docs/index.html` (with `docs/favicon.svg`) and is deployed via Vercel using the root `vercel.json`:

```json
{
  "framework": null,
  "installCommand": "",
  "buildCommand": "",
  "outputDirectory": "docs",
  "cleanUrls": true
}
```

- No build step is required; Vercel serves `docs/` directly as static assets.
- Keep `docs/index.html` and `docs/favicon.svg` intact whenever updating markdown documentation inside `docs/`.
