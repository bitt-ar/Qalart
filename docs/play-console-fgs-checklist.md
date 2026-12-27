# Play Console `FOREGROUND_SERVICE_SPECIAL_USE` Checklist & D1 Backup Runbook

Authoritative readiness checklist for releasing **Qalart v2.0** (`com.qalart`, `versionName: "2.0.0"`, `versionCode: 40`) to Google Play, paired with the Oracle VM nightly Cloudflare D1 backup and 90-day closed-ticket housekeeping runbook.

---

## 1. Verified Android Manifest Permissions & Exclusions

Checked against [`apps/mobile/android/app/src/main/AndroidManifest.xml`](../apps/mobile/android/app/src/main/AndroidManifest.xml):

### Declared Permissions
- `android.permission.INTERNET` — API & SSE communication with the configured Qalart backend.
- `android.permission.CAMERA` — User-initiated QR scanning (`QrScannerActivity`, `exported="false"`).
- `android.permission.POST_NOTIFICATIONS` — Android 13+ turn alerts and ongoing live Ticket status notification.
- `android.permission.FOREGROUND_SERVICE` — Base permission required for foreground service lifecycle.
- `android.permission.FOREGROUND_SERVICE_SPECIAL_USE` — Scoped strictly to `TicketLiveTrackingService`.
- `android.permission.WAKE_LOCK` — Micro-WakeLock (`10_000L` ms cap) strictly at alert render time (zero idle WakeLock).
- `android.permission.VIBRATE` — Custom waveform vibration on turn alerts.

### Permanently Excluded Restricted Permissions (`tools:node="remove"`)
- `android.permission.USE_FULL_SCREEN_INTENT` — **REMOVED** (verified absent in manifest via `tools:node="remove"`).
- `android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — **REMOVED** (verified absent in manifest via `tools:node="remove"`).

### Exported / Security Attributes
- `TicketLiveTrackingService`: `android:exported="false"`, `android:foregroundServiceType="specialUse"`, `android:allowBackup="false"`.
- `QalartFirebaseMessagingService`: `android:exported="false"`.
- `AlertActionReceiver`: `android:exported="false"` (`com.qalart.ACTION_EN_ROUTE`, `com.qalart.ACTION_STOP_TRACKING`).
- `QrScannerActivity`: `android:exported="false"`.
- `FileProvider`: `android:exported="false"`, `android:grantUriPermissions="true"`.

---

## 2. `TicketLiveTrackingService` `specialUse` Subtype Justification

Exact manifest property value (`android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE`):

```
Live real-time queue turn tracking while the Guest holds an active waiting Ticket; user-initiated and user-stoppable.
```

### Play Console Declaration Text (Copy-Paste Ready)

> **Foreground Service Type:** `specialUse` (`FOREGROUND_SERVICE_SPECIAL_USE`)
>
> **Core user-facing feature:** When a customer (Guest) scans a shop's QR code or enters a join code to take a live queue Ticket, Qalart starts `TicketLiveTrackingService` in the foreground so the customer receives real-time, low-latency turn updates and alerts even when the screen is locked or OEM battery managers throttle background push delivery.
>
> **Why no other foreground service type applies:** The service does not play media (`mediaPlayback`), record audio/video (`microphone`/`camera`), navigate (`location`), transfer files (`dataSync`), or run a health/fitness session (`health`). It holds a lightweight, read-only Server-Sent Events (SSE) stream (`Authorization: Bearer <ticketToken>` header only) strictly for the duration of one active waiting Ticket.
>
> **Lifecycle & user control:**
> 1. **User-initiated:** Only starts after the user explicitly joins a queue in the foreground. Never starts at boot (`RECEIVE_BOOT_COMPLETED` not declared) and never runs when signed out or idle.
> 2. **Visible & user-stoppable:** Displays an ongoing low-noise notification on channel `qalart_ticket_live_v2` showing the Ticket code and ahead count, with an immediate **"Stop live tracking"** action (`com.qalart.ACTION_STOP_TRACKING`) that stops the service via `stopSelf()`.
> 3. **Automatic teardown:** Calls `stopSelf()` immediately when the Ticket is completed, cancelled, banned, the queue closes, or the server returns `401`/`403`/`404`.
> 4. **Zero restricted permissions:** Does not request `USE_FULL_SCREEN_INTENT` or `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.

---

## 3. Play Console Review Video Demonstration Steps

Record a single continuous ~45–60 second screen recording on a physical Android 14+ device or emulator:

1. Open **Qalart**, choose **Guest** mode (starting with zero active notifications and zero running foreground service).
2. Tap **Join queue** (or scan a QR code) and join an open Main Queue to receive a live Ticket (e.g., `#Q-001`).
3. Pull down the notification shade to clearly show the ongoing **`qalart_ticket_live_v2`** notification displaying the Ticket code, live ahead count, and the **"Stop live tracking"** button.
4. From the Operator device, **Call** the Ticket and demonstrate the deduplicated turn alert notification with the **"I'm on my way"** (`En Route`) action.
5. Either tap **"Stop live tracking"** OR have the Operator **Complete** the Ticket, then pull down the notification shade again to confirm the ongoing notification disappears immediately (`stopSelf()`).
6. Briefly show **App Info → Permissions** to confirm no full-screen intent or battery-exemption prompt is requested.

---

## 4. Pre-Release Check Commands

Verify the merged release manifest contains no restricted permissions before uploading the `.aab`:

```bash
cd apps/mobile/android
./gradlew :app:processReleaseManifest
grep -E "USE_FULL_SCREEN_INTENT|REQUEST_IGNORE_BATTERY_OPTIMIZATIONS|FOREGROUND_SERVICE_SPECIAL_USE" \
  app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml
```

Expected:
- `FOREGROUND_SERVICE_SPECIAL_USE` is present.
- `USE_FULL_SCREEN_INTENT` and `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` are **absent**.

---

## 5. Oracle VM Nightly D1 Backup & 90-Day Housekeeping Runbook

Deployed files under [`apps/oracle-edge/deploy/`](../apps/oracle-edge/deploy/):
- `qalart-d1-backup.sh` — Exports `qalart-v2-db` via a pre-installed `wrangler` binary (`WRANGLER_BIN=/usr/local/bin/wrangler`), compresses with `gzip -9`, verifies archive integrity (`gzip -t`), prunes local SSD backups older than **30 days**, atomically materializes daily aggregates into `daily_queue_rollups` before bounded **90-day raw closed-ticket pruning** (`INSERT ... ON CONFLICT DO UPDATE` + `DELETE` in chunks of `500`, max `10` chunks/night; fails closed on malformed JSON), and optionally copies Sunday backups off-box via `rclone` using `RCLONE_CONFIG=/etc/qalart/rclone.conf`.
- `qalart-d1-backup.service` — Hardened systemd oneshot (`ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, `NoNewPrivileges=yes`, `CacheDirectory=qalart-d1-backup`, `ReadWritePaths=/var/backups/qalart-d1`, `HOME`/`npm_config_cache`/`XDG_CONFIG_HOME`/`WRANGLER_LOG_PATH` scoped to `/var/cache/qalart-d1-backup`, `EnvironmentFile=/etc/qalart/d1-backup.env`).
- `qalart-d1-backup.timer` — Runs daily at `03:15:00 UTC` with `RandomizedDelaySec=15m` and `Persistent=true`.

### Installation Steps (Oracle VM)

1. Create `/etc/qalart/d1-backup.env` (`chmod 600 /etc/qalart/d1-backup.env`, owned by `root:root`):
   ```ini
   CLOUDFLARE_API_TOKEN=<scoped-d1-read-write-token>
   CLOUDFLARE_ACCOUNT_ID=<account-id>
   D1_DATABASE_NAME=qalart-v2-db
   BACKUP_DIR=/var/backups/qalart-d1
   LOCAL_RETENTION_DAYS=30
   TICKET_RETENTION_DAYS=90
   PRUNE_CHUNK_SIZE=500
   PRUNE_MAX_CHUNKS=10
   # Prefer a pre-installed global wrangler binary (e.g. `sudo npm install -g wrangler`):
   WRANGLER_BIN=/usr/local/bin/wrangler
   # Fallback only if global install is unavailable (requires outbound npm access):
   # WRANGLER_BIN="npx wrangler"
   # Optional weekly (Sunday UTC) off-box encrypted backup destination:
   # RCLONE_CONFIG=/etc/qalart/rclone.conf
   # OFFBOX_COPY_DEST=b2:qalart-encrypted-backups/d1
   ```
2. Install script and systemd units:
   ```bash
   sudo mkdir -p /var/backups/qalart-d1
   sudo chmod 700 /var/backups/qalart-d1
   sudo install -m 0750 apps/oracle-edge/deploy/qalart-d1-backup.sh /usr/local/sbin/qalart-d1-backup.sh
   sudo install -m 0644 apps/oracle-edge/deploy/qalart-d1-backup.service /etc/systemd/system/qalart-d1-backup.service
   sudo install -m 0644 apps/oracle-edge/deploy/qalart-d1-backup.timer /etc/systemd/system/qalart-d1-backup.timer
   sudo systemctl daemon-reload
   sudo systemctl enable --now qalart-d1-backup.timer
   ```
3. Run an initial smoke test and verify logs + archive:
   ```bash
   sudo systemctl start qalart-d1-backup.service
   sudo journalctl -u qalart-d1-backup.service -n 50 --no-pager
   ls -lh /var/backups/qalart-d1/
   ```
4. **Weekly Off-Box Copy Hook:** Because `ProtectHome=yes` is enforced on the systemd unit, store the `rclone` configuration at `/etc/qalart/rclone.conf` (`chmod 600`, owned by `root:root`) and set `RCLONE_CONFIG=/etc/qalart/rclone.conf` + `OFFBOX_COPY_DEST` in `/etc/qalart/d1-backup.env` pointing to an encrypted off-box remote (e.g., Backblaze B2, Cloudflare R2, or S3-compatible bucket with `crypt` wrapper). On Sundays (UTC), `qalart-d1-backup.sh` automatically copies the freshly verified `.sql.gz` archive off-box.
5. **Restore Test (Quarterly):** Decompress a recent `.sql.gz` (`gzip -dc backup.sql.gz > restore.sql`) into a disposable staging D1 database (`npx wrangler d1 execute qalart-v2-staging --remote --file restore.sql`) and spot-check `stores`, `queues`, `tickets`, `catalog_items`, and `burdens` row counts.
