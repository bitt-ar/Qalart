package com.qalart.plugins

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Embedded cozy Forest Garden QR scanner overlay powered by CameraX + ML Kit (QR_CODE only).
 * Strictly parses scanned strings via [JoinPayloadParser.parseJoinPayload] and NEVER launches
 * ACTION_VIEW or opens URLs in a WebView.
 */
class QrScannerActivity : AppCompatActivity() {

    private lateinit var previewView: PreviewView
    private lateinit var torchButton: TextView
    private lateinit var invalidToastView: TextView
    private lateinit var cameraExecutor: ExecutorService
    private lateinit var barcodeScanner: BarcodeScanner

    private val mainHandler = Handler(Looper.getMainLooper())
    private val hasCompleted = AtomicBoolean(false)
    private var camera: Camera? = null
    private var torchEnabled = false
    private var lastInvalidFeedbackMs = 0L

    private val hideToastRunnable = Runnable {
        if (!isFinishing && !isDestroyed) {
            invalidToastView.animate().alpha(0f).setDuration(180).withEndAction {
                invalidToastView.visibility = View.GONE
            }.start()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        window.statusBarColor = Color.parseColor("#141C16")
        window.navigationBarColor = Color.parseColor("#141C16")

        cameraExecutor = Executors.newSingleThreadExecutor()
        val scannerOptions = BarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .build()
        barcodeScanner = BarcodeScanning.getClient(scannerOptions)

        val promptText = intent?.getStringExtra(EXTRA_PROMPT_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: "Align Qalart queue QR inside the frame"
        val invalidQrText = intent?.getStringExtra(EXTRA_INVALID_QR_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: "Not a Qalart queue QR"
        val manualFallbackText = intent?.getStringExtra(EXTRA_MANUAL_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: "Enter code instead"
        val torchLabel = intent?.getStringExtra(EXTRA_TORCH_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: "Flash"
        val closeLabel = intent?.getStringExtra(EXTRA_CLOSE_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: "Close"

        setContentView(
            buildOverlayLayout(
                promptText = promptText,
                invalidQrText = invalidQrText,
                manualFallbackText = manualFallbackText,
                torchLabel = torchLabel,
                closeLabel = closeLabel,
            ),
        )

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            startCamera(invalidQrText)
        } else {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.CAMERA),
                REQUEST_CAMERA_PERMISSION,
            )
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_CAMERA_PERMISSION) return

        val granted = grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (granted) {
            val invalidQrText = intent?.getStringExtra(EXTRA_INVALID_QR_TEXT)
                ?.takeIf { it.isNotBlank() }
                ?: "Not a Qalart queue QR"
            startCamera(invalidQrText)
        } else {
            // Back to the code entry, which says why the camera did not open.
            if (hasCompleted.compareAndSet(false, true)) {
                setResult(RESULT_CAMERA_DENIED)
                finish()
            }
        }
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(hideToastRunnable)
        try {
            camera?.cameraControl?.enableTorch(false)
        } catch (_: Throwable) {
            // Ignore camera teardown races.
        }
        try {
            barcodeScanner.close()
        } catch (_: Throwable) {
            // Ignore scanner close errors.
        }
        if (::cameraExecutor.isInitialized) {
            cameraExecutor.shutdown()
        }
        super.onDestroy()
    }

    private fun buildOverlayLayout(
        promptText: String,
        invalidQrText: String,
        manualFallbackText: String,
        torchLabel: String,
        closeLabel: String,
    ): View {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#141C16"))
        }

        previewView = PreviewView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
        root.addView(previewView)

        val viewfinderOverlay = ViewfinderOverlayView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }
        root.addView(viewfinderOverlay)

        // Top controls bar (Close + Flashlight toggle)
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP,
            )
        }

        val closeBtn = createPillButton(
            text = closeLabel,
            bgColor = Color.parseColor("#CC1B241E"),
            textColor = Color.parseColor("#FAF7F0"),
        ).apply {
            setOnClickListener {
                if (hasCompleted.compareAndSet(false, true)) {
                    setResult(Activity.RESULT_CANCELED)
                    finish()
                }
            }
        }

        val spacer = View(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, 1, 1f)
        }

        torchButton = createPillButton(
            text = torchLabel,
            bgColor = Color.parseColor("#CC1B241E"),
            textColor = Color.parseColor("#CFEAD9"),
        ).apply {
            visibility = View.GONE
            setOnClickListener { toggleTorch() }
        }

        topBar.addView(closeBtn)
        topBar.addView(spacer)
        topBar.addView(torchButton)
        root.addView(topBar)

        // Bottom cozy guidance, invalid-QR toast pill, and manual fallback button
        val bottomArea = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(12), dp(20), dp(28))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM,
            )
        }

        invalidToastView = TextView(this).apply {
            text = invalidQrText
            setTextColor(Color.parseColor("#FDE6E3"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(10), dp(16), dp(10))
            background = roundedBg(Color.parseColor("#E6A83226"), dp(999).toFloat())
            visibility = View.GONE
            alpha = 0f
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ).apply {
                bottomMargin = dp(12)
            }
        }
        bottomArea.addView(invalidToastView)

        val promptView = TextView(this).apply {
            text = promptText
            setTextColor(Color.parseColor("#FAF7F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(8), dp(16), dp(8))
            background = roundedBg(Color.parseColor("#991B241E"), dp(999).toFloat())
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            ).apply {
                bottomMargin = dp(14)
            }
        }
        bottomArea.addView(promptView)

        val manualBtn = createPillButton(
            text = manualFallbackText,
            bgColor = Color.parseColor("#FAF7F0"),
            textColor = Color.parseColor("#1B241E"),
        ).apply {
            minimumHeight = dp(48)
            setPadding(dp(24), dp(12), dp(24), dp(12))
            setOnClickListener { finishWithManualFallback() }
        }
        bottomArea.addView(manualBtn)

        root.addView(bottomArea)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            topBar.setPadding(dp(16), bars.top + dp(12), dp(16), dp(12))
            bottomArea.setPadding(dp(20), dp(12), dp(20), bars.bottom + dp(24))
            insets
        }

        return root
    }

    private fun startCamera(invalidQrText: String) {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener(
            {
                try {
                    val cameraProvider = providerFuture.get()
                    val preview = Preview.Builder().build().also {
                        it.surfaceProvider = previewView.surfaceProvider
                    }

                    val analysis = ImageAnalysis.Builder()
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build()
                        .also { imageAnalysis ->
                            imageAnalysis.setAnalyzer(cameraExecutor) { proxy ->
                                analyzeFrame(proxy, invalidQrText)
                            }
                        }

                    cameraProvider.unbindAll()
                    val boundCamera = cameraProvider.bindToLifecycle(
                        this,
                        CameraSelector.DEFAULT_BACK_CAMERA,
                        preview,
                        analysis,
                    )
                    camera = boundCamera

                    if (boundCamera.cameraInfo.hasFlashUnit()) {
                        torchButton.visibility = View.VISIBLE
                    }
                } catch (_: Throwable) {
                    finishWithManualFallback()
                }
            },
            ContextCompat.getMainExecutor(this),
        )
    }

    @androidx.annotation.OptIn(ExperimentalGetImage::class)
    private fun analyzeFrame(imageProxy: ImageProxy, invalidQrText: String) {
        if (hasCompleted.get()) {
            imageProxy.close()
            return
        }

        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }

        val inputImage = InputImage.fromMediaImage(
            mediaImage,
            imageProxy.imageInfo.rotationDegrees,
        )

        barcodeScanner.process(inputImage)
            .addOnSuccessListener { barcodes ->
                if (hasCompleted.get() || barcodes.isEmpty()) return@addOnSuccessListener

                var sawNonQalartQr = false
                for (barcode in barcodes) {
                    val raw = barcode.rawValue ?: continue
                    val parsed = JoinPayloadParser.parseJoinPayload(raw)
                    if (parsed != null) {
                        if (hasCompleted.compareAndSet(false, true)) {
                            val resultIntent = Intent().apply {
                                putExtra(EXTRA_CODE, parsed.code)
                                putExtra(EXTRA_RAW_PAYLOAD, parsed.rawPayload)
                                if (parsed.inviteToken != null) {
                                    putExtra(EXTRA_INVITE_TOKEN, parsed.inviteToken)
                                }
                            }
                            setResult(Activity.RESULT_OK, resultIntent)
                            finish()
                        }
                        return@addOnSuccessListener
                    } else {
                        sawNonQalartQr = true
                    }
                }

                if (sawNonQalartQr) {
                    showInvalidQrToast(invalidQrText)
                }
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun showInvalidQrToast(message: String) {
        val now = System.currentTimeMillis()
        if (now - lastInvalidFeedbackMs < INVALID_FEEDBACK_THROTTLE_MS) return
        lastInvalidFeedbackMs = now

        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
            invalidToastView.text = message
            invalidToastView.visibility = View.VISIBLE
            invalidToastView.animate().alpha(1f).setDuration(140).start()
            mainHandler.removeCallbacks(hideToastRunnable)
            mainHandler.postDelayed(hideToastRunnable, INVALID_TOAST_DURATION_MS)
        }
    }

    private fun toggleTorch() {
        val activeCamera = camera ?: return
        if (!activeCamera.cameraInfo.hasFlashUnit()) return
        torchEnabled = !torchEnabled
        activeCamera.cameraControl.enableTorch(torchEnabled)
        torchButton.background = roundedBg(
            if (torchEnabled) Color.parseColor("#CFEAD9") else Color.parseColor("#CC1B241E"),
            dp(999).toFloat(),
        )
        torchButton.setTextColor(
            if (torchEnabled) Color.parseColor("#1A5233") else Color.parseColor("#CFEAD9"),
        )
    }

    private fun finishWithManualFallback() {
        if (hasCompleted.compareAndSet(false, true)) {
            setResult(RESULT_MANUAL_FALLBACK)
            finish()
        }
    }

    private fun createPillButton(text: String, bgColor: Int, textColor: Int): TextView =
        TextView(this).apply {
            this.text = text
            setTextColor(textColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(10), dp(18), dp(10))
            minimumHeight = dp(42)
            background = roundedBg(bgColor, dp(999).toFloat())
            isClickable = true
            isFocusable = true
        }

    private fun roundedBg(color: Int, radiusPx: Float): GradientDrawable =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = radiusPx
        }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics,
        ).toInt()

    /**
     * Custom Forest Garden viewfinder scrim with a rounded transparent cutout and
     * four crisp Mint (#CFEAD9) corner brackets.
     */
    private class ViewfinderOverlayView(context: Context) : View(context) {
        private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#9E141C16")
        }
        private val clearPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
        }
        private val cornerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#CFEAD9")
            style = Paint.Style.STROKE
            strokeWidth = 5f * resources.displayMetrics.density
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }
        private val frameRect = RectF()

        init {
            setLayerType(LAYER_TYPE_SOFTWARE, null)
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat()
            val h = height.toFloat()
            val size = (minOf(w, h) * 0.68f).coerceAtMost(300f * resources.displayMetrics.density)
            val left = (w - size) / 2f
            val top = (h - size) / 2f - 18f * resources.displayMetrics.density
            val right = left + size
            val bottom = top + size
            val cornerRadius = 24f * resources.displayMetrics.density
            val arm = 30f * resources.displayMetrics.density

            frameRect.set(left, top, right, bottom)
            canvas.drawRect(0f, 0f, w, h, scrimPaint)
            canvas.drawRoundRect(frameRect, cornerRadius, cornerRadius, clearPaint)

            // Top-left bracket
            canvas.drawLine(left, top + arm, left, top + cornerRadius, cornerPaint)
            canvas.drawArc(left, top, left + cornerRadius * 2f, top + cornerRadius * 2f, 180f, 90f, false, cornerPaint)
            canvas.drawLine(left + cornerRadius, top, left + arm, top, cornerPaint)

            // Top-right bracket
            canvas.drawLine(right - arm, top, right - cornerRadius, top, cornerPaint)
            canvas.drawArc(right - cornerRadius * 2f, top, right, top + cornerRadius * 2f, 270f, 90f, false, cornerPaint)
            canvas.drawLine(right, top + cornerRadius, right, top + arm, cornerPaint)

            // Bottom-left bracket
            canvas.drawLine(left, bottom - arm, left, bottom - cornerRadius, cornerPaint)
            canvas.drawArc(left, bottom - cornerRadius * 2f, left + cornerRadius * 2f, bottom, 90f, 90f, false, cornerPaint)
            canvas.drawLine(left + cornerRadius, bottom, left + arm, bottom, cornerPaint)

            // Bottom-right bracket
            canvas.drawLine(right - arm, bottom, right - cornerRadius, bottom, cornerPaint)
            canvas.drawArc(right - cornerRadius * 2f, bottom - cornerRadius * 2f, right, bottom, 0f, 90f, false, cornerPaint)
            canvas.drawLine(right, bottom - cornerRadius, right, bottom - arm, cornerPaint)
        }
    }

    companion object {
        const val RESULT_MANUAL_FALLBACK = Activity.RESULT_FIRST_USER + 11
        const val RESULT_CAMERA_DENIED = Activity.RESULT_FIRST_USER + 12
        const val EXTRA_CODE = "qalart_scan_code"
        const val EXTRA_INVITE_TOKEN = "qalart_scan_invite_token"
        const val EXTRA_RAW_PAYLOAD = "qalart_scan_raw_payload"
        const val EXTRA_PROMPT_TEXT = "qalart_scan_prompt_text"
        const val EXTRA_INVALID_QR_TEXT = "qalart_scan_invalid_qr_text"
        const val EXTRA_MANUAL_TEXT = "qalart_scan_manual_text"
        const val EXTRA_TORCH_TEXT = "qalart_scan_torch_text"
        const val EXTRA_CLOSE_TEXT = "qalart_scan_close_text"

        private const val REQUEST_CAMERA_PERMISSION = 4211
        private const val INVALID_FEEDBACK_THROTTLE_MS = 1800L
        private const val INVALID_TOAST_DURATION_MS = 2000L
    }
}
