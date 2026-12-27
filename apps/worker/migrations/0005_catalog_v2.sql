-- Qalart v2.0 Catalog v2 schema (Ticket #22)
-- Locked migration number 0005 (0003 owned by #20, 0004 owned by #21).
-- Separates owner-only cost_price from Guest-facing v_public_catalog_items view.

CREATE TABLE IF NOT EXISTS catalog_categories (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_categories_operator_sort
  ON catalog_categories (operator_id, sort_order);

CREATE UNIQUE INDEX IF NOT EXISTS idx_catalog_categories_op_lower_name
  ON catalog_categories (operator_id, lower(name));

CREATE TABLE IF NOT EXISTS catalog_items (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  price REAL NOT NULL CHECK (price >= 0),
  cost_price REAL CHECK (cost_price IS NULL OR cost_price >= 0),
  track_stock INTEGER NOT NULL DEFAULT 0 CHECK (track_stock IN (0, 1)),
  stock INTEGER CHECK (stock IS NULL OR stock >= 0),
  low_stock_threshold INTEGER CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0),
  is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
  variants_json TEXT NOT NULL DEFAULT '[]',
  image_path TEXT CHECK (
    image_path IS NULL OR (
      image_path LIKE '/v1/images/%/%' AND
      image_path NOT LIKE '%..%' AND
      image_path NOT LIKE '% %'
    )
  ),
  food_art TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (category_id) REFERENCES catalog_categories (id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_catalog_items_operator_cat_sort
  ON catalog_items (operator_id, category_id, sort_order);

-- Security view physically EXCLUDING owner-only cost_price (and timestamps).
CREATE VIEW IF NOT EXISTS v_public_catalog_items AS
SELECT
  id,
  operator_id,
  category_id,
  name,
  description,
  price,
  track_stock,
  stock,
  is_available,
  variants_json,
  image_path,
  food_art,
  sort_order
FROM catalog_items;
