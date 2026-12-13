CREATE TABLE IF NOT EXISTS staff_shifts (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 scheduled_at TEXT NOT NULL,
 host_user_id TEXT NOT NULL,
 host_username TEXT NOT NULL,
 cohost_user_id TEXT,
 cohost_username TEXT,
 status TEXT NOT NULL CHECK(status IN ('scheduled','active','completed','cancelled')),
 notes TEXT NOT NULL DEFAULT '',
 created_by_user_id TEXT NOT NULL,
 created_by_username TEXT NOT NULL,
 created_at TEXT NOT NULL,
 started_at TEXT,
 ended_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_staff_shifts_scheduled ON staff_shifts(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_staff_shifts_status ON staff_shifts(status);

CREATE TABLE IF NOT EXISTS staff_shift_attendance (
 id TEXT PRIMARY KEY,
 shift_id TEXT NOT NULL,
 staff_user_id TEXT NOT NULL,
 staff_username TEXT NOT NULL,
 attendance TEXT NOT NULL CHECK(attendance IN ('present','absent')),
 recorded_by_user_id TEXT NOT NULL,
 recorded_by_username TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(shift_id,staff_user_id),
 FOREIGN KEY(shift_id) REFERENCES staff_shifts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_staff_shift_attendance_shift ON staff_shift_attendance(shift_id);

CREATE TABLE IF NOT EXISTS staff_shift_activity (
 id TEXT PRIMARY KEY,
 shift_id TEXT NOT NULL,
 event TEXT NOT NULL,
 details TEXT NOT NULL,
 actor_user_id TEXT NOT NULL,
 actor_username TEXT NOT NULL,
 actor_role TEXT NOT NULL,
 created_at TEXT NOT NULL,
 FOREIGN KEY(shift_id) REFERENCES staff_shifts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_staff_shift_activity_shift ON staff_shift_activity(shift_id,created_at);
