CREATE TABLE IF NOT EXISTS staff_playtime (
  event_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  seconds INTEGER NOT NULL CHECK (seconds BETWEEN 1 AND 300),
  place_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_playtime_user_recorded
ON staff_playtime(user_id, recorded_at);
