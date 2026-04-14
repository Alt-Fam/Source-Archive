const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  initializeDatabase,
  normalizeTagNames,
  SourceArchiveRepository
} = require('../dist-electron/main/storage/database.js');
const { deleteSourceWithFile } = require('../dist-electron/main/sources/delete-source.js');
const { importPdfSource } = require('../dist-electron/main/sources/pdf-import.js');
const {
  buildManagedUrlArchiveFileName,
  buildImportedPdfFileName,
  buildUrlSnapshotFileName,
  sanitizeFileNamePart
} = require('../dist-electron/main/storage/file-names.js');
const {
  buildCapturePdfPath,
  buildManagedUrlArchivePdfPath,
  buildManagedUrlPdfPath,
  validateCaptureUrl
} = require('../dist-electron/main/sources/url-capture.js');

function withTempDb(run) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-archive-storage-'));
  const dbPath = path.join(tempDir, 'source-archive.db');
  const db = initializeDatabase(dbPath);

  try {
    run(db, tempDir);
  } finally {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test('initializeDatabase creates the expected schema and is safe to rerun', () => {
  withTempDb((db, tempDir) => {
    const getTables = (database) =>
      database
        .prepare(`
          SELECT name
          FROM sqlite_master
          WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
          ORDER BY name ASC
        `)
        .all()
        .map((row) => row.name);

    assert.deepEqual(getTables(db), ['source_tags', 'sources', 'tags']);
    db.close();

    const reopened = initializeDatabase(path.join(tempDir, 'source-archive.db'));
    try {
      assert.deepEqual(getTables(reopened), ['source_tags', 'sources', 'tags']);
    } finally {
      reopened.close();
    }
  });
});

test('normalizeTagNames trims, lowercases, and de-duplicates tags', () => {
  assert.deepEqual(normalizeTagNames([' History ', 'history', 'Reference', '']), [
    'history',
    'reference'
  ]);
});

test('repository reuses tags case-insensitively across create and update flows', () => {
  withTempDb((db, tempDir) => {
    const repository = new SourceArchiveRepository(db);
    const pdfOne = path.join(tempDir, 'one.pdf');
    const pdfTwo = path.join(tempDir, 'two.pdf');
    fs.writeFileSync(pdfOne, 'one');
    fs.writeFileSync(pdfTwo, 'two');

    const first = repository.createSource({
      sourceType: 'pdf',
      title: 'First',
      storedPdfPath: pdfOne,
      tags: ['History', 'Reference']
    });

    const second = repository.createSource({
      sourceType: 'pdf',
      title: 'Second',
      storedPdfPath: pdfTwo,
      tags: ['history']
    });

    assert.deepEqual(first.tags, ['history', 'reference']);
    assert.deepEqual(second.tags, ['history']);
    assert.deepEqual(
      repository.listTags().map((tag) => tag.name),
      ['history', 'reference']
    );

    const updated = repository.updateSourceMetadata({
      id: second.id,
      title: 'Second Updated',
      tags: ['REFERENCE', 'Archive']
    });

    assert.deepEqual(updated.tags, ['archive', 'reference']);
    assert.deepEqual(
      repository.listTags().map((tag) => tag.name),
      ['archive', 'history', 'reference']
    );
  });
});

test('importPdfSource copies the PDF into managed storage and saves the source record', () => {
  withTempDb((db, tempDir) => {
    const repository = new SourceArchiveRepository(db);
    const sourcePdf = path.join(tempDir, 'import-source.pdf');
    const pdfsDir = path.join(tempDir, 'pdfs');
    const capturesDir = path.join(tempDir, 'captures');
    fs.mkdirSync(pdfsDir, { recursive: true });
    fs.mkdirSync(capturesDir, { recursive: true });
    fs.writeFileSync(sourcePdf, '%PDF-1.4\n% import test\n');

    const saved = importPdfSource(
      repository,
      {
        rootDir: tempDir,
        dbFile: path.join(tempDir, 'source-archive.db'),
        pdfsDir,
        capturesDir
      },
      {
        filePath: sourcePdf,
        title: 'Imported PDF Test',
        note: 'Created through importPdfSource',
        tags: ['One', 'two', 'one']
      }
    );

    assert.equal(saved.title, 'Imported PDF Test');
    assert.deepEqual(saved.tags, ['one', 'two']);
    assert.notEqual(saved.storedPdfPath, sourcePdf);
    assert.equal(path.dirname(saved.storedPdfPath), pdfsDir);
    assert.equal(fs.existsSync(saved.storedPdfPath), true);
    assert.deepEqual(repository.listSources().map((source) => source.title), ['Imported PDF Test']);
  });
});

test('deleteSourceWithFile removes both the managed PDF and the source record', () => {
  withTempDb((db, tempDir) => {
    const repository = new SourceArchiveRepository(db);
    const managedPdfPath = path.join(tempDir, 'managed.pdf');
    fs.writeFileSync(managedPdfPath, '%PDF-1.4\n% delete test\n');

    const created = repository.createSource({
      sourceType: 'pdf',
      title: 'Delete Test',
      storedPdfPath: managedPdfPath,
      tags: ['delete-me']
    });

    const deleted = deleteSourceWithFile(repository, created.id);

    assert.equal(deleted.id, created.id);
    assert.equal(fs.existsSync(managedPdfPath), false);
    assert.equal(repository.getSourceById(created.id), null);
    assert.deepEqual(repository.listTags(), []);
  });
});

test('multi-tag filtering with AND semantics can be derived from normalized source tags', () => {
  withTempDb((db, tempDir) => {
    const repository = new SourceArchiveRepository(db);

    repository.createSource({
      sourceType: 'pdf',
      title: 'Alpha',
      storedPdfPath: path.join(tempDir, 'alpha.pdf'),
      tags: ['history', 'science']
    });

    repository.createSource({
      sourceType: 'pdf',
      title: 'Beta',
      storedPdfPath: path.join(tempDir, 'beta.pdf'),
      tags: ['history']
    });

    repository.createSource({
      sourceType: 'pdf',
      title: 'Gamma',
      storedPdfPath: path.join(tempDir, 'gamma.pdf'),
      tags: ['science', 'math']
    });

    const filterTitles = (selectedTags) =>
      repository
        .listSources()
        .filter((source) => selectedTags.every((tag) => source.tags.includes(tag)))
        .map((source) => source.title)
        .sort();

    assert.deepEqual(filterTitles(['history']), ['Alpha', 'Beta']);
    assert.deepEqual(filterTitles(['science']), ['Alpha', 'Gamma']);
    assert.deepEqual(filterTitles(['history', 'science']), ['Alpha']);
    assert.deepEqual(filterTitles(['history', 'math']), []);
  });
});

test('validateCaptureUrl accepts absolute http and https URLs and rejects invalid inputs', () => {
  assert.equal(validateCaptureUrl('https://example.com/path?q=1').href, 'https://example.com/path?q=1');
  assert.equal(validateCaptureUrl('  http://example.com/article  ').href, 'http://example.com/article');
  assert.throws(() => validateCaptureUrl('example.com/article'), /valid absolute URL/i);
  assert.throws(() => validateCaptureUrl('ftp://example.com/file'), /Only public http:\/\/ and https:\/\//i);
  assert.throws(() => validateCaptureUrl('https://user:pass@example.com/private'), /embedded credentials/i);
});

test('sanitizeFileNamePart removes invalid Windows filename characters and falls back safely', () => {
  assert.equal(sanitizeFileNamePart(' Report: 2026/04?* ', 'fallback'), 'Report 202604');
  assert.equal(sanitizeFileNamePart('....', 'fallback'), 'fallback');
  assert.equal(sanitizeFileNamePart('CON', 'fallback'), 'fallback-CON');
});

test('buildImportedPdfFileName creates readable title-based PDF filenames', () => {
  const fileName = buildImportedPdfFileName('Report: 2026/04?*');

  assert.match(fileName, /^Report 202604-[0-9a-f-]+\.pdf$/i);
});

test('buildUrlSnapshotFileName creates website-first filenames', () => {
  const fileName = buildUrlSnapshotFileName(new URL('https://sub.example.com/articles/testing'));

  assert.match(fileName, /^sub\.example\.com-\d{4}-\d{2}-\d{2}T.+-[0-9a-f-]+\.pdf$/i);
});

test('buildManagedUrlArchiveFileName creates title-first website filenames', () => {
  const fileName = buildManagedUrlArchiveFileName(
    'How to Preserve PDFs',
    new URL('https://sub.example.com/articles/testing')
  );

  assert.match(
    fileName,
    /^How to Preserve PDFs-sub\.example\.com-\d{4}-\d{2}-\d{2}T.+-[0-9a-f-]+\.pdf$/i
  );
});

test('buildCapturePdfPath writes captures into the managed captures directory with a pdf extension', () => {
  const capturesDir = path.join(os.tmpdir(), 'source-archive-captures');
  const targetUrl = new URL('https://example.com/articles/testing');
  const pdfPath = buildCapturePdfPath(targetUrl, {
    rootDir: path.join(os.tmpdir(), 'source-archive-root'),
    dbFile: path.join(os.tmpdir(), 'source-archive.db'),
    pdfsDir: path.join(os.tmpdir(), 'source-archive-pdfs'),
    capturesDir
  });

  assert.equal(path.dirname(pdfPath), capturesDir);
  assert.match(path.basename(pdfPath), /^example\.com-\d{4}-\d{2}-\d{2}T.+-[0-9a-f-]+\.pdf$/i);
});

test('buildManagedUrlPdfPath writes archived URL PDFs into the managed pdfs directory', () => {
  const pdfsDir = path.join(os.tmpdir(), 'source-archive-managed-pdfs');
  const targetUrl = new URL('https://example.com/articles/testing');
  const pdfPath = buildManagedUrlPdfPath(targetUrl, {
    rootDir: path.join(os.tmpdir(), 'source-archive-root'),
    dbFile: path.join(os.tmpdir(), 'source-archive.db'),
    pdfsDir,
    capturesDir: path.join(os.tmpdir(), 'source-archive-captures')
  });

  assert.equal(path.dirname(pdfPath), pdfsDir);
  assert.match(path.basename(pdfPath), /^example\.com-\d{4}-\d{2}-\d{2}T.+-[0-9a-f-]+\.pdf$/i);
});

test('buildManagedUrlArchivePdfPath writes title-first archived URL PDFs into the managed pdfs directory', () => {
  const pdfsDir = path.join(os.tmpdir(), 'source-archive-managed-pdfs');
  const targetUrl = new URL('https://example.com/articles/testing');
  const pdfPath = buildManagedUrlArchivePdfPath('How to Preserve PDFs', targetUrl, {
    rootDir: path.join(os.tmpdir(), 'source-archive-root'),
    dbFile: path.join(os.tmpdir(), 'source-archive.db'),
    pdfsDir,
    capturesDir: path.join(os.tmpdir(), 'source-archive-captures')
  });

  assert.equal(path.dirname(pdfPath), pdfsDir);
  assert.match(
    path.basename(pdfPath),
    /^How to Preserve PDFs-example\.com-\d{4}-\d{2}-\d{2}T.+-[0-9a-f-]+\.pdf$/i
  );
});

test('repository supports persisted url sources with original URLs and duplicate entries', () => {
  withTempDb((db, tempDir) => {
    const repository = new SourceArchiveRepository(db);
    const firstPdfPath = path.join(tempDir, 'url-one.pdf');
    const secondPdfPath = path.join(tempDir, 'url-two.pdf');
    fs.writeFileSync(firstPdfPath, '%PDF-1.4\n% url test one\n');
    fs.writeFileSync(secondPdfPath, '%PDF-1.4\n% url test two\n');

    const first = repository.createSource({
      sourceType: 'url',
      title: 'Archived URL One',
      originalUrl: 'https://example.com/article',
      storedPdfPath: firstPdfPath,
      tags: ['web', 'reference']
    });

    const second = repository.createSource({
      sourceType: 'url',
      title: 'Archived URL Two',
      originalUrl: 'https://example.com/article',
      storedPdfPath: secondPdfPath,
      tags: ['web']
    });

    assert.equal(first.sourceType, 'url');
    assert.equal(first.originalUrl, 'https://example.com/article');
    assert.equal(second.sourceType, 'url');
    assert.equal(second.originalUrl, 'https://example.com/article');
    assert.equal(repository.listSources().filter((source) => source.originalUrl === 'https://example.com/article').length, 2);
  });
});

test('sources and metadata remain available after reopening the database', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'source-archive-restart-'));
  const dbPath = path.join(tempDir, 'source-archive.db');

  try {
    const firstOpen = initializeDatabase(dbPath);
    try {
      const repository = new SourceArchiveRepository(firstOpen);
      const pdfPath = path.join(tempDir, 'restart-pdf.pdf');
      const urlPdfPath = path.join(tempDir, 'restart-url.pdf');
      fs.writeFileSync(pdfPath, '%PDF-1.4\n% restart pdf\n');
      fs.writeFileSync(urlPdfPath, '%PDF-1.4\n% restart url\n');

      repository.createSource({
        sourceType: 'pdf',
        title: 'Restart PDF',
        note: 'persists',
        storedPdfPath: pdfPath,
        tags: ['alpha']
      });

      repository.createSource({
        sourceType: 'url',
        title: 'Restart URL',
        note: 'also persists',
        originalUrl: 'https://example.com/restart',
        storedPdfPath: urlPdfPath,
        tags: ['alpha', 'beta']
      });
    } finally {
      firstOpen.close();
    }

    const secondOpen = initializeDatabase(dbPath);
    try {
      const repository = new SourceArchiveRepository(secondOpen);
      const sources = repository.listSources().sort((left, right) => left.title.localeCompare(right.title));

      assert.equal(sources.length, 2);
      assert.deepEqual(
        sources.map((source) => ({
          sourceType: source.sourceType,
          title: source.title,
          note: source.note,
          originalUrl: source.originalUrl,
          tags: source.tags
        })),
        [
          {
            sourceType: 'pdf',
            title: 'Restart PDF',
            note: 'persists',
            originalUrl: null,
            tags: ['alpha']
          },
          {
            sourceType: 'url',
            title: 'Restart URL',
            note: 'also persists',
            originalUrl: 'https://example.com/restart',
            tags: ['alpha', 'beta']
          }
        ]
      );
    } finally {
      secondOpen.close();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
