package com.qalart.plugins.tvboard

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@RunWith(AndroidJUnit4::class)
class TvBoardVoiceSampleTest {

    private data class SampleSpec(
        val locale: String,
        val ticketCode: String,
        val dest: String,
    )

    private data class VoiceSnapshot(
        val name: String,
        val localeTag: String,
        val quality: Int,
        val isNetwork: Boolean,
        val score: Int,
    )

    @Test
    fun generateAllLanguageVoiceSamples() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val outDir = context.getExternalFilesDir(null)
            ?: throw AssertionError("targetContext.getExternalFilesDir(null) returned null")
        if (!outDir.exists()) outDir.mkdirs()

        val specs = listOf(
            SampleSpec("ar", "#042", "الشباك الأول"),
            SampleSpec("en", "#042", "Counter 1"),
            SampleSpec("fr", "#042", "Comptoir 1"),
            SampleSpec("es", "#042", "Mostrador 1"),
            SampleSpec("de", "#042", "Schalter 1"),
            SampleSpec("tr", "#042", "Banko 1"),
        )
        val targetLangs = specs.map { it.locale }.toSet()

        // Step 1: Probe installed TTS engine and all voices matching ar/en/fr/es/de/tr.
        var defaultEngine = ""
        val allMatchingVoices = mutableListOf<VoiceSnapshot>()
        val topVoiceByLang = mutableMapOf<String, VoiceSnapshot>()
        var totalInstalledVoices = 0

        val probeEngine = initTtsBlocking(context)
        if (probeEngine != null) {
            try {
                defaultEngine = probeEngine.defaultEngine.orEmpty()
                val rawVoices: Set<Voice> = try {
                    probeEngine.voices.orEmpty()
                } catch (_: Exception) {
                    emptySet()
                }
                totalInstalledVoices = rawVoices.size
                Log.i(TAG, "Default TTS engine: $defaultEngine (total installed voices: $totalInstalledVoices)")

                for (lang in specs.map { it.locale }) {
                    val ranked = rawVoices
                        .mapNotNull { v ->
                            val tag = v.locale?.toLanguageTag().orEmpty()
                            val score = TvBoardSpeechFormatter.scoreVoice(
                                name = v.name.orEmpty(),
                                localeTag = tag,
                                quality = v.quality,
                                isNetwork = v.isNetworkConnectionRequired,
                                targetLang = lang,
                            )
                            if (score >= 0) {
                                VoiceSnapshot(
                                    name = v.name.orEmpty(),
                                    localeTag = tag,
                                    quality = v.quality,
                                    isNetwork = v.isNetworkConnectionRequired,
                                    score = score,
                                )
                            } else {
                                null
                            }
                        }
                        .sortedByDescending { it.score }

                    if (ranked.isEmpty()) {
                        Log.w(TAG, "[$lang] NO voices installed matching language '$lang'")
                    } else {
                        topVoiceByLang[lang] = ranked.first()
                        for (vs in ranked) {
                            allMatchingVoices.add(vs)
                            Log.i(
                                TAG,
                                "[$lang] voice name=${vs.name} locale=${vs.localeTag} quality=${vs.quality} isNetwork=${vs.isNetwork} score=${vs.score}",
                            )
                        }
                    }
                }

                // Log summary of any other languages installed for diagnostics.
                val otherLangs = rawVoices
                    .mapNotNull { it.locale?.language?.lowercase() }
                    .filter { it.isNotBlank() && it !in targetLangs }
                    .toSortedSet()
                Log.i(TAG, "Other installed TTS language codes: $otherLangs")
            } finally {
                try {
                    probeEngine.shutdown()
                } catch (_: Exception) {
                    // Ignore shutdown errors.
                }
            }
        } else {
            Log.e(TAG, "Diagnostic TextToSpeech failed to initialize!")
        }

        // Step 2: Synthesize all 6 languages using the real TvBoardVoiceSynthesizer.
        val synthesizer = TvBoardVoiceSynthesizer(context)
        val samplesArray = JSONArray()
        val warmStart = SystemClock.elapsedRealtime()
        var warmUpMs = 0L

        try {
            synthesizer.warmUp()
            warmUpMs = SystemClock.elapsedRealtime() - warmStart
            Log.i(TAG, "TvBoardVoiceSynthesizer.warmUp() completed in ${warmUpMs}ms")

            for (spec in specs) {
                val (spokenText, targetLocale) = TvBoardSpeechFormatter.buildAnnouncementSpeech(
                    spec.locale,
                    spec.ticketCode,
                    spec.dest,
                )
                val selectedVoice = topVoiceByLang[spec.locale]
                val fileName = "tv_voice_${spec.locale}.wav"
                val outFile = File(outDir, fileName)
                if (outFile.exists()) outFile.delete()

                val t0 = SystemClock.elapsedRealtime()
                val wavBytes = synthesizer.synthesizeAnnouncementWav(
                    locale = spec.locale,
                    ticketCode = spec.ticketCode,
                    dest = spec.dest,
                    timeoutMs = 8_000L,
                )
                val latencyMs = SystemClock.elapsedRealtime() - t0

                val status = if (wavBytes != null && wavBytes.isNotEmpty()) "ok" else "unavailable"
                val byteCount = wavBytes?.size ?: 0
                if (status == "ok" && wavBytes != null) {
                    outFile.writeBytes(wavBytes)
                }

                Log.i(
                    TAG,
                    "SAMPLE locale=${spec.locale} status=$status bytes=$byteCount latencyMs=$latencyMs " +
                        "voice=${selectedVoice?.name ?: "none"} quality=${selectedVoice?.quality ?: -1} " +
                        "isNetwork=${selectedVoice?.isNetwork ?: false} spoken=\"$spokenText\"",
                )

                val entry = JSONObject()
                    .put("locale", spec.locale)
                    .put("targetLocale", targetLocale.toLanguageTag())
                    .put("ticketCode", spec.ticketCode)
                    .put("dest", spec.dest)
                    .put("spokenText", spokenText)
                    .put("fileName", fileName)
                    .put("voiceName", selectedVoice?.name ?: JSONObject.NULL)
                    .put("voiceLocale", selectedVoice?.localeTag ?: JSONObject.NULL)
                    .put("voiceQuality", selectedVoice?.quality ?: JSONObject.NULL)
                    .put("voiceScore", selectedVoice?.score ?: JSONObject.NULL)
                    .put("isNetwork", selectedVoice?.isNetwork ?: JSONObject.NULL)
                    .put("latencyMs", latencyMs)
                    .put("bytes", byteCount)
                    .put("status", status)
                samplesArray.put(entry)
            }
        } finally {
            synthesizer.shutdown()
        }

        val voicesArray = JSONArray()
        for (v in allMatchingVoices) {
            voicesArray.put(
                JSONObject()
                    .put("name", v.name)
                    .put("locale", v.localeTag)
                    .put("quality", v.quality)
                    .put("isNetwork", v.isNetwork)
                    .put("score", v.score),
            )
        }

        val manifest = JSONObject()
            .put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
            .put("androidSdk", Build.VERSION.SDK_INT)
            .put("defaultTtsEngine", defaultEngine)
            .put("totalInstalledVoices", totalInstalledVoices)
            .put("warmUpMs", warmUpMs)
            .put("outputDir", outDir.absolutePath)
            .put("samples", samplesArray)
            .put("matchingVoices", voicesArray)

        val manifestFile = File(outDir, "samples_manifest.json")
        manifestFile.writeText(manifest.toString(2), Charsets.UTF_8)
        Log.i(TAG, "Wrote manifest to ${manifestFile.absolutePath}")
        assertTrue("Manifest file must exist", manifestFile.exists() && manifestFile.length() > 0L)
    }

    private fun initTtsBlocking(context: android.content.Context): TextToSpeech? {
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
            latch.await(5_000L, TimeUnit.MILLISECONDS)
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
        private const val TAG = "TvBoardVoiceSampleTest"
    }
}
