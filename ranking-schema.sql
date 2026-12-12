CREATE TABLE IF NOT EXISTS ranking_requests (
 id TEXT PRIMARY KEY, target_user_id TEXT NOT NULL, target_username TEXT NOT NULL,
 current_role TEXT NOT NULL, current_rank INTEGER NOT NULL, target_role TEXT NOT NULL, target_rank INTEGER NOT NULL,
 requester_user_id TEXT NOT NULL, requester_username TEXT NOT NULL, requester_role TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), created_at TEXT NOT NULL,
 decided_at TEXT, decided_by_user_id TEXT, decided_by_username TEXT, decided_by_role TEXT
);
CREATE INDEX IF NOT EXISTS idx_ranking_requests_created ON ranking_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ranking_requests_status ON ranking_requests(status);
CREATE TABLE IF NOT EXISTS ranking_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL, event TEXT NOT NULL,
 actor_user_id TEXT NOT NULL, actor_username TEXT NOT NULL, details TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ranking_audit_created ON ranking_audit(created_at DESC);
