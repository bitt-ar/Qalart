package com.qalart.plugins

import com.qalart.plugins.tvboard.TvBoardAssets
import com.qalart.plugins.tvboard.TvBoardHttpServer
import com.qalart.plugins.tvboard.TvBoardSpeechFormatter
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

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
                joinUrl = "https://qalart.quantomatter.uk/j/FOR123",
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
        assertTrue(TvBoardHttpServer.CSP_HEADER.contains("font-src 'self'"))
        assertTrue(TvBoardHttpServer.CSP_HEADER.contains("media-src 'self'"))
        assertFalse(TvBoardHttpServer.CSP_HEADER.contains("blob:"))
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

    @Test
    fun rejectsConnectionsBeyondMaxConcurrentConnectionsWith503() {
        val cappedToken = TvBoardHttpServer.generateSessionToken()
        val cappedServer = TvBoardHttpServer(
            bindAddress = InetAddress.getLoopbackAddress(),
            portRange = 0..0,
            sessionToken = cappedToken,
            headerDeadlineMs = 1_500L,
            maxConcurrentConnections = 2,
            maxSseTotal = 2,
            maxSsePerIp = 2,
        )
        cappedServer.start()
        val cappedHost = "${cappedServer.boundIp}:${cappedServer.boundPort}"
        val s1 = Socket(cappedServer.boundIp, cappedServer.boundPort)
        val s2 = Socket(cappedServer.boundIp, cappedServer.boundPort)
        try {
            // Occupy both worker slots with incomplete requests.
            s1.getOutputStream().write("GET /board/$cappedToken/ HTTP/1.1\r\nHost: $cappedHost\r\n".toByteArray(Charsets.ISO_8859_1))
            s1.getOutputStream().flush()
            s2.getOutputStream().write("GET /board/$cappedToken/ HTTP/1.1\r\nHost: $cappedHost\r\n".toByteArray(Charsets.ISO_8859_1))
            s2.getOutputStream().flush()
            Thread.sleep(150)

            // 3rd connection MUST be rejected immediately with 503 without spawning extra threads.
            val startNs = System.nanoTime()
            Socket(cappedServer.boundIp, cappedServer.boundPort).use { overflow ->
                overflow.soTimeout = 1_000
                overflow.getOutputStream().write(
                    "GET /board/$cappedToken/ HTTP/1.1\r\nHost: $cappedHost\r\n\r\n"
                        .toByteArray(Charsets.ISO_8859_1),
                )
                overflow.getOutputStream().flush()
                val res = overflow.getInputStream().bufferedReader(Charsets.UTF_8).readText()
                val elapsedMs = (System.nanoTime() - startNs) / 1_000_000L
                assertTrue("Expected 503 on overflow connection, got: $res", res.startsWith("HTTP/1.1 503"))
                assertTrue("Expected fast rejection (<500ms), took ${elapsedMs}ms", elapsedMs < 500L)
            }

            val clientThreads = Thread.getAllStackTraces().keys.count { it.name.startsWith("qalart-tvboard-client") }
            assertTrue("Expected bounded client thread count, saw $clientThreads", clientThreads <= 16)
        } finally {
            s1.close()
            s2.close()
            cappedServer.stop()
        }
    }

    @Test
    fun slowSseClientDoesNotBlockPushStateOrHealthyClient() {
        val sseToken = TvBoardHttpServer.generateSessionToken()
        val sseServer = TvBoardHttpServer(
            bindAddress = InetAddress.getLoopbackAddress(),
            portRange = 0..0,
            sessionToken = sseToken,
            headerDeadlineMs = 1_500L,
            maxConcurrentConnections = 8,
            maxSseTotal = 5,
            maxSsePerIp = 5,
            sseQueueCapacity = 8,
            sseWriteTimeoutMs = 5_000L,
            keepaliveIntervalMs = 5_000L,
        )
        sseServer.start()
        val sseHost = "${sseServer.boundIp}:${sseServer.boundPort}"
        val slow = Socket(sseServer.boundIp, sseServer.boundPort)
        val healthy = Socket(sseServer.boundIp, sseServer.boundPort)
        slow.receiveBufferSize = 4096
        slow.soTimeout = 3_000
        healthy.soTimeout = 3_000

        val receivedSentinel = CountDownLatch(1)
        val readerThread = Thread {
            try {
                val reader = BufferedReader(InputStreamReader(healthy.getInputStream(), Charsets.UTF_8))
                while (true) {
                    val line = reader.readLine() ?: break
                    if (line.contains("HEALTHY_SENTINEL")) {
                        receivedSentinel.countDown()
                        break
                    }
                }
            } catch (_: Exception) {
                // Closed at teardown.
            }
        }

        try {
            val req = "GET /board/$sseToken/events HTTP/1.1\r\nHost: $sseHost\r\nAccept: text/event-stream\r\n\r\n"
                .toByteArray(Charsets.ISO_8859_1)

            slow.getOutputStream().write(req)
            slow.getOutputStream().flush()
            // Read only headers from slow client, then stop reading completely.
            val slowReader = BufferedReader(InputStreamReader(slow.getInputStream(), Charsets.UTF_8))
            assertEquals("HTTP/1.1 200 OK", slowReader.readLine())
            while (true) {
                val line = slowReader.readLine() ?: break
                if (line.isEmpty()) break
            }

            healthy.getOutputStream().write(req)
            healthy.getOutputStream().flush()
            readerThread.start()
            Thread.sleep(100)

            val pad = "X".repeat(8000)
            var maxPushMs = 0L
            for (i in 1..150) {
                val t0 = System.nanoTime()
                sseServer.pushState(
                    TvBoardState(
                        storeName = "Forest Cafe $i $pad",
                        queueName = "Main Bar",
                        queueCode = "FOR123",
                        version = i.toLong(),
                    ),
                )
                val dt = (System.nanoTime() - t0) / 1_000_000L
                if (dt > maxPushMs) maxPushMs = dt
            }
            val tAnn = System.nanoTime()
            sseServer.announceCall(ticketCode = "HEALTHY_SENTINEL", calledByIdentity = "Counter 1")
            val annMs = (System.nanoTime() - tAnn) / 1_000_000L

            assertTrue("Expected pushState to return immediately (<200ms), max was ${maxPushMs}ms", maxPushMs < 200L)
            assertTrue("Expected announceCall to return immediately (<200ms), took ${annMs}ms", annMs < 200L)
            assertTrue("Healthy SSE client should still receive call announcement", receivedSentinel.await(3, TimeUnit.SECONDS))
        } finally {
            slow.close()
            healthy.close()
            sseServer.stop()
            readerThread.join(1_000)
        }
    }

    @Test
    fun concurrentBroadcastDuringSseConnectNeverWritesFrameBeforeHttp200() {
        val raceToken = TvBoardHttpServer.generateSessionToken()
        val raceServer = TvBoardHttpServer(
            bindAddress = InetAddress.getLoopbackAddress(),
            portRange = 0..0,
            sessionToken = raceToken,
            headerDeadlineMs = 2_000L,
            maxConcurrentConnections = 16,
            maxSseTotal = 5,
            maxSsePerIp = 5,
            keepaliveIntervalMs = 5_000L,
        )
        raceServer.start()
        val raceHost = "${raceServer.boundIp}:${raceServer.boundPort}"
        val stopFlood = AtomicBoolean(false)
        val floodError = AtomicReference<Throwable?>(null)
        val flooder = Thread {
            var seq = 1L
            try {
                while (!stopFlood.get()) {
                    raceServer.pushState(
                        TvBoardState(
                            storeName = "Race Cafe",
                            queueName = "Main Bar",
                            queueCode = "RAC001",
                            version = seq++,
                        ),
                    )
                    raceServer.announceCall(ticketCode = "#R-$seq", calledByIdentity = "Staff")
                    Thread.yield()
                }
            } catch (t: Throwable) {
                floodError.set(t)
            }
        }
        flooder.start()
        try {
            val req = "GET /board/$raceToken/events HTTP/1.1\r\nHost: $raceHost\r\nAccept: text/event-stream\r\n\r\n"
                .toByteArray(Charsets.ISO_8859_1)
            for (attempt in 1..15) {
                Socket(raceServer.boundIp, raceServer.boundPort).use { s ->
                    s.soTimeout = 2_000
                    s.getOutputStream().write(req)
                    s.getOutputStream().flush()
                    val reader = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8))
                    val status = reader.readLine()
                    assertEquals("Attempt $attempt: expected HTTP/1.1 200 OK first, got $status", "HTTP/1.1 200 OK", status)
                    while (true) {
                        val headerLine = reader.readLine() ?: throw AssertionError("EOF during headers on attempt $attempt")
                        if (headerLine.isEmpty()) break
                        assertFalse(
                            "Attempt $attempt: SSE frame leaked into headers: $headerLine",
                            headerLine.startsWith("event:") || headerLine.startsWith("data:"),
                        )
                    }
                    val firstEvent = reader.readLine()
                    assertEquals("Attempt $attempt: expected initial state event first", "event: state", firstEvent)
                }
            }
            assertEquals(null, floodError.get())
        } finally {
            stopFlood.set(true)
            flooder.join(2_000)
            raceServer.stop()
        }
    }

    @Test
    fun arabicNumberToWordsFormatsNaturalModernStandardArabic() {
        assertEquals("صفر", TvBoardSpeechFormatter.arabicNumberToWords(0))
        assertEquals("واحد", TvBoardSpeechFormatter.arabicNumberToWords(1))
        assertEquals("سبعة", TvBoardSpeechFormatter.arabicNumberToWords(7))
        assertEquals("أربعة عشر", TvBoardSpeechFormatter.arabicNumberToWords(14))
        assertEquals("اثنان وأربعون", TvBoardSpeechFormatter.arabicNumberToWords(42))
        assertEquals("مئة", TvBoardSpeechFormatter.arabicNumberToWords(100))
        assertEquals("مئة وخمسة", TvBoardSpeechFormatter.arabicNumberToWords(105))
        assertEquals("مئتان وثلاثون", TvBoardSpeechFormatter.arabicNumberToWords(230))
        assertEquals("ألف وأربعة وعشرون", TvBoardSpeechFormatter.arabicNumberToWords(1024))

        val (arSpeech, arLocale) = TvBoardSpeechFormatter.buildAnnouncementSpeech("ar", "#A-042", "الشباك 2")
        assertEquals("ar", arLocale.language)
        assertTrue(arSpeech.contains("التَّذْكِرَةُ رَقْمُ A اثنان وأربعون"))
        assertTrue(arSpeech.contains("تَفَضَّلْ إِلَى الشُّبَّاكِ 2"))

        val (arDefaultSpeech, _) = TvBoardSpeechFormatter.buildAnnouncementSpeech("ar", "#007", null)
        assertEquals("التَّذْكِرَةُ رَقْمُ سبعة، تَفَضَّلْ إِلَى الشُّبَّاكِ.", arDefaultSpeech)

        val areVoiceScore = TvBoardSpeechFormatter.scoreVoice("ar-xa-x-are-network", "ar", 400, true, "ar")
        val ardVoiceScore = TvBoardSpeechFormatter.scoreVoice("ar-xa-x-ard-network", "ar", 400, true, "ar")
        assertTrue(areVoiceScore > ardVoiceScore)

        val longDest = "A".repeat(120)
        val (cappedSpeech, _) = TvBoardSpeechFormatter.buildAnnouncementSpeech("en", "#007", longDest)
        assertTrue(cappedSpeech.contains("A".repeat(80)))
        assertFalse(cappedSpeech.contains("A".repeat(81)))
    }

    @Test
    fun scoreVoiceRejectsMismatchedLanguageAndPrefersNeuralOverRobotic() {
        val mismatchedEnglish = TvBoardSpeechFormatter.scoreVoice(
            name = "en-US-Neural2-F",
            localeTag = "en-US",
            quality = 500,
            isNetwork = true,
            targetLang = "ar",
        )
        assertEquals(-1, mismatchedEnglish)

        val neuralArabic = TvBoardSpeechFormatter.scoreVoice(
            name = "ar-XA-Wavenet-B-Neural",
            localeTag = "ar-SA",
            quality = 500,
            isNetwork = true,
            targetLang = "ar",
        )
        val normalArabic = TvBoardSpeechFormatter.scoreVoice(
            name = "ar-EG-local",
            localeTag = "ar-EG",
            quality = 300,
            isNetwork = false,
            targetLang = "ar",
        )
        val roboticArabic = TvBoardSpeechFormatter.scoreVoice(
            name = "espeak-ar-compact",
            localeTag = "ar",
            quality = 100,
            isNetwork = false,
            targetLang = "ar",
        )

        assertTrue("Expected neural > normal ($neuralArabic vs $normalArabic)", neuralArabic > normalArabic)
        assertTrue("Expected normal > robotic ($normalArabic vs $roboticArabic)", normalArabic > roboticArabic)
        assertTrue("Expected matching robotic >= 1, got $roboticArabic", roboticArabic >= 1)
    }

    @Test
    fun servesBundledCairoWoff2FontAndSynthesizedVoiceWav() {
        val fontBytes = byteArrayOf(0x77, 0x4F, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00)
        // > 64 KiB exercises the sendBytes writeWithWatchdog path (H4).
        val wavBytes = "RIFF".toByteArray(Charsets.US_ASCII) + ByteArray(96 * 1024)
        val mediaToken = TvBoardHttpServer.generateSessionToken()
        val mediaServer = TvBoardHttpServer(
            bindAddress = InetAddress.getLoopbackAddress(),
            portRange = 0..0,
            sessionToken = mediaToken,
            fontAssets = mapOf("fonts/cairo-ar-700.woff2" to fontBytes),
        )
        mediaServer.start()
        val host = "${mediaServer.boundIp}:${mediaServer.boundPort}"
        try {
            val fontRes = rawHttpBytes(mediaServer, "GET /board/$mediaToken/fonts/cairo-ar-700.woff2 HTTP/1.1\r\nHost: $host\r\n\r\n")
            val fontHeader = fontRes.substringBefore("\r\n\r\n")
            assertTrue("Expected 200 OK for font, got: $fontHeader", fontHeader.startsWith("HTTP/1.1 200"))
            assertTrue(fontHeader.contains("Content-Type: font/woff2"))
            assertTrue(fontHeader.contains("font-src 'self'"))

            // Before any voice audio is cached, voice.wav returns 404.
            val missingVoice = rawHttpBytes(mediaServer, "GET /board/$mediaToken/voice.wav HTTP/1.1\r\nHost: $host\r\n\r\n")
            assertTrue(missingVoice.startsWith("HTTP/1.1 404"))

            val ann = mediaServer.announceCall(ticketCode = "#007", hasVoiceAudio = true, announcedAtMs = 12345L)
            assertTrue(ann.hasVoiceAudio)
            assertTrue(ann.toJson().contains("\"hasVoiceAudio\":true"))

            mediaServer.setVoiceAudio(12345L, wavBytes)
            val voiceRes = rawHttpBytes(mediaServer, "GET /board/$mediaToken/voice.wav?k=12345 HTTP/1.1\r\nHost: $host\r\n\r\n")
            val voiceHeader = voiceRes.substringBefore("\r\n\r\n")
            assertTrue("Expected 200 OK for voice.wav, got: $voiceHeader", voiceHeader.startsWith("HTTP/1.1 200"))
            assertTrue(voiceHeader.contains("Content-Type: audio/wav"))
            assertTrue(voiceHeader.contains("Content-Length: ${wavBytes.size}"))

            // Unlisted font route must still return 404.
            val badFont = rawHttpBytes(mediaServer, "GET /board/$mediaToken/fonts/evil.woff2 HTTP/1.1\r\nHost: $host\r\n\r\n")
            assertTrue(badFont.startsWith("HTTP/1.1 404"))
        } finally {
            mediaServer.stop()
        }
    }

    private fun rawHttpBytes(target: TvBoardHttpServer, requestText: String): String {
        Socket(target.boundIp, target.boundPort).use { socket ->
            socket.soTimeout = 2_000
            val out = socket.getOutputStream()
            out.write(requestText.toByteArray(Charsets.ISO_8859_1))
            out.flush()
            return socket.getInputStream().readBytes().toString(Charsets.ISO_8859_1)
        }
    }
}
