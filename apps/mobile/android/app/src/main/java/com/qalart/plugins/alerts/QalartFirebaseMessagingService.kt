package com.qalart.plugins.alerts

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.qalart.MainActivity
import com.qalart.R

/**
 * Non-exported FCM service for Qalart v2.0 (ADR 0001 / ADR 0004):
 * - Persists refreshed tokens in MODE_PRIVATE prefs and emits `fcmTokenRefreshed` to JS.
 * - Deduplicates foreground/data-only `turn_called` messages against FGS SSE via
 *   [AlertDeduplicator.shared] and active notification tags (`qalart_<ticketId>_<eventSeq>`).
 */
class QalartFirebaseMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        if (token.isBlank()) return
        TicketLiveTrackingService.persistFcmToken(applicationContext, token)
        QalartAlertsPlugin.emitFcmTokenRefreshed(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        AlertChannels.ensureChannels(this)

        val data = message.data
        when (data["type"]) {
            "turn_called" -> handleTurnCalled(data)
            "operator_alert" -> handleOperatorAlert(data, message)
        }
    }

    private fun handleTurnCalled(data: Map<String, String>) {
        val ticketId = data["ticketId"] ?: return
        if (!AlertHostConfig.isValidTicketId(ticketId)) return
        val eventSeq = data["eventSeq"]?.toLongOrNull() ?: return
        if (eventSeq <= 0L) return

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val activeTags = try {
            nm.activeNotifications.mapNotNull { it.tag }.toSet()
        } catch (_: Exception) {
            emptySet()
        }

        if (!AlertDeduplicator.shared.shouldDeliver(ticketId, eventSeq, activeTags)) {
            return
        }

        val tag = AlertDeduplicator.buildTag(ticketId, eventSeq)
        val alarmMode = data["alarmMode"] == "1" || data["alarmMode"] == "true"
        val channelId = if (alarmMode) {
            AlertChannels.CHANNEL_TURN_ALARM
        } else {
            AlertChannels.CHANNEL_TURN_ALERT
        }
        val ticketCode = data["ticketCode"].orEmpty()
        val callerIdentity = data["callerIdentity"]?.takeIf { it.isNotBlank() }

        val body = if (callerIdentity != null) {
            getString(R.string.qalart_turn_body_caller, ticketCode, callerIdentity)
        } else {
            getString(R.string.qalart_turn_body, ticketCode)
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
            .setCategory(if (alarmMode) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setSound(AlertChannels.buildTurnSoundUri(packageName))
            .setVibrate(AlertChannels.TURN_VIBRATION_PATTERN)
            .setAutoCancel(true)
            .setContentIntent(contentPi)
            .addAction(0, getString(R.string.qalart_action_en_route), enRoutePi)
            .build()

        nm.notify(tag, TicketLiveTrackingService.TURN_NOTIFICATION_ID, notification)
    }

    private fun handleOperatorAlert(data: Map<String, String>, message: RemoteMessage) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val eventKey = data["eventKey"]?.takeIf { it.isNotBlank() } ?: message.messageId ?: return
        val tag = data["tag"]?.takeIf { it.isNotBlank() } ?: "qalart_op_$eventKey"

        val activeTags = try {
            nm.activeNotifications.mapNotNull { it.tag }.toSet()
        } catch (_: Exception) {
            emptySet()
        }
        if (activeTags.contains(tag)) return

        val title = message.notification?.title ?: getString(R.string.qalart_operator_alert_title)
        val body = message.notification?.body ?: getString(R.string.qalart_operator_alert_body)

        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(
            this,
            tag.hashCode(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(this, AlertChannels.CHANNEL_OPERATOR_ALERTS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setSound(AlertChannels.buildTurnSoundUri(packageName))
            .setVibrate(AlertChannels.OPERATOR_VIBRATION_PATTERN)
            .setAutoCancel(true)
            .setContentIntent(contentPi)
            .build()

        nm.notify(tag, OPERATOR_NOTIFICATION_ID, notification)
    }

    companion object {
        const val OPERATOR_NOTIFICATION_ID = 4003
    }
}
