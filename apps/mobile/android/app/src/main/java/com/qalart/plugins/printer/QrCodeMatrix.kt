package com.qalart.plugins.printer

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.common.BitMatrix
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/**
 * Offline ZXing QR code matrix & SVG renderer shared by `QalartPrinter` posters
 * and `QalartTvBoard` (`/board/<token>/qr.svg`). Zero external QR API calls.
 */
object QrCodeMatrix {
    const val MAX_PAYLOAD_LENGTH = 512
    private val SAFE_CODE_RE = Regex("^[A-Za-z0-9_-]{4,20}$")
    private val SAFE_TOKEN_RE = Regex("^[A-Za-z0-9_-]{8,64}$")

    fun buildJoinPayload(rawCode: String, rawInviteToken: String? = null): String {
        val code = rawCode.trim().uppercase()
        require(SAFE_CODE_RE.matches(code)) { "Invalid queue code for QR payload." }
        val token = rawInviteToken?.trim().orEmpty()
        return if (token.isNotEmpty() && SAFE_TOKEN_RE.matches(token)) {
            "qalart://join?code=$code&t=$token"
        } else {
            "qalart://join?code=$code"
        }
    }

    fun encodeMatrix(
        payload: String,
        errorCorrection: ErrorCorrectionLevel = ErrorCorrectionLevel.M,
        margin: Int = 2,
    ): BitMatrix {
        val trimmed = payload.trim()
        require(trimmed.isNotEmpty()) { "QR payload must not be empty." }
        require(trimmed.length <= MAX_PAYLOAD_LENGTH) { "QR payload exceeds $MAX_PAYLOAD_LENGTH chars." }
        val hints = mapOf<EncodeHintType, Any>(
            EncodeHintType.ERROR_CORRECTION to errorCorrection,
            EncodeHintType.MARGIN to margin.coerceIn(0, 8),
            EncodeHintType.CHARACTER_SET to "UTF-8",
        )
        return QRCodeWriter().encode(trimmed, BarcodeFormat.QR_CODE, 0, 0, hints)
    }

    fun renderSvg(
        payload: String,
        sizePx: Int = 240,
        fgHex: String = "#1B241E",
        bgHex: String = "#FFFFFF",
        margin: Int = 2,
    ): String {
        val matrix = encodeMatrix(payload, margin = margin)
        val dim = matrix.width
        val clampedSize = sizePx.coerceIn(64, 1024)
        val safeFg = sanitizeHexColor(fgHex, "#1B241E")
        val safeBg = sanitizeHexColor(bgHex, "#FFFFFF")

        val path = StringBuilder(dim * dim * 3)
        for (y in 0 until matrix.height) {
            var x = 0
            while (x < matrix.width) {
                if (matrix.get(x, y)) {
                    val startX = x
                    while (x < matrix.width && matrix.get(x, y)) {
                        x++
                    }
                    val runWidth = x - startX
                    path.append('M').append(startX).append(' ').append(y)
                        .append('h').append(runWidth).append("v1h-").append(runWidth).append('z')
                } else {
                    x++
                }
            }
        }

        return buildString(path.length + 220) {
            append("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ")
            append(dim).append(' ').append(matrix.height)
            append("\" width=\"").append(clampedSize).append("\" height=\"").append(clampedSize)
            append("\" shape-rendering=\"crispEdges\" role=\"img\" aria-label=\"QR\">")
            append("<rect width=\"100%\" height=\"100%\" fill=\"").append(safeBg).append("\"/>")
            append("<path fill=\"").append(safeFg).append("\" d=\"").append(path).append("\"/>")
            append("</svg>")
        }
    }

    private fun sanitizeHexColor(raw: String, fallback: String): String {
        val trimmed = raw.trim()
        return if (Regex("^#[0-9A-Fa-f]{6}$").matches(trimmed)) trimmed else fallback
    }
}
