-- Qalart v2.0 Operational Burdens, Stock Purchases, Burden Presets & Ledger indexes (Ticket #25)
-- Locked migration number: 0009 (0001-0008 already exist and MUST NOT be modified).
-- Adds owner-private monthly_goal_minor on stores (NOT exposed in v_public_stores).

ALTER TABLE stores
  ADD COLUMN monthly_goal_minor INTEGER CHECK (monthly_goal_minor IS NULL OR monthly_goal_minor > 0);

ALTER TABLE tickets
  ADD COLUMN no_show_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS burden_custom_categories (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 32),
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_burden_custom_categories_op_lower_name
  ON burden_custom_categories (operator_id, lower(name));

CREATE INDEX IF NOT EXISTS idx_burden_custom_categories_operator
  ON burden_custom_categories (operator_id, created_at);

CREATE TABLE IF NOT EXISTS burdens (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('operational', 'stock_purchase')),
  category_key TEXT NOT NULL CHECK (length(category_key) BETWEEN 1 AND 80),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  quantity INTEGER CHECK (quantity IS NULL OR quantity > 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor > 0),
  catalog_item_id TEXT,
  is_fixed_monthly INTEGER NOT NULL DEFAULT 0 CHECK (is_fixed_monthly IN (0, 1)),
  incurred_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  preset_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_burdens_operator_incurred
  ON burdens (operator_id, incurred_at);

CREATE INDEX IF NOT EXISTS idx_burdens_operator_kind_incurred
  ON burdens (operator_id, kind, incurred_at);

CREATE TABLE IF NOT EXISTS burden_presets (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('operational', 'stock_purchase')),
  category_key TEXT NOT NULL CHECK (length(category_key) BETWEEN 1 AND 80),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  quantity INTEGER CHECK (quantity IS NULL OR quantity > 0),
  unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor > 0),
  catalog_item_id TEXT,
  is_fixed_monthly INTEGER NOT NULL DEFAULT 0 CHECK (is_fixed_monthly IN (0, 1)),
  due_day INTEGER CHECK (due_day IS NULL OR (due_day BETWEEN 1 AND 28)),
  last_confirmed_month TEXT CHECK (last_confirmed_month IS NULL OR length(last_confirmed_month) = 7),
  last_dismissed_month TEXT CHECK (last_dismissed_month IS NULL OR length(last_dismissed_month) = 7),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_burden_presets_operator
  ON burden_presets (operator_id, created_at);

-- Composite indexes for indexed SQL Hub aggregation (Queue Ops & Finance).
CREATE INDEX IF NOT EXISTS idx_tickets_queue_status_created
  ON tickets (queue_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_tickets_queue_completed_at
  ON tickets (queue_id, completed_at)
  WHERE status = 'completed';
