CREATE TABLE IF NOT EXISTS chip_requests (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, street TEXT NOT NULL, city TEXT NOT NULL, zip TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
 latitude REAL, longitude REAL, permanent INTEGER NOT NULL DEFAULT 0 CHECK(permanent IN (0,1)),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','delivered','archived')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, delivered_at TEXT, deliveries INTEGER NOT NULL DEFAULT 0,
 UNIQUE(phone,street,city,zip)
);
CREATE INDEX IF NOT EXISTS chip_status ON chip_requests(status,created_at);