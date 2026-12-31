package com.qalart.plugins.alerts

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** One picture of the order: always a bundled one, plus the shop's own upload when it has one. */
data class TurnPicture(val libraryId: String, val imagePath: String? = null, val framed: Boolean = false)

/**
 * Colours, pictures and words of the turn screen for one ticket. The app sends it together with the
 * tracked tickets, so the locked-phone alarm looks like the in-app screen without starting the web view.
 */
data class TurnLook(
    val color: String = DEFAULT_COLOR,
    val ink: String = DEFAULT_INK,
    val texture: String = DEFAULT_TEXTURE,
    val standard: Boolean = true,
    val pictures: List<TurnPicture> = emptyList(),
    val queueName: String = "",
    val storeName: String = "",
    val locale: String = "",
    val title: String = "",
    val showCode: String = "",
    val onMyWay: String = "",
) {
    val subtitle: String
        get() = listOf(queueName, storeName).filter { it.isNotBlank() }.joinToString(" · ")

    companion object {
        const val DEFAULT_COLOR = "#FF6A3A"
        const val DEFAULT_INK = "#2A0C02"
        const val DEFAULT_TEXTURE = "clinic5"
        const val MAX_PICTURES = 3
        private val COLOR_RE = Regex("^#[0-9A-Fa-f]{6}$")
        private val LIBRARY_ID_RE = Regex("^[a-z]{3,16}[0-9]{1,2}$")
        private val IMAGE_PATH_RE = Regex("^/v1/images/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9_-]{1,128}$")

        fun isValidImagePath(path: String?): Boolean = path != null && IMAGE_PATH_RE.matches(path)

        /** Digits only on the big number: the server sends `#042`. */
        fun displayCode(raw: String?): String {
            val code = raw.orEmpty().trim().removePrefix("#")
            if (code.isEmpty()) return "—"
            return if (code.all { it in '0'..'9' }) code.padStart(3, '0') else code
        }

        fun fromTicketJson(ticket: JSONObject): TurnLook? {
            val look = ticket.optJSONObject("look") ?: return null
            fun text(key: String, max: Int = 120) = look.optString(key, "").trim().take(max)
            val pictures = mutableListOf<TurnPicture>()
            val arr = look.optJSONArray("pictures") ?: JSONArray()
            for (i in 0 until arr.length()) {
                if (pictures.size == MAX_PICTURES) break
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("libraryId", "")
                if (!LIBRARY_ID_RE.matches(id)) continue
                pictures.add(
                    TurnPicture(
                        id,
                        obj.optString("imagePath", "").takeIf { isValidImagePath(it) },
                        obj.optBoolean("framed", false),
                    ),
                )
            }
            // Surface and words come as a pair; one alone could be unreadable.
            val color = text("color")
            val ink = text("ink")
            val pair = COLOR_RE.matches(color) && COLOR_RE.matches(ink)
            return TurnLook(
                color = if (pair) color else DEFAULT_COLOR,
                ink = if (pair) ink else DEFAULT_INK,
                texture = text("texture").takeIf { LIBRARY_ID_RE.matches(it) } ?: DEFAULT_TEXTURE,
                standard = look.optBoolean("standard", false),
                pictures = pictures,
                queueName = ticket.optString("queueName", "").trim().take(120),
                storeName = text("storeName"),
                locale = text("locale", 8),
                title = text("title"),
                showCode = text("showCode"),
                onMyWay = text("onMyWay"),
            )
        }

        fun find(rawTickets: String?, ticketId: String): TurnLook? {
            if (rawTickets.isNullOrBlank()) return null
            return try {
                val arr = JSONArray(rawTickets)
                (0 until arr.length()).asSequence()
                    .mapNotNull { arr.optJSONObject(it) }
                    .firstOrNull { it.optString("ticketId", "") == ticketId }
                    ?.let { fromTicketJson(it) }
            } catch (_: Exception) {
                null
            }
        }
    }
}

/** Keeps the looks on the phone, so a call that arrives by push with the app closed can use them. */
object TurnLookStore {
    private const val PREFS_NAME = "qalart_turn_looks"
    private const val KEY_TICKETS = "tickets"
    private const val IMAGE_DIR = "turn-look"
    private const val MAX_IMAGE_BYTES = 6L * 1024 * 1024
    private const val MAX_IMAGE_SIDE = 900
    private val executor = Executors.newSingleThreadExecutor()
    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .followRedirects(false)
            .build()
    }

    /** Stores only what the screen shows; ticket tokens never go in here. */
    fun save(context: Context, tickets: JSONArray) {
        val kept = JSONArray()
        val images = linkedSetOf<String>()
        for (i in 0 until tickets.length()) {
            val ticket = tickets.optJSONObject(i) ?: continue
            val id = ticket.optString("ticketId", "")
            val raw = ticket.optJSONObject("look") ?: continue
            if (!AlertHostConfig.isValidTicketId(id)) continue
            kept.put(
                JSONObject()
                    .put("ticketId", id)
                    .put("queueName", ticket.optString("queueName", ""))
                    .put("look", raw),
            )
            TurnLook.fromTicketJson(ticket)?.pictures?.forEach { pic -> pic.imagePath?.let(images::add) }
        }
        val app = context.applicationContext
        app.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString(KEY_TICKETS, kept.toString())
            .apply()
        executor.execute { syncImages(app, images) }
    }

    fun load(context: Context, ticketId: String): TurnLook? =
        TurnLook.find(
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(KEY_TICKETS, null),
            ticketId,
        )

    fun clear(context: Context) {
        val app = context.applicationContext
        app.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        executor.execute { syncImages(app, emptySet()) }
    }

    /** The shop's own picture when it is already on the phone, else the bundled one. Never waits for the network. */
    fun loadPicture(context: Context, picture: TurnPicture): Bitmap? = loadPictureFramed(context, picture)?.image

    /** Same as loadPicture, and whether the photo still needs its framed square card. */
    fun loadPictureFramed(context: Context, picture: TurnPicture): LoadedPicture? {
        val file = picture.imagePath?.let { imageFile(context, it) }
        if (file != null && file.isFile) decodeFile(file)?.let { return LoadedPicture(it, picture.framed) }
        return loadLibrary(context, "c_${picture.libraryId}")?.let { LoadedPicture(it, false) }
    }

    data class LoadedPicture(val image: Bitmap, val framed: Boolean)

    fun loadTexture(context: Context, id: String): Bitmap? = loadLibrary(context, "m_$id")

    private fun loadLibrary(context: Context, name: String): Bitmap? = try {
        context.assets.open("public/assets/library/$name.webp").use { BitmapFactory.decodeStream(it) }
    } catch (_: Exception) {
        null
    }

    private fun decodeFile(file: File): Bitmap? = try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_IMAGE_SIDE) sample *= 2
        BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sample })
    } catch (_: Exception) {
        null
    } catch (_: OutOfMemoryError) {
        null
    }

    private fun imageFile(context: Context, path: String): File {
        val digest = MessageDigest.getInstance("SHA-256").digest(path.toByteArray())
        return File(File(context.cacheDir, IMAGE_DIR), digest.joinToString("") { "%02x".format(it) })
    }

    private fun syncImages(context: Context, paths: Set<String>) {
        val wanted = paths.associateBy { imageFile(context, it) }
        File(context.cacheDir, IMAGE_DIR).listFiles()?.forEach { if (it !in wanted) it.delete() }
        // Same rule as every other native request: only our own server, never a URL from JavaScript.
        val base = AlertHostConfig.resolvePinnedBaseUrl() ?: return
        for ((file, path) in wanted) {
            if (!file.isFile) download("$base$path", file)
        }
    }

    private fun download(url: String, target: File) {
        val temp = File(target.path + ".part")
        try {
            client.newCall(Request.Builder().url(url).build()).execute().use { response ->
                val body = response.body ?: return
                if (!response.isSuccessful || body.contentType()?.type != "image") return
                if (body.contentLength() > MAX_IMAGE_BYTES) return
                target.parentFile?.mkdirs()
                var total = 0L
                temp.outputStream().use { out ->
                    val input = body.byteStream()
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                        if (total > MAX_IMAGE_BYTES) return
                        out.write(buffer, 0, read)
                    }
                }
                temp.renameTo(target)
            }
        } catch (_: Exception) {
            // The bundled picture is shown instead.
        } finally {
            temp.delete()
        }
    }
}
