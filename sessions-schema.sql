CREATE TABLE IF NOT EXISTS training_sessions (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 track TEXT NOT NULL CHECK(track IN ('Store Colleague','Security','Other')),
 start_at TEXT NOT NULL,
 host_user_id TEXT NOT NULL,
 host_username TEXT NOT NULL,
 host_role TEXT NOT NULL,
 assistant_username TEXT,
 status TEXT NOT NULL CHECK(status IN ('scheduled','active','completed','cancelled')),
 notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_training_sessions_start ON training_sessions(start_at);
CREATE INDEX IF NOT EXISTS idx_training_sessions_status ON training_sessions(status);
