package com.qalart.plugins.alerts

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.PathParser
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.qalart.MainActivity
import com.qalart.R
import java.util.concurrent.Executors

/**
 * Dedicated native lock-screen full-screen turn alarm Activity (opt-in via Android 14+
 * `USE_FULL_SCREEN_INTENT` when the Guest enables Loud Turn Alarm + grants access).
 *
 * Renders Qalart's exact festive Forest Garden bell design (`turn-bunting`, swinging
 * ribboned golden bell, soft layered hills, dashed `Show code` pill, and crisp white
 * `I'm on my way` action) purely with native Android Canvas so it wakes instantaneously
 * over the lock screen with zero WebView overhead.
 */
class TurnAlertActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private val autoStopRunnable = Runnable { stopAlarmFeedback() }
    private var ringtone: Ringtone? = null
    private var vibrator: Vibrator? = null
    private var bellAnimator: ValueAnimator? = null
    private var ticketId: String = ""
    private var notificationTag: String = ""
    private var isHandled = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableLockScreenWake()
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    handleDismiss()
                }
            },
        )

        readExtras(intent)
        setContentView(buildContentView())
        startAlarmFeedback()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        isHandled = false
        readExtras(intent)
        bellAnimator?.cancel()
        setContentView(buildContentView())
        stopAlarmFeedback()
        startAlarmFeedback()
    }

    override fun onDestroy() {
        bellAnimator?.cancel()
        bellAnimator = null
        stopAlarmFeedback()
        super.onDestroy()
    }

    private fun readExtras(src: Intent?) {
        ticketId = src?.getStringExtra(EXTRA_TICKET_ID).orEmpty()
        notificationTag = src?.getStringExtra(EXTRA_NOTIFICATION_TAG).orEmpty()
    }

    private fun enableLockScreenWake() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics,
        ).toInt()

    private fun dpF(value: Float): Float =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            resources.displayMetrics,
        )

    private fun buildContentView(): View {
        val ticketCode = intent?.getStringExtra(EXTRA_TICKET_CODE).orEmpty().ifBlank { "—" }
        val callerIdentity = intent?.getStringExtra(EXTRA_CALLER_IDENTITY)?.takeIf { it.isNotBlank() }

        val frame = FrameLayout(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(
                    Color.parseColor("#2A7A4E"),
                    Color.parseColor("#1D5B39"),
                    Color.parseColor("#144229"),
                ),
            )
        }

        // Bottom layered soft garden hills (exact match to TurnAlertOverlay.tsx)
        val hills = HillsView(this)
        frame.addView(
            hills,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(210),
                Gravity.BOTTOM,
            ),
        )

        // Festive bunting across the top
        val bunting = BuntingView(this)
        val buntingLp = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            dp(72),
            Gravity.TOP,
        )
        frame.addView(bunting, buntingLp)

        // Foreground vertical column
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(24), dp(24), dp(28))
        }

        ViewCompat.setOnApplyWindowInsetsListener(frame) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            buntingLp.topMargin = bars.top + dp(6)
            bunting.layoutParams = buntingLp
            content.setPadding(
                dp(24) + bars.left,
                dp(24) + bars.top,
                dp(24) + bars.right,
                dp(24) + bars.bottom,
            )
            insets
        }

        // Top flex spacer
        content.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))

        // Swinging golden ribboned bell artwork
        val bellView = BellArtView(this)
        content.addView(
            bellView,
            LinearLayout.LayoutParams(dp(230), dp(182)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
            },
        )
        bellAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 1400L
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.RESTART
            interpolator = android.view.animation.LinearInterpolator()
            addUpdateListener { anim ->
                bellView.animPhase = anim.animatedValue as Float
                bellView.invalidate()
            }
            start()
        }

        // "It's your turn!"
        val titleText = TextView(this).apply {
            text = getString(R.string.qalart_turn_title)
            setTextColor(Color.WHITE)
            textSize = 24f
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                topMargin = dp(10)
            }
        }
        content.addView(titleText)

        // Giant ticket code (#004)
        val codeText = TextView(this).apply {
            text = ticketCode
            setTextColor(Color.WHITE)
            textSize = 68f
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            letterSpacing = -0.02f
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                topMargin = dp(2)
            }
        }
        content.addView(codeText)

        // Caller identity / counter subtitle
        if (callerIdentity != null) {
            val subtitle = TextView(this).apply {
                text = callerIdentity
                setTextColor(Color.parseColor("#D6F2DF"))
                textSize = 15f
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                ).apply {
                    topMargin = dp(8)
                }
            }
            content.addView(subtitle)
        }

        // Bottom flex spacer
        content.addView(View(this), LinearLayout.LayoutParams(1, 0, 1.1f))

        // Dashed "Show code #004" pill
        val showCodePill = TextView(this).apply {
            text = getString(R.string.qalart_turn_show_code, ticketCode)
            setTextColor(Color.parseColor("#FBF4E2"))
            textSize = 13.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                cornerRadius = dpF(16f)
                setColor(Color.parseColor("#183E28"))
                setStroke(
                    dp(1),
                    Color.parseColor("#88FBF4E2"),
                    dpF(5f),
                    dpF(4f),
                )
            }
            setPadding(dp(20), dp(11), dp(20), dp(11))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                bottomMargin = dp(14)
            }
        }
        content.addView(showCodePill)

        // Crisp white pill primary action: "I'm on my way"
        val primaryBtn = Button(this).apply {
            text = getString(R.string.qalart_action_en_route)
            isAllCaps = false
            setTextColor(Color.parseColor("#1A5132"))
            textSize = 17f
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            stateListAnimator = null
            background = GradientDrawable().apply {
                cornerRadius = dpF(18f)
                setColor(Color.WHITE)
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(58),
            )
            setOnClickListener { handleOnMyWay() }
        }
        content.addView(primaryBtn)

        frame.addView(
            content,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )

        return frame
    }

    private fun startAlarmFeedback() {
        val alarmUri = AlertChannels.buildSelectedSoundUri(this)
        try {
            val rt = RingtoneManager.getRingtone(this, alarmUri)
            if (rt != null) {
                rt.audioAttributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    rt.isLooping = true
                }
                rt.play()
                ringtone = rt
            }
        } catch (_: Exception) {
            // Never crash if audio subsystem rejects playback.
        }

        try {
            val vib = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vib?.hasVibrator() == true) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vib.vibrate(
                        VibrationEffect.createWaveform(AlertChannels.TURN_VIBRATION_PATTERN, 0),
                    )
                } else {
                    @Suppress("DEPRECATION")
                    vib.vibrate(AlertChannels.TURN_VIBRATION_PATTERN, 0)
                }
                vibrator = vib
            }
        } catch (_: Exception) {
            // Ignore vibration failures.
        }

        handler.removeCallbacks(autoStopRunnable)
        handler.postDelayed(autoStopRunnable, MAX_RING_DURATION_MS)
    }

    private fun stopAlarmFeedback() {
        handler.removeCallbacks(autoStopRunnable)
        try {
            ringtone?.stop()
        } catch (_: Exception) {
            // Ignore.
        }
        ringtone = null
        try {
            vibrator?.cancel()
        } catch (_: Exception) {
            // Ignore.
        }
        vibrator = null
    }

    private fun cancelNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (notificationTag.isNotBlank()) {
            nm.cancel(notificationTag, TicketLiveTrackingService.TURN_NOTIFICATION_ID)
        } else if (ticketId.isNotBlank()) {
            TicketLiveTrackingService.cancelTurnAlertsForTicket(this, ticketId)
        }
    }

    private fun handleOnMyWay() {
        if (isHandled) return
        isHandled = true
        bellAnimator?.cancel()
        stopAlarmFeedback()
        cancelNotification()

        val id = ticketId
        val appContext = applicationContext
        if (AlertHostConfig.isValidTicketId(id)) {
            executor.execute {
                val ok = AlertActionReceiver.sendEnRouteRequest(appContext, id)
                QalartAlertsPlugin.emitEnRouteFromNotification(id, ok)
            }
        }

        val openMain = {
            startActivity(
                Intent(this, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                },
            )
            finish()
        }
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km?.isKeyguardLocked == true) {
            km.requestDismissKeyguard(
                this,
                object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissSucceeded() {
                        openMain()
                    }

                    override fun onDismissCancelled() {
                        finish()
                    }

                    override fun onDismissError() {
                        openMain()
                    }
                },
            )
        } else {
            openMain()
        }
    }

    private fun handleDismiss() {
        if (isHandled) return
        isHandled = true
        bellAnimator?.cancel()
        stopAlarmFeedback()
        cancelNotification()
        finish()
    }

    /** Exact festive bunting vector matching TurnAlertOverlay.tsx (`viewBox 0 0 390 58`). */
    private class BuntingView(context: Context) : View(context) {
        private val colors = intArrayOf(
            Color.parseColor("#FCE9A6"),
            Color.parseColor("#E88A63"),
            Color.parseColor("#A9DCC0"),
            Color.parseColor("#FBF4E2"),
        )
        private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
        private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#12301F")
            strokeJoin = Paint.Join.ROUND
            strokeWidth = 1.8f
        }
        private val cordPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#FBF4E2")
            strokeWidth = 1.8f
        }
        private val cordPath = Path()
        private val triPath = Path()

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (width <= 0 || height <= 0) return
            val sx = width / 390f
            val sy = height / 58f
            strokePaint.strokeWidth = 1.8f * sx
            cordPaint.strokeWidth = 1.8f * sx
            canvas.save()
            for (i in 0 until 11) {
                val frac = (i + 0.5f) / 11f
                val x = 390f * frac
                val y = 6f + 56f * frac * (1f - frac)
                triPath.reset()
                triPath.moveTo((x - 12f) * sx, y * sy)
                triPath.lineTo((x + 12f) * sx, y * sy)
                triPath.lineTo(x * sx, (y + 24f) * sy)
                triPath.close()
                fillPaint.color = colors[i % colors.size]
                canvas.drawPath(triPath, fillPaint)
                canvas.drawPath(triPath, strokePaint)
            }
            cordPath.reset()
            cordPath.moveTo(0f, 6f * sy)
            cordPath.quadTo(195f * sx, 34f * sy, 390f * sx, 6f * sy)
            canvas.drawPath(cordPath, cordPaint)
            canvas.restore()
        }
    }

    /** Soft layered garden hills matching TurnAlertOverlay.tsx (`viewBox 0 0 390 210`). */
    private class HillsView(context: Context) : View(context) {
        private val hill1 = PathParser.createPathFromPathData("M0 62C70 20 150 92 240 58S340 24 390 50V210H0Z")
        private val hill2 = PathParser.createPathFromPathData("M0 118C80 86 140 140 232 116S334 90 390 112V210H0Z")
        private val paint1 = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#2E4AA873")
            style = Paint.Style.FILL
        }
        private val paint2 = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#334AA873")
            style = Paint.Style.FILL
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (width <= 0 || height <= 0) return
            canvas.save()
            canvas.scale(width / 390f, height / 210f)
            hill1?.let { canvas.drawPath(it, paint1) }
            hill2?.let { canvas.drawPath(it, paint2) }
            canvas.restore()
        }
    }

    /** Continuous pendulum golden bell with out-of-phase clapper and falling stars (no leaves). */
    private class BellArtView(context: Context) : View(context) {
        var animPhase: Float = 0f

        private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
        private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#12301F")
            strokeWidth = 2.2f
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        private val shinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.WHITE
            strokeWidth = 5f
            strokeCap = Paint.Cap.ROUND
        }
        private val dingPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#FDECA8")
            strokeWidth = 4f
            strokeCap = Paint.Cap.ROUND
        }
        private val rodPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#12301F")
            strokeWidth = 4.2f
            strokeCap = Paint.Cap.ROUND
        }

        private val bellBody = PathParser.createPathFromPathData("M120 48C90 48 78 74 78 102c0 28-8 38-20 46h124c-12-8-20-18-20-46 0-28-12-54-42-54z")
        private val bellShade = PathParser.createPathFromPathData("M140 54c15 9 22 28 22 48 0 28 8 38 20 46h-30c-5-10-8-24-8-46 0-20-1-36-4-48z")
        private val bellShine = PathParser.createPathFromPathData("M91 112V98c0-16 6-28 17-34")
        private val ribbonTails = PathParser.createPathFromPathData("M115 45l-13 24 9-2 4 8 9-27zM125 45l13 24-9-2-4 8-9-27z")
        private val ribbonBow = PathParser.createPathFromPathData("M118 44C104 24 84 28 88 41s22 9 30 3zM122 44c14-20 34-16 30-3s-22 9-30 3z")
        private val dingLeft = PathParser.createPathFromPathData("M62 80q-12 11-14 28M50 62q-23 18-27 47")
        private val dingRight = PathParser.createPathFromPathData("M178 80q12 11 14 28M190 62q23 18 27 47")
        private val rimRect = RectF(50f, 144f, 190f, 158f)
        private val knotRect = RectF(112f, 37f, 128f, 51f)

        private data class StarSpec(
            val x0: Float,
            val y0: Float,
            val vx: Float,
            val vy: Float,
            val r: Float,
            val color: Int,
            val phaseOffset: Float,
            val rotDeg: Float,
        )

        private val stars = listOf(
            StarSpec(120f, 58f, -58f, 52f, 8.5f, Color.parseColor("#FDECA8"), 0.0f, -180f),
            StarSpec(120f, 54f, 64f, 48f, 7.5f, Color.WHITE, 0.22f, 210f),
            StarSpec(96f, 136f, -68f, 36f, 7.8f, Color.parseColor("#FDECA8"), 0.42f, -150f),
            StarSpec(144f, 136f, 72f, 38f, 6.8f, Color.WHITE, 0.62f, 160f),
            StarSpec(120f, 50f, -30f, 58f, 6.0f, Color.parseColor("#FDECA8"), 0.78f, -210f),
            StarSpec(120f, 52f, 38f, 55f, 5.5f, Color.parseColor("#A9DCC0"), 0.12f, 195f),
        )

        private fun drawStar(canvas: Canvas, x: Float, y: Float, r: Float, colorInt: Int, alpha: Float, rotDeg: Float) {
            if (alpha <= 0.02f) return
            val d = "M0 ${-r}q${r * 0.2f} ${r * 0.8f} $r ${r}q${-r * 0.8f} ${r * 0.2f} ${-r} ${r}q${-r * 0.2f} ${-r * 0.8f} ${-r} ${-r}q${r * 0.8f} ${-r * 0.2f} $r ${-r}z"
            val p = PathParser.createPathFromPathData(d) ?: return
            canvas.save()
            canvas.translate(x, y)
            canvas.rotate(rotDeg)
            fill.color = colorInt
            fill.alpha = (alpha * 255f).toInt().coerceIn(0, 255)
            canvas.drawPath(p, fill)
            fill.alpha = 255
            canvas.restore()
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (width <= 0 || height <= 0) return
            val s = minOf(width / 240f, height / 198f)
            val dx = (width - 240f * s) / 2f
            val dy = (height - 198f * s) / 2f
            val angleRad = (animPhase * 2.0 * Math.PI)
            val bellDeg = (kotlin.math.sin(angleRad) * 14.0).toFloat()
            val clapperDeg = (kotlin.math.sin(angleRad - 0.95) * -22.0).toFloat()
            val clapperShiftX = (kotlin.math.sin(angleRad - 0.95) * -10.0).toFloat()

            canvas.save()
            canvas.translate(dx, dy)
            canvas.scale(s, s)

            // Soft glow halos
            fill.color = Color.parseColor("#1FFDECA8")
            canvas.drawOval(RectF(18f, 22f, 222f, 186f), fill)
            canvas.drawOval(RectF(46f, 44f, 194f, 168f), fill)

            // Bursting & falling stars behind the bell rim
            val gravity = 155f
            for (st in stars) {
                val t = (animPhase + st.phaseOffset) % 1f
                val sx = st.x0 + st.vx * t
                val sy = st.y0 - st.vy * t + gravity * t * t
                val alpha = when {
                    t < 0.14f -> t / 0.14f
                    t > 0.72f -> (1f - t) / 0.28f
                    else -> 1f
                }
                val scale = 0.7f + 0.45f * kotlin.math.sin(t * Math.PI).toFloat()
                drawStar(canvas, sx, sy, st.r * scale, st.color, alpha, st.rotDeg * t)
            }

            // Bell pendulum pivot at top crown (120, 44)
            canvas.save()
            canvas.rotate(bellDeg, 120f, 44f)

            // Independent out-of-phase clapper ball hitting left & right
            canvas.save()
            canvas.rotate(clapperDeg, 120f, 94f)
            canvas.translate(clapperShiftX, 0f)
            canvas.drawLine(120f, 96f, 120f, 156f, rodPaint)
            fill.color = Color.parseColor("#E0A93A")
            canvas.drawCircle(120f, 161f, 12.5f, fill)
            canvas.drawCircle(120f, 161f, 12.5f, stroke)
            fill.color = Color.parseColor("#B3FFF3C8")
            canvas.drawCircle(116f, 157f, 3.2f, fill)
            canvas.restore()

            // Bell body + shading
            bellBody?.let {
                fill.color = Color.parseColor("#F4C65C")
                canvas.drawPath(it, fill)
            }
            bellShade?.let {
                fill.color = Color.parseColor("#E0A93A")
                canvas.drawPath(it, fill)
            }
            bellBody?.let { canvas.drawPath(it, stroke) }
            bellShine?.let { canvas.drawPath(it, shinePaint) }

            // Cream rim
            fill.color = Color.parseColor("#FBF4E2")
            canvas.drawRoundRect(rimRect, 7f, 7f, fill)
            canvas.drawRoundRect(rimRect, 7f, 7f, stroke)

            // Coral ribbon
            ribbonTails?.let {
                fill.color = Color.parseColor("#C9603C")
                canvas.drawPath(it, fill)
                canvas.drawPath(it, stroke)
            }
            ribbonBow?.let {
                fill.color = Color.parseColor("#E88A63")
                canvas.drawPath(it, fill)
                canvas.drawPath(it, stroke)
            }
            fill.color = Color.parseColor("#E88A63")
            canvas.drawRoundRect(knotRect, 6f, 6f, fill)
            canvas.drawRoundRect(knotRect, 6f, 6f, stroke)
            canvas.restore()

            // Alternating left / right sound arcs timed to clapper strikes
            val leftPulse = kotlin.math.max(0.0, kotlin.math.sin(angleRad - 0.95)).toFloat()
            val rightPulse = kotlin.math.max(0.0, -kotlin.math.sin(angleRad - 0.95)).toFloat()
            dingLeft?.let {
                canvas.save()
                val sc = 0.92f + 0.14f * leftPulse
                canvas.scale(sc, sc, 62f, 94f)
                dingPaint.alpha = ((0.22f + 0.78f * leftPulse) * 255f).toInt().coerceIn(0, 255)
                canvas.drawPath(it, dingPaint)
                canvas.restore()
            }
            dingRight?.let {
                canvas.save()
                val sc = 0.92f + 0.14f * rightPulse
                canvas.scale(sc, sc, 178f, 94f)
                dingPaint.alpha = ((0.22f + 0.78f * rightPulse) * 255f).toInt().coerceIn(0, 255)
                canvas.drawPath(it, dingPaint)
                canvas.restore()
            }
            dingPaint.alpha = 255

            canvas.restore()
        }
    }

    companion object {
        const val EXTRA_TICKET_ID = "extra_ticket_id"
        const val EXTRA_TICKET_CODE = "extra_ticket_code"
        const val EXTRA_CALLER_IDENTITY = "extra_caller_identity"
        const val EXTRA_NOTIFICATION_TAG = "extra_notification_tag"
        private const val MAX_RING_DURATION_MS = 60_000L
        private val executor = Executors.newSingleThreadExecutor()
    }
}
