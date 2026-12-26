package com.qalart.plugins.alerts

import com.qalart.BuildConfig
import java.net.URI
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/**
 * Pins SSE and En Route API URLs strictly to `BuildConfig.QALART_API_BASE_URL`.
 * NEVER accepts raw URLs or host overrides from JavaScript payloads.
 */
object AlertHostConfig {
    private val SAFE_TICKET_ID_RE = Regex("^[A-Za-z0-9_-]{3,80}$")
    private val LOCAL_DEV_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

    fun resolvePinnedBaseUrl(configured: String? = BuildConfig.QALART_API_BASE_URL): String? {
        val trimmed = configured?.trim()?.trimEnd('/') ?: return null
        if (trimmed.isEmpty()) return null
        return try {
            val uri = URI(trimmed)
            val scheme = uri.scheme?.lowercase() ?: return null
            val host = uri.host?.lowercase() ?: return null
            if (host.isEmpty()) return null
            if (scheme == "https") {
                trimmed
            } else if (scheme == "http" && host in LOCAL_DEV_HOSTS) {
                trimmed
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    fun isValidTicketId(ticketId: String?): Boolean =
        ticketId != null && SAFE_TICKET_ID_RE.matches(ticketId)

    fun buildTicketStreamUrl(
        ticketId: String,
        configured: String? = BuildConfig.QALART_API_BASE_URL,
    ): String? {
        if (!isValidTicketId(ticketId)) return null
        val base = resolvePinnedBaseUrl(configured) ?: return null
        val encoded = URLEncoder.encode(ticketId, StandardCharsets.UTF_8.name())
        return "$base/v2/stream/tickets/$encoded"
    }

    fun buildEnRouteUrl(
        ticketId: String,
        configured: String? = BuildConfig.QALART_API_BASE_URL,
    ): String? {
        if (!isValidTicketId(ticketId)) return null
        val base = resolvePinnedBaseUrl(configured) ?: return null
        val encoded = URLEncoder.encode(ticketId, StandardCharsets.UTF_8.name())
        return "$base/api/tickets/$encoded/en-route"
    }

    /**
     * Rejects any attempt by callers to supply a dynamic URL override.
     */
    fun isJsUrlOverrideAllowed(rawUrl: String?): Boolean =
        rawUrl.isNullOrBlank()
}
