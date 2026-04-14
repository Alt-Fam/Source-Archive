export const SCHEMA_STATEMENTS = [
  `
    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_type TEXT NOT NULL CHECK (source_type IN ('url', 'pdf')),
      title TEXT NOT NULL,
      note TEXT,
      original_url TEXT,
      stored_pdf_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS source_tags (
      source_id INTEGER NOT NULL,
      tag_id INTEGER NOT NULL,
      PRIMARY KEY (source_id, tag_id),
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE INDEX IF NOT EXISTS idx_source_tags_tag_id
    ON source_tags(tag_id)
  `
] as const;
