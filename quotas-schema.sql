CREATE TABLE IF NOT EXISTS staff_quota_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  target_shifts INTEGER NOT NULL DEFAULT 2,
  updated_by_user_id TEXT,
  updated_by_username TEXT,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO staff_quota_settings (id,target_shifts,updated_at) VALUES (1,2,datetime('now'));
