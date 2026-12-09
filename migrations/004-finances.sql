CREATE TABLE IF NOT EXISTS charges (
  load_id INTEGER PRIMARY KEY REFERENCES loads(id), amount INTEGER NOT NULL CHECK(amount >= 0)
);
CREATE TABLE IF NOT EXISTS ledger (
  request_id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('receipt','payout','fuel')),
  load_id INTEGER REFERENCES loads(id), tractor_id INTEGER NOT NULL REFERENCES tractors(id),
  driver_id INTEGER REFERENCES users(id), amount INTEGER NOT NULL CHECK(amount > 0), day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_load_kind ON ledger(load_id,kind);
CREATE INDEX IF NOT EXISTS ledger_tractor_day ON ledger(tractor_id,day);
