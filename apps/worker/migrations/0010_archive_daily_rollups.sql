CREATE TABLE IF NOT EXISTS daily_queue_rollups (
  queue_id TEXT NOT NULL,
  operator_id TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  served_count INTEGER NOT NULL DEFAULT 0,
  cancelled_count INTEGER NOT NULL DEFAULT 0,
  no_show_count INTEGER NOT NULL DEFAULT 0,
  en_route_count INTEGER NOT NULL DEFAULT 0,
  ordered_ticket_count INTEGER NOT NULL DEFAULT 0,
  empty_ticket_count INTEGER NOT NULL DEFAULT 0,
  total_sales_minor INTEGER NOT NULL DEFAULT 0,
  total_wait_sec INTEGER NOT NULL DEFAULT 0,
  wait_samples INTEGER NOT NULL DEFAULT 0,
  total_service_sec INTEGER NOT NULL DEFAULT 0,
  service_samples INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (queue_id, day_utc)
);
CREATE INDEX IF NOT EXISTS idx_daily_queue_rollups_op_day
  ON daily_queue_rollups (operator_id, day_utc);
