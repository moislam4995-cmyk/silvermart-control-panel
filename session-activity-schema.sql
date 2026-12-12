CREATE TABLE IF NOT EXISTS training_session_activity (
 id TEXT PRIMARY KEY,
 session_id TEXT NOT NULL,
 event TEXT NOT NULL,
 details TEXT NOT NULL,
 actor_user_id TEXT NOT NULL,
 actor_username TEXT NOT NULL,
 actor_role TEXT NOT NULL,
 created_at TEXT NOT NULL,
 FOREIGN KEY(session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_training_session_activity_session ON training_session_activity(session_id, created_at);
