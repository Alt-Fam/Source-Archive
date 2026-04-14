import fs from 'node:fs';
import type { CreateUrlSourceInput, SourceRecord } from '../../shared/source';
import { SourceArchiveRepository } from '../storage/database';
import type { AppDataPaths } from '../storage/paths';
import { captureUrlToManagedPdf } from './url-capture';

function cleanupManagedPdf(pdfPath: string): void {
  if (!pdfPath.trim() || !fs.existsSync(pdfPath)) {
    return;
  }

  fs.unlinkSync(pdfPath);
}

export async function createUrlSource(
  repository: SourceArchiveRepository,
  appDataPaths: AppDataPaths,
  input: CreateUrlSourceInput
): Promise<SourceRecord> {
  const captureResult = await captureUrlToManagedPdf(appDataPaths, {
    title: input.title,
    url: input.url
  });

  try {
    return repository.createSource({
      sourceType: 'url',
      title: input.title,
      note: input.note,
      originalUrl: captureResult.normalizedUrl,
      storedPdfPath: captureResult.pdfPath,
      tags: input.tags
    });
  } catch (error) {
    cleanupManagedPdf(captureResult.pdfPath);

    if (error instanceof Error && error.message.toLowerCase().includes('database is locked')) {
      throw new Error(
        'The URL was captured, but the database is currently locked by another app or window. Close any SQLite viewer/editor using source-archive.db, then try saving again.'
      );
    }

    throw error;
  }
}
