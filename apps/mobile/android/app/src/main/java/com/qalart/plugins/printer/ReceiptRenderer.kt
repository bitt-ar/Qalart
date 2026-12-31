package com.qalart.plugins.printer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Single shared native `Canvas + StaticLayout` rendering engine for:
 * 1. 80mm monochrome thermal rasters (`576px` wide at 203 DPI) streamed via ESC/POS `GS v 0`
 * 2. 80mm offline PDF fallback (`226pt` wide × dynamic height) via Android `PrintManager`
 * 3. 80mm kitchen slips (large numbers & quantities, variants, change badges, NO prices)
 * 4. Offline high-contrast A4 / A5 / table-tent QR posters with vector ZXing QR modules,
 *    optional colour theme, and validated optional cutout picture.
 *
 * ZERO print WebView — completely eliminates print-time XSS.
 */
class ReceiptRenderer(private val context: Context) {
    private val cairoRegular: Typeface = loadAssetFont("fonts/Cairo-Regular.ttf", Typeface.DEFAULT)
    private val cairoBold: Typeface = loadAssetFont("fonts/Cairo-Bold.ttf", Typeface.DEFAULT_BOLD)
    private val cairoBlack: Typeface = loadAssetFont("fonts/Cairo-Black.ttf", cairoBold)
    private val barlowBlack: Typeface = loadAssetFont("fonts/BarlowCondensed-Black.ttf", cairoBlack)
    private val jakartaRegular: Typeface = loadAssetFont("fonts/PlusJakartaSans-Regular.ttf", cairoRegular)
    private val jakartaBold: Typeface = loadAssetFont("fonts/PlusJakartaSans-Bold.ttf", cairoBold)

    private fun loadAssetFont(path: String, fallback: Typeface): Typeface = try {
        Typeface.createFromAsset(context.assets, path)
    } catch (_: Exception) {
        fallback
    }

    private fun pickTypeface(isRtlOrArabic: Boolean, bold: Boolean, black: Boolean = false): Typeface = when {
        black -> cairoBlack
        isRtlOrArabic && bold -> cairoBold
        isRtlOrArabic -> cairoRegular
        bold -> jakartaBold
        else -> jakartaRegular
    }

    private fun buildTextPaint(
        sizePx: Float,
        bold: Boolean,
        isArabic: Boolean,
        color: Int = Color.BLACK,
        strikeThrough: Boolean = false,
        black: Boolean = false,
        typefaceOverride: Typeface? = null,
    ): TextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color
        textSize = sizePx
        typeface = typefaceOverride ?: pickTypeface(isArabic, bold, black)
        isSubpixelText = true
        if (strikeThrough) {
            flags = flags or Paint.STRIKE_THRU_TEXT_FLAG
        }
    }

    private fun fitTextSize(
        text: String,
        targetWidth: Float,
        typeface: Typeface,
        letterSpacing: Float = 0f,
        minSize: Float = 18f,
        maxSize: Float = 320f,
    ): Float {
        if (text.isEmpty()) return minSize
        val probe = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            this.typeface = typeface
            this.letterSpacing = letterSpacing
            this.textSize = 100f
        }
        val measured = probe.measureText(text).coerceAtLeast(1f)
        return (100f * targetWidth / measured).coerceIn(minSize, maxSize)
    }

    private fun buildLayout(
        text: CharSequence,
        paint: TextPaint,
        width: Int,
        alignment: Layout.Alignment,
        rtl: Boolean,
    ): StaticLayout {
        val safeWidth = width.coerceAtLeast(1)
        val dir = if (rtl) TextDirectionHeuristics.RTL else TextDirectionHeuristics.LTR
        return StaticLayout.Builder
            .obtain(text, 0, text.length, paint, safeWidth)
            .setAlignment(alignment)
            .setTextDirection(dir)
            .setIncludePad(false)
            .setLineSpacing(2f, 1.08f)
            .build()
    }

    private data class ReceiptLabelSet(
        val qty: String,
        val total: String,
        val subtotal: String,
        val ticket: String,
        val testTitle: String,
        val scanToJoin: String,
        val joinCodeHint: String,
        val added: String,
        val removed: String,
        val was: String,
        val pieces: String,
    )

    private fun labelsFor(locale: String): ReceiptLabelSet = when (locale.trim().lowercase().take(2)) {
        "ar" -> ReceiptLabelSet(
            qty = "الكمية",
            total = "الإجمالي",
            subtotal = "المجموع الفرعي",
            ticket = "تذكرة",
            testTitle = "طباعة تجريبية",
            scanToJoin = "امسح الرمز للانضمام",
            joinCodeHint = "بلا كاميرا؟ اكتب هذا الرمز في تطبيق Qalart.",
            added = "أُضيف",
            removed = "حُذف",
            was = "كان",
            pieces = "قطعة",
        )
        "fr" -> ReceiptLabelSet(
            qty = "Qté",
            total = "Total",
            subtotal = "Sous-total",
            ticket = "Ticket",
            testTitle = "TEST D'IMPRESSION",
            scanToJoin = "Scannez pour rejoindre",
            joinCodeHint = "Pas de caméra ? Saisissez ce code dans l’application Qalart.",
            added = "Ajouté",
            removed = "Retiré",
            was = "Avant",
            pieces = "articles",
        )
        "es" -> ReceiptLabelSet(
            qty = "Cant.",
            total = "Total",
            subtotal = "Subtotal",
            ticket = "Ticket",
            testTitle = "IMPRESIÓN DE PRUEBA",
            scanToJoin = "Escanea para unirte",
            joinCodeHint = "¿Sin cámara? Escribe este código en la app Qalart.",
            added = "Añadido",
            removed = "Quitado",
            was = "Antes",
            pieces = "artículos",
        )
        "de" -> ReceiptLabelSet(
            qty = "Anz.",
            total = "Gesamt",
            subtotal = "Zwischensumme",
            ticket = "Ticket",
            testTitle = "TESTDRUCK",
            scanToJoin = "Zum Beitreten scannen",
            joinCodeHint = "Keine Kamera? Gib diesen Code in der Qalart-App ein.",
            added = "Neu",
            removed = "Entfernt",
            was = "Vorher",
            pieces = "Stück",
        )
        "tr" -> ReceiptLabelSet(
            qty = "Adet",
            total = "Toplam",
            subtotal = "Ara Toplam",
            ticket = "Bilet",
            testTitle = "TEST BASKISI",
            scanToJoin = "Katılmak için tara",
            joinCodeHint = "Kamera yok mu? Bu kodu Qalart uygulamasında yazın.",
            added = "Eklendi",
            removed = "Çıkarıldı",
            was = "Önceki",
            pieces = "ürün",
        )
        else -> ReceiptLabelSet(
            qty = "Qty",
            total = "Total",
            subtotal = "Subtotal",
            ticket = "Ticket",
            testTitle = "TEST PRINT",
            scanToJoin = "Scan to join queue",
            joinCodeHint = "No camera? Type this code in the Qalart app.",
            added = "Added",
            removed = "Removed",
            was = "Was",
            pieces = "items",
        )
    }

    /**
     * Render receipt onto an ARGB_8888 bitmap (`576px` wide for 80mm thermal printers).
     */
    fun renderReceiptBitmap(
        doc: ReceiptDocument,
        widthPx: Int = EscPosRasterEncoder.PRINTER_WIDTH_PX,
    ): Bitmap {
        val totalHeight = measureReceiptHeight(doc, widthPx).coerceIn(120, MAX_RECEIPT_HEIGHT_PX)
        val bitmap = Bitmap.createBitmap(widthPx, totalHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        drawReceiptToCanvas(canvas, doc, widthPx)
        return bitmap
    }

    /**
     * Render receipt onto an 80mm-wide PDF document (`226pt` × dynamic height).
     */
    fun renderReceiptPdf(doc: ReceiptDocument): PdfDocument {
        val widthPx = EscPosRasterEncoder.PRINTER_WIDTH_PX
        val heightPx = measureReceiptHeight(doc, widthPx).coerceIn(120, MAX_RECEIPT_HEIGHT_PX)
        val scale = RECEIPT_PDF_WIDTH_PT / widthPx.toFloat()
        val pageHeightPt = ceil(heightPx * scale).toInt().coerceAtLeast(100)

        val pdf = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(RECEIPT_PDF_WIDTH_PT, pageHeightPt, 1).create()
        val page = pdf.startPage(pageInfo)
        val canvas = page.canvas
        canvas.drawColor(Color.WHITE)
        canvas.save()
        canvas.scale(scale, scale)
        drawReceiptToCanvas(canvas, doc, widthPx)
        canvas.restore()
        pdf.finishPage(page)
        return pdf
    }

    fun measureReceiptHeight(doc: ReceiptDocument, widthPx: Int): Int {
        val canvas = Canvas()
        return renderReceiptPass(canvas, doc, widthPx, draw = false)
    }

    fun drawReceiptToCanvas(canvas: Canvas, doc: ReceiptDocument, widthPx: Int): Int =
        renderReceiptPass(canvas, doc, widthPx, draw = true)

    private fun renderReceiptPass(
        canvas: Canvas,
        doc: ReceiptDocument,
        widthPx: Int,
        draw: Boolean,
    ): Int {
        val labels = labelsFor(doc.locale)
        val pad = 28
        val contentW = (widthPx - pad * 2).coerceAtLeast(100)
        val isRtl = doc.isRtl || ReceiptDocument.containsArabic(doc.storeName)
        var y = 26f

        val rulePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = 2f
            style = Paint.Style.STROKE
            pathEffect = DashPathEffect(floatArrayOf(10f, 7f), 0f)
        }
        val solidRulePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = 3f
            style = Paint.Style.STROKE
        }

        fun emitText(
            text: String,
            sizePx: Float,
            bold: Boolean,
            align: Layout.Alignment = Layout.Alignment.ALIGN_CENTER,
            gapAfter: Float = 8f,
            forceRtl: Boolean = isRtl || ReceiptDocument.containsArabic(text),
        ) {
            if (text.isBlank()) return
            val paint = buildTextPaint(sizePx, bold, forceRtl)
            val layout = buildLayout(text, paint, contentW, align, forceRtl)
            if (draw) {
                canvas.save()
                canvas.translate(pad.toFloat(), y)
                layout.draw(canvas)
                canvas.restore()
            }
            y += layout.height + gapAfter
        }

        fun emitDashedRule(gapBefore: Float = 8f, gapAfter: Float = 12f, solid: Boolean = false) {
            y += gapBefore
            if (draw) {
                canvas.drawLine(
                    pad.toFloat(),
                    y,
                    (widthPx - pad).toFloat(),
                    y,
                    if (solid) solidRulePaint else rulePaint,
                )
            }
            y += gapAfter
        }

        // Store Header
        emitText(doc.storeName.ifBlank { "Qalart" }, 34f, bold = true, gapAfter = 6f)
        if (!doc.storeAddress.isNullOrBlank()) {
            emitText(doc.storeAddress, 20f, bold = false, gapAfter = 4f)
        }
        if (!doc.storePhone.isNullOrBlank()) {
            emitText(doc.storePhone, 20f, bold = false, gapAfter = 6f, forceRtl = false)
        }

        if (doc.isTestPrint) {
            emitDashedRule(6f, 10f, solid = true)
            emitText(labels.testTitle, 28f, bold = true, gapAfter = 4f)
            emitText("QalartPrinter · 80mm ESC/POS", 20f, bold = false, gapAfter = 4f, forceRtl = false)
            emitText("تجربة طباعة عربية / Arabic RTL Test", 22f, bold = true, gapAfter = 6f, forceRtl = true)
        }

        emitDashedRule(6f, 14f)

        // Ticket Code Hero Badge
        val badgeH = 92f
        if (draw) {
            val rect = RectF(pad.toFloat(), y, (widthPx - pad).toFloat(), y + badgeH)
            val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.BLACK
                strokeWidth = 3f
                style = Paint.Style.STROKE
            }
            canvas.drawRoundRect(rect, 14f, 14f, border)
        }
        val ticketLabelPaint = buildTextPaint(18f, bold = true, isArabic = doc.isRtl)
        val ticketLabelLayout = buildLayout(labels.ticket.uppercase(), ticketLabelPaint, contentW, Layout.Alignment.ALIGN_CENTER, doc.isRtl)
        if (draw) {
            canvas.save()
            canvas.translate(pad.toFloat(), y + 10f)
            ticketLabelLayout.draw(canvas)
            canvas.restore()
        }
        val codePaint = buildTextPaint(44f, bold = true, isArabic = false)
        val codeLayout = buildLayout(doc.ticketCode.ifBlank { "—" }, codePaint, contentW, Layout.Alignment.ALIGN_CENTER, rtl = false)
        if (draw) {
            canvas.save()
            canvas.translate(pad.toFloat(), y + 34f)
            codeLayout.draw(canvas)
            canvas.restore()
        }
        y += badgeH + 14f

        // Metadata
        val queueMeta = listOfNotNull(doc.queueName?.takeIf { it.isNotBlank() }, doc.subQueueName?.takeIf { it.isNotBlank() })
            .joinToString(" · ")
        if (queueMeta.isNotBlank()) {
            emitText(queueMeta, 22f, bold = true, align = Layout.Alignment.ALIGN_CENTER, gapAfter = 4f)
        }
        if (!doc.guestName.isNullOrBlank()) {
            emitText(doc.guestName, 21f, bold = false, align = Layout.Alignment.ALIGN_CENTER, gapAfter = 4f)
        }
        if (doc.timestampText.isNotBlank()) {
            emitText(doc.timestampText, 18f, bold = false, align = Layout.Alignment.ALIGN_CENTER, gapAfter = 6f, forceRtl = false)
        }

        // Order Line Items
        if (doc.items.isNotEmpty()) {
            emitDashedRule(8f, 12f)
            val priceColW = 148
            val nameColW = (contentW - priceColW - 12).coerceAtLeast(100)
            for (item in doc.items) {
                val displayName = buildString {
                    append(item.qty).append("× ").append(item.name)
                    if (!item.variantLabel.isNullOrBlank()) {
                        append(" (").append(item.variantLabel).append(')')
                    }
                }
                val itemIsAr = isRtl || ReceiptDocument.containsArabic(displayName)
                val namePaint = buildTextPaint(22f, bold = false, isArabic = itemIsAr)
                val pricePaint = buildTextPaint(22f, bold = true, isArabic = false)
                val nameLayout = buildLayout(displayName, namePaint, nameColW, Layout.Alignment.ALIGN_NORMAL, itemIsAr)
                val priceLayout = buildLayout(
                    item.lineTotalText,
                    pricePaint,
                    priceColW,
                    if (isRtl) Layout.Alignment.ALIGN_NORMAL else Layout.Alignment.ALIGN_OPPOSITE,
                    rtl = false,
                )
                if (draw) {
                    val nameX = if (isRtl) pad + priceColW + 12f else pad.toFloat()
                    val priceX = if (isRtl) pad.toFloat() else (widthPx - pad - priceColW).toFloat()
                    canvas.save()
                    canvas.translate(nameX, y)
                    nameLayout.draw(canvas)
                    canvas.restore()

                    canvas.save()
                    canvas.translate(priceX, y)
                    priceLayout.draw(canvas)
                    canvas.restore()
                }
                y += maxOf(nameLayout.height, priceLayout.height) + 10f
            }
        }

        // Subtotal / Total
        if (!doc.subtotalText.isNullOrBlank() || !doc.totalText.isNullOrBlank()) {
            emitDashedRule(6f, 12f, solid = true)
            if (!doc.subtotalText.isNullOrBlank()) {
                emitKeyValueRow(
                    canvas,
                    labels.subtotal,
                    doc.subtotalText,
                    pad,
                    contentW,
                    widthPx,
                    y,
                    sizePx = 21f,
                    bold = false,
                    isRtl = isRtl,
                    draw = draw,
                ).also { y += it + 6f }
            }
            if (!doc.totalText.isNullOrBlank()) {
                emitKeyValueRow(
                    canvas,
                    labels.total,
                    doc.totalText,
                    pad,
                    contentW,
                    widthPx,
                    y,
                    sizePx = 28f,
                    bold = true,
                    isRtl = isRtl,
                    draw = draw,
                ).also { y += it + 8f }
            }
        }

        // Footer
        if (!doc.footer.isNullOrBlank()) {
            emitDashedRule(6f, 10f)
            emitText(doc.footer, 20f, bold = false, align = Layout.Alignment.ALIGN_CENTER, gapAfter = 8f)
        } else {
            y += 8f
        }

        emitText("Qalart", 17f, bold = true, align = Layout.Alignment.ALIGN_CENTER, gapAfter = 24f, forceRtl = false)
        return ceil(y).toInt()
    }

    /**
     * Render 80mm kitchen slip onto an ARGB_8888 bitmap (`576px` wide).
     * Big ticket number, big quantities, variants, change badges, ZERO prices.
     */
    fun renderKitchenTicketBitmap(
        doc: KitchenTicketDocument,
        widthPx: Int = EscPosRasterEncoder.PRINTER_WIDTH_PX,
    ): Bitmap {
        val totalHeight = measureKitchenTicketHeight(doc, widthPx).coerceIn(180, MAX_RECEIPT_HEIGHT_PX)
        val bitmap = Bitmap.createBitmap(widthPx, totalHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        drawKitchenTicketToCanvas(canvas, doc, widthPx)
        return bitmap
    }

    /**
     * Render 80mm kitchen slip onto an 80mm-wide PDF document (`226pt` × dynamic height).
     */
    fun renderKitchenTicketPdf(doc: KitchenTicketDocument): PdfDocument {
        val widthPx = EscPosRasterEncoder.PRINTER_WIDTH_PX
        val heightPx = measureKitchenTicketHeight(doc, widthPx).coerceIn(180, MAX_RECEIPT_HEIGHT_PX)
        val scale = RECEIPT_PDF_WIDTH_PT / widthPx.toFloat()
        val pageHeightPt = ceil(heightPx * scale).toInt().coerceAtLeast(120)

        val pdf = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(RECEIPT_PDF_WIDTH_PT, pageHeightPt, 1).create()
        val page = pdf.startPage(pageInfo)
        val canvas = page.canvas
        canvas.drawColor(Color.WHITE)
        canvas.save()
        canvas.scale(scale, scale)
        drawKitchenTicketToCanvas(canvas, doc, widthPx)
        canvas.restore()
        pdf.finishPage(page)
        return pdf
    }

    fun measureKitchenTicketHeight(doc: KitchenTicketDocument, widthPx: Int): Int {
        val canvas = Canvas()
        return renderKitchenTicketPass(canvas, doc, widthPx, draw = false)
    }

    fun drawKitchenTicketToCanvas(canvas: Canvas, doc: KitchenTicketDocument, widthPx: Int): Int =
        renderKitchenTicketPass(canvas, doc, widthPx, draw = true)

    private fun renderKitchenTicketPass(
        canvas: Canvas,
        doc: KitchenTicketDocument,
        widthPx: Int,
        draw: Boolean,
    ): Int {
        val labels = labelsFor(doc.locale)
        val pad = 28
        val contentW = (widthPx - pad * 2).coerceAtLeast(100)
        val isRtl = doc.isRtl
        var y = 30f

        val dashedRule = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = 3f
            style = Paint.Style.STROKE
            pathEffect = DashPathEffect(floatArrayOf(12f, 8f), 0f)
        }
        val itemDivider = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = 1.5f
            style = Paint.Style.STROKE
            alpha = 90
        }
        val badgeBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            strokeWidth = 3f
            style = Paint.Style.STROKE
        }

        fun emitCenterText(
            text: String,
            sizePx: Float,
            bold: Boolean,
            gapAfter: Float,
            forceRtl: Boolean = isRtl || ReceiptDocument.containsArabic(text),
            black: Boolean = false,
            typefaceOverride: Typeface? = null,
        ) {
            if (text.isBlank()) return
            val paint = buildTextPaint(
                sizePx = sizePx,
                bold = bold,
                isArabic = forceRtl,
                black = black,
                typefaceOverride = typefaceOverride,
            )
            val layout = buildLayout(text, paint, contentW, Layout.Alignment.ALIGN_CENTER, forceRtl)
            if (draw) {
                canvas.save()
                canvas.translate(pad.toFloat(), y)
                layout.draw(canvas)
                canvas.restore()
            }
            y += layout.height + gapAfter
        }

        fun emitDashedRule(gapBefore: Float = 12f, gapAfter: Float = 14f) {
            y += gapBefore
            if (draw) {
                canvas.drawLine(pad.toFloat(), y, (widthPx - pad).toFloat(), y, dashedRule)
            }
            y += gapAfter
        }

        // Business + Queue / Sub-queue
        if (doc.storeName.isNotBlank()) {
            emitCenterText(doc.storeName, 30f, bold = true, gapAfter = 2f, black = true)
        }
        val queueMeta = listOfNotNull(
            doc.queueName?.takeIf { it.isNotBlank() },
            doc.subQueueName?.takeIf { it.isNotBlank() },
        ).joinToString(" · ")
        if (queueMeta.isNotBlank()) {
            emitCenterText(queueMeta, 24f, bold = true, gapAfter = 2f)
        }

        // Hero ticket number in Barlow Condensed 900 filling printable paper width.
        val displayCode = doc.ticketCode.ifBlank { "000" }
        val heroSize = fitTextSize(
            text = displayCode,
            targetWidth = contentW * 0.94f,
            typeface = barlowBlack,
            letterSpacing = -0.02f,
            minSize = 110f,
            maxSize = 310f,
        )
        val heroPaint = buildTextPaint(
            sizePx = heroSize,
            bold = true,
            isArabic = false,
            typefaceOverride = barlowBlack,
        )
        heroPaint.letterSpacing = -0.02f
        val heroBounds = android.graphics.Rect()
        heroPaint.getTextBounds(displayCode, 0, displayCode.length, heroBounds)
        val heroTightH = heroBounds.height().coerceAtLeast((heroSize * 0.72f).toInt())
        if (draw) {
            heroPaint.textAlign = Paint.Align.CENTER
            val baselineY = y - heroBounds.top
            canvas.drawText(displayCode, widthPx / 2f, baselineY, heroPaint)
        }
        y += heroTightH + 14f

        // Optional guest name
        if (!doc.guestName.isNullOrBlank()) {
            emitCenterText(doc.guestName, 40f, bold = true, gapAfter = 4f, black = true)
        }

        // Timestamp (LTR)
        if (doc.timestampText.isNotBlank()) {
            emitCenterText(doc.timestampText, 23f, bold = true, gapAfter = 4f, forceRtl = false)
        }

        emitDashedRule(gapBefore = 10f, gapAfter = 10f)

        // Line items (large Barlow Condensed 900 quantities, Cairo-Black names, variants, change badges, NO prices)
        val qtyColW = 106
        val colGap = 18
        val nameColW = (contentW - qtyColW - colGap).coerceAtLeast(120)

        for ((index, item) in doc.items.withIndex()) {
            val isRemoved = item.change == KitchenItemChange.REMOVED
            val shownQty = if (isRemoved) (item.previousQty ?: item.qty).coerceAtLeast(1) else item.qty.coerceAtLeast(1)
            val qtyText = "${shownQty}×"

            val qtyPaint = buildTextPaint(
                sizePx = 68f,
                bold = true,
                isArabic = false,
                strikeThrough = isRemoved,
                typefaceOverride = barlowBlack,
            )
            val qtyLayout = buildLayout(qtyText, qtyPaint, qtyColW, Layout.Alignment.ALIGN_CENTER, rtl = false)

            val itemIsAr = isRtl || ReceiptDocument.containsArabic(item.name)
            val namePaint = buildTextPaint(
                sizePx = 36f,
                bold = true,
                isArabic = itemIsAr,
                strikeThrough = isRemoved,
                black = true,
            )
            val nameLayout = buildLayout(item.name, namePaint, nameColW, Layout.Alignment.ALIGN_NORMAL, itemIsAr)

            val variantLayout = if (!item.variantLabel.isNullOrBlank()) {
                val varIsAr = isRtl || ReceiptDocument.containsArabic(item.variantLabel)
                val varPaint = buildTextPaint(26f, bold = true, isArabic = varIsAr, strikeThrough = isRemoved)
                buildLayout(item.variantLabel, varPaint, nameColW, Layout.Alignment.ALIGN_NORMAL, varIsAr)
            } else {
                null
            }

            val changeTag = when (item.change) {
                KitchenItemChange.ADDED -> labels.added
                KitchenItemChange.REMOVED -> labels.removed
                KitchenItemChange.CHANGED -> {
                    val prev = item.previousQty ?: 0
                    "${labels.was} \u200E${prev}×\u200E"
                }
                KitchenItemChange.NONE -> null
            }

            val rowStartY = y + 8f
            var textBlockH = nameLayout.height.toFloat()
            if (variantLayout != null) {
                textBlockH += 4f + variantLayout.height
            }

            var tagW = 0f
            var tagH = 0f
            var tagLayout: StaticLayout? = null
            if (!changeTag.isNullOrBlank()) {
                val tagIsAr = isRtl || ReceiptDocument.containsArabic(changeTag)
                val tagPaint = buildTextPaint(22f, bold = true, isArabic = tagIsAr, black = true)
                val measured = ceil(tagPaint.measureText(changeTag)).toInt()
                val padX = 14
                val padY = 5
                tagW = (measured + padX * 2).toFloat().coerceAtMost(nameColW.toFloat())
                val innerTagW = (tagW - padX * 2).toInt().coerceAtLeast(16)
                tagLayout = buildLayout(changeTag, tagPaint, innerTagW, Layout.Alignment.ALIGN_CENTER, tagIsAr)
                tagH = (tagLayout.height + padY * 2).toFloat()
                textBlockH += 8f + tagH
            }

            if (draw) {
                val qtyX = if (isRtl) (widthPx - pad - qtyColW).toFloat() else pad.toFloat()
                val nameX = if (isRtl) pad.toFloat() else (pad + qtyColW + colGap).toFloat()

                canvas.save()
                canvas.translate(qtyX, rowStartY - 4f)
                qtyLayout.draw(canvas)
                canvas.restore()

                var ty = rowStartY
                canvas.save()
                canvas.translate(nameX, ty)
                nameLayout.draw(canvas)
                canvas.restore()
                ty += nameLayout.height

                if (variantLayout != null) {
                    ty += 4f
                    canvas.save()
                    canvas.translate(nameX, ty)
                    variantLayout.draw(canvas)
                    canvas.restore()
                    ty += variantLayout.height
                }

                if (tagLayout != null) {
                    ty += 8f
                    val tagLeft = if (isRtl) (nameX + nameColW - tagW) else nameX
                    val tagRect = RectF(tagLeft, ty, tagLeft + tagW, ty + tagH)
                    canvas.drawRect(tagRect, badgeBorder)
                    canvas.save()
                    canvas.translate(tagLeft + 14f, ty + 5f)
                    tagLayout.draw(canvas)
                    canvas.restore()
                }
            }

            val rowH = max(qtyLayout.height.toFloat(), textBlockH)
            y = rowStartY + rowH + 14f

            if (draw && index < doc.items.lastIndex) {
                canvas.drawLine(pad.toFloat(), y, (widthPx - pad).toFloat(), y, itemDivider)
            }
        }

        emitDashedRule(gapBefore = 8f, gapAfter = 14f)

        // Total item count (NO price!) with Barlow Condensed 900 number + Cairo-Black label
        val totalText = "${doc.totalPieces} ${labels.pieces}"
        val totalSpan = android.text.SpannableString(totalText).apply {
            val numLen = doc.totalPieces.toString().length
            setSpan(
                android.text.style.TypefaceSpan(barlowBlack),
                0,
                numLen,
                android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
            setSpan(
                android.text.style.RelativeSizeSpan(1.22f),
                0,
                numLen,
                android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
            )
        }
        val totalPaint = buildTextPaint(36f, bold = true, isArabic = isRtl, black = true)
        val totalLayout = buildLayout(totalSpan, totalPaint, contentW, Layout.Alignment.ALIGN_CENTER, isRtl)
        if (draw) {
            canvas.save()
            canvas.translate(pad.toFloat(), y)
            totalLayout.draw(canvas)
            canvas.restore()
        }
        y += totalLayout.height + 32f
        return ceil(y).toInt()
    }

    /**
     * Generates an offline, vector-crisp QR counter/table poster PDF (`a4`, `a5`, or `table_tent`).
     * Encodes strictly `qalart://join?code=...` via offline ZXing `BitMatrix` (zero external APIs).
     *
     * When neither `backgroundHex` nor `imageBytes` is supplied, preserves the exact classic
     * white + Forest Garden frame style. When either is supplied, renders the approved coloured
     * card style (`WD.a4`, `WD.a5`, `WD.tt`) with a solid white quiet-zone card around the QR code.
     */
    fun renderQrPosterPdf(doc: QrPosterDocument): PdfDocument {
        val decodedPicture = decodeValidatedPicture(doc.imageBytes)
        val useThemedStyle = doc.normalizedBackgroundHex != null || decodedPicture != null
        val pdf = PdfDocument()
        try {
            val pageInfo = PdfDocument.PageInfo.Builder(doc.size.widthPt, doc.size.heightPt, 1).create()
            val page = pdf.startPage(pageInfo)
            val canvas = page.canvas
            val baseBgHex = doc.normalizedBackgroundHex ?: PosterColorPalette.DEFAULT_THEMED_BG
            val bgColor = if (useThemedStyle) Color.parseColor(baseBgHex) else Color.WHITE
            canvas.drawColor(bgColor)

            if (doc.size == PosterSize.TABLE_TENT) {
                val halfH = doc.size.heightPt / 2f
                // Top half rotated 180 degrees so folding along the dashed midline makes a two-sided tent.
                canvas.save()
                canvas.clipRect(0f, 0f, doc.size.widthPt.toFloat(), halfH)
                canvas.translate(doc.size.widthPt.toFloat(), halfH)
                canvas.rotate(180f)
                if (useThemedStyle) {
                    drawThemedPosterFace(canvas, doc, doc.size.widthPt.toFloat(), halfH, compact = true, baseBgHex, decodedPicture)
                } else {
                    drawClassicPosterFace(canvas, doc, doc.size.widthPt.toFloat(), halfH, compact = true)
                }
                canvas.restore()

                // Fold guide line
                val foldColor = if (useThemedStyle) {
                    val ink = Color.parseColor(PosterColorPalette.bestInkFor(baseBgHex))
                    Color.argb(110, Color.red(ink), Color.green(ink), Color.blue(ink))
                } else {
                    Color.parseColor("#B8B0A0")
                }
                val foldPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = foldColor
                    strokeWidth = 1.2f
                    style = Paint.Style.STROKE
                    pathEffect = DashPathEffect(floatArrayOf(6f, 6f), 0f)
                }
                canvas.drawLine(18f, halfH, doc.size.widthPt - 18f, halfH, foldPaint)

                // Bottom half upright
                canvas.save()
                canvas.clipRect(0f, halfH, doc.size.widthPt.toFloat(), doc.size.heightPt.toFloat())
                canvas.translate(0f, halfH)
                if (useThemedStyle) {
                    drawThemedPosterFace(canvas, doc, doc.size.widthPt.toFloat(), halfH, compact = true, baseBgHex, decodedPicture)
                } else {
                    drawClassicPosterFace(canvas, doc, doc.size.widthPt.toFloat(), halfH, compact = true)
                }
                canvas.restore()
            } else {
                if (useThemedStyle) {
                    drawThemedPosterFace(
                        canvas,
                        doc,
                        doc.size.widthPt.toFloat(),
                        doc.size.heightPt.toFloat(),
                        compact = false,
                        baseBgHex,
                        decodedPicture,
                    )
                } else {
                    drawClassicPosterFace(
                        canvas,
                        doc,
                        doc.size.widthPt.toFloat(),
                        doc.size.heightPt.toFloat(),
                        compact = false,
                    )
                }
            }

            pdf.finishPage(page)
            return pdf
        } finally {
            decodedPicture?.recycle()
        }
    }

    private fun drawThemedPosterFace(
        canvas: Canvas,
        doc: QrPosterDocument,
        widthPt: Float,
        heightPt: Float,
        compact: Boolean,
        bgHex: String,
        picture: Bitmap?,
    ) {
        val labels = labelsFor(doc.locale)
        val isA4 = doc.size == PosterSize.A4 && !compact
        val inkColor = Color.parseColor(PosterColorPalette.bestInkFor(bgHex))
        val isRtl = doc.isRtl || ReceiptDocument.containsArabic(doc.storeName) || ReceiptDocument.containsArabic(doc.queueName)

        val margin = when {
            compact -> 18f
            isA4 -> 36f
            else -> 26f
        }
        val innerW = (widthPt - margin * 2).toInt().coerceAtLeast(100)
        var y = when {
            compact -> 12f
            isA4 -> 28f
            else -> 18f
        }

        // Heavy Cairo-Black business name (matches .PST h1 { font-size: 62px / 42px; font-weight: 900 })
        val maxStoreSize = when {
            compact -> 24f
            isA4 -> 62f
            else -> 42f
        }
        val storeNameText = doc.storeName.ifBlank { "Qalart" }
        val storeSize = fitTextSize(
            text = storeNameText,
            targetWidth = innerW * 0.96f,
            typeface = cairoBlack,
            minSize = if (compact) 16f else 28f,
            maxSize = maxStoreSize,
        )
        val storePaint = buildTextPaint(storeSize, bold = true, isArabic = isRtl, color = inkColor, black = true)
        val storeLayout = buildLayout(storeNameText, storePaint, innerW, Layout.Alignment.ALIGN_CENTER, isRtl)
        canvas.save()
        canvas.translate(margin, y)
        storeLayout.draw(canvas)
        canvas.restore()
        y += storeLayout.height + (if (compact) 1f else 2f)

        // Subtitle: scan hint + queue name (matches .PST p)
        val subText = if (doc.queueName.isNotBlank()) {
            "${labels.scanToJoin} · ${doc.queueName}"
        } else {
            labels.scanToJoin
        }
        val subSize = when {
            compact -> 10f
            isA4 -> 23f
            else -> 16f
        }
        val subPaint = buildTextPaint(subSize, bold = true, isArabic = isRtl, color = inkColor, black = true)
        val subLayout = buildLayout(subText, subPaint, innerW, Layout.Alignment.ALIGN_CENTER, isRtl)
        canvas.save()
        canvas.translate(margin, y)
        subLayout.draw(canvas)
        canvas.restore()
        y += subLayout.height + when {
            compact -> 8f
            isA4 -> 18f
            else -> 11f
        }

        // Solid WHITE rounded quiet-zone card. ZXing matrix uses margin=0 and we allocate
        // EXACTLY 4 modules of white quiet zone on every side so modules fill the card maximally.
        val reservedBottom = when {
            compact -> 60f
            isA4 -> 238f
            else -> 170f
        }
        val maxCardSize = when {
            compact -> 154f
            isA4 -> 364f
            else -> 250f
        }
        val cardSize = minOf(widthPt - margin * 2f, heightPt - y - reservedBottom, maxCardSize).coerceAtLeast(100f)
        val cardRadius = when {
            compact -> 18f
            isA4 -> 40f
            else -> 28f
        }
        val cardLeft = (widthPt - cardSize) / 2f
        val cardRect = RectF(cardLeft, y, cardLeft + cardSize, y + cardSize)
        val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.FILL
        }
        canvas.drawRoundRect(cardRect, cardRadius, cardRadius, cardPaint)

        val matrix = QrCodeMatrix.encodeMatrix(doc.joinPayload, margin = 0)
        val quietModules = 4
        val totalModules = matrix.width + quietModules * 2
        val cell = cardSize / totalModules.toFloat()
        drawRoundedQrMatrix(
            canvas = canvas,
            matrix = matrix,
            qrLeft = cardLeft + quietModules * cell,
            qrTop = y + quietModules * cell,
            cell = cell,
        )
        y += cardSize + when {
            compact -> 6f
            isA4 -> 14f
            else -> 10f
        }

        // Large Barlow Condensed 900 join code spanning the width of the QR card.
        val codeLetterSpacing = 0.05f
        val maxCodeSize = when {
            compact -> 46f
            isA4 -> 124f
            else -> 88f
        }
        val codeSize = fitTextSize(
            text = doc.code,
            targetWidth = cardSize * 0.96f,
            typeface = barlowBlack,
            letterSpacing = codeLetterSpacing,
            minSize = if (compact) 22f else 40f,
            maxSize = maxCodeSize,
        )
        val codePaint = buildTextPaint(
            sizePx = codeSize,
            bold = true,
            isArabic = false,
            color = inkColor,
            typefaceOverride = barlowBlack,
        )
        codePaint.letterSpacing = codeLetterSpacing
        val codeBounds = android.graphics.Rect()
        codePaint.getTextBounds(doc.code, 0, doc.code.length, codeBounds)
        val codeTightH = codeBounds.height().coerceAtLeast((codeSize * 0.7f).toInt())
        codePaint.textAlign = Paint.Align.CENTER
        canvas.drawText(doc.code, widthPt / 2f, y - codeBounds.top, codePaint)
        y += codeTightH + when {
            compact -> 4f
            isA4 -> 12f
            else -> 8f
        }

        // One-line instruction under the code (matches prototype queue.noTicketsBody in all 6 languages).
        val hintMaxW = when {
            compact -> (widthPt - margin * 2 - 96f).toInt().coerceAtLeast(110)
            isA4 -> 260
            else -> 186
        }
        val hintSize = when {
            compact -> 7.5f
            isA4 -> 17f
            else -> 12f
        }
        val hintPaint = buildTextPaint(hintSize, bold = true, isArabic = doc.isRtl, color = inkColor)
        val hintLayout = buildLayout(labels.joinCodeHint, hintPaint, hintMaxW, Layout.Alignment.ALIGN_CENTER, doc.isRtl)
        val hintLeft = (widthPt - hintMaxW) / 2f
        canvas.save()
        canvas.translate(hintLeft, y)
        hintLayout.draw(canvas)
        canvas.restore()

        // Large product picture tucked and cropped by the poster's bottom-end corner (matches WD.a4/a5/tt).
        if (picture != null) {
            val picBoxW = when {
                compact -> 108f
                isA4 -> 212f
                else -> 146f
            }
            val picBoxH = when {
                compact -> 98f
                isA4 -> 192f
                else -> 132f
            }
            val scale = min(picBoxW / picture.width.toFloat(), picBoxH / picture.height.toFloat())
            val drawW = picture.width * scale
            val drawH = picture.height * scale
            val overflowX = when {
                compact -> 20f
                isA4 -> 42f
                else -> 28f
            }
            val overflowY = when {
                compact -> 14f
                isA4 -> 34f
                else -> 24f
            }
            val dstLeft = if (isRtl) -overflowX else (widthPt - drawW + overflowX)
            val dstTop = heightPt - drawH + overflowY

            // Soft ground shadow oval behind the cutout
            val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(65, 0, 0, 0)
                style = Paint.Style.FILL
            }
            val shadowY = (dstTop + drawH * 0.86f).coerceAtMost(heightPt + 6f)
            canvas.drawOval(
                RectF(dstLeft + drawW * 0.12f, shadowY - 8f, dstLeft + drawW * 0.88f, shadowY + 8f),
                shadowPaint,
            )

            val picPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            canvas.drawBitmap(picture, null, RectF(dstLeft, dstTop, dstLeft + drawW, dstTop + drawH), picPaint)
        }
    }

    private fun drawClassicPosterFace(
        canvas: Canvas,
        doc: QrPosterDocument,
        widthPt: Float,
        heightPt: Float,
        compact: Boolean,
    ) {
        val labels = labelsFor(doc.locale)
        val margin = if (compact) 22f else 36f
        val innerW = (widthPt - margin * 2).toInt().coerceAtLeast(100)
        val forest = Color.parseColor("#236B43")
        val ink = Color.parseColor("#1B241E")
        val muted = Color.parseColor("#5B665F")

        // Subtle Forest Garden frame
        val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = forest
            strokeWidth = if (compact) 2f else 3f
            style = Paint.Style.STROKE
        }
        canvas.drawRoundRect(
            RectF(margin * 0.6f, margin * 0.6f, widthPt - margin * 0.6f, heightPt - margin * 0.6f),
            if (compact) 14f else 22f,
            if (compact) 14f else 22f,
            framePaint,
        )

        var y = if (compact) 26f else 56f
        val isRtl = doc.isRtl || ReceiptDocument.containsArabic(doc.storeName) || ReceiptDocument.containsArabic(doc.queueName)

        // Store name
        val storePaint = buildTextPaint(if (compact) 15f else 22f, bold = true, isArabic = isRtl, color = forest)
        val storeLayout = buildLayout(doc.storeName.ifBlank { "Qalart" }, storePaint, innerW, Layout.Alignment.ALIGN_CENTER, isRtl)
        canvas.save()
        canvas.translate(margin, y)
        storeLayout.draw(canvas)
        canvas.restore()
        y += storeLayout.height + (if (compact) 4f else 8f)

        // Queue name
        val qPaint = buildTextPaint(if (compact) 11.5f else 16f, bold = false, isArabic = isRtl, color = muted)
        val qLayout = buildLayout(doc.queueName, qPaint, innerW, Layout.Alignment.ALIGN_CENTER, isRtl)
        canvas.save()
        canvas.translate(margin, y)
        qLayout.draw(canvas)
        canvas.restore()
        y += qLayout.height + (if (compact) 10f else 22f)

        // High-contrast offline ZXing QR matrix with full quiet zone
        val qrAvailableH = heightPt - y - (if (compact) 72f else 150f)
        val qrSize = minOf(widthPt - margin * 2.8f, qrAvailableH).coerceIn(96f, if (doc.size == PosterSize.A4) 360f else 260f)
        val qrLeft = (widthPt - qrSize) / 2f
        val matrix = QrCodeMatrix.encodeMatrix(doc.joinPayload, margin = 0)
        val quietModules = 4
        val totalModules = matrix.width + quietModules * 2
        val cell = qrSize / totalModules.toFloat()

        val qrBg = Paint().apply { color = Color.WHITE; style = Paint.Style.FILL }
        canvas.drawRect(qrLeft, y, qrLeft + qrSize, y + qrSize, qrBg)

        drawRoundedQrMatrix(
            canvas = canvas,
            matrix = matrix,
            qrLeft = qrLeft + quietModules * cell,
            qrTop = y + quietModules * cell,
            cell = cell,
        )
        y += qrSize + (if (compact) 10f else 24f)

        // 6-char Join Code
        val codePaint = buildTextPaint(if (compact) 22f else 34f, bold = true, isArabic = false, color = ink)
        val codeLayout = buildLayout(doc.code, codePaint, innerW, Layout.Alignment.ALIGN_CENTER, rtl = false)
        canvas.save()
        canvas.translate(margin, y)
        codeLayout.draw(canvas)
        canvas.restore()
        y += codeLayout.height + (if (compact) 4f else 10f)

        // Scan hint
        val hintPaint = buildTextPaint(if (compact) 9.5f else 13f, bold = false, isArabic = doc.isRtl, color = muted)
        val hintLayout = buildLayout(labels.scanToJoin, hintPaint, innerW, Layout.Alignment.ALIGN_CENTER, doc.isRtl)
        canvas.save()
        canvas.translate(margin, y)
        hintLayout.draw(canvas)
        canvas.restore()
    }

    private fun decodeValidatedPicture(imageBytes: ByteArray?): Bitmap? {
        if (imageBytes == null || imageBytes.isEmpty()) return null
        if (PosterMediaValidator.validateImageBytes(imageBytes) !is PosterMediaValidator.Result.Valid) {
            return null
        }
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

            var sampleSize = 1
            while (max(bounds.outWidth / sampleSize, bounds.outHeight / sampleSize) > PosterMediaValidator.MAX_IMAGE_DIM_PX) {
                sampleSize *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sampleSize
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.size, opts)
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
    }

    private fun drawRoundedQrMatrix(
        canvas: Canvas,
        matrix: com.google.zxing.common.BitMatrix,
        qrLeft: Float,
        qrTop: Float,
        cell: Float,
    ) {
        val count = matrix.width
        val fgFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            style = Paint.Style.FILL
        }
        val fgStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            style = Paint.Style.STROKE
            strokeWidth = cell
        }
        val dotRadius = cell * 0.47f
        for (row in 0 until matrix.height) {
            for (col in 0 until count) {
                val inTop = row < 7
                val inBottom = row >= count - 7
                val inLeft = col < 7
                val inRight = col >= count - 7
                if ((inTop && inLeft) || (inTop && inRight) || (inBottom && inLeft)) continue
                if (matrix.get(col, row)) {
                    canvas.drawCircle(
                        qrLeft + (col + 0.5f) * cell,
                        qrTop + (row + 0.5f) * cell,
                        dotRadius,
                        fgFill,
                    )
                }
            }
        }
        val finders = arrayOf(
            Pair(0, 0),
            Pair(count - 7, 0),
            Pair(0, count - 7),
        )
        val outerR = cell * 1.9f
        val innerR = cell * 1.0f
        for ((fx, fy) in finders) {
            val baseX = qrLeft + fx * cell
            val baseY = qrTop + fy * cell
            canvas.drawRoundRect(
                RectF(baseX + 0.5f * cell, baseY + 0.5f * cell, baseX + 6.5f * cell, baseY + 6.5f * cell),
                outerR,
                outerR,
                fgStroke,
            )
            canvas.drawRoundRect(
                RectF(baseX + 2f * cell, baseY + 2f * cell, baseX + 5f * cell, baseY + 5f * cell),
                innerR,
                innerR,
                fgFill,
            )
        }
    }

    private fun emitKeyValueRow(
        canvas: Canvas,
        label: String,
        value: String,
        pad: Int,
        contentW: Int,
        widthPx: Int,
        y: Float,
        sizePx: Float,
        bold: Boolean,
        isRtl: Boolean,
        draw: Boolean,
    ): Int {
        val valColW = (contentW * 0.44f).toInt().coerceAtLeast(100)
        val lblColW = (contentW - valColW - 12).coerceAtLeast(100)
        val lblPaint = buildTextPaint(sizePx, bold, isRtl || ReceiptDocument.containsArabic(label))
        val valPaint = buildTextPaint(sizePx, bold, isArabic = false)
        val lblLayout = buildLayout(label, lblPaint, lblColW, Layout.Alignment.ALIGN_NORMAL, isRtl)
        val valLayout = buildLayout(
            value,
            valPaint,
            valColW,
            if (isRtl) Layout.Alignment.ALIGN_NORMAL else Layout.Alignment.ALIGN_OPPOSITE,
            rtl = false,
        )
        if (draw) {
            val lblX = if (isRtl) pad + valColW + 12f else pad.toFloat()
            val valX = if (isRtl) pad.toFloat() else (widthPx - pad - valColW).toFloat()
            canvas.save()
            canvas.translate(lblX, y)
            lblLayout.draw(canvas)
            canvas.restore()

            canvas.save()
            canvas.translate(valX, y)
            valLayout.draw(canvas)
            canvas.restore()
        }
        return maxOf(lblLayout.height, valLayout.height)
    }

    companion object {
        /** 80mm paper width in PostScript points (`80 / 25.4 * 72 ≈ 226.77pt`). */
        const val RECEIPT_PDF_WIDTH_PT = 226

        /** Safety ceiling preventing extreme bitmap allocation OOMs (~1600mm long receipt). */
        const val MAX_RECEIPT_HEIGHT_PX = 6000
    }
}
