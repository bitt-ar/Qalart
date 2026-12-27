package com.qalart.plugins.printer

import java.io.IOException
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Hardened SSRF guard and write-only TCP transport for local ESC/POS thermal printers.
 *
 * Security invariants:
 * - Resolves EVERY [InetAddress] returned for the supplied host.
 * - Rejects whitespace, control chars, URL syntax, IPv6/IPv6-mapped addresses, and
 *   decimal/octal/hex obfuscated IPv4 literals (e.g. `2130706433`, `0177.0.0.1`, `0x7f.0.0.1`).
 * - Permits STRICTLY RFC1918 site-local IPv4 addresses (`10.0.0.0/8`, `172.16.0.0/12`,
 *   `192.168.0.0/16`) with `!isLoopbackAddress && !isLinkLocalAddress && !isMulticastAddress
 *   && !isAnyLocalAddress`.
 * - Enforces port bounds `1..65535` (default `9100`).
 * - Uses a write-only TCP socket with `5s` connect timeout and `15s` hard total job deadline.
 *   Never reads untrusted response bytes back from the printer socket.
 */
object PrinterNetworkGuard {
    const val DEFAULT_PORT = 9100
    const val MIN_PORT = 1
    const val MAX_PORT = 65535
    const val CONNECT_TIMEOUT_MS = 5_000
    const val JOB_DEADLINE_MS = 15_000L
    private const val WRITE_CHUNK_BYTES = 4096

    private val STRICT_IPV4_RE = Regex("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$")
    private val DECIMAL_INT_RE = Regex("^\\d+$")
    private val HEX_INT_RE = Regex("^0[xX][0-9a-fA-F]+$")
    private val SHORT_NUMERIC_DOT_RE = Regex("^[0-9a-fA-FxX]+(\\.[0-9a-fA-FxX]+){1,3}$")
    private val SAFE_HOSTNAME_RE = Regex("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$")

    data class ValidatedPrinterTarget(
        val address: Inet4Address,
        val hostLiteral: String,
        val port: Int,
    )

    sealed class ValidationResult {
        data class Ok(val target: ValidatedPrinterTarget) : ValidationResult()
        data class Rejected(val reason: String) : ValidationResult()
    }

    fun validatePort(port: Int?): Int? {
        val candidate = port ?: DEFAULT_PORT
        return if (candidate in MIN_PORT..MAX_PORT) candidate else null
    }

    fun isRfc1918SiteLocalIpv4(addr: InetAddress): Boolean {
        if (addr !is Inet4Address) return false
        if (!addr.isSiteLocalAddress) return false
        if (addr.isLoopbackAddress) return false
        if (addr.isLinkLocalAddress) return false
        if (addr.isMulticastAddress) return false
        if (addr.isAnyLocalAddress) return false
        val b = addr.address
        if (b.size != 4) return false
        val b0 = b[0].toInt() and 0xFF
        val b1 = b[1].toInt() and 0xFF
        return b0 == 10 ||
            (b0 == 172 && b1 in 16..31) ||
            (b0 == 192 && b1 == 168)
    }

    fun validateAndResolve(
        rawHost: String?,
        rawPort: Int? = DEFAULT_PORT,
        resolver: (String) -> Array<InetAddress> = { InetAddress.getAllByName(it) },
    ): ValidationResult {
        val port = validatePort(rawPort)
            ?: return ValidationResult.Rejected("Printer port must be between $MIN_PORT and $MAX_PORT.")

        if (rawHost.isNullOrBlank()) {
            return ValidationResult.Rejected("Printer IP address is required.")
        }

        // Reject any control characters (newlines, tabs, NULs) before trimming.
        if (rawHost.any { it.code < 0x20 || it.code == 0x7F }) {
            return ValidationResult.Rejected("Printer host contains invalid control characters.")
        }

        val host = rawHost.trim()
        if (host.isEmpty() || host.length > 253) {
            return ValidationResult.Rejected("Invalid printer host length.")
        }

        // Reject any internal whitespace, control characters, URL syntax, or IPv6/port colons.
        for (ch in host) {
            if (ch.isWhitespace() || ch.code < 0x20 || ch.code == 0x7F) {
                return ValidationResult.Rejected("Printer host contains invalid whitespace or control characters.")
            }
            if (ch == ':' || ch == '/' || ch == '?' || ch == '#' || ch == '@' || ch == '[' || ch == ']' || ch == '\\') {
                return ValidationResult.Rejected("Printer host must be a plain IPv4 address (no URL or IPv6).")
            }
        }

        // Reject numeric-only decimal or hex integer encodings (e.g. 2130706433, 0x7f000001).
        if (DECIMAL_INT_RE.matches(host) || HEX_INT_RE.matches(host)) {
            return ValidationResult.Rejected("Obfuscated integer IP literals are not allowed.")
        }

        val strictIpv4Match = STRICT_IPV4_RE.matchEntire(host)
        if (strictIpv4Match != null) {
            for (i in 1..4) {
                val octet = strictIpv4Match.groupValues[i]
                // Reject octal / leading-zero obfuscation (e.g. 0177.0.0.1).
                if (octet.length > 1 && octet.startsWith('0')) {
                    return ValidationResult.Rejected("Leading zeros in IPv4 octets are not allowed.")
                }
                val num = octet.toIntOrNull()
                if (num == null || num !in 0..255) {
                    return ValidationResult.Rejected("IPv4 octet out of range.")
                }
            }
        } else {
            // Reject short/hex/octal dotted IP forms like 127.1 or 0x7f.0.0.1.
            if (SHORT_NUMERIC_DOT_RE.matches(host)) {
                return ValidationResult.Rejected("Obfuscated IPv4 notation is not allowed.")
            }
            if (!SAFE_HOSTNAME_RE.matches(host)) {
                return ValidationResult.Rejected("Invalid printer host syntax.")
            }
        }

        val resolved = try {
            resolver(host)
        } catch (_: Exception) {
            return ValidationResult.Rejected("Failed to resolve printer host.")
        }

        if (resolved.isEmpty()) {
            return ValidationResult.Rejected("Printer host resolved to no addresses.")
        }

        // EVERY resolved address must satisfy strict RFC1918 IPv4 constraints (blocks dual-stack/DNS rebinding).
        for (addr in resolved) {
            if (!isRfc1918SiteLocalIpv4(addr)) {
                return ValidationResult.Rejected("Only RFC1918 local Wi-Fi printer IPv4 addresses are allowed.")
            }
        }

        val pinned = resolved.first() as Inet4Address
        val canonicalIp = pinned.hostAddress
            ?: return ValidationResult.Rejected("Resolved printer address missing IP literal.")
        return ValidationResult.Ok(ValidatedPrinterTarget(pinned, canonicalIp, port))
    }

    /**
     * Opens a write-only TCP socket to the already-validated RFC1918 printer target,
     * streams all ESC/POS chunks within [jobDeadlineMs], and closes without ever reading.
     */
    fun sendWriteOnly(
        target: ValidatedPrinterTarget,
        chunks: List<ByteArray>,
        connectTimeoutMs: Int = CONNECT_TIMEOUT_MS,
        jobDeadlineMs: Long = JOB_DEADLINE_MS,
    ) {
        if (!isRfc1918SiteLocalIpv4(target.address)) {
            throw SecurityException("Refusing connection to non-RFC1918 address.")
        }
        val effectiveConnectMs = connectTimeoutMs.coerceIn(250, CONNECT_TIMEOUT_MS)
        val deadlineNs = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(jobDeadlineMs)
        val timedOut = AtomicBoolean(false)
        val socket = Socket()
        val watchdog = Executors.newSingleThreadScheduledExecutor { runnable ->
            Thread(runnable, "qalart-printer-deadline").apply { isDaemon = true }
        }
        val cancelTask = watchdog.schedule(
            {
                timedOut.set(true)
                try {
                    socket.close()
                } catch (_: Exception) {
                    // Best-effort abort.
                }
            },
            jobDeadlineMs,
            TimeUnit.MILLISECONDS,
        )

        try {
            val remainingBeforeConnect = remainingMs(deadlineNs)
            if (remainingBeforeConnect <= 0L) {
                throw IOException("Printer job deadline exceeded before connect.")
            }
            socket.tcpNoDelay = true
            socket.soTimeout = remainingBeforeConnect.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
            socket.connect(
                InetSocketAddress(target.address, target.port),
                minOf(effectiveConnectMs.toLong(), remainingBeforeConnect).toInt(),
            )
            val out = socket.getOutputStream()
            for (chunk in chunks) {
                var offset = 0
                while (offset < chunk.size) {
                    val left = remainingMs(deadlineNs)
                    if (left <= 0L || timedOut.get()) {
                        throw IOException("Printer job exceeded ${jobDeadlineMs}ms deadline.")
                    }
                    val count = minOf(WRITE_CHUNK_BYTES, chunk.size - offset)
                    out.write(chunk, offset, count)
                    offset += count
                }
            }
            if (remainingMs(deadlineNs) <= 0L || timedOut.get()) {
                throw IOException("Printer job exceeded ${jobDeadlineMs}ms deadline.")
            }
            out.flush()
            try {
                socket.shutdownOutput()
            } catch (_: Exception) {
                // Some printers drop connection immediately after final cut command.
            }
        } catch (e: IOException) {
            if (timedOut.get()) {
                throw IOException("Printer job exceeded ${jobDeadlineMs}ms deadline.", e)
            }
            throw e
        } finally {
            cancelTask.cancel(false)
            watchdog.shutdownNow()
            try {
                socket.close()
            } catch (_: Exception) {
                // Ignore close error.
            }
        }
    }

    private fun remainingMs(deadlineNs: Long): Long =
        TimeUnit.NANOSECONDS.toMillis(deadlineNs - System.nanoTime())
}
