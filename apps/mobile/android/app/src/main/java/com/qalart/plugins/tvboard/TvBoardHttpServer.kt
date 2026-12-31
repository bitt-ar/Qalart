package com.qalart.plugins.tvboard

import com.qalart.plugins.printer.QrCodeMatrix
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.OutputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.SocketTimeoutException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.Collections
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Hardened embedded pure-Kotlin HTTP/SSE server for the local Wi-Fi TV Board.
 *
 * Security invariants:
 * - Binds strictly to the supplied LAN IPv4 address (active Wi-Fi IPv4 in production; loopback
 *   only when explicitly injected in JVM unit tests) across ports `2000..2010`.
 * - Serves EXCLUSIVELY under `/board/<SecureRandom-token>/` using constant-time token comparison;
 *   all other paths or bad tokens return `404 Not Found`.
 * - GET-only: non-GET methods return `405 Method Not Allowed` with `Allow: GET`.
 * - Slowloris protection: hard `5s` total header-read deadline from `accept()` with shrinking
 *   `socket.soTimeout` on every read; closes stalled sockets with `408 Request Timeout`.
 * - Header size cap: `<= 4 KiB` (4096 bytes) total request line + headers; rejects with `431`.
 * - DNS rebinding guard: `Host` header must match `<boundIp>:<boundPort>` exactly -> `403`.
 * - Connection caps: bounded worker pool (`<= maxConcurrentConnections` with semaphore gate -> `503`),
 *   `<= 5` total concurrent SSE streams AND `<= 1` per client IP -> `503`.
 * - Non-blocking SSE broadcast: per-client bounded outbound queue drained on the client's own
 *   thread with a per-write stall watchdog; headers + initial state are sent BEFORE registering
 *   a client for broadcast.
 * - Strict CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'none'`),
 *   `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`.
 */
class TvBoardHttpServer(
    val bindAddress: InetAddress,
    val portRange: IntRange = DEFAULT_PORT_RANGE,
    val sessionToken: String = generateSessionToken(),
    val headerDeadlineMs: Long = DEFAULT_HEADER_DEADLINE_MS,
    val maxHeaderBytes: Int = MAX_HEADER_BYTES,
    val maxSseTotal: Int = MAX_SSE_TOTAL,
    val maxSsePerIp: Int = MAX_SSE_PER_IP,
    val maxConcurrentConnections: Int = DEFAULT_MAX_CONNECTIONS,
    private val sseQueueCapacity: Int = DEFAULT_SSE_QUEUE_CAPACITY,
    private val sseWriteTimeoutMs: Long = DEFAULT_SSE_WRITE_TIMEOUT_MS,
    private val keepaliveIntervalMs: Long = DEFAULT_KEEPALIVE_INTERVAL_MS,
    private val clockMs: () -> Long = System::currentTimeMillis,
    private val chimeMp3Bytes: ByteArray? = null,
    private val fontAssets: Map<String, ByteArray> = emptyMap(),
    private val mediaAssetProvider: ((String) -> ByteArray?)? = null,
) {
    private val running = AtomicBoolean(false)
    private val stateRef = AtomicReference(TvBoardState())
    private val voiceWavRef = AtomicReference<Pair<Long, ByteArray>?>(null)
    private val shopImagesLock = Any()
    private val shopImages = LinkedHashMap<String, Pair<String, ByteArray>>()
    private val tokenBytes = sessionToken.toByteArray(Charsets.UTF_8)
    private val connectionSlots = Semaphore(maxConcurrentConnections.coerceAtLeast(1))

    private var serverSocket: ServerSocket? = null
    private var acceptExecutor: ExecutorService? = null
    private var clientExecutor: ExecutorService? = null
    private var writeWatchdog: ScheduledExecutorService? = null

    private val sseLock = Any()
    private val sseClients = CopyOnWriteArrayList<SseClient>()
    private val allSseClients = HashSet<SseClient>()
    private val sseCountByIp = HashMap<String, Int>()
    private var activeSseTotal: Int = 0

    @Volatile
    var boundPort: Int = -1
        private set

    val boundIp: String
        get() = bindAddress.hostAddress ?: "0.0.0.0"

    val basePath: String
        get() = "/board/$sessionToken/"

    val boardUrl: String
        get() = "http://$boundIp:$boundPort$basePath"

    val isRunning: Boolean
        get() = running.get()

    fun currentSseCount(): Int = synchronized(sseLock) { activeSseTotal }

    fun start(): String {
        if (running.get()) return boardUrl
        var lastError: IOException? = null
        var opened: ServerSocket? = null
        for (port in portRange) {
            try {
                val ss = ServerSocket()
                ss.reuseAddress = true
                ss.bind(InetSocketAddress(bindAddress, port), 16)
                opened = ss
                boundPort = ss.localPort
                break
            } catch (e: IOException) {
                lastError = e
            }
        }
        if (opened == null) {
            throw lastError ?: IOException("Unable to bind TV Board server on ports $portRange.")
        }

        serverSocket = opened
        running.set(true)
        acceptExecutor = Executors.newSingleThreadExecutor { r ->
            Thread(r, "qalart-tvboard-accept").apply { isDaemon = true }
        }
        clientExecutor = Executors.newFixedThreadPool(maxConcurrentConnections.coerceAtLeast(1)) { r ->
            Thread(r, "qalart-tvboard-client").apply { isDaemon = true }
        }
        writeWatchdog = Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "qalart-tvboard-watchdog").apply { isDaemon = true }
        }

        acceptExecutor?.execute { acceptLoop(opened) }
        return boardUrl
    }

    fun stop() {
        if (!running.compareAndSet(true, false)) return
        try {
            serverSocket?.close()
        } catch (_: Exception) {
            // Ignore close failure.
        }
        serverSocket = null

        val snapshotClients = synchronized(sseLock) {
            val copy = ArrayList(allSseClients)
            sseClients.clear()
            allSseClients.clear()
            sseCountByIp.clear()
            activeSseTotal = 0
            for (c in copy) {
                c.slotReleased.set(true)
            }
            copy
        }
        for (client in snapshotClients) {
            client.close()
        }

        acceptExecutor?.shutdownNow()
        clientExecutor?.shutdownNow()
        writeWatchdog?.shutdownNow()
        acceptExecutor = null
        clientExecutor = null
        writeWatchdog = null
        voiceWavRef.set(null)
        synchronized(shopImagesLock) {
            shopImages.clear()
        }
    }

    /**
     * Registers a validated shop product image under a server-generated 12-hex-char route
     * (`img/<slot>`). Never accepts a path or key from an incoming HTTP request.
     */
    fun registerShopImage(contentType: String, bytes: ByteArray): String? {
        val safeType = when (contentType.substringBefore(';').trim().lowercase()) {
            "image/webp" -> "image/webp"
            "image/png" -> "image/png"
            "image/jpeg", "image/jpg" -> "image/jpeg"
            else -> return null
        }
        if (bytes.isEmpty() || bytes.size > MAX_SHOP_IMAGE_BYTES) return null
        val idBytes = ByteArray(6)
        secureRandom.nextBytes(idBytes)
        val slot = idBytes.joinToString("") { "%02x".format(it) }
        synchronized(shopImagesLock) {
            while (shopImages.size >= MAX_SHOP_IMAGES) {
                val oldest = shopImages.entries.iterator()
                if (oldest.hasNext()) {
                    oldest.next()
                    oldest.remove()
                } else break
            }
            shopImages[slot] = safeType to bytes
        }
        return "img/$slot"
    }

    fun getState(): TvBoardState = stateRef.get()

    fun setVoiceAudio(announcedAtMs: Long, wavBytes: ByteArray?) {
        if (wavBytes == null || wavBytes.isEmpty()) {
            voiceWavRef.set(null)
        } else {
            voiceWavRef.set(announcedAtMs to wavBytes)
        }
    }

    fun pushState(next: TvBoardState) {
        val current = stateRef.get()
        val now = clockMs()
        val preservedAnnouncement = next.activeAnnouncement
            ?: current.activeAnnouncement?.takeIf { now < it.expiresAtMs }
        val updated = next.copy(
            activeAnnouncement = preservedAnnouncement,
            version = maxOf(next.version, current.version + 1L),
        )
        stateRef.set(updated)
        broadcastSse("state", updated.toJson(now))
    }

    fun announceCall(
        ticketCode: String,
        subQueueName: String? = null,
        calledByIdentity: String? = null,
        counterName: String? = null,
        durationMs: Long = TvBoardCallAnnouncement.DEFAULT_DURATION_MS,
        hasVoiceAudio: Boolean = false,
        announcedAtMs: Long = clockMs(),
    ): TvBoardCallAnnouncement {
        val now = announcedAtMs
        val safeDuration = durationMs.coerceIn(1_000L, 30_000L)
        val announcement = TvBoardCallAnnouncement(
            ticketCode = ticketCode,
            subQueueName = subQueueName,
            calledByIdentity = calledByIdentity,
            counterName = counterName,
            durationMs = safeDuration,
            announcedAtMs = now,
            expiresAtMs = now + safeDuration,
            hasVoiceAudio = hasVoiceAudio,
        )
        val prev = stateRef.get()
        val updated = prev.copy(
            nowServingCode = ticketCode,
            nowServingSubQueue = subQueueName ?: prev.nowServingSubQueue,
            calledByIdentity = calledByIdentity ?: prev.calledByIdentity,
            activeAnnouncement = announcement,
            version = prev.version + 1L,
        )
        stateRef.set(updated)
        broadcastSse("call_announcement", announcement.toJson())
        broadcastSse("state", updated.toJson(now))
        return announcement
    }

    private fun acceptLoop(ss: ServerSocket) {
        while (running.get() && !ss.isClosed) {
            val socket = try {
                ss.accept()
            } catch (_: SocketException) {
                break
            } catch (_: IOException) {
                if (!running.get()) break
                continue
            }
            val exec = clientExecutor
            if (exec == null || exec.isShutdown) {
                closeQuietly(socket)
                break
            }
            if (!connectionSlots.tryAcquire()) {
                rejectBusySocket(socket)
                continue
            }
            try {
                exec.execute {
                    try {
                        handleConnection(socket)
                    } finally {
                        connectionSlots.release()
                    }
                }
            } catch (_: RejectedExecutionException) {
                connectionSlots.release()
                rejectBusySocket(socket)
            }
        }
    }

    private fun handleConnection(socket: Socket) {
        var keepOpenForSse = false
        try {
            socket.tcpNoDelay = true
            val rawHeaders = readHeadersWithDeadline(socket) ?: return

            val lines = rawHeaders.split("\r\n")
            val requestLine = lines.firstOrNull()?.trim().orEmpty()
            val parts = requestLine.split(' ')
            if (parts.size < 3 || !parts[2].startsWith("HTTP/1.")) {
                sendText(socket.getOutputStream(), 400, "Bad Request", "Bad Request")
                return
            }

            val method = parts[0]
            val rawTarget = parts[1]

            // Gate 1: GET-only.
            if (method != "GET") {
                sendText(
                    socket.getOutputStream(),
                    405,
                    "Method Not Allowed",
                    "Method Not Allowed",
                    extraHeaders = listOf("Allow: GET"),
                )
                return
            }

            // Parse Host headers (reject missing, duplicate, or mismatched -> DNS rebinding defense).
            val hostHeaders = ArrayList<String>(1)
            for (i in 1 until lines.size) {
                val line = lines[i]
                if (line.isEmpty()) continue
                val colon = line.indexOf(':')
                if (colon <= 0) continue
                val name = line.substring(0, colon).trim()
                if (name.equals("Host", ignoreCase = true)) {
                    hostHeaders.add(line.substring(colon + 1).trim())
                }
            }
            val expectedHost = "$boundIp:$boundPort"
            if (hostHeaders.size != 1 || !hostHeaders[0].equals(expectedHost, ignoreCase = true)) {
                sendText(socket.getOutputStream(), 403, "Forbidden", "Forbidden")
                return
            }

            // Gate 2: Exclusively `/board/<token>/...` with constant-time token compare.
            val pathOnly = rawTarget.substringBefore('?').substringBefore('#')
            if (!pathOnly.startsWith("/board/")) {
                sendText(socket.getOutputStream(), 404, "Not Found", "Not Found")
                return
            }
            val afterPrefix = pathOnly.removePrefix("/board/")
            val slashIdx = afterPrefix.indexOf('/')
            if (slashIdx <= 0) {
                sendText(socket.getOutputStream(), 404, "Not Found", "Not Found")
                return
            }
            val candidateToken = afterPrefix.substring(0, slashIdx)
            val candidateBytes = candidateToken.toByteArray(Charsets.UTF_8)
            if (!MessageDigest.isEqual(candidateBytes, tokenBytes)) {
                sendText(socket.getOutputStream(), 404, "Not Found", "Not Found")
                return
            }
            val route = afterPrefix.substring(slashIdx + 1)

            // Gate 3: Allowlisted routes only.
            val out = socket.getOutputStream()
            when (route) {
                "" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "text/html; charset=utf-8",
                    TvBoardAssets.INDEX_HTML.toByteArray(Charsets.UTF_8),
                    socket = socket,
                )
                "board.js" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "application/javascript; charset=utf-8",
                    TvBoardAssets.BOARD_JS.toByteArray(Charsets.UTF_8),
                    socket = socket,
                )
                "board.css" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "text/css; charset=utf-8",
                    TvBoardAssets.BOARD_CSS.toByteArray(Charsets.UTF_8),
                    socket = socket,
                )
                "state" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "application/json; charset=utf-8",
                    stateRef.get().toJson(clockMs()).toByteArray(Charsets.UTF_8),
                    socket = socket,
                )
                "qr.svg" -> {
                    val joinUrl = stateRef.get().joinUrl
                    if (joinUrl.isBlank()) {
                        sendText(out, 404, "Not Found", "No QR payload")
                    } else {
                        val svg = QrCodeMatrix.renderSvg(joinUrl, sizePx = 280, fgHex = "#10201A", margin = 4, rounded = true)
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "image/svg+xml; charset=utf-8",
                            svg.toByteArray(Charsets.UTF_8),
                            socket = socket,
                        )
                    }
                }
                "chime.mp3" -> {
                    val audio = chimeMp3Bytes
                    if (audio == null || audio.isEmpty()) {
                        sendText(out, 404, "Not Found", "No chime asset")
                    } else {
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "audio/mpeg",
                            audio,
                            socket = socket,
                        )
                    }
                }
                "voice.wav" -> {
                    val voiceAudio = voiceWavRef.get()?.second
                    if (voiceAudio == null || voiceAudio.isEmpty()) {
                        sendText(out, 404, "Not Found", "No voice audio")
                    } else {
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "audio/wav",
                            voiceAudio,
                            socket = socket,
                        )
                    }
                }
                in ALLOWED_FONT_ROUTES -> {
                    val fontBytes = fontAssets[route]
                    if (fontBytes == null || fontBytes.isEmpty()) {
                        sendText(out, 404, "Not Found", "Font asset unavailable")
                    } else {
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "font/woff2",
                            fontBytes,
                            socket = socket,
                        )
                    }
                }
                in ALLOWED_MEDIA_ROUTES -> {
                    val fileName = route.removePrefix("media/")
                    val bytes = mediaAssetProvider?.invoke(fileName)
                    if (bytes == null || bytes.isEmpty()) {
                        sendText(out, 404, "Not Found", "Media asset unavailable")
                    } else {
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "image/webp",
                            bytes,
                            socket = socket,
                        )
                    }
                }
                "events" -> {
                    keepOpenForSse = true
                    serveSseStream(socket)
                }
                else -> {
                    val imgMatch = SHOP_IMAGE_ROUTE_RE.matchEntire(route)
                    if (imgMatch != null) {
                        val slot = imgMatch.groupValues[1]
                        val entry = synchronized(shopImagesLock) { shopImages[slot] }
                        if (entry == null) {
                            sendText(out, 404, "Not Found", "Not Found")
                        } else {
                            sendBytes(
                                out,
                                200,
                                "OK",
                                entry.first,
                                entry.second,
                                socket = socket,
                            )
                        }
                    } else {
                        sendText(out, 404, "Not Found", "Not Found")
                    }
                }
            }
        } catch (_: IOException) {
            // Client disconnected or timed out.
        } finally {
            if (!keepOpenForSse) {
                closeQuietly(socket)
            }
        }
    }

    /**
     * Reads HTTP request line + headers enforcing:
     * - Hard total deadline of [headerDeadlineMs] from `accept()` (Slowloris protection)
     * - Hard size cap of [maxHeaderBytes] (`<= 4 KiB` -> `431`)
     */
    private fun readHeadersWithDeadline(socket: Socket): String? {
        val deadlineNs = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(headerDeadlineMs)
        val input = socket.getInputStream()
        val buf = ByteArrayOutputStream(512)
        var prev3 = -1
        var prev2 = -1
        var prev1 = -1

        while (true) {
            val remainingMs = TimeUnit.NANOSECONDS.toMillis(deadlineNs - System.nanoTime())
            if (remainingMs <= 0L) {
                trySendError(socket, 408, "Request Timeout", "Request Timeout")
                return null
            }
            socket.soTimeout = remainingMs.coerceIn(1L, headerDeadlineMs).toInt()
            val b = try {
                input.read()
            } catch (_: SocketTimeoutException) {
                trySendError(socket, 408, "Request Timeout", "Request Timeout")
                return null
            }
            if (b == -1) return null

            if (buf.size() >= maxHeaderBytes) {
                trySendError(socket, 431, "Request Header Fields Too Large", "Headers too large")
                return null
            }

            buf.write(b)

            // Match CRLF CRLF or LF LF terminator.
            if ((prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) ||
                (prev1 == '\n'.code && b == '\n'.code)
            ) {
                val raw = buf.toString(Charsets.ISO_8859_1.name())
                return raw.replace("\r\n", "\n").replace("\n", "\r\n")
            }

            prev3 = prev2
            prev2 = prev1
            prev1 = b
        }
    }

    private fun serveSseStream(socket: Socket) {
        val clientIp = socket.inetAddress?.hostAddress ?: "unknown"
        val client: SseClient

        // D2: Reserve slot under sseLock WITHOUT adding to sseClients yet,
        // so concurrent broadcastSse calls cannot emit frames before HTTP 200 OK headers.
        synchronized(sseLock) {
            val ipCount = sseCountByIp[clientIp] ?: 0
            if (activeSseTotal >= maxSseTotal || ipCount >= maxSsePerIp) {
                trySendError(socket, 503, "Service Unavailable", "Too many TV Board streams")
                closeQuietly(socket)
                return
            }
            client = SseClient(
                clientIp = clientIp,
                socket = socket,
                out = BufferedOutputStream(socket.getOutputStream()),
                queueCapacity = sseQueueCapacity.coerceAtLeast(1),
                ownerThread = Thread.currentThread(),
            )
            allSseClients.add(client)
            sseCountByIp[clientIp] = ipCount + 1
            activeSseTotal += 1
        }

        try {
            socket.soTimeout = 0
            val header = buildString {
                append("HTTP/1.1 200 OK\r\n")
                append("Content-Type: text/event-stream; charset=utf-8\r\n")
                append("Connection: keep-alive\r\n")
                append("X-Accel-Buffering: no\r\n")
                appendSecurityHeaders(this)
                append("\r\n")
            }
            writeWithWatchdog(client, header.toByteArray(Charsets.UTF_8))
            // Immediately emit initial snapshot before joining broadcast fan-out.
            val initialEvent = formatSseEvent("state", stateRef.get().toJson(clockMs()))
            writeWithWatchdog(client, initialEvent)

            // Only register for broadcast AFTER HTTP 200 OK headers + initial state are flushed.
            val registered = synchronized(sseLock) {
                if (running.get() && !client.closed.get() && !socket.isClosed) {
                    sseClients.add(client)
                    true
                } else {
                    false
                }
            }
            if (!registered) return

            while (running.get() && !client.closed.get() && !socket.isClosed) {
                val frame = client.pollNext(keepaliveIntervalMs)
                if (!running.get() || client.closed.get() || socket.isClosed) break
                writeWithWatchdog(client, frame ?: KEEPALIVE_BYTES)
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        } catch (_: IOException) {
            // Normal TV disconnect or write-stall watchdog termination.
        } finally {
            client.clearOwnerThread()
            releaseSseClient(client)
            client.close()
        }
    }

    private fun writeWithWatchdog(client: SseClient, bytes: ByteArray) {
        writeWithWatchdog(onTimeout = { client.close() }) {
            client.writeRaw(bytes)
        }
    }

    private fun writeWithWatchdog(onTimeout: () -> Unit, writeAction: () -> Unit) {
        val watchdog = writeWatchdog
        val timeoutTask = if (watchdog != null && !watchdog.isShutdown && sseWriteTimeoutMs > 0L) {
            try {
                watchdog.schedule(
                    onTimeout,
                    sseWriteTimeoutMs,
                    TimeUnit.MILLISECONDS,
                )
            } catch (_: RejectedExecutionException) {
                null
            }
        } else {
            null
        }
        try {
            writeAction()
        } finally {
            timeoutTask?.cancel(false)
        }
    }

    private fun detachFromBroadcast(client: SseClient) {
        sseClients.remove(client)
    }

    private fun releaseSseClient(client: SseClient) {
        synchronized(sseLock) {
            sseClients.remove(client)
            allSseClients.remove(client)
            if (client.slotReleased.compareAndSet(false, true)) {
                activeSseTotal = (activeSseTotal - 1).coerceAtLeast(0)
                val current = sseCountByIp[client.clientIp] ?: 1
                if (current <= 1) {
                    sseCountByIp.remove(client.clientIp)
                } else {
                    sseCountByIp[client.clientIp] = current - 1
                }
            }
        }
    }

    private fun broadcastSse(eventName: String, jsonPayload: String) {
        val frame = formatSseEvent(eventName, jsonPayload)
        for (client in sseClients) {
            if (!client.enqueue(frame)) {
                detachFromBroadcast(client)
                client.close()
            }
        }
    }

    private fun formatSseEvent(eventName: String, jsonPayload: String): ByteArray {
        val cleanData = jsonPayload.replace("\r", "").replace("\n", "")
        return "event: $eventName\ndata: $cleanData\n\n".toByteArray(Charsets.UTF_8)
    }

    private fun rejectBusySocket(socket: Socket) {
        try {
            socket.soTimeout = BUSY_REJECT_TIMEOUT_MS
            sendText(socket.getOutputStream(), 503, "Service Unavailable", "Server busy")
            try {
                socket.shutdownOutput()
                val input = socket.getInputStream()
                val drainBuf = ByteArray(512)
                while (input.available() > 0) {
                    if (input.read(drainBuf) <= 0) break
                }
            } catch (_: IOException) {
                // Ignore half-close/drain errors on dying sockets.
            }
        } catch (_: IOException) {
            // Ignore write errors during LAN flood rejection.
        } finally {
            closeQuietly(socket)
        }
    }

    private fun trySendError(socket: Socket, status: Int, reason: String, body: String) {
        try {
            sendText(socket.getOutputStream(), status, reason, body)
        } catch (_: IOException) {
            // Ignore write errors on dying sockets.
        }
    }

    private fun sendText(
        out: OutputStream,
        status: Int,
        reason: String,
        body: String,
        extraHeaders: List<String> = emptyList(),
    ) {
        sendBytes(out, status, reason, "text/plain; charset=utf-8", body.toByteArray(Charsets.UTF_8), extraHeaders)
    }

    private fun sendBytes(
        out: OutputStream,
        status: Int,
        reason: String,
        contentType: String,
        body: ByteArray,
        extraHeaders: List<String> = emptyList(),
        socket: Socket? = null,
    ) {
        val header = buildString {
            append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
            append("Content-Type: ").append(contentType).append("\r\n")
            append("Content-Length: ").append(body.size).append("\r\n")
            append("Connection: close\r\n")
            appendSecurityHeaders(this)
            for (h in extraHeaders) {
                append(h).append("\r\n")
            }
            append("\r\n")
        }
        val headerBytes = header.toByteArray(Charsets.US_ASCII)
        if (socket != null && body.size > LARGE_BODY_WATCHDOG_BYTES) {
            writeWithWatchdog(onTimeout = { closeQuietly(socket) }) {
                out.write(headerBytes)
                out.write(body)
                out.flush()
            }
        } else {
            out.write(headerBytes)
            out.write(body)
            out.flush()
        }
    }

    private fun appendSecurityHeaders(sb: StringBuilder) {
        sb.append("Content-Security-Policy: ").append(CSP_HEADER).append("\r\n")
        sb.append("X-Content-Type-Options: nosniff\r\n")
        sb.append("Cache-Control: no-store\r\n")
        sb.append("Referrer-Policy: no-referrer\r\n")
    }

    private fun closeQuietly(socket: Socket) {
        try {
            socket.close()
        } catch (_: Exception) {
            // Ignore.
        }
    }

    private class SseClient(
        val clientIp: String,
        private val socket: Socket,
        private val out: BufferedOutputStream,
        queueCapacity: Int,
        @Volatile private var ownerThread: Thread? = null,
    ) {
        val closed = AtomicBoolean(false)
        val slotReleased = AtomicBoolean(false)
        private val writeLock = Any()
        private val threadLock = Any()
        private val outboundQueue = ArrayBlockingQueue<ByteArray>(queueCapacity)

        fun enqueue(frame: ByteArray): Boolean {
            if (closed.get()) return false
            return outboundQueue.offer(frame)
        }

        fun pollNext(timeoutMs: Long): ByteArray? {
            if (closed.get()) return null
            return outboundQueue.poll(timeoutMs, TimeUnit.MILLISECONDS)
        }

        fun clearOwnerThread() {
            synchronized(threadLock) {
                ownerThread = null
            }
        }

        fun writeRaw(bytes: ByteArray) {
            if (closed.get()) throw IOException("SSE client closed")
            synchronized(writeLock) {
                out.write(bytes)
                out.flush()
            }
        }

        fun close() {
            if (!closed.compareAndSet(false, true)) return
            outboundQueue.clear()
            try {
                socket.close()
            } catch (_: Exception) {
                // Ignore.
            }
            val t = synchronized(threadLock) { ownerThread }
            if (t != null && t !== Thread.currentThread()) {
                t.interrupt()
            }
        }
    }

    companion object {
        val DEFAULT_PORT_RANGE: IntRange = 2000..2010
        const val DEFAULT_HEADER_DEADLINE_MS: Long = 5_000L
        const val MAX_HEADER_BYTES: Int = 4096
        const val MAX_SSE_TOTAL: Int = 5
        const val MAX_SSE_PER_IP: Int = 1
        const val DEFAULT_MAX_CONNECTIONS: Int = 16
        const val DEFAULT_SSE_QUEUE_CAPACITY: Int = 32
        const val DEFAULT_SSE_WRITE_TIMEOUT_MS: Long = 5_000L
        const val DEFAULT_KEEPALIVE_INTERVAL_MS: Long = 15_000L
        private const val BUSY_REJECT_TIMEOUT_MS: Int = 250
        private const val LARGE_BODY_WATCHDOG_BYTES: Int = 64 * 1024
        val ALLOWED_FONT_ROUTES: Set<String> = setOf(
            "fonts/cairo-ar-600.woff2",
            "fonts/cairo-ar-700.woff2",
            "fonts/cairo-ar-800.woff2",
            "fonts/cairo-lat-700.woff2",
            "fonts/cairo-lat-800.woff2",
            "fonts/barlow-condensed-900.woff2",
        )
        private val LIBRARY_BUSINESSES = listOf("cafe", "restaurant", "clinic", "salon", "office", "retail")
        val ALLOWED_MEDIA_ROUTES: Set<String> = buildSet {
            for (biz in LIBRARY_BUSINESSES) {
                for (i in 0..11) {
                    add("media/c_${biz}${i}.webp")
                    add("media/m_${biz}${i}.webp")
                }
            }
        }
        private val SHOP_IMAGE_ROUTE_RE = Regex("^img/([0-9a-f]{12})$")
        const val MAX_SHOP_IMAGES: Int = 16
        const val MAX_SHOP_IMAGE_BYTES: Int = 2 * 1024 * 1024
        const val CSP_HEADER: String =
            "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"

        private val KEEPALIVE_BYTES = ": keepalive\n\n".toByteArray(Charsets.UTF_8)
        private val secureRandom = SecureRandom()

        /** Generates a cryptographically random 24-byte (192-bit) URL-safe session token. */
        fun generateSessionToken(): String {
            val bytes = ByteArray(24)
            secureRandom.nextBytes(bytes)
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        }

        /** Discovers active RFC1918 Wi-Fi / LAN IPv4 addresses on the device. */
        fun discoverLanIpv4Addresses(): List<Inet4Address> {
            val preferred = ArrayList<Inet4Address>()
            val secondary = ArrayList<Inet4Address>()
            val interfaces = try {
                NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            } catch (_: Exception) {
                return emptyList()
            }

            for (nif in Collections.list(interfaces)) {
                val up = try {
                    nif.isUp && !nif.isLoopback && !nif.isVirtual
                } catch (_: Exception) {
                    false
                }
                if (!up) continue
                val name = nif.name?.lowercase().orEmpty()
                if (name.startsWith("tun") || name.startsWith("ppp") || name.startsWith("rmnet") || name.startsWith("ccmni")) {
                    continue
                }
                val isWifiLike = name.startsWith("wlan") || name.startsWith("wifi") || name.startsWith("ap") || name.startsWith("eth")
                for (addr in Collections.list(nif.inetAddresses)) {
                    if (addr is Inet4Address && addr.isSiteLocalAddress && !addr.isLoopbackAddress && !addr.isLinkLocalAddress) {
                        if (isWifiLike) preferred.add(addr) else secondary.add(addr)
                    }
                }
            }
            return preferred + secondary
        }
    }
}
