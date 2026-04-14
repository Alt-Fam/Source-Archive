import fs from 'node:fs';
import path from 'node:path';
import { initializeDatabase, SourceArchiveRepository } from './storage/database';
import { ensureAppDataPaths, resolveDevelopmentAppDataPaths } from './storage/paths';

function ensureDebugPdf(pdfPath: string): void {
  if (!fs.existsSync(pdfPath)) {
    fs.writeFileSync(pdfPath, '%PDF-1.4\n% debug placeholder\n', 'utf8');
  }
}

const paths = resolveDevelopmentAppDataPaths();
ensureAppDataPaths(paths);

const db = initializeDatabase(paths.dbFile);
const repository = new SourceArchiveRepository(db);
const debugPdfPath = path.join(paths.pdfsDir, 'debug-sample.pdf');

ensureDebugPdf(debugPdfPath);

const created = repository.createSource({
  sourceType: 'pdf',
  title: 'Debug Sample Source',
  note: 'Temporary Milestone 2 storage smoke test',
  storedPdfPath: debugPdfPath,
  tags: ['History', 'history', 'Reference']
});

const updated = repository.updateSourceMetadata({
  id: created.id,
  title: 'Debug Sample Source Updated',
  note: 'Updated through the storage smoke script',
  tags: ['Reference', 'Archive']
});

const allSources = repository.listSources();
const deleted = repository.deleteSource(updated.id);

console.log(
  JSON.stringify(
    {
      dataPaths: paths,
      created,
      updated,
      sourcesAfterUpdate: allSources.length,
      deleted
    },
    null,
    2
  )
);

db.close();
