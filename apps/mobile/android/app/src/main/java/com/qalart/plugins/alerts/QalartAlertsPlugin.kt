package com.qalart.plugins.alerts

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * Native Kotlin Capacitor plugin (`QalartAlerts`) implementing ADR 0001:
 * - Immutable v2 notification channels + legacy v1 deletion
 * - Native FCM token acquisition + `fcmTokenRefreshed` event forwarding
 * - Android 13+ `POST_NOTIFICATIONS` runtime permission request
 * - `specialUse` Foreground Service lifecycle (never accepts raw URLs/hosts from JS!)
 * - Local ringing alert silence on in-app En Route acknowledgment (single-owner JS HTTP call)
 * - Silent local OEM/notification health diagnostics + settings deep links
 * - Dynamic status bar icon contrast for Dark / Light mode
 */
@CapacitorPlugin(
    name = "QalartAlerts",
    permissions = [
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications",
        ),
    ],
)
class QalartAlertsPlugin : Plugin() {

    override fun load() {
        super.load()
        activeInstance = WeakReference(this)
        AlertChannels.ensureChannels(context)
    }

    override fun handleOnDestroy() {
        if (activeInstance?.get() === this) {
            activeInstance = null
        }
        super.handleOnDestroy()
    }

    @PluginMethod
    fun initChannels(call: PluginCall) {
        AlertChannels.ensureChannels(context)
        val channels = JSArray()
        for (id in AlertChannels.V2_CHANNEL_IDS) {
            channels.put(id)
        }
        call.resolve(JSObject().put("channels", channels))
    }

    @PluginMethod
    fun getFcmToken(call: PluginCall) {
        try {
            if (FirebaseApp.getApps(context).isEmpty()) {
                call.resolve(JSObject().put("token", JSObject.NULL))
                return
            }
            FirebaseMessaging.getInstance().token
                .addOnCompleteListener { task ->
                    if (task.isSuccessful) {
                        val token = task.result
                        if (!token.isNullOrBlank()) {
                            TicketLiveTrackingService.persistFcmToken(context.applicationContext, token)
                            call.resolve(JSObject().put("token", token))
                            return@addOnCompleteListener
                        }
                    }
                    call.resolve(JSObject().put("token", JSObject.NULL))
                }
        } catch (_: Exception) {
            call.resolve(JSObject().put("token", JSObject.NULL))
        }
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
            call.resolve(JSObject().put("granted", enabled))
            return
        }
        if (getPermissionState("notifications") == PermissionState.GRANTED) {
            call.resolve(JSObject().put("granted", true))
            return
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback")
    }

    @PermissionCallback
    private fun notificationPermissionCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == PermissionState.GRANTED
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun startTicketTracking(call: PluginCall) {
        // Strictly reject any JS attempt to override host/baseUrl/url!
        if (!AlertHostConfig.isJsUrlOverrideAllowed(call.getString("url")) ||
            !AlertHostConfig.isJsUrlOverrideAllowed(call.getString("baseUrl")) ||
            !AlertHostConfig.isJsUrlOverrideAllowed(call.getString("host"))
        ) {
            call.reject("Custom tracking URLs are forbidden.")
            return
        }

        if (AlertHostConfig.resolvePinnedBaseUrl() == null) {
            call.resolve(JSObject().put("started", false).put("reason", "base_url_unconfigured"))
            return
        }

        val ticketId = call.getString("ticketId")
        val ticketToken = call.getString("ticketToken")
        val ticketCode = call.getString("ticketCode") ?: ""
        val queueName = call.getString("queueName") ?: ""
        val aheadCount = call.getInt("aheadCount", 0) ?: 0
        val status = call.getString("status") ?: "waiting"
        val alarmMode = call.getBoolean("alarmMode", false) ?: false

        if (!AlertHostConfig.isValidTicketId(ticketId) || ticketToken.isNullOrBlank()) {
            call.reject("Valid ticketId and ticketToken are required.")
            return
        }

        AlertChannels.ensureChannels(context)

        val intent = Intent(context, TicketLiveTrackingService::class.java).apply {
            action = TicketLiveTrackingService.ACTION_START
            putExtra(TicketLiveTrackingService.EXTRA_TICKET_ID, ticketId)
            putExtra(TicketLiveTrackingService.EXTRA_TICKET_TOKEN, ticketToken)
            putExtra(TicketLiveTrackingService.EXTRA_TICKET_CODE, ticketCode)
            putExtra(TicketLiveTrackingService.EXTRA_QUEUE_NAME, queueName)
            putExtra(TicketLiveTrackingService.EXTRA_AHEAD_COUNT, aheadCount)
            putExtra(TicketLiveTrackingService.EXTRA_TICKET_STATUS, status)
            putExtra(TicketLiveTrackingService.EXTRA_ALARM_MODE, alarmMode)
        }
        try {
            ContextCompat.startForegroundService(context, intent)
            call.resolve(JSObject().put("started", true))
        } catch (err: Exception) {
            call.resolve(JSObject().put("started", false).put("reason", err.message ?: "failed"))
        }
    }

    @PluginMethod
    fun syncTrackedTickets(call: PluginCall) {
        if (!AlertHostConfig.isJsUrlOverrideAllowed(call.getString("url")) ||
            !AlertHostConfig.isJsUrlOverrideAllowed(call.getString("baseUrl")) ||
            !AlertHostConfig.isJsUrlOverrideAllowed(call.getString("host"))
        ) {
            call.reject("Custom tracking URLs are forbidden.")
            return
        }

        val tickets = call.getArray("tickets")
        if (tickets == null || tickets.length() == 0) {
            val stopIntent = Intent(context, TicketLiveTrackingService::class.java).apply {
                action = TicketLiveTrackingService.ACTION_STOP
            }
            try {
                context.stopService(stopIntent)
            } catch (_: Exception) {
                // Ignore if not running.
            }
            TicketLiveTrackingService.cancelAllLiveChildNotifications(context)
            TicketLiveTrackingService.clearTrackingState(context)
            TurnLookStore.clear(context)
            call.resolve(JSObject().put("started", false).put("count", 0))
            return
        }

        if (AlertHostConfig.resolvePinnedBaseUrl() == null) {
            call.resolve(JSObject().put("started", false).put("reason", "base_url_unconfigured"))
            return
        }

        val parsed = TicketLiveTrackingService.parseTrackedTicketSpecs(tickets.toString())
        if (parsed.isEmpty()) {
            call.resolve(JSObject().put("started", false).put("count", 0))
            return
        }

        TurnLookStore.save(context, tickets)
        AlertChannels.ensureChannels(context)

        val intent = Intent(context, TicketLiveTrackingService::class.java).apply {
            action = TicketLiveTrackingService.ACTION_SYNC_TICKETS
            putExtra(TicketLiveTrackingService.EXTRA_TICKETS_JSON, tickets.toString())
        }
        try {
            ContextCompat.startForegroundService(context, intent)
            call.resolve(JSObject().put("started", true).put("count", parsed.size))
        } catch (err: Exception) {
            call.resolve(JSObject().put("started", false).put("reason", err.message ?: "failed"))
        }
    }

    @PluginMethod
    fun stopTicketTracking(call: PluginCall) {
        val intent = Intent(context, TicketLiveTrackingService::class.java).apply {
            action = TicketLiveTrackingService.ACTION_STOP
        }
        try {
            context.stopService(intent)
        } catch (_: Exception) {
            // Ignore if not running.
        }
        TicketLiveTrackingService.clearTrackingState(context)
        TurnLookStore.clear(context)
        call.resolve(JSObject().put("stopped", true))
    }

    @PluginMethod
    fun markEnRoute(call: PluginCall) {
        val ticketId = call.getString("ticketId")
        if (!AlertHostConfig.isValidTicketId(ticketId)) {
            call.reject("Valid ticketId is required.")
            return
        }
        // D1: Only silence/cancel local ringing notifications; JS owns the HTTP POST /en-route
        // for in-app taps (AlertActionReceiver owns HTTP POST strictly for lock-screen taps).
        TicketLiveTrackingService.cancelTurnAlertsForTicket(context, ticketId!!)
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun getDiagnostics(call: PluginCall) {
        val alarmMode = call.getBoolean("alarmMode", false) ?: false
        val report = OemDiagnostics.inspect(context, alarmMode)
        val issues = JSArray()
        for (item in report.issues) {
            issues.put(item)
        }
        call.resolve(
            JSObject()
                .put("hasIssue", report.hasIssue)
                .put("issues", issues)
                .put("settingsTarget", report.settingsTarget)
                .put("manufacturer", report.manufacturer)
                .put("notificationsEnabled", report.notificationsEnabled)
                .put("turnChannelBlocked", report.turnChannelBlocked)
                .put("alarmChannelBlocked", report.alarmChannelBlocked)
                .put("dndActive", report.dndActive)
                .put("canUseFullScreenIntent", OemDiagnostics.canUseFullScreenIntent(context))
                .put("turnAlertShown", OemDiagnostics.isTurnAlertShown(context)),
        )
    }

    @PluginMethod
    fun openNotificationSettings(call: PluginCall) {
        val target = call.getString("target")
        val opened = OemDiagnostics.openNotificationSettings(context, target)
        call.resolve(JSObject().put("opened", opened))
    }

    /** The WebView has no share sheet of its own, so the app opens Android's. */
    @PluginMethod
    fun shareLink(call: PluginCall) {
        val text = call.getString("text")
        val act = activity
        if (text.isNullOrBlank() || act == null) {
            call.resolve(JSObject().put("opened", false))
            return
        }
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            call.getString("title")?.let { putExtra(Intent.EXTRA_SUBJECT, it) }
        }
        val opened = try {
            act.startActivity(Intent.createChooser(send, null))
            true
        } catch (_: Exception) {
            false
        }
        call.resolve(JSObject().put("opened", opened))
    }

    @PluginMethod
    fun setStatusBarStyle(call: PluginCall) {
        val dark = call.getBoolean("dark", false) ?: false
        val navDark = call.getBoolean("navDark", dark) ?: dark
        val statusBarColor = parseHexColor(call.getString("statusBarColor"))
        val navigationBarColor = parseHexColor(call.getString("navigationBarColor"))
        val act = activity
        if (act == null) {
            call.resolve(JSObject().put("applied", false))
            return
        }
        act.runOnUiThread {
            val window = act.window
            val controller = WindowInsetsControllerCompat(window, window.decorView)
            var lightNavIcons = navDark
            // Android 15 draws edge to edge, so older versions paint the bars themselves.
            if (Build.VERSION.SDK_INT < 35) {
                statusBarColor?.let { window.statusBarColor = it }
                navigationBarColor?.let { color ->
                    // Android 8 and older are unreliable with dark nav icons; white icons need a dark bar.
                    if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.O && !navDark) {
                        lightNavIcons = true
                        window.navigationBarColor = darkenNavColor(color)
                    } else {
                        window.navigationBarColor = color
                    }
                }
            }
            // Light icons on Dark Mode background; dark icons on Light Mode Warm Cream background.
            controller.isAppearanceLightStatusBars = !dark
            controller.isAppearanceLightNavigationBars = !lightNavIcons
            call.resolve(JSObject().put("applied", true))
        }
    }

    private fun parseHexColor(raw: String?): Int? {
        if (raw == null || !Regex("^#[0-9a-fA-F]{6}$").matches(raw)) return null
        return try {
            Color.parseColor(raw)
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun darkenNavColor(color: Int): Int =
        Color.rgb(
            (Color.red(color) * 0.4).toInt(),
            (Color.green(color) * 0.4).toInt(),
            (Color.blue(color) * 0.4).toInt(),
        )

    @PluginMethod
    fun setAlertSound(call: PluginCall) {
        val rawSoundId = call.getString("soundId")
        val saved = AlertChannels.setSelectedSoundId(context, rawSoundId)
        if (saved == null) {
            call.resolve(JSObject().put("applied", false))
            return
        }
        call.resolve(JSObject().put("applied", true).put("soundId", saved))
    }

    companion object {
        const val EVENT_EN_ROUTE_FROM_NOTIFICATION = "enRouteFromNotification"
        const val EVENT_FCM_TOKEN_REFRESHED = "fcmTokenRefreshed"
        const val EVENT_TICKET_STREAM_EVENT = "ticketStreamEvent"

        @Volatile
        private var activeInstance: WeakReference<QalartAlertsPlugin>? = null

        fun emitEnRouteFromNotification(ticketId: String, ok: Boolean) {
            val plugin = activeInstance?.get() ?: return
            plugin.notifyListeners(
                EVENT_EN_ROUTE_FROM_NOTIFICATION,
                JSObject().put("ticketId", ticketId).put("ok", ok),
                false,
            )
        }

        fun emitFcmTokenRefreshed(token: String) {
            val plugin = activeInstance?.get() ?: return
            plugin.notifyListeners(
                EVENT_FCM_TOKEN_REFRESHED,
                JSObject().put("token", token),
                false,
            )
        }

        fun emitTicketStreamEvent(json: JSONObject) {
            val plugin = activeInstance?.get() ?: return
            val payload = JSObject()
            val keys = json.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val value = json.opt(key)
                if (value != null && value !== JSONObject.NULL) {
                    payload.put(key, value)
                }
            }
            plugin.notifyListeners(
                EVENT_TICKET_STREAM_EVENT,
                payload,
                false,
            )
        }
    }
}
