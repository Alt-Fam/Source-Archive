import fs from 'node:fs';
import path from 'node:path';
import type { AppDataPaths } from '../storage/paths';
import type { CreatePdfSourceInput, SourceRecord } from '../../shared/source';
import { SourceArchiveRepository } from '../storage/database';
import { buildImportedPdfFileName } from '../storage/file-names';

function assertPdfPath(filePath: string): string {
  const normalized = filePath.trim();
  if (!normalized) {
    throw new Error('A PDF file must be selected.');
  }

  if (path.extname(normalized).toLowerCase() !== '.pdf') {
    throw new Error('Only PDF files can be imported.');
  }

  if (!fs.existsSync(normalized)) {
    throw new Error('The selected PDF could not be found.');
  }

  return normalized;
}

function buildManagedPdfPath(title: string, appDataPaths: AppDataPaths): string {
  return path.join(appDataPaths.pdfsDir, buildImportedPdfFileName(title));
}

export function importPdfSource(
  repository: SourceArchiveRepository,
  appDataPaths: AppDataPaths,
  input: CreatePdfSourceInput
): SourceRecord {
  const sourcePdfPath = assertPdfPath(input.filePath);
  const managedPdfPath = buildManagedPdfPath(input.title, appDataPaths);

  try {
    fs.copyFileSync(sourcePdfPath, managedPdfPath, fs.constants.COPYFILE_EXCL);
  } catch (error) {
    throw new Error(
      `The selected PDF could not be copied into managed storage: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  try {
    return repository.createSource({
      sourceType: 'pdf',
      title: input.title,
      note: input.note,
      storedPdfPath: managedPdfPath,
      tags: input.tags
    });
  } catch (error) {
    if (fs.existsSync(managedPdfPath)) {
      fs.unlinkSync(managedPdfPath);
    }

    if (error instanceof Error && error.message.toLowerCase().includes('database is locked')) {
      throw new Error(
        'The database is currently locked by another app or window. Close any SQLite viewer/editor using source-archive.db, then try saving again.'
      );
    }

    throw error;
  }
}
