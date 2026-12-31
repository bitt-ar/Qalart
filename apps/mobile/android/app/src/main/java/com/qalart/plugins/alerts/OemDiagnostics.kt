package com.qalart.plugins.alerts

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import java.util.Locale

data class AlertDiagnosticsReport(
    val hasIssue: Boolean,
    val issues: List<String>,
    val settingsTarget: String,
    val manufacturer: String,
    val notificationsEnabled: Boolean,
    val turnChannelBlocked: Boolean,
    val alarmChannelBlocked: Boolean,
    val dndActive: Boolean,
)

/**
 * Silent local OEM & notification health diagnostics (zero restricted Play permissions).
 */
object OemDiagnostics {
    const val ISSUE_NOTIFICATIONS_DISABLED = "notifications_disabled"
    const val ISSUE_TURN_CHANNEL_BLOCKED = "turn_channel_blocked"
    const val ISSUE_ALARM_CHANNEL_BLOCKED = "alarm_channel_blocked"
    const val ISSUE_DND_ACTIVE = "dnd_active"
    const val ISSUE_OEM_BACKGROUND_LIMIT = "oem_background_limit"

    const val TARGET_APP_NOTIFICATIONS = "app_notifications"
    const val TARGET_CHANNEL_TURN_ALERT = "channel_turn_alert"
    const val TARGET_CHANNEL_TURN_ALARM = "channel_turn_alarm"
    const val TARGET_FULL_SCREEN_INTENT = "full_screen_intent"
    const val TARGET_APP_DETAILS = "app_details"
    const val TARGET_DND = "dnd"
    const val TARGET_OEM_BATTERY = "oem_battery"
    const val TARGET_NONE = "none"

    /**
     * Checks whether Android allows this app to launch full-screen lock-screen turn alarms.
     * Pre-Android 14 always permits it; Android 14+ (API 34) requires user opt-in unless Play
     * auto-grants the permission.
     */
    fun canUseFullScreenIntent(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            return true
        }
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return false
        return try {
            nm.canUseFullScreenIntent()
        } catch (_: Exception) {
            false
        }
    }

    private val AGGRESSIVE_OEMS = setOf("samsung", "xiaomi", "redmi", "poco", "oppo", "realme", "oneplus", "vivo")

    /**
     * Pure testable evaluator returning diagnostic issues & recommended settings target.
     */
    fun evaluate(
        notificationsEnabled: Boolean,
        turnChannelImportance: Int,
        alarmChannelImportance: Int,
        alarmMode: Boolean,
        dndActive: Boolean,
        manufacturer: String,
        importanceNone: Int = 0,
    ): AlertDiagnosticsReport {
        val normalizedMfr = manufacturer.trim().lowercase(Locale.ROOT)
        val issues = mutableListOf<String>()
        var target = TARGET_NONE

        if (!notificationsEnabled) {
            issues.add(ISSUE_NOTIFICATIONS_DISABLED)
            target = TARGET_APP_NOTIFICATIONS
        }

        val turnBlocked = notificationsEnabled && turnChannelImportance == importanceNone
        if (turnBlocked) {
            issues.add(ISSUE_TURN_CHANNEL_BLOCKED)
            if (target == TARGET_NONE) target = TARGET_CHANNEL_TURN_ALERT
        }

        val alarmBlocked = notificationsEnabled && alarmMode && alarmChannelImportance == importanceNone
        if (alarmBlocked) {
            issues.add(ISSUE_ALARM_CHANNEL_BLOCKED)
            if (target == TARGET_NONE) target = TARGET_CHANNEL_TURN_ALARM
        }

        if (dndActive && !alarmMode) {
            issues.add(ISSUE_DND_ACTIVE)
            if (target == TARGET_NONE) target = TARGET_DND
        }

        // Only surface OEM note when notifications are already impaired or OEM is aggressive AND DND/channel issue exists.
        if (normalizedMfr in AGGRESSIVE_OEMS && issues.isNotEmpty() && !issues.contains(ISSUE_OEM_BACKGROUND_LIMIT)) {
            issues.add(ISSUE_OEM_BACKGROUND_LIMIT)
        }

        return AlertDiagnosticsReport(
            hasIssue = issues.isNotEmpty(),
            issues = issues,
            settingsTarget = target,
            manufacturer = normalizedMfr,
            notificationsEnabled = notificationsEnabled,
            turnChannelBlocked = turnBlocked,
            alarmChannelBlocked = alarmBlocked,
            dndActive = dndActive,
        )
    }

    fun inspect(context: Context, alarmMode: Boolean): AlertDiagnosticsReport {
        val nmCompat = NotificationManagerCompat.from(context)
        val enabled = nmCompat.areNotificationsEnabled()
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

        var turnImportance = NotificationManager.IMPORTANCE_HIGH
        var alarmImportance = NotificationManager.IMPORTANCE_HIGH
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            val turnChannelId = AlertChannels.resolveTurnAlertChannelId(context)
            val alarmChannelId = AlertChannels.resolveTurnAlarmChannelId(context)
            (nm.getNotificationChannel(turnChannelId)
                ?: nm.getNotificationChannel(AlertChannels.CHANNEL_TURN_ALERT))?.let {
                turnImportance = it.importance
            }
            (nm.getNotificationChannel(alarmChannelId)
                ?: nm.getNotificationChannel(AlertChannels.CHANNEL_TURN_ALARM))?.let {
                alarmImportance = it.importance
            }
        }

        val dndActive = if (nm != null) {
            nm.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL
        } else {
            false
        }

        return evaluate(
            notificationsEnabled = enabled,
            turnChannelImportance = turnImportance,
            alarmChannelImportance = alarmImportance,
            alarmMode = alarmMode,
            dndActive = dndActive,
            manufacturer = Build.MANUFACTURER ?: "",
            importanceNone = NotificationManager.IMPORTANCE_NONE,
        )
    }

    /** True while a "your turn" notification is up, which means it has rung by itself. */
    fun isTurnAlertShown(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return false
        return try {
            nm.activeNotifications.any { shown ->
                val channelId = shown.notification.channelId ?: return@any false
                (channelId.startsWith(AlertChannels.CHANNEL_TURN_ALERT) ||
                    channelId.startsWith(AlertChannels.CHANNEL_TURN_ALARM)) &&
                    (nm.getNotificationChannel(channelId)?.importance ?: 0) >=
                    NotificationManager.IMPORTANCE_DEFAULT
            }
        } catch (_: Exception) {
            false
        }
    }

    fun openNotificationSettings(context: Context, target: String?): Boolean {
        val intents = mutableListOf<Intent>()
        if (target == TARGET_FULL_SCREEN_INTENT && Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            intents.add(
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                    data = Uri.parse("package:${context.packageName}")
                },
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            when (target) {
                TARGET_CHANNEL_TURN_ALERT -> {
                    intents.add(
                        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                            putExtra(Settings.EXTRA_CHANNEL_ID, AlertChannels.resolveTurnAlertChannelId(context))
                        },
                    )
                }
                TARGET_CHANNEL_TURN_ALARM -> {
                    intents.add(
                        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                            putExtra(Settings.EXTRA_CHANNEL_ID, AlertChannels.resolveTurnAlarmChannelId(context))
                        },
                    )
                }
            }
        }
        if (target != TARGET_APP_DETAILS && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intents.add(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                },
            )
        }
        intents.add(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", context.packageName, null)
            },
        )

        for (intent in intents) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(intent)
                return true
            } catch (_: Exception) {
                // Fall through to next safe settings screen.
            }
        }
        return false
    }
}
