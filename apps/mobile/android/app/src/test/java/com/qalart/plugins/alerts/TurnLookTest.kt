package com.qalart.plugins.alerts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TurnLookTest {
    private val json = """
        [{"ticketId":"tk_1","ticketToken":"secret","queueName":"Morning","look":{"color":"#FF6A3A","ink":"#2A0C02","texture":"cafe3",
          "standard":false,"storeName":"Corner Cafe","locale":"ar","title":"T","showCode":"S","onMyWay":"W",
          "pictures":[{"libraryId":"cafe11"},{"libraryId":"cafe5","imagePath":"/v1/images/op_1/img_2"},
                      {"libraryId":"cafe4","imagePath":"https://evil.example/x.png"},{"libraryId":"cafe1"}]}},
         {"ticketId":"tk_2","queueName":"Bank"}]
    """

    @Test
    fun readsTheLookOfTheCalledTicketOnly() {
        val look = TurnLook.find(json, "tk_1")!!
        assertEquals("#FF6A3A", look.color)
        assertEquals("cafe3", look.texture)
        assertEquals("Morning · Corner Cafe", look.subtitle)
        assertEquals(listOf("cafe11", "cafe5", "cafe4"), look.pictures.map { it.libraryId })
        assertNull(TurnLook.find(json, "tk_2"))
        assertNull(TurnLook.find(json, "tk_9"))
        assertNull(TurnLook.find("not json", "tk_1"))
    }

    @Test
    fun acceptsOnlyOwnPicturePathsAndSafeValues() {
        val look = TurnLook.find(json, "tk_1")!!
        assertEquals("/v1/images/op_1/img_2", look.pictures[1].imagePath)
        assertNull(look.pictures[2].imagePath)
        assertFalse(TurnLook.isValidImagePath("/v1/images/../secret"))
        assertFalse(TurnLook.isValidImagePath("//evil.example/v1/images/a/b"))
        val bad = TurnLook.find(
            """[{"ticketId":"tk_3","look":{"color":"red","texture":"../../x","pictures":[{"libraryId":"../a1"}]}}]""",
            "tk_3",
        )!!
        assertEquals(TurnLook.DEFAULT_COLOR, bad.color)
        assertEquals(TurnLook.DEFAULT_TEXTURE, bad.texture)
        assertTrue(bad.pictures.isEmpty())
    }

    @Test
    fun showsTheNumberWithoutTheSign() {
        assertEquals("044", TurnLook.displayCode("#044"))
        assertEquals("007", TurnLook.displayCode("7"))
        assertEquals("1204", TurnLook.displayCode("#1204"))
        assertEquals("—", TurnLook.displayCode(null))
    }

    /** Numbers measured on the approved web screen at 390 x 844. */
    @Test
    fun pictureBoxesMatchTheWebScreen() {
        val rtl = TurnAlertLayout.pictureBoxes(3, 390f, 1f, true).associateBy { it.index }
        assertEquals(90f, rtl.getValue(0).left, 0.01f)
        assertEquals(10f, rtl.getValue(1).left, 0.01f)
        assertEquals(238f, rtl.getValue(2).left, 0.01f)
        assertEquals(568f, rtl.getValue(0).bottom, 0.01f)
        assertEquals(576f, rtl.getValue(1).bottom, 0.01f)
        assertEquals(574f, rtl.getValue(2).bottom, 0.01f)
        val ltr = TurnAlertLayout.pictureBoxes(3, 390f, 1f, false).associateBy { it.index }
        assertEquals(82f, ltr.getValue(0).left, 0.01f)
        assertEquals(238f, ltr.getValue(1).left, 0.01f)
        assertEquals(10f, ltr.getValue(2).left, 0.01f)
        for (box in TurnAlertLayout.pictureBoxes(3, 360f, 1f, false)) {
            assertTrue(box.left >= 0f && box.left + box.width <= 360f)
        }
    }

    @Test
    fun buttonStaysOnTheScreenAtEveryHeight() {
        assertEquals(692f, TurnAlertLayout.buttonTop(false, true, 844f), 0.01f)
        for (height in listOf(340f, 480f, 640f, 740f, 781f, 844f, 915f)) {
            for (standard in listOf(true, false)) {
                val bottom = TurnAlertLayout.buttonTop(standard, true, height) + TurnAlertLayout.BUTTON_HEIGHT
                assertTrue("$height $standard $bottom", bottom <= height)
            }
        }
    }

    @Test
    fun everyProductColourKeepsItsReadablePair() {
        val look = TurnLook.find("""[{"ticketId":"tk_4","look":{"color":"#BDE4C6","ink":"#0F2E19"}}]""", "tk_4")!!
        assertEquals("#BDE4C6", look.color)
        assertEquals("#0F2E19", look.ink)
        val half = TurnLook.find("""[{"ticketId":"tk_4","look":{"color":"#2340E8"}}]""", "tk_4")!!
        assertEquals(TurnLook.DEFAULT_COLOR, half.color)
        assertEquals(TurnLook.DEFAULT_INK, half.ink)
        assertTrue(listOf(0xF6E4C8, 0xF9C6D0, 0xFF6A3A, 0xBDE4C6, 0xFFC73A).all { TurnAlertLayout.isLight(it) })
        assertFalse(listOf(0x45132C, 0x2340E8).any { TurnAlertLayout.isLight(it) })
    }
}
