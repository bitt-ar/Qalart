package com.qalart;

import android.content.Context;
import com.getcapacitor.CapConfig;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

final class DemoConfigProvider {
    private DemoConfigProvider() {}

    static CapConfig buildIfEnabled(Context context) {
        int flagId = context.getResources().getIdentifier("qalart_demo_enabled", "bool", context.getPackageName());
        if (flagId == 0 || !context.getResources().getBoolean(flagId)) {
            return null;
        }
        String startPath = "/demo/";
        int pathId = context.getResources().getIdentifier("qalart_demo_start_path", "string", context.getPackageName());
        if (pathId != 0) {
            String candidate = context.getResources().getString(pathId).trim();
            if (!candidate.isEmpty()) {
                startPath = candidate.startsWith("/") ? candidate : "/" + candidate;
            }
        }
        try {
            JSONObject base = readAssetJson(context, "capacitor.config.json");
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
            return new CapConfig(context.getAssets(), base);
        } catch (Exception e) {
            return null;
        }
    }

    private static JSONObject readAssetJson(Context context, String assetPath) throws Exception {
        try (InputStream is = context.getAssets().open(assetPath);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
        }
    }
}
