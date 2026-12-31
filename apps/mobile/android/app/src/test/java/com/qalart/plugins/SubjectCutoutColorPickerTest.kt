package com.qalart.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubjectCutoutColorPickerTest {
    @Test
    fun picksContrastingKeysForDominantColors() {
        assertEquals("a", SubjectCutoutColorPicker.pickKey(20, 20, 20))
        assertEquals("c", SubjectCutoutColorPicker.pickKey(240, 240, 240))
        assertEquals("e", SubjectCutoutColorPicker.pickKey(180, 60, 40))
        assertEquals("b", SubjectCutoutColorPicker.pickKey(60, 170, 80))
        assertEquals("g", SubjectCutoutColorPicker.pickKey(40, 120, 210))
        assertEquals("a", SubjectCutoutColorPicker.pickKey(180, 60, 180))
        assertEquals("g", SubjectCutoutColorPicker.pickKey(110, 110, 110))
        assertEquals("c", SubjectCutoutColorPicker.pickKey(170, 170, 170))
    }

    @Test
    fun validatesForegroundCoverageThresholds() {
        assertFalse(SubjectCutoutColorPicker.isUsefulForegroundRatio(0, 1000))
        assertFalse(SubjectCutoutColorPicker.isUsefulForegroundRatio(5, 1000))
        assertTrue(SubjectCutoutColorPicker.isUsefulForegroundRatio(250, 1000))
        assertFalse(SubjectCutoutColorPicker.isUsefulForegroundRatio(990, 1000))
        assertFalse(SubjectCutoutColorPicker.isUsefulForegroundRatio(10, 0))
    }

    @Test
    fun parsesJpegExifOrientationAndTransform() {
        // Minimal little-endian JPEG APP1 EXIF with Orientation = 6 (90° CW)
        val jpegOrient6 = byteArrayOf(
            0xFF.toByte(), 0xD8.toByte(),
            0xFF.toByte(), 0xE1.toByte(), 0x00, 0x22,
            'E'.code.toByte(), 'x'.code.toByte(), 'i'.code.toByte(), 'f'.code.toByte(), 0, 0,
            'I'.code.toByte(), 'I'.code.toByte(), 0x2A, 0x00,
            0x08, 0x00, 0x00, 0x00,
            0x01, 0x00,
            0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00,
        )
        assertEquals(6, SubjectCutoutColorPicker.readJpegExifOrientation(jpegOrient6))
        assertEquals(90f to false, SubjectCutoutColorPicker.exifTransform(6))
        assertEquals(180f to false, SubjectCutoutColorPicker.exifTransform(3))
        assertEquals(270f to false, SubjectCutoutColorPicker.exifTransform(8))
        assertEquals(0f to false, SubjectCutoutColorPicker.exifTransform(1))
        assertEquals(1, SubjectCutoutColorPicker.readJpegExifOrientation(byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)))
    }
}
