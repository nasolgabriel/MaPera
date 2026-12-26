package com.mapera.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public class MainActivity extends BridgeActivity {
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String DB_KEY_ALIAS = "mapera.dbkey.wrap.v1";
    private static final String VAULT_PREFS = "mapera_secure_vault";
    private static final String VAULT_WRAPPED_DB_KEY = "wrapped_db_key_v1";
    private static final String AES_GCM_TRANSFORM = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;

    private volatile Boolean desiredStatusBarDark = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null) {
            if (getBridge().getWebView() != null) {
                getBridge().getWebView().addJavascriptInterface(new MaperaNative(), "MaperaNative");
            }
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    scheduleStatusBarReapply();
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    scheduleStatusBarReapply();
                }
            });
        }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "window.__maperaHandleBack ? window.__maperaHandleBack() : false",
                        value -> {
                            if (!"true".equals(value)) {
                                setEnabled(false);
                                getOnBackPressedDispatcher().onBackPressed();
                                setEnabled(true);
                            }
                        }
                    );
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        scheduleStatusBarReapply();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        scheduleStatusBarReapply();
    }

    private void applyStatusBarDark(boolean isDark) {
        if (getWindow() == null) {
            return;
        }
        View decorView = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    private void scheduleStatusBarReapply() {
        Boolean desired = desiredStatusBarDark;
        if (desired == null || getWindow() == null) {
            return;
        }
        final boolean targetDark = desired;
        View decorView = getWindow().getDecorView();
        decorView.post(() -> {
            if (Boolean.valueOf(targetDark).equals(desiredStatusBarDark)) {
                applyStatusBarDark(targetDark);
            }
        });
    }

    private class MaperaNative {
        @JavascriptInterface
        public void shareTextFile(String filename, String content, String mimeType) {
            String raw = filename == null ? "" : filename.trim();
            String safeName = raw.replaceAll("[^a-zA-Z0-9._-]", "_");
            if (safeName.isEmpty() || ".".equals(safeName) || "..".equals(safeName) || safeName.startsWith(".")) {
                safeName = "mapera-export.txt";
            }

            File exportDir = new File(getCacheDir(), "exports");
            if (!exportDir.exists() && !exportDir.mkdirs()) {
                throw new IllegalStateException("Could not create exports cache directory");
            }
            File[] staleFiles = exportDir.listFiles();
            if (staleFiles != null) {
                for (File stale : staleFiles) {
                    if (stale.isFile() && !safeName.equals(stale.getName())) {
                        stale.delete();
                    }
                }
            }

            File file = new File(exportDir, safeName);
            String body = content == null ? "" : content;
            try (FileOutputStream fos = new FileOutputStream(file)) {
                fos.write(body.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                throw new RuntimeException("Could not write export file", e);
            }

            String resolvedMime = (mimeType == null || mimeType.trim().isEmpty())
                ? "text/plain"
                : mimeType.trim();
            String normalizedMime = Intent.normalizeMimeType(resolvedMime);
            String shareMime = normalizedMime != null ? normalizedMime : "text/plain";

            final String shareTitle = safeName;
            final Uri uri = FileProvider.getUriForFile(
                MainActivity.this,
                getPackageName() + ".fileprovider",
                file
            );

            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType(shareMime);
                sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
                sendIntent.putExtra(Intent.EXTRA_SUBJECT, shareTitle);
                sendIntent.setClipData(ClipData.newRawUri(shareTitle, uri));
                sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(sendIntent, shareTitle);
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(chooser);
            });
        }

        @JavascriptInterface
        public void setStatusBarDark(boolean isDark) {
            desiredStatusBarDark = isDark;
            runOnUiThread(() -> {
                applyStatusBarDark(isDark);
                scheduleStatusBarReapply();
            });
        }

        @JavascriptInterface
        public boolean saveBiometricDbKey(String key) {
            if (key == null || key.isEmpty()) {
                return false;
            }
            byte[] keyBytes = null;
            try {
                SecretKey secretKey = getOrCreateWrapKey();
                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORM);
                cipher.init(Cipher.ENCRYPT_MODE, secretKey);
                byte[] iv = cipher.getIV();
                keyBytes = key.getBytes(StandardCharsets.UTF_8);
                byte[] ciphertext = cipher.doFinal(keyBytes);
                byte[] packed = new byte[1 + iv.length + ciphertext.length];
                packed[0] = (byte) iv.length;
                System.arraycopy(iv, 0, packed, 1, iv.length);
                System.arraycopy(ciphertext, 0, packed, 1 + iv.length, ciphertext.length);
                String encoded = Base64.encodeToString(packed, Base64.NO_WRAP);
                getVaultPrefs().edit().putString(VAULT_WRAPPED_DB_KEY, encoded).apply();
                return true;
            } catch (Exception e) {
                return false;
            } finally {
                if (keyBytes != null) {
                    Arrays.fill(keyBytes, (byte) 0);
                }
            }
        }

        @JavascriptInterface
        public String loadBiometricDbKey() {
            String encoded = getVaultPrefs().getString(VAULT_WRAPPED_DB_KEY, null);
            if (encoded == null || encoded.isEmpty()) {
                return null;
            }
            byte[] plain = null;
            try {
                byte[] packed = Base64.decode(encoded, Base64.NO_WRAP);
                if (packed.length < 2) {
                    return null;
                }
                int ivLength = packed[0] & 0xFF;
                if (ivLength <= 0 || packed.length <= 1 + ivLength) {
                    return null;
                }
                byte[] iv = new byte[ivLength];
                byte[] ciphertext = new byte[packed.length - 1 - ivLength];
                System.arraycopy(packed, 1, iv, 0, ivLength);
                System.arraycopy(packed, 1 + ivLength, ciphertext, 0, ciphertext.length);

                KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
                keyStore.load(null);
                SecretKey secretKey = (SecretKey) keyStore.getKey(DB_KEY_ALIAS, null);
                if (secretKey == null) {
                    return null;
                }
                Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORM);
                cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(GCM_TAG_BITS, iv));
                plain = cipher.doFinal(ciphertext);
                return new String(plain, StandardCharsets.UTF_8);
            } catch (Exception e) {
                return null;
            } finally {
                if (plain != null) {
                    Arrays.fill(plain, (byte) 0);
                }
            }
        }

        @JavascriptInterface
        public boolean hasBiometricDbKey() {
            String encoded = getVaultPrefs().getString(VAULT_WRAPPED_DB_KEY, null);
            return encoded != null && !encoded.isEmpty();
        }

        @JavascriptInterface
        public void clearBiometricDbKey() {
            getVaultPrefs().edit().remove(VAULT_WRAPPED_DB_KEY).apply();
        }
    }

    private SharedPreferences getVaultPrefs() {
        return getSharedPreferences(VAULT_PREFS, MODE_PRIVATE);
    }

    private SecretKey getOrCreateWrapKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        SecretKey existing = (SecretKey) keyStore.getKey(DB_KEY_ALIAS, null);
        if (existing != null) {
            return existing;
        }
        KeyGenerator keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            DB_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build();
        keyGenerator.init(spec);
        return keyGenerator.generateKey();
    }
}
