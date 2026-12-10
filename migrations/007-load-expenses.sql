CREATE TABLE IF NOT EXISTS load_expenses (
  request_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('miscellaneous','dumping')),
  load_id INTEGER NOT NULL REFERENCES loads(id),
  tractor_id INTEGER NOT NULL REFERENCES tractors(id),
  amount INTEGER NOT NULL CHECK(amount > 0),
  day TEXT NOT NULL,
  description TEXT
);
CREATE INDEX IF NOT EXISTS load_expenses_load ON load_expenses(load_id);
CREATE INDEX IF NOT EXISTS load_expenses_tractor_day ON load_expenses(tractor_id,day);
