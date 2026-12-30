package com.qalart.plugins.printer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream

@RunWith(AndroidJUnit4::class)
class ReceiptAndPosterRenderTest {

    private fun outputDir(): File {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val dir = File(ctx.getExternalFilesDir(null) ?: ctx.filesDir, "v3_proof")
        dir.mkdirs()
        return dir
    }

    private fun savePng(bitmap: Bitmap, filename: String) {
        val file = File(outputDir(), filename)
        FileOutputStream(file).use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        }
    }

    private fun sampleCutoutPngBytes(): ByteArray {
        val bmp = Bitmap.createBitmap(240, 240, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.TRANSPARENT)
        val cupPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#FFFFFF") }
        val coffeePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#6B3E26") }
        val sleevePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#D89E68") }
        c.drawRoundRect(58f, 52f, 182f, 212f, 20f, 20f, cupPaint)
        c.drawRect(58f, 102f, 182f, 166f, sleevePaint)
        c.drawOval(54f, 40f, 186f, 68f, coffeePaint)
        c.drawRoundRect(48f, 34f, 192f, 54f, 10f, 10f, cupPaint)
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        bmp.recycle()
        return out.toByteArray()
    }

    private fun renderPdfToBitmap(pdf: PdfDocument, dpiScale: Float = 2f): Bitmap {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val tmp = File.createTempFile("poster_test_", ".pdf", ctx.cacheDir)
        try {
            FileOutputStream(tmp).use { out ->
                pdf.writeTo(out)
            }
            pdf.close()
            ParcelFileDescriptor.open(tmp, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                PdfRenderer(pfd).use { renderer ->
                    renderer.openPage(0).use { page ->
                        val w = (page.width * dpiScale).toInt()
                        val h = (page.height * dpiScale).toInt()
                        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                        val canvas = Canvas(bmp)
                        canvas.drawColor(Color.WHITE)
                        page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
                        return bmp
                    }
                }
            }
        } finally {
            tmp.delete()
        }
    }

    private fun decodeQrFromBitmap(bmp: Bitmap): String {
        val w = bmp.width
        val h = bmp.height
        val pixels = IntArray(w * h)
        bmp.getPixels(pixels, 0, w, 0, 0, w, h)
        val source = RGBLuminanceSource(w, h, pixels)
        val binary = BinaryBitmap(HybridBinarizer(source))
        val hints = mapOf(DecodeHintType.TRY_HARDER to true)
        return QRCodeReader().decode(binary, hints).text
    }

    private fun cropHalf(src: Bitmap, topHalf: Boolean): Bitmap {
        val halfH = src.height / 2
        val crop = Bitmap.createBitmap(src, 0, if (topHalf) 0 else halfH, src.width, halfH)
        if (!topHalf) return crop
        val m = Matrix().apply { postRotate(180f) }
        val rotated = Bitmap.createBitmap(crop, 0, 0, crop.width, crop.height, m, true)
        crop.recycle()
        return rotated
    }

    @Test
    fun rendersKitchenTicketsArabicAndEnglishWithChangesAndNoPrices() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val renderer = ReceiptRenderer(ctx)

        val arDoc = KitchenTicketDocument(
            storeName = "مقهى الياسمين",
            queueName = "الطلبات",
            subQueueName = "المشروبات الباردة",
            ticketCode = "045",
            guestName = "سارة المنصور",
            timestampText = "2026-12-30 09:41",
            locale = "ar",
            items = listOf(
                KitchenLineItem("لاتيه مثلج", 2, variantLabel = "كبير", previousQty = 1, change = KitchenItemChange.CHANGED),
                KitchenLineItem("كرواسون لوز", 1, variantLabel = "بدون سكر", previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("إسبريسو مزدوج", 0, variantLabel = null, previousQty = 1, change = KitchenItemChange.REMOVED),
                KitchenLineItem("شاي ماتشا", 1, variantLabel = "حليب شوفان", previousQty = null, change = KitchenItemChange.NONE),
            ),
        )
        val arBmp = renderer.renderKitchenTicketBitmap(arDoc)
        assertEquals(EscPosRasterEncoder.PRINTER_WIDTH_PX, arBmp.width)
        assertTrue(arBmp.height > 400)
        savePng(arBmp, "kitchen_ar.png")
        arBmp.recycle()

        val enDoc = KitchenTicketDocument(
            storeName = "Jasmine Cafe",
            queueName = "Pickup",
            subQueueName = "Cold Bar",
            ticketCode = "045",
            guestName = null,
            timestampText = "2026-12-30 09:41",
            locale = "en",
            items = listOf(
                KitchenLineItem("Iced Latte", 2, variantLabel = "Large", previousQty = 1, change = KitchenItemChange.CHANGED),
                KitchenLineItem("Almond Croissant", 1, variantLabel = "Warm", previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("Double Espresso", 0, variantLabel = null, previousQty = 1, change = KitchenItemChange.REMOVED),
                KitchenLineItem("Matcha Oat", 1, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
            ),
        )
        val enBmp = renderer.renderKitchenTicketBitmap(enDoc)
        assertEquals(EscPosRasterEncoder.PRINTER_WIDTH_PX, enBmp.width)
        assertTrue(enBmp.height > 350)
        savePng(enBmp, "kitchen_en.png")
        enBmp.recycle()
    }

    @Test
    fun rendersAndDecodesQrPostersAcrossEveryThemeColourAndSize() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val renderer = ReceiptRenderer(ctx)
        val pic = sampleCutoutPngBytes()
        val payload = QrCodeMatrix.buildJoinPayload("RB7K42")

        val colours = listOf(
            "#F6E4C8", "#F9C6D0", "#45132C", "#FF6A3A",
            "#BDE4C6", "#2340E8", "#FFC73A", "#1A120C",
            "#000000", "#FFFFFF",
        )

        for (hex in colours) {
            val doc = QrPosterDocument(
                storeName = "Jasmine Cafe",
                queueName = "Main Counter",
                code = "RB7K42",
                joinPayload = payload,
                size = PosterSize.A5,
                locale = "en",
                backgroundHex = hex,
                imageBytes = pic,
            )
            val bmp = renderPdfToBitmap(renderer.renderQrPosterPdf(doc), dpiScale = 2f)
            val decoded = decodeQrFromBitmap(bmp)
            assertEquals("QR decode mismatch on colour $hex", payload, decoded)
            bmp.recycle()
        }

        // Save proof PNGs for A4, A5, and Table Tent in Arabic and English + classic plain.
        val proofJobs = listOf(
            Triple("poster_a4_ar.png", QrPosterDocument("مقهى الياسمين", "الطابور الرئيسي", "RB7K42", payload, PosterSize.A4, "ar", "#F6E4C8", pic), false),
            Triple("poster_a4_en.png", QrPosterDocument("Jasmine Cafe", "Main Counter", "RB7K42", payload, PosterSize.A4, "en", "#2340E8", pic), false),
            Triple("poster_a5_ar.png", QrPosterDocument("مقهى الياسمين", "الطابور الرئيسي", "RB7K42", payload, PosterSize.A5, "ar", "#45132C", pic), false),
            Triple("poster_a5_en.png", QrPosterDocument("Jasmine Cafe", "Main Counter", "RB7K42", payload, PosterSize.A5, "en", "#FF6A3A", pic), false),
            Triple("poster_tt_ar.png", QrPosterDocument("مقهى الياسمين", "الطابور الرئيسي", "RB7K42", payload, PosterSize.TABLE_TENT, "ar", "#BDE4C6", pic), true),
            Triple("poster_tt_en.png", QrPosterDocument("Jasmine Cafe", "Main Counter", "RB7K42", payload, PosterSize.TABLE_TENT, "en", "#FFC73A", pic), true),
            Triple("poster_classic_en.png", QrPosterDocument("Jasmine Cafe", "Main Counter", "RB7K42", payload, PosterSize.A4, "en", null, null), false),
        )

        for ((filename, doc, isTent) in proofJobs) {
            val bmp = renderPdfToBitmap(renderer.renderQrPosterPdf(doc), dpiScale = 2f)
            savePng(bmp, filename)
            if (isTent) {
                val top = cropHalf(bmp, topHalf = true)
                val bottom = cropHalf(bmp, topHalf = false)
                assertEquals("Top tent half failed for $filename", payload, decodeQrFromBitmap(top))
                assertEquals("Bottom tent half failed for $filename", payload, decodeQrFromBitmap(bottom))
                top.recycle()
                bottom.recycle()
            } else {
                assertEquals("Poster decode failed for $filename", payload, decodeQrFromBitmap(bmp))
            }
            bmp.recycle()
        }

        // Invalid picture bytes gracefully fall back to no picture and still decode cleanly.
        val corruptBytes = byteArrayOf(0x01, 0x02, 0x03, 0x04, 0x05)
        val fallbackDoc = QrPosterDocument("Jasmine Cafe", "Main Counter", "RB7K42", payload, PosterSize.A5, "en", "#1A120C", corruptBytes)
        val fallbackBmp = renderPdfToBitmap(renderer.renderQrPosterPdf(fallbackDoc), dpiScale = 2f)
        assertEquals(payload, decodeQrFromBitmap(fallbackBmp))
        fallbackBmp.recycle()
    }
}
