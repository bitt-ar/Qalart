package com.qalart.plugins.alerts

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.qalart.MainActivity
import com.qalart.R
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Pure JVM-testable session epoch & reconnect coordinator for [TicketLiveTrackingService].
 * Same-ticket updates refresh metadata/notification in place without incrementing [loopEpoch]
 * or tearing down the active SSE stream.
 */
class TrackingSessionCoordinator {
    data class StartDecision(val shouldRestartLoop: Boolean, val epoch: Int)

    private val running = AtomicBoolean(false)
    private val loopEpoch = AtomicInteger(0)
    private val reconnectScheduled = AtomicBoolean(false)
    private val hasConnectedOnce = AtomicBoolean(false)

    @Volatile
    var activeTicketId: String? = null
        private set

    fun isRunning(): Boolean = running.get()

    fun currentEpoch(): Int = loopEpoch.get()

    fun shouldContinue(myEpoch: Int): Boolean =
        running.get() && loopEpoch.get() == myEpoch

    @Synchronized
    fun onStart(ticketId: String): StartDecision {
        if (running.get() && ticketId == activeTicketId) {
            return StartDecision(shouldRestartLoop = false, epoch = loopEpoch.get())
        }
        running.set(true)
        activeTicketId = ticketId
        reconnectScheduled.set(false)
        hasConnectedOnce.set(false)
        return StartDecision(shouldRestartLoop = true, epoch = loopEpoch.incrementAndGet())
    }

    @Synchronized
    fun onStop() {
        running.set(false)
        activeTicketId = null
        reconnectScheduled.set(false)
        hasConnectedOnce.set(false)
        loopEpoch.incrementAndGet()
    }

    /** Marks a stream open; returns `true` if this is a reconnect for the same ticket session. */
    fun markStreamConnected(): Boolean = hasConnectedOnce.getAndSet(true)

    fun tryScheduleReconnect(hasActiveCall: Boolean): Boolean =
        running.get() && !hasActiveCall && reconnectScheduled.compareAndSet(false, true)

    fun onLoopStarted() {
        reconnectScheduled.set(false)
    }
}

/**
 * Play-compliant `specialUse` Foreground Service running strictly while a Guest holds an active
 * waiting Ticket (ADR 0001).
 *
 * Security & power invariants:
 * - Connects strictly to [AlertHostConfig.buildTicketStreamUrl] pinned to `BuildConfig.QALART_API_BASE_URL`.
 * - Sends `Authorization: Bearer <ticketToken>` in the header ONLY (never query string).
 * - Uses OkHttp `readTimeout = 45s` matching the server's 25s `: keepalive\n\n` heartbeats.
 * - Holds ZERO idle WakeLock; acquires a `10_000L`-capped micro-WakeLock strictly at alert render time.
 * - Deduplicates against FCM via [AlertDeduplicator.shared] + `NotificationManager.activeNotifications` tag check.
 * - Stops immediately via [stopSelf] on ticket completion/cancellation/ban, queue close, or user stop action.
 */
class TicketLiveTrackingService : Service() {

    private val session = TrackingSessionCoordinator()
    private val workerExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val deduplicator = AlertDeduplicator.shared
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    @Volatile
    private var activeCall: Call? = null
    private var networkCallbackRegistered = false

    @Volatile
    private var activeTicketId: String? = null

    @Volatile
    private var activeTicketToken: String? = null

    @Volatile
    private var activeTicketCode: String = ""

    @Volatile
    private var activeAheadCount: Int = 0

    @Volatile
    private var activeAlarmMode: Boolean = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            if (session.tryScheduleReconnect(activeCall != null)) {
                startStreamLoop(session.currentEpoch())
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        AlertChannels.ensureChannels(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopAndCleanup()
                return START_NOT_STICKY
            }
            else -> {
                val ticketId = intent?.getStringExtra(EXTRA_TICKET_ID)
                val ticketToken = intent?.getStringExtra(EXTRA_TICKET_TOKEN)
                val ticketCode = intent?.getStringExtra(EXTRA_TICKET_CODE) ?: ""
                val aheadCount = intent?.getIntExtra(EXTRA_AHEAD_COUNT, 0) ?: 0
                val alarmMode = intent?.getBooleanExtra(EXTRA_ALARM_MODE, false) ?: false

                if (!AlertHostConfig.isValidTicketId(ticketId) || ticketToken.isNullOrBlank()) {
                    stopAndCleanup()
                    return START_NOT_STICKY
                }

                // Persist active session strictly in MODE_PRIVATE prefs for lock-screen ActionReceiver.
                persistTrackingState(this, ticketId!!, ticketToken, ticketCode, aheadCount, alarmMode)

                val decision = session.onStart(ticketId)
                activeTicketId = ticketId
                activeTicketToken = ticketToken
                activeTicketCode = ticketCode
                activeAheadCount = aheadCount
                activeAlarmMode = alarmMode

                val ongoing = buildOngoingNotification(ticketCode, aheadCount)
                if (!decision.shouldRestartLoop) {
                    // Same active ticket: update ongoing notification in place without tearing down SSE.
                    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                    nm?.notify(LIVE_NOTIFICATION_ID, ongoing)
                    return START_NOT_STICKY
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(
                        LIVE_NOTIFICATION_ID,
                        ongoing,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                    )
                } else {
                    startForeground(LIVE_NOTIFICATION_ID, ongoing)
                }

                registerNetworkCallback()
                activeCall?.cancel()
                activeCall = null
                startStreamLoop(decision.epoch)
                return START_NOT_STICKY
            }
        }
    }

    override fun onDestroy() {
        session.onStop()
        activeCall?.cancel()
        activeCall = null
        unregisterNetworkCallback()
        workerExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun startStreamLoop(myEpoch: Int) {
        val ticketId = activeTicketId ?: return
        val streamUrl = AlertHostConfig.buildTicketStreamUrl(ticketId)
        if (streamUrl == null) {
            stopAndCleanup()
            return
        }

        workerExecutor.execute {
            session.onLoopStarted()
            var backoffMs = 1_000L
            while (session.shouldContinue(myEpoch)) {
                val ticketToken = activeTicketToken ?: break
                try {
                    val request = Request.Builder()
                        .url(streamUrl)
                        .header("Accept", "text/event-stream")
                        .header("Authorization", "Bearer $ticketToken")
                        .build()
                    val call = client.newCall(request)
                    activeCall = call
                    call.execute().use { response ->
                        if (response.code == 401 || response.code == 403 || response.code == 404) {
                            if (session.shouldContinue(myEpoch)) {
                                stopAndCleanup()
                            }
                            return@execute
                        }
                        if (!response.isSuccessful) {
                            throw IllegalStateException("SSE HTTP ${response.code}")
                        }
                        backoffMs = 1_000L
                        if (session.markStreamConnected()) {
                            QalartAlertsPlugin.emitTicketStreamEvent(
                                JSONObject()
                                    .put("type", "queue_updated")
                                    .put("ticketId", ticketId)
                                    .put("reason", "reconnected"),
                            )
                        }
                        val body = response.body ?: return@use
                        val reader = BufferedReader(InputStreamReader(body.byteStream(), Charsets.UTF_8))
                        val dataLines = StringBuilder()

                        while (session.shouldContinue(myEpoch)) {
                            val line = reader.readLine() ?: break
                            when {
                                line.startsWith(":") -> {
                                    // Server keepalive comment — nothing to do, zero WakeLock held.
                                }
                                line.startsWith("data:") -> {
                                    if (dataLines.isNotEmpty()) dataLines.append('\n')
                                    dataLines.append(line.removePrefix("data:").trimStart())
                                }
                                line.isEmpty() && dataLines.isNotEmpty() -> {
                                    val raw = dataLines.toString()
                                    dataLines.setLength(0)
                                    handleSseEvent(raw)
                                }
                            }
                        }
                    }
                } catch (_: Exception) {
                    // Transient network break or readTimeout — reconnect with capped exponential backoff.
                } finally {
                    activeCall = null
                }

                if (!session.shouldContinue(myEpoch)) break
                try {
                    Thread.sleep(backoffMs)
                } catch (_: InterruptedException) {
                    break
                }
                backoffMs = (backoffMs * 2).coerceAtMost(30_000L)
            }
        }
    }

    private fun handleSseEvent(rawJson: String) {
        val json = try {
            JSONObject(rawJson)
        } catch (_: Exception) {
            return
        }
        // Forward every valid SSE frame to JS so WebView never opens a duplicate SSE stream.
        QalartAlertsPlugin.emitTicketStreamEvent(json)

        val type = json.optString("type", "")
        val eventTicketId = json.optString("ticketId", activeTicketId ?: "")
        val eventSeq = json.optLong("eventSeq", 0L)

        when (type) {
            "ticket_called" -> {
                if (eventTicketId == activeTicketId && eventSeq > 0L) {
                    val callerIdentity = json.optJSONObject("payload")
                        ?.optString("callerIdentity", "")
                        ?.takeIf { it.isNotBlank() }
                    renderTurnAlertWithMicroWakeLock(eventTicketId, eventSeq, callerIdentity)
                }
            }
            "ticket_completed", "ticket_cancelled", "ticket_banned", "queue_closed" -> {
                if (type == "queue_closed" || eventTicketId == activeTicketId) {
                    stopAndCleanup()
                }
            }
            "ticket_en_route" -> {
                if (eventTicketId == activeTicketId) {
                    // Silence any ringing turn notification once Guest is en route.
                    cancelTurnAlertsForTicket(this, eventTicketId)
                }
            }
        }
    }

    private fun renderTurnAlertWithMicroWakeLock(
        ticketId: String,
        eventSeq: Long,
        callerIdentity: String?,
    ) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val activeTags = try {
            nm.activeNotifications.mapNotNull { it.tag }.toSet()
        } catch (_: Exception) {
            emptySet()
        }

        if (!deduplicator.shouldDeliver(ticketId, eventSeq, activeTags)) {
            return
        }

        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "qalart:turn-alert-render")
        wakeLock?.setReferenceCounted(false)

        try {
            // Strictly capped 10s micro-WakeLock ONLY while posting the turn alert notification.
            wakeLock?.acquire(MICRO_WAKE_LOCK_TIMEOUT_MS)

            val tag = AlertDeduplicator.buildTag(ticketId, eventSeq)
            val channelId = if (activeAlarmMode) {
                AlertChannels.CHANNEL_TURN_ALARM
            } else {
                AlertChannels.CHANNEL_TURN_ALERT
            }

            val body = if (!callerIdentity.isNullOrBlank()) {
                getString(R.string.qalart_turn_body_caller, activeTicketCode, callerIdentity)
            } else {
                getString(R.string.qalart_turn_body, activeTicketCode)
            }

            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val contentPi = PendingIntent.getActivity(
                this,
                tag.hashCode(),
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val enRouteIntent = Intent(this, AlertActionReceiver::class.java).apply {
                action = AlertActionReceiver.ACTION_EN_ROUTE
                putExtra(AlertActionReceiver.EXTRA_TICKET_ID, ticketId)
                putExtra(AlertActionReceiver.EXTRA_NOTIFICATION_TAG, tag)
            }
            val enRoutePi = PendingIntent.getBroadcast(
                this,
                (tag + ":er").hashCode(),
                enRouteIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val notification = NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(getString(R.string.qalart_turn_title))
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(if (activeAlarmMode) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setSound(AlertChannels.buildTurnSoundUri(packageName))
                .setVibrate(AlertChannels.TURN_VIBRATION_PATTERN)
                .setAutoCancel(true)
                .setContentIntent(contentPi)
                .addAction(0, getString(R.string.qalart_action_en_route), enRoutePi)
                .build()

            nm.notify(tag, TURN_NOTIFICATION_ID, notification)
        } finally {
            try {
                if (wakeLock?.isHeld == true) wakeLock.release()
            } catch (_: Exception) {
                // Ignore if system already released WakeLock.
            }
        }
    }

    private fun buildOngoingNotification(ticketCode: String, aheadCount: Int): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(
            this,
            LIVE_NOTIFICATION_ID,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val stopIntent = Intent(this, AlertActionReceiver::class.java).apply {
            action = AlertActionReceiver.ACTION_STOP_TRACKING
        }
        val stopPi = PendingIntent.getBroadcast(
            this,
            LIVE_NOTIFICATION_ID + 1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(this, AlertChannels.CHANNEL_TICKET_LIVE)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(getString(R.string.qalart_live_title, ticketCode.ifBlank { "#---" }))
            .setContentText(getString(R.string.qalart_live_body, aheadCount))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentPi)
            .addAction(0, getString(R.string.qalart_action_stop_tracking), stopPi)

        // Android 16 Promoted Live Updates reflective hook (safe on compileSdk 35 & older devices).
        if (Build.VERSION.SDK_INT >= 36) {
            try {
                val method = builder.javaClass.getMethod("setRequestPromotedOngoing", Boolean::class.javaPrimitiveType)
                method.invoke(builder, true)
            } catch (_: Exception) {
                // Fallback gracefully if platform method signature differs.
            }
        }

        return builder.build()
    }

    private fun registerNetworkCallback() {
        if (networkCallbackRegistered) return
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        try {
            cm.registerDefaultNetworkCallback(networkCallback)
            networkCallbackRegistered = true
        } catch (_: Exception) {
            // Ignore on restricted environments.
        }
    }

    private fun unregisterNetworkCallback() {
        if (!networkCallbackRegistered) return
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
        try {
            cm.unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
            // Ignore if already unregistered.
        } finally {
            networkCallbackRegistered = false
        }
    }

    private fun stopAndCleanup() {
        session.onStop()
        activeCall?.cancel()
        activeCall = null
        clearTrackingState(this)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        const val ACTION_START = "com.qalart.action.START_TICKET_TRACKING"
        const val ACTION_STOP = "com.qalart.action.STOP_TICKET_TRACKING"

        const val EXTRA_TICKET_ID = "extra_ticket_id"
        const val EXTRA_TICKET_TOKEN = "extra_ticket_token"
        const val EXTRA_TICKET_CODE = "extra_ticket_code"
        const val EXTRA_AHEAD_COUNT = "extra_ahead_count"
        const val EXTRA_ALARM_MODE = "extra_alarm_mode"

        const val LIVE_NOTIFICATION_ID = 4001
        const val TURN_NOTIFICATION_ID = 4002
        const val MICRO_WAKE_LOCK_TIMEOUT_MS = 10_000L

        const val PREFS_NAME = "qalart_alerts_state"
        const val KEY_TICKET_ID = "ticket_id"
        const val KEY_TICKET_TOKEN = "ticket_token"
        const val KEY_TICKET_CODE = "ticket_code"
        const val KEY_AHEAD_COUNT = "ahead_count"
        const val KEY_ALARM_MODE = "alarm_mode"
        const val KEY_FCM_TOKEN = "fcm_token"

        fun persistFcmToken(context: Context, token: String) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_FCM_TOKEN, token)
                .apply()
        }

        fun loadStoredFcmToken(context: Context): String? =
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_FCM_TOKEN, null)

        fun persistTrackingState(
            context: Context,
            ticketId: String,
            ticketToken: String,
            ticketCode: String,
            aheadCount: Int,
            alarmMode: Boolean,
        ) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_TICKET_ID, ticketId)
                .putString(KEY_TICKET_TOKEN, ticketToken)
                .putString(KEY_TICKET_CODE, ticketCode)
                .putInt(KEY_AHEAD_COUNT, aheadCount)
                .putBoolean(KEY_ALARM_MODE, alarmMode)
                .apply()
        }

        fun loadStoredTicketToken(context: Context, expectedTicketId: String): String? {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val storedId = prefs.getString(KEY_TICKET_ID, null)
            if (storedId != expectedTicketId) return null
            return prefs.getString(KEY_TICKET_TOKEN, null)
        }

        fun clearTrackingState(context: Context) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .remove(KEY_TICKET_ID)
                .remove(KEY_TICKET_TOKEN)
                .remove(KEY_TICKET_CODE)
                .remove(KEY_AHEAD_COUNT)
                .remove(KEY_ALARM_MODE)
                .apply()
        }

        fun cancelTurnAlertsForTicket(context: Context, ticketId: String) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return
            try {
                val prefix = "qalart_${ticketId}_"
                for (active in nm.activeNotifications) {
                    val tag = active.tag ?: continue
                    if (tag.startsWith(prefix)) {
                        nm.cancel(tag, active.id)
                    }
                }
            } catch (_: Exception) {
                // Ignore if notification list unavailable.
            }
        }
    }
}
