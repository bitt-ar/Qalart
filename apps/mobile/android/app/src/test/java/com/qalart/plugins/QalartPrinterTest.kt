package com.qalart.plugins

import com.qalart.plugins.printer.EscPosRasterEncoder
import com.qalart.plugins.printer.KitchenItemChange
import com.qalart.plugins.printer.KitchenLineItem
import com.qalart.plugins.printer.KitchenTicketDocument
import com.qalart.plugins.printer.PosterColorPalette
import com.qalart.plugins.printer.PosterMediaValidator
import com.qalart.plugins.printer.PosterSize
import com.qalart.plugins.printer.PrinterNetworkGuard
import com.qalart.plugins.printer.QrCodeMatrix
import com.qalart.plugins.printer.ReceiptDocument
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress
import java.util.Base64

class QalartPrinterTest {

    @Test
    fun ssrfGuardAcceptsStrictlyRfc1918Ipv4Addresses() {
        val valid = listOf("192.168.1.50", "10.0.0.12", "172.16.5.2", "172.31.255.10")
        for (ip in valid) {
            val result = PrinterNetworkGuard.validateAndResolve(ip, 9100)
            assertTrue("Expected $ip to be accepted, got $result", result is PrinterNetworkGuard.ValidationResult.Ok)
            val ok = result as PrinterNetworkGuard.ValidationResult.Ok
            assertEquals(ip, ok.target.hostLiteral)
            assertEquals(9100, ok.target.port)
        }
    }

    @Test
    fun ssrfGuardRejectsLoopbackMetadataPublicObfuscatedAndIpv6Addresses() {
        val rejected = listOf(
            "",
            "   ",
            "127.0.0.1",
            "127.0.0.2",
            "::1",
            "::ffff:127.0.0.1",
            "::ffff:192.168.1.50",
            "169.254.169.254",
            "169.254.1.1",
            "8.8.8.8",
            "1.1.1.1",
            "0.0.0.0",
            "224.0.0.1",
            "2130706433", // decimal loopback
            "3232235826", // decimal 192.168.1.50
            "0177.0.0.1", // octal loopback
            "0177.0000.0000.0001",
            "0x7f.0.0.1", // hex dotted
            "0x7f000001", // hex int
            "127.1", // short dotted
            "192.168.1",
            "192.168.1.256",
            "http://192.168.1.50",
            "192.168.1.50:9100",
            "192.168.1.50/print",
            "192.168.1.50 extra",
            "192.168.1.50\n",
            "user@192.168.1.50",
        )
        for (host in rejected) {
            val result = PrinterNetworkGuard.validateAndResolve(host, 9100)
            assertTrue(
                "Expected '$host' to be rejected, got $result",
                result is PrinterNetworkGuard.ValidationResult.Rejected,
            )
        }
    }

    @Test
    fun ssrfGuardRejectsMixedDnsResolutionAndInvalidPorts() {
        val mixedResolver: (String) -> Array<InetAddress> = {
            arrayOf(
                InetAddress.getByName("192.168.1.50"),
                InetAddress.getByName("127.0.0.1"),
            )
        }
        val mixed = PrinterNetworkGuard.validateAndResolve("printer.local", 9100, mixedResolver)
        assertTrue(mixed is PrinterNetworkGuard.ValidationResult.Rejected)

        val ipv6Resolver: (String) -> Array<InetAddress> = {
            arrayOf(InetAddress.getByName("fe80::1"))
        }
        val v6 = PrinterNetworkGuard.validateAndResolve("printer.local", 9100, ipv6Resolver)
        assertTrue(v6 is PrinterNetworkGuard.ValidationResult.Rejected)

        assertTrue(PrinterNetworkGuard.validateAndResolve("192.168.1.50", 0) is PrinterNetworkGuard.ValidationResult.Rejected)
        assertTrue(PrinterNetworkGuard.validateAndResolve("192.168.1.50", -1) is PrinterNetworkGuard.ValidationResult.Rejected)
        assertTrue(PrinterNetworkGuard.validateAndResolve("192.168.1.50", 65536) is PrinterNetworkGuard.ValidationResult.Rejected)
        assertTrue(PrinterNetworkGuard.validateAndResolve("192.168.1.50", 70000) is PrinterNetworkGuard.ValidationResult.Rejected)
        assertEquals(9100, PrinterNetworkGuard.validatePort(null))
        assertEquals(5_000, PrinterNetworkGuard.CONNECT_TIMEOUT_MS)
        assertEquals(15_000L, PrinterNetworkGuard.JOB_DEADLINE_MS)
    }

    @Test
    fun escPosRasterEncoderChunksInto512RowGsV0BandsWithCut() {
        val width = EscPosRasterEncoder.PRINTER_WIDTH_PX // 576 px -> 72 bytes/row
        val height = 1200 // Expect 3 bands: 512, 512, 176
        val white = 0xFFFFFFFF.toInt()
        val black = 0xFF000000.toInt()
        val pixels = IntArray(width * height) { white }

        // Mark row 0 first 8 pixels: 10101010 -> 0xAA.
        for (x in 0 until 8) {
            pixels[x] = if (x % 2 == 0) black else white
        }
        // Mark row 512 first pixel black -> 0x80 in band 1.
        pixels[512 * width] = black

        val commands = EscPosRasterEncoder.encodeRasterJob(pixels, width, height)
        // [INIT, band0(512), band1(512), band2(176), FEED_AND_PARTIAL_CUT]
        assertEquals(5, commands.size)
        assertArrayEquals(EscPosRasterEncoder.CMD_INIT, commands[0])
        assertArrayEquals(EscPosRasterEncoder.CMD_FEED_AND_PARTIAL_CUT, commands[4])

        val band0 = commands[1]
        val band1 = commands[2]
        val band2 = commands[3]

        val widthBytes = width / 8 // 72
        assertEquals(8 + widthBytes * 512, band0.size)
        assertEquals(8 + widthBytes * 512, band1.size)
        assertEquals(8 + widthBytes * 176, band2.size)

        // Check GS v 0 0x00 xL xH yL yH header for band0 (72 x 512)
        assertEquals(0x1D.toByte(), band0[0])
        assertEquals(0x76.toByte(), band0[1])
        assertEquals(0x30.toByte(), band0[2])
        assertEquals(0x00.toByte(), band0[3])
        assertEquals(72.toByte(), band0[4]) // xL
        assertEquals(0.toByte(), band0[5])  // xH
        assertEquals(0x00.toByte(), band0[6]) // 512 & 0xFF
        assertEquals(0x02.toByte(), band0[7]) // 512 >> 8

        // Check packed MSB-first pixels
        assertEquals(0xAA.toByte(), band0[8])
        assertEquals(0x00.toByte(), band0[9])
        assertEquals(0x80.toByte(), band1[8])

        // Check band2 height header (176)
        assertEquals(176.toByte(), band2[6])
        assertEquals(0.toByte(), band2[7])
    }

    @Test
    fun offlineZxingQrMatrixAndSvgEncodeStrictJoinPayload() {
        val payloadNoTok = QrCodeMatrix.buildJoinPayload("abc123")
        assertEquals("qalart://join?code=ABC123", payloadNoTok)

        val payloadWithTok = QrCodeMatrix.buildJoinPayload("ABC123", "inv_Tok-123456")
        assertEquals("qalart://join?code=ABC123&t=inv_Tok-123456", payloadWithTok)

        val matrix = QrCodeMatrix.encodeMatrix(payloadWithTok)
        assertTrue(matrix.width >= 21)
        assertEquals(matrix.width, matrix.height)

        val svg = QrCodeMatrix.renderSvg(payloadWithTok, sizePx = 220)
        assertTrue(svg.startsWith("<svg "))
        assertTrue(svg.contains("<path fill=\"#1B241E\""))
        assertTrue(svg.contains("xmlns=\"http://www.w3.org/2000/svg\""))
        assertFalse(svg.contains("https://"))
        assertFalse(svg.replace("http://www.w3.org/2000/svg", "").contains("http://"))
    }

    @Test
    fun receiptModelDetectsArabicRtlAndSanitizesControlChars() {
        assertTrue(ReceiptDocument.isRtlLocale("ar"))
        assertTrue(ReceiptDocument.isRtlLocale("ar-EG"))
        assertFalse(ReceiptDocument.isRtlLocale("en"))
        assertTrue(ReceiptDocument.containsArabic("مقهى الياسمين"))
        assertFalse(ReceiptDocument.containsArabic("Jasmine Cafe"))
        assertEquals("Hello World", ReceiptDocument.sanitize("Hello\u0000\tWorld\u0007", 40))
        assertEquals(PosterSize.A4, PosterSize.fromWire("a4"))
        assertEquals(PosterSize.TABLE_TENT, PosterSize.fromWire("table_tent"))
        assertEquals(PosterSize.A5, PosterSize.fromWire(null))
    }

    @Test
    fun kitchenTicketModelInfersChangesAndCountsActivePieces() {
        assertEquals(KitchenItemChange.ADDED, KitchenItemChange.fromWire(null, qty = 2, previousQty = 0))
        assertEquals(KitchenItemChange.REMOVED, KitchenItemChange.fromWire(null, qty = 0, previousQty = 2))
        assertEquals(KitchenItemChange.CHANGED, KitchenItemChange.fromWire(null, qty = 3, previousQty = 1))
        assertEquals(KitchenItemChange.NONE, KitchenItemChange.fromWire(null, qty = 2, previousQty = 2))
        assertEquals(KitchenItemChange.NONE, KitchenItemChange.fromWire(null, qty = 2, previousQty = null))

        val doc = KitchenTicketDocument(
            storeName = "مقهى الياسمين",
            queueName = "الطلبات",
            subQueueName = "المشروبات",
            ticketCode = "045",
            guestName = "سارة",
            timestampText = "2026-12-30 09:41",
            locale = "ar",
            items = listOf(
                KitchenLineItem("لاتيه", 2, "كبير", previousQty = 1),
                KitchenLineItem("كرواسون", 1, previousQty = 0),
                KitchenLineItem("إسبريسو", 0, previousQty = 2),
                KitchenLineItem("ماتشا", 3),
            ),
        )
        assertTrue(doc.isRtl)
        assertTrue(doc.hasChanges)
        // 2 + 1 + 0 (removed) + 3 = 6
        assertEquals(6, doc.totalPieces)
    }

    @Test
    fun posterColorPaletteNormalizesHexAndMaintainsHighContrast() {
        assertEquals("#F6E4C8", PosterColorPalette.normalizeHex("#f6e4c8"))
        assertEquals("#FFAA00", PosterColorPalette.normalizeHex("#fa0"))
        assertNull(PosterColorPalette.normalizeHex("red"))
        assertNull(PosterColorPalette.normalizeHex("#12345"))
        assertNull(PosterColorPalette.normalizeHex(""))

        val themeColors = listOf(
            "#F6E4C8", "#F9C6D0", "#45132C", "#FF6A3A",
            "#BDE4C6", "#2340E8", "#FFC73A", "#1A120C",
            "#000000", "#FFFFFF",
        )
        for (bg in themeColors) {
            val ink = PosterColorPalette.bestInkFor(bg)
            val ratio = PosterColorPalette.contrastRatio(bg, ink)
            assertTrue("Expected contrast >= 4.5 for $bg with $ink, got $ratio", ratio >= 4.5)
        }
        assertEquals("#2A1608", PosterColorPalette.bestInkFor("#F6E4C8"))
        assertEquals("#3A0E1B", PosterColorPalette.bestInkFor("#F9C6D0"))
        assertEquals("#FFE9CF", PosterColorPalette.bestInkFor("#45132C"))
        assertEquals("#2A0C02", PosterColorPalette.bestInkFor("#FF6A3A"))
        assertEquals("#0F2E19", PosterColorPalette.bestInkFor("#BDE4C6"))
        assertEquals("#FFFFFF", PosterColorPalette.bestInkFor("#2340E8"))
        assertEquals("#40140A", PosterColorPalette.bestInkFor("#FFC73A"))
        // Unknown colours fall back to WCAG-best near-black or white.
        assertEquals(PosterColorPalette.LIGHT_INK, PosterColorPalette.bestInkFor("#1A120C"))
        assertEquals(PosterColorPalette.DARK_INK, PosterColorPalette.bestInkFor("#EAF4EC"))
    }

    @Test
    fun posterMediaValidatorEnforcesTypeSizeAndMagicBytes() {
        val pngBytes = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00)
        val jpgBytes = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(), 0x00)
        val webpBytes = "RIFF\u0010\u0000\u0000\u0000WEBP".toByteArray(Charsets.ISO_8859_1)

        val pngB64 = "data:image/png;base64," + Base64.getEncoder().encodeToString(pngBytes)
        val jpgB64 = Base64.getEncoder().encodeToString(jpgBytes)
        val webpB64 = "data:image/webp;base64," + Base64.getEncoder().encodeToString(webpBytes)

        assertTrue(PosterMediaValidator.validateBase64Image(pngB64) is PosterMediaValidator.Result.Valid)
        assertTrue(PosterMediaValidator.validateBase64Image(jpgB64, "image/jpeg") is PosterMediaValidator.Result.Valid)
        assertTrue(PosterMediaValidator.validateBase64Image(webpB64) is PosterMediaValidator.Result.Valid)

        // Reject unsupported MIME (SVG, GIF, HTML)
        val svgB64 = "data:image/svg+xml;base64," + Base64.getEncoder().encodeToString("<svg/>".toByteArray())
        assertTrue(PosterMediaValidator.validateBase64Image(svgB64) is PosterMediaValidator.Result.Invalid)
        assertTrue(PosterMediaValidator.validateBase64Image(jpgB64, "image/gif") is PosterMediaValidator.Result.Invalid)

        // Reject MIME spoofing (JPEG bytes declared as PNG)
        assertTrue(PosterMediaValidator.validateBase64Image(jpgB64, "image/png") is PosterMediaValidator.Result.Invalid)

        // Reject garbage / corrupt base64 / empty
        assertTrue(PosterMediaValidator.validateBase64Image("") is PosterMediaValidator.Result.Invalid)
        assertTrue(PosterMediaValidator.validateBase64Image("not!valid!base64!!!") is PosterMediaValidator.Result.Invalid)
        assertTrue(PosterMediaValidator.validateImageBytes("<html>fake</html>".toByteArray()) is PosterMediaValidator.Result.Invalid)

        // Reject oversized payload (> 2 MB)
        val oversized = ByteArray(PosterMediaValidator.MAX_IMAGE_BYTES + 1)
        System.arraycopy(pngBytes, 0, oversized, 0, pngBytes.size)
        assertTrue(PosterMediaValidator.validateImageBytes(oversized) is PosterMediaValidator.Result.Invalid)
    }
}
