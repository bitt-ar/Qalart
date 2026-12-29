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
    const val DEFAULT_SOUND_ID = "qalart_sound_01_brass_bell"
    private const val PREFS_ALERT_SOUND = "qalart_alert_sound_prefs"
    private const val KEY_SELECTED_SOUND_ID = "selected_sound_id"

    val ALLOWED_SOUND_IDS: List<String> = listOf(
        "qalart_sound_01_brass_bell",
        "qalart_sound_02_crystal_chime",
        "qalart_sound_03_marimba_ding",
        "qalart_sound_04_harp_sparkle",
        "qalart_sound_05_piano_chime",
        "qalart_sound_06_silver_bell",
        "qalart_sound_07_kalimba_rise",
        "qalart_sound_08_singing_bowl",
        "qalart_sound_09_vibraphone_ping",
        "qalart_sound_10_festive_handbell",
    )

    fun buildTurnSoundUri(packageName: String): Uri =
        Uri.parse("android.resource://$packageName/raw/$TURN_SOUND_RESOURCE_NAME")

    fun resolveSoundResourceName(soundId: String?): String =
        if (soundId != null && soundId in ALLOWED_SOUND_IDS) soundId else TURN_SOUND_RESOURCE_NAME

    fun buildSoundUri(packageName: String, soundId: String): Uri =
        Uri.parse("android.resource://$packageName/raw/${resolveSoundResourceName(soundId)}")

    fun getSelectedSoundId(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_ALERT_SOUND, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SELECTED_SOUND_ID, DEFAULT_SOUND_ID)
        return if (raw != null && raw in ALLOWED_SOUND_IDS) raw else DEFAULT_SOUND_ID
    }

    fun setSelectedSoundId(context: Context, rawId: String?): String? {
        if (rawId == null || rawId !in ALLOWED_SOUND_IDS) return null
        context.getSharedPreferences(PREFS_ALERT_SOUND, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SELECTED_SOUND_ID, rawId)
            .apply()
        ensureChannels(context)
        return rawId
    }

    fun buildSelectedSoundUri(context: Context): Uri =
        buildSoundUri(context.packageName, getSelectedSoundId(context))

    fun turnAlertChannelIdFor(soundId: String): String =
        if (soundId == DEFAULT_SOUND_ID || soundId !in ALLOWED_SOUND_IDS) {
            CHANNEL_TURN_ALERT
        } else {
            "${CHANNEL_TURN_ALERT}_$soundId"
        }

    fun turnAlarmChannelIdFor(soundId: String): String =
        if (soundId == DEFAULT_SOUND_ID || soundId !in ALLOWED_SOUND_IDS) {
            CHANNEL_TURN_ALARM
        } else {
            "${CHANNEL_TURN_ALARM}_$soundId"
        }

    fun operatorAlertsChannelIdFor(soundId: String): String =
        if (soundId == DEFAULT_SOUND_ID || soundId !in ALLOWED_SOUND_IDS) {
            CHANNEL_OPERATOR_ALERTS
        } else {
            "${CHANNEL_OPERATOR_ALERTS}_$soundId"
        }

    fun resolveTurnAlertChannelId(context: Context): String =
        turnAlertChannelIdFor(getSelectedSoundId(context))

    fun resolveTurnAlarmChannelId(context: Context): String =
        turnAlarmChannelIdFor(getSelectedSoundId(context))

    fun resolveOperatorAlertsChannelId(context: Context): String =
        operatorAlertsChannelIdFor(getSelectedSoundId(context))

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

        val channelsToCreate = mutableListOf(liveChannel, turnChannel, alarmChannel, opChannel)
        val selectedSoundId = getSelectedSoundId(context)
        val activeCustomIds = mutableSetOf<String>()

        if (selectedSoundId != DEFAULT_SOUND_ID) {
            val selectedUri = buildSoundUri(context.packageName, selectedSoundId)
            val customTurnId = turnAlertChannelIdFor(selectedSoundId)
            val customAlarmId = turnAlarmChannelIdFor(selectedSoundId)
            val customOpId = operatorAlertsChannelIdFor(selectedSoundId)
            activeCustomIds.addAll(listOf(customTurnId, customAlarmId, customOpId))

            channelsToCreate.add(
                NotificationChannel(
                    customTurnId,
                    res.getString(com.qalart.R.string.qalart_channel_turn_name),
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = res.getString(com.qalart.R.string.qalart_channel_turn_desc)
                    setSound(selectedUri, turnAudio)
                    enableVibration(true)
                    vibrationPattern = TURN_VIBRATION_PATTERN
                    enableLights(true)
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                },
            )
            channelsToCreate.add(
                NotificationChannel(
                    customAlarmId,
                    res.getString(com.qalart.R.string.qalart_channel_alarm_name),
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = res.getString(com.qalart.R.string.qalart_channel_alarm_desc)
                    setSound(selectedUri, alarmAudio)
                    enableVibration(true)
                    vibrationPattern = TURN_VIBRATION_PATTERN
                    enableLights(true)
                    setBypassDnd(true)
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                },
            )
            channelsToCreate.add(
                NotificationChannel(
                    customOpId,
                    res.getString(com.qalart.R.string.qalart_channel_operator_name),
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = res.getString(com.qalart.R.string.qalart_channel_operator_desc)
                    setSound(selectedUri, opAudio)
                    enableVibration(true)
                    vibrationPattern = OPERATOR_VIBRATION_PATTERN
                    lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
                },
            )
        }

        // Remove stale custom-sound channels so Android notification settings stay tidy.
        for (existing in manager.notificationChannels) {
            val id = existing.id ?: continue
            val isCustomQalartChannel =
                id.startsWith("${CHANNEL_TURN_ALERT}_") ||
                    id.startsWith("${CHANNEL_TURN_ALARM}_") ||
                    id.startsWith("${CHANNEL_OPERATOR_ALERTS}_")
            if (isCustomQalartChannel && id !in activeCustomIds) {
                try {
                    manager.deleteNotificationChannel(id)
                } catch (_: Exception) {
                    // Ignore OEM channel deletion failures.
                }
            }
        }

        manager.createNotificationChannels(channelsToCreate)
    }
}
