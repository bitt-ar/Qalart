# Dual-Channel Android Turn Alerts with Native Kotlin Channels and `specialUse` Foreground Service

Qalart v2.0 (`com.qalart`, Next.js + Capacitor Android) delivers **Guest** turn alerts via two parallel, deduplicated channels: **FCM HTTP v1 (`notification + data`, `priority: "high"`)** as the primary wake path (including when the app is killed) paired with a **native Kotlin `specialUse` Foreground Service** holding an OkHttp SSE stream to the Oracle Cloud VM *only* while a **Guest** has an active waiting **Ticket** (with 25s server-sent `: keepalive\n\n` heartbeats, zero idle `PARTIAL_WAKE_LOCK`, and a `10_000L`-capped micro-WakeLock strictly at alert render time). All four Android `NotificationChannel`s are created in native Kotlin before push registration using fresh v2 IDs (`qalart_ticket_live_v2`, `qalart_turn_alert_v2`, opt-in `qalart_turn_alarm_v2` using `AudioAttributes.USAGE_ALARM`, and `qalart_operator_alerts_v2`), symbolic `res/raw/turn_alert` URIs preserved via `keep.xml`, explicit `VibrationEffect` waveforms, and Android 16 Promoted Live Updates (`POST_PROMOTED_NOTIFICATIONS`) — while explicitly removing `USE_FULL_SCREEN_INTENT` and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` for Google Play policy compliance.

## Considered Options

- **FCM HTTP v1 only (no Foreground Service):** Avoids Play Console FGS declaration review, but remains exposed to Samsung One UI background delays and cannot deliver real-time alerts if FCM is delayed or unavailable on restricted devices.
- **`dataSync` or `remoteMessaging` Foreground Service:** Rejected because Android 15 caps `dataSync` at 6 hours/24h (crashing on timeout) and Google Play restricts both types strictly to finite file sync or cross-device human chat relay.
- **`USE_FULL_SCREEN_INTENT` + `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`:** Rejected because Google Play restricts `USE_FULL_SCREEN_INTENT` on Android 14+ to core calling/alarm apps and prohibits `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` for FCM-capable apps.
- **Capacitor JS `PushNotifications.createChannel()` / WebView SSE:** Rejected because Capacitor's JS channel API cannot configure `vibrationPattern` waveforms or custom `AudioAttributes`, and Android suspends background WebView timers/sockets when the screen locks.

## Consequences

- Submitting Qalart v2.0 to Google Play requires a `FOREGROUND_SERVICE_SPECIAL_USE` declaration (`PROPERTY_SPECIAL_USE_FGS_SUBTYPE`) with a short review video showing foreground user-initiated **Ticket** join, a user-stoppable ongoing notification (*"Stop live tracking"*), and immediate `stopSelf()` on **Ticket** completion.
- **Operator** and **Team** alerts (**Change Requests** and **Team** invitations) use `qalart_operator_alerts_v2` over FCM HTTP v1 only (no Foreground Service), keeping the `specialUse` justification narrowly scoped to active **Guest** waiting **Tickets**.
- Legacy v1 notification channels are deleted on first v2 boot so existing Play Store upgraders (`versionCode: 39` → `40`) receive clean immutable channels without inheriting broken v1 channel settings.
- The Oracle Cloud VM must expose a lightweight SSE stream with 25s heartbeats (~30–65 KiB full-stack per active **Ticket**) and event IDs (`ticketId + eventSeq`) for client-side deduplication against FCM.
