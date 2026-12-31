package com.qalart.plugins.printer

import java.util.Base64
import kotlin.math.pow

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

enum class KitchenItemChange(val wireValue: String) {
    NONE("none"),
    ADDED("added"),
    REMOVED("removed"),
    CHANGED("changed");

    companion object {
        fun fromWire(raw: String?, qty: Int, previousQty: Int?): KitchenItemChange =
            when (raw?.trim()?.lowercase()) {
                "added" -> ADDED
                "removed" -> REMOVED
                "changed" -> CHANGED
                "none" -> NONE
                else -> when {
                    previousQty == null -> NONE
                    previousQty <= 0 && qty > 0 -> ADDED
                    previousQty > 0 && qty <= 0 -> REMOVED
                    previousQty != qty -> CHANGED
                    else -> NONE
                }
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
    /** `qalart://join?...` printed as a QR code at the end; null prints none. */
    val joinPayload: String? = null,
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

data class KitchenLineItem(
    val name: String,
    val qty: Int,
    val variantLabel: String? = null,
    val previousQty: Int? = null,
    val change: KitchenItemChange = KitchenItemChange.fromWire(null, qty, previousQty),
)

data class KitchenTicketDocument(
    val storeName: String,
    val queueName: String? = null,
    val subQueueName: String? = null,
    val ticketCode: String,
    val guestName: String? = null,
    val timestampText: String,
    val items: List<KitchenLineItem> = emptyList(),
    val locale: String = "en",
) {
    val isRtl: Boolean
        get() = ReceiptDocument.isRtlLocale(locale) ||
            ReceiptDocument.containsArabic(storeName) ||
            items.any { ReceiptDocument.containsArabic(it.name) }

    val totalPieces: Int
        get() = items.sumOf { if (it.change == KitchenItemChange.REMOVED) 0 else it.qty.coerceAtLeast(0) }

    val hasChanges: Boolean
        get() = items.any { it.change != KitchenItemChange.NONE }
}

data class QrPosterDocument(
    val storeName: String,
    val queueName: String,
    val code: String,
    val joinPayload: String,
    val size: PosterSize,
    val locale: String = "en",
    val backgroundHex: String? = null,
    val imageBytes: ByteArray? = null,
    val framed: Boolean = false,
) {
    val isRtl: Boolean
        get() = ReceiptDocument.isRtlLocale(locale)

    val normalizedBackgroundHex: String?
        get() = PosterColorPalette.normalizeHex(backgroundHex)

    val hasCustomStyle: Boolean
        get() = normalizedBackgroundHex != null || (imageBytes != null && imageBytes.isNotEmpty())
}

object PosterColorPalette {
    const val DEFAULT_THEMED_BG = "#F6E4C8"
    const val DARK_INK = "#1C130C"
    const val LIGHT_INK = "#FFFFFF"

    /** Exact approved surface/ink pairs from the v3 LIBRARY palette. */
    private val LIBRARY_PAIRS: Map<String, String> = mapOf(
        "#F6E4C8" to "#2A1608",
        "#F9C6D0" to "#3A0E1B",
        "#45132C" to "#FFE9CF",
        "#FF6A3A" to "#2A0C02",
        "#BDE4C6" to "#0F2E19",
        "#2340E8" to "#FFFFFF",
        "#FFC73A" to "#40140A",
    )

    private val HEX_6_RE = Regex("^#[0-9A-Fa-f]{6}$")
    private val HEX_3_RE = Regex("^#([0-9A-Fa-f])([0-9A-Fa-f])([0-9A-Fa-f])$")

    fun normalizeHex(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        if (HEX_6_RE.matches(trimmed)) {
            return trimmed.uppercase()
        }
        val m3 = HEX_3_RE.matchEntire(trimmed) ?: return null
        val r = m3.groupValues[1]
        val g = m3.groupValues[2]
        val b = m3.groupValues[3]
        return "#$r$r$g$g$b$b".uppercase()
    }

    fun relativeLuminance(hex: String): Double {
        val normalized = normalizeHex(hex) ?: return 1.0
        val r = linearize(normalized.substring(1, 3).toInt(16) / 255.0)
        val g = linearize(normalized.substring(3, 5).toInt(16) / 255.0)
        val b = linearize(normalized.substring(5, 7).toInt(16) / 255.0)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    fun contrastRatio(hexA: String, hexB: String): Double {
        val lA = relativeLuminance(hexA)
        val lB = relativeLuminance(hexB)
        val lighter = maxOf(lA, lB)
        val darker = minOf(lA, lB)
        return (lighter + 0.05) / (darker + 0.05)
    }

    fun bestInkFor(bgHex: String): String {
        val normalized = normalizeHex(bgHex) ?: return DARK_INK
        LIBRARY_PAIRS[normalized]?.let { return it }
        val darkRatio = contrastRatio(normalized, DARK_INK)
        val lightRatio = contrastRatio(normalized, LIGHT_INK)
        return if (darkRatio >= lightRatio) DARK_INK else LIGHT_INK
    }

    private fun linearize(channel: Double): Double =
        if (channel <= 0.03928) channel / 12.92 else ((channel + 0.055) / 1.055).pow(2.4)
}

object PosterMediaValidator {
    const val MAX_IMAGE_BYTES = 2 * 1024 * 1024 // 2 MB decoded cap
    const val MAX_BASE64_LENGTH = ((MAX_IMAGE_BYTES + 2) / 3) * 4 + 128
    const val MAX_IMAGE_DIM_PX = 2048

    private val ALLOWED_MIME_TYPES = setOf("image/png", "image/jpeg", "image/webp")
    private val DATA_URI_RE = Regex("^data:([^;,]+);base64,(.*)$", RegexOption.DOT_MATCHES_ALL)

    sealed class Result {
        data class Valid(val bytes: ByteArray, val mimeType: String) : Result()
        data class Invalid(val reason: String) : Result()
    }

    fun validateBase64Image(rawInput: String?, declaredMimeType: String? = null): Result {
        if (rawInput.isNullOrBlank()) {
            return Result.Invalid("Empty image payload.")
        }
        val trimmed = rawInput.trim()
        if (trimmed.length > MAX_BASE64_LENGTH) {
            return Result.Invalid("Image payload exceeds maximum allowed size.")
        }

        val mimeFromUri: String?
        val base64Body: String
        val dataUriMatch = DATA_URI_RE.matchEntire(trimmed)
        if (dataUriMatch != null) {
            mimeFromUri = dataUriMatch.groupValues[1].trim().lowercase()
            base64Body = dataUriMatch.groupValues[2].replace(Regex("\\s+"), "")
        } else if (trimmed.startsWith("data:", ignoreCase = true)) {
            return Result.Invalid("Unsupported data URI encoding.")
        } else {
            mimeFromUri = null
            base64Body = trimmed.replace(Regex("\\s+"), "")
        }

        val effectiveDeclaredMime = mimeFromUri ?: declaredMimeType?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }
        if (effectiveDeclaredMime != null && effectiveDeclaredMime !in ALLOWED_MIME_TYPES) {
            return Result.Invalid("Unsupported image MIME type: $effectiveDeclaredMime")
        }

        if (base64Body.isEmpty()) {
            return Result.Invalid("Empty base64 image body.")
        }

        val bytes = try {
            Base64.getDecoder().decode(base64Body)
        } catch (_: IllegalArgumentException) {
            return Result.Invalid("Malformed base64 image data.")
        }

        return validateImageBytes(bytes, effectiveDeclaredMime)
    }

    fun validateImageBytes(bytes: ByteArray, declaredMimeType: String? = null): Result {
        if (bytes.isEmpty()) {
            return Result.Invalid("Decoded image is empty.")
        }
        if (bytes.size > MAX_IMAGE_BYTES) {
            return Result.Invalid("Decoded image exceeds ${MAX_IMAGE_BYTES} bytes.")
        }
        val detected = detectMimeType(bytes)
            ?: return Result.Invalid("Unrecognized or unsupported image header.")
        if (declaredMimeType != null && declaredMimeType != detected) {
            val normalizedDeclared = if (declaredMimeType == "image/jpg") "image/jpeg" else declaredMimeType
            if (normalizedDeclared != detected) {
                return Result.Invalid("Image MIME type mismatch: declared $declaredMimeType, actual $detected.")
            }
        }
        return Result.Valid(bytes, detected)
    }

    fun detectMimeType(bytes: ByteArray): String? {
        if (bytes.size >= 8 &&
            bytes[0] == 0x89.toByte() &&
            bytes[1] == 0x50.toByte() &&
            bytes[2] == 0x4E.toByte() &&
            bytes[3] == 0x47.toByte() &&
            bytes[4] == 0x0D.toByte() &&
            bytes[5] == 0x0A.toByte() &&
            bytes[6] == 0x1A.toByte() &&
            bytes[7] == 0x0A.toByte()
        ) {
            return "image/png"
        }
        if (bytes.size >= 3 &&
            bytes[0] == 0xFF.toByte() &&
            bytes[1] == 0xD8.toByte() &&
            bytes[2] == 0xFF.toByte()
        ) {
            return "image/jpeg"
        }
        if (bytes.size >= 12 &&
            bytes[0] == 'R'.code.toByte() &&
            bytes[1] == 'I'.code.toByte() &&
            bytes[2] == 'F'.code.toByte() &&
            bytes[3] == 'F'.code.toByte() &&
            bytes[8] == 'W'.code.toByte() &&
            bytes[9] == 'E'.code.toByte() &&
            bytes[10] == 'B'.code.toByte() &&
            bytes[11] == 'P'.code.toByte()
        ) {
            return "image/webp"
        }
        return null
    }
}
