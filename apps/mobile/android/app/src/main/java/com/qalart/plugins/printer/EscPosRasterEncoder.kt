package com.qalart.plugins.printer

/**
 * Pure-JVM ESC/POS monochrome raster encoder using `GS v 0` (`0x1D 0x76 0x30 0x00 xL xH yL yH`)
 * streamed in bounded 512-row bands so tall 80mm receipts never OOM thermal printers or Android.
 */
object EscPosRasterEncoder {
    /** Standard 80mm thermal paper printable width at 203 DPI (72 bytes per row). */
    const val PRINTER_WIDTH_PX = 576

    /** Maximum number of raster rows per `GS v 0` band. */
    const val MAX_BAND_ROWS = 512

    const val DEFAULT_THRESHOLD = 160

    /** ESC @ (Initialize printer). */
    val CMD_INIT: ByteArray = byteArrayOf(0x1B, 0x40)

    /** ESC d 4 (feed 4 lines) + GS V B 0 (partial cut with feed). */
    val CMD_FEED_AND_PARTIAL_CUT: ByteArray = byteArrayOf(
        0x1B, 0x64, 0x04,
        0x1D, 0x56, 0x42, 0x00,
    )

    /**
     * Encode a contiguous slice `[startRow, startRow + bandHeight)` of ARGB pixels into one
     * `GS v 0` raster packet.
     */
    fun encodeMonochromeBand(
        pixels: IntArray,
        width: Int,
        startRow: Int,
        bandHeight: Int,
        threshold: Int = DEFAULT_THRESHOLD,
    ): ByteArray {
        require(width > 0) { "width must be > 0" }
        require(startRow >= 0) { "startRow must be >= 0" }
        require(bandHeight > 0) { "bandHeight must be > 0" }
        require(bandHeight <= MAX_BAND_ROWS) { "bandHeight must be <= $MAX_BAND_ROWS" }
        require(pixels.size >= (startRow + bandHeight) * width) {
            "pixels array too small for requested band"
        }

        val widthBytes = (width + 7) / 8
        val packet = ByteArray(8 + widthBytes * bandHeight)
        packet[0] = 0x1D // GS
        packet[1] = 0x76 // v
        packet[2] = 0x30 // 0
        packet[3] = 0x00 // normal mode
        packet[4] = (widthBytes and 0xFF).toByte() // xL
        packet[5] = ((widthBytes shr 8) and 0xFF).toByte() // xH
        packet[6] = (bandHeight and 0xFF).toByte() // yL
        packet[7] = ((bandHeight shr 8) and 0xFF).toByte() // yH

        var outIdx = 8
        for (row in startRow until (startRow + bandHeight)) {
            val rowOffset = row * width
            for (byteCol in 0 until widthBytes) {
                var packed = 0
                val baseX = byteCol * 8
                for (bit in 0 until 8) {
                    val x = baseX + bit
                    if (x < width) {
                        val argb = pixels[rowOffset + x]
                        if (isDarkPixel(argb, threshold)) {
                            packed = packed or (0x80 shr bit)
                        }
                    }
                }
                packet[outIdx++] = packed.toByte()
            }
        }
        return packet
    }

    /**
     * Encode an entire ARGB raster buffer into ESC/POS commands:
     * `[CMD_INIT, band0, band1, ..., CMD_FEED_AND_PARTIAL_CUT]`.
     */
    fun encodeRasterJob(
        pixels: IntArray,
        width: Int,
        height: Int,
        maxBandRows: Int = MAX_BAND_ROWS,
        threshold: Int = DEFAULT_THRESHOLD,
        includeCut: Boolean = true,
    ): List<ByteArray> {
        require(width > 0 && height > 0) { "width and height must be > 0" }
        require(maxBandRows in 1..MAX_BAND_ROWS) { "maxBandRows must be in 1..$MAX_BAND_ROWS" }
        require(pixels.size >= width * height) { "pixels array smaller than width * height" }

        val commands = ArrayList<ByteArray>((height + maxBandRows - 1) / maxBandRows + 2)
        commands.add(CMD_INIT)

        var y = 0
        while (y < height) {
            val bandHeight = minOf(maxBandRows, height - y)
            commands.add(encodeMonochromeBand(pixels, width, y, bandHeight, threshold))
            y += bandHeight
        }

        if (includeCut) {
            commands.add(CMD_FEED_AND_PARTIAL_CUT)
        }
        return commands
    }

    fun isDarkPixel(argb: Int, threshold: Int = DEFAULT_THRESHOLD): Boolean {
        val alpha = (argb ushr 24) and 0xFF
        val r = (argb ushr 16) and 0xFF
        val g = (argb ushr 8) and 0xFF
        val b = argb and 0xFF
        // Composite over solid white paper background.
        val cr = (r * alpha + 255 * (255 - alpha)) / 255
        val cg = (g * alpha + 255 * (255 - alpha)) / 255
        val cb = (b * alpha + 255 * (255 - alpha)) / 255
        val luma = (cr * 299 + cg * 587 + cb * 114) / 1000
        return luma < threshold
    }
}
