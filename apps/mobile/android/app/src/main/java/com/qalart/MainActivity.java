package com.qalart;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import com.qalart.plugins.QalartQrScannerPlugin;
import com.qalart.plugins.alerts.AlertChannels;
import com.qalart.plugins.alerts.QalartAlertsPlugin;
import com.qalart.plugins.printer.QalartPrinterPlugin;
import com.qalart.plugins.tvboard.QalartTvBoardPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int SPLASH_BG_COLOR = Color.parseColor("#1A120C");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        this.config = buildDemoCapConfigIfEnabled();
        registerPlugin(QalartQrScannerPlugin.class);
        registerPlugin(QalartAlertsPlugin.class);
        registerPlugin(QalartPrinterPlugin.class);
        registerPlugin(QalartTvBoardPlugin.class);
        super.onCreate(savedInstanceState);

        // Prevent a white flash before the WebView paints its first frame.
        getWindow().getDecorView().setBackgroundColor(SPLASH_BG_COLOR);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(SPLASH_BG_COLOR);
        }

        AlertChannels.INSTANCE.ensureChannels(this);
        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        QalartQrScannerPlugin.handleIncomingIntent(getIntent());

        final OnBackPressedCallback backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                    "(function(){try{return !!(window.__QALART_HANDLE_BACK__ && window.__QALART_HANDLE_BACK__());}catch(e){return false;}})()",
                    value -> {
                        if ("true".equals(value)) {
                            return;
                        }
                        runOnUiThread(() -> {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        });
                    }
                );
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private CapConfig buildDemoCapConfigIfEnabled() {
        int flagId = getResources().getIdentifier("qalart_demo_enabled", "bool", getPackageName());
        if (flagId == 0 || !getResources().getBoolean(flagId)) {
            return null;
        }
        String startPath = "/demo/";
        int pathId = getResources().getIdentifier("qalart_demo_start_path", "string", getPackageName());
        if (pathId != 0) {
            String candidate = getResources().getString(pathId).trim();
            if (!candidate.isEmpty()) {
                startPath = candidate.startsWith("/") ? candidate : "/" + candidate;
            }
        }
        try {
            JSONObject base = readAssetJson("capacitor.config.json");
            JSONObject androidObj = base.optJSONObject("android");
            if (androidObj == null) {
                androidObj = new JSONObject();
                base.put("android", androidObj);
            }
            androidObj.put("webContentsDebuggingEnabled", true);
            androidObj.put("backgroundColor", "#1A120C");

            JSONObject serverObj = base.optJSONObject("server");
            if (serverObj == null) {
                serverObj = new JSONObject();
                base.put("server", serverObj);
            }
            if (!"/".equals(startPath)) {
                serverObj.put("appStartPath", startPath);
            } else {
                serverObj.remove("appStartPath");
            }
            return new CapConfig(getAssets(), base);
        } catch (Exception e) {
            return null;
        }
    }

    private JSONObject readAssetJson(String assetPath) throws Exception {
        try (InputStream is = getAssets().open(assetPath);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        QalartQrScannerPlugin.handleIncomingIntent(intent);
    }
}
