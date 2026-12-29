package com.qalart;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.qalart.plugins.QalartQrScannerPlugin;
import com.qalart.plugins.alerts.AlertChannels;
import com.qalart.plugins.alerts.QalartAlertsPlugin;
import com.qalart.plugins.printer.QalartPrinterPlugin;
import com.qalart.plugins.tvboard.QalartTvBoardPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(QalartQrScannerPlugin.class);
        registerPlugin(QalartAlertsPlugin.class);
        registerPlugin(QalartPrinterPlugin.class);
        registerPlugin(QalartTvBoardPlugin.class);
        super.onCreate(savedInstanceState);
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

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        QalartQrScannerPlugin.handleIncomingIntent(intent);
    }
}
