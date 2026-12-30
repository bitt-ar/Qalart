package com.qalart.plugins.printer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import com.qalart.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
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

    private fun readTestAsset(name: String): ByteArray {
        val testCtx = InstrumentationRegistry.getInstrumentation().context
        return testCtx.assets.open(name).use { it.readBytes() }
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

    /** Downscale to 25% and apply a slight 3x3 box blur to simulate a small/soft camera frame. */
    private fun downscaleAndBlur(src: Bitmap): Bitmap {
        val sw = (src.width * 0.25f).toInt().coerceAtLeast(64)
        val sh = (src.height * 0.25f).toInt().coerceAtLeast(64)
        val scaled = Bitmap.createScaledBitmap(src, sw, sh, true)
        val out = Bitmap.createBitmap(sw, sh, Bitmap.Config.ARGB_8888)
        val pixels = IntArray(sw * sh)
        scaled.getPixels(pixels, 0, sw, 0, 0, sw, sh)
        val blurred = pixels.copyOf()
        for (y in 1 until sh - 1) {
            for (x in 1 until sw - 1) {
                var r = 0
                var g = 0
                var b = 0
                for (dy in -1..1) {
                    for (dx in -1..1) {
                        val c = pixels[(y + dy) * sw + (x + dx)]
                        r += (c shr 16) and 0xFF
                        g += (c shr 8) and 0xFF
                        b += c and 0xFF
                    }
                }
                // Mild blur blend (50% original + 50% 3x3 average)
                val orig = pixels[y * sw + x]
                val or = (orig shr 16) and 0xFF
                val og = (orig shr 8) and 0xFF
                val ob = orig and 0xFF
                val nr = (or + r / 9) / 2
                val ng = (og + g / 9) / 2
                val nb = (ob + b / 9) / 2
                blurred[y * sw + x] = Color.rgb(nr, ng, nb)
            }
        }
        out.setPixels(blurred, 0, sw, 0, 0, sw, sh)
        scaled.recycle()
        return out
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
    fun rendersKitchenTicketsArabicEnglishAndLong14LineStressTicket() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val renderer = ReceiptRenderer(ctx)

        val arDoc = KitchenTicketDocument(
            storeName = "قهوة الركن",
            queueName = "طابور الصباح",
            subQueueName = "السيارة",
            ticketCode = "045",
            guestName = "يوسف علي",
            timestampText = "2026-12-30 09:41",
            locale = "ar",
            items = listOf(
                KitchenLineItem("فلات وايت", 2, variantLabel = "كبير", previousQty = 1, change = KitchenItemChange.CHANGED),
                KitchenLineItem("كرواسون بالزبدة", 1, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
                KitchenLineItem("أوبرا بالفستق", 0, variantLabel = null, previousQty = 1, change = KitchenItemChange.REMOVED),
                KitchenLineItem("ماتشا مثلجة", 1, variantLabel = "حليب شوفان", previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("توست أفوكادو", 2, variantLabel = null, previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("سموذي مانجو", 1, variantLabel = null, previousQty = 0, change = KitchenItemChange.ADDED),
            ),
        )
        val arBmp = renderer.renderKitchenTicketBitmap(arDoc)
        assertEquals(EscPosRasterEncoder.PRINTER_WIDTH_PX, arBmp.width)
        savePng(arBmp, "kitchen_ar.png")
        arBmp.recycle()

        val enDoc = KitchenTicketDocument(
            storeName = "Corner Coffee",
            queueName = "Morning line",
            subQueueName = "Drive-up",
            ticketCode = "045",
            guestName = "Yousef Ali",
            timestampText = "2026-12-30 09:41",
            locale = "en",
            items = listOf(
                KitchenLineItem("Flat white", 2, variantLabel = "Large", previousQty = 1, change = KitchenItemChange.CHANGED),
                KitchenLineItem("Butter croissant", 1, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
                KitchenLineItem("Pistachio opera", 0, variantLabel = null, previousQty = 1, change = KitchenItemChange.REMOVED),
                KitchenLineItem("Iced matcha", 1, variantLabel = "Oat milk", previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("Avocado toast", 2, variantLabel = null, previousQty = 0, change = KitchenItemChange.ADDED),
                KitchenLineItem("Mango smoothie", 1, variantLabel = null, previousQty = 0, change = KitchenItemChange.ADDED),
            ),
        )
        val enBmp = renderer.renderKitchenTicketBitmap(enDoc)
        assertEquals(EscPosRasterEncoder.PRINTER_WIDTH_PX, enBmp.width)
        savePng(enBmp, "kitchen_en.png")
        enBmp.recycle()

        // 14-line stress test with 40-char Arabic item name and NO guest name.
        val longArabicName = "لاتيه مثلج بالكراميل المملح وحليب الشوفان" // 41 chars
        assertTrue(longArabicName.length >= 40)
        val stressItems = listOf(
            KitchenLineItem(longArabicName, 3, variantLabel = "كبير · ثلج قليل", previousQty = 1, change = KitchenItemChange.CHANGED),
            KitchenLineItem("فلات وايت مزدوج", 2, variantLabel = "حليب لوز", previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("كرواسون لوز محمص", 4, variantLabel = "دافئ", previousQty = 0, change = KitchenItemChange.ADDED),
            KitchenLineItem("إسبريسو سنجل", 0, variantLabel = null, previousQty = 2, change = KitchenItemChange.REMOVED),
            KitchenLineItem("أمريكانو ساخن", 1, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("شاي ماتشا بارد", 2, variantLabel = "بدون سكر", previousQty = 1, change = KitchenItemChange.CHANGED),
            KitchenLineItem("تشيز كيك فستق", 1, variantLabel = null, previousQty = 0, change = KitchenItemChange.ADDED),
            KitchenLineItem("كابتشينو", 3, variantLabel = "وسط", previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("موكا بالشوكولاتة الداكنة", 1, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("عصير برتقال طازج", 2, variantLabel = null, previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("كوكيز شوكولاتة", 5, variantLabel = "سادة", previousQty = 3, change = KitchenItemChange.CHANGED),
            KitchenLineItem("توست أفوكادو بالبيض", 1, variantLabel = "خبز أسمر", previousQty = null, change = KitchenItemChange.NONE),
            KitchenLineItem("قهوة تركية سادة", 0, variantLabel = null, previousQty = 1, change = KitchenItemChange.REMOVED),
            KitchenLineItem("مياه فوارة", 2, variantLabel = "مع ليمون", previousQty = null, change = KitchenItemChange.NONE),
        )
        assertEquals(14, stressItems.size)
        val stressDoc = KitchenTicketDocument(
            storeName = "قهوة الركن",
            queueName = "طابور الصباح",
            subQueueName = "التوصيل",
            ticketCode = "108",
            guestName = null,
            timestampText = "2026-12-30 10:15",
            locale = "ar",
            items = stressItems,
        )
        val stressBmp = renderer.renderKitchenTicketBitmap(stressDoc)
        assertEquals(EscPosRasterEncoder.PRINTER_WIDTH_PX, stressBmp.width)
        assertTrue(stressBmp.height > 1200)
        savePng(stressBmp, "kitchen_14_ar.png")
        stressBmp.recycle()
    }

    @Test
    fun rendersAndDecodesQrPostersFullAnd25PercentBlurredWithRealCutouts() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val renderer = ReceiptRenderer(ctx)
        val cafePic = readTestAsset("cut-cafe0.webp")
        val clinicPic = readTestAsset("cut-clinic0.webp")
        val payload = QrCodeMatrix.buildJoinPayload("RB7K42")

        val colours = listOf(
            "#F6E4C8", "#F9C6D0", "#45132C", "#FF6A3A",
            "#BDE4C6", "#2340E8", "#FFC73A", "#1A120C",
            "#000000", "#FFFFFF",
        )

        for (hex in colours) {
            val doc = QrPosterDocument(
                storeName = "Corner Coffee",
                queueName = "Morning line",
                code = "RB7K42",
                joinPayload = payload,
                size = PosterSize.A5,
                locale = "en",
                backgroundHex = hex,
                imageBytes = cafePic,
            )
            val bmp = renderPdfToBitmap(renderer.renderQrPosterPdf(doc), dpiScale = 2f)
            assertEquals("Full-scale decode failed on $hex", payload, decodeQrFromBitmap(bmp))
            val softSmall = downscaleAndBlur(bmp)
            assertEquals("25% blurred decode failed on $hex", payload, decodeQrFromBitmap(softSmall))
            softSmall.recycle()
            bmp.recycle()
        }

        val proofJobs = listOf(
            Triple("poster_a4_ar.png", QrPosterDocument("قهوة الركن", "طابور الصباح", "RB7K42", payload, PosterSize.A4, "ar", "#F6E4C8", cafePic), false),
            Triple("poster_a4_clinic_ar.png", QrPosterDocument("عيادة النور", "الاستقبال", "CL9M2X", QrCodeMatrix.buildJoinPayload("CL9M2X"), PosterSize.A4, "ar", "#BDE4C6", clinicPic), false),
            Triple("poster_a4_en.png", QrPosterDocument("Corner Coffee", "Morning line", "RB7K42", payload, PosterSize.A4, "en", "#2340E8", cafePic), false),
            Triple("poster_a5_ar.png", QrPosterDocument("قهوة الركن", "طابور الصباح", "RB7K42", payload, PosterSize.A5, "ar", "#45132C", cafePic), false),
            Triple("poster_a5_en.png", QrPosterDocument("Corner Coffee", "Morning line", "RB7K42", payload, PosterSize.A5, "en", "#FF6A3A", cafePic), false),
            Triple("poster_tt_ar.png", QrPosterDocument("قهوة الركن", "طابور الصباح", "RB7K42", payload, PosterSize.TABLE_TENT, "ar", "#F9C6D0", cafePic), true),
            Triple("poster_tt_en.png", QrPosterDocument("Corner Coffee", "Morning line", "RB7K42", payload, PosterSize.TABLE_TENT, "en", "#FFC73A", cafePic), true),
            Triple("poster_classic_en.png", QrPosterDocument("Corner Coffee", "Morning line", "RB7K42", payload, PosterSize.A4, "en", null, null), false),
        )

        for ((filename, doc, isTent) in proofJobs) {
            val bmp = renderPdfToBitmap(renderer.renderQrPosterPdf(doc), dpiScale = 2f)
            savePng(bmp, filename)
            if (isTent) {
                val tentBmp = renderPdfToBitmap(renderer.renderQrPosterPdf(doc), dpiScale = 3f)
                val top = cropHalf(tentBmp, topHalf = true)
                val bottom = cropHalf(tentBmp, topHalf = false)
                assertEquals("Top tent full decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(top))
                assertEquals("Bottom tent full decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(bottom))
                val topBlur = downscaleAndBlur(top)
                val bottomBlur = downscaleAndBlur(bottom)
                assertEquals("Top tent 25% blur decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(topBlur))
                assertEquals("Bottom tent 25% blur decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(bottomBlur))
                topBlur.recycle()
                bottomBlur.recycle()
                top.recycle()
                bottom.recycle()
                tentBmp.recycle()
            } else {
                assertEquals("Full decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(bmp))
                val blur = downscaleAndBlur(bmp)
                assertEquals("25% blur decode failed for $filename", doc.joinPayload, decodeQrFromBitmap(blur))
                blur.recycle()
            }
            bmp.recycle()
        }

        // Invalid picture bytes fall back cleanly and still decode.
        val corrupt = QrPosterDocument("Corner Coffee", "Main", "RB7K42", payload, PosterSize.A5, "en", "#1A120C", byteArrayOf(1, 2, 3))
        val corruptBmp = renderPdfToBitmap(renderer.renderQrPosterPdf(corrupt), dpiScale = 2f)
        assertEquals(payload, decodeQrFromBitmap(corruptBmp))
        corruptBmp.recycle()
    }

    @Test
    fun postsRealNotificationWithStatIcon() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "qalart_v3_icon_proof"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(channelId, "Qalart Demo Proof", NotificationManager.IMPORTANCE_HIGH),
            )
        }
        val notif = NotificationCompat.Builder(ctx, channelId)
            .setSmallIcon(R.drawable.ic_stat_qalart)
            .setColor(0xFFFF5A26.toInt())
            .setContentTitle("Qalart Demo · Ticket 045")
            .setContentText("It's your turn! Head to the counter.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)
            .build()
        nm.notify(99045, notif)
    }
}
