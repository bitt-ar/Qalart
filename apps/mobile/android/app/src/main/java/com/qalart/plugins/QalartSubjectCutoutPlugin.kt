package com.qalart.plugins

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min

/**
 * On-device ML Kit Subject Segmentation plugin.
 *
 * Images are decoded, segmented, cropped, and re-encoded strictly on-device
 * and never leave the phone. The ML Kit module is installed on demand via
 * Play Services ModuleInstallClient; when Play Services is unavailable, the
 * device is offline before first download, or segmentation fails, the plugin
 * resolves cleanly with `{ ok: false, reason }` so the UI can fall back to
 * a clean rounded crop.
 */
@CapacitorPlugin(name = "QalartSubjectCutout")
class QalartSubjectCutoutPlugin : Plugin() {
    companion object {
        private const val MAX_BASE64_BYTES = 10 * 1024 * 1024
        private const val MAX_BITMAP_SIDE = 768
        private const val ALPHA_THRESHOLD = 48
        private val ALLOWED_MIME_PREFIXES = listOf(
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/png;base64,",
            "data:image/webp;base64,",
        )
    }

    @PluginMethod
    fun segment(call: PluginCall) {
        val dataUrl = call.getString("dataUrl")?.trim().orEmpty()
        if (dataUrl.isEmpty()) {
            resolveFallback(call, "invalid_input")
            return
        }

        val prefix = ALLOWED_MIME_PREFIXES.firstOrNull { dataUrl.startsWith(it, ignoreCase = true) }
        if (prefix == null) {
            resolveFallback(call, "invalid_input")
            return
        }

        val base64Body = dataUrl.substring(prefix.length)
        if (base64Body.isEmpty() || base64Body.length > (MAX_BASE64_BYTES * 4) / 3 + 16) {
            resolveFallback(call, "invalid_input")
            return
        }

        val availability = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        if (availability != ConnectionResult.SUCCESS) {
            resolveFallback(call, "no_play_services")
            return
        }

        val rawBytes = try {
            Base64.decode(base64Body, Base64.DEFAULT)
        } catch (_: IllegalArgumentException) {
            resolveFallback(call, "invalid_input")
            return
        }

        if (rawBytes.isEmpty() || rawBytes.size > MAX_BASE64_BYTES) {
            resolveFallback(call, "invalid_input")
            return
        }

        val sourceBitmap = decodeScaledBitmap(rawBytes)
        if (sourceBitmap == null) {
            resolveFallback(call, "decode_failed")
            return
        }

        val options = SubjectSegmenterOptions.Builder()
            .enableForegroundBitmap()
            .build()
        val segmenter = SubjectSegmentation.getClient(options)
        val moduleInstallClient = ModuleInstall.getClient(context)

        moduleInstallClient.areModulesAvailable(segmenter)
            .addOnSuccessListener { response ->
                if (response.areModulesAvailable()) {
                    runSegmentation(call, segmenter, sourceBitmap)
                } else {
                    if (!isNetworkAvailable()) {
                        safeRecycle(sourceBitmap)
                        safeClose(segmenter)
                        resolveFallback(call, "offline")
                        return@addOnSuccessListener
                    }
                    val request = ModuleInstallRequest.newBuilder()
                        .addApi(segmenter)
                        .build()
                    moduleInstallClient.installModules(request)
                        .addOnSuccessListener { installResponse ->
                            if (installResponse.areModulesAlreadyInstalled()) {
                                runSegmentation(call, segmenter, sourceBitmap)
                            } else {
                                // Module download started in background; fall back cleanly now.
                                safeRecycle(sourceBitmap)
                                safeClose(segmenter)
                                resolveFallback(call, "downloading")
                            }
                        }
                        .addOnFailureListener {
                            safeRecycle(sourceBitmap)
                            safeClose(segmenter)
                            resolveFallback(call, if (isNetworkAvailable()) "download_failed" else "offline")
                        }
                }
            }
            .addOnFailureListener {
                safeRecycle(sourceBitmap)
                safeClose(segmenter)
                resolveFallback(call, "no_play_services")
            }
    }

    private fun runSegmentation(
        call: PluginCall,
        segmenter: SubjectSegmenter,
        sourceBitmap: Bitmap,
    ) {
        val inputImage = try {
            InputImage.fromBitmap(sourceBitmap, 0)
        } catch (_: Throwable) {
            safeRecycle(sourceBitmap)
            safeClose(segmenter)
            resolveFallback(call, "failed")
            return
        }

        segmenter.process(inputImage)
            .addOnSuccessListener { result ->
                val fg = result.foregroundBitmap
                if (fg == null) {
                    safeRecycle(sourceBitmap)
                    safeClose(segmenter)
                    resolveFallback(call, "no_subject")
                    return@addOnSuccessListener
                }

                try {
                    val encoded = buildCutoutPayload(fg)
                    if (encoded == null) {
                        resolveFallback(call, "no_subject")
                    } else {
                        call.resolve(encoded)
                    }
                } catch (_: Throwable) {
                    resolveFallback(call, "failed")
                } finally {
                    safeRecycle(fg)
                    safeRecycle(sourceBitmap)
                    safeClose(segmenter)
                }
            }
            .addOnFailureListener {
                safeRecycle(sourceBitmap)
                safeClose(segmenter)
                resolveFallback(call, "failed")
            }
    }

    private fun buildCutoutPayload(fg: Bitmap): JSObject? {
        val w = fg.width
        val h = fg.height
        val pixels = IntArray(w * h)
        fg.getPixels(pixels, 0, w, 0, 0, w, h)

        var minX = w
        var minY = h
        var maxX = -1
        var maxY = -1
        var opaqueCount = 0L
        var sumR = 0L
        var sumG = 0L
        var sumB = 0L

        for (y in 0 until h) {
            val rowOffset = y * w
            for (x in 0 until w) {
                val px = pixels[rowOffset + x]
                val a = Color.alpha(px)
                if (a >= ALPHA_THRESHOLD) {
                    opaqueCount++
                    sumR += Color.red(px)
                    sumG += Color.green(px)
                    sumB += Color.blue(px)
                    if (x < minX) minX = x
                    if (x > maxX) maxX = x
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
        }

        if (!SubjectCutoutColorPicker.isUsefulForegroundRatio(opaqueCount, (w.toLong() * h.toLong())) || maxX < minX || maxY < minY) {
            return null
        }

        val pad = max(4, (min(w, h) * 0.03f).toInt())
        val cx = max(0, minX - pad)
        val cy = max(0, minY - pad)
        val cw = min(w - cx, (maxX - minX + 1) + pad * 2)
        val ch = min(h - cy, (maxY - minY + 1) + pad * 2)

        val cropped = Bitmap.createBitmap(fg, cx, cy, cw, ch)
        val out = ByteArrayOutputStream()
        try {
            cropped.compress(Bitmap.CompressFormat.PNG, 95, out)
        } finally {
            if (cropped !== fg) safeRecycle(cropped)
        }

        val avgR = (sumR / opaqueCount).toInt().coerceIn(0, 255)
        val avgG = (sumG / opaqueCount).toInt().coerceIn(0, 255)
        val avgB = (sumB / opaqueCount).toInt().coerceIn(0, 255)
        val colorKey = SubjectCutoutColorPicker.pickKey(avgR, avgG, avgB)
        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)

        return JSObject().apply {
            put("ok", true)
            put("cutoutDataUrl", "data:image/png;base64,$b64")
            put("colorKey", colorKey)
            put("avgRgb", JSArray().apply {
                put(avgR)
                put(avgG)
                put(avgB)
            })
        }
    }

    private fun decodeScaledBitmap(bytes: ByteArray): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sample = 1
        while (bounds.outWidth / sample > MAX_BITMAP_SIDE * 2 || bounds.outHeight / sample > MAX_BITMAP_SIDE * 2) {
            sample *= 2
        }

        val decoded = BitmapFactory.decodeByteArray(
            bytes,
            0,
            bytes.size,
            BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: return null

        val largest = max(decoded.width, decoded.height)
        if (largest <= MAX_BITMAP_SIDE) return decoded

        val scale = MAX_BITMAP_SIDE.toFloat() / largest.toFloat()
        val targetW = max(1, (decoded.width * scale).toInt())
        val targetH = max(1, (decoded.height * scale).toInt())
        val scaled = Bitmap.createScaledBitmap(decoded, targetW, targetH, true)
        if (scaled !== decoded) safeRecycle(decoded)
        return scaled
    }

    private fun isNetworkAvailable(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun resolveFallback(call: PluginCall, reason: String) {
        call.resolve(JSObject().apply {
            put("ok", false)
            put("reason", reason)
        })
    }

    private fun safeRecycle(bmp: Bitmap) {
        if (!bmp.isRecycled) bmp.recycle()
    }

    private fun safeClose(segmenter: SubjectSegmenter) {
        try {
            segmenter.close()
        } catch (_: Throwable) {
            // Ignore close errors during teardown.
        }
    }
}
