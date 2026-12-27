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
WRANGLER_BIN="${WRANGLER_BIN:-npx wrangler}"
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID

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
# shellcheck disable=SC2086
$WRANGLER_BIN d1 export "$D1_DATABASE_NAME" --remote --output "$TMP_SQL"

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
# NEVER touches active tickets (waiting, called, en_route), recent tickets (<90d), queues, burdens, or ledger summaries.
NOW_MS="$(( $(date -u +%s) * 1000 ))"
CUTOFF_MS="$(( NOW_MS - TICKET_RETENTION_DAYS * 86400 * 1000 ))"
PRUNE_SQL="DELETE FROM tickets WHERE id IN (SELECT id FROM tickets WHERE status IN ('completed', 'cancelled') AND COALESCE(completed_at, cancelled_at) IS NOT NULL AND COALESCE(completed_at, cancelled_at) < ${CUTOFF_MS} LIMIT ${PRUNE_CHUNK_SIZE});"

echo "[d1-backup] Running bounded 90-day closed-ticket housekeeping (cutoff=${CUTOFF_MS}, chunk=${PRUNE_CHUNK_SIZE}, max_chunks=${PRUNE_MAX_CHUNKS})..."
for (( chunk=1; chunk<=PRUNE_MAX_CHUNKS; chunk++ )); do
  # shellcheck disable=SC2086
  RESULT_JSON="$($WRANGLER_BIN d1 execute "$D1_DATABASE_NAME" --remote --json --command "$PRUNE_SQL")"
  CHANGES="$(printf '%s' "$RESULT_JSON" | node -e "
    const fs = require('fs');
    const raw = fs.readFileSync(0, 'utf8');
    try {
      const data = JSON.parse(raw);
      const first = Array.isArray(data) ? data[0] : data;
      const c = first && first.meta && typeof first.meta.changes === 'number' ? first.meta.changes : 0;
      console.log(c);
    } catch {
      console.log(0);
    }
  ")"
  echo "[d1-backup] Prune chunk ${chunk}: deleted ${CHANGES} expired closed ticket(s)."
  if (( CHANGES < PRUNE_CHUNK_SIZE )); then
    break
  fi
done

# Weekly off-box copy hook (Sundays UTC) — see docs/play-console-fgs-checklist.md for setup.
# Configure OFFBOX_COPY_DEST (e.g. an encrypted rclone remote like 'b2:qalart-backups/d1') in /etc/qalart/d1-backup.env.
if [[ "$(date -u +%u)" == "7" && -n "${OFFBOX_COPY_DEST:-}" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    echo "[d1-backup] Weekly off-box copy to ${OFFBOX_COPY_DEST}..."
    rclone copyto "$OUT_GZ" "${OFFBOX_COPY_DEST}/$(basename "$OUT_GZ")" --transfers=1 --checkers=1
  else
    echo "[d1-backup] OFFBOX_COPY_DEST is set but rclone is not installed; skipping off-box copy." >&2
  fi
fi

echo "[d1-backup] Completed successfully."
