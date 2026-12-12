ALTER TABLE training_sessions ADD COLUMN server_status TEXT NOT NULL DEFAULT 'not_open' CHECK(server_status IN ('not_open','opened','locked','delayed'));
