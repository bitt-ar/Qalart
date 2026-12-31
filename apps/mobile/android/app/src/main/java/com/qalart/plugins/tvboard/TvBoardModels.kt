package com.qalart.plugins.tvboard

/**
 * Pure-JVM data models and safe JSON serializer for the local Wi-Fi TV Board HTTP/SSE server.
 */
object TvBoardJson {
    fun quote(raw: String?): String {
        val value = raw.orEmpty()
        val sb = StringBuilder(value.length + 2)
        sb.append('"')
        for (ch in value) {
            when (ch) {
                '\\' -> sb.append("\\\\")
                '"' -> sb.append("\\\"")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                '<' -> sb.append("\\u003c")
                '>' -> sb.append("\\u003e")
                else -> {
                    if (ch.code < 0x20) {
                        sb.append(String.format("\\u%04x", ch.code))
                    } else {
                        sb.append(ch)
                    }
                }
            }
        }
        sb.append('"')
        return sb.toString()
    }

    fun nullableQuote(raw: String?): String = if (raw.isNullOrBlank()) "null" else quote(raw)
}

data class TvBoardWaitingEntry(
    val ticketCode: String,
    val guestName: String = "",
    val subQueueName: String? = null,
    val status: String = "waiting",
    val colorKey: String? = null,
    val texture: String? = null,
    val cutout: String? = null,
    val framed: Boolean = false,
    val fallbackCutout: String? = null,
) {
    fun toJson(): String = buildString {
        append('{')
        append("\"ticketCode\":").append(TvBoardJson.quote(ticketCode)).append(',')
        append("\"guestName\":").append(TvBoardJson.quote(guestName)).append(',')
        append("\"subQueueName\":").append(TvBoardJson.nullableQuote(subQueueName)).append(',')
        append("\"status\":").append(TvBoardJson.quote(status)).append(',')
        append("\"colorKey\":").append(TvBoardJson.nullableQuote(colorKey)).append(',')
        append("\"texture\":").append(TvBoardJson.nullableQuote(texture)).append(',')
        append("\"cutout\":").append(TvBoardJson.nullableQuote(cutout)).append(',')
        append("\"framed\":").append(framed).append(',')
        append("\"fallbackCutout\":").append(TvBoardJson.nullableQuote(fallbackCutout))
        append('}')
    }
}

data class TvBoardCallAnnouncement(
    val ticketCode: String,
    val subQueueName: String? = null,
    val calledByIdentity: String? = null,
    val counterName: String? = null,
    val durationMs: Long = DEFAULT_DURATION_MS,
    val announcedAtMs: Long,
    val expiresAtMs: Long = announcedAtMs + durationMs,
    val hasVoiceAudio: Boolean = false,
) {
    fun toJson(): String = buildString {
        append('{')
        append("\"ticketCode\":").append(TvBoardJson.quote(ticketCode)).append(',')
        append("\"subQueueName\":").append(TvBoardJson.nullableQuote(subQueueName)).append(',')
        append("\"calledByIdentity\":").append(TvBoardJson.nullableQuote(calledByIdentity)).append(',')
        append("\"counterName\":").append(TvBoardJson.nullableQuote(counterName)).append(',')
        append("\"durationMs\":").append(durationMs).append(',')
        append("\"announcedAtMs\":").append(announcedAtMs).append(',')
        append("\"expiresAtMs\":").append(expiresAtMs).append(',')
        append("\"hasVoiceAudio\":").append(hasVoiceAudio)
        append('}')
    }

    companion object {
        const val DEFAULT_DURATION_MS = 10_000L
    }
}

data class TvBoardState(
    val storeName: String = "Qalart",
    val queueName: String = "",
    val queueCode: String = "",
    val joinUrl: String = "",
    val locale: String = "en",
    val isOffline: Boolean = false,
    val isPaused: Boolean = false,
    val voiceEnabled: Boolean = true,
    val standardMode: Boolean = false,
    val nowServingCode: String? = null,
    val nowServingGuest: String? = null,
    val nowServingSubQueue: String? = null,
    val nowServingColorKey: String? = null,
    val nowServingTexture: String? = null,
    val nowServingCutout: String? = null,
    val nowServingFramed: Boolean = false,
    val nowServingFallbackCutout: String? = null,
    val fallbackColorKey: String? = null,
    val fallbackTexture: String? = null,
    val fallbackCutout: String? = null,
    val fallbackFramed: Boolean = false,
    val fallbackFallbackCutout: String? = null,
    val calledByIdentity: String? = null,
    val waitingList: List<TvBoardWaitingEntry> = emptyList(),
    val activeAnnouncement: TvBoardCallAnnouncement? = null,
    val version: Long = 0L,
) {
    fun toJson(nowMs: Long): String {
        val liveAnnouncement = activeAnnouncement?.takeIf { nowMs < it.expiresAtMs }
        return buildString {
            append('{')
            append("\"storeName\":").append(TvBoardJson.quote(storeName)).append(',')
            append("\"queueName\":").append(TvBoardJson.quote(queueName)).append(',')
            append("\"queueCode\":").append(TvBoardJson.quote(queueCode)).append(',')
            append("\"joinUrl\":").append(TvBoardJson.quote(joinUrl)).append(',')
            append("\"locale\":").append(TvBoardJson.quote(locale)).append(',')
            append("\"isOffline\":").append(isOffline).append(',')
            append("\"isPaused\":").append(isPaused).append(',')
            append("\"voiceEnabled\":").append(voiceEnabled).append(',')
            append("\"standardMode\":").append(standardMode).append(',')
            append("\"nowServingCode\":").append(TvBoardJson.nullableQuote(nowServingCode)).append(',')
            append("\"nowServingGuest\":").append(TvBoardJson.nullableQuote(nowServingGuest)).append(',')
            append("\"nowServingSubQueue\":").append(TvBoardJson.nullableQuote(nowServingSubQueue)).append(',')
            append("\"nowServingColorKey\":").append(TvBoardJson.nullableQuote(nowServingColorKey)).append(',')
            append("\"nowServingTexture\":").append(TvBoardJson.nullableQuote(nowServingTexture)).append(',')
            append("\"nowServingCutout\":").append(TvBoardJson.nullableQuote(nowServingCutout)).append(',')
            append("\"nowServingFramed\":").append(nowServingFramed).append(',')
            append("\"nowServingFallbackCutout\":").append(TvBoardJson.nullableQuote(nowServingFallbackCutout)).append(',')
            append("\"fallbackColorKey\":").append(TvBoardJson.nullableQuote(fallbackColorKey)).append(',')
            append("\"fallbackTexture\":").append(TvBoardJson.nullableQuote(fallbackTexture)).append(',')
            append("\"fallbackCutout\":").append(TvBoardJson.nullableQuote(fallbackCutout)).append(',')
            append("\"fallbackFramed\":").append(fallbackFramed).append(',')
            append("\"fallbackFallbackCutout\":").append(TvBoardJson.nullableQuote(fallbackFallbackCutout)).append(',')
            append("\"calledByIdentity\":").append(TvBoardJson.nullableQuote(calledByIdentity)).append(',')
            append("\"waitingList\":[")
            waitingList.forEachIndexed { idx, entry ->
                if (idx > 0) append(',')
                append(entry.toJson())
            }
            append("],")
            append("\"activeAnnouncement\":").append(liveAnnouncement?.toJson() ?: "null").append(',')
            append("\"serverTimeMs\":").append(nowMs).append(',')
            append("\"version\":").append(version)
            append('}')
        }
    }
}
