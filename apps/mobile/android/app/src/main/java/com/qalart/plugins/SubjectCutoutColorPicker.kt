package com.qalart.plugins

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Pure JVM helper that selects a contrasting card background key (`a`..`g`)
 * from a foreground subject's average RGB color, and parses JPEG EXIF
 * orientation tags without any extra Android dependency.
 *
 * Palette reference (from `src/v3/look/index.ts`):
 * - a: cream #F6E4C8
 * - b: blush #F9C6D0
 * - c: plum  #45132C
 * - d: coral #FF6A3A
 * - e: mint  #BDE4C6
 * - f: blue  #2340E8
 * - g: gold  #FFC73A
 */
object SubjectCutoutColorPicker {
    fun pickKey(r: Int, g: Int, b: Int): String {
        val rc = r.coerceIn(0, 255)
        val gc = g.coerceIn(0, 255)
        val bc = b.coerceIn(0, 255)

        val luma = 0.2126 * rc + 0.7152 * gc + 0.0722 * bc
        if (luma < 72.0) return "a"
        if (luma > 208.0) return "c"

        val rf = rc / 255.0
        val gf = gc / 255.0
        val bf = bc / 255.0
        val maxC = max(rf, max(gf, bf))
        val minC = min(rf, min(gf, bf))
        val delta = maxC - minC

        if (delta < 0.12) {
            return if (luma < 140.0) "g" else "c"
        }

        val rawHue = when (maxC) {
            rf -> 60.0 * (((gf - bf) / delta) % 6.0)
            gf -> 60.0 * (((bf - rf) / delta) + 2.0)
            else -> 60.0 * (((rf - gf) / delta) + 4.0)
        }
        val hue = if (rawHue < 0.0) rawHue + 360.0 else rawHue

        return when {
            hue < 48.0 || hue >= 330.0 -> "e"
            hue < 165.0 -> "b"
            hue < 255.0 -> "g"
            else -> "a"
        }
    }

    fun isUsefulForegroundRatio(opaquePixels: Long, totalPixels: Long): Boolean {
        if (totalPixels <= 0L) return false
        val ratio = opaquePixels.toDouble() / totalPixels.toDouble()
        return ratio >= 0.01 && ratio <= 0.96 && abs(ratio) > 0.0
    }

    /**
     * Reads JPEG EXIF orientation tag (0x0112) from raw bytes.
     * Returns EXIF orientation value `1..8` (default `1` if absent or non-JPEG).
     */
    fun readJpegExifOrientation(bytes: ByteArray): Int {
        if (bytes.size < 12) return 1
        if ((bytes[0].toInt() and 0xFF) != 0xFF || (bytes[1].toInt() and 0xFF) != 0xD8) {
            return 1
        }
        var offset = 2
        while (offset + 4 <= bytes.size) {
            if ((bytes[offset].toInt() and 0xFF) != 0xFF) return 1
            val marker = bytes[offset + 1].toInt() and 0xFF
            offset += 2
            if (marker == 0xD9 || marker == 0xDA) return 1
            if (offset + 2 > bytes.size) return 1
            val segLen = ((bytes[offset].toInt() and 0xFF) shl 8) or (bytes[offset + 1].toInt() and 0xFF)
            if (segLen < 2 || offset + segLen > bytes.size) return 1
            if (marker == 0xE1 && segLen >= 16) {
                val appStart = offset + 2
                if (
                    bytes[appStart] == 'E'.code.toByte() &&
                    bytes[appStart + 1] == 'x'.code.toByte() &&
                    bytes[appStart + 2] == 'i'.code.toByte() &&
                    bytes[appStart + 3] == 'f'.code.toByte() &&
                    bytes[appStart + 4] == 0.toByte() &&
                    bytes[appStart + 5] == 0.toByte()
                ) {
                    val tiff = appStart + 6
                    if (tiff + 8 > bytes.size) return 1
                    val littleEndian =
                        bytes[tiff] == 'I'.code.toByte() && bytes[tiff + 1] == 'I'.code.toByte()
                    fun u16(pos: Int): Int {
                        val b0 = bytes[pos].toInt() and 0xFF
                        val b1 = bytes[pos + 1].toInt() and 0xFF
                        return if (littleEndian) b0 or (b1 shl 8) else (b0 shl 8) or b1
                    }
                    fun u32(pos: Int): Int {
                        val b0 = bytes[pos].toInt() and 0xFF
                        val b1 = bytes[pos + 1].toInt() and 0xFF
                        val b2 = bytes[pos + 2].toInt() and 0xFF
                        val b3 = bytes[pos + 3].toInt() and 0xFF
                        return if (littleEndian) {
                            b0 or (b1 shl 8) or (b2 shl 16) or (b3 shl 24)
                        } else {
                            (b0 shl 24) or (b1 shl 16) or (b2 shl 8) or b3
                        }
                    }
                    val ifdOffset = u32(tiff + 4)
                    val ifdStart = tiff + ifdOffset
                    if (ifdStart < 0 || ifdStart + 2 > bytes.size) return 1
                    val entries = u16(ifdStart)
                    for (i in 0 until entries) {
                        val entryPos = ifdStart + 2 + i * 12
                        if (entryPos + 12 > bytes.size) return 1
                        val tag = u16(entryPos)
                        if (tag == 0x0112) {
                            val value = u16(entryPos + 8)
                            return if (value in 1..8) value else 1
                        }
                    }
                    return 1
                }
            }
            offset += segLen
        }
        return 1
    }

    /**
     * Converts EXIF orientation (1..8) to clockwise rotation degrees and horizontal flip flag.
     */
    fun exifTransform(orientation: Int): Pair<Float, Boolean> = when (orientation) {
        2 -> 0f to true
        3 -> 180f to false
        4 -> 180f to true
        5 -> 90f to true
        6 -> 90f to false
        7 -> 270f to true
        8 -> 270f to false
        else -> 0f to false
    }
}
