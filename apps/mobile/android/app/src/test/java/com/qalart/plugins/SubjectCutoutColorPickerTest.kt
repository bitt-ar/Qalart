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
}
