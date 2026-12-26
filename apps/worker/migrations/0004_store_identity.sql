-- Qalart v2.0 Store Identity schema extension (Ticket #21)
-- Locked migration number: 0004 (Ticket #20 owns 0003).
-- Adds private contact/address columns plus public opening_hours, and refreshes v_public_stores
-- to expose public-safe fields (display_name, specialty, opening_hours, currency) without leaking
-- owner_uid, phone, address, printer_ip, printer_port, or receipt_footer.

ALTER TABLE stores
  ADD COLUMN phone TEXT NOT NULL DEFAULT '' CHECK (length(phone) <= 40);

ALTER TABLE stores
  ADD COLUMN address TEXT NOT NULL DEFAULT '' CHECK (length(address) <= 160);

ALTER TABLE stores
  ADD COLUMN opening_hours TEXT NOT NULL DEFAULT '08:00 - 22:00' CHECK (length(opening_hours) <= 80);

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
  allow_guest_orders
FROM stores;
