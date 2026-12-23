CREATE TABLE IF NOT EXISTS product_images (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  jpeg BLOB NOT NULL,
  UNIQUE (org_id, product_id)
);
