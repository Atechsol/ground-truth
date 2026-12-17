-- Ground Truth shared workspace. No accounts: every visitor reads and writes the same data.
-- Children are identified by a code only. Names are never stored.

CREATE TABLE IF NOT EXISTS centres (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  centre_id TEXT NOT NULL,
  date      TEXT NOT NULL,
  status    TEXT NOT NULL CHECK (status IN ('held', 'cancelled')),
  present   INTEGER,
  batch_id  TEXT,
  PRIMARY KEY (centre_id, date)
);

CREATE TABLE IF NOT EXISTS children (
  centre_id TEXT NOT NULL,
  child_id  TEXT NOT NULL,
  baseline  INTEGER CHECK (baseline BETWEEN 0 AND 5),
  endline   INTEGER CHECK (endline BETWEEN 0 AND 5),
  batch_id  TEXT,
  PRIMARY KEY (centre_id, child_id)
);

-- id is a hash of sender, date and text, so re-importing the same chat never duplicates a message.
CREATE TABLE IF NOT EXISTS notes (
  id           TEXT PRIMARY KEY,
  centre_id    TEXT,
  date         TEXT NOT NULL,
  sender       TEXT NOT NULL,
  text         TEXT NOT NULL,
  theme        TEXT,
  theme_source TEXT CHECK (theme_source IN ('rule', 'ai')),
  batch_id     TEXT
);
CREATE INDEX IF NOT EXISTS notes_centre ON notes (centre_id);
CREATE INDEX IF NOT EXISTS notes_untagged ON notes (theme) WHERE theme IS NULL;

CREATE TABLE IF NOT EXISTS batches (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL,
  filename      TEXT NOT NULL,
  rows_accepted INTEGER NOT NULL,
  rows_skipped  INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
