package com.qalart.plugins.alerts

/**
 * Pure deduplication registry keyed on deterministic `"qalart_<ticketId>_<eventSeq>"` tags
 * plus Android `NotificationManager.activeNotifications` tags so FCM and FGS SSE never
 * chime twice for the same call event.
 */
class AlertDeduplicator(
    private val maxEntries: Int = 256,
) {
    private val seen = object : LinkedHashMap<String, Boolean>(maxEntries, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Boolean>?): Boolean {
            return size > maxEntries
        }
    }

    @Synchronized
    fun shouldDeliver(
        ticketId: String,
        eventSeq: Long,
        activeNotificationTags: Set<String> = emptySet(),
    ): Boolean {
        val tag = buildTag(ticketId, eventSeq)
        if (activeNotificationTags.contains(tag)) {
            seen[tag] = true
            return false
        }
        if (seen.containsKey(tag)) {
            return false
        }
        seen[tag] = true
        return true
    }

    @Synchronized
    fun markDelivered(ticketId: String, eventSeq: Long) {
        seen[buildTag(ticketId, eventSeq)] = true
    }

    @Synchronized
    fun hasSeen(ticketId: String, eventSeq: Long): Boolean =
        seen.containsKey(buildTag(ticketId, eventSeq))

    @Synchronized
    fun clear() {
        seen.clear()
    }

    companion object {
        /** Process-wide registry shared between FCM and the live tracking FGS. */
        val shared: AlertDeduplicator = AlertDeduplicator()

        fun buildTag(ticketId: String, eventSeq: Long): String =
            "qalart_${ticketId}_${eventSeq}"
    }
}
