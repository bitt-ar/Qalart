package com.qalart.plugins.tvboard

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.qalart.MainActivity
import com.qalart.R

/**
 * Play-compliant `specialUse` Foreground Service that keeps the local Wi-Fi TV Board
 * HTTP/SSE server alive in the background even when the screen turns off or the operator
 * switches to another app.
 *
 * Holds a lightweight `PARTIAL_WAKE_LOCK` + Wi-Fi lock only while broadcasting, and
 * releases both immediately when stopped by the user or from the notification action.
 */
class TvBoardForegroundService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                val fromNotification = intent.getBooleanExtra(EXTRA_FROM_NOTIFICATION, false)
                releaseLocks()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                if (fromNotification) {
                    onStoppedByUser?.invoke()
                }
                return START_NOT_STICKY
            }

            ACTION_START -> {
                val url = intent.getStringExtra(EXTRA_URL).orEmpty()
                val storeName = intent.getStringExtra(EXTRA_STORE_NAME).orEmpty().ifBlank { "Qalart" }
                val notification = buildNotification(storeName, url)
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        startForeground(
                            NOTIFICATION_ID,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                        )
                    } else {
                        startForeground(NOTIFICATION_ID, notification)
                    }
                } catch (_: Exception) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                acquireLocks()
                return START_NOT_STICKY
            }

            else -> {
                releaseLocks()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
        }
    }

    override fun onDestroy() {
        releaseLocks()
        super.onDestroy()
    }

    private fun acquireLocks() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "qalart:tvboard_bg")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (wakeLock?.isHeld == false) {
                wakeLock?.acquire(MAX_LOCK_MS)
            }
        } catch (_: Exception) {
            // Ignore OEM WakeLock restrictions.
        }

        try {
            if (wifiLock == null) {
                val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                @Suppress("DEPRECATION")
                val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                } else {
                    WifiManager.WIFI_MODE_FULL_HIGH_PERF
                }
                wifiLock = wm?.createWifiLock(mode, "qalart:tvboard_wifi")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (wifiLock?.isHeld == false) {
                wifiLock?.acquire()
            }
        } catch (_: Exception) {
            // Ignore OEM WifiLock restrictions.
        }
    }

    private fun releaseLocks() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
            // Ignore release failure.
        }
        wakeLock = null

        try {
            if (wifiLock?.isHeld == true) {
                wifiLock?.release()
            }
        } catch (_: Exception) {
            // Ignore release failure.
        }
        wifiLock = null
    }

    private fun buildNotification(storeName: String, url: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val stopIntent = Intent(this, TvBoardForegroundService::class.java).apply {
            action = ACTION_STOP
            putExtra(EXTRA_FROM_NOTIFICATION, true)
        }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val shortAddr = url.removePrefix("http://").removePrefix("https://")
        val contentText = if (shortAddr.isNotBlank()) {
            getString(R.string.qalart_tv_notif_body_url, shortAddr)
        } else {
            getString(R.string.qalart_tv_notif_body)
        }

        return NotificationCompat.Builder(this, CHANNEL_TV_BROADCAST)
            .setSmallIcon(R.drawable.ic_stat_qalart)
            .setColor(0xFF1F603B.toInt())
            .setContentTitle(getString(R.string.qalart_tv_notif_title, storeName))
            .setContentText(contentText)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openPending)
            .addAction(0, getString(R.string.qalart_tv_action_stop), stopPending)
            .build()
    }

    companion object {
        const val CHANNEL_TV_BROADCAST = "qalart_tv_board_broadcast_v1"
        private const val NOTIFICATION_ID = 4102
        private const val ACTION_START = "com.qalart.tvboard.ACTION_START"
        private const val ACTION_STOP = "com.qalart.tvboard.ACTION_STOP"
        private const val EXTRA_URL = "url"
        private const val EXTRA_STORE_NAME = "storeName"
        private const val EXTRA_FROM_NOTIFICATION = "fromNotification"
        private const val MAX_LOCK_MS = 12L * 60L * 60L * 1000L

        @Volatile
        var onStoppedByUser: (() -> Unit)? = null

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                ?: return
            if (manager.getNotificationChannel(CHANNEL_TV_BROADCAST) != null) return
            val channel = NotificationChannel(
                CHANNEL_TV_BROADCAST,
                context.getString(R.string.qalart_channel_tv_name),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = context.getString(R.string.qalart_channel_tv_desc)
                setShowBadge(false)
                enableVibration(false)
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            manager.createNotificationChannel(channel)
        }

        fun start(context: Context, url: String, storeName: String) {
            try {
                ensureChannel(context)
                val intent = Intent(context, TvBoardForegroundService::class.java).apply {
                    action = ACTION_START
                    putExtra(EXTRA_URL, url)
                    putExtra(EXTRA_STORE_NAME, storeName)
                }
                ContextCompat.startForegroundService(context, intent)
            } catch (_: Exception) {
                // Ignore if Android blocks background FGS start; HTTP server still runs in-process.
            }
        }

        fun stop(context: Context) {
            try {
                val intent = Intent(context, TvBoardForegroundService::class.java).apply {
                    action = ACTION_STOP
                    putExtra(EXTRA_FROM_NOTIFICATION, false)
                }
                context.stopService(intent)
            } catch (_: Exception) {
                // Ignore if service was not running.
            }
        }
    }
}
