package com.qalart.plugins.alerts

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.util.LruCache
import androidx.core.app.NotificationCompat
import kotlin.math.max
import kotlin.math.min

/**
 * Gives a ticket's notifications the colour and picture of what was ordered. Android owns the card's
 * own background, so the colour lives in the round picture and in the wide picture under the text.
 */
object TurnNotificationArt {
    private const val ICON = 256
    private const val BANNER_W = 1000
    private const val BANNER_H = 460
    private val icons = LruCache<String, Bitmap>(12)

    /** Colour and small picture, for the quiet "you are waiting" notification. */
    fun decorate(context: Context, builder: NotificationCompat.Builder, ticketId: String) {
        safely {
            val look = TurnLookStore.load(context, ticketId) ?: return@safely
            builder.setColor(accent(look))
            builder.setLargeIcon(icon(context, look))
        }
    }

    /** The same plus the wide coloured picture with the number, for "it's your turn". */
    fun decorateTurn(context: Context, builder: NotificationCompat.Builder, ticketId: String, rawCode: String, body: String) {
        safely {
            val look = TurnLookStore.load(context, ticketId) ?: return@safely
            val icon = icon(context, look)
            builder.setColor(accent(look))
            builder.setLargeIcon(icon)
            builder.setStyle(
                NotificationCompat.BigPictureStyle()
                    .bigPicture(banner(context, look, TurnLook.displayCode(rawCode)))
                    .bigLargeIcon(icon)
                    .setSummaryText(body),
            )
        }
    }

    /** A picture must never stop an alert from being shown. */
    private inline fun safely(block: () -> Unit) {
        try {
            block()
        } catch (_: Exception) {
            // Plain notification.
        } catch (_: OutOfMemoryError) {
            // Plain notification.
        }
    }

    /** Android tints small text with this colour, so take whichever of the pair is strong. */
    private fun accent(look: TurnLook): Int {
        val surface = Color.parseColor(look.color)
        return if (TurnAlertLayout.isLight(surface)) Color.parseColor(look.ink) else surface
    }

    private fun icon(context: Context, look: TurnLook): Bitmap {
        val first = look.pictures.firstOrNull()
        val key = "${look.color}|${look.texture}|${first?.libraryId}|${first?.imagePath}"
        icons.get(key)?.let { return it }
        val bitmap = Bitmap.createBitmap(ICON, ICON, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.parseColor(look.color))
        val picture = first?.let { TurnLookStore.loadPicture(context, it) }
        if (picture != null) {
            contain(canvas, picture, RectF(26f, 26f, ICON - 26f, ICON - 26f))
        } else {
            TurnLookStore.loadTexture(context, look.texture)?.let { cover(canvas, it, RectF(0f, 0f, ICON * 1f, ICON * 1f)) }
        }
        icons.put(key, bitmap)
        return bitmap
    }

    private fun banner(context: Context, look: TurnLook, code: String): Bitmap {
        val bitmap = Bitmap.createBitmap(BANNER_W, BANNER_H, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val ink = Color.parseColor(look.ink)
        canvas.drawColor(Color.parseColor(look.color))
        val pictures = if (look.standard) emptyList() else look.pictures.mapNotNull { TurnLookStore.loadPicture(context, it) }

        val rtl = look.locale.startsWith("ar")
        val numberWidth = if (pictures.isEmpty()) 720f else 560f
        val centre = when {
            pictures.isEmpty() -> BANNER_W / 2f
            rtl -> BANNER_W - 40f - numberWidth / 2
            else -> 40f + numberWidth / 2
        }
        if (pictures.isEmpty()) {
            val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 3f
                color = ink
            }
            listOf(250f to 46, 360f to 32, 470f to 20).forEach { (radius, alpha) ->
                ring.alpha = alpha
                canvas.drawCircle(centre, BANNER_H / 2f, radius, ring)
            }
        }

        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.createFromAsset(context.assets, "fonts/BarlowCondensed-Black.ttf")
            fontFeatureSettings = "tnum"
            textAlign = Paint.Align.CENTER
            color = ink
            textSize = 380f
        }
        paint.textSize = min(380f, 380f * numberWidth / paint.measureText(code))
        val capHeight = paint.textSize * 0.7f
        val baseline = BANNER_H / 2f + capHeight / 2
        TurnLookStore.loadTexture(context, look.texture)?.let { texture ->
            val scale = max(numberWidth / texture.width, capHeight / texture.height)
            paint.shader = BitmapShader(texture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(
                    Matrix().apply {
                        setScale(scale, scale)
                        postTranslate(centre - texture.width * scale / 2, BANNER_H / 2f - texture.height * scale / 2)
                    },
                )
            }
        }
        canvas.drawText(code, centre, baseline, paint)

        // The first item stands large beside the number, the others small in front of it.
        fun place(index: Int, start: Float, top: Float, width: Float, height: Float) {
            val picture = pictures.getOrNull(index) ?: return
            val left = if (rtl) BANNER_W - start - width else start
            contain(canvas, picture, RectF(left, top, left + width, top + height))
        }
        val small = pictures.size > 1
        place(0, 600f, 40f, 370f, if (small) 330f else 380f)
        place(1, 770f, 250f, 200f, 180f)
        place(2, 590f, 260f, 190f, 170f)
        return bitmap
    }

    private fun contain(canvas: Canvas, picture: Bitmap, box: RectF) {
        val scale = min(box.width() / picture.width, box.height() / picture.height)
        val w = picture.width * scale
        val h = picture.height * scale
        val left = box.centerX() - w / 2
        val top = box.bottom - h - if (box.height() > h) (box.height() - h) / 2 else 0f
        canvas.drawBitmap(picture, null, RectF(left, top, left + w, top + h), Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
    }

    private fun cover(canvas: Canvas, picture: Bitmap, box: RectF) {
        val scale = max(box.width() / picture.width, box.height() / picture.height)
        val w = picture.width * scale
        val h = picture.height * scale
        canvas.drawBitmap(
            picture,
            null,
            RectF(box.centerX() - w / 2, box.centerY() - h / 2, box.centerX() + w / 2, box.centerY() + h / 2),
            Paint(Paint.FILTER_BITMAP_FLAG),
        )
    }
}
