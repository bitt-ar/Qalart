package com.qalart;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.WebView;
import android.widget.ImageView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.vectordrawable.graphics.drawable.AnimatedVectorDrawableCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import com.qalart.plugins.QalartQrScannerPlugin;
import com.qalart.plugins.QalartSubjectCutoutPlugin;
import com.qalart.plugins.alerts.AlertChannels;
import com.qalart.plugins.alerts.QalartAlertsPlugin;
import com.qalart.plugins.printer.QalartPrinterPlugin;
import com.qalart.plugins.tvboard.QalartTvBoardPlugin;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends BridgeActivity {
    private static final int SPLASH_BG_COLOR = Color.parseColor("#1A120C");
    /** Length of avd_splash_mark. */
    private static final long SPLASH_INTRO_MS = 1700L;
    /** Time for the page under the splash to draw its first frame. */
    private static final long SPLASH_HANDOVER_MS = 150L;
    /** The system starts the splash exit well within this once the page is loaded. */
    private static final long SPLASH_EXIT_WAIT_MS = 1000L;
    private static final long SPLASH_LOAD_CAP_MS = 2500L;
    private static final int LIGHT_PAGE_BG_COLOR = Color.parseColor("#FFF9EF");
    private static final int DARK_PAGE_BG_COLOR = Color.parseColor("#17110C");
    private static final Pattern RGB_PATTERN =
        Pattern.compile("rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([0-9.]+))?\\s*\\)");

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean surfaceColorReset = false;
    private boolean pageLoaded = false;
    private boolean splashLeaving = false;
    private boolean splashGone = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        holdSplashUntilPageIsLoaded(SplashScreen.installSplashScreen(this));
        this.config = DemoConfigProvider.buildIfEnabled(this);
        registerPlugin(QalartQrScannerPlugin.class);
        registerPlugin(QalartSubjectCutoutPlugin.class);
        registerPlugin(QalartAlertsPlugin.class);
        registerPlugin(QalartPrinterPlugin.class);
        registerPlugin(QalartTvBoardPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep ink backdrop only until the first web paint commits, avoiding white flash on boot.
        getWindow().getDecorView().setBackgroundColor(SPLASH_BG_COLOR);
        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView webView = getBridge().getWebView();
            // Layout is drawn to fixed proportions, so ignore the system font scale.
            webView.getSettings().setTextZoom(100);
            webView.setBackgroundColor(SPLASH_BG_COLOR);
            scheduleSurfaceResetAfterFirstPaint(webView);
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView view) {
                    // The page shows the finished logo instead of playing the intro a second time.
                    view.evaluateJavascript("document.documentElement.classList.add('native-splash')", value -> {
                        pageLoaded = true;
                        getWindow().getDecorView().invalidate();
                        // The splash left before the page was ready, or was never shown (activity
                        // recreated): nobody else tells the page to open.
                        if (splashGone) {
                            tellPageSplashIsGone();
                            return;
                        }
                        mainHandler.postDelayed(() -> {
                            if (!splashLeaving) {
                                tellPageSplashIsGone();
                            }
                        }, SPLASH_EXIT_WAIT_MS);
                    });
                }
            });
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

    /**
     * The splash stays until the page below shows the same logo, plays its intro to the end and
     * then goes away in one frame. BootSplash.tsx takes over from there and opens the app.
     */
    private void holdSplashUntilPageIsLoaded(SplashScreen splash) {
        final long createdAt = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(
            () -> !pageLoaded && SystemClock.uptimeMillis() - createdAt < SPLASH_LOAD_CAP_MS
        );
        splash.setOnExitAnimationListener(provider -> {
            splashLeaving = true;
            long wait;
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && provider.getIconView() instanceof ImageView) {
                AnimatedVectorDrawableCompat intro =
                    AnimatedVectorDrawableCompat.create(this, R.drawable.avd_splash_mark);
                ((ImageView) provider.getIconView()).setImageDrawable(intro);
                if (intro != null) {
                    intro.start();
                }
                wait = SPLASH_INTRO_MS;
            } else {
                wait = provider.getIconAnimationStartMillis() + SPLASH_INTRO_MS - System.currentTimeMillis();
            }
            mainHandler.postDelayed(() -> {
                provider.remove();
                splashGone = true;
                tellPageSplashIsGone();
            }, Math.max(SPLASH_HANDOVER_MS, Math.min(wait, SPLASH_INTRO_MS)));
        });
    }

    private void tellPageSplashIsGone() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "window.__QALART_SPLASH_DONE__=true;window.dispatchEvent(new Event('qalart:splash-done'))",
                null
            );
        }
    }

    private void scheduleSurfaceResetAfterFirstPaint(final WebView webView) {
        webView.postVisualStateCallback(1L, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long requestId) {
                syncSurfaceBackground(webView, true);
            }
        });
        // Re-sample shortly after hydration in case body background updates after initial frame.
        mainHandler.postDelayed(() -> syncSurfaceBackground(webView, false), 450L);
        // Hard safety net so decor/WebView can never stay stuck on splash ink.
        mainHandler.postDelayed(() -> {
            if (!surfaceColorReset && !isFinishing() && !isDestroyed()) {
                applySurfaceColor(webView, defaultPageBackgroundColor());
            }
        }, 1200L);
    }

    private void syncSurfaceBackground(final WebView webView, final boolean applyDefaultIfTransparent) {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        webView.evaluateJavascript(
            "(function(){try{return getComputedStyle(document.body||document.documentElement).backgroundColor||'';}catch(e){return '';}})()",
            raw -> {
                Integer parsed = parseCssRgb(raw);
                if (parsed != null) {
                    applySurfaceColor(webView, parsed);
                } else if (applyDefaultIfTransparent || !surfaceColorReset) {
                    applySurfaceColor(webView, defaultPageBackgroundColor());
                }
            }
        );
    }

    private void applySurfaceColor(final WebView webView, final int color) {
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            surfaceColorReset = true;
            getWindow().getDecorView().setBackgroundColor(color);
            webView.setBackgroundColor(color);
        });
    }

    private int defaultPageBackgroundColor() {
        int nightMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES ? DARK_PAGE_BG_COLOR : LIGHT_PAGE_BG_COLOR;
    }

    private static Integer parseCssRgb(String rawJsResult) {
        if (rawJsResult == null) {
            return null;
        }
        Matcher m = RGB_PATTERN.matcher(rawJsResult);
        if (!m.find()) {
            return null;
        }
        try {
            int r = Math.max(0, Math.min(255, Integer.parseInt(m.group(1))));
            int g = Math.max(0, Math.min(255, Integer.parseInt(m.group(2))));
            int b = Math.max(0, Math.min(255, Integer.parseInt(m.group(3))));
            String alphaStr = m.group(4);
            if (alphaStr != null && Float.parseFloat(alphaStr) < 0.99f) {
                return null;
            }
            return Color.rgb(r, g, b);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100);
            if (surfaceColorReset) {
                syncSurfaceBackground(getBridge().getWebView(), true);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        QalartQrScannerPlugin.handleIncomingIntent(intent);
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
