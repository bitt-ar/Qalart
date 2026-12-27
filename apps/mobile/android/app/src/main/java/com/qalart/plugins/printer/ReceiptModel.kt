package com.qalart.plugins.printer

enum class PosterSize(val wireValue: String, val widthPt: Int, val heightPt: Int) {
    A4("a4", 595, 842),
    A5("a5", 420, 595),
    TABLE_TENT("table_tent", 420, 595);

    companion object {
        fun fromWire(raw: String?): PosterSize = when (raw?.trim()?.lowercase()) {
            "a4" -> A4
            "table_tent", "tent" -> TABLE_TENT
            else -> A5
        }
    }
}

data class ReceiptLineItem(
    val name: String,
    val qty: Int,
    val unitPriceText: String,
    val lineTotalText: String,
    val variantLabel: String? = null,
)

data class ReceiptDocument(
    val storeName: String,
    val storePhone: String? = null,
    val storeAddress: String? = null,
    val queueName: String? = null,
    val subQueueName: String? = null,
    val ticketCode: String,
    val guestName: String? = null,
    val timestampText: String,
    val items: List<ReceiptLineItem> = emptyList(),
    val subtotalText: String? = null,
    val totalText: String? = null,
    val footer: String? = null,
    val locale: String = "en",
    val isTestPrint: Boolean = false,
) {
    val isRtl: Boolean
        get() = isRtlLocale(locale)

    companion object {
        fun isRtlLocale(locale: String?): Boolean =
            locale?.trim()?.lowercase()?.startsWith("ar") == true

        fun sanitize(raw: String?, maxLen: Int, allowNewlines: Boolean = false): String {
            if (raw.isNullOrEmpty()) return ""
            val sb = StringBuilder(minOf(raw.length, maxLen))
            for (ch in raw) {
                if (sb.length >= maxLen) break
                when {
                    ch == '\n' && allowNewlines -> sb.append(ch)
                    ch == '\r' || ch == '\t' -> sb.append(' ')
                    ch.code < 0x20 || ch.code == 0x7F -> continue
                    else -> sb.append(ch)
                }
            }
            return sb.toString().trim()
        }

        fun containsArabic(text: String): Boolean =
            text.any { it in '\u0600'..'\u06FF' || it in '\u0750'..'\u077F' || it in '\u08A0'..'\u08FF' }
    }
}

data class QrPosterDocument(
    val storeName: String,
    val queueName: String,
    val code: String,
    val joinPayload: String,
    val size: PosterSize,
    val locale: String = "en",
) {
    val isRtl: Boolean
        get() = ReceiptDocument.isRtlLocale(locale)
}
