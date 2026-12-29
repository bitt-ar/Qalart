package com.qalart.plugins.tvboard

import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.roundToLong

@RunWith(AndroidJUnit4::class)
class TvBoardArabicVoicesTest {

    @Test
    fun exportAllArabicVoices() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val externalDir = context.getExternalFilesDir(null)
            ?: throw AssertionError("targetContext.getExternalFilesDir(null) returned null")
        val outDir = File(externalDir, "arabic_voices")
        if (outDir.exists()) {
            outDir.listFiles()?.forEach { it.delete() }
        } else {
            outDir.mkdirs()
        }

        val tts = initTtsBlocking(context)
        assertNotNull("TextToSpeech engine failed to initialize", tts)
        val engine = tts!!

        try {
            val defaultEngine = engine.defaultEngine.orEmpty()
            val allVoices: Set<Voice> = try {
                engine.voices.orEmpty()
            } catch (_: Exception) {
                emptySet()
            }

            val arabicVoices = allVoices
                .filter { v ->
                    val isArabic = v.locale?.language?.equals("ar", ignoreCase = true) == true
                    val notInstalled = v.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true
                    isArabic && !notInstalled
                }
                .distinctBy { it.name.orEmpty() }
                .sortedWith(
                    compareByDescending<Voice> { it.isNetworkConnectionRequired }
                        .thenByDescending { it.quality }
                        .thenBy { it.name.orEmpty() },
                )

            Log.i(TAG, "Default TTS engine: $defaultEngine (total voices: ${allVoices.size})")
            Log.i(TAG, "Discovered ${arabicVoices.size} installed Arabic voices:")
            for (v in arabicVoices) {
                Log.i(
                    TAG,
                    "DISCOVERED name=${v.name} locale=${v.locale?.toLanguageTag().orEmpty()} " +
                        "quality=${v.quality} isNetwork=${v.isNetworkConnectionRequired} features=${v.features}",
                )
            }

            assertTrue("Expected at least one installed Arabic voice", arabicVoices.isNotEmpty())

            val selectedVoices = arabicVoices.take(MAX_VOICES)
            val entriesArray = JSONArray()
            val skippedArray = JSONArray()
            var index = 1

            for (voice in selectedVoices) {
                val voiceName = voice.name.orEmpty()
                val localeTag = voice.locale?.toLanguageTag().orEmpty()
                val isNetwork = voice.isNetworkConnectionRequired
                val quality = voice.quality
                val fileName = "${sanitizeVoiceName(voiceName)}.wav"
                val outFile = File(outDir, fileName)
                if (outFile.exists()) outFile.delete()

                val result = synthesizeVoiceToFile(engine, voice, PHRASE, outFile, SYNTH_TIMEOUT_MS)
                val fileBytes = if (outFile.exists()) outFile.length() else 0L

                if (result.ok && fileBytes > MIN_VALID_WAV_BYTES) {
                    val wavInfo = parseWavDuration(outFile)
                    val durationSec = (wavInfo.durationSec * 100.0).roundToLong() / 100.0

                    Log.i(
                        TAG,
                        "EXPORTED #$index name=$voiceName locale=$localeTag quality=$quality " +
                            "isNetwork=$isNetwork latencyMs=${result.latencyMs} bytes=$fileBytes " +
                            "durationSec=$durationSec sampleRate=${wavInfo.sampleRate} file=$fileName",
                    )

                    entriesArray.put(
                        JSONObject()
                            .put("index", index)
                            .put("voiceName", voiceName)
                            .put("locale", localeTag)
                            .put("quality", quality)
                            .put("isNetwork", isNetwork)
                            .put("latencyMs", result.latencyMs)
                            .put("bytes", fileBytes)
                            .put("durationSec", durationSec)
                            .put("sampleRate", wavInfo.sampleRate)
                            .put("channels", wavInfo.channels)
                            .put("bitsPerSample", wavInfo.bitsPerSample)
                            .put("fileName", fileName),
                    )
                    index++
                } else {
                    if (outFile.exists()) outFile.delete()
                    Log.w(
                        TAG,
                        "SKIPPED name=$voiceName isNetwork=$isNetwork latencyMs=${result.latencyMs} " +
                            "bytes=$fileBytes reason=${result.reason}",
                    )
                    skippedArray.put(
                        JSONObject()
                            .put("voiceName", voiceName)
                            .put("locale", localeTag)
                            .put("quality", quality)
                            .put("isNetwork", isNetwork)
                            .put("latencyMs", result.latencyMs)
                            .put("bytes", fileBytes)
                            .put("reason", result.reason),
                    )
                }
            }

            val discoveredArray = JSONArray()
            for (v in arabicVoices) {
                discoveredArray.put(
                    JSONObject()
                        .put("voiceName", v.name.orEmpty())
                        .put("locale", v.locale?.toLanguageTag().orEmpty())
                        .put("quality", v.quality)
                        .put("isNetwork", v.isNetworkConnectionRequired),
                )
            }

            val manifest = JSONObject()
                .put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
                .put("androidSdk", Build.VERSION.SDK_INT)
                .put("defaultTtsEngine", defaultEngine)
                .put("phrase", PHRASE)
                .put("speechRate", SPEECH_RATE)
                .put("pitch", PITCH)
                .put("totalInstalledVoices", allVoices.size)
                .put("discoveredArabicCount", arabicVoices.size)
                .put("exportedCount", entriesArray.length())
                .put("outputDir", outDir.absolutePath)
                .put("voices", entriesArray)
                .put("skipped", skippedArray)
                .put("discoveredArabicVoices", discoveredArray)

            val manifestFile = File(outDir, "arabic_voices_manifest.json")
            manifestFile.writeText(manifest.toString(2), Charsets.UTF_8)
            Log.i(TAG, "Wrote Arabic voices manifest to ${manifestFile.absolutePath}")

            assertTrue("Expected at least one valid Arabic WAV sample (>1000 bytes)", entriesArray.length() > 0)
            assertTrue("Manifest file must exist", manifestFile.exists() && manifestFile.length() > 0L)
        } finally {
            try {
                engine.stop()
            } catch (_: Exception) {
                // Ignore stop error.
            }
            try {
                engine.shutdown()
            } catch (_: Exception) {
                // Ignore shutdown error.
            }
        }
    }

    private data class SynthResult(
        val ok: Boolean,
        val latencyMs: Long,
        val reason: String,
    )

    private data class WavInfo(
        val durationSec: Double,
        val sampleRate: Int,
        val channels: Int,
        val bitsPerSample: Int,
    )

    private fun synthesizeVoiceToFile(
        engine: TextToSpeech,
        voice: Voice,
        text: String,
        outFile: File,
        timeoutMs: Long,
    ): SynthResult {
        val utteranceId = "qalart-ar-${UUID.randomUUID()}"
        val doneLatch = CountDownLatch(1)
        val failed = AtomicBoolean(false)
        val errorCodeRef = AtomicInteger(0)
        val startMs = SystemClock.elapsedRealtime()

        val setStatus = engine.setVoice(voice)
        if (setStatus == TextToSpeech.ERROR) {
            return SynthResult(false, SystemClock.elapsedRealtime() - startMs, "setVoice returned ERROR")
        }

        engine.setSpeechRate(SPEECH_RATE)
        engine.setPitch(PITCH)
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {
                // No-op.
            }

            override fun onDone(id: String?) {
                if (id == utteranceId) doneLatch.countDown()
            }

            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) {
                if (id == utteranceId) {
                    failed.set(true)
                    errorCodeRef.set(-1)
                    doneLatch.countDown()
                }
            }

            override fun onError(id: String?, errorCode: Int) {
                if (id == utteranceId) {
                    failed.set(true)
                    errorCodeRef.set(errorCode)
                    doneLatch.countDown()
                }
            }
        })

        val params = Bundle().apply {
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
        }
        val queued = engine.synthesizeToFile(text, params, outFile, utteranceId)
        if (queued != TextToSpeech.SUCCESS) {
            return SynthResult(false, SystemClock.elapsedRealtime() - startMs, "synthesizeToFile returned $queued")
        }

        val finished = try {
            doneLatch.await(timeoutMs, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            return SynthResult(false, SystemClock.elapsedRealtime() - startMs, "interrupted")
        }

        val elapsed = SystemClock.elapsedRealtime() - startMs
        if (!finished) {
            try {
                engine.stop()
            } catch (_: Exception) {
                // Ignore stop error.
            }
            return SynthResult(false, elapsed, "timeout after ${timeoutMs}ms")
        }
        if (failed.get()) {
            return SynthResult(false, elapsed, "utterance errorCode=${errorCodeRef.get()}")
        }
        if (!outFile.exists()) {
            return SynthResult(false, elapsed, "output file missing")
        }
        if (outFile.length() <= MIN_VALID_WAV_BYTES) {
            return SynthResult(false, elapsed, "file too small (${outFile.length()} bytes)")
        }
        return SynthResult(true, elapsed, "ok")
    }

    private fun parseWavDuration(file: File): WavInfo {
        val bytes = file.readBytes()
        if (bytes.size >= 44 &&
            String(bytes, 0, 4, Charsets.US_ASCII) == "RIFF" &&
            String(bytes, 8, 4, Charsets.US_ASCII) == "WAVE"
        ) {
            val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            var offset = 12
            var sampleRate = 0
            var byteRate = 0
            var channels = 0
            var bitsPerSample = 0
            var dataSize = 0

            while (offset + 8 <= bytes.size) {
                val chunkId = String(bytes, offset, 4, Charsets.US_ASCII)
                val chunkSize = buf.getInt(offset + 4)
                if (chunkSize < 0) break
                val payloadStart = offset + 8

                if (chunkId == "fmt " && chunkSize >= 16 && payloadStart + 16 <= bytes.size) {
                    channels = buf.getShort(payloadStart + 2).toInt() and 0xFFFF
                    sampleRate = buf.getInt(payloadStart + 4)
                    byteRate = buf.getInt(payloadStart + 8)
                    bitsPerSample = buf.getShort(payloadStart + 14).toInt() and 0xFFFF
                } else if (chunkId == "data") {
                    dataSize = minOf(chunkSize, bytes.size - payloadStart)
                    break
                }

                // Chunks are word-aligned (padded to even byte count).
                val padded = chunkSize + (chunkSize and 1)
                offset = payloadStart + padded
            }

            if (byteRate > 0 && dataSize > 0) {
                return WavInfo(
                    durationSec = dataSize.toDouble() / byteRate.toDouble(),
                    sampleRate = sampleRate,
                    channels = channels,
                    bitsPerSample = bitsPerSample,
                )
            }
        }

        val approxData = (bytes.size - 44).coerceAtLeast(0)
        return WavInfo(
            durationSec = approxData / 96_000.0,
            sampleRate = 48_000,
            channels = 1,
            bitsPerSample = 16,
        )
    }

    private fun sanitizeVoiceName(name: String): String {
        val cleaned = name.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9_-]+"), "_")
            .trim('_')
        return cleaned.ifEmpty { "ar_voice" }
    }

    private fun initTtsBlocking(context: Context): TextToSpeech? {
        val latch = CountDownLatch(1)
        val ok = AtomicBoolean(false)
        var engine: TextToSpeech? = null
        Handler(Looper.getMainLooper()).post {
            try {
                engine = TextToSpeech(context.applicationContext) { status ->
                    ok.set(status == TextToSpeech.SUCCESS)
                    latch.countDown()
                }
            } catch (_: Exception) {
                latch.countDown()
            }
        }
        val done = try {
            latch.await(10_000L, TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        }
        if (done && ok.get() && engine != null) return engine
        try {
            engine?.shutdown()
        } catch (_: Exception) {
            // Ignore cleanup failure.
        }
        return null
    }

    companion object {
        private const val TAG = "TvBoardArabicVoicesTest"
        private val PHRASE = TvBoardSpeechFormatter.buildAnnouncementSpeech("ar", "#042", "الشباك الأول").first
        private const val SPEECH_RATE = 0.95f
        private const val PITCH = 1.0f
        private const val MAX_VOICES = 16
        private const val MIN_VALID_WAV_BYTES = 1_000L
        private const val SYNTH_TIMEOUT_MS = 15_000L
    }
}
