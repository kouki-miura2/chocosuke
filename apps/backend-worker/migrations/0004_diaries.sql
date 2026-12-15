-- docs/spec.md "日記": one encrypted diary entry per user per day, synced with the personal data.
-- `body` is encrypted by the API with a key from the `DIARY_SECRET` seed, the user and the day;
-- `users.diary_password` is the diary password's PBKDF2 hash (NULL until set).

ALTER TABLE users ADD COLUMN diary_password TEXT;

CREATE TABLE diaries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  date TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE UNIQUE INDEX diaries_date ON diaries (owner_id, date) WHERE deleted_at IS NULL;
CREATE INDEX diaries_sync ON diaries (owner_id, rev);
CREATE INDEX diaries_deleted_at ON diaries (deleted_at) WHERE deleted_at IS NOT NULL;
