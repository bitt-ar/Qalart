-- Qalart v2.0 Sub-Queues, Sub-Queue Picker & Manual Release D1 schema (Ticket #20)
-- Note: stores.sub_queue_picker_enabled already exists from 0001_initial_stores.sql
-- and is already exposed by v_public_stores.

CREATE TABLE IF NOT EXISTS sub_queues (
  id TEXT PRIMARY KEY,
  queue_id TEXT NOT NULL,
  operator_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 6 AND code = upper(code)),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 1),
  manual_release INTEGER NOT NULL DEFAULT 0 CHECK (manual_release IN (0, 1)),
  availability TEXT NOT NULL DEFAULT 'open' CHECK (availability IN ('open', 'full', 'occupied', 'hidden')),
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (queue_id) REFERENCES queues (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sub_queues_queue_deleted
  ON sub_queues (queue_id, deleted_at);

CREATE INDEX IF NOT EXISTS idx_tickets_sub_queue_status
  ON tickets (sub_queue_id, status);

-- Privacy-safe security view excluding operator_id, deleted_at, and updated_at.
CREATE VIEW IF NOT EXISTS v_public_sub_queues AS
SELECT
  id,
  queue_id,
  name,
  code,
  capacity,
  manual_release,
  availability,
  created_at
FROM sub_queues
WHERE deleted_at IS NULL;

-- Recreate v_public_queues to expose sub_queue_picker_enabled from stores
-- while still structurally excluding operator_id, team_id, invite_token, and next_ticket_seq.
DROP VIEW IF EXISTS v_public_queues;

CREATE VIEW v_public_queues AS
SELECT
  q.id,
  q.name,
  q.code,
  q.status,
  q.capacity,
  q.version,
  q.now_serving_seq,
  q.created_at,
  COALESCE(s.sub_queue_picker_enabled, 0) AS sub_queue_picker_enabled
FROM queues q
LEFT JOIN stores s ON s.owner_uid = q.operator_id;
