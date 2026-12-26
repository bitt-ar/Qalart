-- Qalart v2.0 Standard Queue Mode D1 schema (Ticket #17)
-- Separates Operator-private queue fields (operator_id, invite_token) from v_public_queues,
-- and enforces at most 1 active Ticket per Main Queue per guest_device_id at the DB layer.

CREATE TABLE IF NOT EXISTS queues (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  team_id TEXT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 6 AND code = upper(code)),
  invite_token TEXT NOT NULL CHECK (length(invite_token) BETWEEN 16 AND 128),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paused', 'closed')),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 1),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  next_ticket_seq INTEGER NOT NULL DEFAULT 0 CHECK (next_ticket_seq >= 0),
  now_serving_seq INTEGER NOT NULL DEFAULT 0 CHECK (now_serving_seq >= 0),
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_queues_operator_status_created
  ON queues (operator_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL,
  sub_queue_id TEXT,
  ticket_seq INTEGER NOT NULL CHECK (ticket_seq >= 1),
  event_seq INTEGER NOT NULL DEFAULT 1 CHECK (event_seq >= 1),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 2 AND 16),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'called', 'en_route', 'completed', 'cancelled')),
  guest_device_id TEXT NOT NULL CHECK (length(guest_device_id) BETWEEN 4 AND 128),
  guest_name TEXT NOT NULL DEFAULT '' CHECK (length(guest_name) <= 60),
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ar', 'fr', 'es', 'de', 'tr')),
  fcm_token TEXT,
  alarm_mode INTEGER NOT NULL DEFAULT 0 CHECK (alarm_mode IN (0, 1)),
  called_by_identity TEXT CHECK (called_by_identity IS NULL OR length(called_by_identity) <= 48),
  order_json TEXT,
  pending_change_json TEXT,
  order_total INTEGER NOT NULL DEFAULT 0 CHECK (order_total >= 0),
  created_at INTEGER NOT NULL,
  called_at INTEGER,
  en_route_at INTEGER,
  completed_at INTEGER,
  cancelled_at INTEGER,
  sort_order INTEGER NOT NULL CHECK (sort_order >= 1),
  FOREIGN KEY (queue_id) REFERENCES queues (id) ON DELETE CASCADE
);

-- At most 1 active Ticket per Main Queue per guest_device_id.
CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_active_guest_per_queue
  ON tickets (queue_id, guest_device_id)
  WHERE status IN ('waiting', 'called', 'en_route');

-- Fast active ticket ordering and ahead-count computation.
CREATE INDEX IF NOT EXISTS idx_tickets_queue_status_sort
  ON tickets (queue_id, status, sort_order);

-- Fast queue-wide sort_order lookups (e.g. MAX(sort_order) on join/move-to-back).
CREATE INDEX IF NOT EXISTS idx_tickets_queue_sort
  ON tickets (queue_id, sort_order);

CREATE TABLE IF NOT EXISTS queue_bans (
  queue_id TEXT NOT NULL,
  guest_device_id TEXT NOT NULL CHECK (length(guest_device_id) BETWEEN 4 AND 128),
  reason TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 200),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (queue_id, guest_device_id),
  FOREIGN KEY (queue_id) REFERENCES queues (id) ON DELETE CASCADE
);

-- Privacy-safe security view structurally excluding operator_id, team_id, invite_token, and internal counters.
CREATE VIEW IF NOT EXISTS v_public_queues AS
SELECT
  id,
  name,
  code,
  status,
  capacity,
  version,
  now_serving_seq,
  created_at
FROM queues;
