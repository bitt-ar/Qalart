package com.qalart.plugins

/**
 * Single strict join payload parser shared by camera QR scans and external join Intents.
 *
 * Security invariants (Issue #14 / Ticket #21):
 * - Enforces raw UTF-8 length <= 256 bytes.
 * - Performs ZERO URL pre-decoding (rejects `%`-encoded smuggling).
 * - Matches the entire string (`\A...\z`, rejecting trailing newlines/whitespace/control chars).
 * - Accepts `qalart://join?code=[A-Z0-9]{6,16}(?:&t=[A-Za-z0-9_-]{8,64})?` (legacy) and
 *   `https://qalart.quantomatter.uk/j/[A-Z0-9]{6,16}` only.
 * - Bare queue codes are manual-entry only and are rejected here for camera/deep-link flows.
 */
object JoinPayloadParser {
    const val MAX_PAYLOAD_BYTES: Int = 256

    private val JOIN_URI_REGEX =
        Regex("\\A(?:qalart://join\\?code=([A-Z0-9]{6,16})(?:&t=([A-Za-z0-9_-]{8,64}))?|https://qalart\\.quantomatter\\.uk/j/([A-Z0-9]{6,16}))\\z")

    data class ParsedJoinPayload(
        val code: String,
        val inviteToken: String?,
        val rawPayload: String,
    )

    @JvmStatic
    fun parseJoinPayload(raw: String?): ParsedJoinPayload? {
        if (raw.isNullOrEmpty()) return null

        val utf8ByteCount = raw.toByteArray(Charsets.UTF_8).size
        if (utf8ByteCount > MAX_PAYLOAD_BYTES) return null

        // Explicit reject for any ASCII control characters or '%' (no pre-decoding).
        for (ch in raw) {
            val codePoint = ch.code
            if (codePoint < 0x20 || codePoint == 0x7F || ch == '%') return null
        }

        val match = JOIN_URI_REGEX.matchEntire(raw) ?: return null
        val queueCode = match.groupValues.getOrNull(1)?.takeIf { it.isNotEmpty() }
            ?: match.groupValues.getOrNull(3)?.takeIf { it.isNotEmpty() }
            ?: return null
        val inviteToken = match.groupValues.getOrNull(2)?.takeIf { it.isNotEmpty() }

        return ParsedJoinPayload(
            code = queueCode,
            inviteToken = inviteToken,
            rawPayload = raw,
        )
    }
}
