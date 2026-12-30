package com.qalart.plugins

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Pure JVM helper that selects a contrasting card background key (`a`..`g`)
 * from a foreground subject's average RGB color.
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
}
