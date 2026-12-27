CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  access TEXT, refresh TEXT, expires INTEGER NOT NULL DEFAULT 0,
  look TEXT,
  data TEXT, rev INTEGER NOT NULL DEFAULT 0,
  since TEXT,
  feed TEXT,
  seen INTEGER NOT NULL DEFAULT 0,
  lock_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_feed ON users (feed);
CREATE INDEX IF NOT EXISTS users_seen ON users (seen);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
