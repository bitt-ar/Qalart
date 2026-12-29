package com.qalart.plugins.alerts

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Non-exported receiver handling lock-screen notification actions:
 * - [ACTION_EN_ROUTE]: silences ringing turn alert, POSTs `/api/tickets/:ticketId/en-route`
 *   to the `BuildConfig`-pinned host using stored `ticketToken`, and emits JS event.
 * - [ACTION_STOP_TRACKING]: immediately stops [TicketLiveTrackingService].
 */
class AlertActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_STOP_TRACKING -> {
                val stopIntent = Intent(context, TicketLiveTrackingService::class.java).apply {
                    action = TicketLiveTrackingService.ACTION_STOP
                }
                context.stopService(stopIntent)
                TicketLiveTrackingService.cancelAllLiveChildNotifications(context)
                TicketLiveTrackingService.clearTrackingState(context)
            }

            ACTION_STOP_TICKET -> {
                val ticketId = intent.getStringExtra(EXTRA_TICKET_ID) ?: return
                if (!AlertHostConfig.isValidTicketId(ticketId)) return
                TicketLiveTrackingService.cancelLiveChildNotification(context, ticketId)
                val stopOne = Intent(context, TicketLiveTrackingService::class.java).apply {
                    action = TicketLiveTrackingService.ACTION_STOP_TICKET
                    putExtra(TicketLiveTrackingService.EXTRA_TICKET_ID, ticketId)
                }
                try {
                    context.startService(stopOne)
                } catch (_: Exception) {
                    // Service may already be stopped.
                }
            }

            ACTION_EN_ROUTE -> {
                val ticketId = intent.getStringExtra(EXTRA_TICKET_ID) ?: return
                val tag = intent.getStringExtra(EXTRA_NOTIFICATION_TAG)

                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                if (nm != null) {
                    if (!tag.isNullOrBlank()) {
                        nm.cancel(tag, TicketLiveTrackingService.TURN_NOTIFICATION_ID)
                    } else {
                        TicketLiveTrackingService.cancelTurnAlertsForTicket(context, ticketId)
                    }
                }

                if (!AlertHostConfig.isValidTicketId(ticketId)) return
                val pendingResult = goAsync()
                val appContext = context.applicationContext
                executor.execute {
                    var ok = false
                    try {
                        ok = sendEnRouteRequest(appContext, ticketId)
                        QalartAlertsPlugin.emitEnRouteFromNotification(ticketId, ok)
                    } finally {
                        pendingResult.finish()
                    }
                }
            }
        }
    }

    companion object {
        const val ACTION_EN_ROUTE = "com.qalart.ACTION_EN_ROUTE"
        const val ACTION_STOP_TRACKING = "com.qalart.ACTION_STOP_TRACKING"
        const val ACTION_STOP_TICKET = "com.qalart.ACTION_STOP_TICKET"

        const val EXTRA_TICKET_ID = "extra_ticket_id"
        const val EXTRA_NOTIFICATION_TAG = "extra_notification_tag"

        private val executor = Executors.newSingleThreadExecutor()
        private val httpClient = OkHttpClient.Builder()
            .callTimeout(8, TimeUnit.SECONDS)
            .connectTimeout(4, TimeUnit.SECONDS)
            .readTimeout(5, TimeUnit.SECONDS)
            .writeTimeout(4, TimeUnit.SECONDS)
            .build()

        fun sendEnRouteRequest(context: Context, ticketId: String): Boolean {
            val url = AlertHostConfig.buildEnRouteUrl(ticketId) ?: return false
            val token = TicketLiveTrackingService.loadStoredTicketToken(context, ticketId) ?: return false
            val emptyJson = "{}".toRequestBody("application/json; charset=utf-8".toMediaType())
            val req = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $token")
                .post(emptyJson)
                .build()
            return try {
                httpClient.newCall(req).execute().use { it.isSuccessful }
            } catch (_: Exception) {
                false
            }
        }
    }
}
