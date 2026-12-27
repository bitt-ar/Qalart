#!/usr/bin/env bash
# Nightly Cloudflare D1 backup + 30-day local SSD retention + 90-day closed-ticket housekeeping.
# Triggered by qalart-d1-backup.timer on the Oracle Cloud VM.
# Credentials (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID) MUST come from /etc/qalart/d1-backup.env.
set -euo pipefail
umask 077

: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN must be set in /etc/qalart/d1-backup.env}"
: "${CLOUDFLARE_ACCOUNT_ID:?CLOUDFLARE_ACCOUNT_ID must be set in /etc/qalart/d1-backup.env}"

D1_DATABASE_NAME="${D1_DATABASE_NAME:-qalart-v2-db}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/qalart-d1}"
LOCAL_RETENTION_DAYS="${LOCAL_RETENTION_DAYS:-30}"
TICKET_RETENTION_DAYS="${TICKET_RETENTION_DAYS:-90}"
PRUNE_CHUNK_SIZE="${PRUNE_CHUNK_SIZE:-500}"
PRUNE_MAX_CHUNKS="${PRUNE_MAX_CHUNKS:-10}"
WRANGLER_BIN="${WRANGLER_BIN:-/usr/local/bin/wrangler}"
RCLONE_CONFIG="${RCLONE_CONFIG:-/etc/qalart/rclone.conf}"
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID RCLONE_CONFIG

# Prefer a pre-installed wrangler binary (avoids runtime npm registry fetches under systemd hardening).
if [[ "$WRANGLER_BIN" == /* && ! -x "$WRANGLER_BIN" ]]; then
  if command -v wrangler >/dev/null 2>&1; then
    WRANGLER_BIN="$(command -v wrangler)"
  else
    echo "[d1-backup] Wrangler binary not found at ${WRANGLER_BIN}. Install globally (npm install -g wrangler) or set WRANGLER_BIN in /etc/qalart/d1-backup.env." >&2
    exit 1
  fi
fi
read -r -a WRANGLER_CMD <<< "$WRANGLER_BIN"

# Validate numeric knobs to avoid malformed SQL/find flags.
[[ "$LOCAL_RETENTION_DAYS" =~ ^[0-9]+$ ]] || { echo "[d1-backup] Invalid LOCAL_RETENTION_DAYS" >&2; exit 1; }
[[ "$TICKET_RETENTION_DAYS" =~ ^[0-9]+$ ]] || { echo "[d1-backup] Invalid TICKET_RETENTION_DAYS" >&2; exit 1; }
[[ "$PRUNE_CHUNK_SIZE" =~ ^[0-9]+$ ]] || { echo "[d1-backup] Invalid PRUNE_CHUNK_SIZE" >&2; exit 1; }
[[ "$PRUNE_MAX_CHUNKS" =~ ^[0-9]+$ ]] || { echo "[d1-backup] Invalid PRUNE_MAX_CHUNKS" >&2; exit 1; }
if (( PRUNE_CHUNK_SIZE < 1 || PRUNE_CHUNK_SIZE > 1000 )); then
  echo "[d1-backup] PRUNE_CHUNK_SIZE must be between 1 and 1000." >&2
  exit 1
fi
if (( PRUNE_MAX_CHUNKS < 1 || PRUNE_MAX_CHUNKS > 50 )); then
  echo "[d1-backup] PRUNE_MAX_CHUNKS must be between 1 and 50." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
TMP_DIR="$(mktemp -d "${BACKUP_DIR}/.tmp.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_SQL="${TMP_DIR}/${D1_DATABASE_NAME}-${STAMP}.sql"
TMP_GZ="${TMP_DIR}/${D1_DATABASE_NAME}-${STAMP}.sql.gz"
OUT_GZ="${BACKUP_DIR}/qalart-d1-${STAMP}.sql.gz"

echo "[d1-backup] Exporting D1 database ${D1_DATABASE_NAME}..."
"${WRANGLER_CMD[@]}" d1 export "$D1_DATABASE_NAME" --remote --output "$TMP_SQL"

if [[ ! -s "$TMP_SQL" ]]; then
  echo "[d1-backup] Exported SQL file is empty; aborting." >&2
  exit 1
fi

gzip -9 -c "$TMP_SQL" > "$TMP_GZ"
if [[ ! -s "$TMP_GZ" ]]; then
  echo "[d1-backup] Compressed backup is empty; aborting." >&2
  exit 1
fi

gzip -t "$TMP_GZ"
mv -f "$TMP_GZ" "$OUT_GZ"
SIZE_BYTES="$(wc -c < "$OUT_GZ" | tr -d ' ')"
echo "[d1-backup] Saved verified backup: ${OUT_GZ} (${SIZE_BYTES} bytes)"

# Prune local SSD backups older than 30 days (50 GB SSD budget).
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'qalart-d1-*.sql.gz' -mtime "+${LOCAL_RETENTION_DAYS}" -print -delete

# Bounded 90-day raw closed-ticket housekeeping (well within Cloudflare D1 free daily write quota).
# Materializes exact daily aggregates into daily_queue_rollups BEFORE deleting raw ticket rows,
# in a single atomic D1 --command batch per chunk with an identical deterministic WHERE/ORDER BY slice.
# NEVER touches active tickets (waiting, called, en_route), recent tickets (<90d), queues, burdens, or ledger summaries.
NOW_MS="$(( $(date -u +%s) * 1000 ))"
CUTOFF_MS="$(( NOW_MS - TICKET_RETENTION_DAYS * 86400 * 1000 ))"
ELIGIBLE_FILTER="status IN ('completed', 'cancelled') AND COALESCE(completed_at, cancelled_at) IS NOT NULL AND COALESCE(completed_at, cancelled_at) < ${CUTOFF_MS}"
ROLLUP_SQL="INSERT INTO daily_queue_rollups (queue_id, operator_id, day_utc, served_count, cancelled_count, no_show_count, en_route_count, ordered_ticket_count, empty_ticket_count, total_sales_minor, total_wait_sec, wait_samples, total_service_sec, service_samples) SELECT * FROM (SELECT t.queue_id, q.operator_id, strftime('%Y-%m-%d', COALESCE(t.completed_at, t.cancelled_at, t.created_at) / 1000, 'unixepoch') AS day_utc, SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS served_count, SUM(CASE WHEN t.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_count, SUM(CASE WHEN COALESCE(t.no_show_count, 0) > 0 THEN t.no_show_count ELSE 0 END) AS no_show_count, SUM(CASE WHEN t.en_route_at IS NOT NULL THEN 1 ELSE 0 END) AS en_route_count, SUM(CASE WHEN t.status = 'completed' AND COALESCE(t.order_total, 0) > 0 THEN 1 ELSE 0 END) AS ordered_ticket_count, SUM(CASE WHEN t.status = 'completed' AND COALESCE(t.order_total, 0) <= 0 THEN 1 ELSE 0 END) AS empty_ticket_count, SUM(CASE WHEN t.status = 'completed' AND COALESCE(t.order_total, 0) > 0 THEN t.order_total ELSE 0 END) AS total_sales_minor, CAST(ROUND(SUM(CASE WHEN t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN (t.called_at - t.created_at) / 1000.0 ELSE 0 END)) AS INTEGER) AS total_wait_sec, SUM(CASE WHEN t.called_at IS NOT NULL AND t.called_at >= t.created_at THEN 1 ELSE 0 END) AS wait_samples, CAST(ROUND(SUM(CASE WHEN t.status = 'completed' AND t.completed_at IS NOT NULL AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN (t.completed_at - t.called_at) / 1000.0 ELSE 0 END)) AS INTEGER) AS total_service_sec, SUM(CASE WHEN t.status = 'completed' AND t.completed_at IS NOT NULL AND t.called_at IS NOT NULL AND t.completed_at >= t.called_at THEN 1 ELSE 0 END) AS service_samples FROM (SELECT id, queue_id, status, order_total, no_show_count, en_route_at, created_at, called_at, completed_at, cancelled_at FROM tickets WHERE ${ELIGIBLE_FILTER} ORDER BY id ASC LIMIT ${PRUNE_CHUNK_SIZE}) t INNER JOIN queues q ON q.id = t.queue_id GROUP BY t.queue_id, q.operator_id, day_utc) WHERE true ON CONFLICT(queue_id, day_utc) DO UPDATE SET served_count = served_count + excluded.served_count, cancelled_count = cancelled_count + excluded.cancelled_count, no_show_count = no_show_count + excluded.no_show_count, en_route_count = en_route_count + excluded.en_route_count, ordered_ticket_count = ordered_ticket_count + excluded.ordered_ticket_count, empty_ticket_count = empty_ticket_count + excluded.empty_ticket_count, total_sales_minor = total_sales_minor + excluded.total_sales_minor, total_wait_sec = total_wait_sec + excluded.total_wait_sec, wait_samples = wait_samples + excluded.wait_samples, total_service_sec = total_service_sec + excluded.total_service_sec, service_samples = service_samples + excluded.service_samples;"
DELETE_SQL="DELETE FROM tickets WHERE id IN (SELECT id FROM tickets WHERE ${ELIGIBLE_FILTER} ORDER BY id ASC LIMIT ${PRUNE_CHUNK_SIZE});"
PRUNE_SQL="${ROLLUP_SQL} ${DELETE_SQL}"

echo "[d1-backup] Running bounded 90-day closed-ticket rollup & housekeeping (cutoff=${CUTOFF_MS}, chunk=${PRUNE_CHUNK_SIZE}, max_chunks=${PRUNE_MAX_CHUNKS})..."
for (( chunk=1; chunk<=PRUNE_MAX_CHUNKS; chunk++ )); do
  RESULT_JSON="$("${WRANGLER_CMD[@]}" d1 execute "$D1_DATABASE_NAME" --remote --json --command "$PRUNE_SQL")"
  CHANGES="$(printf '%s' "$RESULT_JSON" | node -e "
    const fs = require('fs');
    const raw = fs.readFileSync(0, 'utf8').trim();
    if (!raw) {
      console.error('[d1-backup] Empty JSON response from wrangler d1 execute.');
      process.exit(1);
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      console.error('[d1-backup] Malformed JSON response from wrangler d1 execute:', err && err.message ? err.message : err);
      process.exit(1);
    }
    const list = Array.isArray(data) ? data : [data];
    if (list.length === 0 || !list.every((entry) => entry && entry.success !== false)) {
      console.error('[d1-backup] wrangler d1 execute reported failure.');
      process.exit(1);
    }
    const delEntry = list[list.length - 1];
    if (!delEntry || !delEntry.meta || typeof delEntry.meta.changes !== 'number' || !Number.isFinite(delEntry.meta.changes)) {
      console.error('[d1-backup] Missing numeric meta.changes in wrangler JSON response.');
      process.exit(1);
    }
    console.log(delEntry.meta.changes);
  ")"
  echo "[d1-backup] Prune chunk ${chunk}: rolled up and deleted ${CHANGES} expired closed ticket(s)."
  if (( CHANGES < PRUNE_CHUNK_SIZE )); then
    break
  fi
done

# Weekly off-box copy hook (Sundays UTC) — see docs/play-console-fgs-checklist.md for setup.
# Configure OFFBOX_COPY_DEST (e.g. an encrypted rclone remote like 'b2:qalart-backups/d1')
# and RCLONE_CONFIG=/etc/qalart/rclone.conf (chmod 600) in /etc/qalart/d1-backup.env.
if [[ "$(date -u +%u)" == "7" && -n "${OFFBOX_COPY_DEST:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "[d1-backup] Weekly off-box copy to ${OFFBOX_COPY_DEST} (config=${RCLONE_CONFIG})..."
    rclone --config "$RCLONE_CONFIG" copyto "$OUT_GZ" "${OFFBOX_COPY_DEST}/$(basename "$OUT_GZ")" --transfers=1 --checkers=1
  else
    echo "[d1-backup] OFFBOX_COPY_DEST is set but rclone is not installed; skipping off-box copy." >&2
  fi
fi

echo "[d1-backup] Completed successfully."
