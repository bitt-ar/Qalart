package com.qalart.plugins.tvboard

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.io.File
import java.util.Locale
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Pure-JVM speech phrasing and voice-ranking helpers for the TV Board.
 * Kept free of Android framework imports so it is directly unit-testable on the JVM.
 */
object TvBoardSpeechFormatter {
    private val ARABIC_ONES = arrayOf(
        "",
        "واحد",
        "اثنان",
        "ثلاثة",
        "أربعة",
        "خمسة",
        "ستة",
        "سبعة",
        "ثمانية",
        "تسعة",
        "عشرة",
        "أحد عشر",
        "اثنا عشر",
        "ثلاثة عشر",
        "أربعة عشر",
        "خمسة عشر",
        "ستة عشر",
        "سبعة عشر",
        "ثمانية عشر",
        "تسعة عشر",
    )

    private val ARABIC_TENS = arrayOf(
        "",
        "",
        "عشرون",
        "ثلاثون",
        "أربعون",
        "خمسون",
        "ستون",
        "سبعون",
        "ثمانون",
        "تسعون",
    )

    private val ARABIC_HUNDREDS = arrayOf(
        "",
        "مئة",
        "مئتان",
        "ثلاثمئة",
        "أربعمئة",
        "خمسمئة",
        "ستمئة",
        "سبعمئة",
        "ثمانمئة",
        "تسعمئة",
    )

    private val DIGIT_RUN_REGEX = Regex("\\d+")
    private val LEADING_ZERO_WORD_REGEX = Regex("\\b0+(\\d+)\\b")
    private val LETTER_ZERO_REGEX = Regex("([A-Za-z])0+(\\d+)")
    private val LETTER_DIGIT_REGEX = Regex("([A-Za-z])(\\d+)")
    private val DIGIT_LETTER_REGEX = Regex("(\\d+)([A-Za-z])")
    private val SEP_REGEX = Regex("[-_]+")
    private val MULTI_SPACE_REGEX = Regex("\\s+")

    /**
     * Converts integers `0..9999` into natural Modern Standard Arabic words so Arabic TTS
     * pronounces tickets fluently instead of reading isolated Western digits robotically.
     */
    fun arabicNumberToWords(n: Int): String {
        if (n < 0 || n > 9999) return n.toString()
        if (n == 0) return "صفر"
        if (n < 1000) return arabicUnder1000(n)

        val thousands = n / 1000
        val remainder = n % 1000
        val thousandPart = when (thousands) {
            1 -> "ألف"
            2 -> "ألفان"
            else -> "${ARABIC_ONES[thousands]} آلاف"
        }
        return if (remainder == 0) thousandPart else "$thousandPart و${arabicUnder1000(remainder)}"
    }

    private fun arabicUnder100(n: Int): String {
        if (n <= 0) return ""
        if (n < 20) return ARABIC_ONES[n]
        val ones = n % 10
        val tens = n / 10
        return if (ones == 0) ARABIC_TENS[tens] else "${ARABIC_ONES[ones]} و${ARABIC_TENS[tens]}"
    }

    private fun arabicUnder1000(n: Int): String {
        if (n <= 0) return ""
        if (n < 100) return arabicUnder100(n)
        val hundreds = n / 100
        val remainder = n % 100
        val hundredPart = ARABIC_HUNDREDS[hundreds]
        return if (remainder == 0) hundredPart else "$hundredPart و${arabicUnder100(remainder)}"
    }

    /**
     * Normalizes a ticket code for natural spoken output in the requested language.
     * For Arabic (`ar`), numeric segments within `0..9999` are expanded to Arabic words
     * while preserving letter prefixes (e.g. `A-042` -> `A اثنان وأربعون`).
     */
    fun formatTicketCodeForSpeech(ticketCode: String, targetLang: String): String {
        val clean = ticketCode.trim().removePrefix("#").trim()
        if (clean.isEmpty()) return ""
        val spaced = clean
            .replace(SEP_REGEX, " ")
            .replace(LETTER_DIGIT_REGEX, "$1 $2")
            .replace(DIGIT_LETTER_REGEX, "$1 $2")
            .replace(MULTI_SPACE_REGEX, " ")
            .trim()

        if (normalizeLang(targetLang) == "ar") {
            return DIGIT_RUN_REGEX.replace(spaced) { match ->
                val value = match.value.toIntOrNull()
                if (value != null && value in 0..9999) {
                    arabicNumberToWords(value)
                } else {
                    match.value
                }
            }.replace(MULTI_SPACE_REGEX, " ").trim()
        }

        return spaced
            .replace(LEADING_ZERO_WORD_REGEX, "$1")
            .replace(LETTER_ZERO_REGEX, "$1 $2")
            .replace(MULTI_SPACE_REGEX, " ")
            .trim()
    }

    /**
     * Builds natural announcement text and target [Locale] for all 6 supported locales.
     */
    fun buildAnnouncementSpeech(
        locale: String,
        ticketCode: String,
        dest: String?,
    ): Pair<String, Locale> {
        val lang = normalizeLang(locale)
        val spokenNum = formatTicketCodeForSpeech(ticketCode, lang)
        val cleanDest = dest?.trim()?.take(80)?.trimEnd()?.ifEmpty { null }

        return when (lang) {
            "ar" -> {
                val text = if (cleanDest != null) {
                    val spokenDest = diacritizeCommonArabicDest(cleanDest)
                    "التَّذْكِرَةُ رَقْمُ $spokenNum، تَفَضَّلْ إِلَى $spokenDest."
                } else {
                    "التَّذْكِرَةُ رَقْمُ $spokenNum، تَفَضَّلْ إِلَى الشُّبَّاكِ."
                }
                text to Locale.forLanguageTag("ar-SA")
            }
            "fr" -> {
                val text = if (cleanDest != null) {
                    "Numéro $spokenNum, veuillez vous présenter à $cleanDest."
                } else {
                    "Numéro $spokenNum, veuillez vous présenter au comptoir."
                }
                text to Locale.FRANCE
            }
            "es" -> {
                val text = if (cleanDest != null) {
                    "Turno $spokenNum, por favor pase a $cleanDest."
                } else {
                    "Turno $spokenNum, por favor pase al mostrador."
                }
                text to Locale.forLanguageTag("es-ES")
            }
            "de" -> {
                val text = if (cleanDest != null) {
                    "Nummer $spokenNum, bitte kommen Sie zu $cleanDest."
                } else {
                    "Nummer $spokenNum, bitte kommen Sie zum Schalter."
                }
                text to Locale.GERMANY
            }
            "tr" -> {
                val text = if (cleanDest != null) {
                    "Numara $spokenNum, lütfen $cleanDest noktasına gelin."
                } else {
                    "Numara $spokenNum, lütfen bankoya gelin."
                }
                text to Locale.forLanguageTag("tr-TR")
            }
            else -> {
                val text = if (cleanDest != null) {
                    "Ticket $spokenNum, please come to $cleanDest."
                } else {
                    "Ticket $spokenNum, please come to the counter."
                }
                text to Locale.US
            }
        }
    }

    /**
     * Scores a TTS voice for naturalness in [targetLang].
     * Returns `-1` for ANY voice whose primary language does not match [targetLang],
     * guaranteeing Arabic never silently falls back to an English voice.
     * Matching voices always score `>= 1`, with neural/WaveNet/high-quality voices highest
     * and robotic `espeak`/`compact` voices heavily penalized.
     */
    fun scoreVoice(
        name: String,
        localeTag: String,
        quality: Int,
        isNetwork: Boolean,
        targetLang: String,
    ): Int {
        val target = normalizeLang(targetLang)
        val normalizedLocale = localeTag.trim().lowercase(Locale.ROOT).replace('_', '-')
        val voiceLang = normalizedLocale.substringBefore('-')
        if (voiceLang != target) return -1

        var score = 100

        score += when {
            quality >= 500 -> 120 // QUALITY_VERY_HIGH
            quality >= 400 -> 80  // QUALITY_HIGH
            quality >= 300 -> 20  // QUALITY_NORMAL
            quality in 1..199 -> -80 // QUALITY_VERY_LOW
            else -> 0
        }

        if (isNetwork) {
            score += 35
        }

        val lowerName = name.lowercase(Locale.ROOT)
        if (lowerName.contains("natural")) score += 90
        if (lowerName.contains("neural")) score += 90
        if (lowerName.contains("wavenet")) score += 85
        if (lowerName.contains("enhanced")) score += 60
        if (lowerName.contains("premium")) score += 50
        if (lowerName.contains("studio")) score += 50
        if (lowerName.contains("online")) score += 40
        if (lowerName.contains("network")) score += 20
        if (lowerName.contains("google")) score += 25
        if (lowerName.contains("siri")) score += 40

        if (lowerName.contains("espeak")) score -= 220
        if (lowerName.contains("compact")) score -= 110
        if (lowerName.contains("pico")) score -= 80
        if (lowerName.contains("festival")) score -= 100
        if (lowerName.contains("robot")) score -= 100

        if (target == "ar" && lowerName.contains("ar-xa-x-are")) score += 45

        score += when (target) {
            "ar" -> if (
                normalizedLocale.startsWith("ar-sa") ||
                normalizedLocale.startsWith("ar-ae") ||
                normalizedLocale.startsWith("ar-eg") ||
                normalizedLocale.startsWith("ar-xa")
            ) 15 else 0
            "en" -> if (normalizedLocale.startsWith("en-us") || normalizedLocale.startsWith("en-gb")) 10 else 0
            "fr" -> if (normalizedLocale.startsWith("fr-fr")) 10 else 0
            "es" -> if (normalizedLocale.startsWith("es-es") || normalizedLocale.startsWith("es-mx")) 10 else 0
            "de" -> if (normalizedLocale.startsWith("de-de")) 10 else 0
            "tr" -> if (normalizedLocale.startsWith("tr-tr")) 10 else 0
            else -> 0
        }

        return maxOf(1, score)
    }

    internal fun diacritizeCommonArabicDest(dest: String): String {
        return dest
            .replace("الشباك", "الشُّبَّاكِ")
            .replace("شباك", "شُبَّاكِ")
            .replace("الطاولة", "الطَّاوِلَةِ")
            .replace("طاولة", "طَاوِلَةِ")
            .replace("المكتب", "المَكْتَبِ")
            .replace("الأول", "الأَوَّلِ")
            .replace("الاول", "الأَوَّلِ")
            .replace("الثاني", "الثَّانِي")
            .replace("الثالث", "الثَّالِثِ")
    }

    internal fun normalizeLang(locale: String): String {
        val code = locale.trim().lowercase(Locale.ROOT).take(2)
        return when (code) {
            "ar", "en", "fr", "es", "de", "tr" -> code
            else -> "en"
        }
    }
}

/**
 * Host-side Android TextToSpeech synthesizer producing crisp WAV announcements served at `./voice.wav`.
 * Runs lazily on a background thread; if no voice matching the target language is installed,
 * returns `null` cleanly rather than speaking in the wrong language.
 */
class TvBoardVoiceSynthesizer(private val context: Context) {
    private val appContext: Context = context.applicationContext
    private val initLock = Any()
    private val synthLock = Any()

    @Volatile
    private var tts: TextToSpeech? = null

    @Volatile
    private var initialized: Boolean = false

    @Volatile
    private var shutdownFlag: Boolean = false

    /** Best-effort warm-up so the first call announcement avoids engine startup delay. */
    fun warmUp() {
        ensureInitialized(INIT_TIMEOUT_MS)
    }

    /**
     * Synthesizes a single call announcement into WAV bytes (capped at 2 MB).
     * Returns `null` when TTS is unavailable, times out, or has no matching voice for [locale].
     */
    fun synthesizeAnnouncementWav(
        locale: String,
        ticketCode: String,
        dest: String?,
        timeoutMs: Long = DEFAULT_SYNTH_TIMEOUT_MS,
    ): ByteArray? {
        if (shutdownFlag) return null
        val cleanCode = ticketCode.trim()
        if (cleanCode.isEmpty()) return null

        val deadlineNs = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs.coerceAtLeast(300L))
        val engine = ensureInitialized(minOf(INIT_TIMEOUT_MS, timeoutMs.coerceAtLeast(300L))) ?: return null
        val (text, targetLocale) = TvBoardSpeechFormatter.buildAnnouncementSpeech(locale, cleanCode, dest)
        val targetLang = TvBoardSpeechFormatter.normalizeLang(targetLocale.language)

        synchronized(synthLock) {
            if (shutdownFlag) return null
            val candidates = selectRankedVoices(engine, targetLang)
            if (candidates.isEmpty()) return null

            val primaryVoice = candidates.first()
            val primaryRemainingMs = remainingMs(deadlineNs)
            if (primaryRemainingMs < 200L) return null

            val primaryBytes = synthesizeWithVoice(engine, primaryVoice, text, primaryRemainingMs)
            if (primaryBytes != null) return primaryBytes

            // If a network voice failed (e.g. offline), retry once with best local voice if time permits.
            if (primaryVoice.isNetworkConnectionRequired) {
                val localFallback = candidates.firstOrNull { !it.isNetworkConnectionRequired }
                val fallbackRemainingMs = remainingMs(deadlineNs)
                if (localFallback != null && fallbackRemainingMs >= 400L) {
                    return synthesizeWithVoice(engine, localFallback, text, fallbackRemainingMs)
                }
            }
            return null
        }
    }

    fun shutdown() {
        shutdownFlag = true
        synchronized(initLock) {
            val engine = tts
            tts = null
            initialized = false
            if (engine != null) {
                try {
                    engine.stop()
                } catch (_: Exception) {
                    // Ignore stop error during teardown.
                }
                try {
                    engine.shutdown()
                } catch (_: Exception) {
                    // Ignore shutdown error during teardown.
                }
            }
        }
    }

    private fun ensureInitialized(waitMs: Long): TextToSpeech? {
        if (shutdownFlag) return null
        if (initialized) return tts

        synchronized(initLock) {
            if (shutdownFlag) return null
            if (initialized) return tts

            val latch = CountDownLatch(1)
            val success = AtomicBoolean(false)
            var created: TextToSpeech? = null

            val initAction = Runnable {
                try {
                    if (shutdownFlag) {
                        latch.countDown()
                        return@Runnable
                    }
                    created = TextToSpeech(appContext) { status ->
                        success.set(status == TextToSpeech.SUCCESS)
                        latch.countDown()
                    }
                } catch (_: Exception) {
                    latch.countDown()
                }
            }

            if (Looper.myLooper() == Looper.getMainLooper()) {
                initAction.run()
                // Never block the main thread waiting for its own callback.
                return null
            }

            Handler(Looper.getMainLooper()).post(initAction)
            val completed = try {
                latch.await(waitMs.coerceIn(200L, INIT_TIMEOUT_MS), TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                false
            }

            if (completed && success.get() && !shutdownFlag && created != null) {
                tts = created
                initialized = true
                return created
            }

            try {
                created?.shutdown()
            } catch (_: Exception) {
                // Ignore cleanup failure.
            }
            return null
        }
    }

    private fun selectRankedVoices(engine: TextToSpeech, targetLang: String): List<Voice> {
        val voices = try {
            engine.voices
        } catch (_: Exception) {
            null
        } ?: return emptyList()

        return voices
            .mapNotNull { voice ->
                val tag = voice.locale?.toLanguageTag().orEmpty()
                val score = TvBoardSpeechFormatter.scoreVoice(
                    name = voice.name.orEmpty(),
                    localeTag = tag,
                    quality = voice.quality,
                    isNetwork = voice.isNetworkConnectionRequired,
                    targetLang = targetLang,
                )
                if (score >= 0) voice to score else null
            }
            .sortedByDescending { it.second }
            .map { it.first }
    }

    private fun synthesizeWithVoice(
        engine: TextToSpeech,
        voice: Voice,
        text: String,
        timeoutMs: Long,
    ): ByteArray? {
        val outFile = File(appContext.cacheDir, "tvboard_voice_${System.nanoTime()}.wav")
        val utteranceId = "qalart-tv-${UUID.randomUUID()}"
        val doneLatch = CountDownLatch(1)
        val failed = AtomicBoolean(false)

        return try {
            val status = engine.setVoice(voice)
            if (status == TextToSpeech.ERROR) return null
            engine.setSpeechRate(0.95f)
            engine.setPitch(1.0f)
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
                        doneLatch.countDown()
                    }
                }

                override fun onError(id: String?, errorCode: Int) {
                    if (id == utteranceId) {
                        failed.set(true)
                        doneLatch.countDown()
                    }
                }
            })

            val params = Bundle().apply {
                putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
            }
            val queued = engine.synthesizeToFile(text, params, outFile, utteranceId)
            if (queued != TextToSpeech.SUCCESS) return null

            val finished = doneLatch.await(timeoutMs.coerceAtLeast(100L), TimeUnit.MILLISECONDS)
            if (!finished || failed.get()) return null
            if (!outFile.exists()) return null

            val length = outFile.length()
            if (length < MIN_WAV_BYTES || length > MAX_WAV_BYTES) return null
            outFile.readBytes()
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            null
        } catch (_: Exception) {
            null
        } finally {
            try {
                if (outFile.exists()) outFile.delete()
            } catch (_: Exception) {
                // Ignore temp file delete failure.
            }
        }
    }

    private fun remainingMs(deadlineNs: Long): Long =
        TimeUnit.NANOSECONDS.toMillis(deadlineNs - System.nanoTime())

    companion object {
        const val INIT_TIMEOUT_MS: Long = 3_000L
        const val DEFAULT_SYNTH_TIMEOUT_MS: Long = 5_000L
        private const val MIN_WAV_BYTES: Long = 45L
        private const val MAX_WAV_BYTES: Long = 2L * 1024L * 1024L
    }
}
