package com.qalart.plugins.tvboard

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.qalart.R
import com.qalart.plugins.printer.QrCodeMatrix

/**
 * Native Kotlin Capacitor plugin (`QalartTvBoard`):
 * - `start`: binds active Wi-Fi IPv4 across ports `2000..2010` with per-start `SecureRandom`
 *   token path `/board/<token>/` and launches [TvBoardForegroundService] so broadcasting
 *   continues smoothly in the background even with the screen off.
 * - `stop`: cleanly closes SSE streams + socket and stops [TvBoardForegroundService].
 * - `pushState`: updates thread-safe board snapshot and fans out SSE `state` event.
 * - `announceCall`: sends 10-second live call-out banner event with Caller Identity.
 */
@CapacitorPlugin(name = "QalartTvBoard")
class QalartTvBoardPlugin : Plugin() {
    @Volatile
    private var server: TvBoardHttpServer? = null

    @Volatile
    private var voiceSynthesizer: TvBoardVoiceSynthesizer? = null

    private val shopImageCacheLock = Any()
    private val shopImageRouteByUrl = LinkedHashMap<String, String>()
    private val shopImageInFlight = HashSet<String>()

    override fun handleOnDestroy() {
        stopInternal()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun start(call: PluginCall) {
        val lanIps = TvBoardHttpServer.discoverLanIpv4Addresses()
        val chosenIp = lanIps.firstOrNull()
        if (chosenIp == null) {
            call.resolve(
                JSObject()
                    .put("ok", false)
                    .put("error", "Connect to a local Wi-Fi network to start the TV Board."),
            )
            return
        }

        stopInternal()

        try {
            val token = TvBoardHttpServer.generateSessionToken()
            val chimeBytes = try {
                context.resources.openRawResource(R.raw.tv_board_chime).use { it.readBytes() }
            } catch (_: Exception) {
                null
            }
            val fontAssets = loadFontAssets()
            val instance = TvBoardHttpServer(
                bindAddress = chosenIp,
                portRange = TvBoardHttpServer.DEFAULT_PORT_RANGE,
                sessionToken = token,
                chimeMp3Bytes = chimeBytes,
                fontAssets = fontAssets,
                mediaAssetProvider = { fileName -> loadLibraryAsset(fileName) },
            )
            val url = instance.start()
            server = instance

            val synthesizer = TvBoardVoiceSynthesizer(context.applicationContext)
            voiceSynthesizer = synthesizer
            Thread({
                try {
                    synthesizer.warmUp()
                } catch (_: Exception) {
                    // Best-effort warm-up only.
                }
            }, "qalart-tvboard-tts-warmup").apply {
                isDaemon = true
                start()
            }

            // Optional initial state passed to start().
            val initialState = parseStateFromCall(call, currentVersion = 0L, instance = instance)
            if (initialState != null) {
                instance.pushState(initialState)
            }

            TvBoardForegroundService.onStoppedByUser = {
                TvBoardForegroundService.onStoppedByUser = null
                val current = server
                server = null
                current?.stop()
                val currentSynth = voiceSynthesizer
                voiceSynthesizer = null
                currentSynth?.shutdown()
                notifyListeners("tvBoardStopped", JSObject())
            }
            val storeTitle = initialState?.storeName?.ifBlank { "Qalart" } ?: "Qalart"
            TvBoardForegroundService.start(context, url, storeTitle)

            val detected = JSArray()
            for (addr in lanIps) {
                addr.hostAddress?.let { detected.put(it) }
            }

            val setupQrSvg = try {
                QrCodeMatrix.renderSvg(url, sizePx = 240)
            } catch (_: Exception) {
                null
            }

            val res = JSObject()
                .put("ok", true)
                .put("url", url)
                .put("token", token)
                .put("ip", instance.boundIp)
                .put("port", instance.boundPort)
                .put("detectedIps", detected)
            if (setupQrSvg != null) {
                res.put("setupQrSvg", setupQrSvg)
            }
            call.resolve(res)
        } catch (e: Exception) {
            stopInternal()
            call.resolve(
                JSObject()
                    .put("ok", false)
                    .put("error", e.message ?: "Failed to start TV Board server."),
            )
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        stopInternal()
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun pushState(call: PluginCall) {
        val instance = server
        if (instance == null || !instance.isRunning) {
            call.resolve(JSObject().put("ok", false).put("error", "TV Board is not running."))
            return
        }
        val state = parseStateFromCall(call, currentVersion = instance.getState().version, instance = instance)
        if (state != null) {
            instance.pushState(state)
        }
        call.resolve(
            JSObject()
                .put("ok", true)
                .put("clients", instance.currentSseCount()),
        )
    }

    @PluginMethod
    fun announceCall(call: PluginCall) {
        val instance = server
        if (instance == null || !instance.isRunning) {
            call.resolve(JSObject().put("ok", false).put("error", "TV Board is not running."))
            return
        }
        val ticketCode = call.getString("ticketCode")?.trim().orEmpty()
        if (ticketCode.isEmpty()) {
            call.resolve(JSObject().put("ok", false).put("error", "ticketCode is required."))
            return
        }
        val subQueueName = call.getString("subQueueName")?.trim()?.ifEmpty { null }
        val calledByIdentity = call.getString("calledByIdentity")?.trim()?.ifEmpty { null }
        val counterName = call.getString("counterName")?.trim()?.ifEmpty { null }
        val durationMs = call.getInt("durationMs", TvBoardCallAnnouncement.DEFAULT_DURATION_MS.toInt())
            ?.toLong() ?: TvBoardCallAnnouncement.DEFAULT_DURATION_MS

        val announcedAtMs = System.currentTimeMillis()
        val currentState = instance.getState()
        val wavBytes = if (currentState.voiceEnabled) {
            val dest = calledByIdentity ?: subQueueName ?: counterName
            try {
                voiceSynthesizer?.synthesizeAnnouncementWav(
                    locale = currentState.locale,
                    ticketCode = ticketCode,
                    dest = dest,
                    timeoutMs = 5_000L,
                )
            } catch (_: Exception) {
                null
            }
        } else {
            null
        }
        val hasVoiceAudio = wavBytes != null && wavBytes.isNotEmpty()
        instance.setVoiceAudio(announcedAtMs, wavBytes)

        val announcement = instance.announceCall(
            ticketCode = ticketCode,
            subQueueName = subQueueName,
            calledByIdentity = calledByIdentity,
            counterName = counterName,
            durationMs = durationMs,
            hasVoiceAudio = hasVoiceAudio,
            announcedAtMs = announcedAtMs,
        )
        call.resolve(
            JSObject()
                .put("ok", true)
                .put("expiresAtMs", announcement.expiresAtMs)
                .put("hasVoiceAudio", announcement.hasVoiceAudio)
                .put("clients", instance.currentSseCount()),
        )
    }

    private fun stopInternal() {
        TvBoardForegroundService.onStoppedByUser = null
        val current = server
        server = null
        current?.stop()
        val currentSynth = voiceSynthesizer
        voiceSynthesizer = null
        currentSynth?.shutdown()
        synchronized(shopImageCacheLock) {
            shopImageRouteByUrl.clear()
            shopImageInFlight.clear()
        }
        try {
            TvBoardForegroundService.stop(context)
        } catch (_: Exception) {
            // Ignore if context is detached during destroy.
        }
    }

    private fun loadFontAssets(): Map<String, ByteArray> {
        val loaded = LinkedHashMap<String, ByteArray>(TvBoardHttpServer.ALLOWED_FONT_ROUTES.size)
        for (route in TvBoardHttpServer.ALLOWED_FONT_ROUTES) {
            val fileName = route.removePrefix("fonts/")
            try {
                context.assets.open("tvboard/$fileName").use { stream ->
                    val bytes = stream.readBytes()
                    if (bytes.isNotEmpty()) {
                        loaded[route] = bytes
                    }
                }
            } catch (_: Exception) {
                // Best-effort offline font loading; system Arabic fallback remains active.
            }
        }
        return loaded
    }

    private fun loadLibraryAsset(fileName: String): ByteArray? {
        if ("media/$fileName" !in TvBoardHttpServer.ALLOWED_MEDIA_ROUTES) return null
        return try {
            context.assets.open("public/assets/library/$fileName").use { stream ->
                val bytes = stream.readBytes()
                if (bytes.isNotEmpty()) bytes else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun resolveSafeColorKey(raw: String?): String? {
        val trimmed = raw?.trim()?.lowercase().orEmpty()
        return if (trimmed.length == 1 && trimmed[0] in 'a'..'g') trimmed else null
    }

    private fun resolveMediaRoute(raw: String?, instance: TvBoardHttpServer): String? {
        val value = raw?.trim().orEmpty()
        if (value.isEmpty()) return null
        val fileName = value.substringAfterLast('/')
        if ((value.startsWith("/assets/library/") || value == fileName) &&
            "media/$fileName" in TvBoardHttpServer.ALLOWED_MEDIA_ROUTES
        ) {
            return "media/$fileName"
        }
        if (value.startsWith("https://")) {
            val cached = synchronized(shopImageCacheLock) { shopImageRouteByUrl[value] }
            if (cached != null) return cached
            scheduleShopImageFetch(value, instance)
        }
        return null
    }

    private fun scheduleShopImageFetch(urlStr: String, instance: TvBoardHttpServer) {
        val shouldStart = synchronized(shopImageCacheLock) {
            if (urlStr in shopImageRouteByUrl || urlStr in shopImageInFlight) false
            else {
                shopImageInFlight.add(urlStr)
                true
            }
        }
        if (!shouldStart) return
        Thread({
            var registered: String? = null
            try {
                val conn = (java.net.URL(urlStr).openConnection() as java.net.HttpURLConnection).apply {
                    requestMethod = "GET"
                    instanceFollowRedirects = false
                    connectTimeout = 4_000
                    readTimeout = 4_000
                }
                if (conn.responseCode == 200 && conn.url.protocol.equals("https", ignoreCase = true)) {
                    val ct = conn.contentType?.substringBefore(';')?.trim()?.lowercase().orEmpty()
                    if (ct == "image/webp" || ct == "image/png" || ct == "image/jpeg" || ct == "image/jpg") {
                        val bytes = conn.inputStream.use { input ->
                            val out = java.io.ByteArrayOutputStream()
                            val buf = ByteArray(8192)
                            var total = 0
                            while (true) {
                                val n = input.read(buf)
                                if (n == -1) break
                                total += n
                                if (total > TvBoardHttpServer.MAX_SHOP_IMAGE_BYTES) return@use null
                                out.write(buf, 0, n)
                            }
                            out.toByteArray()
                        }
                        if (bytes != null && bytes.isNotEmpty()) {
                            registered = instance.registerShopImage(ct, bytes)
                        }
                    }
                }
                conn.disconnect()
            } catch (_: Exception) {
                // Best-effort optional image fetch.
            } finally {
                synchronized(shopImageCacheLock) {
                    shopImageInFlight.remove(urlStr)
                    if (registered != null && server === instance && instance.isRunning) {
                        while (shopImageRouteByUrl.size >= TvBoardHttpServer.MAX_SHOP_IMAGES) {
                            val it = shopImageRouteByUrl.entries.iterator()
                            if (it.hasNext()) { it.next(); it.remove() } else break
                        }
                        shopImageRouteByUrl[urlStr] = registered!!
                    }
                }
            }
        }, "qalart-tvboard-img").apply {
            isDaemon = true
            start()
        }
    }

    private fun parseStateFromCall(
        call: PluginCall,
        currentVersion: Long,
        instance: TvBoardHttpServer,
    ): TvBoardState? {
        val storeName = call.getString("storeName")?.trim()
        val queueName = call.getString("queueName")?.trim()
        val queueCode = call.getString("queueCode")?.trim()
        val hasAny = storeName != null || queueName != null || queueCode != null || call.data.has("waitingList")
        if (!hasAny) return null

        val waiting = ArrayList<TvBoardWaitingEntry>()
        val rawWaiting: JSArray? = call.getArray("waitingList")
        if (rawWaiting != null) {
            val count = minOf(rawWaiting.length(), 200)
            for (i in 0 until count) {
                val obj = rawWaiting.optJSONObject(i) ?: continue
                val code = obj.optString("ticketCode").trim()
                if (code.isEmpty()) continue
                waiting.add(
                    TvBoardWaitingEntry(
                        ticketCode = code,
                        guestName = obj.optString("guestName").trim(),
                        subQueueName = obj.optString("subQueueName").trim().ifEmpty { null },
                        status = obj.optString("status", "waiting").trim().ifEmpty { "waiting" },
                        colorKey = resolveSafeColorKey(obj.optString("colorKey", "")),
                        texture = resolveMediaRoute(obj.optString("texture", ""), instance),
                        cutout = resolveMediaRoute(obj.optString("cutout", ""), instance),
                        framed = obj.optBoolean("framed", false),
                        fallbackCutout = resolveMediaRoute(obj.optString("fallbackCutout", ""), instance),
                    ),
                )
            }
        }

        val joinUrl = call.getString("joinUrl")?.trim().orEmpty().ifEmpty {
            if (!queueCode.isNullOrBlank()) {
                try {
                    QrCodeMatrix.buildJoinPayload(queueCode)
                } catch (_: Exception) {
                    ""
                }
            } else {
                ""
            }
        }

        return TvBoardState(
            storeName = storeName?.ifEmpty { "Qalart" } ?: "Qalart",
            queueName = queueName.orEmpty(),
            queueCode = queueCode.orEmpty(),
            joinUrl = joinUrl,
            locale = call.getString("locale")?.trim().orEmpty().ifEmpty { "en" },
            isOffline = call.getBoolean("isOffline", false) == true,
            isPaused = call.getBoolean("isPaused", false) == true,
            voiceEnabled = call.getBoolean("voiceEnabled", true) == true,
            standardMode = call.getBoolean("standardMode", false) == true,
            nowServingCode = call.getString("nowServingCode")?.trim()?.ifEmpty { null },
            nowServingGuest = call.getString("nowServingGuest")?.trim()?.ifEmpty { null },
            nowServingSubQueue = call.getString("nowServingSubQueue")?.trim()?.ifEmpty { null },
            nowServingColorKey = resolveSafeColorKey(call.getString("nowServingColorKey")),
            nowServingTexture = resolveMediaRoute(call.getString("nowServingTexture"), instance),
            nowServingCutout = resolveMediaRoute(call.getString("nowServingCutout"), instance),
            nowServingFramed = call.getBoolean("nowServingFramed", false) == true,
            nowServingFallbackCutout = resolveMediaRoute(call.getString("nowServingFallbackCutout"), instance),
            fallbackColorKey = resolveSafeColorKey(call.getString("fallbackColorKey")),
            fallbackTexture = resolveMediaRoute(call.getString("fallbackTexture"), instance),
            fallbackCutout = resolveMediaRoute(call.getString("fallbackCutout"), instance),
            fallbackFramed = call.getBoolean("fallbackFramed", false) == true,
            fallbackFallbackCutout = resolveMediaRoute(call.getString("fallbackFallbackCutout"), instance),
            calledByIdentity = call.getString("calledByIdentity")?.trim()?.ifEmpty { null },
            waitingList = waiting,
            version = call.getInt("version")?.toLong() ?: (currentVersion + 1L),
        )
    }
}
