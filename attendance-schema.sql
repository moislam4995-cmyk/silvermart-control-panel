CREATE TABLE IF NOT EXISTS training_attendance (
 id TEXT PRIMARY KEY,
 session_id TEXT NOT NULL,
 trainee_user_id TEXT NOT NULL,
 trainee_username TEXT NOT NULL,
 attendance TEXT NOT NULL CHECK(attendance IN ('present','absent')),
 result TEXT NOT NULL CHECK(result IN ('pending','passed','failed')),
 notes TEXT NOT NULL DEFAULT '',
 recorded_by_user_id TEXT NOT NULL,
 recorded_by_username TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(session_id, trainee_user_id),
 FOREIGN KEY(session_id) REFERENCES training_sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_training_attendance_session ON training_attendance(session_id);
CREATE INDEX IF NOT EXISTS idx_training_attendance_trainee ON training_attendance(trainee_user_id);
