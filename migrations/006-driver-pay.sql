CREATE TABLE IF NOT EXISTS driver_pay (
  load_id INTEGER PRIMARY KEY REFERENCES loads(id), amount INTEGER NOT NULL CHECK(amount >= 0)
);
CREATE INDEX IF NOT EXISTS ledger_driver_day ON ledger(driver_id,kind,day);
