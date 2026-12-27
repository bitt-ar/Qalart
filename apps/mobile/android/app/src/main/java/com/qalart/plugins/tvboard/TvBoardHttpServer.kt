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
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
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
 * - Connection caps: `<= 5` total concurrent SSE streams AND `<= 1` per client IP -> `503`.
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
    private val keepaliveIntervalMs: Long = DEFAULT_KEEPALIVE_INTERVAL_MS,
    private val clockMs: () -> Long = System::currentTimeMillis,
) {
    private val running = AtomicBoolean(false)
    private val stateRef = AtomicReference(TvBoardState())
    private val tokenBytes = sessionToken.toByteArray(Charsets.UTF_8)

    private var serverSocket: ServerSocket? = null
    private var acceptExecutor: ExecutorService? = null
    private var clientExecutor: ExecutorService? = null

    private val sseLock = Any()
    private val sseClients = CopyOnWriteArrayList<SseClient>()
    private val sseCountByIp = HashMap<String, Int>()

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

    fun currentSseCount(): Int = synchronized(sseLock) { sseClients.size }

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
        clientExecutor = Executors.newCachedThreadPool { r ->
            Thread(r, "qalart-tvboard-client").apply { isDaemon = true }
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
            val copy = ArrayList(sseClients)
            sseClients.clear()
            sseCountByIp.clear()
            copy
        }
        for (client in snapshotClients) {
            client.close()
        }

        acceptExecutor?.shutdownNow()
        clientExecutor?.shutdownNow()
        acceptExecutor = null
        clientExecutor = null
    }

    fun getState(): TvBoardState = stateRef.get()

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
    ): TvBoardCallAnnouncement {
        val now = clockMs()
        val safeDuration = durationMs.coerceIn(1_000L, 30_000L)
        val announcement = TvBoardCallAnnouncement(
            ticketCode = ticketCode,
            subQueueName = subQueueName,
            calledByIdentity = calledByIdentity,
            counterName = counterName,
            durationMs = safeDuration,
            announcedAtMs = now,
            expiresAtMs = now + safeDuration,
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
            exec.execute { handleConnection(socket) }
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
                )
                "board.js" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "application/javascript; charset=utf-8",
                    TvBoardAssets.BOARD_JS.toByteArray(Charsets.UTF_8),
                )
                "board.css" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "text/css; charset=utf-8",
                    TvBoardAssets.BOARD_CSS.toByteArray(Charsets.UTF_8),
                )
                "state" -> sendBytes(
                    out,
                    200,
                    "OK",
                    "application/json; charset=utf-8",
                    stateRef.get().toJson(clockMs()).toByteArray(Charsets.UTF_8),
                )
                "qr.svg" -> {
                    val joinUrl = stateRef.get().joinUrl
                    if (joinUrl.isBlank()) {
                        sendText(out, 404, "Not Found", "No QR payload")
                    } else {
                        val svg = QrCodeMatrix.renderSvg(joinUrl, sizePx = 280)
                        sendBytes(
                            out,
                            200,
                            "OK",
                            "image/svg+xml; charset=utf-8",
                            svg.toByteArray(Charsets.UTF_8),
                        )
                    }
                }
                "events" -> {
                    keepOpenForSse = true
                    serveSseStream(socket)
                }
                else -> sendText(out, 404, "Not Found", "Not Found")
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

        synchronized(sseLock) {
            val ipCount = sseCountByIp[clientIp] ?: 0
            if (sseClients.size >= maxSseTotal || ipCount >= maxSsePerIp) {
                trySendError(socket, 503, "Service Unavailable", "Too many TV Board streams")
                closeQuietly(socket)
                return
            }
            client = SseClient(clientIp, socket, BufferedOutputStream(socket.getOutputStream()))
            sseClients.add(client)
            sseCountByIp[clientIp] = ipCount + 1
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
            client.writeRaw(header.toByteArray(Charsets.UTF_8))
            // Immediately emit initial snapshot.
            val initialEvent = formatSseEvent("state", stateRef.get().toJson(clockMs()))
            client.writeRaw(initialEvent)

            while (running.get() && !client.closed.get() && !socket.isClosed) {
                Thread.sleep(keepaliveIntervalMs)
                if (!running.get() || client.closed.get() || socket.isClosed) break
                client.writeRaw(KEEPALIVE_BYTES)
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        } catch (_: IOException) {
            // Normal TV disconnect.
        } finally {
            removeSseClient(client)
            client.close()
        }
    }

    private fun removeSseClient(client: SseClient) {
        synchronized(sseLock) {
            if (sseClients.remove(client)) {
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
            try {
                client.writeRaw(frame)
            } catch (_: IOException) {
                removeSseClient(client)
                client.close()
            }
        }
    }

    private fun formatSseEvent(eventName: String, jsonPayload: String): ByteArray {
        val cleanData = jsonPayload.replace("\r", "").replace("\n", "")
        return "event: $eventName\ndata: $cleanData\n\n".toByteArray(Charsets.UTF_8)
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
        out.write(header.toByteArray(Charsets.US_ASCII))
        out.write(body)
        out.flush()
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
    ) {
        val closed = AtomicBoolean(false)
        private val writeLock = Any()

        fun writeRaw(bytes: ByteArray) {
            if (closed.get()) throw IOException("SSE client closed")
            synchronized(writeLock) {
                out.write(bytes)
                out.flush()
            }
        }

        fun close() {
            if (!closed.compareAndSet(false, true)) return
            try {
                socket.close()
            } catch (_: Exception) {
                // Ignore.
            }
        }
    }

    companion object {
        val DEFAULT_PORT_RANGE: IntRange = 2000..2010
        const val DEFAULT_HEADER_DEADLINE_MS: Long = 5_000L
        const val MAX_HEADER_BYTES: Int = 4096
        const val MAX_SSE_TOTAL: Int = 5
        const val MAX_SSE_PER_IP: Int = 1
        const val DEFAULT_KEEPALIVE_INTERVAL_MS: Long = 15_000L
        const val CSP_HEADER: String =
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"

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
