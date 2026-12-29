-- Enrich queue_bans with identifiable guest & ticket metadata so operators can search and unban specific devices.
ALTER TABLE queue_bans ADD COLUMN guest_name TEXT NOT NULL DEFAULT '';
ALTER TABLE queue_bans ADD COLUMN ticket_code TEXT NOT NULL DEFAULT '';
ALTER TABLE queue_bans ADD COLUMN banned_by_uid TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_queue_bans_queue_created
  ON queue_bans (queue_id, created_at DESC);
