package com.qalart.plugins

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicReference

/**
 * Hardened native Kotlin Capacitor plugin for embedded QR scanning and external join
 * deep-link handling (`qalart://join` and the https App Link).
 *
 * Security invariants:
 * - Uses [JoinPayloadParser.parseJoinPayload] for both camera scans and external Intents.
 * - Never calls `ACTION_VIEW` or opens arbitrary URLs inside WebView.
 * - External deep links are emitted as structured `pendingExternalJoin` events (or pulled via
 *   [getPendingDeepLink]) so JS always shows a store-name confirmation modal before joining.
 */
@CapacitorPlugin(name = "QalartQrScanner")
class QalartQrScannerPlugin : Plugin() {

    override fun load() {
        super.load()
        activeInstance = WeakReference(this)
    }

    override fun handleOnDestroy() {
        if (activeInstance?.get() === this) {
            activeInstance = null
        }
        super.handleOnDestroy()
    }

    @PluginMethod
    fun scanJoinCode(call: PluginCall) {
        val intent = Intent(context, QrScannerActivity::class.java).apply {
            call.getString("promptText")?.let { putExtra(QrScannerActivity.EXTRA_PROMPT_TEXT, it) }
            call.getString("invalidQrText")?.let {
                putExtra(QrScannerActivity.EXTRA_INVALID_QR_TEXT, it)
            }
            call.getString("manualFallbackText")?.let {
                putExtra(QrScannerActivity.EXTRA_MANUAL_TEXT, it)
            }
            call.getString("torchText")?.let { putExtra(QrScannerActivity.EXTRA_TORCH_TEXT, it) }
            call.getString("closeText")?.let { putExtra(QrScannerActivity.EXTRA_CLOSE_TEXT, it) }
        }
        startActivityForResult(call, intent, "handleScanResult")
    }

    @ActivityCallback
    fun handleScanResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return

        when (result.resultCode) {
            Activity.RESULT_OK -> {
                val data = result.data
                val raw = data?.getStringExtra(QrScannerActivity.EXTRA_RAW_PAYLOAD)
                val parsed = JoinPayloadParser.parseJoinPayload(raw)
                if (parsed == null) {
                    call.resolve(
                        JSObject()
                            .put("cancelled", true)
                            .put("fallbackToManual", false),
                    )
                    return
                }
                val payload = JSObject()
                    .put("cancelled", false)
                    .put("fallbackToManual", false)
                    .put("code", parsed.code)
                    .put("rawPayload", parsed.rawPayload)
                if (parsed.inviteToken != null) {
                    payload.put("inviteToken", parsed.inviteToken)
                }
                call.resolve(payload)
            }

            QrScannerActivity.RESULT_MANUAL_FALLBACK -> {
                call.resolve(
                    JSObject()
                        .put("cancelled", false)
                        .put("fallbackToManual", true),
                )
            }

            QrScannerActivity.RESULT_CAMERA_DENIED -> {
                call.resolve(
                    JSObject()
                        .put("cancelled", false)
                        .put("fallbackToManual", true)
                        .put("cameraDenied", true),
                )
            }

            else -> {
                call.resolve(
                    JSObject()
                        .put("cancelled", true)
                        .put("fallbackToManual", false),
                )
            }
        }
    }

    @PluginMethod
    fun getPendingDeepLink(call: PluginCall) {
        val pending = pendingDeepLink.getAndSet(null)
        val result = JSObject()
        if (pending == null) {
            result.put("pending", JSObject.NULL)
        } else {
            result.put("pending", toJsObject(pending))
        }
        call.resolve(result)
    }

    internal fun hasExternalJoinListeners(): Boolean =
        hasListeners(EVENT_PENDING_EXTERNAL_JOIN)

    private fun emitPendingDeepLink(parsed: JoinPayloadParser.ParsedJoinPayload) {
        notifyListeners(EVENT_PENDING_EXTERNAL_JOIN, toJsObject(parsed), false)
    }

    companion object {
        const val EVENT_PENDING_EXTERNAL_JOIN = "pendingExternalJoin"

        private var activeInstance: WeakReference<QalartQrScannerPlugin>? = null
        private val pendingDeepLink = AtomicReference<JoinPayloadParser.ParsedJoinPayload?>(null)

        /**
         * Safely inspect an incoming Android Intent and retain/emit only strictly valid
         * join payloads (legacy `qalart://join?code=...` or the https App Link). Invalid URIs are silently dropped.
         */
        @JvmStatic
        fun handleIncomingIntent(intent: Intent?): Boolean {
            if (intent == null || intent.action != Intent.ACTION_VIEW) return false
            val raw = intent.dataString ?: return false
            val parsed = JoinPayloadParser.parseJoinPayload(raw) ?: return false

            val instance = activeInstance?.get()
            if (instance != null && instance.hasExternalJoinListeners()) {
                instance.emitPendingDeepLink(parsed)
            } else {
                pendingDeepLink.set(parsed)
            }
            return true
        }

        private fun toJsObject(parsed: JoinPayloadParser.ParsedJoinPayload): JSObject =
            JSObject()
                .put("code", parsed.code)
                .put("rawPayload", parsed.rawPayload)
                .apply {
                    if (parsed.inviteToken != null) {
                        put("inviteToken", parsed.inviteToken)
                    }
                }
    }
}
