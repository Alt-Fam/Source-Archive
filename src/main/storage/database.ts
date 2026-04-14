import Database from 'better-sqlite3';
import type { Database as DatabaseHandle } from 'better-sqlite3';
import type { App } from 'electron';
import type {
  CreateSourceInput,
  SourceRecord,
  TagRecord,
  UpdateSourceMetadataInput
} from '../../shared/source';
import { ensureAppDataPaths, resolveAppDataPaths, type AppDataPaths } from './paths';
import { SCHEMA_STATEMENTS } from './schema';

type SourceRow = {
  id: number;
  source_type: 'url' | 'pdf';
  title: string;
  note: string | null;
  original_url: string | null;
  stored_pdf_path: string;
  created_at: string;
  updated_at: string;
};

type SourceTagRow = {
  source_id: number;
  tag_name: string;
};

type TagIdRow = {
  id: number;
};

type DatabaseContext = {
  db: DatabaseHandle;
  paths: AppDataPaths;
};

function requireNonEmpty(value: string, fieldName: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(`${fieldName} is required.`);
  }

  return normalized;
}

export function normalizeTagName(tag: string): string {
  return tag.trim().toLowerCase();
}

export function normalizeTagNames(tags: string[]): string[] {
  const uniqueTags = new Map<string, string>();

  for (const tag of tags) {
    const normalized = normalizeTagName(tag);
    if (normalized) {
      uniqueTags.set(normalized, normalized);
    }
  }

  return [...uniqueTags.values()];
}

export function initializeDatabase(dbFile: string): DatabaseHandle {
  const db = new Database(dbFile);
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = WAL');

  for (const statement of SCHEMA_STATEMENTS) {
    db.exec(statement);
  }

  return db;
}

export function initializeAppDatabase(electronApp: App): DatabaseContext {
  const paths = resolveAppDataPaths(electronApp);
  ensureAppDataPaths(paths);

  return {
    db: initializeDatabase(paths.dbFile),
    paths
  };
}

export class SourceArchiveRepository {
  readonly db: DatabaseHandle;

  constructor(db: DatabaseHandle) {
    this.db = db;
  }

  createSource(input: CreateSourceInput): SourceRecord {
    const title = requireNonEmpty(input.title, 'Title');
    const storedPdfPath = requireNonEmpty(input.storedPdfPath, 'Stored PDF path');
    const tags = normalizeTagNames(input.tags ?? []);
    const note = input.note?.trim() || null;
    const originalUrl = input.originalUrl?.trim() || null;

    if (input.sourceType === 'url' && !originalUrl) {
      throw new Error('Original URL is required for URL sources.');
    }

    const now = new Date().toISOString();

    const transaction = this.db.transaction(() => {
      const insertSource = this.db.prepare(`
        INSERT INTO sources (
          source_type,
          title,
          note,
          original_url,
          stored_pdf_path,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      const result = insertSource.run(
        input.sourceType,
        title,
        note,
        originalUrl,
        storedPdfPath,
        now,
        now
      );

      const sourceId = Number(result.lastInsertRowid);
      this.replaceSourceTags(sourceId, tags);

      return sourceId;
    });

    const sourceId = transaction();
    const createdSource = this.getSourceById(sourceId);

    if (!createdSource) {
      throw new Error('Created source could not be loaded.');
    }

    return createdSource;
  }

  listSources(): SourceRecord[] {
    const sources = this.db
      .prepare<[], SourceRow>('SELECT * FROM sources ORDER BY datetime(created_at) DESC, id DESC')
      .all();

    return this.attachTags(sources);
  }

  getSourceById(id: number): SourceRecord | null {
    const source = this.db.prepare<[number], SourceRow>('SELECT * FROM sources WHERE id = ?').get(id);
    if (!source) {
      return null;
    }

    return this.attachTags([source])[0] ?? null;
  }

  updateSourceMetadata(input: UpdateSourceMetadataInput): SourceRecord {
    const title = requireNonEmpty(input.title, 'Title');
    const note = input.note?.trim() || null;
    const tags = normalizeTagNames(input.tags ?? []);
    const now = new Date().toISOString();

    const transaction = this.db.transaction(() => {
      const updateResult = this.db
        .prepare(`
          UPDATE sources
          SET title = ?, note = ?, updated_at = ?
          WHERE id = ?
        `)
        .run(title, note, now, input.id);

      if (updateResult.changes === 0) {
        throw new Error(`Source ${input.id} was not found.`);
      }

      this.replaceSourceTags(input.id, tags);
    });

    transaction();

    const updatedSource = this.getSourceById(input.id);
    if (!updatedSource) {
      throw new Error(`Updated source ${input.id} could not be loaded.`);
    }

    return updatedSource;
  }

  deleteSource(id: number): SourceRecord | null {
    const existing = this.getSourceById(id);
    if (!existing) {
      return null;
    }

    this.db.transaction(() => {
      this.db.prepare('DELETE FROM sources WHERE id = ?').run(id);
      this.deleteUnusedTags();
    })();

    return existing;
  }

  listTags(): TagRecord[] {
    return this.db.prepare<[], TagRecord>('SELECT id, name FROM tags ORDER BY name ASC').all();
  }

  private attachTags(sources: SourceRow[]): SourceRecord[] {
    if (sources.length === 0) {
      return [];
    }

    const sourceIds = sources.map((source) => source.id);
    const placeholders = sourceIds.map(() => '?').join(', ');
    const tagRows = this.db
      .prepare<number[], SourceTagRow>(`
        SELECT source_tags.source_id, tags.name AS tag_name
        FROM source_tags
        INNER JOIN tags ON tags.id = source_tags.tag_id
        WHERE source_tags.source_id IN (${placeholders})
        ORDER BY tags.name ASC
      `)
      .all(...sourceIds);

    const tagsBySourceId = new Map<number, string[]>();
    for (const row of tagRows) {
      const existing = tagsBySourceId.get(row.source_id) ?? [];
      existing.push(row.tag_name);
      tagsBySourceId.set(row.source_id, existing);
    }

    return sources.map((source) => ({
      id: source.id,
      sourceType: source.source_type,
      title: source.title,
      note: source.note,
      originalUrl: source.original_url,
      storedPdfPath: source.stored_pdf_path,
      createdAt: source.created_at,
      updatedAt: source.updated_at,
      tags: tagsBySourceId.get(source.id) ?? []
    }));
  }

  private replaceSourceTags(sourceId: number, tagNames: string[]): void {
    this.db.prepare('DELETE FROM source_tags WHERE source_id = ?').run(sourceId);

    if (tagNames.length === 0) {
      this.deleteUnusedTags();
      return;
    }

    const insertTag = this.db.prepare('INSERT INTO tags (name) VALUES (?) ON CONFLICT(name) DO NOTHING');
    const selectTagId = this.db.prepare<[string], TagIdRow>('SELECT id FROM tags WHERE name = ?');
    const insertSourceTag = this.db.prepare('INSERT OR IGNORE INTO source_tags (source_id, tag_id) VALUES (?, ?)');

    for (const tagName of tagNames) {
      insertTag.run(tagName);
      const tag = selectTagId.get(tagName);
      if (!tag) {
        throw new Error(`Tag ${tagName} could not be loaded.`);
      }

      insertSourceTag.run(sourceId, tag.id);
    }

    this.deleteUnusedTags();
  }

  private deleteUnusedTags(): void {
    this.db.exec(`
      DELETE FROM tags
      WHERE id NOT IN (SELECT DISTINCT tag_id FROM source_tags)
    `);
  }
}
