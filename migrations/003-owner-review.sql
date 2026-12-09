CREATE TABLE IF NOT EXISTS load_reviews (
  load_id INTEGER PRIMARY KEY REFERENCES loads(id),
  customer TEXT, material TEXT, quantity TEXT, summary TEXT,
  reviewed INTEGER NOT NULL CHECK(reviewed IN (0,1)),
  version INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS loads_tractor_day ON loads(tractor_id,load_day);
