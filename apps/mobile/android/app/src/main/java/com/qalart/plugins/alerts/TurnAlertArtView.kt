package com.qalart.plugins.alerts

import android.animation.TimeInterpolator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.BlurMaskFilter
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.provider.Settings
import android.text.TextPaint
import android.text.TextUtils
import android.view.View
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Measures of the approved turn screen (`.trn` in v3.css / guest.css), in web pixels. */
object TurnAlertLayout {
    const val DESIGN_WIDTH = 390f
    const val DESIGN_HEIGHT = 844f
    const val SHORT_SCREEN = 780f
    const val MAX_COLUMN = 480f
    const val TEXT_SIDE = 18f
    const val CALLER_HEIGHT = 37.5f
    const val SUBTITLE_HEIGHT = 22.5f
    const val CODE_LINE_TOP = 4f
    const val CODE_LINE_HEIGHT = 36f
    const val CODE_LINE_BOTTOM = 12f
    const val BUTTON_HEIGHT = 64f

    /** Tall screens use the design as is; short ones shrink with the height. */
    fun unit(height: Float): Float = if (height <= SHORT_SCREEN) height / DESIGN_HEIGHT else 1f

    fun titleSize(locale: String, width: Float, unit: Float): Float {
        val fit = when (locale.take(2)) {
            "en" -> 0.156f
            "fr" -> 0.126f
            "es" -> 0.17f
            "de" -> 0.164f
            else -> null
        }
        return min(70f * unit, fit?.times(width) ?: 70f)
    }

    /** Numbers and pictures also shrink on phones narrower than the design. */
    fun fitUnit(unit: Float, column: Float): Float = min(unit, column / DESIGN_WIDTH)

    fun digitSize(length: Int): Float = when {
        length >= 6 -> 120f
        length == 5 -> 152f
        length == 4 -> 184f
        else -> 236f
    }

    fun titleTop(standard: Boolean) = if (standard) 150f else 66f
    fun digitTop(standard: Boolean) = if (standard) 262f else 166f

    private fun blockHeight(hasCaller: Boolean) =
        (if (hasCaller) CALLER_HEIGHT else 0f) + SUBTITLE_HEIGHT + CODE_LINE_TOP + CODE_LINE_HEIGHT +
            CODE_LINE_BOTTOM + BUTTON_HEIGHT

    /** Top of the text block; on very low screens it moves up so the button is always whole. */
    fun textTop(standard: Boolean, hasCaller: Boolean, height: Float): Float =
        min((if (standard) 500f else 580f) * unit(height), height - blockHeight(hasCaller) - 12f)

    fun buttonTop(standard: Boolean, hasCaller: Boolean, height: Float): Float =
        textTop(standard, hasCaller, height) + blockHeight(hasCaller) - BUTTON_HEIGHT

    class Box(val index: Int, val left: Float, val bottom: Float, val width: Float, val height: Float)

    /**
     * Picture boxes in drawing order (the main one first, the small ones over it), for a column of
     * [width]. The row is centred, bottom aligned and mirrored in Arabic.
     */
    fun pictureBoxes(count: Int, width: Float, rowUnit: Float, rtl: Boolean): List<Box> {
        val base = 568f * rowUnit
        val unit = fitUnit(rowUnit, width)
        fun box(index: Int, x: Float, dy: Float, w: Float, h: Float, row: Float): Box {
            val start = (width - row) / 2 + x
            val left = if (rtl) width - start - w else start
            return Box(index, left, base + dy * unit, w, h * unit)
        }
        return when (count) {
            0 -> emptyList()
            1 -> listOf(box(0, 0f, 0f, 262f * unit, 232f, 262f * unit))
            2 -> {
                val row = (262f - 62f + 142f) * unit
                listOf(
                    box(0, 0f, 0f, 262f * unit, 232f, row),
                    box(1, 200f * unit, 8f, 142f * unit, 138f, row),
                )
            }
            else -> {
                val row = (142f - 70f + 218f - 62f + 142f) * unit
                listOf(
                    box(0, 72f * unit, 0f, 218f * unit, 204f, row),
                    box(2, 0f, 6f, 142f * unit, 138f, row),
                    box(1, 228f * unit, 8f, 142f * unit, 138f, row),
                )
            }
        }
    }

    /** Light surfaces need dark status bar icons. */
    fun isLight(color: Int): Boolean =
        0.299f * ((color shr 16) and 0xFF) + 0.587f * ((color shr 8) and 0xFF) + 0.114f * (color and 0xFF) > 128f
}

/** Draws the approved turn screen over the lock screen: the product's colour, title, textured number, order pictures, words. */
@SuppressLint("ViewConstructor")
class TurnAlertArtView(
    context: Context,
    private val look: TurnLook,
    private val title: String,
    private val code: String,
    private val caller: String,
    private val showCode: String,
    private val rtl: Boolean,
) : View(context) {

    private class Picture(
        val image: Bitmap,
        val shadow: Bitmap,
        val pad: Float,
        val box: TurnAlertLayout.Box,
        val framed: Boolean,
    )

    private val density = resources.displayMetrics.density
    private val surface = Color.parseColor(look.color)
    private val ink = Color.parseColor(look.ink)
    private val surfacePaint = Paint().apply { color = surface }
    private val texture = TurnLookStore.loadTexture(context, look.texture)
    private val sources =
        if (look.standard) emptyList() else look.pictures.mapNotNull { TurnLookStore.loadPictureFramed(context, it) }

    private val black = font("Cairo-Black.ttf")
    private val semiBold = font("Cairo-SemiBold.ttf")
    private val barlowBlack = font("BarlowCondensed-Black.ttf")
    private val barlowBold = font("BarlowCondensed-Bold.ttf")

    private val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val shadowPaint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val digitPaint = textPaint(barlowBlack, ink).apply { fontFeatureSettings = "tnum" }
    private val titlePaint = textPaint(black, ink)
    private val callerPaint = textPaint(black, ink)
    private val subtitlePaint = textPaint(semiBold, ink)
    private val codePaint = textPaint(barlowBold, ink).apply { fontFeatureSettings = "tnum" }
    private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        color = ink
    }
    private val clip = Path()
    private var pictures: List<Picture> = emptyList()

    private var ringPhase = 0.35f
    private val rings = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 4800L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LINEAR
        addUpdateListener {
            ringPhase = it.animatedValue as Float
            invalidate()
        }
    }

    private var elapsed = ENTER_MS
    private val enter = ValueAnimator.ofFloat(0f, ENTER_MS).apply {
        duration = ENTER_MS.toLong()
        interpolator = LINEAR
        addUpdateListener {
            elapsed = it.animatedValue as Float
            invalidate()
        }
    }

    init {
        contentDescription = listOf(title, code, caller, look.subtitle).filter { it.isNotBlank() }.joinToString(", ")
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    }

    fun play() {
        elapsed = 0f
        enter.start()
        if (look.standard && animationsOn()) rings.start()
    }

    fun stop() {
        enter.cancel()
        rings.cancel()
        elapsed = ENTER_MS
    }

    private fun animationsOn() =
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f

    private fun font(name: String): Typeface = try {
        Typeface.createFromAsset(context.assets, "fonts/$name")
    } catch (_: Exception) {
        Typeface.DEFAULT_BOLD
    }

    private fun textPaint(face: Typeface, ink: Int) = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
        typeface = face
        color = ink
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return
        val height = h / density
        val width = w / density
        val column = min(width, TurnAlertLayout.MAX_COLUMN)
        val unit = TurnAlertLayout.unit(height)

        val left = (width - column) / 2
        texture?.let { bmp ->
            // background-size: cover on the number's box.
            val boxHeight = 218f * unit
            val scale = max(column / bmp.width, boxHeight / bmp.height)
            digitPaint.shader = BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(
                    Matrix().apply {
                        setScale(scale, scale)
                        postTranslate(
                            left + (column - bmp.width * scale) / 2,
                            TurnAlertLayout.digitTop(look.standard) * unit + (boxHeight - bmp.height * scale) / 2,
                        )
                    },
                )
            }
        }
        pictures = TurnAlertLayout.pictureBoxes(sources.size, column, unit, rtl).map { box ->
            fitPicture(sources[box.index], TurnAlertLayout.Box(box.index, box.left + left, box.bottom, box.width, box.height), unit)
        }
    }

    /** `object-fit: contain; object-position: 50% 100%` with the design's drop shadow prepared once; framed photos are a rounded square card. */
    private fun fitPicture(source: TurnLookStore.LoadedPicture, box: TurnAlertLayout.Box, unit: Float): Picture {
        val bitmap = source.image
        val framed = source.framed
        val scale = if (framed) {
            box.height / min(bitmap.width, bitmap.height)
        } else {
            min(box.width / bitmap.width, box.height / bitmap.height)
        }
        val w = if (framed) box.height else bitmap.width * scale
        val h = if (framed) box.height else bitmap.height * scale
        val pad = 44f
        val shadow = Bitmap.createBitmap(
            (w + pad * 2).roundToInt().coerceAtLeast(1),
            (h + pad * 2).roundToInt().coerceAtLeast(1),
            Bitmap.Config.ALPHA_8,
        )
        val image: Bitmap
        if (framed) {
            // object-fit: cover in a square: the centre square of the photo, rounded like the web card.
            val side = min(bitmap.width, bitmap.height)
            val crop = Bitmap.createBitmap(
                bitmap,
                (bitmap.width - side) / 2,
                (bitmap.height - side) / 2,
                side,
                side,
            )
            val px = (w * density).roundToInt().coerceAtLeast(1)
            val rounded = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
                shader = BitmapShader(crop, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                    setLocalMatrix(Matrix().apply { setScale(px / side.toFloat(), px / side.toFloat()) })
                }
            }
            val radius = 22f * unit * density
            Canvas(rounded).drawRoundRect(0f, 0f, px.toFloat(), px.toFloat(), radius, radius, paint)
            image = rounded
        } else {
            val small = Bitmap.createScaledBitmap(
                bitmap,
                w.roundToInt().coerceAtLeast(1),
                h.roundToInt().coerceAtLeast(1),
                true,
            )
            image = Bitmap.createScaledBitmap(
                small,
                (w * density).roundToInt().coerceAtLeast(1),
                (h * density).roundToInt().coerceAtLeast(1),
                true,
            )
        }
        val offset = IntArray(2)
        // drop-shadow(... 14px) is a sigma of 14px; BlurMaskFilter uses sigma = 0.57735 * radius + 0.5.
        val blur = Paint().apply {
            maskFilter = BlurMaskFilter((14f - 0.5f) / 0.57735f, BlurMaskFilter.Blur.NORMAL)
        }
        val shadowSource = Bitmap.createScaledBitmap(
            image,
            w.roundToInt().coerceAtLeast(1),
            h.roundToInt().coerceAtLeast(1),
            true,
        )
        val alpha = shadowSource.extractAlpha(blur, offset)
        Canvas(shadow).drawBitmap(alpha, pad + offset[0], pad + offset[1], Paint())
        return Picture(
            image,
            shadow,
            pad,
            TurnAlertLayout.Box(box.index, box.left + (box.width - w) / 2, box.bottom, w, h),
            framed,
        )
    }

    override fun onDraw(canvas: Canvas) {
        if (width == 0 || height == 0) return
        canvas.save()
        canvas.scale(density, density)
        val w = width / density
        val h = height / density
        val unit = TurnAlertLayout.unit(h)

        // The dark ink first, then the product's colour opens from the middle like in the app.
        val reveal = progress(0f, 800f, REVEAL)
        if (reveal < 1f) {
            canvas.drawColor(ink)
            canvas.save()
            clip.reset()
            clip.addCircle(w / 2, h * 0.52f, reveal * hypot(w, h) / SQRT2, Path.Direction.CW)
            canvas.clipPath(clip)
            canvas.drawRect(0f, 0f, w, h, surfacePaint)
            canvas.restore()
        } else {
            canvas.drawRect(0f, 0f, w, h, surfacePaint)
        }

        if (look.standard) drawRings(canvas, w, unit)
        drawTitle(canvas, w, unit)
        drawDigits(canvas, w, unit)
        drawPictures(canvas)
        drawWords(canvas, w, h)
        canvas.restore()
    }

    /** Without a shop there are no pictures: calm rings spread from behind the number (`.wvs` in guest.css). */
    private fun drawRings(canvas: Canvas, w: Float, unit: Float) {
        val y = (TurnAlertLayout.digitTop(true) + 109f) * unit
        val shown = progress(500f, 700f, LINEAR)
        for (i in 0 until RINGS) {
            val t = (ringPhase + i / RINGS.toFloat()) % 1f
            val scale = if (t < 0.2f) 0.4f + 0.6f * t else 0.52f + 0.48f * (t - 0.2f) / 0.8f
            val fade = if (t < 0.2f) t / 0.2f else 1f - (t - 0.2f) / 0.8f
            ringPaint.alpha = (255 * RING_ALPHA * fade * shown).roundToInt().coerceIn(0, 255)
            ringPaint.strokeWidth = 2f * scale
            canvas.drawCircle(w / 2, y, (320f * unit - 1f) * scale, ringPaint)
        }
    }

    private fun drawTitle(canvas: Canvas, w: Float, unit: Float) {
        val column = min(w, TurnAlertLayout.MAX_COLUMN)
        titlePaint.textSize = TurnAlertLayout.titleSize(look.locale, w, unit)
        val natural = titlePaint.measureText(title)
        if (natural > column - 16f) titlePaint.textSize *= (column - 16f) / natural
        val line = titlePaint.textSize * 1.25f
        val top = TurnAlertLayout.titleTop(look.standard) * unit
        dropped(canvas, 350f, DROP_TITLE, w / 2, top + line / 2) { alpha ->
            titlePaint.alpha = alpha
            canvas.drawText(title, (w - titlePaint.measureText(title)) / 2, baseline(titlePaint, top, line), titlePaint)
        }
    }

    private fun drawDigits(canvas: Canvas, w: Float, unit: Float) {
        digitPaint.textSize = TurnAlertLayout.digitSize(code.length) * TurnAlertLayout.fitUnit(unit, min(w, TurnAlertLayout.MAX_COLUMN))
        val line = 218f * unit
        val top = TurnAlertLayout.digitTop(look.standard) * unit
        val glyphs = code.map { it.toString() }
        // Measured in pairs, so the digits keep the font's own kerning like on the web.
        val advances = glyphs.mapIndexed { i, glyph ->
            val next = glyphs.getOrNull(i + 1).orEmpty()
            digitPaint.measureText(glyph + next) - digitPaint.measureText(next) + DIGIT_SPACING
        }
        dropped(canvas, 500f, DROP, w / 2, top + line / 2) { alpha ->
            digitPaint.alpha = alpha
            val y = baseline(digitPaint, top, line)
            var x = (w - DIGIT_PAD_END - advances.sum()) / 2
            glyphs.forEachIndexed { i, glyph ->
                canvas.drawText(glyph, x, y, digitPaint)
                x += advances[i]
            }
        }
    }

    private fun drawPictures(canvas: Canvas) {
        val p = progress(750f, 700f, DROP_TITLE)
        val alpha = (p * 255).roundToInt().coerceIn(0, 255)
        for (pic in pictures) {
            val box = pic.box
            val top = box.bottom - box.height
            canvas.save()
            canvas.translate(0f, 120f * (1 - p))
            canvas.rotate(14f * (1 - p), box.left + box.width / 2, top + box.height / 2)
            shadowPaint.color = Color.argb((0x66 * alpha / 255f).roundToInt(), 0, 0, 0)
            canvas.drawBitmap(
                pic.shadow,
                null,
                RectF(box.left - pic.pad, top - pic.pad + 22f, box.left + box.width + pic.pad, box.bottom + pic.pad + 22f),
                shadowPaint,
            )
            shadowPaint.color = Color.argb((0x33 * alpha / 255f).roundToInt(), 0, 0, 0)
            canvas.drawBitmap(
                pic.shadow,
                null,
                RectF(box.left - pic.pad, top - pic.pad, box.left + box.width + pic.pad, box.bottom + pic.pad),
                shadowPaint,
            )
            bitmapPaint.alpha = alpha
            canvas.drawBitmap(pic.image, null, RectF(box.left, top, box.left + box.width, box.bottom), bitmapPaint)
            canvas.restore()
        }
    }

    private fun drawWords(canvas: Canvas, w: Float, h: Float) {
        val room = min(w, TurnAlertLayout.MAX_COLUMN) - TurnAlertLayout.TEXT_SIDE * 2
        var y = TurnAlertLayout.textTop(look.standard, caller.isNotBlank(), h)
        if (caller.isNotBlank()) {
            callerPaint.textSize = 30f
            drawLine(canvas, caller, callerPaint, w, room, y, TurnAlertLayout.CALLER_HEIGHT)
            y += TurnAlertLayout.CALLER_HEIGHT
        }
        subtitlePaint.textSize = 15f
        drawLine(canvas, look.subtitle, subtitlePaint, w, room, y, TurnAlertLayout.SUBTITLE_HEIGHT)
        y += TurnAlertLayout.SUBTITLE_HEIGHT + TurnAlertLayout.CODE_LINE_TOP

        codePaint.textSize = 24f
        val label = subtitlePaint.measureText(showCode)
        val space = subtitlePaint.measureText(" ")
        val number = codePaint.measureText(code)
        val start = (w - label - space - number) / 2
        val base = baseline(codePaint, y, TurnAlertLayout.CODE_LINE_HEIGHT)
        canvas.drawText(showCode, if (rtl) start + number + space else start, base, subtitlePaint)
        canvas.drawText(code, if (rtl) start else start + label + space, base, codePaint)
    }

    private fun drawLine(canvas: Canvas, text: String, paint: TextPaint, w: Float, room: Float, top: Float, line: Float) {
        if (text.isBlank()) return
        val shown = TextUtils.ellipsize(text, paint, room, TextUtils.TruncateAt.END).toString()
        canvas.drawText(shown, (w - paint.measureText(shown)) / 2, baseline(paint, top, line), paint)
    }

    /** Baseline of one CSS line box: the font's own height centred in the line. */
    private fun baseline(paint: Paint, top: Float, line: Float): Float {
        val m = paint.fontMetrics
        return top + (line - (m.descent - m.ascent)) / 2 - m.ascent
    }

    private inline fun dropped(
        canvas: Canvas,
        delay: Float,
        ease: TimeInterpolator,
        cx: Float,
        cy: Float,
        draw: (alpha: Int) -> Unit,
    ) {
        val p = progress(delay, 700f, ease)
        if (elapsed < delay) return
        canvas.save()
        canvas.translate(0f, -90f * (1 - p))
        val scale = 0.8f + 0.2f * p
        canvas.scale(scale, scale, cx, cy)
        draw((p * 255).roundToInt().coerceIn(0, 255))
        canvas.restore()
    }

    private fun progress(delay: Float, length: Float, ease: TimeInterpolator): Float =
        if (elapsed >= delay + length) 1f else ease.getInterpolation(((elapsed - delay) / length).coerceIn(0f, 1f))

    companion object {
        const val ENTER_MS = 1450f
        private const val DIGIT_SPACING = -4f
        private const val DIGIT_PAD_END = 5f
        private const val SQRT2 = 1.41421356f
        private const val RINGS = 3
        private const val RING_ALPHA = 0.26f
        private val LINEAR = LinearInterpolator()
        private val REVEAL = PathInterpolator(0.5f, 0f, 0.1f, 1f)
        private val DROP_TITLE = PathInterpolator(0.2f, 1.5f, 0.4f, 1f)
        private val DROP = PathInterpolator(0.2f, 1.4f, 0.4f, 1f)
    }
}
