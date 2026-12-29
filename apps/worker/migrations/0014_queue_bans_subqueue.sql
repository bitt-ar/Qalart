ALTER TABLE queue_bans ADD COLUMN sub_queue_id TEXT;
ALTER TABLE queue_bans ADD COLUMN sub_queue_name TEXT NOT NULL DEFAULT '';
