package com.qalart.plugins.printer

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.qalart.R
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * Native Kotlin Capacitor plugin (`QalartPrinter`):
 * - `printReceipt`: 80mm ESC/POS TCP thermal print with strict RFC1918 SSRF guard and
 *   automatic offline 80mm `PdfDocument` + Android `PrintManager` fallback.
 * - `printKitchenTicket`: 80mm ESC/POS kitchen slip (large numbers, quantities, change badges, NO prices)
 *   using the exact same SSRF guard and PDF fallback.
 * - `testPrint`: compact localized 80mm test slip validating IP/port connectivity.
 * - `printQrPoster`: offline high-contrast A4 / A5 / table-tent QR poster using ZXing + `PdfDocument`,
 *   with optional colour theme and validated cutout picture.
 */
@CapacitorPlugin(name = "QalartPrinter")
class QalartPrinterPlugin : Plugin() {
    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "qalart-printer-worker").apply { isDaemon = true }
    }
    private val mainHandler = Handler(Looper.getMainLooper())
    private val renderer by lazy { ReceiptRenderer(context.applicationContext) }

    override fun handleOnDestroy() {
        executor.shutdownNow()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun printReceipt(call: PluginCall) {
        val doc = parseReceiptDocument(call, isTestPrint = false)
        val printerIp = call.getString("printerIp")?.trim().orEmpty()
        val printerPort = call.getInt("printerPort", PrinterNetworkGuard.DEFAULT_PORT)
            ?: PrinterNetworkGuard.DEFAULT_PORT
        val forcePdf = call.getBoolean("forcePdf", false) == true

        executeReceiptPrint(call, doc, printerIp, printerPort, forcePdf)
    }

    @PluginMethod
    fun testPrint(call: PluginCall) {
        val doc = parseReceiptDocument(call, isTestPrint = true)
        val printerIp = call.getString("printerIp")?.trim().orEmpty()
        val printerPort = call.getInt("printerPort", PrinterNetworkGuard.DEFAULT_PORT)
            ?: PrinterNetworkGuard.DEFAULT_PORT
        val forcePdf = call.getBoolean("forcePdf", false) == true

        executeReceiptPrint(call, doc, printerIp, printerPort, forcePdf)
    }

    @PluginMethod
    fun printKitchenTicket(call: PluginCall) {
        val doc = parseKitchenTicketDocument(call)
        val printerIp = call.getString("printerIp")?.trim().orEmpty()
        val printerPort = call.getInt("printerPort", PrinterNetworkGuard.DEFAULT_PORT)
            ?: PrinterNetworkGuard.DEFAULT_PORT
        val forcePdf = call.getBoolean("forcePdf", false) == true

        executeThermalOrPdfPrint(
            call = call,
            printerIp = printerIp,
            printerPort = printerPort,
            forcePdf = forcePdf,
            jobName = "Qalart-Kitchen-${doc.ticketCode.ifBlank { "ORDER" }}",
            renderBitmap = { renderer.renderKitchenTicketBitmap(doc) },
            renderPdf = { renderer.renderKitchenTicketPdf(doc) },
        )
    }

    @PluginMethod
    fun printQrPoster(call: PluginCall) {
        val storeName = ReceiptDocument.sanitize(call.getString("storeName"), 80).ifBlank { "Qalart" }
        val queueName = ReceiptDocument.sanitize(call.getString("queueName"), 80)
        val rawCode = call.getString("code")?.trim().orEmpty()
        val inviteToken = call.getString("inviteToken")?.trim()
        val locale = call.getString("locale")?.trim().orEmpty().ifBlank { "en" }
        val size = PosterSize.fromWire(call.getString("size"))
        val backgroundHex = PosterColorPalette.normalizeHex(call.getString("colorHex"))
        val rawImageBase64 = call.getString("imageBase64")
        val imageMimeType = call.getString("imageMimeType")
        val validatedImageBytes = if (!rawImageBase64.isNullOrBlank()) {
            when (val res = PosterMediaValidator.validateBase64Image(rawImageBase64, imageMimeType)) {
                is PosterMediaValidator.Result.Valid -> res.bytes
                is PosterMediaValidator.Result.Invalid -> null
            }
        } else {
            null
        }

        val joinPayload = try {
            QrCodeMatrix.buildJoinPayload(rawCode, inviteToken)
        } catch (e: Exception) {
            call.resolve(
                JSObject()
                    .put("ok", false)
                    .put("mode", "pdf")
                    .put("size", size.wireValue)
                    .put("error", e.message ?: "Invalid QR code payload."),
            )
            return
        }

        val doc = QrPosterDocument(
            storeName = storeName,
            queueName = queueName,
            code = rawCode.uppercase(Locale.US),
            joinPayload = joinPayload,
            size = size,
            locale = locale,
            backgroundHex = backgroundHex,
            imageBytes = validatedImageBytes,
            framed = call.getBoolean("framed") == true,
        )

        executor.execute {
            try {
                val pdf = renderer.renderQrPosterPdf(doc)
                val mediaSize = when (size) {
                    PosterSize.A4 -> PrintAttributes.MediaSize.ISO_A4
                    PosterSize.A5, PosterSize.TABLE_TENT -> PrintAttributes.MediaSize.ISO_A5
                }
                val colorMode = if (doc.hasCustomStyle) {
                    PrintAttributes.COLOR_MODE_COLOR
                } else {
                    PrintAttributes.COLOR_MODE_MONOCHROME
                }
                val attrs = PrintAttributes.Builder()
                    .setMediaSize(mediaSize)
                    .setColorMode(colorMode)
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build()

                mainHandler.post {
                    val launched = launchPrintManager(
                        jobName = "Qalart-QR-${doc.code}",
                        pdf = pdf,
                        attributes = attrs,
                    )
                    if (launched) {
                        call.resolve(
                            JSObject()
                                .put("ok", true)
                                .put("mode", "pdf")
                                .put("size", size.wireValue)
                                .put("joinPayload", joinPayload),
                        )
                    } else {
                        pdf.close()
                        call.resolve(
                            JSObject()
                                .put("ok", false)
                                .put("mode", "pdf")
                                .put("size", size.wireValue)
                                .put("error", "PrintManager unavailable on this device."),
                        )
                    }
                }
            } catch (e: Exception) {
                call.resolve(
                    JSObject()
                        .put("ok", false)
                        .put("mode", "pdf")
                        .put("size", size.wireValue)
                        .put("error", e.message ?: "Failed to generate QR poster PDF."),
                )
            }
        }
    }

    private fun executeReceiptPrint(
        call: PluginCall,
        doc: ReceiptDocument,
        printerIp: String,
        printerPort: Int,
        forcePdf: Boolean,
    ) {
        executeThermalOrPdfPrint(
            call = call,
            printerIp = printerIp,
            printerPort = printerPort,
            forcePdf = forcePdf,
            jobName = "Qalart-Receipt-${doc.ticketCode.ifBlank { "TEST" }}",
            renderBitmap = { renderer.renderReceiptBitmap(doc) },
            renderPdf = { renderer.renderReceiptPdf(doc) },
        )
    }

    private fun executeThermalOrPdfPrint(
        call: PluginCall,
        printerIp: String,
        printerPort: Int,
        forcePdf: Boolean,
        jobName: String,
        renderBitmap: () -> android.graphics.Bitmap,
        renderPdf: () -> PdfDocument,
    ) {
        executor.execute {
            var fallbackReason: String? = null

            if (!forcePdf && printerIp.isNotEmpty()) {
                when (val validation = PrinterNetworkGuard.validateAndResolve(printerIp, printerPort)) {
                    is PrinterNetworkGuard.ValidationResult.Rejected -> {
                        fallbackReason = validation.reason
                    }
                    is PrinterNetworkGuard.ValidationResult.Ok -> {
                        val bitmap = renderBitmap()
                        try {
                            val w = bitmap.width
                            val h = bitmap.height
                            val pixels = IntArray(w * h)
                            bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
                            val commands = EscPosRasterEncoder.encodeRasterJob(pixels, w, h)
                            PrinterNetworkGuard.sendWriteOnly(validation.target, commands)
                            call.resolve(
                                JSObject()
                                    .put("ok", true)
                                    .put("mode", "thermal")
                                    .put("ip", validation.target.hostLiteral)
                                    .put("port", validation.target.port),
                            )
                            return@execute
                        } catch (e: Exception) {
                            fallbackReason = e.message ?: "Network thermal print failed."
                        } finally {
                            bitmap.recycle()
                        }
                    }
                }
            }

            // Automatic offline 80mm PdfDocument fallback via Android PrintManager.
            try {
                val pdf = renderPdf()
                val heightMils = (pdf.pages.firstOrNull()?.pageHeight ?: 400) * 1000 / 72
                val mediaSize = PrintAttributes.MediaSize(
                    "qalart_roll_80mm",
                    "80mm Roll",
                    3150, // 80mm in mils
                    heightMils.coerceAtLeast(2000),
                )
                val attrs = PrintAttributes.Builder()
                    .setMediaSize(mediaSize)
                    .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build()

                mainHandler.post {
                    val launched = launchPrintManager(
                        jobName = jobName,
                        pdf = pdf,
                        attributes = attrs,
                    )
                    if (launched) {
                        val res = JSObject()
                            .put("ok", true)
                            .put("mode", "pdf")
                        if (!fallbackReason.isNullOrBlank()) {
                            res.put("fallbackReason", fallbackReason)
                        }
                        call.resolve(res)
                    } else {
                        pdf.close()
                        call.resolve(
                            JSObject()
                                .put("ok", false)
                                .put("mode", "pdf")
                                .put("error", fallbackReason ?: "PrintManager unavailable on this device."),
                        )
                    }
                }
            } catch (e: Exception) {
                call.resolve(
                    JSObject()
                        .put("ok", false)
                        .put("mode", "pdf")
                        .put("error", e.message ?: fallbackReason ?: "Failed to render print PDF."),
                )
            }
        }
    }

    private fun parseKitchenTicketDocument(call: PluginCall): KitchenTicketDocument {
        val locale = call.getString("locale")?.trim().orEmpty().ifBlank { "en" }
        val storeName = ReceiptDocument.sanitize(call.getString("storeName"), 80).ifBlank { "Qalart" }
        val queueName = ReceiptDocument.sanitize(call.getString("queueName"), 80).ifBlank { null }
        val subQueueName = ReceiptDocument.sanitize(call.getString("subQueueName"), 80).ifBlank { null }
        val ticketCode = ReceiptDocument.sanitize(call.getString("ticketCode"), 24).ifBlank { "000" }
        val guestName = ReceiptDocument.sanitize(call.getString("guestName"), 60).ifBlank { null }
        val nowStamp = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date())
        val timestampText = ReceiptDocument.sanitize(call.getString("timestamp"), 48).ifBlank { nowStamp }

        val items = ArrayList<KitchenLineItem>()
        val rawItems: JSArray? = call.getArray("items")
        if (rawItems != null) {
            val count = minOf(rawItems.length(), 100)
            for (i in 0 until count) {
                val obj = rawItems.optJSONObject(i) ?: continue
                val name = ReceiptDocument.sanitize(obj.optString("name"), 80)
                if (name.isEmpty()) continue
                val rawQty = obj.optInt("qty", 1).coerceIn(0, 999)
                val hasPrev = obj.has("previousQty") && !obj.isNull("previousQty")
                val prevQty = if (hasPrev) obj.optInt("previousQty", 0).coerceIn(0, 999) else null
                val rawChange = if (obj.has("change") && !obj.isNull("change")) obj.optString("change") else null
                val change = KitchenItemChange.fromWire(rawChange, rawQty, prevQty)
                if (rawQty == 0 && change != KitchenItemChange.REMOVED) continue
                val variant = ReceiptDocument.sanitize(obj.optString("variantLabel"), 40).ifBlank { null }
                items.add(KitchenLineItem(name, rawQty, variant, prevQty, change))
            }
        }

        return KitchenTicketDocument(
            storeName = storeName,
            queueName = queueName,
            subQueueName = subQueueName,
            ticketCode = ticketCode,
            guestName = guestName,
            timestampText = timestampText,
            items = items,
            locale = locale,
        )
    }

    private fun parseReceiptDocument(call: PluginCall, isTestPrint: Boolean): ReceiptDocument {
        val locale = call.getString("locale")?.trim().orEmpty().ifBlank { "en" }
        val storeName = ReceiptDocument.sanitize(call.getString("storeName"), 80).ifBlank { "Qalart" }
        val storePhone = ReceiptDocument.sanitize(call.getString("storePhone"), 40).ifBlank { null }
        val storeAddress = ReceiptDocument.sanitize(call.getString("storeAddress"), 160).ifBlank { null }
        val queueName = ReceiptDocument.sanitize(call.getString("queueName"), 80).ifBlank { null }
        val subQueueName = ReceiptDocument.sanitize(call.getString("subQueueName"), 80).ifBlank { null }
        val ticketCode = ReceiptDocument.sanitize(call.getString("ticketCode"), 24)
            .ifBlank { if (isTestPrint) "TEST-001" else "#A-001" }
        val guestName = ReceiptDocument.sanitize(call.getString("guestName"), 60).ifBlank { null }
        val nowStamp = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date())
        val timestampText = ReceiptDocument.sanitize(call.getString("timestamp"), 48).ifBlank { nowStamp }
        val subtotalText = ReceiptDocument.sanitize(call.getString("subtotalText"), 32).ifBlank { null }
        val totalText = ReceiptDocument.sanitize(call.getString("totalText"), 32).ifBlank { null }
        val footer = ReceiptDocument.sanitize(call.getString("receiptFooter"), 200, allowNewlines = true)
            .ifBlank { null }

        val joinPayload = call.getString("joinCode")?.takeIf { it.isNotBlank() }?.let {
            try {
                QrCodeMatrix.buildJoinPayload(it)
            } catch (_: IllegalArgumentException) {
                null
            }
        }

        val items = ArrayList<ReceiptLineItem>()
        val rawItems: JSArray? = call.getArray("items")
        if (rawItems != null) {
            val count = minOf(rawItems.length(), 100)
            for (i in 0 until count) {
                val obj = rawItems.optJSONObject(i) ?: continue
                val name = ReceiptDocument.sanitize(obj.optString("name"), 80)
                if (name.isEmpty()) continue
                val qty = obj.optInt("qty", 1).coerceIn(1, 999)
                val unitText = ReceiptDocument.sanitize(obj.optString("unitPriceText"), 32)
                val lineText = ReceiptDocument.sanitize(obj.optString("lineTotalText"), 32)
                val variant = ReceiptDocument.sanitize(obj.optString("variantLabel"), 24).ifBlank { null }
                items.add(ReceiptLineItem(name, qty, unitText, lineText, variant))
            }
        }

        return ReceiptDocument(
            storeName = storeName,
            storePhone = storePhone,
            storeAddress = storeAddress,
            queueName = queueName,
            subQueueName = subQueueName,
            ticketCode = ticketCode,
            guestName = guestName,
            timestampText = timestampText,
            items = items,
            subtotalText = subtotalText,
            totalText = totalText,
            footer = footer,
            locale = locale,
            isTestPrint = isTestPrint,
            joinPayload = joinPayload,
        )
    }

    private fun launchPrintManager(
        jobName: String,
        pdf: PdfDocument,
        attributes: PrintAttributes,
    ): Boolean {
        val hostActivity = activity ?: return false
        val printManager = hostActivity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
            ?: return false
        printManager.print(jobName, PdfStreamAdapter(jobName, pdf), attributes)
        return true
    }

    private class PdfStreamAdapter(
        private val jobName: String,
        private val pdf: PdfDocument,
    ) : PrintDocumentAdapter() {
        private var closed = false

        override fun onLayout(
            oldAttributes: PrintAttributes?,
            newAttributes: PrintAttributes?,
            cancellationSignal: CancellationSignal?,
            callback: LayoutResultCallback,
            extras: Bundle?,
        ) {
            if (cancellationSignal?.isCanceled == true) {
                callback.onLayoutCancelled()
                return
            }
            val info = PrintDocumentInfo.Builder("$jobName.pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(pdf.pages.size.coerceAtLeast(1))
                .build()
            callback.onLayoutFinished(info, true)
        }

        override fun onWrite(
            pages: Array<out PageRange>?,
            destination: ParcelFileDescriptor,
            cancellationSignal: CancellationSignal?,
            callback: WriteResultCallback,
        ) {
            if (cancellationSignal?.isCanceled == true) {
                callback.onWriteCancelled()
                return
            }
            try {
                FileOutputStream(destination.fileDescriptor).use { out ->
                    pdf.writeTo(out)
                    out.flush()
                }
                callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } catch (e: IOException) {
                callback.onWriteFailed(e.message)
            }
        }

        override fun onFinish() {
            if (!closed) {
                closed = true
                try {
                    pdf.close()
                } catch (_: Exception) {
                    // Ignore close error.
                }
            }
            super.onFinish()
        }
    }

    /**
     * Persists generated `.xlsx` / `.csv` exports directly into the device's public Downloads
     * folder via MediaStore (API 29+) so Android WebView `<a download>` silent no-ops never lose files.
     */
    @PluginMethod
    fun saveFileToDownloads(call: PluginCall) {
        val rawName = call.getString("filename")?.trim().orEmpty()
        val base64 = call.getString("base64").orEmpty()
        val mimeType = call.getString("mimeType")?.trim().orEmpty()
            .ifBlank { "application/octet-stream" }

        val safeName = rawName
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .trimStart('.')
            .take(120)
            .ifBlank { "qalart-export.xlsx" }

        if (base64.isEmpty()) {
            call.resolve(JSObject().put("ok", false).put("error", "Empty export data."))
            return
        }

        executor.execute {
            try {
                val bytes = Base64.decode(base64, Base64.DEFAULT)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val resolver = context.contentResolver
                    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: throw IOException("Failed to create file in Downloads.")
                    resolver.openOutputStream(uri)?.use { out ->
                        out.write(bytes)
                        out.flush()
                    } ?: throw IOException("Failed to open Downloads output stream.")
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)

                    var actualName = safeName
                    resolver.query(
                        uri,
                        arrayOf(MediaStore.Downloads.DISPLAY_NAME),
                        null,
                        null,
                        null,
                    )?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val col = cursor.getColumnIndex(MediaStore.Downloads.DISPLAY_NAME)
                            if (col >= 0) {
                                actualName = cursor.getString(col)?.takeIf { it.isNotBlank() } ?: safeName
                            }
                        }
                    }

                    postDownloadNotification(actualName, uri, mimeType)

                    call.resolve(
                        JSObject()
                            .put("ok", true)
                            .put("filename", actualName)
                            .put("uri", uri.toString())
                            .put("sizeBytes", bytes.size),
                    )
                } else {
                    @Suppress("DEPRECATION")
                    val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    if (!dir.exists()) dir.mkdirs()
                    val outFile = File(dir, safeName)
                    FileOutputStream(outFile).use { out ->
                        out.write(bytes)
                        out.flush()
                    }
                    call.resolve(
                        JSObject()
                            .put("ok", true)
                            .put("filename", safeName)
                            .put("uri", outFile.toURI().toString())
                            .put("sizeBytes", bytes.size),
                    )
                }
            } catch (e: Exception) {
                call.resolve(
                    JSObject()
                        .put("ok", false)
                        .put("error", e.message ?: "Failed to save file to Downloads."),
                )
            }
        }
    }

    /**
     * Opens a saved Downloads file via the system viewer, or falls back to the Downloads app
     * when no spreadsheet/CSV viewer is installed.
     */
    @PluginMethod
    fun openDownloadedFile(call: PluginCall) {
        val rawUri = call.getString("uri")?.trim().orEmpty()
        val mimeType = call.getString("mimeType")?.trim().orEmpty()
            .ifBlank { "*/*" }

        Handler(Looper.getMainLooper()).post {
            try {
                if (rawUri.isNotEmpty()) {
                    val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(Uri.parse(rawUri), mimeType)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    if (viewIntent.resolveActivity(context.packageManager) != null) {
                        context.startActivity(viewIntent)
                        call.resolve(JSObject().put("ok", true).put("mode", "viewer"))
                        return@post
                    }
                }
                val downloadsIntent = Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(downloadsIntent)
                call.resolve(JSObject().put("ok", true).put("mode", "downloads"))
            } catch (e: Exception) {
                call.resolve(
                    JSObject()
                        .put("ok", false)
                        .put("error", e.message ?: "Unable to open Downloads."),
                )
            }
        }
    }

    private fun postDownloadNotification(filename: String, uri: Uri, mimeType: String) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS,
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) return
            }
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channelId = "qalart_downloads"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    channelId,
                    context.getString(R.string.qalart_channel_downloads_name),
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = context.getString(R.string.qalart_channel_downloads_desc)
                }
                nm.createNotificationChannel(channel)
            }
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mimeType)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val targetIntent = if (viewIntent.resolveActivity(context.packageManager) != null) {
                viewIntent
            } else {
                Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            val pi = PendingIntent.getActivity(
                context,
                filename.hashCode(),
                targetIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_qalart)
                .setColor(0xFF1F603B.toInt())
                .setContentTitle(filename)
                .setContentText(context.getString(R.string.qalart_downloads_saved))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            nm.notify(filename.hashCode(), notification)
        } catch (_: Exception) {
            // Notification is best-effort; file is already saved in Downloads.
        }
    }
}
