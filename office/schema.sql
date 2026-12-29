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


-- Dashboard cache of the last verified calendar appointment; document revisions remain immutable.
CREATE TABLE IF NOT EXISTS office_calendar_state (
 id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('visit','work')),
 state TEXT NOT NULL CHECK(state IN ('scheduled','not_scheduled','cancelled')),
 start TEXT,
 checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,kind)
);
