-- Qalart v2.0 initial D1 schema (Ticket #16 walking skeleton)
-- Strictly separates private Operator store config from public projection view.

CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  specialty TEXT NOT NULL DEFAULT 'general',
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ar', 'fr', 'es', 'de', 'tr')),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
  queue_mode TEXT NOT NULL DEFAULT 'standard' CHECK (queue_mode IN ('standard', 'product_menu')),
  theme_mode TEXT NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark', 'system')),
  sub_queue_picker_enabled INTEGER NOT NULL DEFAULT 0 CHECK (sub_queue_picker_enabled IN (0, 1)),
  allow_guest_orders INTEGER NOT NULL DEFAULT 0 CHECK (allow_guest_orders IN (0, 1)),
  printer_ip TEXT,
  printer_port INTEGER NOT NULL DEFAULT 9100 CHECK (printer_port BETWEEN 1 AND 65535),
  receipt_footer TEXT NOT NULL DEFAULT '' CHECK (length(receipt_footer) <= 200),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS operator_devices (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  operator_uid TEXT NOT NULL,
  caller_identity TEXT NOT NULL CHECK (length(caller_identity) BETWEEN 1 AND 48),
  fcm_token TEXT,
  platform TEXT NOT NULL DEFAULT 'android' CHECK (platform = 'android'),
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ar', 'fr', 'es', 'de', 'tr')),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_operator_devices_store_id
  ON operator_devices (store_id);

CREATE INDEX IF NOT EXISTS idx_operator_devices_operator_uid
  ON operator_devices (operator_uid);

-- Security view structurally excluding private config (owner_uid, printer_ip, printer_port, receipt_footer).
CREATE VIEW IF NOT EXISTS v_public_stores AS
SELECT
  id,
  display_name,
  specialty,
  locale,
  currency,
  queue_mode,
  sub_queue_picker_enabled,
  allow_guest_orders
FROM stores;
