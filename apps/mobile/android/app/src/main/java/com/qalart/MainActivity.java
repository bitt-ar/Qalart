package com.qalart;

import android.content.Intent;
import android.os.Bundle;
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
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        QalartQrScannerPlugin.handleIncomingIntent(intent);
    }
}
