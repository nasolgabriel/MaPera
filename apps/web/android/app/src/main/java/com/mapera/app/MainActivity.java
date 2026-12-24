package com.mapera.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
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

public class MainActivity extends BridgeActivity {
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
    }
}
