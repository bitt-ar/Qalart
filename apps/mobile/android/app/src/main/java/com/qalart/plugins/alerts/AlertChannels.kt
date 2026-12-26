package com.qalart.plugins.alerts

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build

/**
 * Defines and registers Qalart v2.0's four immutable Android notification channels (ADR 0001).
 * Deletes legacy v1 channels on boot so Play Store upgraders (39 -> 40) receive clean settings.
 */
object AlertChannels {
    const val CHANNEL_TICKET_LIVE = "qalart_ticket_live_v2"
    const val CHANNEL_TURN_ALERT = "qalart_turn_alert_v2"
    const val CHANNEL_TURN_ALARM = "qalart_turn_alarm_v2"
    const val CHANNEL_OPERATOR_ALERTS = "qalart_operator_alerts_v2"

    val V2_CHANNEL_IDS: List<String> = listOf(
        CHANNEL_TICKET_LIVE,
        CHANNEL_TURN_ALERT,
        CHANNEL_TURN_ALARM,
        CHANNEL_OPERATOR_ALERTS,
    )

    val LEGACY_V1_CHANNEL_IDS: List<String> = listOf(
        "queue_alerts",
        "queue_alerts_v2",
        "qalart_default",
    )

    val TURN_VIBRATION_PATTERN: LongArray = longArrayOf(0L, 500L, 200L, 500L, 200L, 800L)
    val OPERATOR_VIBRATION_PATTERN: LongArray = longArrayOf(0L, 300L, 150L, 300L)

    const val TURN_SOUND_RESOURCE_NAME = "turn_alert"

    fun buildTurnSoundUri(packageName: String): Uri =
        Uri.parse("android.resource://$packageName/raw/$TURN_SOUND_RESOURCE_NAME")

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return

        // Delete broken legacy v1 channels so upgraders start clean on immutable v2 channels.
        for (legacyId in LEGACY_V1_CHANNEL_IDS) {
            try {
                manager.deleteNotificationChannel(legacyId)
            } catch (_: Exception) {
                // Ignore if channel never existed.
            }
        }

        val soundUri = buildTurnSoundUri(context.packageName)
        val res = context.resources

        val liveChannel = NotificationChannel(
            CHANNEL_TICKET_LIVE,
            res.getString(com.qalart.R.string.qalart_channel_live_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = res.getString(com.qalart.R.string.qalart_channel_live_desc)
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val turnAudio = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val turnChannel = NotificationChannel(
            CHANNEL_TURN_ALERT,
            res.getString(com.qalart.R.string.qalart_channel_turn_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = res.getString(com.qalart.R.string.qalart_channel_turn_desc)
            setSound(soundUri, turnAudio)
            enableVibration(true)
            vibrationPattern = TURN_VIBRATION_PATTERN
            enableLights(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val alarmAudio = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val alarmChannel = NotificationChannel(
            CHANNEL_TURN_ALARM,
            res.getString(com.qalart.R.string.qalart_channel_alarm_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = res.getString(com.qalart.R.string.qalart_channel_alarm_desc)
            setSound(soundUri, alarmAudio)
            enableVibration(true)
            vibrationPattern = TURN_VIBRATION_PATTERN
            enableLights(true)
            setBypassDnd(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val opAudio = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val opChannel = NotificationChannel(
            CHANNEL_OPERATOR_ALERTS,
            res.getString(com.qalart.R.string.qalart_channel_operator_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = res.getString(com.qalart.R.string.qalart_channel_operator_desc)
            setSound(soundUri, opAudio)
            enableVibration(true)
            vibrationPattern = OPERATOR_VIBRATION_PATTERN
            lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
        }

        manager.createNotificationChannels(
            listOf(liveChannel, turnChannel, alarmChannel, opChannel),
        )
    }
}
