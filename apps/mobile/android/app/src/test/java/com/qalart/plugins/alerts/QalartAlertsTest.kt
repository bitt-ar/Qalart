package com.qalart.plugins.alerts

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class QalartAlertsTest {

    @Test
    fun alertChannelsExposeFourImmutableV2IdsLegacyDeletionAndWaveform() {
        assertEquals(
            listOf(
                "qalart_ticket_live_v2",
                "qalart_turn_alert_v2",
                "qalart_turn_alarm_v2",
                "qalart_operator_alerts_v2",
            ),
            AlertChannels.V2_CHANNEL_IDS,
        )
        assertTrue(AlertChannels.LEGACY_V1_CHANNEL_IDS.contains("queue_alerts"))
        assertTrue(AlertChannels.LEGACY_V1_CHANNEL_IDS.contains("queue_alerts_v2"))
        assertTrue(AlertChannels.LEGACY_V1_CHANNEL_IDS.contains("qalart_default"))
        assertArrayEquals(
            longArrayOf(0L, 500L, 200L, 500L, 200L, 800L),
            AlertChannels.TURN_VIBRATION_PATTERN,
        )
        assertEquals("turn_alert", AlertChannels.TURN_SOUND_RESOURCE_NAME)
    }

    @Test
    fun alertDeduplicatorPreventsDoubleAlertAcrossFcmAndSse() {
        val dedup = AlertDeduplicator()
        assertEquals("qalart_tk_100_3", AlertDeduplicator.buildTag("tk_100", 3L))

        // First delivery succeeds.
        assertTrue(dedup.shouldDeliver("tk_100", 3L, emptySet()))
        // Second delivery for same ticketId + eventSeq is suppressed.
        assertFalse(dedup.shouldDeliver("tk_100", 3L, emptySet()))
        // New eventSeq on same ticket succeeds.
        assertTrue(dedup.shouldDeliver("tk_100", 4L, emptySet()))
        // Active notification tag from FCM suppresses SSE duplicate even on fresh registry.
        val fresh = AlertDeduplicator()
        assertFalse(fresh.shouldDeliver("tk_200", 9L, setOf("qalart_tk_200_9")))
        assertTrue(fresh.hasSeen("tk_200", 9L))
    }

    @Test
    fun alertHostConfigPinsBaseUrlAndRejectsInjection() {
        val httpsBase = "https://api.example.test/"
        assertEquals(
            "https://api.example.test/v2/stream/tickets/tk_abc_1",
            AlertHostConfig.buildTicketStreamUrl("tk_abc_1", httpsBase),
        )
        assertEquals(
            "https://api.example.test/api/tickets/tk_abc_1/en-route",
            AlertHostConfig.buildEnRouteUrl("tk_abc_1", httpsBase),
        )
        // Allow localhost / emulator loopback over HTTP for local dev only.
        assertEquals(
            "http://10.0.2.2:8787/v2/stream/tickets/tk_dev_1",
            AlertHostConfig.buildTicketStreamUrl("tk_dev_1", "http://10.0.2.2:8787"),
        )
        // Reject cleartext remote HTTP and path traversal ticket IDs.
        assertNull(AlertHostConfig.buildTicketStreamUrl("tk_1", "http://evil.example.test"))
        assertNull(AlertHostConfig.buildTicketStreamUrl("../admin", httpsBase))
        assertNull(AlertHostConfig.buildEnRouteUrl("tk/../../steal", httpsBase))
        // Reject any JS URL override.
        assertTrue(AlertHostConfig.isJsUrlOverrideAllowed(null))
        assertTrue(AlertHostConfig.isJsUrlOverrideAllowed(""))
        assertFalse(AlertHostConfig.isJsUrlOverrideAllowed("https://attacker.example.test"))
    }

    @Test
    fun oemDiagnosticsStaysSilentWhenHealthyAndReportsRealIssues() {
        val healthy = OemDiagnostics.evaluate(
            notificationsEnabled = true,
            turnChannelImportance = 4,
            alarmChannelImportance = 4,
            alarmMode = false,
            dndActive = false,
            manufacturer = "samsung",
            importanceNone = 0,
        )
        assertFalse(healthy.hasIssue)
        assertTrue(healthy.issues.isEmpty())
        assertEquals(OemDiagnostics.TARGET_NONE, healthy.settingsTarget)

        val blocked = OemDiagnostics.evaluate(
            notificationsEnabled = false,
            turnChannelImportance = 4,
            alarmChannelImportance = 4,
            alarmMode = false,
            dndActive = false,
            manufacturer = "samsung",
            importanceNone = 0,
        )
        assertTrue(blocked.hasIssue)
        assertTrue(blocked.issues.contains(OemDiagnostics.ISSUE_NOTIFICATIONS_DISABLED))
        assertTrue(blocked.issues.contains(OemDiagnostics.ISSUE_OEM_BACKGROUND_LIMIT))
        assertEquals(OemDiagnostics.TARGET_APP_NOTIFICATIONS, blocked.settingsTarget)

        val alarmBlocked = OemDiagnostics.evaluate(
            notificationsEnabled = true,
            turnChannelImportance = 4,
            alarmChannelImportance = 0,
            alarmMode = true,
            dndActive = true,
            manufacturer = "google",
            importanceNone = 0,
        )
        assertTrue(alarmBlocked.hasIssue)
        assertTrue(alarmBlocked.issues.contains(OemDiagnostics.ISSUE_ALARM_CHANNEL_BLOCKED))
        assertEquals(OemDiagnostics.TARGET_CHANNEL_TURN_ALARM, alarmBlocked.settingsTarget)

        // DND without alarm mode flags issue; alarm mode calms DND warning when alarm channel is healthy.
        val dndWithStandard = OemDiagnostics.evaluate(
            notificationsEnabled = true,
            turnChannelImportance = 4,
            alarmChannelImportance = 4,
            alarmMode = false,
            dndActive = true,
            manufacturer = "google",
            importanceNone = 0,
        )
        assertTrue(dndWithStandard.hasIssue)
        assertTrue(dndWithStandard.issues.contains(OemDiagnostics.ISSUE_DND_ACTIVE))

        val dndWithAlarm = OemDiagnostics.evaluate(
            notificationsEnabled = true,
            turnChannelImportance = 4,
            alarmChannelImportance = 4,
            alarmMode = true,
            dndActive = true,
            manufacturer = "google",
            importanceNone = 0,
        )
        assertFalse(dndWithAlarm.hasIssue)
    }

    @Test
    fun manifestAndServiceSatisfyPlayPolicyAndSecurityInvariants() {
        val manifest = findProjectFile("src/main/AndroidManifest.xml")
        assertNotNull("AndroidManifest.xml must be readable from Gradle test cwd", manifest)
        val xml = manifest!!.readText()

        assertTrue(xml.contains("android.permission.POST_NOTIFICATIONS"))
        assertTrue(xml.contains("android.permission.FOREGROUND_SERVICE_SPECIAL_USE"))
        assertTrue(xml.contains("<uses-permission android:name=\"android.permission.USE_FULL_SCREEN_INTENT\" />"))
        assertFalse(xml.contains("android.permission.USE_FULL_SCREEN_INTENT\" tools:node=\"remove\""))
        assertTrue(xml.contains("android:name=\".plugins.alerts.TurnAlertActivity\""))
        assertTrue(
            xml.contains("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS\" tools:node=\"remove\""),
        )
        assertTrue(xml.contains("android:foregroundServiceType=\"specialUse\""))
        assertTrue(xml.contains("android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"))
        assertTrue(xml.contains("android:name=\".plugins.alerts.TicketLiveTrackingService\""))
        assertTrue(xml.contains("android:name=\".plugins.alerts.QalartFirebaseMessagingService\""))
        assertTrue(xml.contains("com.google.firebase.MESSAGING_EVENT"))
        assertTrue(xml.contains("android:name=\".plugins.alerts.AlertActionReceiver\""))
        // Service, FCM service, and receiver must stay exported="false".
        assertFalse(Regex("TicketLiveTrackingService[\\s\\S]{0,120}exported=\"true\"").containsMatchIn(xml))
        assertFalse(Regex("QalartFirebaseMessagingService[\\s\\S]{0,120}exported=\"true\"").containsMatchIn(xml))
        assertFalse(Regex("AlertActionReceiver[\\s\\S]{0,120}exported=\"true\"").containsMatchIn(xml))

        val serviceFile = findProjectFile("src/main/java/com/qalart/plugins/alerts/TicketLiveTrackingService.kt")
        assertNotNull(serviceFile)
        val serviceSrc = serviceFile!!.readText()
        assertTrue(serviceSrc.contains("PendingIntent.FLAG_IMMUTABLE"))
        assertFalse(serviceSrc.contains("PendingIntent.FLAG_MUTABLE"))
        assertTrue(serviceSrc.contains("MICRO_WAKE_LOCK_TIMEOUT_MS = 10_000L"))
        assertTrue(serviceSrc.contains("readTimeout(45, TimeUnit.SECONDS)"))

        val receiverFile = findProjectFile("src/main/java/com/qalart/plugins/alerts/AlertActionReceiver.kt")
        assertNotNull(receiverFile)
        val receiverSrc = receiverFile!!.readText()
        assertTrue(receiverSrc.contains("callTimeout(8, TimeUnit.SECONDS)"))
        assertTrue(receiverSrc.contains("connectTimeout(4, TimeUnit.SECONDS)"))
        assertTrue(receiverSrc.contains("readTimeout(5, TimeUnit.SECONDS)"))
        assertTrue(receiverSrc.contains("writeTimeout(4, TimeUnit.SECONDS)"))

        val pluginFile = findProjectFile("src/main/java/com/qalart/plugins/alerts/QalartAlertsPlugin.kt")
        assertNotNull(pluginFile)
        val pluginSrc = pluginFile!!.readText()
        assertFalse("markEnRoute must not fire duplicate native HTTP request (D1)", pluginSrc.contains("sendEnRouteRequest"))
        assertTrue(pluginSrc.contains("fun getFcmToken("))
        assertTrue(pluginSrc.contains("fun requestNotificationPermission("))
        assertTrue(pluginSrc.contains("EVENT_TICKET_STREAM_EVENT = \"ticketStreamEvent\""))
        assertTrue(pluginSrc.contains("fun emitTicketStreamEvent("))

        val qrPluginFile = findProjectFile("src/main/java/com/qalart/plugins/QalartQrScannerPlugin.kt")
        assertNotNull(qrPluginFile)
        val qrPluginSrc = qrPluginFile!!.readText()
        assertTrue(
            "Cold-start deep links must queue when no JS listener is registered yet",
            qrPluginSrc.contains("hasExternalJoinListeners()"),
        )
        assertTrue(qrPluginSrc.contains("hasListeners(EVENT_PENDING_EXTERNAL_JOIN)"))

        val keepXml = findProjectFile("src/main/res/raw/keep.xml")
        assertNotNull(keepXml)
        assertTrue(keepXml!!.readText().contains("@raw/turn_alert"))

        val wavFile = findProjectFile("src/main/res/raw/turn_alert.wav")
        assertNotNull(wavFile)
        assertTrue(wavFile!!.length() > 1000L)
    }

    @Test
    fun trackingSessionCoordinatorUpdatesSameTicketInPlaceWithoutEpochBumpOrRestart() {
        val coordinator = TrackingSessionCoordinator()

        // First start allocates epoch 1 and requests SSE loop start.
        val first = coordinator.onStart("tk_alpha")
        assertTrue(first.shouldRestartLoop)
        assertEquals(1, first.epoch)
        assertTrue(coordinator.shouldContinue(first.epoch))

        // First stream open returns false; subsequent reconnect returns true.
        assertFalse(coordinator.markStreamConnected())
        assertTrue(coordinator.markStreamConnected())

        // Same-ticket update (aheadCount / alarmMode / token refresh) MUST NOT bump epoch or restart SSE.
        val updateSame = coordinator.onStart("tk_alpha")
        assertFalse(updateSame.shouldRestartLoop)
        assertEquals(1, updateSame.epoch)
        assertTrue(coordinator.shouldContinue(first.epoch))
        // Still the same ticket session, so a subsequent reconnect stays true.
        assertTrue(coordinator.markStreamConnected())

        // Switching to a different ticket MUST bump epoch, reset reconnect flag, and invalidate old loop.
        val switchTicket = coordinator.onStart("tk_beta")
        assertTrue(switchTicket.shouldRestartLoop)
        assertEquals(2, switchTicket.epoch)
        assertFalse(coordinator.shouldContinue(first.epoch))
        assertTrue(coordinator.shouldContinue(switchTicket.epoch))
        assertFalse(coordinator.markStreamConnected())

        // Reconnect guard prevents duplicate Runnables and refuses reconnect when a call is active.
        assertFalse(coordinator.tryScheduleReconnect(hasActiveCall = true))
        assertTrue(coordinator.tryScheduleReconnect(hasActiveCall = false))
        assertFalse(coordinator.tryScheduleReconnect(hasActiveCall = false))
        coordinator.onLoopStarted()
        assertTrue(coordinator.tryScheduleReconnect(hasActiveCall = false))

        // Only one stream loop may live per session: the network callback fires as soon as it is
        // registered and used to start a second one that fought the first for the single server slot.
        assertTrue(coordinator.claimLoop(switchTicket.epoch))
        assertFalse(coordinator.claimLoop(switchTicket.epoch))
        coordinator.releaseLoop(first.epoch)
        assertFalse(coordinator.claimLoop(switchTicket.epoch))
        coordinator.releaseLoop(switchTicket.epoch)
        assertTrue(coordinator.claimLoop(switchTicket.epoch))

        // Stop invalidates the active epoch immediately.
        coordinator.onStop()
        assertFalse(coordinator.isRunning())
        assertFalse(coordinator.shouldContinue(switchTicket.epoch))
        assertFalse(coordinator.tryScheduleReconnect(hasActiveCall = false))
    }

    @Test
    fun alertSoundCatalogAndChannelResolutionEnforceAllowList() {
        assertEquals(10, AlertChannels.ALLOWED_SOUND_IDS.size)
        assertEquals(AlertChannels.DEFAULT_SOUND_ID, AlertChannels.ALLOWED_SOUND_IDS.first())
        assertEquals(
            "qalart_sound_02_crystal_chime",
            AlertChannels.resolveSoundResourceName("qalart_sound_02_crystal_chime"),
        )
        assertEquals(
            "turn_alert",
            AlertChannels.resolveSoundResourceName("../evil"),
        )
        assertEquals(
            AlertChannels.CHANNEL_TURN_ALERT,
            AlertChannels.turnAlertChannelIdFor(AlertChannels.DEFAULT_SOUND_ID),
        )
        assertEquals(
            "qalart_turn_alert_v2_qalart_sound_02_crystal_chime",
            AlertChannels.turnAlertChannelIdFor("qalart_sound_02_crystal_chime"),
        )
        assertEquals(
            "qalart_turn_alarm_v2_qalart_sound_05_piano_chime",
            AlertChannels.turnAlarmChannelIdFor("qalart_sound_05_piano_chime"),
        )
        assertEquals(
            "qalart_operator_alerts_v2_qalart_sound_07_kalimba_rise",
            AlertChannels.operatorAlertsChannelIdFor("qalart_sound_07_kalimba_rise"),
        )
    }

    private fun findProjectFile(relativePath: String): File? {
        val candidates = listOf(
            File(relativePath),
            File("app/$relativePath"),
            File("apps/mobile/android/app/$relativePath"),
        )
        return candidates.firstOrNull { it.exists() }
    }
}
