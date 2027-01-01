-- Walk-in guests permission (off by default) and one Web Push subscription per ticket
ALTER TABLE team_members ADD COLUMN can_add_guests INTEGER NOT NULL DEFAULT 0 CHECK (can_add_guests IN (0, 1));

CREATE TABLE IF NOT EXISTS web_push_subscriptions (
  ticket_id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (ticket_id) REFERENCES tickets (id) ON DELETE CASCADE
);
