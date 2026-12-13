CREATE TABLE IF NOT EXISTS moderation_cases (
  id TEXT PRIMARY KEY,
  target_user_id TEXT NOT NULL,
  target_username TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('note','warning','suspension','termination')),
  reason TEXT NOT NULL,
  evidence_url TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolution_note TEXT,
  created_by_user_id TEXT NOT NULL,
  created_by_username TEXT NOT NULL,
  created_by_role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  resolved_by_user_id TEXT,
  resolved_by_username TEXT,
  resolved_by_role TEXT,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_moderation_cases_created ON moderation_cases(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_cases_target ON moderation_cases(target_user_id, created_at DESC);
