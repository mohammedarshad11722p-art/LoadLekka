CREATE TABLE IF NOT EXISTS loads (
  id INTEGER PRIMARY KEY,
  driver_id INTEGER NOT NULL REFERENCES users(id),
  tractor_id INTEGER NOT NULL REFERENCES tractors(id),
  request_id TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  load_day TEXT NOT NULL,
  latitude REAL, longitude REAL, accuracy REAL,
  photo BLOB NOT NULL, audio BLOB NOT NULL, audio_type TEXT NOT NULL,
  UNIQUE(driver_id, request_id)
);
CREATE INDEX IF NOT EXISTS loads_driver_recent ON loads(driver_id,id);
