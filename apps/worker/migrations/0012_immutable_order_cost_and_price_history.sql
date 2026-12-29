-- Migration 0012: Immutable order COGS snapshots, COGS in archive rollups, and an
-- append-only catalog price/cost timeline. Locked: 0001-0011 MUST NOT be modified.

-- 1) Frozen COGS on every ticket. order_cost_minor NULL = pre-0012 ticket not yet
--    backfilled (treated as legacy fallback). 0 = resolved with no costed lines.
ALTER TABLE tickets ADD COLUMN order_cost_minor INTEGER
  CHECK (order_cost_minor IS NULL OR order_cost_minor >= 0);

ALTER TABLE tickets ADD COLUMN costed_sales_minor INTEGER NOT NULL DEFAULT 0
  CHECK (costed_sales_minor >= 0);

-- 2) COGS carried into 90-day archive rollups so pruned months keep their cost.
ALTER TABLE daily_queue_rollups ADD COLUMN total_product_cost_minor INTEGER NOT NULL DEFAULT 0
  CHECK (total_product_cost_minor >= 0);

ALTER TABLE daily_queue_rollups ADD COLUMN total_costed_sales_minor INTEGER NOT NULL DEFAULT 0
  CHECK (total_costed_sales_minor >= 0);

-- 3) Append-only price/cost timeline. Each row records the item's full pricing state
--    after a change (no FK because catalog items may be hard-deleted while history persists).
CREATE TABLE IF NOT EXISTS catalog_price_history (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  catalog_item_id TEXT NOT NULL,
  change_kind TEXT NOT NULL CHECK (change_kind IN
    ('create', 'update', 'csv_create', 'csv_update', 'stock_cost', 'delete')),
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  cost_minor INTEGER CHECK (cost_minor IS NULL OR cost_minor >= 0),
  variants_json TEXT,
  effective_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_price_history_item_time
  ON catalog_price_history (operator_id, catalog_item_id, effective_at);

-- 4) One-time backfill: freeze every existing ticket's cost at migration time so
--    historical reports never drift again after future catalog edits.
UPDATE tickets SET
  order_cost_minor = COALESCE((
    SELECT SUM(
      CAST(ROUND(ci.cost_price * 100) AS INTEGER) *
      MAX(0, COALESCE(CAST(json_extract(j.value, '$.qty') AS INTEGER), 0))
    )
    FROM json_each(tickets.order_json) j
    INNER JOIN catalog_items ci
      ON ci.id = json_extract(j.value, '$.itemId')
     AND ci.operator_id = (SELECT q.operator_id FROM queues q WHERE q.id = tickets.queue_id)
    WHERE ci.cost_price IS NOT NULL AND ci.cost_price >= 0
  ), 0),
  costed_sales_minor = COALESCE((
    SELECT SUM(
      MAX(0, COALESCE(CAST(json_extract(j.value, '$.unitPriceMinor') AS INTEGER), 0)) *
      MAX(0, COALESCE(CAST(json_extract(j.value, '$.qty') AS INTEGER), 0))
    )
    FROM json_each(tickets.order_json) j
    INNER JOIN catalog_items ci
      ON ci.id = json_extract(j.value, '$.itemId')
     AND ci.operator_id = (SELECT q.operator_id FROM queues q WHERE q.id = tickets.queue_id)
    WHERE ci.cost_price IS NOT NULL AND ci.cost_price >= 0
  ), 0)
WHERE tickets.order_json IS NOT NULL
  AND json_valid(tickets.order_json) = 1
  AND json_type(tickets.order_json) = 'array';

UPDATE tickets SET order_cost_minor = 0, costed_sales_minor = 0
WHERE tickets.order_cost_minor IS NULL;

-- 5) Baseline snapshot in catalog_price_history for existing catalog items so
--    every existing item has an initial baseline entry from day 0.
INSERT OR IGNORE INTO catalog_price_history (
  id, operator_id, catalog_item_id, change_kind, price_minor, cost_minor, variants_json, effective_at
)
SELECT
  'init_' || id,
  operator_id,
  id,
  'create',
  CAST(ROUND(price * 100) AS INTEGER),
  CASE WHEN cost_price IS NOT NULL AND cost_price >= 0 THEN CAST(ROUND(cost_price * 100) AS INTEGER) ELSE NULL END,
  variants_json,
  COALESCE(updated_at, created_at, 0)
FROM catalog_items;
