package com.qalart;

import android.content.Intent;
import android.os.Bundle;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.qalart.plugins.QalartQrScannerPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(QalartQrScannerPlugin.class);
        super.onCreate(savedInstanceState);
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
