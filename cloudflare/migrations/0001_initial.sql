CREATE TABLE messages (
  _id TEXT PRIMARY KEY, nickname TEXT, body TEXT, fingerprint TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'published', 'hidden', 'deleted')),
  createdAt INTEGER, publishedAt INTEGER, reply TEXT, revision INTEGER
);
CREATE INDEX messages_public ON messages(status, publishedAt DESC, _id DESC);
CREATE INDEX messages_admin ON messages(status, createdAt DESC, _id DESC);

CREATE TABLE events (
  _id TEXT PRIMARY KEY, visitor TEXT NOT NULL, session TEXT NOT NULL,
  kind TEXT NOT NULL, key TEXT NOT NULL, target TEXT, entry TEXT, title TEXT NOT NULL,
  at INTEGER NOT NULL, day TEXT NOT NULL, receivedAt INTEGER NOT NULL,
  device TEXT NOT NULL, source TEXT NOT NULL, test INTEGER NOT NULL CHECK (test IN (0, 1))
);
CREATE INDEX events_date ON events(test, day, at);
CREATE INDEX events_session ON events(test, visitor, session, at, _id);
CREATE INDEX events_retention ON events(at);

CREATE TABLE rate_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expiresAt INTEGER NOT NULL);
CREATE INDEX rate_limits_retention ON rate_limits(expiresAt);
