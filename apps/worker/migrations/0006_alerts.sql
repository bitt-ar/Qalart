-- Qalart v2.0 Alerts & En Route migration (Ticket #19)
-- Note: 0005 is reserved for Ticket #22 (Catalog v2).
-- Adds opt-in alarm_mode preference to operator_devices.

ALTER TABLE operator_devices
  ADD COLUMN alarm_mode INTEGER NOT NULL DEFAULT 0 CHECK (alarm_mode IN (0, 1));
