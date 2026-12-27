-- Qalart v2.0 Product Menu Mode, Orders & Change Requests migration (Ticket #23)
-- Locked migration number: 0007 (0008 is strictly reserved for Ticket #24 Teams).
-- Adds allow_join_without_ordering to stores and refreshes v_public_stores
-- while structurally excluding private owner/contact/printer fields.

ALTER TABLE stores
  ADD COLUMN allow_join_without_ordering INTEGER NOT NULL DEFAULT 1
    CHECK (allow_join_without_ordering IN (0, 1));

DROP VIEW IF EXISTS v_public_stores;

CREATE VIEW v_public_stores AS
SELECT
  id,
  display_name,
  specialty,
  locale,
  currency,
  opening_hours,
  queue_mode,
  sub_queue_picker_enabled,
  allow_guest_orders,
  allow_join_without_ordering
FROM stores;

-- Partial index for quickly surfacing Tickets with pending Change Requests.
CREATE INDEX IF NOT EXISTS idx_tickets_pending_change
  ON tickets (queue_id)
  WHERE pending_change_json IS NOT NULL;
