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
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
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

    private var liveLoopEpoch = 0

    /**
     * One stream loop per session. The server keeps a single stream per ticket, so two loops would
     * throw each other out every second for as long as the ticket lives.
     */
    @Synchronized
    fun claimLoop(epoch: Int): Boolean {
        if (liveLoopEpoch == epoch) return false
        liveLoopEpoch = epoch
        return true
    }

    @Synchronized
    fun releaseLoop(epoch: Int) {
        if (liveLoopEpoch == epoch) liveLoopEpoch = 0
    }
}

data class TrackedTicketSpec(
    val ticketId: String,
    val ticketToken: String,
    val ticketCode: String,
    val queueName: String,
    val aheadCount: Int,
    val status: String,
    val alarmMode: Boolean,
)

/**
 * Play-compliant `specialUse` Foreground Service running strictly while a Guest holds 1..10 active
 * waiting/called/en_route Tickets (ADR 0001).
 *
 * Security & power invariants:
 * - Connects strictly to [AlertHostConfig.buildTicketStreamUrl] pinned to `BuildConfig.QALART_API_BASE_URL`.
 * - Sends `Authorization: Bearer <ticketToken>` in the header ONLY (never query string).
 * - Uses OkHttp `readTimeout = 45s` matching the server's 25s `: keepalive\n\n` heartbeats.
 * - Holds ZERO idle WakeLock; acquires a `10_000L`-capped micro-WakeLock strictly at alert render time.
 * - Deduplicates against FCM via [AlertDeduplicator.shared] + `NotificationManager.activeNotifications` tag check.
 * - Hybrid Android 14-16 notification model:
 *   - 1 active queue: single non-grouped FGS notification eligible for Android 16 Promoted Live Updates.
 *   - 2..10 active queues: FGS Group Summary (`InboxStyle`) + 1 silent ongoing child sub-notification per queue.
 * - Turn arrival alerts (`ticket_called`) are posted strictly outside the silent live group with
 *   maximum priority, custom sound/vibration, "I'm on my way" action, and opt-in full-screen alarm Activity.
 * - Stops immediately via [stopSelf] once all active tickets finish, cancel, or are stopped by the user.
 */
class TicketLiveTrackingService : Service() {

    private class ManagedTicketSession(
        @Volatile var spec: TrackedTicketSpec,
        val coordinator: TrackingSessionCoordinator = TrackingSessionCoordinator(),
        @Volatile var activeCall: Call? = null,
        /** Cuts a waiting loop's pause short when the network comes back. */
        val wake: Semaphore = Semaphore(0),
    )

    private val sessions = ConcurrentHashMap<String, ManagedTicketSession>()
    private val workerExecutor: ExecutorService = Executors.newCachedThreadPool()
    private val deduplicator = AlertDeduplicator.shared
    private val foregroundStarted = AtomicBoolean(false)
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private var networkCallbackRegistered = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            for (entry in sessions.values) {
                if (entry.activeCall == null) entry.wake.release()
                if (entry.coordinator.tryScheduleReconnect(entry.activeCall != null)) {
                    startStreamLoop(entry, entry.coordinator.currentEpoch())
                }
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

            ACTION_STOP_TICKET -> {
                val ticketId = intent.getStringExtra(EXTRA_TICKET_ID)
                if (!ticketId.isNullOrBlank()) {
                    removeTicketSession(ticketId)
                }
                if (sessions.isEmpty()) {
                    stopAndCleanup()
                } else {
                    persistAllSessions()
                    refreshNotifications()
                }
                return START_NOT_STICKY
            }

            ACTION_SYNC_TICKETS -> {
                val rawJson = intent.getStringExtra(EXTRA_TICKETS_JSON)
                val parsed = parseTrackedTicketSpecs(rawJson)
                if (parsed.isEmpty()) {
                    stopAndCleanup()
                    return START_NOT_STICKY
                }
                syncTicketSessions(parsed)
                return START_NOT_STICKY
            }

            else -> {
                val ticketId = intent?.getStringExtra(EXTRA_TICKET_ID)
                val ticketToken = intent?.getStringExtra(EXTRA_TICKET_TOKEN)
                val ticketCode = intent?.getStringExtra(EXTRA_TICKET_CODE) ?: ""
                val queueName = intent?.getStringExtra(EXTRA_QUEUE_NAME) ?: ""
                val aheadCount = intent?.getIntExtra(EXTRA_AHEAD_COUNT, 0) ?: 0
                val status = intent?.getStringExtra(EXTRA_TICKET_STATUS) ?: "waiting"
                val alarmMode = intent?.getBooleanExtra(EXTRA_ALARM_MODE, false) ?: false

                if (!AlertHostConfig.isValidTicketId(ticketId) || ticketToken.isNullOrBlank()) {
                    if (sessions.isEmpty()) {
                        stopAndCleanup()
                    }
                    return START_NOT_STICKY
                }

                val spec = TrackedTicketSpec(
                    ticketId = ticketId!!,
                    ticketToken = ticketToken,
                    ticketCode = ticketCode,
                    queueName = queueName,
                    aheadCount = aheadCount.coerceAtLeast(0),
                    status = status,
                    alarmMode = alarmMode,
                )

                val existingList = sessions.values.map { it.spec }.filter { it.ticketId != spec.ticketId }
                val merged = (listOf(spec) + existingList).take(MAX_TRACKED_TICKETS)
                syncTicketSessions(merged)
                return START_NOT_STICKY
            }
        }
    }

    override fun onDestroy() {
        for (entry in sessions.values) {
            entry.coordinator.onStop()
            entry.activeCall?.cancel()
            entry.activeCall = null
        }
        sessions.clear()
        cancelAllLiveChildNotifications(this)
        unregisterNetworkCallback()
        workerExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun syncTicketSessions(nextSpecs: List<TrackedTicketSpec>) {
        val baseUrl = AlertHostConfig.resolvePinnedBaseUrl()
        if (baseUrl == null) {
            stopAndCleanup()
            return
        }

        val bounded = nextSpecs.take(MAX_TRACKED_TICKETS)
        val nextIds = bounded.map { it.ticketId }.toSet()

        // Tear down streams & cancel child notifications for tickets no longer active.
        for (existingId in sessions.keys.toList()) {
            if (existingId !in nextIds) {
                removeTicketSession(existingId)
            }
        }

        // Start or update each active ticket session in place without interrupting live SSE streams.
        val toStart = mutableListOf<Pair<ManagedTicketSession, Int>>()
        for (spec in bounded) {
            val existing = sessions[spec.ticketId]
            if (existing != null) {
                existing.spec = spec
                val decision = existing.coordinator.onStart(spec.ticketId)
                if (decision.shouldRestartLoop) {
                    existing.activeCall?.cancel()
                    existing.activeCall = null
                    toStart.add(existing to decision.epoch)
                }
            } else {
                val created = ManagedTicketSession(spec)
                val decision = created.coordinator.onStart(spec.ticketId)
                sessions[spec.ticketId] = created
                if (decision.shouldRestartLoop) {
                    toStart.add(created to decision.epoch)
                }
            }
        }

        persistAllSessions()
        ensureForegroundAndRefreshNotifications()
        registerNetworkCallback()

        for ((entry, epoch) in toStart) {
            startStreamLoop(entry, epoch)
        }
    }

    private fun removeTicketSession(ticketId: String) {
        val removed = sessions.remove(ticketId)
        if (removed != null) {
            removed.coordinator.onStop()
            removed.activeCall?.cancel()
            removed.activeCall = null
        }
        cancelLiveChildNotification(this, ticketId)
        // A guest who was served, removed or left must not keep a "your turn" on the phone.
        cancelTurnAlertsForTicket(this, ticketId)
    }

    private fun persistAllSessions() {
        val list = sessions.values.map { it.spec }
        persistTrackedTickets(this, list)
    }

    private fun ensureForegroundAndRefreshNotifications() {
        val list = sortedSpecs()
        if (list.isEmpty()) {
            stopAndCleanup()
            return
        }

        val summaryNotification = buildPrimaryNotification(list)
        if (foregroundStarted.compareAndSet(false, true)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    LIVE_NOTIFICATION_ID,
                    summaryNotification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                )
            } else {
                startForeground(LIVE_NOTIFICATION_ID, summaryNotification)
            }
        } else {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.notify(LIVE_NOTIFICATION_ID, summaryNotification)
        }

        refreshChildNotifications(list)
    }

    private fun refreshNotifications() {
        val list = sortedSpecs()
        if (list.isEmpty()) {
            stopAndCleanup()
            return
        }
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        nm.notify(LIVE_NOTIFICATION_ID, buildPrimaryNotification(list))
        refreshChildNotifications(list)
    }

    private fun sortedSpecs(): List<TrackedTicketSpec> =
        sessions.values
            .map { it.spec }
            .sortedWith(
                compareBy<TrackedTicketSpec>(
                    { if (it.status == "called") 0 else if (it.status == "en_route") 1 else 2 },
                    { it.aheadCount },
                    { it.ticketId },
                ),
            )

    private fun startStreamLoop(entry: ManagedTicketSession, myEpoch: Int) {
        val ticketId = entry.spec.ticketId
        val streamUrl = AlertHostConfig.buildTicketStreamUrl(ticketId)
        if (streamUrl == null) {
            removeTicketSession(ticketId)
            if (sessions.isEmpty()) stopAndCleanup()
            return
        }

        workerExecutor.execute {
            entry.coordinator.onLoopStarted()
            if (!entry.coordinator.claimLoop(myEpoch)) return@execute
            try {
                runStreamLoop(entry, myEpoch, ticketId, streamUrl)
            } finally {
                entry.coordinator.releaseLoop(myEpoch)
            }
        }
    }

    private fun runStreamLoop(
        entry: ManagedTicketSession,
        myEpoch: Int,
        ticketId: String,
        streamUrl: String,
    ) {
        var backoffMs = 1_000L
        while (entry.coordinator.shouldContinue(myEpoch)) {
            val ticketToken = entry.spec.ticketToken
            if (ticketToken.isBlank()) break
            try {
                val request = Request.Builder()
                    .url(streamUrl)
                    .header("Accept", "text/event-stream")
                    .header("Authorization", "Bearer $ticketToken")
                    .build()
                val call = client.newCall(request)
                entry.activeCall = call
                call.execute().use { response ->
                    if (response.code == 401 || response.code == 403 || response.code == 404) {
                        if (entry.coordinator.shouldContinue(myEpoch)) {
                            removeTicketSession(ticketId)
                            persistAllSessions()
                            if (sessions.isEmpty()) {
                                stopAndCleanup()
                            } else {
                                refreshNotifications()
                            }
                        }
                        return
                    }
                    if (!response.isSuccessful) {
                        throw IllegalStateException("SSE HTTP ${response.code}")
                    }
                    backoffMs = 1_000L
                    if (entry.coordinator.markStreamConnected()) {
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

                    while (entry.coordinator.shouldContinue(myEpoch)) {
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
                                handleSseEvent(entry, raw)
                            }
                        }
                    }
                }
            } catch (_: Exception) {
                // Transient network break or readTimeout — reconnect with capped exponential backoff.
            } finally {
                entry.activeCall = null
            }

            if (!entry.coordinator.shouldContinue(myEpoch)) break
            val networkCameBack = try {
                entry.wake.tryAcquire(backoffMs, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                break
            }
            entry.wake.drainPermits()
            backoffMs = if (networkCameBack) 1_000L else (backoffMs * 2).coerceAtMost(30_000L)
        }
    }

    private fun handleSseEvent(entry: ManagedTicketSession, rawJson: String) {
        val json = try {
            JSONObject(rawJson)
        } catch (_: Exception) {
            return
        }
        // Forward every valid SSE frame to JS so WebView never opens a duplicate SSE stream.
        QalartAlertsPlugin.emitTicketStreamEvent(json)

        val type = json.optString("type", "")
        val expectedTicketId = entry.spec.ticketId
        val eventTicketId = json.optString("ticketId", expectedTicketId)
        val eventSeq = json.optLong("eventSeq", 0L)

        when (type) {
            "ticket_called" -> {
                if (eventTicketId == expectedTicketId && eventSeq > 0L) {
                    val callerIdentity = json.optJSONObject("payload")
                        ?.optString("callerIdentity", "")
                        ?.takeIf { it.isNotBlank() }
                    entry.spec = entry.spec.copy(status = "called", aheadCount = 0)
                    persistAllSessions()
                    refreshNotifications()
                    renderTurnAlertWithMicroWakeLock(entry.spec, eventSeq, callerIdentity)
                }
            }
            "ticket_completed", "ticket_cancelled", "ticket_banned", "queue_closed" -> {
                if (type == "queue_closed" || eventTicketId == expectedTicketId) {
                    removeTicketSession(expectedTicketId)
                    persistAllSessions()
                    if (sessions.isEmpty()) {
                        stopAndCleanup()
                    } else {
                        refreshNotifications()
                    }
                }
            }
            "ticket_en_route" -> {
                if (eventTicketId == expectedTicketId) {
                    entry.spec = entry.spec.copy(status = "en_route")
                    persistAllSessions()
                    refreshNotifications()
                    cancelTurnAlertsForTicket(this, eventTicketId)
                }
            }
        }
    }

    private fun renderTurnAlertWithMicroWakeLock(
        spec: TrackedTicketSpec,
        eventSeq: Long,
        callerIdentity: String?,
    ) {
        val ticketId = spec.ticketId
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
            val channelId = if (spec.alarmMode) {
                AlertChannels.resolveTurnAlarmChannelId(this)
            } else {
                AlertChannels.resolveTurnAlertChannelId(this)
            }

            val body = if (!callerIdentity.isNullOrBlank()) {
                getString(R.string.qalart_turn_body_caller, spec.ticketCode, callerIdentity)
            } else {
                getString(R.string.qalart_turn_body, spec.ticketCode)
            }

            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_TICKET_ID, ticketId)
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

            // Turn arrival alerts stay strictly OUTSIDE GROUP_KEY_LIVE so silent live-tracking
            // group settings can never mute sound, vibration, or heads-up presentation.
            val builder = NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.drawable.ic_stat_qalart)
                .setColor(0xFF1F603B.toInt())
                .setContentTitle(getString(R.string.qalart_turn_title))
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(if (spec.alarmMode) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setSound(AlertChannels.buildSelectedSoundUri(this))
                .setVibrate(AlertChannels.TURN_VIBRATION_PATTERN)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setContentIntent(contentPi)
                .addAction(0, getString(R.string.qalart_action_en_route), enRoutePi)
            TurnNotificationArt.decorateTurn(this, builder, ticketId, spec.ticketCode, body)

            if (spec.alarmMode && OemDiagnostics.canUseFullScreenIntent(this)) {
                val fullScreenIntent = Intent(this, TurnAlertActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra(TurnAlertActivity.EXTRA_TICKET_ID, ticketId)
                    putExtra(TurnAlertActivity.EXTRA_TICKET_CODE, spec.ticketCode)
                    putExtra(TurnAlertActivity.EXTRA_CALLER_IDENTITY, callerIdentity)
                    putExtra(TurnAlertActivity.EXTRA_NOTIFICATION_TAG, tag)
                }
                val fullScreenPi = PendingIntent.getActivity(
                    this,
                    (tag + ":fs").hashCode(),
                    fullScreenIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                builder.setFullScreenIntent(fullScreenPi, true)
            }

            // Replace older eventSeq alerts for the same ticket so recalls never stack.
            cancelTurnAlertsForTicket(this, ticketId)
            nm.notify(tag, TURN_NOTIFICATION_ID, builder.build())
        } finally {
            try {
                if (wakeLock?.isHeld == true) wakeLock.release()
            } catch (_: Exception) {
                // Ignore if system already released WakeLock.
            }
        }
    }

    private fun buildPrimaryNotification(list: List<TrackedTicketSpec>): Notification {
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

        if (list.size == 1) {
            val single = list[0]
            val title = formatTicketTitle(single)
            val body = formatTicketStatusBody(single)
            val builder = NotificationCompat.Builder(this, AlertChannels.CHANNEL_TICKET_LIVE)
                .setSmallIcon(R.drawable.ic_stat_qalart)
                .setColor(0xFF1F603B.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(contentPi)
                .addAction(0, getString(R.string.qalart_action_stop_tracking), stopPi)
            TurnNotificationArt.decorate(this, builder, single.ticketId)

            // Android 16 Promoted Live Updates reflective hook (single non-grouped FGS only).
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

        // 2..10 active queues: FGS Group Summary + InboxStyle (Android 16 forbids promoted summary).
        val inbox = NotificationCompat.InboxStyle()
            .setBigContentTitle(getString(R.string.qalart_live_multi_title, list.size))
        for (spec in list.take(5)) {
            inbox.addLine("${formatTicketTitle(spec)} — ${formatTicketStatusBody(spec)}")
        }
        if (list.size > 5) {
            inbox.setSummaryText(getString(R.string.qalart_live_more_queues, list.size - 5))
        }

        return NotificationCompat.Builder(this, AlertChannels.CHANNEL_TICKET_LIVE)
            .setSmallIcon(R.drawable.ic_stat_qalart)
            .setColor(0xFF1F603B.toInt())
            .setContentTitle(getString(R.string.qalart_live_multi_title, list.size))
            .setContentText(getString(R.string.qalart_live_multi_body))
            .setStyle(inbox)
            .setGroup(GROUP_KEY_LIVE)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentPi)
            .addAction(0, getString(R.string.qalart_action_stop_all), stopPi)
            .build()
    }

    private fun refreshChildNotifications(list: List<TrackedTicketSpec>) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (list.size <= 1) {
            cancelAllLiveChildNotifications(this)
            return
        }

        val activeChildTags = mutableSetOf<String>()
        for (spec in list) {
            val tag = buildLiveChildTag(spec.ticketId)
            activeChildTags.add(tag)
            val notifId = childNotificationId(spec.ticketId)

            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_TICKET_ID, spec.ticketId)
            }
            val contentPi = PendingIntent.getActivity(
                this,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val stopOneIntent = Intent(this, AlertActionReceiver::class.java).apply {
                action = AlertActionReceiver.ACTION_STOP_TICKET
                putExtra(AlertActionReceiver.EXTRA_TICKET_ID, spec.ticketId)
            }
            val stopOnePi = PendingIntent.getBroadcast(
                this,
                notifId + 10_000,
                stopOneIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val sortPriority = if (spec.status == "called") 0 else spec.aheadCount + 1
            val child = NotificationCompat.Builder(this, AlertChannels.CHANNEL_TICKET_LIVE)
                .setSmallIcon(R.drawable.ic_stat_qalart)
                .setColor(0xFF1F603B.toInt())
                .setContentTitle(formatTicketTitle(spec))
                .setContentText(formatTicketStatusBody(spec))
                .setGroup(GROUP_KEY_LIVE)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                .setSortKey(String.format("%04d_%s", sortPriority.coerceIn(0, 9999), spec.ticketId))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(contentPi)
                .addAction(0, getString(R.string.qalart_action_stop_tracking), stopOnePi)
            TurnNotificationArt.decorate(this, child, spec.ticketId)

            nm.notify(tag, notifId, child.build())
        }

        // Remove any stale child notifications for tickets no longer in the list.
        try {
            for (active in nm.activeNotifications) {
                val tag = active.tag ?: continue
                if (tag.startsWith(LIVE_CHILD_TAG_PREFIX) && tag !in activeChildTags) {
                    nm.cancel(tag, active.id)
                }
            }
        } catch (_: Exception) {
            // Ignore on restricted environments.
        }
    }

    private fun formatTicketTitle(spec: TrackedTicketSpec): String {
        val code = spec.ticketCode.ifBlank { "#---" }
        val qName = spec.queueName.trim()
        return if (qName.isNotEmpty()) {
            getString(R.string.qalart_live_title_with_queue, code, qName)
        } else {
            getString(R.string.qalart_live_title, code)
        }
    }

    private fun formatTicketStatusBody(spec: TrackedTicketSpec): String =
        when (spec.status) {
            "called" -> getString(R.string.qalart_live_called)
            "en_route" -> getString(R.string.qalart_live_en_route)
            else -> getString(R.string.qalart_live_body, spec.aheadCount)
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
        for (entry in sessions.values) {
            entry.coordinator.onStop()
            entry.activeCall?.cancel()
            entry.activeCall = null
            cancelTurnAlertsForTicket(this, entry.spec.ticketId)
        }
        sessions.clear()
        foregroundStarted.set(false)
        cancelAllLiveChildNotifications(this)
        clearTrackingState(this)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        const val ACTION_START = "com.qalart.action.START_TICKET_TRACKING"
        const val ACTION_SYNC_TICKETS = "com.qalart.action.SYNC_TICKET_TRACKING"
        const val ACTION_STOP_TICKET = "com.qalart.action.STOP_SINGLE_TICKET"
        const val ACTION_STOP = "com.qalart.action.STOP_TICKET_TRACKING"

        const val EXTRA_TICKET_ID = "extra_ticket_id"
        const val EXTRA_TICKET_TOKEN = "extra_ticket_token"
        const val EXTRA_TICKET_CODE = "extra_ticket_code"
        const val EXTRA_QUEUE_NAME = "extra_queue_name"
        const val EXTRA_AHEAD_COUNT = "extra_ahead_count"
        const val EXTRA_TICKET_STATUS = "extra_ticket_status"
        const val EXTRA_ALARM_MODE = "extra_alarm_mode"
        const val EXTRA_TICKETS_JSON = "extra_tickets_json"

        const val MAX_TRACKED_TICKETS = 10
        const val GROUP_KEY_LIVE = "com.qalart.GROUP_LIVE_QUEUES"
        const val LIVE_CHILD_TAG_PREFIX = "qalart_live_"

        const val LIVE_NOTIFICATION_ID = 4001
        const val TURN_NOTIFICATION_ID = 4002
        const val LIVE_CHILD_NOTIFICATION_ID_BASE = 4100
        const val MICRO_WAKE_LOCK_TIMEOUT_MS = 10_000L

        const val PREFS_NAME = "qalart_alerts_state"
        const val KEY_TICKET_ID = "ticket_id"
        const val KEY_TICKET_TOKEN = "ticket_token"
        const val KEY_TICKET_CODE = "ticket_code"
        const val KEY_AHEAD_COUNT = "ahead_count"
        const val KEY_ALARM_MODE = "alarm_mode"
        const val KEY_TRACKED_TICKETS_JSON = "tracked_tickets_json"
        const val KEY_FCM_TOKEN = "fcm_token"

        fun buildLiveChildTag(ticketId: String): String = "$LIVE_CHILD_TAG_PREFIX$ticketId"

        fun childNotificationId(ticketId: String): Int =
            LIVE_CHILD_NOTIFICATION_ID_BASE + (ticketId.hashCode() and 0x3FF)

        fun parseTrackedTicketSpecs(rawJson: String?): List<TrackedTicketSpec> {
            if (rawJson.isNullOrBlank()) return emptyList()
            val out = mutableListOf<TrackedTicketSpec>()
            val seen = mutableSetOf<String>()
            try {
                val arr = JSONArray(rawJson)
                for (i in 0 until arr.length()) {
                    if (out.size >= MAX_TRACKED_TICKETS) break
                    val obj = arr.optJSONObject(i) ?: continue
                    val ticketId = obj.optString("ticketId", "").trim()
                    val ticketToken = obj.optString("ticketToken", "").trim()
                    if (!AlertHostConfig.isValidTicketId(ticketId) || ticketToken.isBlank()) continue
                    if (!seen.add(ticketId)) continue
                    out.add(
                        TrackedTicketSpec(
                            ticketId = ticketId,
                            ticketToken = ticketToken,
                            ticketCode = obj.optString("ticketCode", "").trim(),
                            queueName = obj.optString("queueName", "").trim(),
                            aheadCount = obj.optInt("aheadCount", 0).coerceAtLeast(0),
                            status = obj.optString("status", "waiting").trim().ifBlank { "waiting" },
                            alarmMode = obj.optBoolean("alarmMode", false),
                        ),
                    )
                }
            } catch (_: Exception) {
                return emptyList()
            }
            return out
        }

        fun persistFcmToken(context: Context, token: String) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_FCM_TOKEN, token)
                .apply()
        }

        fun loadStoredFcmToken(context: Context): String? =
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(KEY_FCM_TOKEN, null)

        fun persistTrackedTickets(context: Context, list: List<TrackedTicketSpec>) {
            val arr = JSONArray()
            for (spec in list.take(MAX_TRACKED_TICKETS)) {
                arr.put(
                    JSONObject()
                        .put("ticketId", spec.ticketId)
                        .put("ticketToken", spec.ticketToken)
                        .put("ticketCode", spec.ticketCode)
                        .put("queueName", spec.queueName)
                        .put("aheadCount", spec.aheadCount)
                        .put("status", spec.status)
                        .put("alarmMode", spec.alarmMode),
                )
            }
            val first = list.firstOrNull()
            val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putString(KEY_TRACKED_TICKETS_JSON, arr.toString())
            if (first != null) {
                editor
                    .putString(KEY_TICKET_ID, first.ticketId)
                    .putString(KEY_TICKET_TOKEN, first.ticketToken)
                    .putString(KEY_TICKET_CODE, first.ticketCode)
                    .putInt(KEY_AHEAD_COUNT, first.aheadCount)
                    .putBoolean(KEY_ALARM_MODE, first.alarmMode)
            } else {
                editor
                    .remove(KEY_TICKET_ID)
                    .remove(KEY_TICKET_TOKEN)
                    .remove(KEY_TICKET_CODE)
                    .remove(KEY_AHEAD_COUNT)
                    .remove(KEY_ALARM_MODE)
            }
            editor.apply()
        }

        fun persistTrackingState(
            context: Context,
            ticketId: String,
            ticketToken: String,
            ticketCode: String,
            aheadCount: Int,
            alarmMode: Boolean,
        ) {
            persistTrackedTickets(
                context,
                listOf(
                    TrackedTicketSpec(
                        ticketId = ticketId,
                        ticketToken = ticketToken,
                        ticketCode = ticketCode,
                        queueName = "",
                        aheadCount = aheadCount.coerceAtLeast(0),
                        status = "waiting",
                        alarmMode = alarmMode,
                    ),
                ),
            )
        }

        fun loadStoredTicketToken(context: Context, expectedTicketId: String): String? {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawMulti = prefs.getString(KEY_TRACKED_TICKETS_JSON, null)
            if (!rawMulti.isNullOrBlank()) {
                val match = parseTrackedTicketSpecs(rawMulti).firstOrNull { it.ticketId == expectedTicketId }
                if (match != null) return match.ticketToken
            }
            val storedId = prefs.getString(KEY_TICKET_ID, null)
            if (storedId != expectedTicketId) return null
            return prefs.getString(KEY_TICKET_TOKEN, null)
        }

        fun clearTrackingState(context: Context) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .remove(KEY_TRACKED_TICKETS_JSON)
                .remove(KEY_TICKET_ID)
                .remove(KEY_TICKET_TOKEN)
                .remove(KEY_TICKET_CODE)
                .remove(KEY_AHEAD_COUNT)
                .remove(KEY_ALARM_MODE)
                .apply()
        }

        fun cancelLiveChildNotification(context: Context, ticketId: String) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return
            try {
                nm.cancel(buildLiveChildTag(ticketId), childNotificationId(ticketId))
            } catch (_: Exception) {
                // Ignore.
            }
        }

        fun cancelAllLiveChildNotifications(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return
            try {
                for (active in nm.activeNotifications) {
                    val tag = active.tag ?: continue
                    if (tag.startsWith(LIVE_CHILD_TAG_PREFIX)) {
                        nm.cancel(tag, active.id)
                    }
                }
            } catch (_: Exception) {
                // Ignore.
            }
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
                // Ignore if system notification query is restricted.
            }
        }
    }
}
