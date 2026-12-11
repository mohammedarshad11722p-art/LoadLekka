CREATE TABLE IF NOT EXISTS load_review_presets (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  customer TEXT NOT NULL,
  material TEXT NOT NULL,
  charge INTEGER CHECK(charge >= 0),
  driver_pay INTEGER CHECK(driver_pay >= 0)
);
