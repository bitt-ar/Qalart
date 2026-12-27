package com.qalart.plugins

import com.qalart.plugins.tvboard.TvBoardAssets
import com.qalart.plugins.tvboard.TvBoardHttpServer
import com.qalart.plugins.tvboard.TvBoardState
import com.qalart.plugins.tvboard.TvBoardWaitingEntry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.Socket

class QalartTvBoardTest {
    private lateinit var server: TvBoardHttpServer
    private lateinit var token: String
    private lateinit var validHost: String

    @Before
    fun setUp() {
        token = TvBoardHttpServer.generateSessionToken()
        server = TvBoardHttpServer(
            bindAddress = InetAddress.getLoopbackAddress(),
            portRange = 0..0,
            sessionToken = token,
            headerDeadlineMs = 450L,
            maxHeaderBytes = 4096,
            maxSseTotal = 5,
            maxSsePerIp = 1,
            keepaliveIntervalMs = 2_000L,
        )
        server.start()
        validHost = "${server.boundIp}:${server.boundPort}"
        server.pushState(
            TvBoardState(
                storeName = "Forest Cafe",
                queueName = "Main Bar",
                queueCode = "FOR123",
                joinUrl = "qalart://join?code=FOR123",
                locale = "en",
                isOffline = false,
                nowServingCode = "#A-005",
                nowServingGuest = "Sara",
                nowServingSubQueue = "Table 2",
                calledByIdentity = "Counter 1",
                waitingList = listOf(
                    TvBoardWaitingEntry("#A-001", "Ali", "Table 1", "waiting"),
                    TvBoardWaitingEntry("#A-002", "Mona", "Takeaway", "waiting"),
                ),
            ),
        )
    }

    @After
    fun tearDown() {
        server.stop()
    }

    private fun rawHttp(requestText: String): String {
        Socket(server.boundIp, server.boundPort).use { socket ->
            socket.soTimeout = 2_000
            val out = socket.getOutputStream()
            out.write(requestText.toByteArray(Charsets.ISO_8859_1))
            out.flush()
            return socket.getInputStream().bufferedReader(Charsets.UTF_8).readText()
        }
    }

    @Test
    fun enforcesSecurityDefaultsAndZeroInnerHtmlInBoardJs() {
        assertEquals(5_000L, TvBoardHttpServer.DEFAULT_HEADER_DEADLINE_MS)
        assertEquals(4096, TvBoardHttpServer.MAX_HEADER_BYTES)
        assertEquals(5, TvBoardHttpServer.MAX_SSE_TOTAL)
        assertEquals(1, TvBoardHttpServer.MAX_SSE_PER_IP)
        assertEquals(2000..2010, TvBoardHttpServer.DEFAULT_PORT_RANGE)
        assertTrue(token.length >= 32)

        val js = TvBoardAssets.BOARD_JS
        assertFalse(js.contains("innerHTML"))
        assertFalse(js.contains("insertAdjacentHTML"))
        assertFalse(js.contains("outerHTML"))
        assertFalse(js.contains("document.write"))
        assertFalse(js.contains("eval("))
        assertFalse(js.contains("new Function"))
    }

    @Test
    fun rejectsWrongTokenMissingTokenAndOutsidePathsWith404() {
        val wrongTok = rawHttp("GET /board/wrongtoken123456789012/ HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(wrongTok.startsWith("HTTP/1.1 404"))

        val rootPath = rawHttp("GET / HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(rootPath.startsWith("HTTP/1.1 404"))

        val noSlash = rawHttp("GET /board/$token HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(noSlash.startsWith("HTTP/1.1 404"))
    }

    @Test
    fun rejectsNonGetMethodsWith405AndAllowGet() {
        for (method in listOf("POST", "PUT", "DELETE", "PATCH")) {
            val res = rawHttp("$method /board/$token/ HTTP/1.1\r\nHost: $validHost\r\n\r\n")
            assertTrue("Expected 405 for $method, got: ${res.lines().firstOrNull()}", res.startsWith("HTTP/1.1 405"))
            assertTrue(res.contains("Allow: GET"))
        }
    }

    @Test
    fun rejectsDnsRebindingHostMismatchWith403() {
        val evil = rawHttp("GET /board/$token/ HTTP/1.1\r\nHost: evil.attacker.test\r\n\r\n")
        assertTrue(evil.startsWith("HTTP/1.1 403"))

        val missing = rawHttp("GET /board/$token/ HTTP/1.1\r\n\r\n")
        assertTrue(missing.startsWith("HTTP/1.1 403"))
    }

    @Test
    fun rejectsOversizedHeadersOver4KiBWith431() {
        val bigHeader = "X-Pad: " + "A".repeat(4200)
        val res = rawHttp("GET /board/$token/ HTTP/1.1\r\nHost: $validHost\r\n$bigHeader\r\n\r\n")
        assertTrue(res.startsWith("HTTP/1.1 431"))
    }

    @Test
    fun closesSlowlorisStalledSocketWithinDeadlineWith408() {
        val startNs = System.nanoTime()
        Socket(server.boundIp, server.boundPort).use { socket ->
            socket.soTimeout = 2_000
            val out = socket.getOutputStream()
            // Send incomplete headers and stall.
            out.write("GET /board/$token/ HTTP/1.1\r\nHost: $validHost\r\n".toByteArray(Charsets.ISO_8859_1))
            out.flush()
            val response = socket.getInputStream().bufferedReader(Charsets.UTF_8).readText()
            val elapsedMs = (System.nanoTime() - startNs) / 1_000_000L
            assertTrue("Expected 408 or closed socket, got: $response", response.startsWith("HTTP/1.1 408") || response.isEmpty())
            assertTrue("Expected timeout near 450ms, took ${elapsedMs}ms", elapsedMs < 1500L)
        }
    }

    @Test
    fun servesHtmlJsCssStateAndOfflineQrWithStrictCsp() {
        val html = rawHttp("GET /board/$token/ HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(html.startsWith("HTTP/1.1 200"))
        assertTrue(html.contains("Content-Security-Policy: ${TvBoardHttpServer.CSP_HEADER}"))
        assertTrue(html.contains("X-Content-Type-Options: nosniff"))
        assertTrue(html.contains("Cache-Control: no-store"))
        assertTrue(html.contains("./board.js"))

        val js = rawHttp("GET /board/$token/board.js HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(js.startsWith("HTTP/1.1 200"))
        assertFalse(js.contains("innerHTML"))

        val css = rawHttp("GET /board/$token/board.css HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(css.startsWith("HTTP/1.1 200"))

        val state = rawHttp("GET /board/$token/state HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(state.startsWith("HTTP/1.1 200"))
        assertTrue(state.contains("\"nowServingCode\":\"#A-005\""))
        assertTrue(state.contains("\"subQueueName\":\"Table 1\""))
        assertTrue(state.contains("\"calledByIdentity\":\"Counter 1\""))

        val qr = rawHttp("GET /board/$token/qr.svg HTTP/1.1\r\nHost: $validHost\r\n\r\n")
        assertTrue(qr.startsWith("HTTP/1.1 200"))
        assertTrue(qr.contains("image/svg+xml"))
        assertTrue(qr.contains("<svg "))
    }

    @Test
    fun sseEnforcesPerIpCapStreamsCallAnnouncementAndStopsCleanly() {
        val sse1 = Socket(server.boundIp, server.boundPort)
        sse1.soTimeout = 3_000
        try {
            sse1.getOutputStream().write(
                "GET /board/$token/events HTTP/1.1\r\nHost: $validHost\r\nAccept: text/event-stream\r\n\r\n"
                    .toByteArray(Charsets.ISO_8859_1),
            )
            sse1.getOutputStream().flush()
            val reader = BufferedReader(InputStreamReader(sse1.getInputStream(), Charsets.UTF_8))
            val statusLine = reader.readLine()
            assertEquals("HTTP/1.1 200 OK", statusLine)

            // Consume headers until blank line.
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
            }
            // Read initial state event.
            val initEvent = reader.readLine()
            val initData = reader.readLine()
            assertEquals("event: state", initEvent)
            assertTrue(initData.startsWith("data: ") && initData.contains("Forest Cafe"))
            reader.readLine() // blank separator

            // Second SSE stream from same loopback IP MUST be rejected with 503.
            val second = rawHttp("GET /board/$token/events HTTP/1.1\r\nHost: $validHost\r\nAccept: text/event-stream\r\n\r\n")
            assertTrue("Expected 503 on 2nd SSE from same IP, got: ${second.lines().firstOrNull()}", second.startsWith("HTTP/1.1 503"))

            // Trigger 10-second live call announcement with Caller Identity.
            val ann = server.announceCall(
                ticketCode = "#A-002",
                subQueueName = "Takeaway",
                calledByIdentity = "Sara",
                counterName = "Main Bar",
                durationMs = 10_000L,
            )
            assertEquals(10_000L, ann.durationMs)

            val annEvent = reader.readLine()
            val annData = reader.readLine()
            assertEquals("event: call_announcement", annEvent)
            assertTrue(annData.contains("\"#A-002\""))
            assertTrue(annData.contains("\"calledByIdentity\":\"Sara\""))
            assertTrue(annData.contains("\"durationMs\":10000"))

            assertEquals(1, server.currentSseCount())
        } finally {
            sse1.close()
        }

        // On Windows TCP loopback, RST is observed after the first write to a FIN'd peer.
        var released = false
        for (attempt in 1..5) {
            Thread.sleep(60)
            server.pushState(server.getState().copy(version = 100L + attempt))
            if (server.currentSseCount() == 0) {
                released = true
                break
            }
        }
        assertTrue("Expected closed SSE client slot to be cleaned up", released)
        server.stop()
        assertEquals(0, server.currentSseCount())
        assertFalse(server.isRunning)
    }
}
