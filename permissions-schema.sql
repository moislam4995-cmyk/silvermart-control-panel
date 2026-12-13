CREATE TABLE IF NOT EXISTS access_permissions(permission_key TEXT PRIMARY KEY,min_rank INTEGER NOT NULL CHECK(min_rank BETWEEN 1 AND 255),updated_by_user_id TEXT,updated_by_username TEXT,updated_at TEXT NOT NULL);
INSERT OR IGNORE INTO access_permissions(permission_key,min_rank,updated_at) VALUES
('ranking_view',51,CURRENT_TIMESTAMP),
('ranking_request',51,CURRENT_TIMESTAMP),
('ranking_decide',151,CURRENT_TIMESTAMP),
('moderation_view',51,CURRENT_TIMESTAMP),
('moderation_create',51,CURRENT_TIMESTAMP),
('moderation_resolve',151,CURRENT_TIMESTAMP),
('sessions_manage',101,CURRENT_TIMESTAMP),
('sessions_delete',240,CURRENT_TIMESTAMP),
('shifts_manage',101,CURRENT_TIMESTAMP);
