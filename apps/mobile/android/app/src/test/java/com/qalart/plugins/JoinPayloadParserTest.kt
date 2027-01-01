package com.qalart.plugins

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class JoinPayloadParserTest {

    @Test
    fun acceptsValidJoinUriWithoutToken() {
        val parsed = JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123")
        assertNotNull(parsed)
        assertEquals("ABC123", parsed!!.code)
        assertNull(parsed.inviteToken)
        assertEquals("qalart://join?code=ABC123", parsed.rawPayload)
    }

    @Test
    fun acceptsValidJoinUriWithInviteTokenAnd16CharCode() {
        val raw = "qalart://join?code=ABCD1234EFGH5678&t=inv_Tok-987654"
        val parsed = JoinPayloadParser.parseJoinPayload(raw)
        assertNotNull(parsed)
        assertEquals("ABCD1234EFGH5678", parsed!!.code)
        assertEquals("inv_Tok-987654", parsed.inviteToken)
        assertEquals(raw, parsed.rawPayload)
    }

    @Test
    fun acceptsValidWebJoinLinkWithoutToken() {
        val parsed = JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123")
        assertNotNull(parsed)
        assertEquals("ABC123", parsed!!.code)
        assertNull(parsed.inviteToken)
        assertEquals("https://qalart.quantomatter.uk/j/ABC123", parsed.rawPayload)

        val longParsed = JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABCD1234EFGH5678")
        assertNotNull(longParsed)
        assertEquals("ABCD1234EFGH5678", longParsed!!.code)
        assertNull(longParsed.inviteToken)
    }

    @Test
    fun rejectsWebJoinLinkLookalikes() {
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk.evil.com/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk@evil.com/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("HTTPS://qalart.quantomatter.uk/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://QALART.quantomatter.uk/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123/"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123#frag"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk:443/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("http://qalart.quantomatter.uk/j/ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC12"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABCDEFGHIJKLMNOPQ"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/abc123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123&t=inv_Tok-987654"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC%31%32%33"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/join?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.quantomatter.uk/j/ABC123\n"))
    }

    @Test
    fun acceptsBoundaryLengthsForToken() {
        val minToken = "a".repeat(8)
        val maxToken = "Z_0-".repeat(16) // 64 chars
        assertNotNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=$minToken"))
        assertNotNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=$maxToken"))
        assertEquals(maxToken, JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=$maxToken")!!.inviteToken)
    }

    @Test
    fun rejectsExternalSchemesAndJavaScriptUris() {
        assertNull(JoinPayloadParser.parseJoinPayload("https://qalart.app/join?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("http://example.com/?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("javascript:alert(1)"))
        assertNull(JoinPayloadParser.parseJoinPayload("queue://join?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("intent://join?code=ABC123"))
    }

    @Test
    fun rejectsBareCodesForCameraScans() {
        assertNull(JoinPayloadParser.parseJoinPayload("ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("ABCD1234EFGH"))
    }

    @Test
    fun rejectsLowercaseShortOrLongCodes() {
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=abc123"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=AbC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC12"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABCDEFGHIJKLMNOPQ"))
    }

    @Test
    fun rejectsPercentEncodedSmugglingAndNoPreDecoding() {
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123%26x=1"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=%41%42%43%31%32%33"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=validtok%3D"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join%3Fcode=ABC123"))
    }

    @Test
    fun rejectsExtraParamsFragmentsEmptyOrInvalidTokens() {
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&extra=1"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=valid_token&foo=bar"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123#frag"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t="))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=short"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=${"a".repeat(65)}"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join/?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://other?code=ABC123"))
    }

    @Test
    fun rejectsWhitespaceControlCharsAndPayloadsOver256Bytes() {
        assertNull(JoinPayloadParser.parseJoinPayload(" qalart://join?code=ABC123"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123 "))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123\n"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123\r\n"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC\u0000123"))
        assertNull(JoinPayloadParser.parseJoinPayload("qalart://join?code=ABC123&t=abcd\tefgh"))
        assertNull(JoinPayloadParser.parseJoinPayload(""))
        assertNull(JoinPayloadParser.parseJoinPayload(null))

        val oversized = "qalart://join?code=ABC123&t=" + "a".repeat(230)
        assertEquals(true, oversized.toByteArray(Charsets.UTF_8).size > JoinPayloadParser.MAX_PAYLOAD_BYTES)
        assertNull(JoinPayloadParser.parseJoinPayload(oversized))
    }
}
