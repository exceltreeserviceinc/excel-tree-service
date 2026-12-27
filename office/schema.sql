CREATE TABLE IF NOT EXISTS office_versions (
  id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  kind TEXT NOT NULL CHECK(kind IN ('estimate','invoice','report')),
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  visit_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  payload TEXT NOT NULL,
  PRIMARY KEY(id, revision)
);
CREATE INDEX IF NOT EXISTS office_customer_idx ON office_versions(name,address,visit_date);
CREATE INDEX IF NOT EXISTS office_number_idx ON office_versions(number);
