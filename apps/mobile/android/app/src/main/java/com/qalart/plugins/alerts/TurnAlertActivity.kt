package com.qalart.plugins.alerts

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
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
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.qalart.MainActivity
import com.qalart.R
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Dedicated native lock-screen full-screen turn alarm Activity (opt-in via Android 14+
 * `USE_FULL_SCREEN_INTENT` when the Guest enables Loud Turn Alarm + grants access).
 *
 * Shows the approved turn screen (same measures as `TurnAlertView.tsx`) with native drawing, so it
 * wakes at once over the lock screen without starting the web view. Colours, pictures and words
 * come from [TurnLookStore].
 */
class TurnAlertActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private val autoStopRunnable = Runnable { stopAlarmFeedback() }
    private var ringtone: Ringtone? = null
    private var vibrator: Vibrator? = null
    private var art: TurnAlertArtView? = null
    private var ticketId: String = ""
    private var notificationTag: String = ""
    private var isHandled = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableLockScreenWake()
        WindowCompat.setDecorFitsSystemWindows(window, false)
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
        setContentView(buildContentView())
        stopAlarmFeedback()
        startAlarmFeedback()
    }

    override fun onDestroy() {
        art?.stop()
        art = null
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

    private fun buildContentView(): View {
        val density = resources.displayMetrics.density
        val look = TurnLookStore.load(this, ticketId) ?: TurnLook(locale = Locale.getDefault().language)
        val surface = Color.parseColor(look.color)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = TurnAlertLayout.isLight(surface)
            isAppearanceLightNavigationBars = TurnAlertLayout.isLight(surface)
        }
        val code = TurnLook.displayCode(intent?.getStringExtra(EXTRA_TICKET_CODE))
        val caller = intent?.getStringExtra(EXTRA_CALLER_IDENTITY).orEmpty().trim()
        val rtl = TextUtils.getLayoutDirectionFromLocale(Locale(look.locale)) == View.LAYOUT_DIRECTION_RTL

        art?.stop()
        val screen = TurnAlertArtView(
            context = this,
            look = look,
            title = look.title.ifBlank { getString(R.string.qalart_turn_title) },
            code = code,
            caller = caller,
            showCode = look.showCode.ifBlank { getString(R.string.qalart_turn_show_code, "").trim() },
            rtl = rtl,
        )
        art = screen

        val button = Button(this).apply {
            text = look.onMyWay.ifBlank { getString(R.string.qalart_action_en_route) }
            isAllCaps = false
            includeFontPadding = false
            maxLines = 1
            setPadding(0, 0, 0, 0)
            setTextColor(surface)
            setTextSize(TypedValue.COMPLEX_UNIT_PX, 21f * density)
            typeface = try {
                Typeface.createFromAsset(assets, "fonts/Cairo-Black.ttf")
            } catch (_: Exception) {
                Typeface.DEFAULT_BOLD
            }
            stateListAnimator = null
            background = GradientDrawable().apply {
                cornerRadius = 32f * density
                setColor(Color.parseColor(look.ink))
            }
            setOnTouchListener { view, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> view.animate().scaleX(0.97f).scaleY(0.97f).setDuration(120).start()
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL ->
                        view.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
                }
                false
            }
            setOnClickListener { handleOnMyWay() }
        }

        val frame = FrameLayout(this)
        frame.addView(screen, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        frame.addView(button, FrameLayout.LayoutParams(0, 0))
        frame.addOnLayoutChangeListener { _, left, top, right, bottom, _, _, _, _ ->
            val width = (right - left) / density
            val height = (bottom - top) / density
            val lp = button.layoutParams as FrameLayout.LayoutParams
            val wanted = ((min(width, TurnAlertLayout.MAX_COLUMN) - TurnAlertLayout.TEXT_SIDE * 2) * density).roundToInt()
            val y = (TurnAlertLayout.buttonTop(look.standard, caller.isNotBlank(), height) * density).roundToInt()
            if (lp.width != wanted || lp.topMargin != y) {
                lp.width = wanted
                lp.height = (TurnAlertLayout.BUTTON_HEIGHT * density).roundToInt()
                lp.topMargin = y
                lp.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                button.post { button.layoutParams = lp }
            }
        }
        screen.play()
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
        stopAlarmFeedback()
        cancelNotification()
        finish()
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
