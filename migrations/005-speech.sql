CREATE TABLE IF NOT EXISTS load_speech (
  load_id INTEGER PRIMARY KEY REFERENCES loads(id),
  started INTEGER NOT NULL, status TEXT NOT NULL,
  transcript TEXT, translation TEXT
);
